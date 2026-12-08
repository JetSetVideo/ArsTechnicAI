# tools/stress/harness.py — optimiser stress harness for /home + Create New Project (swarm W1)
#
# WHAT: seeds the zustand-persisted projects store ('ars-technicai-projects', shape
#   {state:{projects:[DashboardProject], currentProjectId, recentProjectIds, sortBy, sortOrder,
#   filterTags, showFavoritesOnly}, version:1}) with synthetic projects, reloads /home and measures:
#   - home TTI proxy  = max(time the Nth project card is in the DOM, end of the last long task
#                       before a 1500 ms quiet window)  [ms from navigationStart]
#   - modal open      = performance.now() before New Project .click() → dialog in DOM → 2 rAF (painted)
#   - modal close     = same around the × button
#   - long tasks (PerformanceObserver 'longtask', installed before page scripts), LCP, CLS
#   - CDP Performance.getMetrics after HeapProfiler.collectGarbage: Nodes, JSEventListeners, JSHeapUsedSize
#   - console errors / uncaught errors / unhandled rejections
#   - per-keystroke / per-chip latency inside the modal (event → 2 rAF)
#
# HOW (run inside browser_exec, session='ars-perf', ONLY on http://127.0.0.1:3010):
#   import os; os.environ['CAP_ROOT']=os.path.expanduser('~/Desktop/ArsTechnicAI/artifacts/swarm-w1/optimiser')
#   exec(open(os.path.expanduser('~/Desktop/ArsTechnicAI/tools/stress/harness.py')).read())
#   stress_setup()                   # viewport 1440x900, early observers, bring tab to front, backup localStorage
#   seed(1000, name_len=20)          # write N synthetic projects (returns bytes written or QuotaExceeded)
#   r = run_case('N1000', 1000)      # reload /home, measure, open/close the modal 5x → dict, appended to results.jsonl
#   restore()                        # put the backed-up localStorage back (ALWAYS call at the end)
#
# WHY these definitions: Lighthouse TTI needs network quiet + main-thread quiet; on a local dev server the
#   network is never the bottleneck, so the proxy keeps the main-thread half and adds "the content the user
#   came for (cards) is in the DOM". 'painted' = two requestAnimationFrame callbacks after the commit.
#
# PITFALLS (learned the hard way, keep):
#   - A background tab never fires requestAnimationFrame, and Next dev (fouc.js) waits for rAF before
#     hydrating: the page stays at 34 DOM nodes and router.isReady=false. Always cdp('Page.bringToFront').
#   - ProjectsGrid shows skeletons for a fixed 600 ms (setTimeout, ProjectsGrid.tsx:270-273): TTI floor ≥ 600 ms.
#   - The store re-adds the user-store currentProject (ProjectsGrid.tsx:287-319): cards = N (+1).
#   - Backups live in sessionStorage['__stress_backup'] (survives reloads in the same tab) AND in the
#     scratch dir (never in the repo: ars-auth may hold a token). Never touch .ars-data on disk.
import json, time, os, base64, statistics

STRESS_OUT = os.environ.get('CAP_ROOT', os.path.expanduser('~/Desktop/ArsTechnicAI/artifacts/swarm-w1/optimiser'))
STRESS_BACKUP = os.path.expanduser('~/.hermes/cache/scratch/ars-perf-ls-backup.json')
BASE = 'http://127.0.0.1:3010'

EARLY_JS = r"""
(() => {
  const P = window.__perf = { lt: [], lcp: null, cls: 0, errs: [], cardsAt: null };
  try { new PerformanceObserver(l => l.getEntries().forEach(e => P.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { const e = l.getEntries().pop(); if (e) P.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) P.cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  const oe = console.error.bind(console);
  console.error = (...a) => { P.errs.push(a.map(String).join(' ').slice(0, 240)); oe(...a); };
  addEventListener('error', e => P.errs.push('uncaught: ' + String(e.message).slice(0, 240)));
  addEventListener('unhandledrejection', e => P.errs.push('rejection: ' + String(e.reason).slice(0, 240)));
  const want = +(sessionStorage.getItem('__stress_expect') || 1);
  const tick = () => { if (P.cardsAt == null) { if (document.querySelectorAll('[class*=projectCard]').length >= want) P.cardsAt = Math.round(performance.now()); else requestAnimationFrame(tick); } };
  requestAnimationFrame(tick);
})();
"""

BACKUP_JS = r"""(() => { if (sessionStorage.getItem('__stress_backup')) return 'kept-existing';
  const o = {}; for (const k of Object.keys(localStorage)) o[k] = localStorage.getItem(k);
  sessionStorage.setItem('__stress_backup', JSON.stringify(o)); return JSON.stringify(Object.keys(o)); })()"""


def stress_setup():
    cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)
    cdp('Page.enable'); cdp('Performance.enable')
    if not os.environ.get('STRESS_EARLY_ADDED'):
        cdp('Page.addScriptToEvaluateOnNewDocument', source=EARLY_JS)
        os.environ['STRESS_EARLY_ADDED'] = '1'
    cdp('Page.bringToFront')
    if not js("location.href").startswith(BASE):
        goto_url(BASE + '/home'); wait_for_load(); time.sleep(3)
    keys = js(BACKUP_JS)
    if not os.path.exists(STRESS_BACKUP):
        snap_ls = js("(() => { const o = {}; for (const k of Object.keys(localStorage)) o[k] = localStorage.getItem(k); return JSON.stringify(o); })()")
        open(STRESS_BACKUP, 'w').write(snap_ls)
    os.makedirs(STRESS_OUT, exist_ok=True)
    return keys


def restore():
    """Put back the localStorage captured by stress_setup (sessionStorage copy, else scratch file)."""
    raw = js("sessionStorage.getItem('__stress_backup')")
    if not raw and os.path.exists(STRESS_BACKUP):
        raw = open(STRESS_BACKUP).read()
    if not raw:
        return 'no backup'
    return js("(() => { const o = JSON.parse(%s); localStorage.clear(); for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v);"
              " sessionStorage.removeItem('__stress_expect'); return Object.keys(o).length + ' keys restored'; })()" % json.dumps(raw))


SEED_JS = r"""
((n, nameLen, kind, tagsPer, keepCurrent) => {
  const alph = { latin: 'abcdefghij klmnopqrst', emoji: '🎬🖌️🎞️🔥🇫🇷👩‍🎨', rtl: 'مرحبا بالعالم שלום', cjk: '漫画分镜头剧本電影' }[kind] || 'abcdefghij';
  const chars = Array.from(alph);
  const mk = (i) => { let s = kind === 'latin' ? `Stress ${i} ` : ''; let j = 0; while (Array.from(s).length < nameLen) s += chars[(i + j++) % chars.length]; return Array.from(s).slice(0, nameLen).join(''); };
  const now = Date.now();
  const raw = JSON.parse(localStorage.getItem('ars-technicai-projects') || '{"state":{"projects":[]},"version":1}');
  const keep = keepCurrent ? (raw.state.projects || []).filter(p => !String(p.id).startsWith('stress-')) : [];
  const projects = [];
  for (let i = 0; i < n; i++) projects.push({ id: `stress-${i}`, name: mk(i), createdAt: now - i * 60000, modifiedAt: now - i * 60000,
    assetCount: 0, tags: Array.from({ length: tagsPer }, (_, t) => `tag-${t}`), isFavorite: i % 7 === 0,
    type: ['comic', 'storyboard', 'film'][i % 3], aspectRatio: '16:9', platforms: ['instagram'], style: 'Painterly', genre: 'Drama', length: '60s' });
  raw.state.projects = [...keep, ...projects];
  const s = JSON.stringify(raw);
  try { localStorage.setItem('ars-technicai-projects', s); } catch (e) { return JSON.stringify({ ok: false, err: String(e.name), bytes: s.length }); }
  sessionStorage.setItem('__stress_expect', String(n));
  return JSON.stringify({ ok: true, bytes: s.length, projects: raw.state.projects.length });
})
"""


def seed(n, name_len=20, kind='latin', tags_per=0, keep_current=True):
    return json.loads(js_async(SEED_JS + "(%d,%d,%s,%d,%s)" % (n, name_len, json.dumps(kind), tags_per, 'true' if keep_current else 'false')))


def cdp_metrics(gc=True):
    if gc:
        try: cdp('HeapProfiler.collectGarbage')
        except Exception: pass
    m = {x['name']: x['value'] for x in cdp('Performance.getMetrics')['metrics']}
    return {'nodes': int(m.get('Nodes', 0)), 'listeners': int(m.get('JSEventListeners', 0)),
            'heapMB': round(m.get('JSHeapUsedSize', 0) / 1048576, 1), 'docs': int(m.get('Documents', 0)),
            'layoutCount': int(m.get('LayoutCount', 0)), 'recalcStyle': int(m.get('RecalcStyleCount', 0))}


HOME_JS = r"""
new Promise(res => {
  const P = window.__perf || { lt: [], errs: [] }; const t0 = performance.now();
  const done = () => {
    const cards = document.querySelectorAll('[class*=projectCard]').length;
    const lastEnd = P.lt.reduce((a, [s, d]) => Math.max(a, s + d), 0);
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime;
    res(JSON.stringify({ cards, cardsAt: P.cardsAt, tti: Math.max(P.cardsAt || 0, lastEnd), dcl: Math.round(nav.domContentLoadedEventEnd || 0),
      fcp: fcp && Math.round(fcp), lcp: P.lcp, cls: +(P.cls || 0).toFixed(4), longtasks: P.lt.slice(), maxLT: Math.max(0, ...P.lt.map(x => x[1])),
      sumLT: P.lt.reduce((a, x) => a + x[1], 0), errs: P.errs.slice(-10), domNodes: document.getElementsByTagName('*').length }));
  };
  let lastCount = -1, quietSince = performance.now();
  const poll = () => {
    const n = P.lt.length; if (n !== lastCount) { lastCount = n; quietSince = performance.now(); }
    if ((P.cardsAt != null && performance.now() - quietSince > 1500) || performance.now() - t0 > 60000) return done();
    setTimeout(poll, 100);
  };
  poll();
})
"""

OPEN_JS = r"""
new Promise(res => {
  const btn = [...document.querySelectorAll('button')].find(b => /^\s*New Project\s*$/i.test(b.innerText || '') && b.getBoundingClientRect().width > 0);
  if (!btn) return res(JSON.stringify({ err: 'no New Project button' }));
  const P = window.__perf; const lt0 = P.lt.length; const t0 = performance.now();
  btn.click();
  const tSync = performance.now();
  const wait = () => {
    const m = [...document.querySelectorAll('[class*=modal]')].find(d => d.getBoundingClientRect().width > 300);
    if (!m) return requestAnimationFrame(wait);
    requestAnimationFrame(() => requestAnimationFrame(() => res(JSON.stringify({ openMs: +(performance.now() - t0).toFixed(1),
      syncMs: +(tSync - t0).toFixed(1), lt: P.lt.slice(lt0), domNodes: document.getElementsByTagName('*').length }))));
  };
  wait();
})
"""

CLOSE_JS = r"""
new Promise(res => {
  const b = document.querySelector('[class*=modal] button[aria-label=Close]');
  if (!b) return res(JSON.stringify({ err: 'no close' }));
  const P = window.__perf; const lt0 = P.lt.length; const t0 = performance.now(); b.click();
  const wait = () => { if ([...document.querySelectorAll('[class*=modal]')].some(d => d.getBoundingClientRect().width > 300)) return requestAnimationFrame(wait);
    requestAnimationFrame(() => requestAnimationFrame(() => res(JSON.stringify({ closeMs: +(performance.now() - t0).toFixed(1), lt: P.lt.slice(lt0) })))); };
  wait();
})
"""


def js_async(expr, timeout=180):
    """Run a promise-returning expression without holding a CDP evaluate open (the helper's
    Runtime.evaluate times out after 5 s, and a 5000-card render blocks the main thread longer)."""
    kick = "(() => { window.__r = null; setTimeout(() => { try { Promise.resolve(%s).then(v => { window.__r = v; }, e => { window.__r = JSON.stringify({ err: String(e) }); }); } catch (e) { window.__r = JSON.stringify({ err: String(e) }); } }, 0); return 1; })()" % expr.strip().rstrip(';')
    t = time.time()
    while True:
        try:
            js(kick); break
        except Exception:
            if time.time() - t > timeout: return json.dumps({'err': 'kickoff timeout'})
            time.sleep(1)
    while time.time() - t < timeout:
        time.sleep(0.5)
        try:
            v = js("window.__r")
        except Exception:
            continue  # main thread busy: evaluate timed out, poll again
        if v:
            return v
    return json.dumps({'err': 'timeout %ss' % timeout})


def reload_home(expect):
    js("sessionStorage.setItem('__stress_expect', %s)" % json.dumps(str(expect)))
    cdp('Page.bringToFront')
    try:
        goto_url(BASE + '/home'); wait_for_load()
    except Exception:
        time.sleep(5)  # load can outlast the helper's timeout at N=5000; HOME_JS polls on its own
    cdp('Page.bringToFront')
    return json.loads(js_async(HOME_JS))


def modal_cycle(k=5):
    opens, closes, lts, syncs = [], [], [], []
    for _ in range(k):
        o = json.loads(js_async(OPEN_JS))
        if 'err' in o: return {'err': o['err']}
        opens.append(o['openMs']); lts += o['lt']; syncs.append(o['syncMs'])
        time.sleep(0.25)
        c = json.loads(js_async(CLOSE_JS))
        if 'err' in c: return {'err': c['err']}
        closes.append(c['closeMs']); lts += c['lt']
        time.sleep(0.25)
    return {'open': opens, 'close': closes, 'openP50': statistics.median(opens), 'openMax': max(opens),
            'closeP50': statistics.median(closes), 'modalLT': lts, 'syncP50': statistics.median(syncs)}


def record(row):
    with open(os.path.join(STRESS_OUT, 'results.jsonl'), 'a') as f:
        f.write(json.dumps(row) + '\n')
    return row


def run_case(case, expect, k=5, shot=None):
    h = reload_home(expect)
    m = cdp_metrics()
    mc = modal_cycle(k)
    row = {'case': case, 'expect': expect, 'home': h, 'metrics': m, 'modal': mc, 'at': time.strftime('%H:%M:%S')}
    if shot:
        png = cdp('Page.captureScreenshot', format='png', _response_timeout=90)
        os.makedirs(os.path.join(STRESS_OUT, 'shots'), exist_ok=True)
        open(os.path.join(STRESS_OUT, 'shots', shot + '.png'), 'wb').write(base64.b64decode(png['data']))
        row['shot'] = 'artifacts/swarm-w1/optimiser/shots/%s.png' % shot
    return record(row)


def screenshot(name):
    png = cdp('Page.captureScreenshot', format='png', _response_timeout=90)
    os.makedirs(os.path.join(STRESS_OUT, 'shots'), exist_ok=True)
    p = os.path.join(STRESS_OUT, 'shots', name + '.png')
    open(p, 'wb').write(base64.b64decode(png['data']))
    return p


# Per-interaction latency inside the open modal: event → commit → 2 rAF.
TYPE_TAG_JS = r"""
(async (count, prefix) => {
  const inp = [...document.querySelectorAll('[class*=modal] input[type=text]')].find(i => /Enter/.test(i.placeholder || ''));
  if (!inp) return JSON.stringify({ err: 'no tag input' });
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const P = window.__perf; const lt0 = P.lt.length; const ms = [];
  for (let i = 0; i < count; i++) {
    setter.call(inp, prefix + i); inp.dispatchEvent(new Event('input', { bubbles: true }));
    const t0 = performance.now();
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await raf2(); ms.push(+(performance.now() - t0).toFixed(1));
  }
  const s = ms.slice().sort((a, b) => a - b); const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return JSON.stringify({ n: ms.length, p50: q(0.5), p95: q(0.95), max: s[s.length - 1], first10: ms.slice(0, 10), last10: ms.slice(-10),
    chipsInModal: document.querySelectorAll('[class*=modal] [data-tone=folder]').length, lt: P.lt.slice(lt0) });
})
"""

TYPE_NAME_JS = r"""
(async (text) => {
  const inp = document.querySelector('[class*=modal] input[type=text]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const t0 = performance.now(); setter.call(inp, text); inp.dispatchEvent(new Event('input', { bubbles: true })); await raf2();
  return JSON.stringify({ ms: +(performance.now() - t0).toFixed(1), valueLen: inp.value.length, maxLength: inp.maxLength });
})
"""

CHIPS_ALL_JS = r"""
(async () => {
  const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const P = window.__perf; const lt0 = P.lt.length; const ms = [];
  const chips = [...document.querySelectorAll('[class*=modal] [class*=choiceGrid] button')].filter(b => b.dataset.tone !== 'folder');
  for (const b of chips) { if (/choiceOn/.test(b.className)) continue; const t0 = performance.now(); b.click(); await raf2(); ms.push(+(performance.now() - t0).toFixed(1)); }
  const on = [...document.querySelectorAll('[class*=modal] [class*=choiceGrid] button')].filter(b => /choiceOn/.test(b.className) && b.dataset.tone !== 'folder').length;
  const s = ms.slice().sort((a, b) => a - b);
  return JSON.stringify({ clicked: ms.length, totalChips: chips.length, onAfter: on, p50: s[Math.floor(s.length / 2)], max: s[s.length - 1], lt: P.lt.slice(lt0) });
})
"""
