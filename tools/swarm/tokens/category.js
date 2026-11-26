// category.js — white-on-fill contrast and on/off edge contrast for every category hue (evaluated in demo.html).
(async () => {
  const CATS = ["create", "sources", "write", "generate", "edit", "sequence", "sound", "publish", "library", "system"];
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const toRgb = (s) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; };
  const stage = over(toRgb(getComputedStyle(document.getElementById("stage")).backgroundColor), [7, 7, 12, 1]);
  const out = {};
  for (const fam of ["chip", "btn-primary", "btn-secondary", "btn-ghost", "btn-danger", "icon-btn", "tool", "tab", "menu-item", "layer-row", "card", "panel", "toast"]) {
    await new Promise((r) => setTimeout(r, 0));
    const el = document.getElementById("t-" + fam); const row = {};
    const side = fam === "tab" ? "borderBottomColor" : "borderTopColor";
    for (const c of CATS) {
      el.dataset.cat = c; const r = {};
      for (const s of ["rest", "hover", "selected", "selected-hover", "selected-focus"]) {
        el.dataset.f = s; el.getAnimations().forEach((a) => a.finish());
        const cs = getComputedStyle(el); const bg = over(toRgb(cs.backgroundColor), stage); const fg = over(toRgb(cs.color), bg);
        r[s] = Math.round(cr(fg, bg) * 100) / 100;
      }
      el.dataset.f = "rest"; el.getAnimations().forEach((a) => a.finish());
      const restE = over(toRgb(getComputedStyle(el)[side]), stage);
      el.dataset.f = "selected"; el.getAnimations().forEach((a) => a.finish());
      r.onVsOffEdge = Math.round(cr(over(toRgb(getComputedStyle(el)[side]), stage), restE) * 100) / 100;
      row[c] = r;
    }
    el.removeAttribute("data-cat"); el.dataset.f = "rest"; el.getAnimations().forEach((a) => a.finish());
    out[fam] = row;
  }
  return JSON.stringify(out);
})()
