// tools/swarm/trees/map.ts — component trees, metrics, call graphs, duplicated sub-trees, dead code for the H1 surfaces.
// Run: cd ~/Desktop/ArsTechnicAI && deno run -A tools/swarm/trees/map.ts [--json out.json]
// Output: markdown on stdout (pasted into docs/swarm/h1/TREES.md); JSON with --json.
import { analyseFile, subtreeByClass, type Comp, type FileInfo, type Shape } from "./analyze.ts";

const ROOT = Deno.cwd();
const exists = (p: string) => { try { return Deno.statSync(p).isFile; } catch { return false; } };
const ls = (dir: string, re = /\.(tsx?|ts)$/) => { try { return [...Deno.readDirSync(dir)].filter((e) => e.isFile && re.test(e.name) && !/\.test\./.test(e.name)).map((e) => `${dir}/${e.name}`).sort(); } catch { return []; } };

const SURFACES: Record<string, { files: string[]; root: { file: string; comp: string } }> = {
  HOME: { files: ["components/layout/DashboardLayout.tsx", ...ls("components/dashboard").filter((f) => !f.endsWith("ProjectsGrid.tsx"))], root: { file: "components/layout/DashboardLayout.tsx", comp: "DashboardLayout" } },
  CREATE: { files: ["components/dashboard/ProjectsGrid.tsx"], root: { file: "components/dashboard/ProjectsGrid.tsx", comp: "ProjectsGrid" } },
  SHOP: { files: ["components/layout/AppShell.tsx", ...ls("components/workshop")], root: { file: "components/layout/AppShell.tsx", comp: "AppShell" } },
  STUDIO: { files: [...ls("components/draw"), ...ls("lib/draw/ui")], root: { file: "components/draw/DrawingStudio.tsx", comp: "DrawingStudio" } },
};

// ---------- analysis cache (any repo file can be pulled in when a tree reaches it)
const cache = new Map<string, FileInfo>();
const get = (rel: string) => { if (!cache.has(rel)) cache.set(rel, analyseFile(`${ROOT}/${rel}`, rel)); return cache.get(rel)!; };
function resolve(fromRel: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) { const d = fromRel.split("/").slice(0, -1); for (const part of spec.split("/")) { if (part === "..") d.pop(); else if (part !== ".") d.push(part); } base = d.join("/"); }
  else return null;
  for (const c of [base, `${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`]) if (exists(`${ROOT}/${c}`)) return c;
  return null;
}
function findComp(fileRel: string, name: string, depth = 0): Comp | null {
  if (depth > 3) return null;
  const fi = get(fileRel);
  const c = fi.comps.find((x) => x.name === name);
  if (c) return c;
  // barrel re-export
  const src = Deno.readTextFileSync(`${ROOT}/${fileRel}`);
  const m = new RegExp(`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]([^'"]+)['"]`).exec(src) ?? new RegExp(`export\\s*\\*\\s*from\\s*['"]([^'"]+)['"]`).exec(src);
  if (m) { const r = resolve(fileRel, m[1]); if (r) return findComp(r, name, depth + 1); }
  return null;
}
function childComp(parent: Comp, tag: string): { comp: Comp | null; label: string } {
  const fi = get(parent.file);
  const head = tag.split(".")[0];
  const local = fi.comps.find((x) => x.name === tag);
  if (local) return { comp: local, label: tag };
  const spec = fi.imports.get(head);
  if (!spec) return { comp: null, label: `${tag} ?` };
  if (!spec.startsWith(".") && !spec.startsWith("@/")) return { comp: null, label: `${tag} ‹${spec}›` };
  const r = resolve(parent.file, spec);
  if (!r) return { comp: null, label: `${tag} ‹unresolved ${spec}›` };
  const c = findComp(r, tag.includes(".") ? tag.split(".")[1] : tag) ?? findComp(r, head);
  return { comp: c, label: tag };
}

const surfaceOf = (file: string) => Object.entries(SURFACES).find(([, s]) => s.files.includes(file))?.[0] ?? "other";
const short = (f: string) => f.replace(/^components\//, "").replace(/^lib\/draw\/ui\//, "draw-ui/");

// ---------- ASCII tree
interface TreeStats { nodes: number; depth: number; lines: string[] }
function tree(root: Comp, maxDepth = 8): TreeStats {
  const st: TreeStats = { nodes: 0, depth: 0, lines: [] };
  const flag = (c: Comp) => {
    const f: string[] = [`${c.lines}L`];
    if (c.useState) f.push(`${c.useState}st`);
    if (c.useEffect) f.push(`${c.useEffect}fx`);
    const w = c.stores.filter((s) => s.whole).length; if (w) f.push(`WHOLE-STORE×${w}`);
    if (c.propsPassedThrough.length) f.push(`drill:${c.propsPassedThrough.join(",")}`);
    if (c.lines > 400) f.push("OVERSIZE");
    return f.join(" ");
  };
  const walk = (c: Comp, prefix: string, d: number, seen: Set<string>) => {
    const kids = c.renders.map((t) => ({ t, ...childComp(c, t) })).filter((k) => !/‹(lucide-react|react-icons|next\/[a-z]+|framer-motion)›/.test(k.label) || false);
    const icons = c.renders.length - kids.length;
    kids.forEach((k, i) => {
      const last = i === kids.length - 1;
      const id = k.comp ? `${k.comp.file}#${k.comp.name}` : k.label;
      const where = k.comp ? (k.comp.file === c.file ? "" : `  [${short(k.comp.file)}]`) : "";
      const cyc = seen.has(id);
      st.lines.push(`${prefix}${last ? "└─ " : "├─ "}${k.label}${k.comp ? ` (${flag(k.comp)})` : ""}${where}${cyc ? " ↺" : ""}`);
      st.nodes++; st.depth = Math.max(st.depth, d + 1);
      if (k.comp && !cyc && d + 1 < maxDepth) walk(k.comp, prefix + (last ? "   " : "│  "), d + 1, new Set([...seen, id]));
    });
    if (icons) st.lines.push(`${prefix}   · +${icons} icon/lib leaves`);
  };
  st.lines.push(`${root.name} (${flag(root)})  [${short(root.file)}]`);
  walk(root, "", 0, new Set([`${root.file}#${root.name}`]));
  return st;
}

// ---------- run
const out: string[] = [];
const P = (s = "") => out.push(s);
const json: Record<string, unknown> = {};
const allSurfaceFiles = Object.values(SURFACES).flatMap((s) => s.files);
for (const f of allSurfaceFiles) get(f);

P(`<!-- generated by tools/swarm/trees/map.ts on ${new Date().toISOString()} -->`);
P("## 1. Component trees (rendered-by, from JSX; flags: L=lines of the component function, st=useState/useReducer, fx=useEffect/useLayoutEffect, drill=props only forwarded, ↺=cycle/already shown)");
for (const [sid, s] of Object.entries(SURFACES)) {
  const root = get(s.root.file).comps.find((c) => c.name === s.root.comp)!;
  const t = tree(root);
  P(`\n### ${sid} — root \`${s.root.comp}\` · ${t.nodes} component nodes · max depth ${t.depth}`);
  P("```"); for (const l of t.lines) P(l); P("```");
  json[`tree_${sid}`] = { nodes: t.nodes, depth: t.depth };
}

// CREATE modal subtree
const modal = subtreeByClass(`${ROOT}/components/dashboard/ProjectsGrid.tsx`, "components/dashboard/ProjectsGrid.tsx", "modal");
P("\n### CREATE — the modal is inline JSX inside `ProjectsGrid` (not a component)");
if (modal) P(`\`<div className={styles.modal}>\` lines ${modal.start}–${modal.end} = **${modal.lines} lines**, ${modal.elements} JSX elements, JSX depth ${modal.depth}, ${modal.buttons} <button>, ${modal.inputs} inputs, ${modal.inlineStyles} inline style objects, ${modal.inlineHandlers} inline handlers; components used: ${modal.comps.join(", ") || "none"}.`);
json.createModal = modal;

// ---------- per-component metrics
P("\n## 2. Per-component metrics (all components in the surface files)");
const allComps: (Comp & { surface: string })[] = [];
for (const [sid, s] of Object.entries(SURFACES)) {
  P(`\n### ${sid}`);
  P("| component | file:line | lines | st | fx | memo/cb/ref | props recv/used/drilled | stores (whole) | inline style | inline on* | renderX() |");
  P("|---|---|--:|--:|--:|--:|---|---|--:|--:|---|");
  const comps = s.files.flatMap((f) => get(f).comps).sort((a, b) => b.lines - a.lines);
  for (const c of comps) {
    allComps.push({ ...c, surface: sid });
    const stores = c.stores.length ? `${c.stores.length} (${c.stores.filter((x) => x.whole).length})` : "0";
    P(`| ${c.name}${c.lines > 400 ? " **>400**" : ""} | ${short(c.file)}:${c.start} | ${c.lines} | ${c.useState} | ${c.useEffect} | ${c.useMemo}/${c.useCallback}/${c.useRef} | ${c.propsReceived.length}/${c.propsUsed.length}/${c.propsPassedThrough.length}${c.propsPassedThrough.length ? " `" + c.propsPassedThrough.join(",") + "`" : ""} | ${stores} | ${c.inlineStyles} | ${c.inlineHandlers} | ${c.renderFns.length || ""} |`);
  }
  const tot = (k: keyof Comp) => comps.reduce((a, c) => a + (c[k] as number), 0);
  P(`| **total ${comps.length}** | | ${tot("lines")} | ${tot("useState")} | ${tot("useEffect")} | | drilled ${comps.reduce((a, c) => a + c.propsPassedThrough.length, 0)} | whole ${comps.reduce((a, c) => a + c.stores.filter((x) => x.whole).length, 0)} | ${tot("inlineStyles")} | ${tot("inlineHandlers")} | |`);
  json[`totals_${sid}`] = { comps: comps.length, inlineStyles: tot("inlineStyles"), inlineHandlers: tot("inlineHandlers"), whole: comps.reduce((a, c) => a + c.stores.filter((x) => x.whole).length, 0), oversize: comps.filter((c) => c.lines > 400).map((c) => `${c.name}:${c.lines}`) };
}

// ---------- store subscriptions
P("\n## 3. Store subscriptions that re-render on ANY store change (no selector / identity / object selector without shallow — zustand 4.5)");
P("| surface | component | file:line | hook | kind |"); P("|---|---|---|---|---|");
const whole = allComps.flatMap((c) => c.stores.filter((s) => s.whole).map((s) => ({ c, s })));
for (const { c, s } of whole) P(`| ${c.surface} | ${c.name} | ${short(c.file)}:${s.line} | ${s.hook} | ${s.how} |`);
P(`\nTotal whole-store subscriptions: **${whole.length}** (selector subscriptions: ${allComps.reduce((a, c) => a + c.stores.filter((s) => !s.whole).length, 0)}).`);
json.wholeStore = whole.map(({ c, s }) => ({ surface: c.surface, comp: c.name, file: c.file, line: s.line, hook: s.hook, how: s.how }));

// ---------- functions > 60 lines + call graph in biggest files
P("\n## 4. Functions > 60 lines (cyclomatic estimate = 1 + if/?:/&&/||/??/case/loops/catch)");
P("| surface | function | owner | file:lines | lines | CC |"); P("|---|---|---|---|--:|--:|");
const bigFns = allSurfaceFiles.flatMap((f) => get(f).fns).filter((f) => f.lines > 60).sort((a, b) => b.lines - a.lines);
for (const f of bigFns) P(`| ${surfaceOf(f.file)} | ${f.name} | ${f.owner} | ${short(f.file)}:${f.start}-${f.end} | ${f.lines} | ${f.cc} |`);
json.bigFns = bigFns.map((f) => ({ name: f.name, file: f.file, lines: f.lines, cc: f.cc }));

const biggest = [...allSurfaceFiles].sort((a, b) => get(b).lines - get(a).lines).slice(0, 6);
P("\n## 5. Call graphs inside the biggest files (named functions/handlers → named functions they call or bind as handlers)");
for (const f of biggest) {
  const fi = get(f);
  const fns = fi.fns.filter((x) => x.calls.length);
  const fanIn = new Map<string, number>();
  for (const x of fi.fns) for (const c of x.calls) fanIn.set(c, (fanIn.get(c) ?? 0) + 1);
  P(`\n### ${short(f)} (${fi.lines} lines, ${fi.fns.length} named functions, ${fi.fns.filter((x) => x.cc >= 10).length} with CC ≥ 10)`);
  P("```");
  for (const x of fns.sort((a, b) => b.calls.length - a.calls.length).slice(0, 18)) P(`${x.name} [${x.lines}L cc${x.cc}] → ${x.calls.slice(0, 14).join(", ")}${x.calls.length > 14 ? ` …+${x.calls.length - 14}` : ""}`);
  const topIn = [...fanIn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  P(`fan-in top: ${topIn.map(([n, k]) => `${n}×${k}`).join(", ")}`);
  const unref = fi.fns.filter((x) => !fanIn.has(x.name) && x.owner !== "(module)" && x.name !== x.owner && !/^(use|render)/.test(x.name));
  P("```");
  json[`calls_${f}`] = { fns: fi.fns.length, cc10: fi.fns.filter((x) => x.cc >= 10).length, unrefCandidates: unref.map((x) => x.name) };
}

// ---------- duplicated sub-trees
const CATS: [string, (s: Shape) => boolean][] = [
  ["LayerRow", (s) => /layer/i.test(s.file) && /^(row|row2|rowMain|layerRow|treeRow|layerItem)$/.test(s.cls.split(" ")[0] ?? "")],
  ["Slider", (s) => s.tag.startsWith("input[type=range]")],
  ["Tabs", (s) => /tab/i.test(s.cls) || /role=tab/.test(s.tag)],
  ["Chip/ToggleChip", (s) => /chip|pill|\btag\b|toggle|seg/i.test(s.cls)],
  ["ToolButton/IconButton", (s) => s.tag.startsWith("button") && /tool|icon|rail|btn(Icon)?$|iconBtn|close/i.test(s.cls)],
  ["MenuItem", (s) => /menu.?item|menuRow|option|dropdownItem/i.test(s.cls)],
  ["Section/legend", (s) => /section|legend|group(Title|Label|Head)|fieldset/i.test(s.cls) || s.tag === "fieldset"],
  ["Panel/GlassPanel", (s) => /panel|glass|card|sheet|drawer/i.test(s.cls) && !s.tag.startsWith("button")],
  ["Button", (s) => s.tag.startsWith("button")],
];
P("\n## 6. Duplicated sub-trees across surfaces (intrinsic JSX classified by tag + CSS-module class; each row = a separate implementation)");
const shapes = allSurfaceFiles.flatMap((f) => get(f).shapes);
const byCat = new Map<string, Shape[]>();
for (const s of shapes) { const c = CATS.find(([, t]) => t(s)); if (c) byCat.set(c[0], [...(byCat.get(c[0]) ?? []), s]); }
const dupJson: Record<string, unknown> = {};
for (const [cat] of CATS) {
  const list = byCat.get(cat) ?? [];
  const impl = new Map<string, { sites: number; files: Set<string>; surfaces: Set<string>; first: string }>();
  for (const s of list) {
    const k = s.cls.split(" ")[0] || `(no class) ${s.tag}`;
    const e = impl.get(k) ?? { sites: 0, files: new Set(), surfaces: new Set(), first: `${short(s.file)}:${s.line}` };
    e.sites++; e.files.add(short(s.file)); e.surfaces.add(surfaceOf(s.file)); impl.set(k, e);
  }
  const surfaces = new Set(list.map((s) => surfaceOf(s.file)));
  P(`\n### ${cat}: ${list.length} JSX sites, ${impl.size} distinct class implementations, surfaces: ${[...surfaces].join("/")}`);
  const rows = [...impl.entries()].sort((a, b) => b[1].sites - a[1].sites).slice(0, cat === "Button" ? 25 : 18);
  const perSurface = ["HOME", "CREATE", "SHOP", "STUDIO"].map((sv) => `${sv}:${[...impl.values()].filter((e) => e.surfaces.has(sv)).length}`).join(" ");
  P(`implementations per surface → ${perSurface}`);
  P(rows.map(([k, e]) => `\`${k}\`×${e.sites} (${[...e.surfaces].join("/")}, ${e.first})`).join(" · "));
  dupJson[cat] = { sites: list.length, impls: impl.size, surfaces: [...surfaces] };
}
json.duplicates = dupJson;

// exact JSX shape signatures repeated in ≥ 2 files
P("\n### Identical JSX shapes (tag + behavioural attrs + child tags) repeated in ≥ 2 files");
const sig = new Map<string, Shape[]>();
for (const s of shapes) if (/^(button|input|select|label)/.test(s.tag)) sig.set(s.sig, [...(sig.get(s.sig) ?? []), s]);
const multi = [...sig.entries()].filter(([, v]) => new Set(v.map((x) => x.file)).size >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 15);
for (const [k, v] of multi) P(`- \`${k}\` ×${v.length} in ${[...new Set(v.map((x) => short(x.file)))].join(", ")}`);

// ---------- dead code
P("\n## 7. Dead-code candidates");
const repoFiles: string[] = [];
const walkDir = (d: string) => { for (const e of Deno.readDirSync(`${ROOT}/${d}`)) { if (/^(node_modules|\.next|\.git|\.ars-data|artifacts|dist|out)$/.test(e.name)) continue; const p = d ? `${d}/${e.name}` : e.name; if (e.isDirectory) walkDir(p); else if (/\.(tsx?|mjs|js)$/.test(e.name) && !p.startsWith("tools/")) repoFiles.push(p); } };
walkDir("");
const texts = new Map(repoFiles.map((f) => [f, Deno.readTextFileSync(`${ROOT}/${f}`)]));
const dead: string[] = [];
for (const f of allSurfaceFiles) {
  const fi = get(f);
  const base = f.replace(/\.(tsx?|ts)$/, "").split("/").pop()!;
  const importedBy = repoFiles.filter((o) => o !== f && new RegExp(`['"][^'"]*/${base}['"]`).test(texts.get(o)!));
  const nonTest = importedBy.filter((o) => !/(^|\/)(tests?|__tests__)\/|\.test\./.test(o));
  if (!nonTest.length && !f.endsWith("index.ts")) dead.push(`- FILE \`${f}\` imported by no production file${importedBy.length ? ` (tests only: ${importedBy.length})` : ""}`);
  for (const ex of fi.exports) {
    if (ex === "default") continue;
    const users = repoFiles.filter((o) => o !== f && new RegExp(`\\b${ex}\\b`).test(texts.get(o)!));
    if (!users.length) dead.push(`- EXPORT \`${ex}\` in \`${short(f)}\` referenced by no other file`);
  }
  const src = texts.get(f) ?? Deno.readTextFileSync(`${ROOT}/${f}`);
  for (const fn of fi.fns) {
    const n = (src.match(new RegExp(`\\b${fn.name}\\b`, "g")) ?? []).length;
    // engine/object methods are called as obj.name() from other files: count those too
    const ext = n <= 1 ? repoFiles.filter((o) => o !== f && new RegExp(`\\.${fn.name}\\b|\\b${fn.name}\\s*[,}:]`).test(texts.get(o)!)).length : 0;
    if (n <= 1 && !ext && !fi.exports.includes(fn.name)) dead.push(`- LOCAL \`${fn.name}\` (${short(f)}:${fn.start}, ${fn.lines}L) declared, never referenced`);
  }
}
// unused CSS-module classes (class defined in X.module.css, never read as styles.X / styles['X'] by any importer)
const cssDead: Record<string, string[]> = {};
for (const f of allSurfaceFiles) {
  const src = texts.get(f) ?? "";
  for (const m of src.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+\.module\.css)['"]/g)) {
    const cssRel = resolve(f, m[2].replace(/\.css$/, "")) ?? (() => { const d = f.split("/").slice(0, -1); for (const part of m[2].split("/")) { if (part === "..") d.pop(); else if (part !== ".") d.push(part); } return d.join("/"); })();
    if (cssDead[cssRel] || !exists(`${ROOT}/${cssRel}`)) continue;
    const css = Deno.readTextFileSync(`${ROOT}/${cssRel}`).replace(/\/\*[\s\S]*?\*\//g, "");
    const classes = new Set([...css.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((x) => x[1]).filter((c) => !/^\d/.test(c)));
    const users = repoFiles.filter((o) => (texts.get(o) ?? "").includes(cssRel.split("/").pop()!));
    const blob = users.map((o) => texts.get(o)).join("\n");
    const unused = [...classes].filter((c) => !new RegExp(`\\.${c}\\b|\\[['"\`]${c}['"\`]\\]|['"\`]${c}['"\`]`).test(blob) && !/^(dark|light)$/.test(c));
    cssDead[cssRel] = unused;
  }
}
for (const [k, v] of Object.entries(cssDead)) if (v.length) dead.push(`- CSS \`${k}\`: ${v.length} classes never referenced by an importer: ${v.slice(0, 30).join(", ")}${v.length > 30 ? " …" : ""}`);
json.cssDead = Object.fromEntries(Object.entries(cssDead).map(([k, v]) => [k, v.length]));
for (const d of dead) P(d);
if (!dead.length) P("- none found");
json.dead = dead;

console.log(out.join("\n"));
const ji = Deno.args.indexOf("--json");
if (ji >= 0) Deno.writeTextFileSync(Deno.args[ji + 1], JSON.stringify(json, null, 2));
