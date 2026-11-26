# Swarm capture helper for browser_exec (exec(open(path).read()) at the top of each call).
# Writes, per step: blind/<step>.png (pixels only), tech/<step>.json (DOM + perf + errors).
# Rules: docs/swarm/BRIEF.md §Evidence. Never put secrets or data URLs in tech dumps.
import json, base64, time, os

CAP_ROOT = os.environ.get('CAP_ROOT', os.path.expanduser('~/Desktop/ArsTechnicAI/artifacts/swarm-w1'))

INSTALL_JS = r"""
(() => {
  if (window.__cap) return 'already';
  performance.setResourceTimingBufferSize(10000);
  const cap = window.__cap = { errors: [], longtasks: [], lcp: null, cls: 0 };
  const oe = console.error.bind(console);
  console.error = (...a) => { cap.errors.push({ t: Math.round(performance.now()), msg: a.map(String).join(' ').slice(0, 300) }); oe(...a); };
  addEventListener('error', e => cap.errors.push({ t: Math.round(performance.now()), msg: String(e.message).slice(0, 300) }));
  addEventListener('unhandledrejection', e => cap.errors.push({ t: Math.round(performance.now()), msg: 'unhandled: ' + String(e.reason).slice(0, 300) }));
  try { new PerformanceObserver(l => l.getEntries().forEach(e => cap.longtasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { const e = l.getEntries().pop(); if (e) cap.lcp = Math.round(e.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) cap.cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  return 'installed';
})()
"""

TECH_JS = r"""
(() => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; };
  const label = el => ((el.innerText || '').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').slice(0, 60);
  const ctrls = [...document.querySelectorAll('button, a[href], [role=button], input, select, textarea')].filter(vis).map(el => {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return { tag: el.tagName.toLowerCase(), label: label(el), type: el.type || undefined, pressed: el.getAttribute('aria-pressed') || undefined,
      cls: String(el.className || '').split(' ').map(c => c.replace(/_[A-Za-z0-9-]{5}$/, '')).filter(Boolean).slice(0, 3).join(' '),
      disabled: !!el.disabled, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      font: s.fontSize + ' ' + s.fontWeight, color: s.color, bg: s.backgroundColor, radius: s.borderRadius };
  });
  const dialog = [...document.querySelectorAll('[class*=modal i]')].filter(d => d.getBoundingClientRect().width > 300).pop();
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const paints = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, Math.round(p.startTime)]));
  const res = performance.getEntriesByType('resource');
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,[class*=title i]')].filter(vis).map(h => ({ tag: h.tagName.toLowerCase(), text: label(h), font: getComputedStyle(h).fontSize + ' ' + getComputedStyle(h).fontWeight })).slice(0, 30);
  return JSON.stringify({
    url: location.pathname + location.search, title: document.title, viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, scale: visualViewport.scale },
    domNodes: document.getElementsByTagName('*').length, controlsVisible: ctrls.length, controls: ctrls, headings,
    dialog: dialog ? { cls: String(dialog.className).slice(0, 80), rect: (r => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)])(dialog.getBoundingClientRect()),
      scrollHeight: dialog.scrollHeight, clientHeight: dialog.clientHeight,
      inner: [...dialog.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => ({ cls: String(e.className).slice(0, 60), scrollHeight: e.scrollHeight, clientHeight: e.clientHeight, scrollTop: e.scrollTop })) } : null,
    perf: { domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0), paints, lcp: window.__cap && window.__cap.lcp, cls: window.__cap && +window.__cap.cls.toFixed(4),
      longtasks: window.__cap ? window.__cap.longtasks.slice(-20) : [], resources: res.length, transferKB: Math.round(res.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024),
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, nowMs: Math.round(performance.now()) },
    errors: window.__cap ? window.__cap.errors.slice(-30) : [],
    localStorageKeys: Object.keys(localStorage).slice(0, 40),
  });
})()
"""

def cap_install():
    return js(INSTALL_JS)

def snap(step, note=''):
    """Capture viewport pixels + a technical dump for one journey step."""
    os.makedirs(f'{CAP_ROOT}/blind', exist_ok=True); os.makedirs(f'{CAP_ROOT}/tech', exist_ok=True)
    time.sleep(0.4)
    shot = cdp('Page.captureScreenshot', format='png', _response_timeout=60)
    open(f'{CAP_ROOT}/blind/{step}.png', 'wb').write(base64.b64decode(shot['data']))
    tech = json.loads(js(TECH_JS))
    tech['step'] = step; tech['note'] = note; tech['capturedAt'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    json.dump(tech, open(f'{CAP_ROOT}/tech/{step}.json', 'w'), indent=1)
    return {'step': step, 'controls': tech['controlsVisible'], 'errors': len(tech['errors']), 'dialog': tech['dialog'] and tech['dialog']['rect']}

def click_label(text, scope='document'):
    """Real mouse click on the first visible control whose label matches (case-insensitive)."""
    r = js("""(() => { const t = %s.toLowerCase(); const els = [...%s.querySelectorAll('button,[role=button],a')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
      const el = els.find(e => ((e.innerText||'').trim() || e.getAttribute('aria-label') || '').toLowerCase() === t) || els.find(e => ((e.innerText||'') + ' ' + (e.getAttribute('aria-label')||'')).toLowerCase().includes(t));
      if (!el) return null; el.scrollIntoView({block:'center'}); const b = el.getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; })()""" % (json.dumps(text), scope))
    if not r: return False
    click_at_xy(r[0], r[1]); time.sleep(0.5); return True
