// ─────────────────────────────────────────────────────────────────────────────
// W10 FIX lane `safety` — what "Run pipeline" will do and cost, BEFORE anything is sent (J-critic D2, filmshop #3).
//
// One pure quote over the whole canvas: every paid node's price (Generate from its own plan, batch-multiplied;
// other model nodes from their count × the per-run estimate, × the pictures of an "all versions" upstream), which
// nodes are skipped because they are done and their inputs + params have not changed since their last run, and
// whether the total is over the project limit (the lowest "Ask before spending more than" of the Generates on the
// canvas, default $1). The toolbar shows `usd` on the button and asks ONCE above the limit; runAll refuses a quote
// over the limit that was not confirmed, and runs only what the quote says.
//
// "Up to date": Generate = its newest batch is complete and the batch key (prompt, pictures, params) is the same
// (lib/pipeline/runners/generate.ts pendingRun). Other nodes = the front version carries `meta.runKey` equal to
// nodeFingerprint() (params + every wire + the upstream versions it read), stamped by runNode after a clean run.
// A node downstream of a node that will run is never skipped (its inputs are about to change).
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { buildPrompt, PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { generatePlan, runInputsFromGraph, runUsd, type PlanCall } from '@/lib/pipeline/generatePlan';
import { GENERATE_MODEL_IDS, MODEL_OPTIONS, modelByApiId, modelIdOf, modelSwitchPatch, resizeModelSwitchPatch } from '@/lib/pipeline/generateModels';
import { planFromGraph } from '@/lib/pipeline/planCache';
import { confirmLimit, hashKey, madeKeys, pendingRun } from '@/lib/pipeline/runners/generate';
import { madeState, type MadeState } from '@/lib/pipeline/madeLedger';
import { nb3Items, type Nb3Item } from '@/lib/pipeline/runners/nb3';
import { extendCall, resizeIsFree, resizeKeyIgnores, resizeModel, resizePlan, RESIZE_UNSENT_PARAMS } from '@/lib/expand/plan';
import { folderCountsVersion, knownFolderCount, parseSourceLines } from '@/lib/expand/client';
import { pictureKey } from '@/lib/pipeline/canvasPictures';
import { LEGACY_EXPAND_MODEL } from '@/lib/expand/prompt';
import { estimatePlanUsd, isNb3PlannedType, MASK_PARAMS, planNb3Node } from '@/lib/nb3/nodeOps';
import { estimateUsd } from '@/lib/nb3/estimate';
import { isModelUnavailableMessage } from '@/lib/pipeline/runState';
import { normalizeImageSize } from '@/lib/pipeline/bananaModels';
import { isLegacyImportType } from '@/lib/pipeline/nodeDisplay';
import { runnerFor, runnerOptions, type RunInput } from '@/lib/pipeline/runners';
import { CHARACTER_SHEET_TYPE, sheetPlan, sheetWiresFromGraph } from '@/lib/pipeline/runners/characterSheet';
import { LIGHT_CHARACTER_PORT, lightMatrixPlan, type LightMatrixPlan } from '@/lib/pipeline/runners/lightRoom';
import { FILM_TYPE } from '@/lib/film/model';
import { STYLE_DNA_TYPE, styleFromNode, styleRefsOf } from '@/lib/bible/style';
import { filmLayoutOf, layoutKey } from '@/lib/film/layout';
import { carriedVariants } from '@/lib/cut/pieceList';

export const RUN_KEY_META = 'runKey';
/**
 * R15 FIX (ADV-01): stamped on EVERY run that made a version, clean or not (a warning that came after the first
 * output, a refused save, a Stop, a partial batch). A paid card whose front version carries the fingerprint it
 * would have now is a RE-RUN of unchanged inputs: the quote marks it `again` and it always needs a confirm.
 */
export const RAN_KEY_META = 'ranKey';
/**
 * R19 INTEGRATE (SPEND F1): the wired Style DNA a run read, stamped beside runKey/ranKey. A Style DNA has no version, so
 * a DNA edit never moved the card's fingerprint. Load-safe rule: only stamps that CARRY `dnaKey` compare it — cards
 * stamped before R19 keep their exact freshness (no silent re-key, no unasked re-run); their next run records it.
 */
export const DNA_KEY_META = 'dnaKey';
/** What the directly wired Style DNA cards compile to (live params), or undefined when none is wired. */
export function wiredStyleStamp(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string | undefined {
  const parts: string[] = [];
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (src?.type === STYLE_DNA_TYPE) parts.push(`${e.toPort}<${e.from}:${styleFromNode(src).key}`);
  }
  return parts.length ? hashKey(JSON.stringify(parts.sort())) : undefined;
}

/**
 * R19 FIX SPEND (Q3, BRK-08): the wired Style DNA's REFERENCE PICTURES a run sends (Sheet, Generate, boards read them
 * through `styleRefsOf`), stamped beside dnaKey as `dnaRefs`. Same load-safe rule: compared only when a stamp carries
 * it, so cards run before this never re-key. A picture = its version id + where it lives (a data URL by its length +
 * tail — never hashed whole on every quote). Undefined when no DNA is wired; a wired DNA with no pictures = '[]'s hash.
 */
export const DNA_REFS_META = 'dnaRefs';
const refIdentity = (url: string) => (url.startsWith('data:') ? `data:${url.length}:${url.slice(-48)}` : url);
export function wiredStyleRefsStamp(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string | undefined {
  const parts: string[] = [];
  let wired = false;
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (src?.type !== STYLE_DNA_TYPE) continue;
    wired = true;
    for (const r of styleRefsOf(src.id, nodes, edges)) parts.push(`${e.from}<${r.variantId}@${refIdentity(r.url)}`);
  }
  return wired ? hashKey(JSON.stringify(parts.sort())) : undefined;
}

/**
 * R15 FIX (ADV-03): params that only say WHERE/HOW the picture is saved (file name, Save to, folder, format). For a
 * PAID card they are not part of its fingerprint: re-naming or moving the output never re-pays the model — the new
 * name / folder applies to the next run. Free cards (Resize…) keep them: their run IS the save, and it is free.
 * A catalog param counts when it sits in the 'Save' section; params a panel stores without a def (Sheet) by id.
 */
const SAVE_ONLY_IDS = new Set(['nameTemplate', 'saveTo', 'folder', 'subfolder', 'format']);
export function isSaveOnlyParam(node: Pick<PipelineNode, 'type'> & { params?: Record<string, unknown> }, key: string): boolean {
  if (!isPaidKind(node)) return false;
  const def = PIPELINE_NODE_DEFS[node.type]?.params?.find((p) => p.id === key);
  if (def) return def.section === 'Save';
  return SAVE_ONLY_IDS.has(key);
}

/** Executions that call a paid model. */
const PAID_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'banana-text', 'expand', 'nb3']);
/** Executions run once per picture when an upstream node sends all its versions (store batch loop). */
const BATCHED_EXECUTIONS = new Set(['banana-image', 'banana-image-edit', 'nb3']);
/** Never run: no version, no cost (authored, imported) — except a Prompt in an AI writing mode (R12 L3). */
const NEVER_RUN = new Set(['author', 'import']);

/** R12 L3: a Prompt card in an AI writing mode (New draft / Weave / Continue / Refine) is a paid text card. */
export function isAiWritingPrompt(node: Pick<PipelineNode, 'type' | 'params'>): boolean {
  const mode = node.params?.generationMode;
  return node.type === 'prompt' && typeof mode === 'string' && mode !== 'hand';
}

/**
 * Does Run (card, toolbar, store) do anything for this card? The ONE "never runs" rule (C3): hand-written and
 * imported cards never run; legacy import cards neither; a Prompt in an AI writing mode does.
 */
export function cardRuns(node: Pick<PipelineNode, 'type' | 'params'>): boolean {
  const def = PIPELINE_NODE_DEFS[node.type];
  if (!def || isLegacyImportType(node.type)) return false;
  return !NEVER_RUN.has(def.execution) || isAiWritingPrompt(node);
}

export function isPaidNode(node: Pick<PipelineNode, 'type'> & { params?: Record<string, unknown> }): boolean {
  // R18 N4: a Resize in Fit / Zoom / Scale runs locally (sharp) — free, never a model call, never a spend confirm.
  if (node.type === RESIZE_TYPE && resizeIsFree(node.params)) return false;
  return isPaidKind(node);
}

/**
 * Paid by its execution (every Resize counts, whatever its mode). Only the fingerprint uses it: a Resize's Save
 * params stayed out of its run key when every Resize was "paid" — keeping that for free modes keeps every existing
 * card's stamp (R18 N4: freshness of existing cards unchanged).
 */
function isPaidKind(node: Pick<PipelineNode, 'type'> & { params?: Record<string, unknown> }): boolean {
  return PAID_EXECUTIONS.has(PIPELINE_NODE_DEFS[node.type]?.execution ?? '') || isAiWritingPrompt({ type: node.type, params: node.params ?? {} });
}

const front = (n: PipelineNode): NodeVariant | undefined => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];

/**
 * What a node's run reads: its params (minus the spend limit / internal keys) + every wire into it + the upstream
 * versions it would use (all of them for an import / "all versions" source). Positions and titles are ignored.
 */
export function nodeFingerprint(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], opts: { withSaveParams?: boolean; /** R19 FIX SPEND (Q3): Style DNA wires without their version ids. */ dnaFree?: boolean } = {}): string {
  const params = Object.keys(node.params ?? {}).sort()
    .filter((k) => k !== 'confirmAbove' && !k.startsWith('__') && (opts.withSaveParams || !isSaveOnlyParam(node, k)))
    .map((k) => [k, node.params[k]]);
  const wires = edges.filter((e) => e.to === node.id)
    .map((e) => {
      const src = nodes.find((n) => n.id === e.from);
      if (!src) return `${e.toPort}<missing`;
      // A Style DNA is read LIVE (its params / pictures — dnaKey + dnaRefs), never its version: a re-run of the DNA card
      // (new version id, same style) is no change for the dnaFree stamp.
      if (opts.dnaFree && src.type === STYLE_DNA_TYPE) return `${e.toPort}<${e.from}:${e.fromPort}:dna`;
      const all = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
      const vs = all ? carriedVariants(src) : [front(src)].filter(Boolean) as NodeVariant[];
      return `${e.toPort}<${e.from}:${e.fromPort}:${vs.map((v) => `${v.id}@${v.updatedAt ?? v.createdAt ?? ''}`).join(',')}`;
    })
    .sort();
  return hashKey(JSON.stringify([node.type, params, wires]));
}

/** Done, and nothing it reads changed since that run (non-Generate nodes). */
export function isUpToDate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): boolean {
  if (node.status === 'error' || node.status === 'running') return false;
  const v = node.variants[0];
  // R13 FIX DF5 (ST-J-1): a Film is fresh while its cut is — group members are not wires, so compare the layout key
  // the runner / export stamped with the cut the Film would make now.
  if (node.type === FILM_TYPE) return typeof v?.meta?.filmKey === 'string' && v.meta.filmKey === layoutKey(filmLayoutOf(node, nodes, edges));
  // R19 SPEND × LEDGER: a keyed NB3 tool is fresh by its items only — a Stop leaves no error, so its card stamp would
  // otherwise read "up to date" with pictures still missing (resume must pay only those, not be skipped/refused).
  if (isNb3PlannedType(node.type) && nb3Quote(node, nodes, edges).keyed) return nb3Quote(node, nodes, edges).upToDate;
  if (stampMatches(node, v?.meta?.[RUN_KEY_META], nodes, edges)) return true;
  // R18 N4: a Resize whose every picture × alternative is already on the card (item keys) is done too — changing a
  // setting and back, or a run that was stopped and resumed, pays nothing again.
  if (node.type === RESIZE_TYPE) return resizeQuote(node, nodes, edges).upToDate;
  // R19 P5 (LEDGER L2): a keyed NB3 tool whose every item (picture × call) is on the card is done (resume / Stop / changed back).
  if (!isNb3PlannedType(node.type)) return false;
  const nq = nb3Quote(node, nodes, edges);
  return nq.keyed && nq.upToDate;
}

/** R19 P5: an NB3 tool's items against its card — memo per node object + graph identity (quote runs per store change). */
const NB3_QUOTES = new WeakMap<PipelineNode, { nodes: PipelineNode[]; edges: PipelineEdge[]; q: MadeState<Nb3Item> & { keyed: boolean } }>();
export function nb3Quote(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): MadeState<Nb3Item> & { keyed: boolean } {
  const hit = NB3_QUOTES.get(node);
  if (hit && hit.nodes === nodes && hit.edges === edges) return hit.q;
  const q = { ...madeState(node, nb3Items(node, nodes, edges).items), keyed: node.variants.some((v) => typeof v.meta?.itemKey === 'string') };
  NB3_QUOTES.set(node, { nodes, edges, q });
  return q;
}

/** A stamp equals the card's fingerprint now (or the pre-R15-FIX one, which still hashed the save params). */
function stampMatches(node: PipelineNode, key: unknown, nodes: PipelineNode[], edges: PipelineEdge[], meta = node.variants[0]?.meta): boolean {
  if (typeof key !== 'string') return false;
  // R19 INTEGRATE (F1): a stamp that recorded its wired Style DNA is stale once that DNA compiles differently.
  const dna = meta?.[DNA_KEY_META];
  if (typeof dna === 'string' && dna !== wiredStyleStamp(node, nodes, edges)) return false;
  // R19 FIX SPEND (Q3): …or once the DNA's reference pictures changed (only stamps that recorded them).
  const refs = meta?.[DNA_REFS_META];
  if (typeof refs === 'string' && refs !== wiredStyleRefsStamp(node, nodes, edges)) return false;
  if (key === nodeFingerprint(node, nodes, edges)) return true;
  // Stamps written before ADV-03 included the save params: accept them, or every done card re-runs (and re-pays) once.
  return Object.keys(node.params ?? {}).some((k) => isSaveOnlyParam(node, k))
    && key === nodeFingerprint(node, nodes, edges, { withSaveParams: true });
}

/**
 * R15 FIX (ADV-01): it already ran on exactly these inputs, even if that run is not "up to date" (warning after
 * the first output, refused save, Stop, part of a batch failed). Running it again pays for the same thing again.
 */
export function ranUnchanged(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): boolean {
  if (node.status === 'running' || node.type === 'generate' || node.type === FILM_TYPE) return false;
  // R18 N4: a Resize with item keys resumes — it pays only pictures not made yet (re-makes are MADE_GONE, asked).
  if (node.type === RESIZE_TYPE && resizeQuote(node, nodes, edges).keyed) return false;
  // R19 P5: a keyed NB3 tool resumes too — it pays only the items not made (re-makes are MADE_GONE, asked).
  if (isNb3PlannedType(node.type) && nb3Quote(node, nodes, edges).keyed) return false;
  const meta = node.variants[0]?.meta;
  if (stampMatches(node, meta?.[RAN_KEY_META], nodes, edges) || stampMatches(node, meta?.[RUN_KEY_META], nodes, edges)) return true;
  // R19 FIX SPEND (Q3, BRK-08): flipping a Style DNA setting back (A → B → A) is not a change — a kept version that ran
  // on exactly these inputs with this DNA is already made, so running again pays again (asked). Only versions that
  // RECORDED their DNA count (cards run before R19 keep their freshness).
  return dnaRanBefore(node, nodes, edges);
}

/**
 * R19 FIX SPEND (Q3, BRK-08): `dnaFree` = the card's fingerprint with its Style DNA wires taken WITHOUT the DNA's version
 * (a DNA re-run makes a new version id but the same live style), stamped beside dnaKey / dnaRefs on runs that read a
 * wired DNA. Undefined when no DNA is wired.
 */
export const DNA_FREE_META = 'dnaFree';
export function dnaFreeFingerprint(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string | undefined {
  return wiredStyleStamp(node, nodes, edges) === undefined ? undefined : nodeFingerprint(node, nodes, edges, { dnaFree: true });
}
/**
 * A kept version of this card was made from exactly these inputs AND this Style DNA (its settings + pictures) — e.g. the
 * DNA went A → B → A. Running again pays for a picture already made, so it is "Run again" (always asked). Only versions
 * that RECORDED `dnaFree` count: cards run before R19 FIX never re-key.
 */
export function dnaRanBefore(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): boolean {
  if (node.status === 'running' || node.type === 'generate' || node.type === FILM_TYPE) return false;
  if (!node.variants.some((v) => typeof v.meta?.[DNA_FREE_META] === 'string')) return false;
  const dna = wiredStyleStamp(node, nodes, edges);
  if (dna === undefined) return false;
  const free = nodeFingerprint(node, nodes, edges, { dnaFree: true });
  const refs = wiredStyleRefsStamp(node, nodes, edges);
  return node.variants.some((v) => v.meta?.[DNA_FREE_META] === free && v.meta?.[DNA_KEY_META] === dna
    && (typeof v.meta?.[DNA_REFS_META] !== 'string' || v.meta[DNA_REFS_META] === refs));
}

/** How many times the store's batch loop runs this node (pictures of an "all versions" upstream), else 1. */
function batchFactor(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): number {
  if (!BATCHED_EXECUTIONS.has(PIPELINE_NODE_DEFS[node.type]?.execution ?? '') || node.type === 'generate') return 1;
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    const pics = src?.outputAll ? carriedVariants(src).filter((v) => v.image).length : 0;
    if (pics > 1) return pics;
  }
  return 1;
}

const clampCount = (v: unknown, max: number): number => Math.max(1, Math.min(max, Math.round(Number(v ?? 1)) || 1));

/** Price of ONE run of a non-Generate paid node (≈, the app's own estimates), and how many model calls it makes. */
export function nodeRunEstimate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): { usd: number; runs: number } {
  const def = PIPELINE_NODE_DEFS[node.type];
  const exec = def?.execution;
  const factor = batchFactor(node, nodes, edges);
  const wired = edges.filter((e) => e.to === node.id).map((e) => nodes.find((n) => n.id === e.from)).filter(Boolean) as PipelineNode[];
  // R18 N4: Resize prices its real plan (mode, model, size, pictures) — the ONE Resize price (runner, toolbar, menu).
  if (node.type === RESIZE_TYPE) { const rq = resizeQuote(node, nodes, edges); return { usd: rq.usd, runs: rq.runs }; }
  // R19 P5 (LEDGER L2): a keyed NB3 tool with items left = exactly those items (the runner sends nothing else). Up to
  // date / a deliberate Run again falls through to the whole-batch price (the runner re-makes all).
  if (isNb3PlannedType(node.type)) {
    const nq = nb3Quote(node, nodes, edges);
    if (nq.keyed && nq.pending.length) return { usd: nq.pending.reduce((sum, it) => sum + it.usd, 0), runs: nq.pending.length };
  }
  const own = runnerOptions(node.type).estimate?.(node, nodes, edges);
  if (own) return { usd: own.usd * factor, runs: own.runs * factor };
  if (isAiWritingPrompt(node)) {
    // One text call: the brief + the card's own text + the tagged Prompts it weaves (Gemini text price).
    const chars = 800 + String(node.params.text ?? '').length + wired.reduce((sum, n) => sum + (front(n)?.text ?? '').length, 0);
    return { usd: runUsd({ route: 'generate', kind: 'text', model: 'text', masked: false }, chars, 0), runs: 1 };
  }
  if (exec === 'nb3') {
    if (isNb3PlannedType(node.type)) {
      const wiredPrompt = wired.map((n) => front(n)?.text ?? '').filter(Boolean).join('\n');
      const pic = wired.map((n) => front(n)).find((v) => v?.image);
      const plan = planNb3Node(node.type, node.params, {
        hasPicture: true, hasMask: !!node.params[MASK_PARAMS.url], wiredPrompt,
        width: typeof pic?.meta?.width === 'number' ? pic.meta.width : undefined,
        height: typeof pic?.meta?.height === 'number' ? pic.meta.height : undefined,
      });
      const calls = plan.ok ? plan.calls.length : 1;
      // An invalid plan is refused by the runner before any call, but price it as one edit (never under-quote).
      const usd = plan.ok ? estimatePlanUsd(plan) : estimateUsd('edit', '2K', 1, 'medium', false);
      return { usd: usd * factor, runs: calls * factor };
    }
    // Light Room / Camera Angle: one Nano Banana 3 edit per output.
    const outs = clampCount(node.params.variantCount ?? node.params.outputs ?? 1, 6);
    return { usd: estimateUsd('edit', '2K', outs, 'medium', false) * factor, runs: outs * factor };
  }
  if (node.type === CHARACTER_SHEET_TYPE) {
    // R14 (SHEET P1): price the references the sheet really sends (up to the model cap), not one wired picture.
    const count = clampCount(node.params.variantCount, 6);
    const plan = sheetPlan(node, sheetWiresFromGraph(node, nodes, edges));
    const call: PlanCall = { route: 'generate', kind: 'image', model: 'nb2', imageSize: (normalizeImageSize(node.params.imageSize) as PlanCall['imageSize']) ?? '1K', masked: false };
    return { usd: runUsd(call, plan.prompt.length, plan.pictures.length) * count * factor, runs: count * factor };
  }
  if (exec === 'banana-image' || exec === 'banana-image-edit' || exec === 'banana-text') {
    const count = clampCount(node.params.variantCount, 6);
    const pics = wired.filter((n) => front(n)?.image).length;
    const call: PlanCall = exec === 'banana-text'
      ? { route: 'generate', kind: 'text', model: 'text', masked: false }
      : { route: 'generate', kind: 'image', model: 'nb2', imageSize: (normalizeImageSize(node.params.imageSize) as PlanCall['imageSize']) ?? '1K', masked: false };
    // R19 SPEND (audit M5): the real prompt length (the card's template + its wired words), not a fixed 800 chars.
    return { usd: runUsd(call, genericPromptChars(node, nodes, edges, pics), pics) * count * factor, runs: count * factor };
  }
  return { usd: 0, runs: 0 };
}

/**
 * R19 SPEND (M5): how long the prompt of a generic model card is — what the store's built-in branch sends: the
 * catalog template filled with the card's params and the words wired into it (front versions), plus the short
 * "1) … 2) …" line that names attached pictures. Never under 1 char (runUsd floors the tokens anyway).
 */
export function genericPromptChars(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], pictures = 0): number {
  const def = PIPELINE_NODE_DEFS[node.type];
  if (!def) return 800;
  const upstream: Record<string, string> = {};
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    const text = src ? front(src)?.text ?? '' : '';
    if (text) upstream[e.toPort] = upstream[e.toPort] ? `${upstream[e.toPort]}\n${text}` : text;
  }
  const refLine = def.execution === 'banana-image' ? Math.min(6, pictures) * 40 : 0;
  return Math.max(1, buildPrompt(def, node.params ?? {}, upstream).length + refLine);
}

/** R19 SPEND (M5): the blocker of a Nano Banana 3 tool with no picture wired into Image (toolbar line 2 + dialog). */
export const NO_PICTURE = 'Wire a picture into Image first — nothing is sent without one.';
export const NO_PICTURE_SHORT = 'wire a picture';

/**
 * R19 SPEND (M5): a Nano Banana 3 tool (the 12 edit tools, Light Room, Camera Angle) with no picture to work on: no
 * wire into Image, or only wires from cards that hold no picture and do not run first (`willRun`). A Layered SVG
 * drawn from words only (`usePicture: false`) needs none.
 */
export function nb3MissingPicture(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], willRun?: ReadonlySet<string>): boolean {
  if (PIPELINE_NODE_DEFS[node.type]?.execution !== 'nb3') return false;
  if (node.type === 'nb3-svg' && node.params?.usePicture === false) return false;
  return !edges.some((e) => {
    if (e.to !== node.id || e.toPort !== 'image') return false;
    if (willRun?.has(e.from)) return true;
    const src = nodes.find((n) => n.id === e.from);
    return !!src && (!!front(src)?.image || (!!src.outputAll && src.variants.some((v) => v.image)));
  });
}

/** The Character + Light reference wires of a Light Room (what its matrix plan reads; no versions needed). */
function lightInputs(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): RunInput[] {
  const inputs: RunInput[] = [];
  for (const e of edges) {
    if (e.to !== node.id || (e.toPort !== LIGHT_CHARACTER_PORT && e.toPort !== 'reference')) continue;
    const source = nodes.find((n) => n.id === e.from);
    if (source) inputs.push({ edge: e, port: e.toPort, type: e.type, source, variants: [] });
  }
  return inputs;
}

/**
 * R19 SPEND (P1): a Light Room's lighting matrix from the graph. The toolbar now runs a matrix (priced by the
 * runner's estimate, confirmed above the limit like any card) and runAll approves exactly this plan for the runner.
 */
export function lightMatrixFromGraph(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): LightMatrixPlan {
  return lightMatrixPlan(node.params, lightInputs(node, nodes, edges), edges.some((e) => e.to === node.id && e.toPort === 'image'));
}

/**
 * The runner's "cannot run yet" reason, as the toolbar reads it. R19 SPEND: a Light Room matrix is no longer sent
 * to the panel ("Relight it from the Light Room panel") — only its real blockers count; the toolbar prices + confirms it.
 */
function runnerBlocker(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], upstreamChanges: boolean): string | undefined {
  if (node.type === 'light-room') {
    const plan = lightMatrixFromGraph(node, nodes, edges);
    if (plan.active) return plan.blockers[0];
  }
  return runnerOptions(node.type).blocker?.(node, nodes, edges, { upstreamChanges });
}

/** R19 SPEND (P1, audit fix 8): the words a plan-only card shows instead of Run / Apply. */
export const PLAN_ONLY = 'Plan only';
export const PLAN_ONLY_TITLE = 'Plan only — this card writes a plan (text) for the cards after it; nothing is processed. The toolbar Run writes it.';

/**
 * R19 SPEND (P1, audit fix 8): a free card that only writes a "<title> spec/plan" text version (the store's built-in
 * branch for manual / compose / local cards with no runner): Palette, Location, Animatic, Interpolate, Stabilize, Mix,
 * Caption Style, Titles & Overlays, Format Profile, Transcode, Publish. No Run / Apply on its card or panel.
 */
export function isPlanOnly(node: Pick<PipelineNode, 'type' | 'params'>): boolean {
  const def = PIPELINE_NODE_DEFS[node.type];
  // R19 P6: the Cut card really cuts (server-side, free) — never "plan only", even before its runner module is loaded.
  if (!def || def.legacy || isLegacyImportType(node.type) || node.type === FILM_TYPE || node.type === 'cut') return false;
  if (!['manual', 'compose', 'local'].includes(def.execution)) return false;
  return !runnerFor(node.type) && !isPaidNode(node);
}

export interface QuoteNode {
  id: string;
  title: string;
  paid: boolean;
  /** run = will be run; skip = done and unchanged (or never runs). */
  action: 'run' | 'skip';
  usd: number;
  runs: number;
  /** Generate resuming a batch: items already saved are not paid again. */
  resuming?: boolean;
  why?: string;
  /** R12: it would run but cannot yet (first plan blocker) — the card's run state is needs-setup. */
  blocker?: string;
  /** R12 FIX: why it is blocked — set up first, model out of reach, or caught in a loop of wires. */
  blockKind?: BlockKind;
  /** What a blocked card would have cost (never in `usd`: a blocked card is never sent). */
  blockedUsd?: number;
  /** R15 RP-1: done and unchanged, run again on purpose (quoteRun({ again: true })) — a paid one is paid again. */
  again?: boolean;
  /** R16 GN-3: the blocker as a short "what to do" (toolbar line 2 + card): Generate's `plan.blockerShort`, else `shortFix`. */
  short?: string;
  /** R16 STR-09: not set up yet, but upstream cards that run first will fill it — their titles (it runs after them). */
  waitsFor?: string[];
  /** R16 FIX K1: of `runs`, how many re-make pictures made before (taken off the card). */
  againRuns?: number;
}

export type BlockKind = 'setup' | 'model' | 'loop';

export interface RunQuote {
  usd: number;
  runs: number;
  /** Paid nodes that will run / are skipped as up to date. */
  paidRun: number;
  paidSkipped: number;
  nodes: Record<string, QuoteNode>;
  /** Topological order (ties: stage order, slot) — the order runAll uses. */
  order: string[][];
  limit: number;
  needsConfirm: boolean;
  /** Short line for the toolbar title / confirm dialog. */
  summary: string;
  /** R12 run target: the cards in scope (selection + unmet upstream), or null = the whole pipeline. */
  target: string[] | null;
  /** R12 FIX: cards of the run target that would run but cannot (in run order). Never sent by runAll. */
  blocked: QuoteNode[];
  /** What the blocked cards would cost (not part of `usd`). */
  blockedUsd: number;
  /** Cards that will really run (action run, not blocked). 0 = nothing to run. */
  runnable: number;
  /** R15 RP-1: an explicit "Run again" quote (done + unchanged cards run too). */
  again: boolean;
  /** Done + unchanged cards this quote runs again, and what those re-runs cost (part of `usd`). */
  againCount: number;
  againUsd: number;
  /** R16 STR-09: runnable cards of a selection run that were NOT selected (unmet upstream, run first). 0 for the pipeline. */
  upstreamRunnable?: number;
}

/** The project-wide limit: the lowest "Ask before spending more than" among the Generates on the canvas ($1 default). */
export function projectLimit(nodes: PipelineNode[]): number {
  const limits = nodes.filter((n) => n.type === 'generate').map((n) => confirmLimit(n.params));
  return limits.length ? Math.min(...limits) : 1;
}

/**
 * Layers of independent nodes, in run order (same order as the old runAll). R12 FIX (LK2/PWR-1): nothing is ever
 * dropped — cards Kahn's sort cannot order (in a loop of wires, or downstream of one) come last, as one layer;
 * `unorderable` says why, so the quote lists them as blocked instead of silently skipping them.
 */
export function runLayers(nodes: PipelineNode[], edges: PipelineEdge[], stageOrder: (n: PipelineNode) => number): string[][] {
  return orderForRun(nodes, edges, stageOrder).layers;
}

export interface RunOrder {
  layers: string[][];
  /** Card id → why it cannot be ordered ("in a loop: A → B → A" / "waits for A, which is in a loop"). */
  unorderable: Map<string, string>;
}

export function orderForRun(nodes: PipelineNode[], edges: PipelineEdge[], stageOrder: (n: PipelineNode) => number): RunOrder {
  const indeg: Record<string, number> = {};
  nodes.forEach((n) => (indeg[n.id] = 0));
  edges.forEach((e) => { if (indeg[e.to] !== undefined && indeg[e.from] !== undefined) indeg[e.to] += 1; });
  const done = new Set<string>();
  const layers: string[][] = [];
  const bySlot = (a: PipelineNode, b: PipelineNode) => stageOrder(a) - stageOrder(b) || a.slot - b.slot;
  for (;;) {
    const batch = nodes.filter((n) => !done.has(n.id) && indeg[n.id] === 0).sort(bySlot);
    if (!batch.length) break;
    batch.forEach((n) => done.add(n.id));
    for (const n of batch) for (const e of edges) if (e.from === n.id && indeg[e.to] > 0) indeg[e.to] -= 1;
    layers.push(batch.map((n) => n.id));
  }
  const left = nodes.filter((n) => !done.has(n.id)).sort(bySlot);
  const unorderable = new Map<string, string>();
  if (!left.length) return { layers, unorderable };
  layers.push(left.map((n) => n.id));
  const loops = loopsAmong(left, edges);
  const titleOf = new Map(nodes.map((n) => [n.id, n.title]));
  for (const loop of loops) {
    const path = [...loop, loop[0]].map((id) => titleOf.get(id) ?? id).join(' → ');
    for (const id of loop) unorderable.set(id, `in a loop of wires: ${path}`);
  }
  for (const n of left) {
    if (unorderable.has(n.id)) continue;
    const loop = loops.find((l) => upstreamOf(n.id, edges).has(l[0]));
    unorderable.set(n.id, `waits for ${titleOf.get(loop?.[0] ?? '') ?? 'a card'}, which is in a loop of wires`);
  }
  return { layers, unorderable };
}

/** Every card upstream of `id` (through any wire). */
function upstreamOf(id: string, edges: PipelineEdge[]): Set<string> {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const e of edges) if (e.to === cur && !seen.has(e.from)) { seen.add(e.from); queue.push(e.from); }
  }
  return seen;
}

/** The loops among `cards` (strongly connected parts with a cycle), each in wire order from its first card. */
function loopsAmong(cards: PipelineNode[], edges: PipelineEdge[]): string[][] {
  const ids = new Set(cards.map((n) => n.id));
  const inner = edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const loops: string[][] = [];
  const seen = new Set<string>();
  for (const n of cards) {
    if (seen.has(n.id)) continue;
    // Members = reachable from n AND reaching n (n included only when a wire path leads back to it).
    const down = new Set<string>([n.id]);
    const queue = [n.id];
    while (queue.length) { const cur = queue.pop()!; for (const e of inner) if (e.from === cur && !down.has(e.to)) { down.add(e.to); queue.push(e.to); } }
    const up = upstreamOf(n.id, inner);
    const members = cards.map((c) => c.id).filter((id) => down.has(id) && up.has(id));
    if (!members.length) continue; // n is only downstream of a loop
    members.forEach((id) => seen.add(id));
    // Wire order: follow wires inside the loop from n.
    const order = [n.id];
    while (order.length < members.length) {
      const next = inner.find((e) => e.from === order[order.length - 1] && members.includes(e.to) && !order.includes(e.to));
      if (!next) break;
      order.push(next.to);
    }
    members.forEach((id) => { if (!order.includes(id)) order.push(id); });
    loops.push(order);
  }
  return loops;
}

/** Why a done + unchanged card runs anyway (R15 RP-1 "Run again"). */
export const RUN_AGAIN = 'already done — paid again';
/** R15 FIX (BRK-05): the same for a card that costs nothing. */
export const RUN_AGAIN_FREE = 'already done — free';
/** R15 FIX (ADV-01): a paid card that already ran on these inputs but whose last run was not clean. */
export const RAN_BEFORE = 'ran before on the same inputs — paid again';

/** Why a card is skipped by a selection run (not counted as "up to date"). */
const OUTSIDE_TARGET = 'outside the run target';

function formatUsdShort(usd: number): string {
  return usd < 0.01 && usd > 0 ? '< $0.01' : `$${usd.toFixed(2)}`;
}

/**
 * R12 run target: the selected cards plus every upstream card they depend on that would run (not up to date),
 * found through upstream cards that would run themselves. Done + unchanged upstream cards stop the walk: their
 * outputs are used as they are. An empty selection = null (the whole pipeline).
 */
export function runTarget(
  selected: readonly string[], nodes: PipelineNode[], edges: PipelineEdge[], full: Record<string, QuoteNode>,
): string[] | null {
  const ids = new Set(nodes.map((n) => n.id));
  const scope = new Set(selected.filter((id) => ids.has(id)));
  if (scope.size === 0) return null;
  const queue = [...scope];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of edges) {
      if (e.to !== id || scope.has(e.from) || !ids.has(e.from)) continue;
      if (full[e.from]?.action !== 'run') continue;
      scope.add(e.from);
      queue.push(e.from);
    }
  }
  return nodes.filter((n) => scope.has(n.id)).map((n) => n.id);
}

export interface QuoteContext {
  project?: string;
  hasKey?: boolean;
  stageOrder?: (n: PipelineNode) => number;
  only?: readonly string[];
  /** R12 FIX: why a card's model is known to be out of reach (runState `modelBlocked`), else undefined. */
  modelBlock?: (node: PipelineNode) => string | undefined;
  /**
   * R15 RP-1 (D1): run done + unchanged cards again on purpose. A paid re-run always needs a confirm (needsConfirm),
   * even under the limit: never re-pay silently. A selection still only adds upstream cards that are NOT up to date.
   */
  again?: boolean;
  /**
   * R16 FIX K2 "Try 1 first": the Generate cards in `only` quote ONE item (the first not made yet) instead of the rest
   * of their batch. Same approval path: runAll passes it on, the runner gets scope 'first'.
   */
  first?: boolean;
}

/** R16 FIX K1: items made before and taken off the card (undo, delete) — making them again pays again. */
export const MADE_GONE = 'made before, taken off the card — paid again';
/** R16 FIX K4: the card's last run failed — running it again pays again (never "up to date"). */
export const LAST_FAILED = 'last run failed — paid again';

/** A failed last run (or a reloaded card that kept a model failure): never up to date. */
function lastRunFailed(node: PipelineNode): boolean {
  if (node.status === 'running') return false;
  return node.status === 'error' || (node.status !== 'done' && !!node.error && isModelUnavailableMessage(node.error));
}

export function quoteRun(nodes: PipelineNode[], edges: PipelineEdge[], ctx: QuoteContext = {}): RunQuote {
  // R12: a selection quotes the whole canvas first (what would run), then only the target + its unmet upstream.
  const target = ctx.only?.length
    ? runTarget(ctx.only, nodes, edges, quoteRun(nodes, edges, { ...ctx, only: undefined, again: false }).nodes)
    : null;
  const inTarget = target ? new Set(target) : null;
  const { layers: order, unorderable } = orderForRun(nodes, edges, ctx.stageOrder ?? (() => 0));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const changes = new Set<string>(); // nodes whose output is about to change
  const out: Record<string, QuoteNode> = {};
  const blocked: QuoteNode[] = [];
  let usd = 0; let runs = 0; let paidRun = 0; let paidSkipped = 0; let blockedUsd = 0; let runnable = 0;
  let againCount = 0; let againUsd = 0;
  const again = !!ctx.again;
  for (const layer of order) {
    for (const id of layer) {
      const node = byId.get(id)!;
      const upstreamChanges = edges.some((e) => e.to === id && changes.has(e.from));
      const q: QuoteNode = { id, title: node.title, paid: isPaidNode(node), action: 'run', usd: 0, runs: 0 };
      if (!cardRuns(node)) {
        q.action = 'skip'; q.why = 'nothing to run';
      } else if (inTarget && !inTarget.has(id)) {
        q.action = 'skip'; q.why = OUTSIDE_TARGET;
      } else if (node.type === 'generate') {
        // R16 PERF-02 (P-RUN-1/2): the same plan object the card face built (planCache; never what is paid).
        const plan = planFromGraph(node, nodes, edges, { project: ctx.project, hasKey: ctx.hasKey });
        const scope = ctx.first && ctx.only?.includes(id) ? 'first' : 'all';
        const pending = pendingRun(node, plan, scope);
        if (pending.upToDate && again && plan.ok) {
          // R15 RP-1: the whole batch again (the runner starts a fresh batch for an up-to-date one).
          q.usd = plan.usdTotal; q.runs = plan.items.length; q.again = true; q.why = RUN_AGAIN;
        } else if (!upstreamChanges && pending.upToDate && plan.ok && lastRunFailed(node)) {
          // R16 FIX K4: a failed Run again is never "up to date" — it is a re-pay (asks first; a model block names the fix).
          q.usd = plan.usdTotal; q.runs = plan.items.length; q.again = true; q.why = LAST_FAILED;
        } else if (!upstreamChanges && pending.upToDate) { q.action = 'skip'; q.why = 'done, nothing changed'; }
        else if (!plan.ok && !upstreamChanges) {
          q.usd = 0; q.runs = 0; q.why = plan.blockers[0]; q.blocker = plan.blockers[0]; q.blockKind = 'setup';
          // R16 GN-3: MODEL's one-line fix when the plan has one (CONTRACT `GeneratePlan.blockerShort`).
          const short = (plan as { blockerShort?: unknown }).blockerShort;
          q.short = typeof short === 'string' && short.trim() ? short.trim() : undefined;
        } else if (upstreamChanges) {
          q.usd = plan.usdTotal; q.runs = plan.items.length;
          // R16 STR-09: not ready yet, but the cards feeding it run first — it waits for them (not "set up first").
          if (!plan.ok) q.waitsFor = edges.filter((e) => e.to === id && changes.has(e.from)).map((e) => byId.get(e.from)?.title ?? e.from)
            .filter((t, i, all) => all.indexOf(t) === i);
        }
        else {
          q.usd = pending.usd; q.runs = pending.items.length; q.resuming = pending.resuming;
          // R16 FIX K1: pictures made before whose versions are gone are paid again — always confirmed (R15 D1).
          if (pending.again > 0) { q.again = true; q.why = MADE_GONE; q.againRuns = pending.again; }
        }
      } else if (!again && !upstreamChanges && isUpToDate(node, nodes, edges)) {
        q.action = 'skip'; q.why = 'done, nothing changed';
      } else {
        // R15 RP-1: done (its own inputs unchanged), run again on purpose — also when an upstream re-run feeds it.
        if (again && isUpToDate(node, nodes, edges)) { q.again = true; q.why = q.paid ? RUN_AGAIN : RUN_AGAIN_FREE; }
        // R15 FIX ADV-01: a paid card that already ran on exactly these inputs (its last run left a warning, a refused
        // save, a Stop…) is a re-pay — counted as "again", so it is ALWAYS confirmed, never sent silently.
        else if (q.paid && !upstreamChanges && ranUnchanged(node, nodes, edges)) { q.again = true; q.why = RAN_BEFORE; }
        // R19 FIX SPEND (Q3): only Style DNA cards change upstream (a free re-run, same live style) and a kept version
        // already used exactly this DNA → a re-pay of a made picture, asked (A → B → A).
        else if (q.paid && upstreamChanges && !edges.some((e) => e.to === id && changes.has(e.from) && byId.get(e.from)?.type !== STYLE_DNA_TYPE)
          && dnaRanBefore(node, nodes, edges)) { q.again = true; q.why = RAN_BEFORE; }
        // R18 N4 (R16 K1 for Resize): pictures made before and taken off the card are paid again — always asked.
        else if (q.paid && !upstreamChanges && node.type === RESIZE_TYPE) {
          const rq = resizeQuote(node, nodes, edges);
          if (rq.again > 0) { q.again = true; q.why = MADE_GONE; q.againRuns = rq.again; }
        }
        // R19 P5 (R16 K1 for NB3 tools): items made before and taken off the card are paid again — always asked.
        else if (q.paid && !upstreamChanges && isNb3PlannedType(node.type)) {
          const nq = nb3Quote(node, nodes, edges);
          if (nq.again.length > 0) { q.again = true; q.why = MADE_GONE; q.againRuns = nq.again.length; }
        }
        // R18: a Resize runner's blocker (nothing to resize, folder refused) applies in the free modes too.
        if (!q.paid && node.type === RESIZE_TYPE) {
          const setup = runnerOptions(node.type).blocker?.(node, nodes, edges, { upstreamChanges });
          if (setup) { q.why = setup; q.blocker = setup; q.blockKind = 'setup'; }
        }
        if (q.paid) {
          const est = nodeRunEstimate(node, nodes, edges);
          q.usd = est.usd; q.runs = est.runs;
          // BRK-05: a re-run that costs nothing says so.
          if (q.again && q.why === RUN_AGAIN && !(est.usd > 0)) q.why = RUN_AGAIN_FREE;
          // A runner may say why the card cannot run yet (L3: an AI writing Prompt with nothing to work on).
          // R14: the runner decides whether an upstream change can lift its blocker (a lighting matrix never can).
          const setup = runnerBlocker(node, nodes, edges, upstreamChanges);
          if (setup) { q.why = setup; q.blocker = setup; q.blockKind = 'setup'; }
          // R19 SPEND (M5): a Nano Banana 3 tool with no picture to work on is blocked, never priced as if it had one.
          else if (nb3MissingPicture(node, nodes, edges, changes)) {
            q.why = NO_PICTURE; q.blocker = NO_PICTURE; q.blockKind = 'setup'; q.short = NO_PICTURE_SHORT;
          }
          // R18 FIX O1: a paid Resize over a Source folder not counted yet is blocked — never priced as 1 picture.
          else if (node.type === RESIZE_TYPE && resizeQuote(node, nodes, edges).counting) {
            q.why = COUNTING_FOLDER; q.blocker = COUNTING_FOLDER; q.blockKind = 'setup'; q.short = 'counting the folder…';
          }
        }
      }
      // R12 FIX: a card that would run but cannot — caught in a loop, or its model is out of reach — is blocked:
      // listed with the reason, its price kept aside, never sent.
      if (q.action === 'run' && !q.blocker) {
        const loop = unorderable.get(id);
        const model = loop ? undefined : ctx.modelBlock?.(node);
        if (loop || model) { q.blocker = loop ?? model; q.blockKind = loop ? 'loop' : 'model'; }
      }
      if (q.action === 'run' && q.blocker) {
        q.short ??= shortFix(q);
        q.blockedUsd = q.usd; blockedUsd += q.usd; q.usd = 0; q.runs = 0;
        blocked.push(q);
      } else if (q.action === 'run') {
        changes.add(id);
        usd += q.usd; runs += q.runs; runnable += 1;
        if (q.paid) paidRun += 1;
        if (q.again) { againCount += 1; againUsd += q.usd; }
      } else if (q.paid && q.why !== OUTSIDE_TARGET) paidSkipped += 1;
      out[id] = q;
    }
  }
  const limit = projectLimit(nodes);
  const summary = `${paidRun} paid card${paidRun === 1 ? '' : 's'} · ${runs} run${runs === 1 ? '' : 's'} · ≈ ${formatUsdShort(usd)}`
    + (paidSkipped ? ` · ${paidSkipped} up to date (skipped)` : '');
  // D1: a Run again that costs anything is ALWAYS confirmed (price + list), whatever the limit — this includes paid
  // cards downstream of a free re-run (their inputs change, so they are paid again too).
  // R15 FIX ADV-01: the same for a plain run that would re-pay a card that already ran on the same inputs.
  const needsConfirm = usd > limit || (againCount > 0 && usd > 0 && (again || againUsd > 0));
  // R16 STR-09: what a selection really runs = the selected cards + the upstream ones it adds (counted apart).
  const picked = new Set(ctx.only ?? []);
  const upstreamRunnable = target
    ? target.filter((id) => !picked.has(id) && out[id]?.action === 'run' && !out[id]?.blocker).length
    : 0;
  return { usd, runs, paidRun, paidSkipped, nodes: out, order, limit, needsConfirm, summary, target, blocked, blockedUsd, runnable, again, againCount, againUsd, upstreamRunnable };
}

/**
 * R12 FIX (LK3): the cards a partial run may still send when some of the target is blocked — every card that
 * would run, minus the blocked ones and everything downstream of them (their inputs would be missing or stale).
 */
export function partialRunIds(quote: RunQuote, edges: PipelineEdge[]): string[] {
  const stop = new Set(quote.blocked.map((b) => b.id));
  const queue = [...stop];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of edges) if (e.from === id && !stop.has(e.to)) { stop.add(e.to); queue.push(e.to); }
  }
  return quote.order.flat().filter((id) => quote.nodes[id]?.action === 'run' && !stop.has(id));
}

/** The price of a partial run (the cards `partialRunIds` keeps). */
export function partialRunUsd(quote: RunQuote, ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + (quote.nodes[id]?.usd ?? 0), 0);
}

/**
 * R12 FIX (NB-02/NB-03/PWR-6/SF-10): why the Run button has nothing to do, or null when it has. Blocked cards are
 * not "nothing": the button stays on and its refusal explains them.
 */
export function nothingToRunReason(quote: RunQuote, nodes: Pick<PipelineNode, 'id' | 'type' | 'params'>[], selectedIds: readonly string[]): string | null {
  if (quote.runnable > 0 || quote.blocked.length > 0) return null;
  if (nodes.length === 0) return 'Add a card first — nothing to run';
  const scope = quote.target ? nodes.filter((n) => quote.target!.includes(n.id)) : nodes;
  if (scope.length && scope.every((n) => !cardRuns(n))) {
    const kinds = new Set(scope.map((n) => n.type === 'prompt' ? 'prompt' : PIPELINE_NODE_DEFS[n.type]?.execution === 'import' || isLegacyImportType(n.type) ? 'import' : 'other'));
    const what = kinds.size === 1 && kinds.has('prompt') ? 'Prompt cards are written by hand'
      : kinds.size === 1 && kinds.has('import') ? 'Import cards hold your files'
        : 'These cards are written or imported by hand';
    return `${what} — nothing to run${selectedIds.length ? ' (select a Generate card, or clear the selection to run the pipeline)' : ''}`;
  }
  return quote.paidSkipped > 0 || Object.values(quote.nodes).some((q) => q.why === 'done, nothing changed')
    ? UP_TO_DATE_REASON
    : 'Nothing to run';
}

/**
 * Cheap change key for memoising the quote in the toolbar: everything quoteRun reads except positions/sizes,
 * so dragging cards does not re-plan every Generate.
 */
export function quoteKey(nodes: PipelineNode[], edges: PipelineEdge[]): string {
  const parts: string[] = [];
  for (const n of nodes) {
    const v0 = n.variants[0];
    parts.push(`${n.id}|${n.type}|${n.status}|${n.error ? 1 : 0}|${n.activeVariantId ?? ''}|${n.outputAll ? 1 : 0}|${n.variants.length}|${v0?.id ?? ''}|${v0?.updatedAt ?? ''}|${String(v0?.meta?.[RUN_KEY_META] ?? '')}|${String(v0?.meta?.batchRun ?? '')}|${(v0?.text ?? '').length}|${JSON.stringify(n.params)}`);
  }
  for (const e of edges) parts.push(`${e.from}:${e.fromPort}>${e.to}:${e.toPort}`);
  // R18 FIX O1: a Source folder's count arriving changes the price ("Counting the folder…" → N pictures).
  parts.push(`folders:${folderCountsVersion()}`);
  return parts.join('\n');
}

/**
 * R14 FIX (BRK-13 / BRK-09): a spend confirm only takes a DELIBERATE press — not the second click of the double-click
 * that opened it (`detail > 1`), and not any press in the first CONFIRM_ARM_MS after it appeared under the pointer.
 * Keyboard presses (detail 0) count once the confirm is armed too.
 */
export const CONFIRM_ARM_MS = 400;
export function isDeliberateConfirm(openedAt: number, now: number, detail: number): boolean {
  return detail <= 1 && now - openedAt >= CONFIRM_ARM_MS;
}

/** A confirmed total still covers the run when it did not grow by more than 5 % (+ half a cent). */
export function approvalCovers(approvedUsd: number | undefined, usd: number): boolean {
  return typeof approvedUsd === 'number' && usd <= approvedUsd * 1.05 + 0.005;
}

/** R15 RP-1: the reason nothingToRunReason gives when every card is done and unchanged (Run again is offered). */
export const UP_TO_DATE_REASON = 'Everything is up to date — change a card or its inputs to run again';

/** R15 RP-2: the toolbar Run button's six looks (one `data-run-state`, one CSS rule each). */
export type RunButtonState = 'ready' | 'again' | 'nothing' | 'blocked' | 'confirm' | 'running';

/**
 * R15 RP-1/RP-2: which look the toolbar Run button has. `againQuote` = quoteRun({ again: true }) for the same
 * scope (only needed when `nothing` says everything is up to date). Running wins; then blocked (the click refuses
 * and names them); then nothing (the again quote has cards → "again"); then over-the-limit → confirm; else ready.
 */
export function runButtonState(a: { nodeCount: number; anyRunning: boolean; quote: RunQuote; nothing: string | null; againQuote?: RunQuote | null }): RunButtonState {
  if (a.anyRunning) return 'running';
  if (a.nodeCount === 0) return 'nothing';
  if (a.quote.blocked.length) return 'blocked';
  if (a.nothing) return a.nothing === UP_TO_DATE_REASON && canRunAgain(a.againQuote) ? 'again' : 'nothing';
  if (a.quote.needsConfirm) return 'confirm';
  return 'ready';
}

/** An again quote that would run something and is not blocked. */
export function canRunAgain(q: RunQuote | null | undefined): q is RunQuote {
  return !!q && q.againCount > 0 && q.blocked.length === 0;
}

/**
 * R19 SPEND (P1) — what "Run this card" does for card `id`: the toolbar's own decision for the run target `[id]`
 * (the card + its unmet upstream). `run` → the toolbar's runScope (asks first when the quote says so: over the
 * limit, or a re-pay); an up-to-date card is a Run again (always asked when it costs anything); `blocked` → the
 * toolbar's refusal / points at the card; `nothing` → the reason (free plan already written, nothing wired…).
 */
export type CardRunDecision =
  | { kind: 'run'; quote: RunQuote; again: boolean }
  | { kind: 'blocked'; quote: RunQuote }
  | { kind: 'nothing'; reason: string };
export function cardRunDecision(nodes: PipelineNode[], edges: PipelineEdge[], id: string, ctx: Omit<QuoteContext, 'only' | 'again' | 'first'> = {}): CardRunDecision {
  const only = [id];
  const quote = quoteRun(nodes, edges, { ...ctx, only });
  const nothing = nothingToRunReason(quote, nodes, only);
  if (nothing === UP_TO_DATE_REASON) {
    const again = quoteRun(nodes, edges, { ...ctx, only, again: true });
    if (canRunAgain(again)) return { kind: 'run', quote: again, again: true };
  }
  if (quote.blocked.length) return { kind: 'blocked', quote };
  if (nothing) return { kind: 'nothing', reason: nothing };
  return { kind: 'run', quote, again: false };
}

// ── R16 RUN (GN-3 short fix, A11Y-01/A11Y-04 run announcements) ─────────────────────────────────────────────────

/** Cut a sentence to `max` chars on a word boundary (… when cut). */
function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:—-]+$/, '')}…`;
}

/**
 * R16 GN-3: a blocked card's fix as a few plain words (no card name), for the toolbar's second line when this card
 * is the only thing stopping the run. Generate's own `plan.blockerShort` wins (quoteRun sets `short` from it).
 */
export function shortFix(b: Pick<QuoteNode, 'blocker' | 'blockKind' | 'short'>): string {
  if (b.short) return b.short;
  if (b.blockKind === 'model') return 'switch to a model your key can use';
  if (b.blockKind === 'loop') return 'remove one wire of the loop';
  const raw = (b.blocker ?? '').replace(/\s*Nothing was sent\.?/i, '').trim();
  if (!raw) return 'open its settings';
  // "Free instruction: write what you want…" → "write what you want…" (a short label before the colon is not the fix).
  let fix = raw;
  const colon = fix.indexOf(': ');
  if (colon > 0 && colon < 28) fix = fix.slice(colon + 2);
  // "“Import” is wired but empty — give it a picture first." → "give it a picture first" (an "— or …" is an option, kept).
  const dash = fix.indexOf(' — ');
  if (dash > 0 && !/^or\b/i.test(fix.slice(dash + 3))) fix = fix.slice(dash + 3);
  fix = fix.replace(/\.$/, '');
  // Lower-case the first word unless it is a name ("Nano Banana…", "NB3").
  if (/^[A-Z][a-z]/.test(fix) && !/^(Nano|Google|Gemini|Settings)\b/.test(fix)) fix = fix.charAt(0).toLowerCase() + fix.slice(1);
  return clip(fix, 60);
}

/** R16 GN-3: the visible one-liner for ONE blocked card: which card + what to do ("Generate: add a prompt or a picture"). */
export function blockedLine(b: Pick<QuoteNode, 'title' | 'blocker' | 'blockKind' | 'short'>): string {
  const fix = shortFix(b);
  // After "<card>: " the fix reads as a phrase ("Generate: wire a prompt…"), unless it starts with a name.
  return `${b.title}: ${/^[A-Z][a-z]/.test(fix) && !/^(Nano|Google|Gemini|Settings)\b/.test(fix) ? fix.charAt(0).toLowerCase() + fix.slice(1) : fix}`;
}

/** R16 (A11Y-04): what the live region says when a run starts. */
export function runStartLine(titles: readonly string[], usd = 0): string {
  const price = usd > 0 ? ` · ≈ ${formatUsdShort(usd)}` : '';
  if (titles.length === 1) return `Running ${titles[0]}${price}…`;
  return `Running ${titles.length} cards${price}…`;
}

export interface RunResult {
  title: string;
  /** The run ended with an error on the card (failed, refused, or a warning). */
  error?: string;
  /** Versions this run added. */
  added: number;
}

/** First sentence of an error, without the trailing "Nothing was sent." boilerplate. */
function firstSentence(text: string): string {
  const t = text.replace(/\s*Nothing was sent\.?/i, '').trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return clip(m ? m[1] : t, 120);
}

/** R16 (A11Y-04): what the live region says when the run ends — finished, failed or stopped, per card or in total. */
export function runEndLine(results: readonly RunResult[], stopped = false): string {
  if (!results.length) return stopped ? 'Run stopped · nothing new' : 'Run finished · nothing new';
  const versions = (n: number) => `${n} new version${n === 1 ? '' : 's'}`;
  const failed = results.filter((r) => r.error);
  const added = results.reduce((sum, r) => sum + r.added, 0);
  if (results.length === 1) {
    const r = results[0];
    if (r.error && !r.added) return `${r.title} failed: ${firstSentence(r.error)}`;
    const head = `${r.title} ${stopped ? 'stopped' : 'finished'} · ${versions(r.added)}`;
    return r.error ? `${head} · then: ${firstSentence(r.error)}` : head;
  }
  const head = `Run ${stopped ? 'stopped' : 'finished'} · ${results.length} cards · ${versions(added)}`;
  if (!failed.length) return head;
  const f = failed[0];
  return `${head} · ${failed.length} failed: ${f.title} — ${firstSentence(f.error!)}${failed.length > 1 ? ` (+${failed.length - 1} more)` : ''}`;
}

/**
 * R17 FIX M4 — price shown = price charged. The model menu's "≈ $x per picture" for every picture model, priced with
 * THIS card's settings (size, thinking, grounding, shape, its prompt and pictures) by the toolbar's own function: the
 * card's plan (`planFromGraph`, the toolbar quote's plan) → its first item's `usd` (`runUsd`). Another model is priced
 * on the card as it would be AFTER switching (`modelSwitchPatch`: remembered or snapped options), so the row's price
 * is the toolbar's 1-picture price once picked. Keyed by API model id. Text mode / not a Generate → {}.
 */
export function modelMenuPrices(
  node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], opts: { project?: string } = {},
): Record<string, number | null> {
  if (node.type === RESIZE_TYPE) return resizeMenuPrices(node, nodes, edges);
  if (node.type !== 'generate' || node.params?.mode === 'text') return {};
  const out: Record<string, number | null> = {};
  const current = modelIdOf(node.params);
  const own = planFromGraph(node, nodes, edges, { project: opts.project, hasKey: true });
  out[MODEL_OPTIONS[current].apiModel] = own.items[0]?.usd ?? null;
  const inputs = runInputsFromGraph(node.id, nodes, edges);
  for (const id of GENERATE_MODEL_IDS) {
    if (id === current) continue;
    const params = { ...node.params, ...modelSwitchPatch(node.params ?? {}, id).patch };
    const plan = generatePlan({ ...node, params }, inputs, { project: opts.project, graph: { nodes, edges } });
    out[MODEL_OPTIONS[id].apiModel] = plan.items[0]?.usd ?? null;
  }
  return out;
}

// ── R18 lane PRICE (N4) — Resize: the price of its real plan + a per-item made ledger ─────────────────────────────
//
// One pure answer for the toolbar, runAll's approval (runNode re-prices with nodeRunEstimate), the model menu and the
// runner (`resizeQuote(node, nodes, edges).send` = what a Run makes; PLAN's runner skips the rest):
//   • items = pictures (wired Import: every pictured version · a wired card: its front version · Source lines: one per
//     line) × alternatives (`variantCount`, n = 1…4);
//   • Fit / Zoom / Scale (PLAN `resizeIsFree`) = $0, 0 model calls; Extend = the card's model (PLAN `resizeModel`:
//     stored, missing = Pro) at the output tier of `resizePlan` for that picture's size — an Extend the picture already
//     covers calls no model ($0). Unknown size → priced as a model call at the largest tier the settings allow;
//   • item key = what that item SENDS (picture id, n, every param except Save / spend limit / `__*` / temperature /
//     seed / alternatives count / source list); a key on a kept version (`meta.itemKey`, or in the `meta.doneItems` a
//     version carries — 24-cap safe) = made: a Run sends only the rest, none left = up to date (0 calls); a key in
//     the card's ledger (`params.__made`) whose version is gone = paid again, always asked (MADE_GONE).
// Source lines (folders) are listed by the server: per line, never per file → no per-item freshness for them (the
// run stamp decides, as before R18).

export const RESIZE_TYPE = 'image-expand';
/** ≈ the Extend prompt the server writes (subject sentence + framing + fill) before the user's words. */
const RESIZE_PROMPT_CHARS = 1200;
/** Never in a Resize item key: how many alternatives (each has its own n), the source list (the picture id is), the model (resolved below), the knobs R18 stopped sending. */
const RESIZE_KEY_SKIP = new Set(['confirmAbove', 'variantCount', 'sources', 'recursive', 'model', ...RESIZE_UNSENT_PARAMS]);

type ResizeTier = '1K' | '2K' | '4K';

export interface ResizeItem {
  key: string;
  /** `<node id>:<version id>` of the picture, `path:<line>` for a Source line, `<node id>:next` = wired, no picture yet. */
  job: string;
  /** Alternative 1…4. */
  n: number;
  /** The picture's size is known (version meta) — else priced as a model call at the largest tier. */
  known: boolean;
  needsModel: boolean;
  model: string | null;
  tier: ResizeTier | null;
  usd: number;
}

export interface ResizeQuote {
  items: ResizeItem[];
  /** Items not on the card yet. */
  pending: ResizeItem[];
  /** What a Run makes: `pending`, or every item when none is pending (a deliberate Run again re-makes the lot). */
  send: ResizeItem[];
  /** Item keys usable (every item is a known wired picture — no Source line, no picture still to come). */
  perItem: boolean;
  /** Some version on the card carries an item key (made by an R18 runner). */
  keyed: boolean;
  upToDate: boolean;
  /** Of `send`, made before and taken off the card (in the ledger, not on the card) — paid again, asked first. */
  again: number;
  againUsd: number;
  /** Price and model calls of `send`. */
  usd: number;
  runs: number;
  free: boolean;
  /** Prompt length priced per Extend call (the server's words + the card's + the wired prompt). */
  promptChars: number;
  /** R18 FIX O1: the Source box is not counted yet — nothing priced, the card is blocked (`COUNTING_FOLDER`). */
  counting: boolean;
}

const sizeOf = (v: NodeVariant | undefined): { w: number; h: number } | undefined => {
  const w = Number(v?.meta?.width); const h = Number(v?.meta?.height);
  return w > 0 && h > 0 ? { w, h } : undefined;
};

/** R18 FIX O1: what the quote tells the runner and the toolbar about a Source box. */
export const COUNTING_FOLDER = 'Counting the folder…';

export interface ResizeJobRef {
  id: string;
  size?: { w: number; h: number };
  /** A picture from the Source box (listed by the server; size unknown to the quote). */
  path?: boolean;
  /** R18 FIX O1: the Source box is not counted yet — priced nowhere, the card is blocked. */
  counting?: boolean;
  /** R18 FIX O3 (BRK-08): the picture's identity = its content (import file hash / data-URL hash), not the version id. */
  pic?: string;
}

/** Content identity of a picture version: `imp-<sha>` of an imported file, else the file URL / data-URL hash. */
export function pictureIdentity(v: NodeVariant | undefined): string | undefined {
  const src = typeof v?.image === 'string' ? v.image : '';
  if (!src) return undefined;
  const imp = /(?:^|\/)imp-([0-9a-f]{16})-/.exec(src.split('?')[0]);
  return imp ? `imp:${imp[1]}` : `src:${pictureKey(src)}`;
}

/** The pictures a Resize run reads, in the runner's order (runners/resize.ts `wiredJobs`). */
export function resizeJobRefs(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): ResizeJobRef[] {
  const lines = parseSourceLines(node.params?.sources);
  if (lines.length) {
    // R18 FIX O1 (BRK-01): a folder is priced by its files — the count the server listed (same listing as the runner).
    const known = knownFolderCount(lines, { recursive: node.params?.recursive === true, nameTemplate: node.params?.nameTemplate });
    if (!known) return [{ id: 'path:?', path: true, counting: true }];
    return Array.from({ length: known.count }, (_, i) => ({ id: `path:#${i + 1}`, path: true }));
  }
  const edge = edges.find((e) => e.to === node.id && e.toPort === 'image');
  const src = edge ? nodes.find((n) => n.id === edge.from) : undefined;
  if (!src) return [];
  // The store hands every pictured version of a wired Import (or an "all versions" card) over `allPictures`.
  if (PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || src.outputAll || src.type === 'image-import' || src.type === 'moodboard-import') {
    const pics = carriedVariants(src).filter((v) => v.image);
    if (pics.length) return pics.map((v) => ({ id: `${src.id}:${v.id}`, size: sizeOf(v), pic: pictureIdentity(v) }));
  }
  const v = front(src);
  // Wired but no picture yet (it runs first): one picture of unknown size — never under-quote.
  return v?.image ? [{ id: `${src.id}:${v.id}`, size: sizeOf(v), pic: pictureIdentity(v) }] : [{ id: `${src.id}:next` }];
}

/** Largest tier these settings can ask for (unknown picture size). */
function worstTier(params: Record<string, unknown> | undefined): ResizeTier {
  const o = params?.outputSize;
  if (o === '1K' || o === '2K' || o === '4K') return o;
  if (o === undefined || o === null) {
    const r = params?.resolution;
    if (r === '1K' || r === '2K' || r === '4K') return r;
  }
  return '4K';
}

/**
 * The call one Extend picture makes — R18 FIX O2: the SAME rule the server sends by (`extendCall`, lib/expand/plan).
 * Nano Banana 3 at ≤ 2K (canvas inside the mask budget) = a hard-mask edit (result ≤ 2K; masked outputs bill at 2K;
 * thinking = the edit op's default, medium — lib/nb3/ops.ts). Nano Banana 3 above 2K = a plain generateContent edit at
 * that size (no mask), priced at that size with medium thinking (never under). Other models = one generateContent
 * picture edit at the tier. An id the table does not know is priced as Nano Banana Pro (the dearest): never under.
 */
export function resizeCallOf(model: string, tier: ResizeTier, canvas?: { w: number; h: number }, rect?: { x: number; y: number; w: number; h: number }): PlanCall {
  const m = modelByApiId(model) ?? MODEL_OPTIONS.pro;
  if (m.hardMask) {
    const sent = extendCall(m.apiModel, tier, canvas, rect);
    if (sent.masked) return { route: 'nb3', kind: 'edit', model: m.apiModel, imageSize: '2K', masked: true, thinking: 'medium' };
    return { route: 'nb3', kind: 'edit', model: m.apiModel, imageSize: sent.imageSize, masked: false, thinking: 'medium' };
  }
  return { route: 'generate', kind: 'image-edit', model: m.apiModel, imageSize: tier, masked: false };
}

/** One picture's plan + price with these params (`model` overrides the card's, for the menu). */
export function resizeItemPrice(
  params: Record<string, unknown> | undefined, size: { w: number; h: number } | undefined, promptChars = RESIZE_PROMPT_CHARS, model?: string,
): { needsModel: boolean; model: string | null; tier: ResizeTier | null; usd: number } {
  if (resizeIsFree(params)) return { needsModel: false, model: null, tier: null, usd: 0 };
  const m = model ?? resizeModel(params) ?? LEGACY_EXPAND_MODEL;
  if (size) {
    const plan = resizePlan(size, params, { model: m });
    if (!plan.needsModel) return { needsModel: false, model: null, tier: null, usd: 0 };
    const tier = plan.layout.tier;
    return { needsModel: true, model: m, tier, usd: runUsd(resizeCallOf(m, tier, plan.layout.canvas, plan.layout.rect), promptChars, 1) };
  }
  // Size unknown: judged by the tier (an NB3 shape the mask cannot take goes plain at a ≤ 2K tier — never dearer than
  // the masked 2K edit priced here: one input picture fewer, same output size).
  const tier = worstTier(params);
  return { needsModel: true, model: m, tier, usd: runUsd(resizeCallOf(m, tier), promptChars, 1) };
}

const RESIZE_QUOTES = new WeakMap<PipelineNode, { nodes: PipelineNode[]; edges: PipelineEdge[]; q: ResizeQuote }>();

export function resizeQuote(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): ResizeQuote {
  const hit = RESIZE_QUOTES.get(node);
  if (hit && hit.nodes === nodes && hit.edges === edges) return hit.q;
  const params = node.params ?? {};
  const jobs = resizeJobRefs(node, nodes, edges);
  // A free mode makes the same pixels every time: one file per picture (PLAN runner), whatever Alternatives says.
  const per = resizeIsFree(params) ? 1 : clampCount(params.variantCount, 4);
  const wiredPrompt = edges.filter((e) => e.to === node.id && e.toPort === 'prompt')
    .map((e) => nodes.find((n) => n.id === e.from)).map((n) => (n ? front(n)?.text ?? '' : '')).join('\n');
  const chars = RESIZE_PROMPT_CHARS + String(params.prompt ?? '').length + wiredPrompt.length;
  const free = resizeIsFree(params);
  const sentOf = (skip: readonly string[]) => JSON.stringify([
    Object.keys(params).sort()
      .filter((k) => !k.startsWith('__') && !RESIZE_KEY_SKIP.has(k) && !skip.includes(k) && !isSaveOnlyParam(node, k) && params[k] !== undefined)
      .map((k) => [k, params[k]]),
    resizeModel(params), wiredPrompt,
  ]);
  // R18 FIX O3 (BRK-03): an item's key holds only what its MODE reads (Extend ignores Zoom focus / Scale % / band
  // colour) and (BRK-08) the picture's CONTENT, not its version id — a re-import of the same picture is made already.
  // 5fee2e5 keys (every param, version id) still count as made, so no existing card pays again.
  const sent = sentOf(resizeKeyIgnores(params));
  const sentLegacy = sentOf([]);
  const items: ResizeItem[] = [];
  const legacyOf = new Map<string, string>();
  const seen = new Map<string, number>();
  const priced = new Map<string, ReturnType<typeof resizeItemPrice>>();
  for (const job of jobs) {
    if (job.counting) continue;
    const sizeKey = job.size ? `${job.size.w}x${job.size.h}` : '?';
    let p = priced.get(sizeKey);
    if (!p) { p = resizeItemPrice(params, job.size, chars); priced.set(sizeKey, p); }
    for (let n = 1; n <= per; n += 1) {
      let key: string;
      if (job.pic) {
        // The same picture twice under one card = two items (~k), as Generate's duplicates.
        const base = hashKey(JSON.stringify([job.pic, n, sent]));
        const k = (seen.get(base) ?? 0) + 1;
        seen.set(base, k);
        key = k === 1 ? base : `${base}~${k}`;
      } else key = hashKey(JSON.stringify([job.id, n, sent]));
      const legacy = hashKey(JSON.stringify([job.id, n, sentLegacy]));
      if (legacy !== key) legacyOf.set(key, legacy);
      items.push({ key, job: job.id, n, known: !!job.size, ...p });
    }
  }
  const on = new Set<string>();
  for (const v of node.variants ?? []) {
    if (typeof v.meta?.itemKey === 'string') on.add(v.meta.itemKey);
    const done = v.meta?.doneItems;
    if (Array.isArray(done)) for (const d of done) if (typeof d === 'string') on.add(d);
  }
  const has = (set: Set<string>, it: ResizeItem) => set.has(it.key) || (legacyOf.has(it.key) && set.has(legacyOf.get(it.key)!));
  const counting = jobs.some((j) => j.counting);
  const perItem = jobs.length > 0 && jobs.every((j) => !j.path && !j.id.endsWith(':next'));
  const pending = perItem ? items.filter((it) => !has(on, it)) : items;
  const send = pending.length ? pending : items;
  const ledger = perItem && pending.length ? new Set(madeKeys(node)) : new Set<string>();
  const again = ledger.size ? pending.filter((it) => has(ledger, it)) : [];
  const q: ResizeQuote = {
    items, pending, send, perItem, keyed: on.size > 0,
    upToDate: perItem && items.length > 0 && pending.length === 0,
    again: again.length, againUsd: again.reduce((s, it) => s + it.usd, 0),
    usd: send.reduce((s, it) => s + it.usd, 0), runs: send.filter((it) => it.needsModel).length, free,
    promptChars: chars, counting,
  };
  RESIZE_QUOTES.set(node, { nodes, edges, q });
  return q;
}

/**
 * R17 FIX M4 for Resize: the menu's "≈ $x per picture" = the toolbar's price of the card's FIRST picture after switching
 * to each model (MODEL's `resizeModelSwitchPatch`: per-model memory restored). Free modes: $0 for every row (nothing
 * is sent). Keyed by API model id.
 */
export function resizeMenuPrices(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): Record<string, number | null> {
  const params = node.params ?? {};
  const first = resizeJobRefs(node, nodes, edges)[0];
  const runsOn = typeof params.model === 'string' && params.model.trim() ? params.model : LEGACY_EXPAND_MODEL;
  const out: Record<string, number | null> = {};
  const q = resizeQuote(node, nodes, edges);
  for (const id of GENERATE_MODEL_IDS) {
    const api = MODEL_OPTIONS[id].apiModel;
    if (resizeIsFree(params)) { out[api] = 0; continue; }
    const current = modelByApiId(runsOn)?.id === id;
    // The current model: the toolbar's own first item (same function, same numbers).
    if (current && q.items[0]) { out[api] = q.items[0].usd; continue; }
    const switched = current ? params : { ...params, ...resizeModelSwitchPatch(params, id, runsOn).patch };
    out[api] = resizeItemPrice(switched, first?.size, q.promptChars, api).usd;
  }
  return out;
}
