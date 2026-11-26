// paint-check.js — run on a live surface (browser_exec js(open(...).read())). For every .gn-* element: does the painted
// background / text / border / font-weight equal the state variables? A mismatch means component CSS is painting state
// over the layer (R-tokensmith-6). Also lists interactive controls that carry no gn-* family (adoption ratio).
(() => {
  const FAM = /\bgn-(btn|icon-btn|chip|tab|input|slider|panel|card|menu-item|layer-row|tool|dialog|toast)\b/;
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (s) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(","); };
  const els = [...document.querySelectorAll("[class]")].filter((e) => FAM.test(e.className.baseVal ?? e.className));
  const bad = [];
  for (const e of els) {
    e.getAnimations().forEach((a) => a.finish());
    const c = getComputedStyle(e), v = (n) => c.getPropertyValue("--gn-s-" + n).trim();
    const fam = (e.className.baseVal ?? e.className).match(FAM)[1];
    const side = fam === "tab" ? "borderBottomColor" : "borderTopColor";
    const checks = {
      bg: rgba(c.backgroundColor) === rgba(v("bg")),
      fg: fam === "slider" || rgba(c.color) === rgba(v("fg")),
      edge: rgba(c[side]) === rgba(v("edge")),
      weight: Math.abs(Number(c.fontWeight) - Number(v("weight"))) < 1,
      noTransitionAll: !/\ball\b/.test(c.transitionProperty),
    };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    if (failed.length) bad.push({ fam, cls: String(e.className.baseVal ?? e.className).slice(0, 80), failed });
  }
  const controls = [...document.querySelectorAll("button, [role=button], [role=tab], [role=menuitem], [role=option], [role=treeitem], [role=radio], [role=checkbox], [role=switch], input:not([type=hidden]), select, textarea")]
    .filter((e) => e.getClientRects().length);
  const unadopted = controls.filter((e) => !FAM.test(e.className.baseVal ?? e.className));
  return JSON.stringify({
    gnElements: els.length, paintMismatches: bad.length, mismatchSample: bad.slice(0, 15),
    controls: controls.length, adopted: controls.length - unadopted.length,
    adoptionPct: controls.length ? Math.round((1000 * (controls.length - unadopted.length)) / controls.length) / 10 : 0,
    unadoptedSample: unadopted.slice(0, 15).map((e) => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(" ")[0]} "${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 24)}"`),
  });
})()
