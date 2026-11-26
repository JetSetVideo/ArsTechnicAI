// tools/swarm/trees/analyze.ts — per-file AST analysis (TypeScript compiler API, read-only).
// Used by map.ts. No writes to product code.
import { createRequire } from "node:module";
const require = createRequire(Deno.cwd() + "/");
// deno-lint-ignore no-explicit-any
export const ts: any = require("./node_modules/typescript/lib/typescript.js");

export interface StoreUse { hook: string; line: number; whole: boolean; how: string }
export interface Comp {
  name: string; file: string; start: number; end: number; lines: number; exported: boolean;
  useState: number; useEffect: number; useMemo: number; useCallback: number; useRef: number;
  propsReceived: string[]; propsUsed: string[]; propsPassedThrough: string[]; spreadProps: boolean;
  stores: StoreUse[]; inlineStyles: number; inlineHandlers: number;
  renders: string[]; // capitalised JSX tags (local or imported names)
  intrinsic: number; // count of intrinsic JSX elements
  renderFns: string[]; // inner `renderX` helpers returning JSX
}
export interface Fn { name: string; file: string; start: number; end: number; lines: number; cc: number; calls: string[]; owner: string }
export interface Shape { file: string; line: number; tag: string; cls: string; attrs: string[]; sig: string; text: string; owner: string }
export interface FileInfo {
  file: string; lines: number; comps: Comp[]; fns: Fn[]; shapes: Shape[];
  imports: Map<string, string>; // local name -> module spec
  exports: string[];
}

const line = (sf: any, pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;

function isJsxish(node: any): boolean {
  let found = false;
  const visit = (n: any) => {
    if (found) return;
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) { found = true; return; }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

function unwrapFn(init: any): any | null {
  if (!init) return null;
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  // React.memo(...), memo(...), forwardRef(...), React.forwardRef(...)
  if (ts.isCallExpression(init)) {
    const callee = init.expression.getText();
    if (/(^|\.)(memo|forwardRef)$/.test(callee) && init.arguments.length) return unwrapFn(init.arguments[0]);
  }
  return null;
}

function cyclomatic(node: any): number {
  let cc = 1;
  const visit = (n: any) => {
    switch (n.kind) {
      case ts.SyntaxKind.IfStatement: case ts.SyntaxKind.ConditionalExpression: case ts.SyntaxKind.CaseClause:
      case ts.SyntaxKind.ForStatement: case ts.SyntaxKind.ForInStatement: case ts.SyntaxKind.ForOfStatement:
      case ts.SyntaxKind.WhileStatement: case ts.SyntaxKind.DoStatement: case ts.SyntaxKind.CatchClause:
        cc++; break;
      case ts.SyntaxKind.BinaryExpression: {
        const k = n.operatorToken.kind;
        if (k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken || k === ts.SyntaxKind.QuestionQuestionToken) cc++;
        break;
      }
    }
    ts.forEachChild(n, visit);
  };
  ts.forEachChild(node, visit);
  return cc;
}

function tagName(n: any): string {
  const t = ts.isJsxElement(n) ? n.openingElement.tagName : n.tagName;
  return t.getText();
}
function attrsOf(n: any): any[] {
  const o = ts.isJsxElement(n) ? n.openingElement : n;
  return o.attributes.properties;
}
function classText(n: any): string {
  for (const a of attrsOf(n)) {
    if (ts.isJsxAttribute(a) && a.name.getText() === "className" && a.initializer) {
      const txt = a.initializer.getText();
      const ids = [...txt.matchAll(/styles\.([A-Za-z0-9_]+)|styles\[['"]([^'"]+)['"]\]|['"`]([a-zA-Z][\w-]*)/g)]
        .map((m) => m[1] || m[2] || m[3]).filter(Boolean);
      return ids.join(" ");
    }
  }
  return "";
}

/** analyse one function-like component body */
function analyseComp(sf: any, name: string, fn: any, exported: boolean, file: string): Comp {
  const c: Comp = {
    name, file, start: line(sf, fn.getStart(sf)), end: line(sf, fn.end), lines: 0, exported,
    useState: 0, useEffect: 0, useMemo: 0, useCallback: 0, useRef: 0,
    propsReceived: [], propsUsed: [], propsPassedThrough: [], spreadProps: false,
    stores: [], inlineStyles: 0, inlineHandlers: 0, renders: [], intrinsic: 0, renderFns: [],
  };
  c.lines = c.end - c.start + 1;
  // props
  const p0 = fn.parameters?.[0];
  let propsIdent: string | null = null;
  if (p0) {
    if (ts.isObjectBindingPattern(p0.name)) {
      for (const el of p0.name.elements) {
        if (el.dotDotDotToken) { c.spreadProps = true; c.propsReceived.push("..." + el.name.getText()); continue; }
        c.propsReceived.push(el.name.getText());
      }
    } else propsIdent = p0.name.getText();
  }
  const refs = new Map<string, { total: number; forward: number }>();
  const bump = (k: string, fwd: boolean) => {
    const r = refs.get(k) ?? { total: 0, forward: 0 };
    r.total++; if (fwd) r.forward++; refs.set(k, r);
  };
  const rendered = new Set<string>();
  const visit = (n: any) => {
    // hooks
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText();
      const h = callee.replace(/^React\./, "");
      if (h === "useState" || h === "useReducer") c.useState++;
      else if (h === "useEffect" || h === "useLayoutEffect") c.useEffect++;
      else if (h === "useMemo") c.useMemo++;
      else if (h === "useCallback") c.useCallback++;
      else if (h === "useRef") c.useRef++;
      const m = /^(use[A-Z]\w*Store)$/.exec(callee);
      if (m && callee !== "useSyncExternalStore") {
        const arg = n.arguments[0];
        let whole = false; let how = "selector";
        if (!arg) { whole = true; how = "no selector"; }
        else if ((ts.isArrowFunction(arg)) && ts.isIdentifier(arg.body) && arg.parameters[0]?.name.getText() === arg.body.getText()) { whole = true; how = "identity selector"; }
        else if (ts.isArrowFunction(arg) && (ts.isObjectLiteralExpression(arg.body) || ts.isArrayLiteralExpression(arg.body) || (ts.isParenthesizedExpression(arg.body) && (ts.isObjectLiteralExpression(arg.body.expression) || ts.isArrayLiteralExpression(arg.body.expression))))) {
          const shallow = n.arguments.length > 1 && /shallow/i.test(n.arguments[1].getText());
          how = shallow ? "object selector + shallow" : "object/array selector WITHOUT shallow (new ref every change)";
          if (!shallow) whole = true;
        }
        // destructuring of the result?
        const decl = n.parent;
        if (whole && how === "no selector" && decl && ts.isVariableDeclaration(decl) && ts.isObjectBindingPattern(decl.name)) how = "no selector + destructure {" + decl.name.elements.map((e: any) => e.name.getText()).join(",") + "}";
        c.stores.push({ hook: callee, line: line(sf, n.getStart(sf)), whole, how });
      }
    }
    // jsx
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const t = tagName(n);
      if (/^[A-Z]/.test(t) || t.includes(".")) rendered.add(t);
      else c.intrinsic++;
      for (const a of attrsOf(n)) {
        if (!ts.isJsxAttribute(a) || !a.initializer || !ts.isJsxExpression(a.initializer) || !a.initializer.expression) continue;
        const an = a.name.getText(); const ex = a.initializer.expression;
        if (an === "style" && ts.isObjectLiteralExpression(ex)) c.inlineStyles++;
        if (/^on[A-Z]/.test(an) && (ts.isArrowFunction(ex) || ts.isFunctionExpression(ex))) c.inlineHandlers++;
      }
    }
    // inner render helpers
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && /^render[A-Z]/.test(n.name.text) && n.initializer && isJsxish(n.initializer)) c.renderFns.push(n.name.text);
    // prop references
    if (ts.isIdentifier(n)) {
      const nm = n.text; const par = n.parent;
      const isBindingSite = par && ((ts.isBindingElement(par) && (par.name === n || par.propertyName === n)) || (ts.isPropertyAccessExpression(par) && par.name === n) || (ts.isPropertyAssignment(par) && par.name === n) || ts.isJsxAttribute(par));
      if (!isBindingSite) {
        if (propsIdent && nm === propsIdent && par && ts.isPropertyAccessExpression(par) && par.expression === n) {
          const key = par.name.text;
          if (!c.propsReceived.includes(key)) c.propsReceived.push(key);
          const fwd = par.parent && ts.isJsxExpression(par.parent) && par.parent.parent && ts.isJsxAttribute(par.parent.parent);
          bump(key, !!fwd);
        } else if (!propsIdent && c.propsReceived.includes(nm)) {
          const fwd = par && ts.isJsxExpression(par) && par.parent && ts.isJsxAttribute(par.parent);
          const spreadFwd = par && ts.isJsxSpreadAttribute(par);
          bump(nm, !!(fwd || spreadFwd));
        } else if (propsIdent && nm === propsIdent && par && ts.isJsxSpreadAttribute(par)) {
          c.spreadProps = true; bump("{...props}", true);
        }
      }
    }
    // don't descend into nested component definitions
    ts.forEachChild(n, visit);
  };
  if (fn.body) visit(fn.body);
  for (const p of c.propsReceived) {
    const k = p.replace(/^\.\.\./, "");
    const r = refs.get(k);
    if (r && r.total > 0) {
      if (r.forward === r.total) c.propsPassedThrough.push(p); else c.propsUsed.push(p);
    }
  }
  c.renders = [...rendered];
  return c;
}

export function analyseFile(path: string, rel: string): FileInfo {
  const src = Deno.readTextFileSync(path);
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const info: FileInfo = { file: rel, lines: src.split("\n").length, comps: [], fns: [], shapes: [], imports: new Map(), exports: [] };
  const compRanges: { name: string; s: number; e: number }[] = [];

  const consider = (name: string, fn: any, exported: boolean) => {
    if (!fn) return;
    if (/^[A-Z]/.test(name) && isJsxish(fn)) {
      info.comps.push(analyseComp(sf, name, fn, exported, rel));
      compRanges.push({ name, s: fn.pos, e: fn.end });
    }
  };
  const visitTop = (n: any) => {
    if (ts.isImportDeclaration(n)) {
      const spec = n.moduleSpecifier.text;
      const cl = n.importClause;
      if (cl?.name) info.imports.set(cl.name.text, spec);
      const nb = cl?.namedBindings;
      if (nb && ts.isNamedImports(nb)) for (const e of nb.elements) info.imports.set(e.name.text, spec);
      if (nb && ts.isNamespaceImport(nb)) info.imports.set(nb.name.text, spec);
    }
    const exported = !!n.modifiers?.some((m: any) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isFunctionDeclaration(n) && n.name) { consider(n.name.text, n, exported); if (exported) info.exports.push(n.name.text); }
    if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) {
      if (!ts.isIdentifier(d.name)) continue;
      if (exported) info.exports.push(d.name.text);
      consider(d.name.text, unwrapFn(d.initializer), exported);
      // dynamic(() => import(...)) mapping
      if (d.initializer && ts.isCallExpression(d.initializer) && d.initializer.expression.getText() === "dynamic") {
        const m = /import\(['"]([^'"]+)['"]\)/.exec(d.initializer.getText());
        if (m) info.imports.set(d.name.text, m[1]);
      }
    }
    if (ts.isExportAssignment(n)) info.exports.push("default");
    if (ts.isExportDeclaration(n) && n.exportClause && ts.isNamedExports(n.exportClause)) for (const e of n.exportClause.elements) info.exports.push(e.name.text);
  };
  ts.forEachChild(sf, visitTop);

  const ownerOf = (pos: number) => compRanges.find((r) => pos >= r.s && pos < r.e)?.name ?? "(module)";

  // all named functions (top-level and nested) for size/cc/call graph
  const fnNodes: { name: string; node: any }[] = [];
  const visitFns = (n: any) => {
    let name: string | null = null; let fnode: any = null;
    if (ts.isFunctionDeclaration(n) && n.name) { name = n.name.text; fnode = n; }
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) { const f = unwrapFn(n.initializer) ?? (n.initializer && ts.isCallExpression(n.initializer) && /^(React\.)?use(Callback|Memo)$/.test(n.initializer.expression.getText()) ? unwrapFn(n.initializer.arguments[0]) : null); if (f) { name = n.name.text; fnode = f; } }
    else if (ts.isMethodDeclaration(n) && n.name) { name = n.name.getText(); fnode = n; }
    if (name && fnode) fnNodes.push({ name, node: fnode });
    ts.forEachChild(n, visitFns);
  };
  visitFns(sf);
  const names = new Set(fnNodes.map((f) => f.name));
  for (const { name, node } of fnNodes) {
    const s = line(sf, node.getStart(sf)), e = line(sf, node.end);
    const calls = new Set<string>();
    const vc = (n: any) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && names.has(n.expression.text) && n.expression.text !== name) calls.add(n.expression.text);
      // handler references like onClick={handleX}
      if (ts.isJsxExpression(n) && n.expression && ts.isIdentifier(n.expression) && names.has(n.expression.text) && n.expression.text !== name) calls.add(n.expression.text);
      ts.forEachChild(n, vc);
    };
    if (node.body) vc(node.body);
    info.fns.push({ name, file: rel, start: s, end: e, lines: e - s + 1, cc: cyclomatic(node), calls: [...calls], owner: ownerOf(node.pos) });
  }

  // JSX shapes of intrinsic interactive / container elements
  const visitShapes = (n: any) => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const t = tagName(n);
      if (/^[a-z]/.test(t)) {
        const attrs = attrsOf(n).map((a: any) => ts.isJsxAttribute(a) ? a.name.getText() : "{...}").filter((a: string) => a !== "key").sort();
        const typeAttr = attrsOf(n).find((a: any) => ts.isJsxAttribute(a) && a.name.getText() === "type");
        const role = attrsOf(n).find((a: any) => ts.isJsxAttribute(a) && a.name.getText() === "role");
        const tag = t + (typeAttr?.initializer && ts.isStringLiteral(typeAttr.initializer) ? `[type=${typeAttr.initializer.text}]` : "") + (role?.initializer && ts.isStringLiteral(role.initializer) ? `[role=${role.initializer.text}]` : "");
        const kids = ts.isJsxElement(n) ? n.children.filter((k: any) => ts.isJsxElement(k) || ts.isJsxSelfClosingElement(k)).map((k: any) => tagName(k)) : [];
        const sig = `${tag}(${attrs.filter((a: string) => /^(on[A-Z]|aria-|data-|role|title|disabled|type|value|min|max|step|checked|className|style)/.test(a)).join(",")})>[${kids.join(",")}]`;
        const text = ts.isJsxElement(n) ? n.children.map((k: any) => k.getText()).join("").replace(/\s+/g, " ").slice(0, 40) : "";
        info.shapes.push({ file: rel, line: line(sf, n.getStart(sf)), tag, cls: classText(n), attrs, sig, text, owner: ownerOf(n.pos) });
      }
    }
    ts.forEachChild(n, visitShapes);
  };
  visitShapes(sf);
  return info;
}

/** find the JSX element whose className mentions `cls` and report its subtree metrics */
export function subtreeByClass(path: string, rel: string, cls: string) {
  const src = Deno.readTextFileSync(path);
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let hit: any = null;
  const v = (n: any) => { if (hit) return; if ((ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && new RegExp(`\\b${cls}\\b`).test(classText(n).split(" ")[0] ?? "")) { hit = n; return; } ts.forEachChild(n, v); };
  v(sf);
  if (!hit) return null;
  let inlineStyles = 0, inlineHandlers = 0, elements = 0, buttons = 0, inputs = 0, depth = 0;
  const comps = new Set<string>();
  const w = (n: any, d: number) => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      elements++; depth = Math.max(depth, d);
      const t = tagName(n);
      if (/^[A-Z]/.test(t)) comps.add(t);
      if (t === "button") buttons++;
      if (t === "input" || t === "textarea" || t === "select") inputs++;
      for (const a of attrsOf(n)) {
        if (!ts.isJsxAttribute(a) || !a.initializer || !ts.isJsxExpression(a.initializer) || !a.initializer.expression) continue;
        const ex = a.initializer.expression; const an = a.name.getText();
        if (an === "style" && ts.isObjectLiteralExpression(ex)) inlineStyles++;
        if (/^on[A-Z]/.test(an) && (ts.isArrowFunction(ex) || ts.isFunctionExpression(ex))) inlineHandlers++;
      }
      d++;
    }
    ts.forEachChild(n, (k: any) => w(k, d));
  };
  w(hit, 0);
  return { start: line(sf, hit.getStart(sf)), end: line(sf, hit.end), lines: line(sf, hit.end) - line(sf, hit.getStart(sf)) + 1, elements, depth, buttons, inputs, inlineStyles, inlineHandlers, comps: [...comps] };
}
