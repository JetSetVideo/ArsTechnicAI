// measure.js — evaluated in demo.html (file://). Returns JSON string with all proofs.
(async () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const VARS = ["bg", "fg", "edge", "edge-w", "glow", "glow-r", "inner", "lift", "scale", "opacity", "ring", "ring-w", "weight"];
  const STATES = ["rest", "empty", "ancestor", "suggested", "hover", "active", "selected", "selected-hover", "focus", "selected-focus", "error", "loading", "disabled"];
  const FOCUSY = new Set(["focus", "selected-focus"]);
  const HOT = new Set(["menu-item", "layer-row", "tool"]);
  const num = (s) => (s.match(/-?[\d.]+(e-?\d+)?/g) || []).map(Number);
  function col(s) {
    s = s.trim();
    if (s === "transparent") return [0, 0, 0, 0];
    let m = s.match(/^color\(srgb ([^)]*)\)$/);
    if (m) { const p = m[1].split("/"); const c = num(p[0]).map((x) => x * 255); return [...c, p[1] ? Number(p[1]) : 1]; }
    m = s.match(/^rgba?\(([^)]*)\)$/);
    if (m) { const v = num(m[1]); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; }
    return null;
  }
  const vec = (s) => col(s) || num(s);
  const same = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-5);
  const over = (fg, bg) => { const a = fg[3]; return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const r2 = (x) => Math.round(x * 100) / 100;
  const read = (el) => { const cs = getComputedStyle(el); const o = {}; for (const v of VARS) o[v] = cs.getPropertyValue("--gn-s-" + v).trim(); return o; };
  const settle = (el) => el.getAnimations().forEach((a) => a.finish());
  const setState = (el, s) => { el.dataset.f = s; getComputedStyle(el).color; };

  const page = col(getComputedStyle(document.body).backgroundColor);
  const stageRaw = col(getComputedStyle(document.getElementById("stage")).backgroundColor);
  const stage = over(stageRaw, page);
  const stageWhite = over(stageRaw, [255, 255, 255, 1]);

  // 1. any-to-any interpolation matrix
  const matrix = {}, fails = [], samples = {};
  for (const el of document.querySelectorAll('[id^="t-"]')) {
    await tick();
    const fam = el.id.slice(2);
    let pairs = 0, changed = 0, interp = 0, ringInstant = 0, kbdInstant = 0, snaps = 0;
    for (const A of STATES) for (const B of STATES) {
      if (A === B) continue;
      pairs++;
      setState(el, A); settle(el);
      const a = read(el);
      setState(el, B);
      const anims = el.getAnimations();
      for (const an of anims) { an.pause(); an.currentTime = an.effect.getComputedTiming().duration / 2; }
      const m = read(el);
      settle(el);
      const b = read(el);
      for (const v of VARS) {
        if (a[v] === b[v]) continue;
        changed++;
        const va = vec(a[v]), vb = vec(b[v]), vm = vec(m[v]);
        if (v === "ring" || v === "ring-w") { if (same(vm, vb)) ringInstant++; else fails.push(`${fam} ${A}->${B} ${v} ring not instant`); continue; }
        if (!same(vm, va) && !same(vm, vb)) { interp++; continue; }
        if (HOT.has(fam) && FOCUSY.has(B)) { kbdInstant++; continue; }
        snaps++; fails.push(`${fam} ${A}->${B} ${v}: ${a[v]} | mid ${m[v]} | ${b[v]}`);
      }
    }
    setState(el, "rest"); settle(el);
    matrix[fam] = { pairs, changedVars: changed, interpolated: interp, ringInstant, kbdInstant, snaps };
  }

  // 2. t = 0 / 50 / 100 % samples on real painted properties
  function sample(id, A, B, prop) {
    const el = document.getElementById(id);
    setState(el, A); settle(el);
    setState(el, B);
    const out = {};
    const anims = el.getAnimations();
    for (const p of [0, 0.5, 1]) {
      for (const an of anims) { an.pause(); an.currentTime = an.effect.getComputedTiming().duration * p; }
      out[p * 100 + "%"] = getComputedStyle(el)[prop];
    }
    settle(el); setState(el, "rest"); settle(el);
    return out;
  }
  samples["chip rest→selected background-color"] = sample("t-chip", "rest", "selected", "backgroundColor");
  samples["chip selected→disabled color"] = sample("t-chip", "selected", "disabled", "color");
  samples["btn-primary rest→active scale"] = sample("t-btn-primary", "rest", "active", "scale");
  samples["btn-primary error→selected-hover box-shadow"] = sample("t-btn-primary", "error", "selected-hover", "boxShadow");
  samples["card rest→hover translate"] = sample("t-card", "rest", "hover", "translate");
  samples["tab rest→selected border-bottom-color"] = sample("t-tab", "rest", "selected", "borderBottomColor");
  samples["input rest→error border-top-color"] = sample("t-input", "rest", "error", "borderTopColor");
  samples["toast rest→closed opacity"] = sample("t-toast", "rest", "closed", "opacity");
  samples["chip rest→focus outline-width (instant)"] = sample("t-chip", "rest", "focus", "outlineWidth");

  // interruption: chip rest→selected, interrupted at 40 % back to rest — retargets from the live value
  {
    const el = document.getElementById("t-chip");
    setState(el, "rest"); settle(el); setState(el, "selected");
    const bgA = el.getAnimations().find((a) => a.transitionProperty === "--gn-s-bg");
    bgA.currentTime = bgA.effect.getComputedTiming().duration * 0.4;
    const live = getComputedStyle(el).backgroundColor;
    setState(el, "rest");
    const bgB = el.getAnimations().find((a) => a.transitionProperty === "--gn-s-bg");
    bgB.pause(); bgB.currentTime = 0;
    samples["chip interrupt selected@40% → rest: live value vs new t=0"] = { live, newStart: getComputedStyle(el).backgroundColor };
    settle(el); setState(el, "rest"); settle(el);
  }

  // 3. contrast per state
  const contrast = {};
  for (const el of document.querySelectorAll('[id^="t-"]')) {
    await tick();
    const fam = el.id.slice(2);
    const row = {};
    setState(el, "rest"); settle(el);
    const cs0 = getComputedStyle(el);
    const restEdge = over(col(fam === "tab" ? cs0.borderBottomColor : cs0.borderTopColor), stage);
    for (const s of STATES) {
      setState(el, s); settle(el);
      const cs = getComputedStyle(el);
      const bg = over(col(cs.backgroundColor), stage), bgW = over(col(cs.backgroundColor), stageWhite);
      const fg = fam === "slider" ? col(cs.accentColor) : col(cs.color);
      const op = Number(cs.opacity);
      const fgC = over(fg, bg), fgW = over(fg, bgW);
      const edge = over(col(fam === "tab" ? cs.borderBottomColor : cs.borderTopColor), stage);
      const ringC = col(cs.outlineColor);
      row[s] = {
        text: r2(fam === "slider" ? cr(fgC, stage) : cr(fgC, bg) * (op < 1 ? 1 : 1)),
        textOverWhite: r2(fam === "slider" ? cr(fgW, stageWhite) : cr(fgW, bgW)),
        opacity: op,
        edgeVsRestEdge: r2(cr(edge, restEdge)),
        edgeVsStage: r2(cr(edge, stage)),
        ringW: cs.outlineWidth, ringVsStage: ringC[3] ? r2(cr(over(ringC, stage), stage)) : 0, ringVsBg: ringC[3] ? r2(cr(over(ringC, bg), bg)) : 0,
      };
    }
    setState(el, "rest"); settle(el);
    contrast[fam] = row;
  }

  // 4. size harmonisation
  const box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; };
  const sizes = {};
  for (const id of ["r-sm", "r-lg"]) sizes[id] = [...document.getElementById(id).children].map((c) => ({ cls: c.className, wh: box(c), fs: getComputedStyle(c).fontSize, radius: getComputedStyle(c).borderTopLeftRadius }));
  sizes["md (real row)"] = ["r-chip", "r-btn", "r-tool"].map((id) => ({ id, wh: box(document.getElementById(id)) }));
  const hue = getComputedStyle(document.getElementById("r-chip-sd")).getPropertyValue("--gn-s-hue").trim();

  return JSON.stringify({ matrix, fails: fails.slice(0, 60), failCount: fails.length, samples, contrast, sizes, soundHue: hue, stage: stage.map(Math.round), stageOverWhite: stageWhite.map(Math.round) });
})()
