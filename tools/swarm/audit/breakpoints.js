// tools/swarm/audit/breakpoints.js — H6 screen-size checks at the CURRENT viewport. Needs common.js first.
// run.py sets the viewport (Emulation.setDeviceMetricsOverride) and calls this once per size.
// window.__audMinTarget = 24 (default) or 44 (mobile run).
(() => {
  const A = window.__aud;
  const VW = innerWidth, VH = innerHeight, MIN = window.__audMinTarget || 24;
  const de = document.documentElement;
  const all = [...document.body.querySelectorAll('*')].filter(e => !A.inSvg(e));
  const clipsX = s => !/visible/.test(s.overflowX) ;
  // 1. horizontal overflow
  const docOverflow = Math.max(de.scrollWidth, document.body.scrollWidth) > de.clientWidth + 1;
  const culprits = [];
  for (const e of all) {
    if (!A.visible(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.right <= VW + 1 && r.left >= -1) continue;
    // contained by a clipping ancestor that itself fits -> not page overflow
    let contained = false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (clipsX(ps)) { const pr = p.getBoundingClientRect(); if (pr.right <= VW + 1 && pr.left >= -1) { contained = true; break; } }
    }
    if (contained) continue;
    const pos = getComputedStyle(e).position;
    culprits.push({ sel: A.sel(e), css: A.cssOf(e), right: Math.round(r.right), left: Math.round(r.left), w: Math.round(r.width), pos });
  }
  // keep outermost culprits only
  const outer = culprits.filter(c => !culprits.some(o => o !== c && c.sel.startsWith(o.sel + ' > ')));
  // 2. clipped text: element with own text, overflow clipping, content larger than box
  const clipped = [];
  for (const e of all) {
    if (!A.visible(e)) continue;
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own || e.id === '__next-route-announcer__' || (e.clientWidth <= 1 && e.clientHeight <= 1)) continue;
    const s = getComputedStyle(e);
    const cx = !/visible/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1;
    const cy = !/visible/.test(s.overflowY) && !/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1;
    if (!cx && !cy) continue;
    clipped.push({ sel: A.sel(e), css: A.cssOf(e), text: A.label(e), axis: (cx ? 'x' : '') + (cy ? 'y' : ''),
      ellipsis: s.textOverflow === 'ellipsis' || +s.webkitLineClamp > 0, title: !!e.closest('[title]'),
      scroll: [e.scrollWidth, e.scrollHeight], client: [e.clientWidth, e.clientHeight] });
  }
  // 3. controls: size, spacing exception (WCAG 2.5.8), clipping by viewport/ancestors
  const CTRL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=checkbox], [role=switch], [role=slider], [role=option], [role=radio], [tabindex]:not([tabindex="-1"])';
  const ctrls = [...document.querySelectorAll(CTRL)].filter(e => A.visible(e) && !e.closest('[aria-hidden=true]') && !e.closest('[inert]'));
  const boxes = ctrls.map(e => e.getBoundingClientRect());
  const small = [], clippedCtrl = [], offscreen = []; let occluded = 0;
  ctrls.forEach((e, i) => {
    const r = boxes[i];
    if (r.bottom < 0 || r.top > VH * 3) return;
    // visible area after clipping ancestors + viewport (x only for viewport; y handled by scroll)
    let L = Math.max(r.left, 0), R = Math.min(r.right, VW), T = r.top, B = r.bottom, scrollable = false;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (/visible/.test(ps.overflowX) && /visible/.test(ps.overflowY)) continue;
      const pr = p.getBoundingClientRect();
      if (/auto|scroll/.test(ps.overflowX + ps.overflowY)) scrollable = true;
      if (!/visible/.test(ps.overflowX)) { L = Math.max(L, pr.left); R = Math.min(R, pr.right); }
      if (!/visible/.test(ps.overflowY)) { T = Math.max(T, pr.top); B = Math.min(B, pr.bottom); }
    }
    const area = Math.max(0, R - L) * Math.max(0, B - T), full = r.width * r.height;
    if (area === 0 && !scrollable && r.top < VH && r.bottom > 0) offscreen.push({ sel: A.sel(e), css: A.cssOf(e), label: A.label(e), rect: A.rect(e) });
    if (area > 0 && area < full * 0.98) clippedCtrl.push({ sel: A.sel(e), label: A.label(e), visiblePct: Math.round(100 * area / full), scrollable, rect: A.rect(e) });
    if (area === 0) return; // fully hidden (scrolled away / clipped) — not judged for size
    { const cx = (L + R) / 2, cy = (Math.max(T, 0) + Math.min(B, VH)) / 2; if (cy > 0 && cy < VH) { const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== e && !e.contains(hit) && !hit.contains(e)) { occluded++; return; } } }
    if (r.width < MIN || r.height < MIN) {
      // WCAG 2.5.8 spacing exception: a MIN-diameter circle centred on the target must not intersect another target,
      // nor the MIN circle of another undersized target (=> centre distance >= MIN to undersized neighbours).
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let ok = true;
      boxes.forEach((b, j) => { if (j === i || ctrls[j].contains(e) || e.contains(ctrls[j]) || b.width === 0) return;
        const edge = Math.hypot(Math.max(b.left - cx, 0, cx - b.right), Math.max(b.top - cy, 0, cy - b.bottom));
        const undersized = b.width < MIN || b.height < MIN;
        const centre = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy);
        if (edge < MIN / 2 || (undersized && centre < MIN)) ok = false; });
      small.push({ sel: A.sel(e), css: A.cssOf(e), label: A.label(e), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        spacingException: ok, inline: getComputedStyle(e).display === 'inline', inCanvas: A.inCanvas(e), rect: A.rect(e) });
    }
  });
  // 4. visual vs DOM order, first 20 on-screen controls
  const notOccluded = e => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(Math.min(VW - 1, Math.max(0, r.left + r.width / 2)), Math.min(VH - 1, Math.max(0, r.top + r.height / 2))); return !h || h === e || e.contains(h) || h.contains(e); };
  const onScreen = ctrls.map((e, i) => ({ e, r: boxes[i] })).filter(o => o.r.bottom > 0 && o.r.top < VH && o.r.right > 0 && o.r.left < VW && notOccluded(o.e)).slice(0, 20);
  // Local reading order: for DOM pair (i<j) in the same row band (y-overlap > half the smaller height) j must not be left
  // of i (LTR); in the same column (x-overlap, no y-overlap) j must not be above i. Pairs in different regions are ignored.
  const inv = [];
  for (let i = 0; i < onScreen.length; i++) for (let j = i + 1; j < onScreen.length; j++) {
    const a = onScreen[i].r, b = onScreen[j].r;
    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    if (oy > Math.min(a.height, b.height) / 2) { if (b.right <= a.left + 1) inv.push([i, j, 'row']); }
    else if (ox > 0 && b.bottom <= a.top + 1) inv.push([i, j, 'col']);
  }
  const inversions = inv.length;
  // row-band visual sequence (for cross-breakpoint comparison)
  const rows = [];
  onScreen.slice().sort((a, b) => a.r.top - b.r.top).forEach(o => {
    const row = rows.find(rw => Math.abs(rw.cy - (o.r.top + o.r.height / 2)) < Math.max(8, o.r.height / 2));
    if (row) row.items.push(o); else rows.push({ cy: o.r.top + o.r.height / 2, items: [o] });
  });
  const visual = rows.flatMap(rw => rw.items.sort((a, b) => a.r.left - b.r.left));
  const domIdx = new Map(onScreen.map((o, i) => [o.e, i]));
  const vo = visual.map(o => domIdx.get(o.e));
  const reordered = onScreen.filter(o => { for (let p = o.e, k = 0; p && k < 6; p = p.parentElement, k++) { const s = getComputedStyle(p);
    if ((s.order && s.order !== '0') || /reverse/.test(s.flexDirection)) return true; } return false; }).map(o => A.label(o.e));
  return JSON.stringify({
    tool: 'breakpoints', url: location.pathname + location.search, vp: [VW, VH, devicePixelRatio], minTarget: MIN,
    horizontalOverflow: docOverflow, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth,
    overflowCulprits: outer.slice(0, 25), overflowCulpritCount: outer.length,
    clippedText: clipped.slice(0, 60), clippedTextCount: clipped.length, clippedTextNoEllipsis: clipped.filter(c => !c.ellipsis).length,
    controls: ctrls.length, occludedControls: occluded, smallTargets: small, smallCount: small.length,
    smallNoException: small.filter(s => !s.spacingException && !s.inline && !s.inCanvas).length,
    smallChrome: small.filter(s => !s.inCanvas).length, smallInCanvas: small.filter(s => s.inCanvas).length,
    under24: small.filter(s => s.w < 24 || s.h < 24).length,
    clippedControls: clippedCtrl.slice(0, 40), clippedControlCount: clippedCtrl.length, clippedControlNonScroll: clippedCtrl.filter(c => !c.scrollable).length,
    offscreenControls: offscreen.slice(0, 30), offscreenCount: offscreen.length,
    order: { domLabels: onScreen.map(o => A.label(o.e)), visualLabels: visual.map(o => A.label(o.e)), visualToDom: vo, inversions,
      inversionPairs: inv.slice(0, 15).map(([i, j, k]) => [A.label(onScreen[i].e), A.label(onScreen[j].e), k]), cssReordered: reordered },
  });
})()
