// gen.ts — tokensmith generator (waves H1-A, H1-B).
// Source of truth: docs/swarm/h1/STATES.md (§7 Families, §8 state tables).
// Emits: styles/gn-states.css, artifacts/h1/tokensmith/demo.html, artifacts/h1/tokensmith/states.json
// Run:   cd ~/Desktop/ArsTechnicAI && deno run --allow-read --allow-write tools/swarm/tokens/gen.ts
// Scratch outputs (demo.html, states.json) stay under artifacts/h1/tokensmith/ (created if missing).
const ROOT = new URL("../../../", import.meta.url).pathname;
const md = Deno.readTextFileSync(ROOT + "docs/swarm/h1/STATES.md");

const COLS = ["bg", "fg", "edge", "edge-w", "edge-style", "glow", "glow-r", "inner", "lift", "scale", "opacity", "ring", "ring-w", "weight", "cursor"] as const;
type Col = typeof COLS[number];
type Row = Record<Col, string>;
const REG: Record<string, { syntax: string; initial: string; inherits: boolean }> = {
  bg: { syntax: "<color>", initial: "transparent", inherits: false },
  fg: { syntax: "<color>", initial: "#f7f7fb", inherits: false },
  edge: { syntax: "<color>", initial: "transparent", inherits: false },
  "edge-w": { syntax: "<length>", initial: "0px", inherits: false },
  glow: { syntax: "<color>", initial: "transparent", inherits: false },
  "glow-r": { syntax: "<length>", initial: "0px", inherits: false },
  inner: { syntax: "<color>", initial: "transparent", inherits: false },
  lift: { syntax: "<length>", initial: "0px", inherits: false },
  scale: { syntax: "<number>", initial: "1", inherits: false },
  opacity: { syntax: "<number>", initial: "1", inherits: false },
  ring: { syntax: "<color>", initial: "transparent", inherits: false },
  "ring-w": { syntax: "<length>", initial: "0px", inherits: false },
  weight: { syntax: "<number>", initial: "450", inherits: false },
  hue: { syntax: "<color>", initial: "#22e6d0", inherits: true },
};
const INSTANT = new Set(["ring", "ring-w"]); // focus ring is a state, not an animation
const DISCRETE = new Set(["edge-style", "cursor"]);
const MOVE = new Set(["lift", "scale"]);

// ---------- aliases (STATES.md §6) ----------
const BASE: Record<string, string> = {
  tr: "transparent", pg: "var(--gn-bg)", g1: "var(--gn-glass-1)", g2: "var(--gn-glass-2)", g3: "var(--gn-glass-3)", g4: "var(--gn-glass-4)",
  t1: "var(--gn-text-1)", t2: "var(--gn-text-2)", t3: "var(--gn-text-3)", td: "var(--gn-text-disabled)", on: "var(--gn-on-text)",
  foc: "var(--gn-focus)", hue: "var(--gn-s-hue)", red: "var(--gn-neon-red)",
};
function expand(v: string): string {
  v = v.trim();
  const mix = v.match(/^(hue|red)(\d+)\/(\w+)$/);
  if (mix) return `color-mix(in srgb, ${BASE[mix[1]]} ${mix[2]}%, ${expand(mix[3])})`;
  const wk = v.match(/^([wk])(\d\d)$/);
  if (wk) return wk[1] === "w" ? `rgba(255, 255, 255, 0.${wk[2]})` : `rgba(0, 0, 0, 0.${wk[2]})`;
  return BASE[v] ?? v;
}

// ---------- parse ----------
function tableAfter(src: string, startIdx: number): string[][] {
  const lines = src.slice(startIdx).split("\n");
  const out: string[][] = [];
  let started = false;
  for (const l of lines) {
    if (l.startsWith("|")) { started = true; out.push(l.slice(1, l.lastIndexOf("|")).split(" | ").map((c) => c.trim())); }
    else if (started) break;
  }
  return out.filter((r) => !/^-+$/.test(r[0].replace(/\|/g, "").replace(/-/g, "-").trim()) && !r.every((c) => /^-+$/.test(c)));
}
type Fam = { id: string; cls: string; variant: string; geom: string; bend: string; durC: string; durM: string; easeM: string; hot: boolean; depth: string; border: string; ringOff: string; closed: string; rows: Record<string, Row>; moves: boolean };
const famTbl = tableAfter(md, md.indexOf("## 7. Families"));
const fhead = famTbl[0];
const fams: Fam[] = famTbl.slice(1).map((r) => {
  const o: Record<string, string> = {};
  fhead.forEach((h, i) => (o[h] = r[i]));
  return { id: o.family, cls: o.class, variant: o.variant, geom: o.geom, bend: o.bend, durC: o["dur-colour"], durM: o["dur-move"], easeM: o["ease-move"], hot: o.hot === "yes", depth: o.depth, border: o.border, ringOff: o["ring-offset"], closed: o.closed, rows: {}, moves: false };
});
// ---------- frame tokens (STATES.md §5b) ----------
const frameTbl = tableAfter(md, md.indexOf("## 5b. Frame tokens"));
const frame = frameTbl.slice(1).map((r) => ({ tok: r[0].replace(/`/g, ""), base: r[1], big: r[2] }));
if (!frame.length || frame.some((f) => !f.tok.startsWith("--gn-") || !f.base || !f.big)) { console.error("bad §5b frame table"); Deno.exit(1); }
const STATES = ["rest", "hover", "active", "selected", "selected-hover", "focus", "selected-focus", "error", "loading", "disabled"];
const errors: string[] = [];
for (const f of fams) {
  const at = md.indexOf(`### ${f.id}\n`);
  if (at < 0) { errors.push(`no table for ${f.id}`); continue; }
  const t = tableAfter(md, at);
  const head = t[0];
  if (head.slice(1).join(",") !== COLS.join(",")) errors.push(`${f.id}: bad header ${head.join(",")}`);
  for (const r of t.slice(1)) {
    if (r.length !== COLS.length + 1) errors.push(`${f.id}/${r[0]}: ${r.length - 1} cells, want ${COLS.length}`);
    const row = {} as Row;
    COLS.forEach((c, i) => (row[c] = r[i + 1]));
    f.rows[r[0]] = row;
  }
  for (const s of STATES) if (!f.rows[s]) errors.push(`${f.id}: missing state ${s}`);
  if (f.closed !== "-" && !f.rows.closed) errors.push(`${f.id}: missing closed row`);
  // derived *-focus rows: the row with the ring of the family's focus row
  for (const s of ["error", "loading", "disabled"]) f.rows[`${s}-focus`] = { ...f.rows[s], ring: f.rows.focus.ring, "ring-w": f.rows.focus["ring-w"] };
  f.moves = Object.values(f.rows).some((r) => !/^0(px)?$/.test(r.lift) || r.scale !== "1");
}
if (errors.length) { console.error(errors.join("\n")); Deno.exit(1); }

// ---------- selectors ----------
const SEL = `[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"]), [data-state~="on"]`;
const ERR = `[aria-invalid="true"], [data-state~="error"]`;
const BUSY = `[aria-busy="true"], [data-state~="loading"]`;
const DIS = `:disabled, [aria-disabled="true"], [data-state~="disabled"]`;
const ORDER = ["rest", "empty", "ancestor", "suggested", "hover", "active", "selected", "selected-hover", "focus", "selected-focus", "error", "error-focus", "loading", "loading-focus", "disabled", "disabled-focus", "closed"];
const HOVER = new Set(["hover", "selected-hover"]);
const FOCUS = new Set(["focus", "selected-focus", "error-focus", "loading-focus", "disabled-focus"]);
function stateSel(f: Fam, s: string): string {
  switch (s) {
    case "rest": return "";
    case "empty": return `[data-state~="empty"]`;
    case "ancestor": return `[data-state~="ancestor"]`;
    case "suggested": return `[data-state~="suggested"]`;
    case "hover": return ":hover";
    case "active": return ":active";
    case "selected": return SEL;
    case "selected-hover": return `:is(${SEL}):hover`;
    case "focus": return ":focus-visible";
    case "selected-focus": return `:is(${SEL}):focus-visible`;
    case "error": return ERR;
    case "error-focus": return `:is(${ERR}):focus-visible`;
    case "loading": return BUSY;
    case "loading-focus": return `:is(${BUSY}):focus-visible`;
    case "disabled": return DIS;
    case "disabled-focus": return `:is(${DIS}):focus-visible`;
    case "closed": return f.closed;
  }
  throw new Error(s);
}
const base = (f: Fam) => `.${f.cls}.${f.cls}` + (f.variant === "*" ? "" : `:where(${f.variant})`);
const realSel = (f: Fam, s: string) => base(f) + (s === "rest" ? "" : `:where(${stateSel(f, s)})`);
const forcedSel = (f: Fam, s: string) => base(f) + `[data-f="${s}"]`;

const DUR: Record<string, string> = { "0": "var(--gn-dur-0)", "1": "var(--gn-dur-1)", "2": "var(--gn-dur-2)", "3": "var(--gn-dur-3)", "4": "var(--gn-dur-4)" };
function transProps(f: Fam) {
  const props = COLS.filter((c) => !INSTANT.has(c) && !DISCRETE.has(c) && (f.moves || !MOVE.has(c))).map((c) => `--gn-s-${c}`);
  const isEnter = f.closed !== "-";
  const colourEase = isEnter ? "var(--gn-ease-out)" : "var(--gn-ease-std)";
  const moveEase = f.easeM === "spring" ? "var(--gn-ease-spring)" : "var(--gn-ease-out)";
  const durOf = (p: string, d: Fam["durC"]) => (MOVE.has(p.replace("--gn-s-", "")) && d === f.durC ? DUR[f.durM] : DUR[d]);
  const allProps = isEnter ? [...props, "display", "overlay"] : props;
  return {
    property: allProps.join(", "),
    duration: (d: string) => allProps.map((p) => (p === "display" || p === "overlay" ? DUR[d] : durOf(p, d))).join(", "),
    timing: allProps.map((p) => (MOVE.has(p.replace("--gn-s-", "")) ? moveEase : colourEase)).join(", "),
    isEnter,
  };
}
function decls(f: Fam, s: string, ind = "  "): string {
  const r = f.rows[s];
  const lines = COLS.map((c) => `${ind}--gn-s-${c}: ${expand(r[c])};`);
  if (f.hot && FOCUS.has(s)) lines.push(`${ind}transition-duration: var(--gn-dur-0); /* keyboard-initiated on a hot row: no motion */`);
  if (s === "closed") lines.push(`${ind}transition-duration: ${transProps(f).duration("3")}; /* exit ≈ 0.8 × enter */`);
  return lines.join("\n");
}
function stateRules(selFn: (f: Fam, s: string) => string, onlyFam?: Fam): string {
  let css = "";
  for (const f of onlyFam ? [onlyFam] : fams) {
    css += `\n/* ── ${f.id} ─────────────────────────────── */\n`;
    for (const s of ORDER) {
      if (!f.rows[s]) continue;
      const rule = `${selFn(f, s)} {\n${decls(f, s)}\n}\n`;
      css += HOVER.has(s) && selFn === realSel ? `@media (hover: hover) and (pointer: fine) {\n${rule.replace(/^/gm, "  ").trimEnd()}\n}\n` : rule;
    }
  }
  return css;
}

// ---------- paint (consumption) per class ----------
const BEND: Record<string, string> = { pill: "var(--gn-bend-pill)", z: "var(--gn-z-bend)", "1": "var(--gn-bend-1)", "2": "var(--gn-bend-2)", "3": "var(--gn-bend-3)" };
const DEPTH: Record<string, string> = { none: "", in: ", var(--gn-shadow-in)", deep: ", var(--gn-shadow-in-deep)", out1: ", var(--gn-shadow-out-1)", out2: ", var(--gn-shadow-out-2)" };
const GEOM: Record<string, string[]> = {
  ctl: ["display: inline-flex", "align-items: center", "justify-content: center", "gap: var(--gn-z-gap)", "min-height: max(var(--gn-z-h), var(--gn-z-hit))", "padding-block: 0", "padding-inline: var(--gn-z-px)", "font-family: var(--gn-font-ui)", "font-size: var(--gn-z-fs)", "line-height: 1.25", "box-sizing: border-box"],
  icon: ["display: inline-flex", "align-items: center", "justify-content: center", "gap: var(--gn-z-gap)", "inline-size: max(var(--gn-z-h), var(--gn-z-hit))", "block-size: max(var(--gn-z-h), var(--gn-z-hit))", "padding: 0", "font-size: var(--gn-z-fs)", "box-sizing: border-box"],
  field: ["min-height: max(var(--gn-z-h), var(--gn-z-hit))", "padding-block: var(--gn-z-gap)", "padding-inline: var(--gn-z-px)", "font-family: var(--gn-font-ui)", "font-size: var(--gn-z-fs)", "line-height: 1.25", "box-sizing: border-box"],
  row: ["display: flex", "align-items: center", "gap: var(--gn-z-gap)", "min-height: max(var(--gn-z-h), var(--gn-z-hit))", "padding-block: 0", "padding-inline: var(--gn-z-px)", "font-family: var(--gn-font-ui)", "font-size: var(--gn-z-fs)", "line-height: 1.25", "box-sizing: border-box"],
  slider: ["min-height: max(var(--gn-z-icon), var(--gn-z-hit))"],
  box: [],
};
function paint(): string {
  let css = "";
  const seen = new Set<string>();
  for (const f of fams) {
    if (seen.has(f.cls)) continue;
    seen.add(f.cls);
    const t = transProps(f);
    const p = [
      ...GEOM[f.geom],
      `border-radius: ${BEND[f.bend]}`,
      "background-color: var(--gn-s-bg)",
      f.geom === "slider" ? "accent-color: var(--gn-s-fg)" : "",
      "color: var(--gn-s-fg)",
      "border-style: var(--gn-s-edge-style)",
      "border-color: var(--gn-s-edge)",
      f.border === "bottom" ? "border-width: 0 0 var(--gn-s-edge-w) 0" : "border-width: var(--gn-s-edge-w)",
      `box-shadow: 0 0 var(--gn-s-glow-r) calc(var(--gn-s-glow-r) * -0.2) var(--gn-s-glow), inset 0 1px 0 0 var(--gn-s-inner)${DEPTH[f.depth]}`,
      "outline: var(--gn-s-ring-w) solid var(--gn-s-ring)",
      `outline-offset: ${f.ringOff}`,
      f.moves ? "translate: 0 var(--gn-s-lift)" : "",
      f.moves ? "scale: var(--gn-s-scale)" : "",
      "opacity: var(--gn-s-opacity)",
      "font-weight: var(--gn-s-weight)",
      "cursor: var(--gn-s-cursor)",
      `transition-property: ${t.property}`,
      `transition-duration: ${t.duration(f.durC)}`,
      `transition-timing-function: ${t.timing}`,
      t.isEnter ? "transition-behavior: allow-discrete" : "",
    ].filter(Boolean);
    css += `.${f.cls}.${f.cls} {\n  ${p.join(";\n  ")};\n}\n`;
  }
  return css;
}

// critically damped spring (ζ = 1) as CSS linear(): x(t) = 1 − (1 + ωt)e^(−ωt), ω chosen so x(1) ≈ 0.999
function springLinear(): string {
  const w = 9.23, n = 16, pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = i === n ? 1 : 1 - (1 + w * t) * Math.exp(-w * t);
    pts.push(`${x.toFixed(4)} ${(t * 100).toFixed(2).replace(/\.00$/, "")}%`);
  }
  return `linear(${pts.join(", ")})`;
}

const CATS = ["create", "sources", "write", "generate", "edit", "sequence", "sound", "publish", "library", "system"];
const MOVING = fams.filter((f) => f.moves).map((f) => `.${f.cls}.${f.cls}`);
const BUSYFAM = ["gn-btn", "gn-icon-btn", "gn-tool", "gn-chip"];
const classes = [...new Set(fams.map((f) => f.cls))];

const header = `/*
 * gn-states.css — state, motion and size layer for glass/neon components (lane tokensmith, wave H1-A).
 * GENERATED by tools/swarm/tokens/gen.ts from docs/swarm/h1/STATES.md — do not edit by hand.
 * Contract: docs/swarm/h1/STATES.md §2. Reads tokens from styles/glass-neon.css (import this file after it).
 * Every state declares all ${COLS.length} state variables (H3); registered variables interpolate between any two states (H2);
 * the focus ring and the discrete variables (edge-style, cursor) switch instantly by design.
 */
`;
const css = [
  header,
  "/* 1. Registered state variables (@property) */",
  ...Object.entries(REG).map(([k, v]) => `@property --gn-s-${k} {\n  syntax: "${v.syntax}";\n  inherits: ${v.inherits};\n  initial-value: ${v.initial};\n}`),
  `
/* 2. Motion tokens — no accelerating-entry curve on purpose (lexicon: banned in UI) */
:root {
  --gn-dur-0: 0ms;
  --gn-dur-1: 100ms;
  --gn-dur-2: 160ms;
  --gn-dur-3: 220ms;
  --gn-dur-4: 280ms;
  --gn-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --gn-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --gn-ease-std: cubic-bezier(0.25, 0.1, 0.25, 1);
  --gn-ease-spring: ${springLinear()};
  --gn-stagger: 50ms;
  --gn-rhythm-1: 12px;
  --gn-rhythm-2: 24px;
}
@media (min-width: 2200px) {
  :root { --gn-rhythm-1: 16px; --gn-rhythm-2: 32px; }
}

/* 3. Size scale (inherits: put data-size on the parent of a sibling row) */
:root,
[data-size="md"] {
  --gn-z-h: 32px; --gn-z-px: 12px; --gn-z-gap: 6px; --gn-z-fs: 12px; --gn-z-bend: 10px; --gn-z-icon: 16px;
}
[data-size="sm"] {
  --gn-z-h: 24px; --gn-z-px: 8px; --gn-z-gap: 4px; --gn-z-fs: 11px; --gn-z-bend: 6px; --gn-z-icon: 14px;
}
[data-size="lg"] {
  --gn-z-h: 40px; --gn-z-px: 16px; --gn-z-gap: 8px; --gn-z-fs: 13px; --gn-z-bend: 12px; --gn-z-icon: 18px;
}
:root { --gn-z-hit: 0px; }
/* --gn-control-h: the resolved control height, recomputed on every data-size element so non-family siblings can match
   (registered as <length> so getComputedStyle reports px, e.g. 32px, not the max() expression) */
@property --gn-control-h {
  syntax: "<length>";
  inherits: true;
  initial-value: 32px;
}
:root,
[data-size] { --gn-control-h: max(var(--gn-z-h), var(--gn-z-hit)); }
@media (min-width: 2200px) {
  :root,
  [data-size="md"] { --gn-z-h: 36px; --gn-z-px: 14px; --gn-z-gap: 8px; --gn-z-fs: 14px; --gn-z-bend: 12px; --gn-z-icon: 18px; }
  [data-size="sm"] { --gn-z-h: 28px; --gn-z-px: 10px; --gn-z-gap: 6px; --gn-z-fs: 12px; --gn-z-bend: 8px; --gn-z-icon: 16px; }
  [data-size="lg"] { --gn-z-h: 44px; --gn-z-px: 18px; --gn-z-gap: 10px; --gn-z-fs: 15px; --gn-z-bend: 14px; --gn-z-icon: 20px; }
}
@media (pointer: coarse) {
  :root { --gn-z-hit: 44px; }
}
:where(${classes.map((c) => "." + c).join(", ")}) > svg {
  inline-size: var(--gn-z-icon);
  block-size: var(--gn-z-icon);
  flex: none;
}

/* 3b. Frame tokens (STATES.md §5b): panel widths + studio surround; step at ≥ 2200 px */
:root {
${frame.map((f) => `  ${f.tok}: ${f.base};`).join("\n")}
}
@media (min-width: 2200px) {
  :root {
${frame.filter((f) => f.big !== f.base).map((f) => `    ${f.tok}: ${f.big};`).join("\n")}
  }
}

/* 4. Category hue (inherits via --gn-s-hue) */
${CATS.map((c) => `[data-cat="${c}"] { --gn-s-hue: var(--gn-cat-${c}); }`).join("\n")}

/* 5. Paint: each family consumes the state variables (components must not set these properties themselves) */
${paint()}
/* 6. State tables (order = precedence; equal specificity 0,2,0) */${stateRules(realSel)}
/* 7. Enter: dialog/toast start from their closed row (@starting-style), exit via allow-discrete */
@starting-style {
${fams.filter((f) => f.closed !== "-").map((f) => `  .${f.cls}.${f.cls} {\n${decls(f, "closed", "    ").split("\n").filter((l) => !l.includes("transition-duration")).join("\n")}\n  }`).join("\n")}
}
.gn-dialog::backdrop {
  background-color: rgba(7, 7, 12, 0.72);
  backdrop-filter: blur(6px);
  opacity: 1;
  transition-property: opacity, display, overlay;
  transition-duration: var(--gn-dur-4);
  transition-timing-function: var(--gn-ease-out);
  transition-behavior: allow-discrete;
}
.gn-dialog:not([open])::backdrop { opacity: 0; transition-duration: var(--gn-dur-3); }
@starting-style {
  .gn-dialog[open]::backdrop { opacity: 0; }
}

/* 8. Loading spinner (busy controls; ::after is reserved while busy) */
:where(${BUSYFAM.map((c) => "." + c).join(", ")}):where(${BUSY})::after {
  content: "";
  flex: none;
  inline-size: calc(var(--gn-z-icon) * 0.75);
  block-size: calc(var(--gn-z-icon) * 0.75);
  border-radius: 50%;
  border: 2px solid currentColor;
  border-inline-end-color: transparent;
  animation: gn-busy-spin 720ms linear infinite;
}
@keyframes gn-busy-spin { to { rotate: 1turn; } }
@keyframes gn-busy-pulse { from { opacity: 0.35; } to { opacity: 1; } }

/* 9. Reduced motion: gentler, not zero — drop movement, keep colour and opacity */
@media (prefers-reduced-motion: reduce) {
  ${MOVING.join(",\n  ")} {
    translate: none;
    scale: none;
  }
  :where(${BUSYFAM.map((c) => "." + c).join(", ")}):where(${BUSY})::after {
    animation: gn-busy-pulse 1200ms var(--gn-ease-in-out) infinite alternate;
  }
}
`,
].join("\n");
Deno.writeTextFileSync(ROOT + "styles/gn-states.css", css);
Deno.mkdirSync(ROOT + "artifacts/h1/tokensmith", { recursive: true });

// ---------- states.json (resolved) ----------
const json = fams.map((f) => ({ id: f.id, cls: f.cls, variant: f.variant, hot: f.hot, moves: f.moves, closed: f.closed, rows: Object.fromEntries(Object.entries(f.rows).map(([s, r]) => [s, Object.fromEntries(COLS.map((c) => [c, expand(r[c])]))])) }));
Deno.writeTextFileSync(ROOT + "artifacts/h1/tokensmith/states.json", JSON.stringify(json, null, 1));

// ---------- demo.html (CSS inlined; forced states via data-f for measurement) ----------
const gn = Deno.readTextFileSync(ROOT + "styles/glass-neon.css");
const forced = stateRules(forcedSel);
const tag = (f: Fam, extra: string, label: string) => {
  const v = f.variant === "*" ? "" : f.id.startsWith("btn-") ? ` data-variant="${f.id.slice(4)}"` : f.id.endsWith("-danger") ? ` data-variant="danger"` : "";
  const svg = `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg>`;
  switch (f.cls) {
    case "gn-btn": case "gn-chip": return `<button class="${f.cls}"${v} ${extra}>${label}</button>`;
    case "gn-icon-btn": case "gn-tool": return `<button class="${f.cls}"${v} aria-label="${label}" ${extra}>${svg}</button>`;
    case "gn-tab": return `<button role="tab" class="gn-tab" ${extra}>${label}</button>`;
    case "gn-input": return `<input class="gn-input" value="${label}" ${extra}>`;
    case "gn-slider": return `<input type="range" class="gn-slider" ${extra}>`;
    case "gn-menu-item": return `<div role="menuitem" tabindex="0" class="gn-menu-item" ${extra}>${label}</div>`;
    case "gn-layer-row": return `<div role="option" tabindex="0" class="gn-layer-row" ${extra}>${label}</div>`;
    default: return `<div class="${f.cls}" tabindex="0" style="padding:12px;min-width:90px" ${extra}>${label}</div>`;
  }
};
const SHOW = ["rest", "hover", "active", "selected", "selected-hover", "focus", "selected-focus", "error", "loading", "disabled"];
const gallery = fams.map((f) => `<tr><th>${f.id}</th>${SHOW.map((s) => `<td>${tag(f, `data-f="${s}"`, s)}</td>`).join("")}<td>${tag(f, `id="t-${f.id}" data-f="rest"`, "test")}</td></tr>`).join("\n");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>gn-states proof</title>
<style>${gn}</style>
<style id="gn-states">${css}</style>
<style id="gn-forced">/* demo only: same tables, states forced by data-f */${forced}</style>
<style>body{margin:0;background:var(--gn-bg);color:var(--gn-text-1);font-family:var(--gn-font-ui)}
.stage{background:var(--gn-glass-2);margin:16px;padding:16px;border-radius:14px}
table{border-collapse:separate;border-spacing:10px 12px}th{font:600 11px var(--gn-font-mono);text-align:left;color:var(--gn-text-3)}
.real{display:flex;gap:12px;flex-wrap:wrap;align-items:center}</style></head>
<body data-cat="create"><div class="stage" id="stage">
<table><tr><th></th>${SHOW.map((s) => `<th>${s}</th>`).join("")}<th>test</th></tr>
${gallery}</table>
<h3>Real selector contract</h3>
<div class="real" data-size="md">
<button class="gn-chip" id="r-chip" aria-pressed="false">Chip</button>
<button class="gn-btn" data-variant="primary" id="r-btn">Primary</button>
<button class="gn-btn" id="r-btn2" aria-disabled="true">Disabled (aria)</button>
<button class="gn-tool" id="r-tool" aria-pressed="false" aria-label="tool"><svg viewBox="0 0 16 16"><rect x="3" y="3" width="10" height="10" fill="currentColor"/></svg></button>
<div class="gn-card" id="r-card" tabindex="0" style="padding:12px">Card</div>
<input class="gn-input" id="r-input" value="field">
<div data-size="sm" class="real" id="r-sm"><button class="gn-chip">a</button><button class="gn-btn">b</button><button class="gn-icon-btn" aria-label="c"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg></button></div>
<div data-size="lg" class="real" id="r-lg"><button class="gn-chip">a</button><button class="gn-btn">b</button><button class="gn-icon-btn" aria-label="c"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="currentColor"/></svg></button></div>
<div data-cat="sound"><button class="gn-chip" id="r-chip-sd" aria-pressed="true">Sound on</button></div>
</div>
<dialog class="gn-dialog" id="r-dialog" style="padding:20px"><p>Dialog</p><button class="gn-btn" data-variant="primary">OK</button></dialog>
</div></body></html>`;
Deno.writeTextFileSync(ROOT + "artifacts/h1/tokensmith/demo.html", html);
console.log(`ok: ${fams.length} families, ${fams.reduce((n, f) => n + Object.keys(f.rows).length, 0)} state rows, css ${css.length} chars, moving: ${fams.filter((f) => f.moves).map((f) => f.id).join(",")}`);
