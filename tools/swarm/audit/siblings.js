// tools/swarm/audit/siblings.js — H1 sibling-property variance. Needs common.js first. Returns a JSON string.
// For each parent with >=2 visible element children, group children by role (common.js) and, per computed property,
// classify differences:  STATE   = uniform inside every state-signature subgroup (aria-pressed/selected/current/
//                                   checked/expanded, data-state, :disabled, :focus) but differs across them;
//                        VARIANT = uniform inside every modifier-class subgroup (e.g. tab vs tab+tabActive) but differs;
//                        UNEXPLAINED = differs inside a subgroup with identical state + modifiers.
// Optional: window.__audRoot = CSS selector limiting the scan (e.g. the modal).
(() => {
  const A = window.__aud;
  const PROPS = ['font-size', 'font-weight', 'font-family', 'line-height', 'letter-spacing', 'color', 'background-color',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-color',
    'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'height', 'min-height', 'box-shadow', 'opacity',
    'text-decoration-line', 'text-transform', 'row-gap', 'column-gap'];
  // weight: token-able visual props count 1, geometry that content may legitimately drive counts 0.5
  const W = p => (p === 'height' ? 0.5 : 1);
  const root = window.__audRoot ? document.querySelector(window.__audRoot) : document.body;
  if (!root) return JSON.stringify({ error: 'root not found: ' + window.__audRoot });
  const out = [];
  let parents = 0, groups = 0;
  const all = [root, ...root.querySelectorAll('*')];
  for (const p of all) {
    if (A.inSvg(p) || p.tagName === 'svg' || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') continue;
    const kids = [...p.children].filter(k => !A.inSvg(k) && k.tagName !== 'svg' && A.visible(k));
    if (kids.length < 2) continue;
    parents++;
    const byRole = {};
    kids.forEach(k => (byRole[A.role(k)] = byRole[A.role(k)] || []).push(k));
    for (const [role, els] of Object.entries(byRole)) {
      if (els.length < 2) continue;
      groups++;
      const cs = els.map(e => getComputedStyle(e));
      const sig = els.map(e => A.stateSig(e));
      const mod = els.map(e => A.modifiers(e));
      const dat = els.map(e => A.dataSig(e));
      const unexplained = [], state = [], variant = [], data = [];
      for (const prop of PROPS) {
        const vals = cs.map(s => s.getPropertyValue(prop));
        if (new Set(vals).size < 2) continue;
        const uniformWithin = keyFn => {
          const m = {};
          vals.forEach((v, i) => { const k = keyFn(i); (m[k] = m[k] || new Set()).add(v); });
          return Object.values(m).every(s => s.size === 1);
        };
        const tally = {};
        vals.forEach((v, i) => { const k = v; tally[k] = tally[k] || []; tally[k].push(i); });
        const values = Object.entries(tally).map(([v, idx]) => ({ v, n: idx.length, who: idx.slice(0, 4).map(i => A.label(els[i]) || '#' + i) }));
        if (uniformWithin(i => sig[i] + '|' + mod[i])) {
          if (uniformWithin(i => mod[i])) {
            const keys = [...new Set(mod)];
            variant.push({ prop, values, by: 'modifier', keys, classState: keys.some(k => A.STATEY.test(k)) });
          }
          else if (uniformWithin(i => sig[i])) state.push({ prop, values, keys: [...new Set(sig)] });
          else state.push({ prop, values, keys: [...new Set(sig.map((s, i) => s + '|' + mod[i]))], mixed: true });
        } else if (uniformWithin(i => sig[i] + '|' + mod[i] + '|' + dat[i])) data.push({ prop, values, keys: [...new Set(dat)].slice(0, 6) });
        else unexplained.push({ prop, values });
      }
      if (!unexplained.length && !state.length && !variant.length && !data.length) continue;
      out.push({
        parent: A.sel(p), role, primitive: A.primitive(role), css: A.cssOf(els[0]), n: els.length, inCanvas: A.inCanvas(p),
        score: +unexplained.reduce((a, d) => a + W(d.prop), 0).toFixed(1),
        unexplained, state, variant, data,
        rects: els.slice(0, 12).map(A.rect),
        bbox: (() => { const r = els.map(e => e.getBoundingClientRect()); const x = Math.min(...r.map(b => b.left)), y = Math.min(...r.map(b => b.top));
          return [Math.round(x), Math.round(y), Math.round(Math.max(...r.map(b => b.right)) - x), Math.round(Math.max(...r.map(b => b.bottom)) - y)]; })(),
      });
    }
  }
  out.sort((a, b) => b.score - a.score || b.unexplained.length - a.unexplained.length);
  return JSON.stringify({
    tool: 'siblings', url: location.pathname + location.search, vp: [innerWidth, innerHeight, devicePixelRatio],
    parentsScanned: parents, roleGroups: groups,
    groupsWithUnexplained: out.filter(g => g.unexplained.length).length,
    unexplainedProps: out.reduce((a, g) => a + g.unexplained.length, 0),
    stateProps: out.reduce((a, g) => a + g.state.length, 0),
    variantProps: out.reduce((a, g) => a + g.variant.length, 0),
    classStateProps: out.reduce((a, g) => a + g.variant.filter(v => v.classState).length, 0),
    dataProps: out.reduce((a, g) => a + g.data.length, 0),
    unexplainedPropsOutsideCanvas: out.filter(g => !g.inCanvas).reduce((a, g) => a + g.unexplained.length, 0),
    groups: out,
  });
})()
