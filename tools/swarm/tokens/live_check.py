# tools/swarm/tokens/live_check.py — LIVE adoption + morph proof per surface (lane tokensmith, H1-B).
# exec() inside browser_exec against http://127.0.0.1:3010:
#   import os; exec(open(os.path.expanduser('~/Desktop/ArsTechnicAI/tools/swarm/tokens/live_check.py')).read())
#   print(live('HOME'))          # HOME | CREATE | SHOP | STUDIO  -> artifacts/h1/tokensmith/live-<SURFACE>.json
# Per surface at 1440×900: paint-check.js (paintMismatches, adoptionPct; CREATE scoped to [role=dialog]), then for up to 3
# adopted, visible elements of distinct families: flip a non-destructive state attribute (data-state~="on", inputs
# aria-invalid), pause every CSSTransition at 50 % and sample painted bg / fg / edge / glow at 0, 50, 100 %. morph = the
# 50 % sample differs from both ends in ≥ 1 painted property. Then the same flip under prefers-reduced-motion: reduce
# (moving families must paint translate/scale `none`; colour transitions must still run). Attributes are restored.
import json, os, time
REPO = os.path.expanduser('~/Desktop/ArsTechnicAI')
exec(open(f'{REPO}/tools/swarm/audit/run.py').read())  # REACH, set_size, BASE
TOK = f'{REPO}/tools/swarm/tokens'
OUTT = f'{REPO}/artifacts/h1/tokensmith'

PAINT_SCOPED = """((root) => { const R = root ? document.querySelector(root) : document; if (!R) return JSON.stringify({error:'no root '+root});
  const qsa = document.querySelectorAll.bind(document); document.querySelectorAll = (s) => R.querySelectorAll(s);
  try { return (
%s
  ); } finally { document.querySelectorAll = qsa; } })(%s)"""

MORPH = r"""((reduce) => {
  const FAM = /\bgn-(btn|icon-btn|chip|tab|input|slider|panel|card|menu-item|layer-row|tool|dialog|toast)\b/;
  const PREF = ['chip','btn','tab','tool','icon-btn','layer-row','menu-item','input','card','panel'];
  const vis = (e) => { const b = e.getBoundingClientRect(); if (b.width < 4 || b.height < 4 || b.right < 0 || b.bottom < 0 || b.left > innerWidth || b.top > innerHeight) return false;
    const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!h && (e === h || e.contains(h) || h.contains(e)); };
  const all = [...document.querySelectorAll('[class]')].filter((e) => FAM.test(String(e.className.baseVal ?? e.className)) && vis(e));
  const byFam = {}; for (const e of all) { const f = String(e.className.baseVal ?? e.className).match(FAM)[1]; (byFam[f] ||= []).push(e); }
  const pick = []; for (const f of PREF) if (byFam[f]) { const e = byFam[f].find((x) => !x.matches('[data-variant=primary],[data-variant=danger],[aria-pressed=true],[aria-selected=true],[aria-checked=true],[aria-current]:not([aria-current=false]),:disabled,[aria-disabled=true]')) || byFam[f][0]; pick.push([f, e]); if (pick.length === 3) break; }
  const paint = (e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color, edge: c.borderBottomColor, shadow: c.boxShadow.slice(0, 60), scale: c.scale, translate: c.translate, weight: c.fontWeight }; };
  const out = [];
  for (const [f, e] of pick) {
    e.getAnimations().forEach((a) => a.finish());
    const isInput = f === 'input' || f === 'slider';
    const attr = isInput ? 'aria-invalid' : 'data-state';
    const had = e.getAttribute(attr);
    const before = paint(e);
    if (isInput) e.setAttribute('aria-invalid', 'true'); else e.setAttribute('data-state', ((had || '') + ' on').trim());
    getComputedStyle(e).backgroundColor;
    const an = e.getAnimations().filter((a) => a.transitionProperty);
    const props = an.map((a) => a.transitionProperty);
    an.forEach((a) => { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.5; });
    const mid = paint(e);
    const durs = [...new Set(an.map((a) => Math.round(a.effect.getComputedTiming().duration)))];
    an.forEach((a) => a.finish());
    const after = paint(e);
    if (had === null) e.removeAttribute(attr); else e.setAttribute(attr, had);
    e.getAnimations().forEach((a) => a.finish());
    const restored = JSON.stringify(paint(e)) === JSON.stringify(before);
    const changed = Object.keys(before).filter((k) => before[k] !== after[k]);
    const morphed = changed.filter((k) => mid[k] !== before[k] && mid[k] !== after[k]);
    out.push({ fam: f, el: `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ').filter((c) => !c.startsWith('gn-')).slice(0, 1).join('')} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20)}"`,
      flip: isInput ? 'aria-invalid=true' : 'data-state~=on', transitions: props.length, durMs: durs, gnVarTransitions: props.filter((p) => p.startsWith('--gn-s-')).length,
      allProp: props.includes('all'), changed, morphed, morph: morphed.length > 0, before, mid, after, restored, reduce });
  }
  return JSON.stringify(out);
})(%s)"""


def _paint(root=None):
    src = open(f'{TOK}/paint-check.js').read().strip().rstrip(';')
    return json.loads(js(PAINT_SCOPED % (src, json.dumps(root)) if root else src))


def _move_probe():
    """Force :active on the first visible moving-family element (btn/chip/icon-btn/tool) and read the scale variable vs the
    painted `scale` at 50 % of the press transition. Reduced motion must paint `none` while the variable still changes."""
    ok = js("""(() => { document.querySelectorAll('[data-ts-probe]').forEach(e => e.removeAttribute('data-ts-probe'));
      const e = [...document.querySelectorAll('.gn-btn,.gn-chip,.gn-icon-btn,.gn-tool')].find(x => { const b = x.getBoundingClientRect(); return b.width > 4 && b.top >= 0 && b.bottom <= innerHeight && !x.matches(':disabled,[aria-disabled=true]'); });
      if (!e) return null; e.setAttribute('data-ts-probe', '1'); e.getAnimations().forEach(a => a.finish()); return e.className.match(/gn-[a-z-]+/)[0]; })()""")
    if not ok: return None
    cdp('DOM.enable'); cdp('CSS.enable')
    nid = cdp('DOM.querySelector', nodeId=cdp('DOM.getDocument', depth=0)['root']['nodeId'], selector='[data-ts-probe]')['nodeId']
    cdp('CSS.forcePseudoState', nodeId=nid, forcedPseudoClasses=['active'])
    r = js("""(() => { const e = document.querySelector('[data-ts-probe]'); const an = e.getAnimations();
      an.forEach(a => { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.5; }); const c = getComputedStyle(e);
      const mid = {scaleVar: c.getPropertyValue('--gn-s-scale').trim(), scale: c.scale, translate: c.translate};
      an.forEach(a => a.finish()); const c2 = getComputedStyle(e);
      return {mid, end: {scaleVar: c2.getPropertyValue('--gn-s-scale').trim(), scale: c2.scale, translate: c2.translate}}; })()""")
    cdp('CSS.forcePseudoState', nodeId=nid, forcedPseudoClasses=[])
    js("(() => { const e = document.querySelector('[data-ts-probe]'); e.getAnimations().forEach(a => a.finish()); e.removeAttribute('data-ts-probe'); })()")
    r['fam'] = ok
    return r


def live(surface, w=1440):
    REACH[surface]()
    if surface == 'CREATE':
        for _ in range(3):
            if js("!!document.querySelector('[role=dialog]')"): break
            time.sleep(1.0); _click_text('New Project'); time.sleep(1.2)
    set_size(w); time.sleep(0.8)
    root = '[role=dialog]' if surface == 'CREATE' else None
    res = {'surface': surface, 'w': w, 'url': js('location.pathname + location.search')}
    res['paint'] = _paint(root)
    cdp('Emulation.setEmulatedMedia', features=[])
    res['morph'] = json.loads(js(MORPH % 'false'))
    cdp('Emulation.setEmulatedMedia', features=[{'name': 'prefers-reduced-motion', 'value': 'reduce'}]); time.sleep(0.3)
    res['reduced'] = json.loads(js(MORPH % 'true'))
    cdp('Emulation.setEmulatedMedia', features=[])
    res['move'] = {'normal': _move_probe(), 'reduced': None}
    cdp('Emulation.setEmulatedMedia', features=[{'name': 'prefers-reduced-motion', 'value': 'reduce'}]); time.sleep(0.3)
    res['move']['reduced'] = _move_probe()
    cdp('Emulation.setEmulatedMedia', features=[])
    m, r = res['morph'], res['reduced']
    res['summary'] = {
        'gnElements': res['paint'].get('gnElements'), 'controls': res['paint'].get('controls'), 'adopted': res['paint'].get('adopted'),
        'adoptionPct': res['paint'].get('adoptionPct'), 'paintMismatches': res['paint'].get('paintMismatches'),
        'morphOk': f"{sum(x['morph'] for x in m)}/{len(m)}", 'families': [x['fam'] for x in m],
        'reducedNoMove': all(x['after']['scale'] in ('none', '1') and x['after']['translate'] in ('none', '0px') for x in r),
        'movePressed': res['move'],
        'reducedColourKept': f"{sum(x['morph'] for x in r)}/{len(r)}", 'restored': all(x['restored'] for x in m + r)}
    os.makedirs(OUTT, exist_ok=True)
    open(f'{OUTT}/live-{surface}.json', 'w').write(json.dumps(res, indent=1))
    return res['summary']
