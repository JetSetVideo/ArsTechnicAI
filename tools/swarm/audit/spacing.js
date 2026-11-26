// tools/swarm/audit/spacing.js — H5 equal spacing. Needs common.js first. Returns a JSON string.
// For every flex/grid container: take runs of >=3 DOM-adjacent visible children of the same role (a different-role
// visible child in between breaks the run). Split the run into lines (row: same top band; column: same left band).
// Gap = next.leading edge - prev.trailing edge along the main axis (getBoundingClientRect). spread = max - min.
// FAIL = spread > 1 px on one line (wrapping lines are measured separately, never compared across lines).
// declared = the container's distribution rule: gap / justify-content / equal-fr grid tracks.
(() => {
  const A = window.__aud;
  const root = window.__audRoot ? document.querySelector(window.__audRoot) : document.body;
  if (!root) return JSON.stringify({ error: 'root not found' });
  const res = [];
  for (const c of [root, ...root.querySelectorAll('*')]) {
    if (A.inSvg(c)) continue;
    const s = getComputedStyle(c);
    if (!/flex|grid/.test(s.display) || !A.visible(c)) continue;
    const kids = [...c.children].filter(k => A.visible(k) && !['absolute', 'fixed'].includes(getComputedStyle(k).position));
    if (kids.length < 3) continue;
    // runs of adjacent same-role children
    const runs = []; let cur = [];
    kids.forEach(k => { if (cur.length && A.role(cur[0]) !== A.role(k)) { runs.push(cur); cur = []; } cur.push(k); });
    runs.push(cur);
    // INFO: same-role children split by other siblings (grouping rhythm) — gaps between consecutive same-role boxes
    const byRole = {}; kids.forEach(k => (byRole[A.role(k)] = byRole[A.role(k)] || []).push(k));
    for (const [rl, ks] of Object.entries(byRole)) {
      if (ks.length < 3 || runs.some(r => r.length === ks.length && A.role(r[0]) === rl)) continue;
      const rr = ks.map(k => k.getBoundingClientRect());
      const row = rr.every(r => Math.abs(r.top - rr[0].top) < 2), col = rr.every(r => Math.abs(r.left - rr[0].left) < 2);
      if (!row && !col) continue;
      const gaps = rr.slice(1).map((b, i) => +(row ? b.left - rr[i].right : b.top - rr[i].bottom).toFixed(2));
      res.push({ container: A.sel(c), css: A.cssOf(c), role: rl, primitive: A.primitive(rl), childCss: A.cssOf(ks[0]), axis: row ? 'row' : 'column', kind: 'grouped', n: ks.length,
        gaps, spread: +(Math.max(...gaps) - Math.min(...gaps)).toFixed(2), fail: false, labels: ks.slice(0, 10).map(A.label),
        separators: kids.filter(k => A.role(k) !== rl).map(k => A.role(k)).slice(0, 6) });
    }
    const isGrid = /grid/.test(s.display);
    const tracks = s.gridTemplateColumns;
    const trackList = tracks && tracks !== 'none' ? tracks.split(' ').map(parseFloat) : [];
    const equalTracks = trackList.length > 1 && Math.max(...trackList) - Math.min(...trackList) <= 1;
    for (const run of runs) {
      if (run.length < 3) continue;
      const rs = run.map(k => k.getBoundingClientRect());
      const sameTop = rs.every(r => Math.abs(r.top - rs[0].top) < 2) || rs.every(r => Math.abs(r.top + r.height / 2 - (rs[0].top + rs[0].height / 2)) < 2);
      const sameLeft = rs.every(r => Math.abs(r.left - rs[0].left) < 2);
      let axis = s.flexDirection && s.flexDirection.startsWith('column') && !isGrid ? 'column' : 'row';
      if (sameLeft && !sameTop) axis = 'column';
      if (sameTop) axis = 'row';
      // split into lines
      const lines = []; let line = [0];
      for (let i = 1; i < rs.length; i++) {
        const a = rs[line[line.length - 1]], b = rs[i];
        const same = axis === 'row' ? (b.top < a.bottom - 1 && b.bottom > a.top + 1) : (b.left < a.right - 1 && b.right > a.left + 1);
        if (same) line.push(i); else { lines.push(line); line = [i]; }
      }
      lines.push(line);
      const wraps = lines.length > 1;
      lines.forEach((ln, li) => {
        if (ln.length < 3) return;
        const ord = ln.slice().sort((i, j) => axis === 'row' ? rs[i].left - rs[j].left : rs[i].top - rs[j].top);
        const gaps = [];
        for (let k = 1; k < ord.length; k++) {
          const a = rs[ord[k - 1]], b = rs[ord[k]];
          gaps.push(+(axis === 'row' ? b.left - a.right : b.top - a.bottom).toFixed(2));
        }
        const spread = +(Math.max(...gaps) - Math.min(...gaps)).toFixed(2);
        // sizes too (equal-track check): main-axis size spread
        const sizes = ord.map(i => +(axis === 'row' ? rs[i].width : rs[i].height).toFixed(1));
        const declared = [];
        const g = axis === 'row' ? s.columnGap : s.rowGap;
        if (g && g !== 'normal' && parseFloat(g) > 0) declared.push('gap:' + g);
        if (!isGrid && s.justifyContent && !/normal|flex-start|start|left/.test(s.justifyContent)) declared.push('justify:' + s.justifyContent);
        if (isGrid && trackList.length) declared.push((equalTracks ? 'equal-tracks:' : 'tracks:') + tracks.slice(0, 60));
        const margins = ord.map(i => { const k = getComputedStyle(run[i]); return axis === 'row' ? [k.marginLeft, k.marginRight].join('/') : [k.marginTop, k.marginBottom].join('/'); });
        res.push({
          container: A.sel(c), css: A.cssOf(c), role: A.role(run[0]), primitive: A.primitive(A.role(run[0])), childCss: A.cssOf(run[0]), axis, line: li, lines: lines.length, wraps,
          n: ord.length, gaps, spread, min: Math.min(...gaps), max: Math.max(...gaps), sizes,
          sizeSpread: +(Math.max(...sizes) - Math.min(...sizes)).toFixed(1),
          declared, noRule: declared.length === 0, marginsVary: new Set(margins).size > 1,
          fail: spread > 1,
          bbox: (() => { const b = ord.map(i => rs[i]); const x = Math.min(...b.map(r => r.left)), y = Math.min(...b.map(r => r.top));
            return [Math.round(x), Math.round(y), Math.round(Math.max(...b.map(r => r.right)) - x), Math.round(Math.max(...b.map(r => r.bottom)) - y)]; })(),
          labels: ord.slice(0, 8).map(i => A.label(run[i])),
        });
      });
    }
  }
  res.sort((a, b) => (b.fail - a.fail) || b.spread - a.spread);
  return JSON.stringify({ tool: 'spacing', url: location.pathname + location.search, vp: [innerWidth, innerHeight, devicePixelRatio],
    sets: res.filter(r => r.kind !== 'grouped').length, grouped: res.filter(r => r.kind === 'grouped').length, fails: res.filter(r => r.fail).length, noRule: res.filter(r => r.noRule).length, results: res });
})()
