// tools/swarm/audit/overlap.js — SHOP: how much of the node graph hides under the inspector (Q-director-1 / R-auditor-14).
// Run with measure('overlap') on /project/<id> with a node selected (inspector open). Returns a JSON string.
(() => {
  const ins = [...document.querySelectorAll('[class*=WorkshopFlow_inspector__]')].find(e => e.getBoundingClientRect().width > 100);
  if (!ins) return JSON.stringify({ tool: 'overlap', inspector: null });
  const I = ins.getBoundingClientRect();
  let area = 0, n = 0, full = 0, tot = 0; const per = [];
  document.querySelectorAll('[data-node][data-node-id]').forEach(e => {
    const r = e.getBoundingClientRect(); if (r.width < 1) return; tot++;
    const w = Math.min(r.right, I.right) - Math.max(r.left, I.left), h = Math.min(r.bottom, I.bottom) - Math.max(r.top, I.top);
    if (w > 0 && h > 0) { area += w * h; n++; const pct = Math.round(100 * w * h / (r.width * r.height)); if (pct >= 99) full++; per.push([e.getAttribute('data-node-id').slice(0, 8), pct]); }
  });
  return JSON.stringify({ tool: 'overlap', vp: [innerWidth, innerHeight], inspector: [Math.round(I.x), Math.round(I.y), Math.round(I.width), Math.round(I.height)],
    nodes: tot, overlapped: n, fullyHidden: full, area: Math.round(area), pctOfInspector: +(100 * area / (I.width * I.height)).toFixed(1), perNode: per,
    zoom: (document.querySelector('[class*=zoomLabel]') || {}).innerText });
})()
