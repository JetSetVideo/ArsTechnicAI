// Generate runner — W10 lane `generate`. Registered with `{ ownsBatch: true }`: the store calls it ONCE with every
// input (ctx.inputs) and it runs the whole batch from generatePlan() — the same plan the panel previews and prices.
//
// Spending guard ("Run all can still spend on Generate", CONTRACT §7): the panel's Run buttons first call
// `approveGenerateRun(nodeId, scope, usd)` (after the confirm dialog when over the limit). A run WITHOUT that
// approval (toolbar Run all, a script, the store) only goes ahead when the plan costs no more than the node's
// "Ask before spending more than" limit; otherwise it stops before any call with a message on the card.
// Nothing is sent when the plan has a blocker (wired-but-empty input, missing picture, no key…).
// Contract: artifacts/w10-generate/CONTRACT.md §Generate / §RunContext.
//
// W10 FIX safety (J-critic D1/D8): the save folder is checked BEFORE the first paid call (checkSaveFolder, the same
// rules the server uses); the batch stops at the first file that cannot be saved; every saved version carries
// `meta.batchKey/batchRun/batchTotal/itemKey`, so Run all after a partial failure (or a Stop) resumes: items
// already saved are not paid again. A complete batch with unchanged inputs = "up to date" (Run pipeline skips it).
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { checkSaveTarget, needsSaveCheck, savedPictureUrl } from '@/lib/files/saveClient';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { memoBatchKey, memoItemKey, planFromGraph } from '@/lib/pipeline/planCache';
import { noteModelOutcome } from '@/lib/ai/keyModels';
import { checkSaveFolder } from '@/lib/files/saveFolder';
import { generatePlan, ALT_TEXT_MAX, callBodyExtras, paramOf, r16CallOf, type GeneratePlan, type PlanItem, type PlanPicture } from '@/lib/pipeline/generatePlan';
import { pictureForGenerator } from '@/lib/pipeline/layers';
import { formatUsd } from '@/lib/usage/pricing';
import { useUserStore } from '@/stores/userStore';
import { apiErrorFrom, clearModelFailure, modelFailureOf, noteModelFailure } from '@/lib/pipeline/runState';
import type { AssetLayer, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export type RunScope = 'first' | 'all';

interface Approval { scope: RunScope; usd: number; at: number }
const APPROVALS = new Map<string, Approval>();
/** An approval is for the click that made it: it expires if the run does not start right away. */
const APPROVAL_TTL_MS = 60_000;

/** Panel → runner: the user pressed Run first item / Run all (and confirmed when asked) for ≈ `usd`. */
export function approveGenerateRun(nodeId: string, scope: RunScope, usd: number, now = Date.now()): void {
  APPROVALS.set(nodeId, { scope, usd, at: now });
}

function takeApproval(nodeId: string, now: number): Approval | undefined {
  const a = APPROVALS.get(nodeId);
  APPROVALS.delete(nodeId);
  return a && now - a.at <= APPROVAL_TTL_MS ? a : undefined;
}

/** Test hook. */
export function clearGenerateApprovals(): void { APPROVALS.clear(); }

export function confirmLimit(params: Record<string, unknown>): number {
  const v = Number(paramOf<number>(params, 'confirmAbove'));
  return Number.isFinite(v) && v >= 0 ? v : 1;
}

/** Items a scope runs: the very first run, or all of them. (R16 FIX K2: pendingRun's 'first' = the first item NOT made yet.) */
export function itemsFor(plan: GeneratePlan, scope: RunScope): PlanItem[] {
  return scope === 'first' ? plan.items.slice(0, 1) : plan.items;
}

// ── Resume / up to date (item + batch keys) ─────────────────────────────────

/** Small stable hash (FNV-1a, base 36). */
export function hashKey(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let h2 = 5381;
  for (let i = 0; i < text.length; i += 1) h2 = (Math.imul(h2, 33) ^ text.charCodeAt(i)) | 0;
  return `${(h >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** What one item SENDS (no run number: How many 3 → 1 keeps copy 1 of each combination = the same call). */
function itemContent(plan: GeneratePlan, item: PlanItem): string {
  return hashKey(JSON.stringify([
    item.setLabel ?? '', item.vars, item.copy, item.prompt,
    item.pictures.map((p) => `${p.nodeId}:${p.variantId}:${p.role}`), plan.call,
  ]));
}

/** Every item key of a plan, once per plan: the k-th identical item (a list with "red" twice) gets `~k`. */
const PLAN_KEYS = new WeakMap<GeneratePlan, Map<PlanItem, string>>();
function planItemKeys(plan: GeneratePlan): Map<PlanItem, string> {
  let m = PLAN_KEYS.get(plan);
  if (m) return m;
  m = new Map();
  const seen = new Map<string, number>();
  for (const it of plan.items) {
    const base = itemContent(plan, it);
    const k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    m.set(it, k === 1 ? base : `${base}~${k}`);
  }
  PLAN_KEYS.set(plan, m);
  return m;
}

/**
 * R16 H6 (SEC-01): what one run SENDS — same key = the same paid call. The file name, title, project name, format and
 * Save to are NOT in it (renaming never re-pays); neither is the seed (no Generate model takes one, H5).
 * R16 FIX K1 (BRK-02): nor the run number `n` — narrowing a batch (How many 3 → 1, one list value less) keeps the keys
 * of the items that stay, so they are done (0 calls). Keys made by d807c11 (with `n`) are still read (`r16v1ItemKey`).
 */
export function itemKey(plan: GeneratePlan, item: PlanItem): string {
  return memoItemKey(item, () => planItemKeys(plan).get(item) ?? itemContent(plan, item));
}

/** The d807c11 key (run number inside): only read, so pictures made with it still count as made. */
function r16v1ItemKey(plan: GeneratePlan, item: PlanItem): string {
  return hashKey(JSON.stringify([
    item.n, item.setLabel ?? '', item.vars, item.copy, item.prompt,
    item.pictures.map((p) => `${p.nodeId}:${p.variantId}:${p.role}`), plan.call,
  ]));
}

/** The R10–R15 key (stem, ext and seed inside): only read, so batches saved before R16 still count as done. */
function legacyItemKey(plan: GeneratePlan, item: PlanItem): string {
  return hashKey(JSON.stringify([
    item.n, item.setLabel ?? '', item.vars, item.copy, item.prompt,
    item.pictures.map((p) => `${p.nodeId}:${p.variantId}:${p.role}`), item.seed ?? null, item.stem, item.ext, plan.call,
  ]));
}

/** R17 (OPTIONS P3, L11): the key the same item had under R16 when R17 sends an NB2 value R16 ignored (r16CallOf); '' when none. */
function r16CallItemKey(plan: GeneratePlan, item: PlanItem): string {
  const old = r16CallOf(plan.call);
  if (old === plan.call) return '';
  return hashKey(JSON.stringify([item.setLabel ?? '', item.vars, item.copy, item.prompt, item.pictures.map((p) => `${p.nodeId}:${p.variantId}:${p.role}`), old]));
}

/** Params that never reach the model: the Save section (name, folder, format…), the spend limit, retired seeds. */
const NOT_SENT = new Set(['confirmAbove', 'nameTemplate', 'saveTo', 'folder', 'subfolder', 'format', 'seed', 'seedLock']);
function isNotSent(k: string): boolean {
  if (k.startsWith('__') || NOT_SENT.has(k)) return true;
  return PIPELINE_NODE_DEFS.generate?.params?.find((p) => p.id === k)?.section === 'Save';
}

/** Params that change what is sent (prompt, model, shape…); naming / saving params are left out (H6). */
function batchParams(params: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(params ?? {}).sort()
    // R17 FIX M2: a field written back as undefined (a model round trip restoring "unset") = the field absent.
    .filter((k) => !isNotSent(k) && params[k] !== undefined)
    .map((k) => [k, params[k]]));
}

function legacyBatchParams(params: Record<string, unknown>): string {
  return JSON.stringify(Object.keys(params ?? {}).sort()
    .filter((k) => k !== 'confirmAbove' && !k.startsWith('__'))
    .map((k) => [k, params[k]]));
}

export function batchKeyOf(plan: GeneratePlan, scope: RunScope, params: Record<string, unknown>): string {
  return memoBatchKey(plan, scope, params, () =>
    hashKey(`${scope}|${batchParams(params)}|${itemsFor(plan, scope).map((it) => itemKey(plan, it)).join(',')}`));
}

function legacyBatchKeyOf(plan: GeneratePlan, scope: RunScope, params: Record<string, unknown>): string {
  return hashKey(`${scope}|${legacyBatchParams(params)}|${itemsFor(plan, scope).map((it) => legacyItemKey(plan, it)).join(',')}`);
}

export interface PendingRun {
  /** Items this click would pay for (all of them, or only the ones not made yet). */
  items: PlanItem[];
  usd: number;
  /** Items of the plan already made and still on the card (not paid again). */
  saved: number;
  /** Some items are made, the rest runs. */
  resuming: boolean;
  /** Every item is made and still on the card → nothing to do for Run pipeline. */
  upToDate: boolean;
  batchKey: string;
  /** Run id to stamp on the new versions (kept when resuming the newest batch). */
  batchRun: string;
  /** R16 STAB-01: item keys of this plan already made — the runner carries them on in `meta.doneItems`. */
  doneItems: string[];
  /**
   * R16 FIX K1: of `items`, how many were made before (in the card's ledger `params.__made`) and whose picture is no
   * longer on the card (undo, deleted version) — running them PAYS AGAIN, so it always asks first (R15 D1).
   */
  again: number;
  againUsd: number;
}

/** R16 FIX K1: the node-level ledger of made item keys (outside versions: survives undo, deletes and the 24 cap). */
export const MADE_PARAM = '__made';
/** Oldest keys drop first past this many (≈ 30 bytes each). */
export const MADE_CAP = 2000;

/** The card's ledger (only when it was written for THIS card: a duplicated / pasted card starts empty). */
export function madeKeys(node: { id: string; params?: Record<string, unknown> }): string[] {
  const raw = node.params?.[MADE_PARAM] as { of?: unknown; keys?: unknown } | undefined;
  if (!raw || raw.of !== node.id || !Array.isArray(raw.keys)) return [];
  return raw.keys.filter((k): k is string => typeof k === 'string');
}

/**
 * R17 FIX M3 (BRK-03/04): the ledger keys written BEFORE R17 FIX code ran on this card — the only ones an R16
 * compatibility key may match. `r17` = the first key this code added (keys are appended in order, so every key before
 * it is older); no marker = every key is older; a marker no longer in the list (cap dropped it) = none is.
 */
export function madeKeysBefore17(node: { id: string; params?: Record<string, unknown> }): string[] {
  const keys = madeKeys(node);
  const mark = (node.params?.[MADE_PARAM] as { r17?: unknown } | undefined)?.r17;
  if (typeof mark !== 'string') return keys;
  const at = keys.indexOf(mark);
  return at < 0 ? [] : keys.slice(0, at);
}

/** The ledger with `keys` added (same object when nothing is new). Capped by count, oldest dropped. */
export function withMade(node: { id: string; params: Record<string, unknown> }, keys: readonly string[]): Record<string, unknown> {
  const have = madeKeys(node);
  const set = new Set(have);
  const add = keys.filter((k) => typeof k === 'string' && k && !set.has(k) && (set.add(k), true));
  if (!add.length) return node.params;
  const all = [...have, ...add];
  const prev = (node.params?.[MADE_PARAM] as { of?: unknown; r17?: unknown } | undefined);
  // M3: mark where the keys made by this code start (kept once set; `__made` is out of every key).
  const r17 = prev?.of === node.id && typeof prev.r17 === 'string' ? prev.r17 : add[0];
  return { ...node.params, [MADE_PARAM]: { of: node.id, keys: all.length > MADE_CAP ? all.slice(all.length - MADE_CAP) : all, r17 } };
}

/** R17 FIX M3: stamped on every version this code makes — R16 compatibility keys never match it (`meta.keyV17`). */
export const KEY_V17_META = 'keyV17';

const metaStr = (v: NodeVariant | undefined, k: string): string | undefined =>
  typeof v?.meta?.[k] === 'string' ? (v.meta[k] as string) : undefined;

const metaList = (v: NodeVariant | undefined, k: string): string[] => {
  const raw = v?.meta?.[k];
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
};

/** Item keys whose picture is on the card: each kept version's own key + the `doneItems` it carries (24-cap safe). */
function onCardKeys(variants: readonly NodeVariant[]): Set<string> {
  const on = new Set<string>();
  for (const v of variants) {
    const k = metaStr(v, 'itemKey');
    if (k) on.add(k);
    for (const d of metaList(v, 'doneItems')) on.add(d);
  }
  return on;
}

/** R17 FIX M3: the same, from versions made BEFORE R17 FIX only (no `meta.keyV17`) — what the R16 call key may match. */
function onCardKeysBefore17(variants: readonly NodeVariant[], all: Set<string>): Set<string> {
  const older = variants.filter((v) => v.meta?.[KEY_V17_META] !== true);
  return older.length === variants.length ? all : onCardKeys(older);
}

/**
 * What a Run (scope) would do now. Pure: card, toolbar quote and runner share it.
 * R16 FIX K1 (BRK-01/02/03): freshness is per ITEM, across every batch on the card — an item whose key is on a kept
 * version (or in the doneItems a kept version carries, for batches past the 24 cap) is made: 0 calls. Changing a
 * setting and changing it back, or lowering How many, therefore pays nothing. An item in the card's ledger whose
 * picture is gone (undo, delete) is `again`: it runs only after a confirm.
 * K2: scope 'first' = the first item not made yet (Try 1 first); the full run then pays only the rest.
 */
export function pendingRun(node: { id: string; params: Record<string, unknown>; variants?: NodeVariant[] }, plan: GeneratePlan, scope: RunScope, now = Date.now()): PendingRun {
  const all = plan.items;
  // R17 integrate (40 ms/key gate): the batch key hashes EVERY item key — computed only when read (a card with nothing
  // made on it never needs it to answer the quote; the runner reads it once per run). Same value, memoised per plan.
  let batchKeyMemo: string | undefined;
  const batchKeyNow = () => (batchKeyMemo ??= batchKeyOf(plan, 'all', node.params));
  const variants = node.variants ?? [];
  const on = onCardKeys(variants);
  // R17 FIX M3 (BRK-03): the R16 CALL key (r16CallOf maps an R17-only NB2 value onto the R16 call) counts only against
  // a version made before R17 — a deliberate R17 change (NB2 thinking high, 512, a strip) is a NEW item. The older key
  // families (d807c11 run-number keys, R10–R15 file-name keys) hash a different recipe and stay recognised on EVERY
  // version (money guard H6: a batch saved before R16 is never paid again).
  const old = on.size ? onCardKeysBefore17(variants, on) : on;
  const isDone = (it: PlanItem): boolean => on.has(itemKey(plan, it))
    || (on.size > 0 && (on.has(r16v1ItemKey(plan, it)) || on.has(legacyItemKey(plan, it))))
    || (old.size > 0 && old.has(r16CallItemKey(plan, it)));
  const left = on.size ? all.filter((it) => !isDone(it)) : all;
  const leftSet = new Set(left);
  const doneItems = left.length === all.length ? [] : all.filter((it) => !leftSet.has(it)).map((it) => itemKey(plan, it));
  // A resumed batch keeps the newest run id (one Film entry / one batch); a new batch gets its own.
  const newest = variants.find((v) => metaStr(v, 'batchKey'));
  const lastRun = metaStr(newest, 'batchRun');
  const sameBatch = !!lastRun && (metaStr(newest, 'batchKey') === batchKeyNow()
    || metaStr(newest, 'batchKey') === legacyBatchKeyOf(plan, 'all', node.params));
  const freshRun = `${node.id}-${now.toString(36)}`;
  if (left.length === 0) {
    // Up to date. A deliberate Run again (toolbar, confirmed) re-makes the whole batch as a new one.
    const items = itemsFor(plan, scope);
    return {
      items, usd: items.reduce((sum, it) => sum + it.usd, 0), saved: all.length, resuming: false, upToDate: true,
      get batchKey() { return batchKeyNow(); }, batchRun: freshRun, doneItems, again: 0, againUsd: 0,
    };
  }
  const items = scope === 'first' ? left.slice(0, 1) : left;
  const ledger = new Set(madeKeys(node));
  // R17 FIX M3 (BRK-04): "made before and taken off the card" checks the same key family as "done" — the item key,
  // and for keys written before R17 the older keys too (an R16-made edge card asks first, K1).
  const ledgerOld = ledger.size ? new Set(madeKeysBefore17(node)) : ledger;
  const madeBefore = (it: PlanItem): boolean => ledger.has(itemKey(plan, it))
    || ledger.has(r16v1ItemKey(plan, it)) || ledger.has(legacyItemKey(plan, it))
    || (ledgerOld.size > 0 && ledgerOld.has(r16CallItemKey(plan, it)));
  const again = ledger.size ? items.filter(madeBefore) : [];
  return {
    items, usd: items.reduce((sum, it) => sum + it.usd, 0), saved: all.length - left.length,
    resuming: left.length < all.length, upToDate: false, get batchKey() { return batchKeyNow(); },
    batchRun: left.length < all.length && sameBatch ? lastRun! : freshRun, doneItems,
    again: again.length, againUsd: again.reduce((sum, it) => sum + it.usd, 0),
  };
}

export function scopeUsd(plan: GeneratePlan, scope: RunScope, node?: { id: string; params: Record<string, unknown>; variants?: NodeVariant[] }): number {
  if (node) return pendingRun(node, plan, scope).usd;
  return itemsFor(plan, scope).reduce((s, it) => s + it.usd, 0);
}

/** True when a click for `scope` must show the confirm dialog first. */
export function needsConfirm(plan: GeneratePlan, scope: RunScope, params: Record<string, unknown>, node?: { id: string; params: Record<string, unknown>; variants?: NodeVariant[] }): boolean {
  return scopeUsd(plan, scope, node) > confirmLimit(params);
}

/** The folder problem of this plan (before paying), or null. Checks every item's origin folder for Same / Sub-folder. */
export function saveFolderProblem(plan: GeneratePlan, params: Record<string, unknown>): string | null {
  const saveTo = String(paramOf<string>(params, 'saveTo') ?? 'project');
  const base = checkSaveFolder({ saveTo, folder: params.folder, subfolder: params.subfolder });
  if (base) return base;
  if (saveTo === 'same' || saveTo === 'subfolder') {
    for (const it of plan.items) {
      const p = checkSaveFolder({ saveTo, subfolder: params.subfolder, originPath: it.originPath });
      if (p) return p;
    }
  }
  return null;
}

/** R12 FIX (C4): the plan's blockers + the save-folder problem, once — what the card, panel and quote all show. */
export function planBlockers(plan: GeneratePlan, params: Record<string, unknown>): string[] {
  const folder = saveFolderProblem(plan, params);
  return folder && !plan.blockers.includes(folder) ? [...plan.blockers, folder] : plan.blockers;
}

// ── Network (injectable for tests) ───────────────────────────────────────────

export interface GenerateDeps {
  fetch: typeof fetch;
  /** Picture source (+ drawing layers to bake) → data URL for the model. */
  toDataUrl: (src: string, layers?: AssetLayer[]) => Promise<string | undefined>;
  /** Base + hard mask from the annotated picture's change regions (browser canvas). Null → send without a mask. */
  buildMask?: (src: string, layers: AssetLayer[]) => Promise<{ base: string; mask: string } | null>;
  project: () => { id?: string; name?: string };
  now?: () => number;
  /** R16 STR-02: false once the card was deleted — the batch stops before the next paid call. */
  alive?: (nodeId: string) => boolean | Promise<boolean>;
  /** R16 FIX K3: the card's batch key as it is NOW (undefined = deleted / unknown) — edits during a run are reported. */
  liveBatchKey?: (nodeId: string) => string | undefined | Promise<string | undefined>;
}

/** R16 FIX K3 (BRK-09): the card's note when it was edited while it ran. */
export const CHANGED_DURING_RUN = 'changed during the run — applies next run (this run used the settings it started with)';

/** R16 STR-07: an answer that says the model does not exist / is not served — every later item fails the same way. */
export const MODEL_GONE_RE = /not found|not supported|no longer available|is not available|unknown model|model .*does not exist/i;

/** R17 FIX M1: route code for "the model refused an option of this request" (400, nothing billed). */
export const OPTION_REFUSED = 'option-refused';
/** Thrown for an `option-refused` answer: the message is the card's one sentence (which option, how to reset it). */
export class OptionRefusedError extends Error {
  constructor(message: string, readonly option?: string) { super(message); this.name = 'OptionRefusedError'; }
}

async function postJson(f: typeof fetch, url: string, body: unknown, headers: Record<string, string> = {}, model?: string): Promise<any> {
  const resp = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({}));
  // R12 R4: `code: 'model-unavailable'` answers become a ModelUnavailableError (the card shows "Fix model").
  // R16 STR-07: the model rides along so a raw "not found" becomes a model failure that stops the batch.
  // R17 FIX M1: an option the model refused is NOT a model failure (no fallback, no model marked failed).
  if (!resp.ok && data?.code === OPTION_REFUSED) throw new OptionRefusedError(String(data.error || 'The model refused an option.'), typeof data.option === 'string' ? data.option : undefined);
  if (!resp.ok) throw apiErrorFrom(url, resp.status, data, model);
  return data;
}

/** "```json {…} ```" / prose around JSON → pretty JSON text; null when no JSON object parses. */
export function parseJsonReply(text: string): string | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.stringify(JSON.parse(t.slice(start, end + 1)), null, 2); } catch { return null; }
}

/** Alt text: one line, ≤ 125 characters, cut at a word. */
export function clampAlt(text: string, max = ALT_TEXT_MAX): string {
  const one = text.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '');
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max - 30 ? cut.slice(0, space) : cut).trim()}…`;
}

async function sendPictures(pics: PlanPicture[], deps: GenerateDeps, cache: Map<string, string | undefined>): Promise<{ src: string; label: string }[]> {
  const out: { src: string; label: string }[] = [];
  for (const p of pics) {
    const marks = (p.layers ?? []).filter((l) => l.kind !== 'mask');
    const key = `${p.src}#${marks.map((l) => l.id).join(',')}`;
    if (!cache.has(key)) cache.set(key, await deps.toDataUrl(p.src, marks.length ? marks : undefined).catch(() => undefined));
    const data = cache.get(key);
    if (!data) throw new Error(`Picture “${p.label}” could not be loaded — nothing was sent for this run.`);
    out.push({ src: data, label: p.label });
  }
  return out;
}

export async function runGenerate(ctx: RunContext, deps: GenerateDeps): Promise<void> {
  const { node } = ctx ?? ({} as RunContext);
  if (!node?.id) throw new Error('Generate has no node to run — nothing was sent or spent.');
  const project = deps.project();
  const now = deps.now?.() ?? Date.now();
  const approval = takeApproval(node.id, now);
  const plan = generatePlan(node, ctx.inputs ?? [], { project: project.name, hasKey: !!ctx.apiKey, graph: ctx.graph });
  if (plan.blockers.length) throw new Error(`${plan.blockers[0]}${plan.blockers.length > 1 ? ` (+${plan.blockers.length - 1} more)` : ''}`);
  // The folder is checked BEFORE paying (the server would refuse the file after the model was paid).
  const folderProblem = saveFolderProblem(plan, node.params);
  if (folderProblem) throw new Error(folderProblem);
  const scope: RunScope = approval?.scope ?? 'all';
  const pending = pendingRun(node, plan, scope, now);
  const usd = pending.usd;
  const limit = confirmLimit(node.params);
  if (!approval && usd > limit) {
    throw new Error(`Not run: ${plan.formula} ≈ ${formatUsd(usd)} is over your ${formatUsd(limit)} limit. Open Generate and press Run all to confirm — nothing was sent or spent.`);
  }
  // R16 FIX K1: pictures made before and taken off the card (undo, delete) are only made again after a confirm.
  if (!approval && pending.again > 0) {
    throw new Error(`Not run: ${pending.again === 1 ? '1 picture was' : `${pending.again} pictures were`} made before and taken off the card — making ${pending.again === 1 ? 'it' : 'them'} again pays again. Press Run again in the toolbar to confirm — nothing was sent or spent.`);
  }
  // The graph changed between the click (or the Run pipeline quote) and the run: never spend past what was approved.
  if (approval && usd > approval.usd * 1.05 + 0.005) {
    throw new Error(`Not run: the batch grew to ≈ ${formatUsd(usd)} since you confirmed ≈ ${formatUsd(approval.usd)}. Check it and press Run again — nothing was sent.`);
  }

  // R16 FIX K1: every picture is already on the card — only a confirmed Run again (approval) makes the batch again.
  if (pending.upToDate && !approval) throw new Error('Nothing to make: every picture of this batch is already on the card — nothing was sent or spent.');
  const items = pending.items;
  const batchTotal = plan.items.length;
  /** R16 FIX K3 (BRK-09): what the card asks for when the run starts — an edit made during the run applies next run. */
  const startKey = batchKeyOf(plan, 'all', node.params);
  const params0 = node.params;
  const saveTo0 = String(paramOf<string>(params0, 'saveTo') ?? 'project');
  // R16 SEC-07/STR-03: ask the server BEFORE the first paid call whether it can save there (owner-only folders,
  // real path, write permission) — the same preflight as the Character Sheet. A no = nothing paid.
  if (items.length && needsSaveCheck(saveTo0)) {
    const origins = saveTo0 === 'folder' ? [undefined] : [...new Set(items.map((it) => it.originPath))];
    for (const originPath of origins.slice(0, 20)) {
      try {
        await checkSaveTarget({ saveTo: saveTo0, folder: params0.folder as string | undefined, subfolder: params0.subfolder as string | undefined, originPath, projectId: project.id }, { fetch: deps.fetch });
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        throw new Error(`Not run: ${why.replace(/\s*Nothing was sent\.?$/i, '')} — nothing was sent or spent.`);
      }
    }
  }
  clearModelFailure(node.id);
  const cache = new Map<string, string | undefined>();
  const problems: string[] = [];
  let done = 0;
  let saved = 0;
  /** R16 STAB-01: every item of this batch saved so far (earlier runs + this one), stamped on each new version. */
  const doneItems = [...pending.doneItems];
  let switchNote: string | undefined;
  /** R17 FIX M1: the one sentence of an option the model refused (the whole batch stops on it). */
  let refused: string | undefined;
  const params = node.params;
  const saveTo = String(paramOf<string>(params, 'saveTo') ?? 'project');
  const headers: Record<string, string> = project.id ? { 'x-ars-project': encodeURIComponent(project.id) } : {};

  for (const item of items) {
    if (ctx.stopped()) { problems.push(`Stopped after ${done} of ${items.length}.`); break; }
    // R16 STR-02: a deleted card stops its batch before the next paid call (its saved files stay in the Library).
    if (deps.alive && !(await deps.alive(node.id))) { problems.push(`Stopped: the card was deleted — ${saved} of ${items.length} saved, nothing more was sent.`); break; }
    try {
      let image: string | undefined;
      let fromUrl: string | undefined;
      let text: string | undefined;
      let usedModel = plan.call.model;
      let searchSuggestions: string | undefined;
      if (plan.call.route === 'nb3') {
        // R16 H1: a Subject (or Picture + notes) is the picture to EDIT; without one, Nano Banana 3 makes the
        // picture from words and every wired picture (sketch, reference, character…) is a labelled extra — never edited.
        const editsBase = (item as { editsBase?: boolean }).editsBase !== false && item.pictures.length > 0;
        const [base, ...rest] = editsBase ? item.pictures : [undefined, ...item.pictures];
        let baseData = base ? (await sendPictures([base], deps, cache))[0].src : undefined;
        let mask: string | undefined;
        if (base && baseData && plan.call.masked && deps.buildMask && base.layers?.length) {
          const built = await deps.buildMask(baseData, base.layers);
          if (built) { baseData = built.base; mask = built.mask; }
        }
        const refData = await sendPictures(rest as PlanPicture[], deps, cache);
        const call = plan.call as typeof plan.call & { thinking?: string; background?: string };
        const r = await postJson(deps.fetch, '/api/nb3/run', {
          apiKey: ctx.apiKey,
          op: {
            kind: 'edit', prompt: item.prompt, size: plan.call.imageSize, thinking: call.thinking ?? 'minimal',
            ...(call.background ? { background: call.background } : {}),
            ...(plan.call.aspectRatio ? { aspectRatio: plan.call.aspectRatio } : {}),
            ...callBodyExtras(plan.call),
          },
          ...(baseData ? { image: baseData } : {}), ...(mask ? { mask } : {}), ...(refData.length ? { refs: refData } : {}),
        }, {}, plan.call.model);
        fromUrl = r?.images?.[0]?.url;
        usedModel = r?.model ?? usedModel;
        if (typeof r?.searchSuggestions === 'string' && r.searchSuggestions) searchSuggestions = r.searchSuggestions;
        if (!fromUrl) throw new Error('Nano Banana 3 returned no picture');
      } else {
        const pics = await sendPictures(item.pictures, deps, cache);
        const r = await postJson(deps.fetch, '/api/pipeline/generate', {
          kind: plan.call.kind, prompt: item.prompt, images: pics.map((p) => p.src), model: plan.call.model, apiKey: ctx.apiKey,
          ...(plan.call.aspectRatio ? { aspectRatio: plan.call.aspectRatio } : {}),
          ...(plan.call.imageSize ? { imageSize: plan.call.imageSize } : {}),
          ...callBodyExtras(plan.call),
        }, {}, plan.call.model);
        usedModel = r?.model ?? usedModel;
        if (typeof r?.searchSuggestions === 'string' && r.searchSuggestions) searchSuggestions = r.searchSuggestions;
        // R16 SEC-03: the server may only fall back to a model at or below the quoted price — say which one made it.
        if (typeof r?.fellBackFrom === 'string' && !switchNote) switchNote = `Made with ${r.model}: ${r.fellBackFrom} is not available to your key (same price or less)`;
        if (plan.mode === 'text') {
          text = String(r?.text ?? '').trim();
          if (!text) throw new Error('The model returned no text');
        } else {
          image = r?.dataUrl;
          if (!image) throw new Error('The model returned no picture');
        }
      }

      // R16 H2: remember what worked for this key (a new card then defaults to a model known to work).
      if (usedModel) noteModelOutcome(ctx.apiKey, usedModel, true);

      // Text: JSON fields, alt-text length.
      let format: string = item.ext;
      if (text !== undefined) {
        if (plan.textFormat === 'json') {
          const json = parseJsonReply(text);
          if (json) text = json;
          else { format = 'txt'; problems.push(`Run ${item.n}: the reply was not valid JSON — saved as text.`); }
        } else if (paramOf<string>(params, 'textPreset') === 'alt') {
          text = clampAlt(text);
        }
      }

      let savedFile: any;
      const saveBody = {
        kind: text !== undefined ? 'text' : 'image',
        ...(image ? { data: image } : {}), ...(fromUrl ? { url: fromUrl } : {}), ...(text !== undefined ? { text } : {}),
        stem: item.stem, format, saveTo,
        folder: params.folder, subfolder: params.subfolder, originPath: item.originPath, projectId: project.id,
        ...((item as { lossless?: boolean }).lossless ? { lossless: true } : {}),
      };
      let saveStop: string | undefined;
      try {
        savedFile = await postJson(deps.fetch, '/api/pipeline/save-output', saveBody, headers);
      } catch (err) {
        // A refused save fails every later run the same way: stop before paying for the next one.
        saveStop = err instanceof Error ? err.message : String(err);
        // R16 SEC-07: this item is PAID — keep it in the Library rather than dropping it.
        if (saveTo === 'project') throw new SaveStop(saveStop);
        try {
          savedFile = await postJson(deps.fetch, '/api/pipeline/save-output', { ...saveBody, saveTo: 'project', folder: undefined, subfolder: undefined, originPath: undefined }, headers);
          problems.push(`Run ${item.n}: could not save to your folder (${saveStop.replace(/\.$/, '')}) — kept in the Library instead.`);
        } catch {
          throw new SaveStop(saveStop);
        }
      }
      if (savedFile.fellBack) problems.push(`Run ${item.n}: the picture has no folder — saved to the project folder.`);
      ctx.addVersion({
        label: savedFile.fileName,
        // R15 FIX (ADV-02): a folder save points at its own file, never an inline thumb that autosave copies into the library.
        image: text !== undefined ? undefined : savedPictureUrl(savedFile) ?? savedFile.thumb,
        text,
        seed: item.seed,
        paramsSnapshot: { ...params },
        meta: {
          name: savedFile.fileName, outputPath: savedFile.outputPath, folder: savedFile.folder, url: savedFile.url,
          width: savedFile.width, height: savedFile.height, model: usedModel, __prompt: item.prompt,
          vars: item.vars, item: item.setLabel, run: item.n, generated: true,
          batchKey: pending.batchKey, batchRun: pending.batchRun, batchTotal, itemKey: itemKey(plan, item), [KEY_V17_META]: true,
          doneItems: [...doneItems, itemKey(plan, item)],
          ...(switchNote ? { fellBackFrom: plan.call.model } : {}),
          // R17 (OPTIONS P4): Google requires showing its search suggestions with grounded results [IG] — keep them.
          ...(searchSuggestions ? { searchSuggestions } : {}),
        },
        from: item.from,
      });
      doneItems.push(itemKey(plan, item));
      saved += 1;
      if (saveStop) throw new SaveStop(saveStop, true);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // R17 FIX M1: every later item would be refused the same way — stop, say it once, mark no model failed.
      if (err instanceof OptionRefusedError) {
        refused = message;
        if (items.length - done - 1 > 0 && saved > 0) problems.push(`${message} (${items.length - done - 1} not run)`);
        else if (saved > 0) problems.push(message);
        break;
      }
      if (!(err instanceof SaveStop && err.kept)) problems.push(`Run ${item.n}${item.setLabel ? ` (${item.setLabel})` : ''}: ${message}`);
      if (err instanceof SaveStop) {
        problems.push(`Stopped: the file could not be saved, so nothing more was sent (${items.length - done - 1} not run). Fix Save to and press Run all — saved items are not paid again.`);
        break;
      }
      // The model is out of reach for this key: every later run fails the same way (and costs the server ~10 tries).
      const failure = modelFailureOf(err);
      if (failure) {
        noteModelFailure(node.id, failure, ctx.apiKey);
        failure.tried.forEach((m) => noteModelOutcome(ctx.apiKey, m, false));
        if (items.length - done - 1 > 0) problems.push(`Stopped: the model is not available — ${items.length - done - 1} not run.`);
        break;
      }
      // A bad key or an exhausted quota fails every run the same way: stop instead of retrying 200 times.
      if (/api key|quota|rate limit|permission/i.test(message)) break;
      // R16 STR-07: any "model not found / not supported" answer (any route, with or without a code) stops the batch.
      if (MODEL_GONE_RE.test(message)) { problems.push(`Stopped: the model is not available — ${items.length - done - 1} not run.`); break; }
    }
    done += 1;
    ctx.progress(done / items.length);
  }
  const before = pending.saved;
  if (switchNote) problems.unshift(switchNote);
  // R16 FIX K3 (BRK-09): the batch ran on the settings it started with (that is what was priced and approved).
  if (deps.liveBatchKey && saved > 0) {
    const live = await Promise.resolve(deps.liveBatchKey(node.id)).catch(() => undefined);
    if (live && live !== startKey) problems.push(CHANGED_DURING_RUN);
  }
  if (saved === 0 && refused) throw new OptionRefusedError(refused);
  if (saved === 0) throw new Error(problems.join('\n') || 'Nothing was generated');
  if (problems.length) ctx.warn?.(`${before + saved} of ${batchTotal} saved · ${problems.join(' · ')}`);
}

/** A save-output refusal: the runner stops the batch on it (the next runs would be paid for nothing). */
class SaveStop extends Error {
  /** R16 SEC-07: the paid picture was kept in the Library (already reported). */
  constructor(message: string, readonly kept = false) { super(message); }
}

export function browserGenerateDeps(): GenerateDeps {
  return {
    fetch: (...a) => fetch(...a),
    toDataUrl: (src, layers) => pictureForGenerator({ id: 'generate-input', label: '', createdAt: 0, image: src, layers }),
    buildMask: async (src, layers) => {
      if (typeof document === 'undefined') return null;
      const { buildBaseAndMask } = await import('@/lib/nb3/client');
      // change regions = editable (white); keep regions = protected (black); move regions stay as words.
      const masks = layers
        .filter((l) => l.kind === 'mask' && l.visible !== false && l.region?.kind !== 'move')
        .map((l) => (l.region?.kind === 'keep' ? { ...l, maskMode: 'exclude' as const } : l.region ? { ...l, maskMode: 'include' as const } : l));
      return buildBaseAndMask(src, null, masks);
    },
    project: () => {
      const p = useUserStore.getState().currentProject;
      return { id: p?.id, name: p?.name };
    },
    // R16 STR-02: read the live canvas (lazy import: the store imports the runners).
    alive: async (nodeId) => {
      const { usePipelineStore } = await import('@/stores/pipelineStore');
      return usePipelineStore.getState().nodes.some((n) => n.id === nodeId);
    },
    liveBatchKey: async (nodeId) => {
      const { usePipelineStore } = await import('@/stores/pipelineStore');
      const st = usePipelineStore.getState();
      const live = st.nodes.find((n) => n.id === nodeId);
      return live ? batchKeyOf(facePlan(live, st.nodes, st.edges), 'all', live.params) : undefined;
    },
  };
}

/** R16 FIX K4: titles of the wired cards that run and have nothing yet (the Generate runs after them). */
export function waitsForOf(node: { id: string }, nodes: readonly PipelineNode[], edges: readonly PipelineEdge[]): string[] {
  const out: string[] = [];
  for (const e of edges) {
    if (e.to !== node.id) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src || src.variants.length > 0) continue;
    const exec = PIPELINE_NODE_DEFS[src.type]?.execution;
    const runs = !!exec && exec !== 'author' && exec !== 'import'
      || (src.type === 'prompt' && typeof src.params?.generationMode === 'string' && src.params.generationMode !== 'hand');
    if (runs && !out.includes(src.title)) out.push(src.title);
  }
  return out;
}

/** "waits for Generate 1 (runs first)" — the card subtitle and the toolbar share it. */
export const WAITS_PREFIX = 'waits for ';
export function waitsLine(titles: readonly string[]): string {
  return `${WAITS_PREFIX}${titles.join(', ')} (runs first)`;
}

/** R16 H3: the plan the card face already built (same project → same planCache entry, no second plan per key). */
const facePlan = (node: Parameters<typeof planFromGraph>[0], nodes: Parameters<typeof planFromGraph>[1], edges: Parameters<typeof planFromGraph>[2]) =>
  planFromGraph(node, nodes, edges, { project: useUserStore.getState().currentProject?.name || undefined });

registerRunner('generate', (ctx) => runGenerate(ctx, browserGenerateDeps()), {
  ownsBatch: true,
  // R17 L1: `estimate` feeds the card subtitle's `pending` flag only (runs > 0 = "Ready", 0 = "Done") — the card never
  // prints a price; the toolbar Run/confirm prices through runQuote's Generate branch. `blocker` = "Set up first: …".
  blocker: (node, nodes, edges) => {
    const plan = facePlan(node, nodes, edges);
    if (!plan.blockers.length) return undefined;
    // R16 FIX K4: inputs that run first are not a set-up problem — "waits for <card> (runs first)".
    const waits = waitsForOf(node, nodes, edges);
    return waits.length ? waitsLine(waits) : (plan.blockerShort ?? plan.blockers[0]);
  },
  estimate: (node, nodes, edges) => {
    const plan = facePlan(node, nodes, edges);
    const run = pendingRun(node, plan, 'all');
    return run.upToDate ? { usd: 0, runs: 0 } : { usd: run.usd, runs: run.items.length };
  },
});
