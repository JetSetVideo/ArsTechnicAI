// ─────────────────────────────────────────────────────────────────────────────
// W10 Prompt node helpers (lane `authoring`). PURE: no store, no catalog values.
//
// A Prompt holds hand-written words:
//   • main text with `{name}` variables — each variable without a list becomes an optional text INPUT port
//     `var:<name>` on the Prompt node (`params.variables`, kept in sync through `retypeNode`);
//   • an "Avoid" text (negative), which may use the same variables;
//   • list variables `bg = white | marble | oak` (`params.lists` / `meta.lists`): every value is one run, and
//     several lists multiply (2 lists of 3 and 4 values → 12 runs). Only lists the text actually uses multiply.
//
// Generate (lane generate) reads a wired Prompt with:
//   expandPrompt(promptPayload(source, variant), wiredPromptVars(source, nodes, edges))
// → one PromptRun per list combination: { text, negative, values, missing }.
// Signatures are frozen on artifacts/w10-generate/b-authoring.md.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { CHARACTER_TYPE, characterFill } from '@/lib/pipeline/characterRefs';
import { STYLE_DNA_TYPE, styleFromNode } from '@/lib/bible/style';
import { dropScriptTags, SCRIPT_REF_REGEX, tagTreeText } from '@/lib/pipeline/scriptComposition';
import { expandText, isWrittenOutput, TAG_INPUT_PORT, TAG_OWNER_TYPES, taggedIds, tagSourceText } from '@/lib/pipeline/promptTags';
// W10 fix (lane reuse): the Character runner registers itself here (every runner/plan path imports this module)
// until lib/pipeline/runners/index.ts lists it — proposals-reuse.md.
import '@/lib/pipeline/runners/character';

/** Most runs one Prompt may expand to (the Generate card shows the real product before paying). */
export const LIST_RUN_CAP = 500;
/** Input-port prefix of variable ports (same as nodes/prompt.ts PROMPT_VAR_PORT_PREFIX; kept here to stay pure). */
export const VAR_PORT_PREFIX = 'var:';

/** `{name}`: a letter or _ first, then letters, digits, _ or - (max 32). `{__input_x}` (template internals) is ignored. */
const VAR_RE = /\{([A-Za-z_][A-Za-z0-9_-]{0,31})\}/g;

function isUserVar(name: string): boolean {
  return !name.startsWith('__');
}

/** Variable names used in the main text (then the Avoid text), in first-seen order, unique. */
export function promptVariables(text: string, negative = ''): string[] {
  const seen: string[] = [];
  for (const src of [text ?? '', negative ?? '']) {
    for (const m of src.matchAll(VAR_RE)) {
      const name = m[1];
      if (isUserVar(name) && !seen.includes(name)) seen.push(name);
    }
  }
  return seen;
}

/** One list line `bg = white | marble | oak` (also `bg: a | b`). Values trimmed, empties dropped, unique. */
export function parseListLine(line: string): { name: string; values: string[] } | null {
  const m = /^\s*\{?([A-Za-z_][A-Za-z0-9_-]{0,31})\}?\s*[=:]\s*(.*)$/.exec(line ?? '');
  if (!m || !isUserVar(m[1])) return null;
  const values: string[] = [];
  for (const raw of m[2].split('|')) {
    const v = raw.trim();
    if (v && !values.includes(v)) values.push(v);
  }
  return values.length ? { name: m[1], values } : null;
}

/** Every list line of a block (one per line; `#` comments and unparsable lines are skipped; a repeated name wins last). */
export function parseLists(src: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of (src ?? '').split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const got = parseListLine(line);
    if (got) out[got.name] = got.values;
  }
  return out;
}

/** The block form of `lists` (inverse of parseLists). */
export function formatLists(lists: Record<string, string[]> | undefined): string {
  return Object.entries(lists ?? {}).map(([k, vs]) => `${k} = ${vs.join(' | ')}`).join('\n');
}

/** Clean a stored lists value (params / meta may hold anything after a hand-edited draft). */
export function cleanLists(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]{0,31}$/.test(k) || !isUserVar(k) || !Array.isArray(v)) continue;
    const vals = v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean);
    if (vals.length) out[k] = [...new Set(vals)];
  }
  return out;
}

/** Variables that become input ports (`params.variables`): used in the texts, minus the ones a list fills. */
export function portVariables(text: string, negative: string, lists: Record<string, string[]>): string[] {
  return promptVariables(text, negative).filter((n) => !(n in (lists ?? {})));
}

/** Lists the texts actually use (only these multiply runs). */
export function usedListNames(payload: Pick<PromptPayload, 'text' | 'negative' | 'lists'>): string[] {
  const used = promptVariables(payload.text, payload.negative);
  return Object.keys(payload.lists ?? {}).filter((k) => used.includes(k) && (payload.lists[k]?.length ?? 0) > 0);
}

/** Number of runs the lists give (product of their sizes; 1 with no list). Not capped. */
export function comboCount(lists: Record<string, string[]>, only?: string[]): number {
  const names = (only ?? Object.keys(lists ?? {})).filter((k) => (lists?.[k]?.length ?? 0) > 0);
  return names.reduce((n, k) => n * lists[k].length, 1);
}

/**
 * Every combination of list values, in a stable order (the FIRST list varies slowest: bg=white·light=soft,
 * bg=white·light=hard, bg=marble·…). `[{}]` when there is no list. At most `cap` combinations.
 */
export function listCombos(lists: Record<string, string[]>, only?: string[], cap = LIST_RUN_CAP): Record<string, string>[] {
  const names = (only ?? Object.keys(lists ?? {})).filter((k) => (lists?.[k]?.length ?? 0) > 0);
  let out: Record<string, string>[] = [{}];
  for (const name of names) {
    const next: Record<string, string>[] = [];
    for (const combo of out) {
      for (const value of lists[name]) {
        if (next.length >= cap) break;
        next.push({ ...combo, [name]: value });
      }
      if (next.length >= cap) break;
    }
    out = next;
  }
  return out;
}

/** Replace `{name}` with values; names without a value stay literal and are listed in `missing` (unique). */
export function fillTemplate(text: string, values: Record<string, string>): { text: string; missing: string[] } {
  const missing: string[] = [];
  const out = (text ?? '').replace(VAR_RE, (whole, name: string) => {
    if (!isUserVar(name)) return whole;
    const v = values?.[name];
    if (typeof v === 'string' && v.trim() !== '') return v;
    if (!missing.includes(name)) missing.push(name);
    return whole;
  });
  return { text: out, missing };
}

export interface PromptPayload {
  text: string;
  negative: string;
  lists: Record<string, string[]>;
  /** Port variables (no list names). */
  variables: string[];
}

function frontVariant(node: PipelineNode): NodeVariant | undefined {
  return node.variants?.find((v) => v.id === node.activeVariantId) ?? node.variants?.[0];
}

/**
 * What a Prompt node says: the working (front) version when there is one (`text`, `meta.negative`,
 * `meta.lists`), else its params (a Prompt typed before its first save).
 */
export function promptPayload(node: PipelineNode, variant?: NodeVariant): PromptPayload {
  const v = variant ?? frontVariant(node);
  const p = node.params ?? {};
  const text = typeof v?.text === 'string' ? v.text : typeof p.text === 'string' ? p.text : '';
  const metaNeg = v?.meta?.negative;
  const negative = typeof metaNeg === 'string' ? metaNeg : typeof p.negative === 'string' ? p.negative : '';
  const lists = cleanLists(v?.meta && 'lists' in v.meta ? v.meta.lists : p.lists);
  return { text, negative, lists, variables: portVariables(text, negative, lists) };
}

/** Values wired into a Prompt: variables, untagged context paragraphs, and the expanded text of each @tag. */
export interface WiredPromptVars {
  values: Record<string, string>;
  context: string[];
  /** R12 P4: `@{script:<id>}` → that card's words, nested tags expanded (cycles / missing cards give ''). */
  tags?: Record<string, string>;
}

/**
 * Text wired INTO a Prompt node: `var:<name>` ports → values (several wires on one port join with ", "),
 * `context` port → the @tag texts (R12: a wired card is tagged in the text and inlined there) or, when its tag was
 * removed from the text, an extra paragraph. Reads each source's front version text; a Character (W10 fix) gives
 * its name + look (`characterFill`: "Nia (short black hair; wearing a red scarf)") even before it has a version.
 */
export function wiredPromptVars(
  node: PipelineNode,
  nodes: PipelineNode[],
  edges: PipelineEdge[],
): WiredPromptVars {
  const values: Record<string, string> = {};
  const context: string[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ownText = tagSourceText(node);
  const tagged = new Set(taggedIds(ownText));
  // R12 L3: an AI-written output already holds the tagged cards' words (they were its brief's inputs).
  const writtenOutput = isWrittenOutput(frontVariant(node));
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = byId.get(e.from);
    if (!src) continue;
    if (e.toPort === TAG_INPUT_PORT && (tagged.has(src.id) || writtenOutput)) continue;
    const raw = src.type === CHARACTER_TYPE ? characterFill(src) : (frontVariant(src)?.text ?? '');
    const text = (raw.includes('@{script:') ? expandText(raw, nodes, src.id).text : raw).trim();
    if (!text) continue;
    if (e.toPort.startsWith(VAR_PORT_PREFIX)) {
      const name = e.toPort.slice(VAR_PORT_PREFIX.length);
      values[name] = values[name] ? `${values[name]}, ${text}` : text;
    } else if (e.toPort === TAG_INPUT_PORT) {
      context.push(text);
    }
  }
  const tags: Record<string, string> = {};
  if (tagged.size) {
    for (const part of expandText(ownText, nodes, node.id).parts) {
      if (part.kind === 'tag' && !(part.nodeId in tags)) tags[part.nodeId] = part.status === 'ok' ? tagTreeText(part.parts) : '';
    }
  }
  return { values, context, tags };
}

/** Replace every @tag with its expanded words; unknown / empty tags go with their separator (no stray " ."). */
export function replaceTags(text: string, tags: Record<string, string> | undefined): string {
  if (!text || !text.includes('@{script:')) return text ?? '';
  return dropScriptTags(text, (id) => !tags?.[id]?.trim())
    .replace(SCRIPT_REF_REGEX, (_whole, id: string) => tags?.[id] ?? '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export interface PromptRun {
  /** Main text with every known variable filled in (+ wired context paragraphs). */
  text: string;
  negative: string;
  /** The values used for this run: wired variables + this run's list values (name-template tokens). */
  values: Record<string, string>;
  /** Variables still empty (shown as a readiness warning before paying). */
  missing: string[];
}

/** One run per list combination (lists the text does not use never multiply). */
export function expandPrompt(
  payload: PromptPayload,
  wired?: WiredPromptVars,
  opts: { cap?: number } = {},
): PromptRun[] {
  const combos = listCombos(payload.lists, usedListNames(payload), opts.cap ?? LIST_RUN_CAP);
  const base = wired?.values ?? {};
  const ctx = (wired?.context ?? []).filter(Boolean);
  return combos.map((combo) => {
    const values = { ...base, ...combo };
    const main = fillTemplate(replaceTags(payload.text, wired?.tags), values);
    const neg = fillTemplate(payload.negative, values);
    const text = ctx.length ? [main.text.trim(), ...ctx].filter(Boolean).join('\n\n') : main.text;
    const missing = [...main.missing, ...neg.missing.filter((m) => !main.missing.includes(m))];
    return { text, negative: neg.text, values, missing };
  });
}

/**
 * R12 fix L2: the text a wire carries to ANY card (Shot List, Key Visual, Dialogue, NB3 nodes…). A Prompt sends
 * its words with @tags expanded (missing cards skipped), wired `{variables}` filled and untagged context added —
 * never a raw `@{script:<id>}` token. List variables stay as written (only Generate makes one run per value).
 * Other cards send their version's text as is.
 */
export function wireText(src: PipelineNode, variant: NodeVariant | undefined, nodes: PipelineNode[], edges: PipelineEdge[]): string {
  // R14 CORE (CB-02): Style DNA is compiled LIVE from its params — no Run needed, never stale, negatives excluded.
  if (src.type === STYLE_DNA_TYPE) return styleFromNode(src).positive;
  if (!TAG_OWNER_TYPES.has(src.type)) return variant?.text ?? '';
  const payload = promptPayload(src, variant);
  if (!payload.text.trim()) return '';
  const wired = wiredPromptVars(src, nodes, edges);
  const main = fillTemplate(replaceTags(payload.text, wired.tags), wired.values).text.trim();
  return [main, ...wired.context].filter(Boolean).join('\n\n');
}

/** Short card/panel line: "3 runs · bg × 3" / "12 runs · bg × 3 · light × 4" / "" with no list. */
export function listSummary(payload: Pick<PromptPayload, 'text' | 'negative' | 'lists'>): string {
  const used = usedListNames(payload);
  if (!used.length) return '';
  const n = comboCount(payload.lists, used);
  return `${n} run${n === 1 ? '' : 's'} · ${used.map((k) => `${k} × ${payload.lists[k].length}`).join(' · ')}`;
}

/**
 * W10 fix (lane reuse): the working version a Prompt should get from its params when it has none yet (a workflow
 * or starter insert copies params, never versions — Generate would refuse "wired but empty"). Null when empty.
 */
export function promptVersionFromParams(node: Pick<PipelineNode, 'params' | 'variants'>):
  { label: string; text: string; meta: { negative: string; lists: Record<string, string[]> } } | null {
  if (node.variants.length) return null;
  const p = node.params ?? {};
  const text = typeof p.text === 'string' ? p.text : '';
  const negative = typeof p.negative === 'string' ? p.negative : '';
  if (!text.trim() && !negative.trim()) return null;
  return { label: 'Prompt', text, meta: { negative, lists: cleanLists(p.lists) } };
}
