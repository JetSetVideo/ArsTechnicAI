// ─────────────────────────────────────────────────────────────────────────────
// W10 lane `generate` — generatePlan(): the ONE pure plan behind the Generate node.
//
// The panel's preview ("Show exact prompt", the pictures attached, the first/last file names, "40 × 5 × 1 = 200
// runs", the price on the Run button, the input checks) and the runner (lib/pipeline/runners/generate.ts) both call
// this with the same inputs, so what you see is what is sent and billed.
//
//   runs = set items × list-variable combinations × count
//   • set items: the first Pictures wire whose role is "subject" and that carries several pictures (an Import of
//     a folder, a node sending all its versions) → one run per picture. Other subject sets: front picture only
//     ("uses 1 of N" warning).
//   • list variables: Prompt versions carry `meta.lists` { bg: ['white','marble'] } (or params.lists); every
//     combination is one run, `{bg}` is filled in the prompt and in the file name.
//   • count: params.variantCount pictures (or texts) per combination.
//
// W10 FIX (lane fidelity): a Prompt with text only in params counts (promptPayload); Annotate regions go to every
// batch item of the SAME SIZE as the annotated picture (mask per item; "pixel for pixel" only when a mask is sent);
// documents pair with pictures by file-name prefix; `{v}` = next free version per file name; names follow lineage
// back to the imported file; imported pictures are sent from their master copy (meta.modelUrl).
//
// Pure: no fetch, no store, no DOM. Pictures stay as their source strings (URL or data URL) + layers; the runner
// turns them into data URLs right before the paid call.
// ─────────────────────────────────────────────────────────────────────────────

import type { AssetLayer, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import type { LineageRef, RunInput } from '@/lib/pipeline/runners';
import { PIPELINE_NODE_DEFS, describeReferencePictures } from '@/lib/pipeline/catalog';
import { findPort, portPicture } from '@/lib/pipeline/nodePorts';
import { BANANA_TEXT_MODEL_NAMES, normalizeAspectRatio, textModelOf } from '@/lib/pipeline/bananaModels';
import {
  GENERATE_MODEL_IDS, GROUNDING_LABELS, MODEL_OPTIONS, STRIP_RATIOS, backgroundFor, callThinking, groundingFor, modelByApiId, modelIdOf, ratioFor,
  safetyFor, sizeFor, type GenerateModelId, type ModelBackground, type ModelGrounding, type ModelSafety, type ModelSize, type ModelThinking,
} from '@/lib/pipeline/generateModels';
import { MODEL_PRICES, SEARCH_PRICE_USD } from '@/lib/usage/pricing';
import { THINKING_TOKENS, estimateUsd } from '@/lib/nb3/estimate';
import { fillTemplate, promptPayload, replaceTags, wiredPromptVars } from '@/lib/pipeline/promptVars';
import { missingTagIds, promptBrief } from '@/lib/pipeline/promptTags';
import {
  cleanSubfolderText, fileStem, finalStem, hasVersionToken, nextVersion, outputFormat, renderOutputStem, withVersion,
  type OutputFormat,
} from '@/lib/files/outputName';
import { checkSaveFolder } from '@/lib/files/saveFolder';
import { CHARACTER_TYPE, characterName, characterRefs, characterVersion, isCharacterVersion } from '@/lib/pipeline/characterRefs';
import { STYLE_DNA_TYPE, bibleFor, hasStoredBible, negativeText, refCap, styleFromNode, styleRefsOf } from '@/lib/bible';
import { carriedVariants } from '@/lib/cut/pieceList';

// ── Vocabulary ───────────────────────────────────────────────────────────────

export type GenerateMode = 'image' | 'text';
export type GenerateModel = GenerateModelId;
export type PictureRole = 'subject' | 'reference' | 'style' | 'location';
export type TextPreset = 'describe' | 'label' | 'defects' | 'alt' | 'product' | 'shot' | 'dialogue' | 'free';

export const PICTURE_ROLES: { id: PictureRole; label: string; hint: string }[] = [
  { id: 'subject', label: 'Subject', hint: 'the picture to work on — one run per picture when it is a set' },
  { id: 'reference', label: 'Reference', hint: 'sent along for likeness and detail' },
  { id: 'style', label: 'Style', hint: 'borrow the look only' },
  { id: 'location', label: 'Location', hint: 'use as the setting' },
];

const ROLE_PHRASE: Record<PictureRole, string> = {
  subject: 'subject — keep its identity, shape, printed text and colours',
  reference: 'reference — match likeness and details',
  style: 'style reference — borrow the look, palette and texture only',
  location: 'location — use this place as the setting',
};

/**
 * Plain-language model names (no "banana2 / NB3" jargon alone). R16 (H1): derived from MODEL_OPTIONS — every model makes
 * pictures from words, so `needsPicture` is false (kept for old readers). R17 (GX-9): every documented Google image
 * model (GOOGLE-OPTIONS §1), in MODEL_OPTIONS order (the model menu reads this).
 */
export const GENERATE_MODELS = Object.fromEntries(GENERATE_MODEL_IDS.map((id) => [id, {
  label: MODEL_OPTIONS[id].label, apiModel: MODEL_OPTIONS[id].apiModel, needsPicture: !MODEL_OPTIONS[id].makesFromWords,
}])) as Record<GenerateModel, { label: string; apiModel: string; needsPicture: boolean }>;
export const TEXT_MODEL = { label: 'Gemini 3.8 Flash · reads pictures and documents', apiModel: 'gemini-3.8-flash' };
/** R12 LK4: label of the text model a Generate card picked (params.textModel). */
export const textModelLabel = (params: Record<string, unknown>): string => {
  const id = textModelOf(params);
  return id === TEXT_MODEL.apiModel ? TEXT_MODEL.label : `${BANANA_TEXT_MODEL_NAMES[id as keyof typeof BANANA_TEXT_MODEL_NAMES]} · reads pictures and documents`;
};

export const TEXT_PRESETS: Record<TextPreset, { label: string; task: string; fields: string[] }> = {
  describe: { label: 'Describe', task: 'Describe what you see in 2–4 plain sentences: subject, setting, light and colours.', fields: ['description'] },
  label: { label: 'Read the label', task: 'Read every word printed on the label or packaging exactly as written, line by line. Write [unreadable] for parts you cannot read. Do not guess.', fields: ['text'] },
  defects: { label: 'List defects', task: 'List every visible defect (scratch, dust, stain, tear, crease, blur, colour cast, missing part) as a bullet list, each with where it is. Write "No defects found" when there are none.', fields: ['defects', 'severity'] },
  alt: { label: 'Alt text (≤125)', task: 'Write alt text for the picture: at most 125 characters, plain, no "image of" or "picture of".', fields: ['alt'] },
  product: { label: 'Product copy', task: 'Write product copy: a title of at most 60 characters, then 2–3 sentences on what it is and why it is useful. Only claim what is visible or given in the documents.', fields: ['title', 'description'] },
  shot: { label: 'Shot description', task: 'Write a shot description in one paragraph: shot size, camera angle, lens feel, subject and action, setting, light and mood.', fields: ['shot', 'angle', 'action', 'light', 'mood'] },
  dialogue: { label: 'Dialogue variants', task: 'Write 5 alternative versions of the dialogue line for this moment, numbered 1–5, each a different tone. Keep each under 20 words.', fields: ['variants'] },
  free: { label: 'Free instruction', task: '', fields: ['result'] },
};

export const ALT_TEXT_MAX = 125;
export const MAX_RUNS = 500;
/** /api/pipeline/generate takes 14 pictures (R14: refCap of Gemini 3.x image); Nano Banana 3 takes the source + 12 references. */
export const MAX_PICTURES: Record<'generate' | 'nb3', number> = { generate: refCap(GENERATE_MODELS.nb2.apiModel), nb3: MODEL_OPTIONS.nb3.maxPictures };
const PROMPT_TOKENS_PER_CHAR = 0.25;
const IMAGE_INPUT_TOKENS = 1120;
const TEXT_OUTPUT_TOKENS = 600;

// ── Plan shapes ─────────────────────────────────────────────────────────────

export interface PlanPicture {
  src: string;
  /** Mask / notes layers stay as words; drawing marks (non-mask) are baked by the runner (pictureForGenerator). */
  layers?: AssetLayer[];
  role: PictureRole | 'sketch' | 'character' | 'notes';
  label: string;
  nodeId: string;
  variantId: string;
  port: string;
}

export interface PlanCall {
  route: 'generate' | 'nb3';
  /** /api/pipeline/generate kind, or 'edit' for Nano Banana 3. */
  kind: 'image' | 'image-edit' | 'text' | 'edit';
  model: string;
  aspectRatio?: string;
  imageSize?: ModelSize;
  /** Nano Banana 3: the change regions of the annotated picture become a hard mask (outside stays pixel-identical). */
  masked: boolean;
  /**
   * R16 (GN-9) Nano Banana 3 only, and ONLY when not the default (so done cards keep their item keys — `itemKey`
   * hashes `call`): thinking ≠ 'minimal', background ≠ 'auto'.
   */
  thinking?: ModelThinking;
  background?: ModelBackground;
  /**
   * R17 (GX-9) — every key below is present ONLY when set (so existing cards keep their item keys, L11):
   * thinking on the generateContent models ≠ the model's unset level (NB2/Lite: ≠ 'minimal'; NB 2.1: ≠ 'medium');
   * Google Search grounding ('web' | 'web-image') [IG][REF-IX]; one safety threshold ≠ 'default' [REF-IX][REF-GC].
   */
  grounding?: Exclude<ModelGrounding, 'off'>;
  safety?: Exclude<ModelSafety, 'default'>;
}

/**
 * R17 → R16 call (L11). Only two stored NB2 values were IGNORED by R16 and are sent now: a strip shape (R16 snapped it to
 * the 10 shapes) and a thinking level (R16 sent none). For such a card the runner may also accept the R16 key as "made"
 * (proposal: runners/generate.ts isDone) so it is not paid again. Same object when nothing differs.
 */
export function r16CallOf(call: PlanCall): PlanCall {
  if (call.route !== 'generate' || call.kind === 'text' || call.model !== MODEL_OPTIONS.nb2.apiModel) return call;
  const strip = !!call.aspectRatio && (STRIP_RATIOS as readonly string[]).includes(call.aspectRatio);
  if (!strip && !call.thinking && call.imageSize !== '512') return call;
  const { thinking: _t, ...rest } = call;
  return {
    ...rest,
    ...(strip ? { aspectRatio: normalizeAspectRatio(call.aspectRatio) } : {}),
    ...(call.imageSize === '512' ? { imageSize: '1K' as const } : {}),
  };
}

/**
 * R17: the request fields of a call beyond prompt/pictures/shape/size, per route — the runner spreads them into the
 * body (`/api/pipeline/generate`: thinking, grounding, safety; `/api/nb3/run` op: grounding, safety — NB3 thinking and
 * background already travel in the op). Empty for every R16 card.
 */
export function callBodyExtras(call: PlanCall): { thinking?: ModelThinking; grounding?: PlanCall['grounding']; safety?: PlanCall['safety'] } {
  if (call.kind === 'text') return {};
  return {
    ...(call.route === 'generate' && call.thinking ? { thinking: call.thinking } : {}),
    ...(call.grounding ? { grounding: call.grounding } : {}),
    ...(call.safety ? { safety: call.safety } : {}),
  };
}

/**
 * R17 integrate (40 ms/key gate): the file stem of an item does not depend on the prompt, yet every upstream keystroke
 * re-plans every wired Generate (50 cards × N pictures). Same inputs → same stem, so it is memoised — except when the
 * name has a date/time token or the caller pins `now` (those depend on the clock). Bounded; pure otherwise.
 */
const STEM_MEMO = new Map<string, string>();
function itemStem(template: unknown, t: Parameters<typeof renderOutputStem>[1], saveAs: string, subfolder: unknown): string {
  const key = JSON.stringify([template, t.project, t.node, t.name, t.n, t.vars, saveAs, subfolder]);
  // A {date}/{time} anywhere (template, or a list value renderName reads after substitution) follows the clock.
  if (t.now !== undefined || /\{(date|time)\}/.test(key)) return finalStem(renderOutputStem(template, t), saveAs, subfolder);
  const hit = STEM_MEMO.get(key);
  if (hit !== undefined) return hit;
  const stem = finalStem(renderOutputStem(template, t), saveAs, subfolder);
  if (STEM_MEMO.size > 20000) STEM_MEMO.clear();
  STEM_MEMO.set(key, stem);
  return stem;
}

export interface PlanItem {
  /** 1-based run number across the batch ({n}). */
  n: number;
  /** Index of the set item (0-based) and its label; undefined when nothing is batched. */
  setIndex?: number;
  setLabel?: string;
  vars: Record<string, string>;
  /** 1..count within this combination. */
  copy: number;
  prompt: string;
  pictures: PlanPicture[];
  /**
   * R16 (H1): `pictures[0]` is the picture to EDIT (Subject / Picture + notes). False = a picture made from words:
   * every picture is a labelled extra (sketch, reference, character…) and none may become the edit base.
   */
  editsBase: boolean;
  /** R16 (H5): never set — no Generate model takes a seed (kept optional so old readers compile). */
  seed?: number;
  /** Stem without extension, already library-safe for "project" (the server adds _2 on a clash). */
  stem: string;
  ext: string;
  from: LineageRef[];
  /** Folder of the subject picture on disk (Same folder / Sub-folder). */
  originPath?: string;
  usd: number;
  /** Predicted file stem for the preview (`{v}` filled); `stem` keeps `{v}` for the server to resolve. */
  name: string;
  /** This run sends a hard mask (Nano Banana 3 + change regions on a picture of the annotated size). */
  masked: boolean;
  /** Annotate regions apply to this run's picture. */
  regions: boolean;
  /** The subject picture is lossless (PNG/TIFF…): save a WebP output lossless. */
  lossless: boolean;
  /** Documents attached to this run (file names / titles). */
  docs: string[];
  /** R14: the negative channel of this run (Prompt negatives + Style DNA "Always avoid"), also the prompt's "Avoid:" line. */
  negative: string;
}

export interface GeneratePlan {
  mode: GenerateMode;
  model: GenerateModel;
  modelLabel: string;
  call: PlanCall;
  /** Wired-but-empty inputs, missing picture for Nano Banana 3, nothing to say, too many runs… Run stays off. */
  blockers: string[];
  /** R16 GN-3 (CONTRACT): blockers[0] as a short "what to do" for the toolbar line 2 and the card subtitle. */
  blockerShort?: string;
  /** Short forms of every blocker, same order as `blockers`. */
  blockerShorts?: string[];
  /** R12 fix C5: wire ids of the wired-but-empty inputs (the input list marks them — never match wording). */
  emptyInputs: string[];
  /** Shown, never blocking: "uses 1 of 4", pictures over the cap, unfilled {x}. */
  warnings: string[];
  counts: { sets: number; lists: number; count: number; runs: number };
  /** "40 × 5 × 1 = 200 runs" (factors of 1 kept so the user sees every axis). */
  formula: string;
  items: PlanItem[];
  usdPerRun: number;
  usdTotal: number;
  /** First / last file name with extension (preview). */
  names: { first: string; last: string; repeats: number };
  folderLabel: string;
  /** Short lines for the card under the runs/price line (regions per item, unmatched documents). */
  cardNotes: string[];
  textFormat: 'plain' | 'json';
  jsonFields: string[];
  /** R14: what each wired Character Bible sends (name, labelled pictures, its bible phrases). */
  cast: { nodeId: string; name: string; pictures: number; labels: string[] }[];
  ok: boolean;
}

export interface PlanContext {
  /** Project name for {project}. */
  project?: string;
  /** False → blocker "Add your Google API key". Undefined = not checked (tests). */
  hasKey?: boolean;
  now?: Date;
  /** Whole canvas: lets a wired Prompt fill its `{variables}` from the wires INTO the Prompt (var:<name> ports). */
  graph?: { nodes: PipelineNode[]; edges: PipelineEdge[] };
}

// ── Small helpers ────────────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const metaStr = (v: NodeVariant | undefined, k: string): string | undefined =>
  (typeof v?.meta?.[k] === 'string' && (v.meta[k] as string)) || undefined;

export function paramOf<T>(params: Record<string, unknown>, id: string): T {
  const p = params?.[id];
  if (p !== undefined && p !== null && p !== '') return p as T;
  return PIPELINE_NODE_DEFS.generate?.params.find((d) => d.id === id)?.default as T;
}

/** Stable small seed from the node id (a locked "random" seed must stay the same across runs). */
export function lockedSeed(nodeId: string): number {
  let h = 2166136261;
  for (const c of nodeId) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 2147483647;
}

/** The roles param: { [sourceNodeId]: role }. Default: first Pictures wire = subject, others = reference. */
export function roleOf(params: Record<string, unknown>, sourceId: string, indexOnPicturesPort: number): PictureRole {
  const roles = (params?.roles && typeof params.roles === 'object' ? params.roles : {}) as Record<string, unknown>;
  const r = roles[sourceId];
  if (r === 'subject' || r === 'reference' || r === 'style' || r === 'location') return r;
  return indexOnPicturesPort === 0 ? 'subject' : 'reference';
}

/** List variables carried by a Prompt version (`meta.lists`) or its params (`lists`). Values trimmed, non-empty. */
export function listsOf(input: Pick<RunInput, 'source' | 'variant'>): Record<string, string[]> {
  const raw = (input.variant?.meta?.lists ?? input.source.params?.lists) as unknown;
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, val] of Object.entries(raw as Record<string, unknown>)) {
    const key = name.trim();
    if (!/^\w+$/.test(key)) continue;
    const values = (Array.isArray(val) ? val : typeof val === 'string' ? val.split('|') : [])
      .map((x) => str(x).trim()).filter(Boolean);
    if (values.length) out[key] = values;
  }
  return out;
}

/** Every combination of the lists, in order (first list varies slowest). [] lists → [{}]. */
export function combinations(lists: Record<string, string[]>): Record<string, string>[] {
  let combos: Record<string, string>[] = [{}];
  for (const [name, values] of Object.entries(lists)) {
    const next: Record<string, string>[] = [];
    for (const c of combos) for (const v of values) next.push({ ...c, [name]: v });
    combos = next;
  }
  return combos;
}

export function fillVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
const where = (l: { x: number; y: number; w: number; h: number }) =>
  `${pct(l.x)}–${pct(l.x + l.w)}% across, ${pct(l.y)}–${pct(l.y + l.h)}% down`;

/** Annotate regions → numbered instructions. Mask layers without region meta still count (include/exclude). */
export function regionInstructions(layers: AssetLayer[] | undefined, masked = true): { lines: string[]; change: number; keep: number; maskable: number } {
  const masks = (layers ?? []).filter((l) => l.kind === 'mask' && l.visible !== false);
  const lines: string[] = [];
  let change = 0;
  let keep = 0;
  let maskable = 0;
  masks.forEach((l, i) => {
    const r = l.region;
    const n = r?.n ?? i + 1;
    const kind = r?.kind ?? (l.maskMode === 'exclude' ? 'keep' : 'change');
    const text = str(l.prompt).trim();
    if (kind === 'change') maskable += 1;
    if (kind === 'keep') {
      keep += 1;
      // "Pixel for pixel" is only promised when a hard mask is actually sent.
      lines.push(masked ? `Region ${n} (${where(l)}): keep exactly as it is, pixel for pixel.` : `Region ${n} (${where(l)}): keep this part as it is.`);
    } else if (kind === 'move' && r?.target) {
      change += 1;
      lines.push(`Region ${n} (${where(l)}): move and scale what is there into the box ${where(r.target)}${text ? ` — ${text}` : ''}. Fill the old place naturally.`);
    } else if (text) {
      change += 1;
      const s = typeof r?.strength === 'number' ? r.strength : 1;
      const how = s >= 0.8 ? '' : s >= 0.4 ? ' (a moderate change)' : ' (a subtle change)';
      lines.push(`Region ${n} (${where(l)}): ${text}${/[.!?]$/.test(text) ? '' : '.'}${how}`);
    }
  });
  return { lines, change, keep, maskable };
}

export function sketchPhrase(strength: number): string {
  if (strength >= 0.8) return 'follow its composition, framing and poses closely';
  if (strength >= 0.4) return 'follow its composition and poses loosely';
  return 'treat it only as a loose hint of the layout';
}

/** What a wire carries right now: pictures (with layers) and text. */
function payloadOf(input: RunInput): { pics: NodeVariant[]; text: string } {
  const fromPort = input.edge.fromPort;
  // A Character filled in but not applied yet (starter / workflow insert): read its params like its version would.
  if (input.source.type === CHARACTER_TYPE && !input.variant && !input.variants.length) {
    const cv = characterVersion(input.source);
    const refs = Array.isArray(cv?.meta.refs) ? (cv!.meta.refs as string[]) : [];
    return {
      pics: refs.map((image, k) => ({ id: `${input.source.id}-ref${k}`, label: cv?.label ?? 'Character', image, createdAt: 0 } as NodeVariant)),
      text: (cv?.text ?? '').trim(),
    };
  }
  const variants = input.variants.length ? input.variants : input.variant ? [input.variant] : [];
  const pics = variants
    .map((v) => {
      const src = portPicture(v, fromPort);
      return src ? (src === v.image ? v : { ...v, image: src, layers: undefined }) : undefined;
    })
    .filter((v): v is NodeVariant => !!v);
  // A Prompt's text may live only in its params (starters, workflow inserts): the authoring helper reads the
  // working version and falls back to params, so a freshly inserted Prompt runs as it reads.
  // R17 FIX FACE P1 (M6): a Character's words = what its runner writes from its params right before this card runs
  // (`characterVersion`) — its stored working version can lag a rename, and the card's prompt head, the panel's
  // "What will be sent" and the request must say the SAME name. In-sync Characters: byte-identical text (same keys).
  const live = input.source.type === CHARACTER_TYPE && isCharacterVersion(input.variant) ? characterVersion(input.source) : null;
  const text = (input.source.type === 'prompt' ? promptPayload(input.source, input.variant).text : live ? live.text : str(input.variant?.text)).trim();
  return { pics, text };
}

/** R14 (CB-02): a wired Style DNA is compiled LIVE from its params (no Run needed); its pictures come from its refs wires. */
function styleDnaPayload(i: RunInput, graph?: { nodes: PipelineNode[]; edges: PipelineEdge[] }): { pics: NodeVariant[]; text: string; negatives: string[] } {
  const style = styleFromNode(i.source);
  const pics = (graph ? styleRefsOf(i.source.id, graph.nodes, graph.edges) : [])
    .map((r) => ({ id: r.variantId, label: r.title, image: r.url, createdAt: 0 } as NodeVariant));
  return { pics, text: style.positive.replace(/^Style:\s*/, '').replace(/\.$/, ''), negatives: style.negatives };
}

/** Version labels that say nothing about the picture ("v2", Annotate's "Notes"). */
const GENERIC_LABEL = /^(v\d+|notes|picture|image|untitled)$/i;
const ownName = (v?: NodeVariant): string =>
  metaStr(v, 'name') || (v?.label && !GENERIC_LABEL.test(v.label.trim()) ? v.label : '');

/** Follow `meta.from` back (Annotate → Import) to the first version with a real name. */
function lineageSource(v: NodeVariant | undefined, nodes: PipelineNode[], depth = 4): NodeVariant | undefined {
  const from = Array.isArray(v?.meta?.from) ? (v!.meta!.from as { nodeId?: string; variantId?: string }[]) : [];
  for (const ref of from) {
    const n = nodes.find((x) => x.id === ref?.nodeId);
    if (!n) continue;
    const pv = n.variants.find((x) => x.id === ref.variantId) ?? front(n);
    if (ownName(pv)) return pv;
    if (depth > 0) {
      const deeper = lineageSource(pv, nodes, depth - 1);
      if (deeper) return deeper;
    }
  }
  return undefined;
}
const lineageName = (v: NodeVariant | undefined, nodes: PipelineNode[]): string => ownName(lineageSource(v, nodes));

/** A picture's own name (imported file name, else a meaningful version label), else its lineage's, else the node title. */
const pictureName = (input: RunInput, v?: NodeVariant, nodes?: PipelineNode[]) =>
  ownName(v) || (nodes ? lineageName(v, nodes) : '') || input.source.title;

/** What a model gets for a picture: the imported master (up to the model's max size) unless drawing marks need baking. */
export function modelSrc(v: NodeVariant): string {
  const url = metaStr(v, 'modelUrl');
  const marks = (v.layers ?? []).some((l) => l.kind !== 'mask' && l.visible !== false);
  return url && !marks ? url : v.image!;
}

const LOSSLESS_FORMAT = /^(png|tiff?|bmp|gif)$/i;
/** The picture came from a lossless file (PNG scan, TIFF…). */
export function isLossless(v: NodeVariant | undefined): boolean {
  if (!v) return false;
  const fmt = metaStr(v, 'masterFormat');
  if (fmt) return LOSSLESS_FORMAT.test(fmt);
  const name = metaStr(v, 'name') || '';
  return /\.(png|tiff?|bmp)$/i.test(name);
}

const sizeOf = (v: NodeVariant | undefined): { w: number; h: number } | null => {
  const w = Number(v?.meta?.width);
  const h = Number(v?.meta?.height);
  return w > 0 && h > 0 ? { w, h } : null;
};

/** Doc ↔ picture by file-name prefix: SKU101.png ↔ SKU101.txt / SKU101_spec.pdf (case-insensitive). */
export function namesPair(pictureName: string, docName: string): boolean {
  const a = fileStem(pictureName).toLowerCase().trim();
  const b = fileStem(docName).toLowerCase().trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const starts = (x: string, y: string) => x.startsWith(y) && /[_\-. ]/.test(x.charAt(y.length));
  return starts(b, a) || starts(a, b);
}

const usableDir = (p: string | undefined): string | undefined =>
  p && (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('~/')) && !p.startsWith('/generated/') ? p : undefined;

// ── Cost ─────────────────────────────────────────────────────────────────────

/** USD of ONE run (one call → one picture or one text). */
export function runUsd(call: PlanCall, promptChars: number, pictures: number, editsBase = true): number {
  const promptTokens = Math.max(50, Math.round(promptChars * PROMPT_TOKENS_PER_CHAR));
  if (call.route === 'nb3') {
    const size = call.imageSize ?? '1K';
    // R16 (H1): from words, every picture is an extra input (no base picture is billed inside estimateUsd).
    const base = editsBase ? 1 : 0;
    const extra = Math.max(0, pictures - base) * IMAGE_INPUT_TOKENS + promptTokens;
    return estimateUsd('edit', size === '512' ? '1K' : size, 1, call.thinking ?? 'minimal', call.masked, base) + (extra * MODEL_PRICES['gemini-nano-banana-3'].input) / 1e6
      + (call.grounding ? SEARCH_PRICE_USD : 0);
  }
  if (call.kind === 'text') {
    const p = MODEL_PRICES[TEXT_MODEL.apiModel];
    return ((promptTokens + pictures * IMAGE_INPUT_TOKENS) * p.input + TEXT_OUTPUT_TOKENS * p.outputText) / 1e6;
  }
  // R17 (GOOGLE-OPTIONS §4.9, gap 10): each model's OWN output tokens per size [PR] + model cards — NB2 4K = 2,520 (R16
  // used NB3's 3,780 → +50 %), NB2 512 = 747, Pro 1K = 2K = 1,120 / 4K = 2,000, Pro input picture = 560 tokens.
  const m = modelByApiId(call.model) ?? MODEL_OPTIONS.nb2;
  const p = MODEL_PRICES[m.apiModel] ?? MODEL_PRICES[MODEL_OPTIONS.nb2.apiModel];
  const size = (call.imageSize && m.outTokens[call.imageSize] !== undefined ? call.imageSize : m.defaultSize) as ModelSize;
  const out = m.outTokens[size] ?? 0;
  // Thinking is billed at the text-output rate [IG]: the level sent, else what the model does unasked (NB 2.1 medium;
  // Pro always thinks — estimated as medium). NB2 / Lite with nothing sent think 'minimal' (0, the R16 price).
  const level: ModelThinking | undefined = call.thinking ?? (m.id === 'pro' ? 'medium' : m.thinkingUnset);
  const think = level ? THINKING_TOKENS[level] : 0;
  const search = call.grounding ? SEARCH_PRICE_USD : 0;  // ≤ 1 search per call assumed; the 5,000 free a month are not counted
  return ((promptTokens + pictures * m.inputImageTokens) * p.input + think * p.outputText + out * (p.outputImage ?? 0)) / 1e6
    + (p.perImage ?? 0) + search;
}

// ── The plan ─────────────────────────────────────────────────────────────────

export interface PlanNode { id: string; title: string; params: Record<string, unknown> }

export function generatePlan(node: PlanNode, inputs: RunInput[], ctx: PlanContext = {}): GeneratePlan {
  const params = node.params ?? {};
  const mode: GenerateMode = paramOf<string>(params, 'mode') === 'text' ? 'text' : 'image';
  // R17: the STORED model (every documented one); missing / unknown → LEGACY_MODEL = what R16 ran (never the def's
  // new-card default — that would move old cards' item keys).
  const model: GenerateModel = modelIdOf(params);
  const blockers: string[] = [];
  const shorts: string[] = [];
  /** Every blocker with its short "what to do" (CONTRACT blockerShort). */
  const block = (long: string, short: string) => { blockers.push(long); shorts.push(short); };
  const warnings: string[] = [];
  const emptyInputs: string[] = [];
  const by = (port: string) => inputs.filter((i) => i.port === port);
  const label = (i: RunInput) => `“${i.source.title}”`;
  const nodesOf = ctx.graph?.nodes;
  const cardNotes: string[] = [];
  const liveStyleOf = (i: RunInput) => styleDnaPayload(i, ctx.graph);
  /** What a wire carries, with a Style DNA read live (CB-02). */
  const carried = (i: RunInput) => (i.source.type === STYLE_DNA_TYPE ? liveStyleOf(i) : payloadOf(i));

  // 1. Input checks: a wire that carries nothing blocks (never pay for a run that silently drops an input).
  for (const i of inputs) {
    const { pics, text } = carried(i);
    const wantsPicture = ['pictures', 'sketch', 'annotated'].includes(i.port);
    const wantsText = ['prompt', 'documents'].includes(i.port);
    const empty = wantsPicture ? pics.length === 0 : wantsText ? !text : pics.length === 0 && !text;
    if (empty && i.port === 'characters') {
      // An empty Character card is optional context, not a missing input: say it, never block the run.
      warnings.push(`Characters: ${label(i)} is empty — not sent (give it a name, a look or a picture to use it).`);
      continue;
    }
    if (empty) {
      emptyInputs.push(i.edge.id);
      const port = findPort({ type: 'generate', params } as PipelineNode, i.port, 'in')?.label ?? i.port;
      block(`${port}: ${label(i)} is wired but empty — ${wantsPicture ? 'give it a picture' : wantsText ? 'write or run it' : 'fill it'} first. Nothing was sent.`,
        `${wantsPicture ? 'Give' : wantsText ? 'Write or run' : 'Fill'} ${label(i)} (${port} is empty)`);
    }
  }

  // 2. Text parts.
  const promptInputs = by('prompt');
  // A Prompt's own `{variables}` are filled from the wires into that Prompt (list names stay for the combos below).
  // R12 P4: its @tags become the tagged cards' words (nested, cycle-safe) — the exact prompt is the unrolled text.
  const wiredFill = (i: RunInput, text: string): string => {
    if (!ctx.graph || !text || i.source.type !== 'prompt') return text;
    const wired = wiredPromptVars(i.source, ctx.graph.nodes, ctx.graph.edges);
    const unrolled = replaceTags(text, wired.tags);
    if (!Object.keys(wired.values).length) return unrolled;
    return fillTemplate(unrolled, wired.values).text;
  };
  const promptTexts = promptInputs.map((i) => wiredFill(i, payloadOf(i).text)).filter(Boolean);
  // R12 fix L10: a Prompt `{variable}` with no wire and no list would reach the model as literal braces — block.
  // R12 fix (missing-card tags): a tag to a deleted card is skipped when sent — say so before the run.
  const emptyPromptVars = new Set<string>();
  if (ctx.graph) {
    for (const i of promptInputs) {
      if (i.source.type !== 'prompt') continue;
      const own = promptPayload(i.source, i.variant);
      const filled = wiredPromptVars(i.source, ctx.graph.nodes, ctx.graph.edges).values;
      const empty = own.variables.filter((v) => !filled[v]?.trim());
      empty.forEach((v) => emptyPromptVars.add(v));
      if (empty.length) {
        block(`Prompt: ${empty.map((v) => `{${v}}`).join(' ')} in ${label(i)} ${empty.length === 1 ? 'is' : 'are'} empty — wire text into ${empty.length === 1 ? 'it' : 'them'} or give ${empty.length === 1 ? 'it' : 'them'} a list. Nothing was sent.`,
          `Fill ${empty.map((v) => `{${v}}`).join(' ')} in ${label(i)}`);
      }
      const ghosts = missingTagIds(promptBrief(i.source), ctx.graph.nodes).length;
      if (ghosts) warnings.push(`${label(i)} has ${ghosts} tag${ghosts === 1 ? '' : 's'} to a card that no longer exists — nothing is sent for ${ghosts === 1 ? 'it' : 'them'}.`);
    }
  }
  const negativeOf = (i: RunInput) => (i.source.type === 'prompt' ? promptPayload(i.source, i.variant).negative : str(i.variant?.meta?.negative)).trim();
  const negatives = promptInputs.map((i) => wiredFill(i, negativeOf(i))).filter(Boolean);
  const lists: Record<string, string[]> = {};
  for (const i of promptInputs) {
    const own = i.source.type === 'prompt' ? promptPayload(i.source, i.variant).lists : listsOf(i);
    for (const [k, v] of Object.entries(own)) if (!lists[k] && v.length) lists[k] = v;
  }
  const instruction = str(paramOf<string>(params, 'instruction')).trim();
  // Every document an Import holds (not just its front one), with its file name for pairing.
  const docs = by('documents').flatMap((i) => {
    const isImport = PIPELINE_NODE_DEFS[i.source.type]?.execution === 'import';
    const vs = isImport ? (i.variants.length ? i.variants : i.variant ? [i.variant] : []) : [];
    if (!vs.length) {
      const text = payloadOf(i).text;
      return text ? [{ title: i.source.title, name: '', text }] : [];
    }
    return vs.filter((v) => str(v.text).trim())
      .map((v) => ({ title: ownName(v) || i.source.title, name: ownName(v), text: str(v.text).trim() }));
  });
  const textOf = (port: string) => by(port).map((i) => carried(i).text).filter(Boolean).join('; ');
  // Style DNA "Always avoid" → the negative channel (with the Prompt negatives), never positive text.
  const styleNegatives = inputs.filter((i) => i.source.type === STYLE_DNA_TYPE).flatMap((i) => liveStyleOf(i).negatives);

  // 3. Pictures by role.
  const pictureWires = by('pictures');
  const roleWires = pictureWires.map((i, idx) => ({ input: i, role: roleOf(params, i.source.id, idx), pics: payloadOf(i).pics }));
  const subjects = roleWires.filter((w) => w.role === 'subject' && w.pics.length);
  const axis = subjects.find((w) => w.pics.length > 1);
  for (const w of subjects) {
    if (w !== axis && w.pics.length > 1) warnings.push(`${label(w.input)}: uses 1 of ${w.pics.length} pictures (only one set runs as a batch — make it a Reference to send all).`);
  }
  const annotated = by('annotated')[0];
  const annotatedPic = annotated ? payloadOf(annotated).pics[0] : undefined;
  if (annotated && annotated.variants.length > 1) warnings.push(`Picture + notes: uses 1 of ${annotated.variants.length} pictures.`);
  const regionsAll = regionInstructions(annotatedPic?.layers);
  const sketchStrength = Number(paramOf<number>(params, 'sketchStrength') ?? 0.7);

  // Fixed (non-batch) pictures, in send order after the item's own picture.
  const fixed: PlanPicture[] = [];
  const pic = (v: NodeVariant, role: PlanPicture['role'], i: RunInput, lbl?: string, keepLayers = false): PlanPicture => ({
    src: modelSrc(v), layers: keepLayers ? v.layers : v.layers?.filter((l) => l.kind !== 'mask'), role, label: lbl ?? pictureName(i, v, nodesOf),
    nodeId: i.source.id, variantId: v.id, port: i.port,
  });
  for (const i of by('sketch')) for (const v of payloadOf(i).pics.slice(0, 1)) fixed.push(pic(v, 'sketch', i, `${i.source.title} (sketch)`));
  // R14 (CB-03, DR-5): a Character Bible sends its labelled references (hero master first, `bibleFor`) up to its share
  // of the model cap; each picture is labelled by the character's NAME + tag ("Mara Voss — hero master"). A legacy
  // card without a stored bible keeps the W10 behaviour (version picture + params.refs, up to 4).
  const cast: GeneratePlan['cast'] = [];
  const charWires = by('characters');
  const bibleWires = charWires.filter((i) => i.source.type === CHARACTER_TYPE && hasStoredBible(i.source));
  // R17: the card model's own cap (NB3 13, NB2 / 2.1 / Pro 14, Lite / 2.5 3); text mode = the generate route's.
  const capOf = mode === 'image' ? MODEL_OPTIONS[model].maxPictures : MAX_PICTURES.generate;
  const charRoom = Math.max(bibleWires.length, capOf - 1 - by('sketch').length);
  const bibleText = new Map<string, string>();
  bibleWires.forEach((i, k) => {
    const share = Math.floor(charRoom / bibleWires.length) + (k < charRoom % bibleWires.length ? 1 : 0);
    const r = bibleFor(i.source, { budget: share, model: mode === 'image' ? MODEL_OPTIONS[model].apiModel : GENERATE_MODELS.nb2.apiModel });
    const who = r.name.trim() || i.source.title;
    bibleText.set(i.source.id, r.prompt);
    const variantId = i.variant?.id ?? `${i.source.id}-bible`;
    r.refs.forEach((ref) => fixed.push({ src: ref.url, role: 'character', label: `${who} — ${ref.tag}`, nodeId: i.source.id, variantId: ref.hero ? variantId : `${variantId}:${ref.refId}`, port: i.port }));
    cast.push({ nodeId: i.source.id, name: who, pictures: r.refs.length, labels: r.refs.map((ref) => `${who} — ${ref.tag}`) });
  });
  for (const i of charWires) {
    if (bibleWires.includes(i)) continue;
    const sent = new Set<string>();
    const sheet: NodeVariant[] = [];
    for (const v of payloadOf(i).pics) if (v.image && !sent.has(v.image)) { sent.add(v.image); sheet.push(v); }
    for (const url of characterRefs(i.source.params)) {
      if (sent.has(url)) continue;
      sent.add(url);
      sheet.push({ id: `${i.source.id}-ref-${sheet.length}`, label: 'ref', image: url, createdAt: 0 } as NodeVariant);
    }
    const who = (i.source.type === CHARACTER_TYPE ? characterName(i.source) : '') || i.source.title;
    const labels = sheet.slice(0, 4).map((v, k) => `${who} — ${k ? `reference ${k + 1}` : 'character'}`);
    sheet.slice(0, 4).forEach((v, k) => fixed.push(pic(v, 'character', i, labels[k])));
    if (i.source.type === CHARACTER_TYPE) cast.push({ nodeId: i.source.id, name: who, pictures: labels.length, labels });
  }
  for (const w of roleWires) {
    if (w.role === 'subject') {
      if (w !== axis && w.pics[0] && (axis || w !== subjects[0] || annotatedPic)) fixed.push(pic(w.pics[0], 'reference', w.input));
      continue;
    }
    for (const v of w.pics) fixed.push(pic(v, w.role, w.input));
  }
  for (const port of ['location', 'style', 'palette'] as const) {
    for (const i of by(port)) {
      // A Style DNA sends every picture wired into its refs (CB-02); other sources their front picture.
      const pics = i.source.type === STYLE_DNA_TYPE ? liveStyleOf(i).pics : payloadOf(i).pics.slice(0, 1);
      for (const v of pics) fixed.push(pic(v, port === 'palette' ? 'style' : port, i));
    }
  }

  // The picture each run works on: the set item, else the annotated picture, else the first subject.
  const single = !axis ? (annotatedPic && annotated ? { v: annotatedPic, i: annotated } : subjects[0] ? { v: subjects[0].pics[0], i: subjects[0].input } : undefined) : undefined;
  const items0: { v?: NodeVariant; i?: RunInput; label?: string }[] = axis
    ? axis.pics.map((v) => ({ v, i: axis.input, label: pictureName(axis.input, v, nodesOf) }))
    : [{ v: single?.v, i: single?.i, label: single ? pictureName(single.i, single.v, nodesOf) : undefined }];

  // 4. Model / call.
  const hasBase = !!(axis || single);
  // R16 (GN-9): shape and size from the MODEL's own lists (NB3: 14 shapes, 8K); a stored value the model does not
  // take is moved to the nearest one it does, and the plan says so (never sent as-is, never silently).
  const sized = sizeFor(model, paramOf<string>(params, 'imageSize'));
  const sizeParam = sized.size as PlanCall['imageSize'];
  const shaped = ratioFor(model, str(paramOf<string>(params, 'aspectRatio')));
  const aspectRatio = shaped.ratio;
  if (mode === 'image' && sized.changed) warnings.push(`${MODEL_OPTIONS[model].short} has no ${str(paramOf<string>(params, 'imageSize'))} size — ${sizeParam} is sent.`);
  if (mode === 'image' && shaped.changed && aspectRatio) warnings.push(`${MODEL_OPTIONS[model].short} has no ${str(paramOf<string>(params, 'aspectRatio'))} shape — the closest, ${aspectRatio}, is sent.`);
  // Thinking / background go in the call only when ≠ what an empty call means (`callThinking`): R16 cards keep their keys.
  const thinking = callThinking(model, params.thinking);
  const background = model === 'nb3' ? backgroundFor(model, params.background) : undefined;
  const nb3Extras = {
    ...(model === 'nb3' && thinking ? { thinking } : {}),
    ...(background && background !== MODEL_OPTIONS.nb3.background![0] ? { background } : {}),
  };
  // R17 (GX-9): grounding + safety — appended AFTER the R16 keys and only when set (unset = nothing sent, same keys).
  const grounded = groundingFor(model, params.grounding);
  const safety = safetyFor(params.safety);
  const r17Extras = {
    ...(grounded.grounding !== 'off' ? { grounding: grounded.grounding as Exclude<ModelGrounding, 'off'> } : {}),
    ...(safety !== 'default' ? { safety: safety as Exclude<ModelSafety, 'default'> } : {}),
  };
  if (mode === 'image' && grounded.changed) {
    warnings.push(grounded.grounding === 'off'
      ? `${MODEL_OPTIONS[model].short} cannot search Google — the picture is made without searching.`
      : `${MODEL_OPTIONS[model].short} searches the web only — ${GROUNDING_LABELS.web.toLowerCase()} is sent.`);
  }
  // Regions are drawn on ONE picture: they go to every batch item of the same size (or that very picture), as a hard
  // mask when Nano Banana 3 edits and there is a change region; otherwise as words, never promising pixel identity.
  const annSize = sizeOf(annotatedPic);
  const annFrom = Array.isArray(annotatedPic?.meta?.from) ? (annotatedPic!.meta!.from as { variantId?: string }[]).map((r) => r?.variantId) : [];
  const regionsFit = (v?: NodeVariant): boolean => {
    if (!v || !annotatedPic || !regionsAll.lines.length) return false;
    if (v === annotatedPic || annFrom.includes(v.id)) return true;
    const vs = sizeOf(v);
    return !!annSize && !!vs && vs.w === annSize.w && vs.h === annSize.h;
  };
  const canMask = mode === 'image' && model === 'nb3' && regionsAll.maskable > 0;
  const itemRegions = items0.map((it) => regionsFit(it.v));
  const masked = canMask && itemRegions.some(Boolean);
  const call: PlanCall = mode === 'text'
    ? { route: 'generate', kind: 'text', model: textModelOf(params), masked: false }  // R12 LK4: params.textModel
    : model === 'nb3'
      ? { route: 'nb3', kind: 'edit', model: GENERATE_MODELS.nb3.apiModel, aspectRatio, imageSize: sizeParam, masked, ...nb3Extras, ...r17Extras }  // any item masked (see PlanItem.masked)
      : {
        route: 'generate', kind: hasBase ? 'image-edit' : 'image', model: MODEL_OPTIONS[model].apiModel, aspectRatio,
        // NB 2.5 has one size and no size field (GOOGLE-OPTIONS §2): nothing is sent.
        imageSize: MODEL_OPTIONS[model].sendsSize ? sizeParam : undefined, masked: false,
        ...(thinking ? { thinking } : {}), ...r17Extras,
      };
  // R17 (L9): masked edits come back at 2K (OBSERVED in a live run; Google documents only the 2K patch budget of the
  // BASE picture — GOOGLE-OPTIONS §4.5). Say it instead of clamping silently (ops.ts still asks 2K).
  if (call.route === 'nb3' && masked && (sizeParam === '4K' || sizeParam === '8K')) {
    warnings.push(`Masked edits run at 2K — ${sizeParam} is asked, the picture comes back at 2K.`);
  }
  if (mode === 'image' && backgroundFor(model, params.background) === 'transparent' && outputFormat(paramOf<string>(params, 'format')) === 'jpg') {
    warnings.push('JPEG has no transparency — the transparent background is lost. Save as PNG or WebP to keep it.');
  }
  // R16 (H1): Nano Banana 3 makes pictures from words too (Google docs) — no base picture is no longer a blocker. With
  // no Subject, every wired picture (sketch, reference, character…) goes as a labelled extra, never as the edit base.
  // Nano Banana 3 from words: no source picture, so every picture is a ref (ops.ts: refs ≤ 12).
  const cap = call.route === 'nb3' && !hasBase ? MODEL_OPTIONS.nb3.maxPictures - 1 : mode === 'image' ? MODEL_OPTIONS[model].maxPictures : MAX_PICTURES[call.route];

  // 5. Text mode task.
  const preset = (TEXT_PRESETS[paramOf<string>(params, 'textPreset') as TextPreset] ? paramOf<string>(params, 'textPreset') : 'describe') as TextPreset;
  const textFormat: 'plain' | 'json' = paramOf<string>(params, 'textFormat') === 'json' ? 'json' : 'plain';
  const fieldsRaw = str(paramOf<string>(params, 'jsonFields')).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const jsonFields = fieldsRaw.length ? fieldsRaw : TEXT_PRESETS[preset].fields;
  if (mode === 'text' && preset === 'free' && !instruction && !promptTexts.length) {
    block('Free instruction: write what you want in Instruction (or wire a Prompt).', 'Write the instruction');
  }
  if (mode === 'text' && !hasBase && !fixed.length && !docs.length && !promptTexts.length && !instruction) {
    block('Nothing to read: wire a picture, a document or a prompt.', 'Wire a picture, a document or a prompt');
  }
  if (mode === 'image' && !promptTexts.length && !instruction && !regionsAll.lines.length && !hasBase && !fixed.length) {
    block('Nothing to make: write an Instruction or wire a Prompt.', 'Wire a prompt or a picture');
  }

  // 6. Batch size.
  const combos = combinations(lists);
  const count = Math.max(1, Math.min(6, Math.round(Number(paramOf<number>(params, 'variantCount') ?? 1)) || 1));
  const sets = items0.length;
  const runs = sets * combos.length * count;
  if (runs > MAX_RUNS) block(`${runs} runs is over the ${MAX_RUNS}-run limit of one Run all — split the set or the lists.`, `${runs} runs — over ${MAX_RUNS}, split it`);

  // 7. Save settings.
  const saveTo = str(paramOf<string>(params, 'saveTo')) || 'project';
  const fmt: OutputFormat = outputFormat(paramOf<string>(params, 'format'));
  const ext = mode === 'text' ? (textFormat === 'json' ? 'json' : 'txt') : fmt;
  // Folder rules shared with the runner + server (lane safety): a refused folder blocks BEFORE anything is paid.
  const folderProblem = checkSaveFolder({ saveTo, folder: params.folder, subfolder: params.subfolder });
  if (folderProblem) block(folderProblem, 'Pick another save folder');
  // R16 (H5): Seed / "Same seed for the whole batch" are gone — no Generate model takes a seed; stored values are ignored.
  const template = paramOf<string>(params, 'nameTemplate');

  // 8. Prompt (shared part).
  const pictureListFor = (pics: PlanPicture[]) => describeReferencePictures(pics.map((p) => ({
    title: p.label,
    portLabel: p.role === 'sketch' ? `composition sketch — ${sketchPhrase(sketchStrength)}; do not copy its lines as ink`
      : p.role === 'character' ? 'character — keep this face, hair and costume'
      : p.role === 'notes' ? 'the picture to change — only where the regions say'
      : ROLE_PHRASE[p.role as PictureRole] ?? p.role,
  }))).replace(/^Reference pictures, in order:/, 'Pictures attached, in order:');

  /** Prompt negatives + Style DNA negatives, deduped (the "Avoid:" line and `PlanItem.negative`). */
  const negativeFor = (vars: Record<string, string>): string => {
    const own = negatives.map((n) => fillVars(n, vars));
    const extra = negativeText(styleNegatives.filter((n) => !own.some((o) => o.toLowerCase().includes(n.toLowerCase()))));
    return [...own, ...(extra ? [extra] : [])].join('; ');
  };
  const sharedLines = (vars: Record<string, string>, regionMode: 'none' | 'masked' | 'words' = 'none'): string[] => {
    const regions = regionMode === 'none' ? { lines: [] as string[], change: 0 } : regionInstructions(annotatedPic?.layers, regionMode === 'masked');
    const lines: string[] = [];
    if (instruction) lines.push(fillVars(instruction, vars));
    for (const t of promptTexts) lines.push(fillVars(t, vars));
    // Legacy cards: the W10 "Characters:" roster line. Bibles: one compiled prompt per character (identity lock, height,
    // look…) — each fact typed once in the bible (CB-11).
    const chars = by('characters').filter((i) => !bibleText.has(i.source.id)).map((i) => payloadOf(i).text).filter(Boolean);
    if (chars.length) lines.push(`Characters: ${chars.join('; ')}.`);
    for (const t of bibleText.values()) if (t) lines.push(t);
    for (const [port, name] of [['location', 'Location'], ['style', 'Style'], ['palette', 'Palette']] as const) {
      const t = textOf(port);
      if (t) lines.push(`${name}: ${t}.`);
    }
    if (regions.lines.length) {
      lines.push(...regions.lines);
      if (regions.change > 0) {
        lines.push(regionMode === 'masked'
          ? 'Everything outside the numbered regions stays exactly as it is.'
          : 'Leave everything outside the numbered regions as it is.');
      }
    }
    const avoid = negativeFor(vars);
    if (avoid) lines.push(`Avoid: ${avoid}.`);
    return lines;
  };

  // 9. Items.
  // Documents: paired per set item by file-name prefix; unpaired ones go to every run (and say so).
  const pairedDocs = new Map<number, typeof docs>();
  const unpairedDocs = axis ? docs.filter((d) => !items0.some((it) => it.label && d.name && namesPair(it.label, d.name))) : docs;
  if (axis && docs.length) {
    items0.forEach((it, k) => pairedDocs.set(k, docs.filter((d) => !!it.label && !!d.name && namesPair(it.label, d.name))));
    const matched = [...pairedDocs.values()].filter((d) => d.length).length;
    if (matched) {
      const pairs = items0.map((it, k) => (pairedDocs.get(k)?.length ? `${fileStem(it.label ?? '')} ↔ ${pairedDocs.get(k)!.map((d) => d.name).join(', ')}` : '')).filter(Boolean);
      warnings.push(`Documents matched by file name: ${pairs.slice(0, 6).join(' · ')}${pairs.length > 6 ? ` (+${pairs.length - 6} more)` : ''}.${matched < items0.length ? ` ${items0.length - matched} of ${items0.length} pictures have no matching document.` : ''}`);
    }
    if (unpairedDocs.length) {
      const n0 = unpairedDocs.length;
      warnings.push(`${n0} document${n0 > 1 ? 's' : ''} not matched by file name — attached to all ${items0.length} runs: ${unpairedDocs.map((d) => d.name || d.title).slice(0, 4).join(', ')}${n0 > 4 ? '…' : ''}. Name them like the pictures (SKU101.png ↔ SKU101.txt) to pair them.`);
      cardNotes.push(`${n0} document${n0 > 1 ? 's' : ''} attached to all ${items0.length} runs (not matched by name)`);
    }
  }
  const docsFor = (k: number) => [...(pairedDocs.get(k) ?? []), ...unpairedDocs];

  // Regions per item: say how they spread over the set (card + panel).
  if (annotatedPic && regionsAll.lines.length) {
    const hit = itemRegions.filter(Boolean).length;
    const how = canMask ? 'hard mask — outside kept pixel for pixel' : model === 'nb3' && mode === 'image'
      ? 'as words only (no change region, so no mask)' : 'as words only — no mask is sent, so the rest is not guaranteed unchanged';
    if (axis) {
      const N = items0.length;
      const line = hit === N ? `Same regions for all ${N}` : hit === 1 && itemRegions[0] ? 'Regions only on item 1'
        : hit === 0 ? 'Regions fit no picture of the set (other size) — not sent' : `Regions on ${hit} of ${N} (same size only)`;
      cardNotes.push(line);
      warnings.push(`${line}: the regions from ${label(annotated!)} were drawn on one ${annSize ? `${annSize.w} × ${annSize.h} px ` : ''}picture and go only to pictures of that size (${how}).${hit < N ? ' Annotate another picture to cover the rest.' : ''}`);
    } else if (!canMask && mode === 'image') {
      warnings.push(`Regions are sent ${how}.`);
    }
  }

  // `{v}` = next free version per file name: continue after the versions this node already saved (the server
  // checks the folder again at write time and has the last word).
  const ownNode = node as PlanNode & { variants?: NodeVariant[] };
  const existingNames = (ownNode.variants ?? []).map((v) => metaStr(v, 'name') || v.label || '').filter(Boolean);
  const versionBase = new Map<string, number>();
  const nextName = (stem: string): string => {
    if (!hasVersionToken(stem)) return stem;
    const v = versionBase.get(stem) ?? nextVersion(stem, existingNames);
    versionBase.set(stem, v + 1);
    return withVersion(stem, v);
  };
  const sub = cleanSubfolderText(params.subfolder);
  let noFolder = 0;

  const items: PlanItem[] = [];
  let n = 0;
  items0.forEach((it, setIndex) => {
    const hasRegions = itemRegions[setIndex] === true;
    const itemMasked = hasRegions && canMask;
    const regionMode = hasRegions ? (itemMasked ? 'masked' : 'words') : 'none';
    const itemDocs = docsFor(setIndex);
    const origin = it.v ? usableDir(metaStr(it.v, 'path') ?? metaStr(it.v, 'outputPath')) : undefined;
    // Same folder / Sub-folder for a picture that has no folder on this machine (an import): the server saves to the
    // project folder — name it like the project folder does (sub-folder as prefix).
    const saveAs = (saveTo === 'same' || saveTo === 'subfolder') && !origin ? 'project' : saveTo;
    if (saveAs !== saveTo) noFolder += 1;
    for (const vars of combos) {
      for (let copy = 1; copy <= count; copy += 1) {
        n += 1;
        if (n > MAX_RUNS) return;
        const pictures: PlanPicture[] = [];
        if (it.v && it.i) {
          const base = pic(it.v, it.v === annotatedPic || hasRegions ? 'notes' : 'subject', it.i, it.label, true);
          // The item's own marks stay; the annotated regions ride along only on a picture they fit.
          const own = (it.v.layers ?? []).filter((l) => l.kind !== 'mask');
          base.layers = it.v === annotatedPic ? it.v.layers
            : hasRegions ? [...own, ...(annotatedPic?.layers ?? []).filter((l) => l.kind === 'mask')] : own;
          if (base.layers && !base.layers.length) base.layers = undefined;
          pictures.push(base);
        }
        pictures.push(...fixed);
        const sent = pictures.slice(0, cap);
        const lines = sharedLines(vars, regionMode);
        let prompt: string;
        if (mode === 'text') {
          const task = TEXT_PRESETS[preset].task;
          const parts = [task, ...lines].filter(Boolean);
          if (itemDocs.length) parts.push(`Documents:\n${itemDocs.map((d) => `— ${d.title}:\n${d.text.slice(0, 8000)}`).join('\n')}`);
          if (sent.length) parts.push(pictureListFor(sent));
          parts.push(textFormat === 'json'
            ? `Reply with ONLY a JSON object with exactly these keys: ${jsonFields.join(', ')}. No code fences, no other text.`
            : 'Reply with the text only — no preamble.');
          prompt = parts.join('\n');
        } else {
          const parts = [...lines];
          if (sent.length) parts.push(pictureListFor(sent));
          if (!lines.length && sent.length) parts.unshift('Make a new picture from the attached pictures.');
          prompt = parts.join('\n');
        }
        const name = it.label ?? node.title;
        const stem = itemStem(template, { project: ctx.project, node: node.title, name, n, vars, now: ctx.now }, saveAs, params.subfolder);
        const from: LineageRef[] = sent.map((p) => ({ nodeId: p.nodeId, variantId: p.variantId, port: p.port }));
        items.push({
          n, setIndex: axis ? setIndex : undefined, setLabel: axis ? it.label : undefined, vars, copy, prompt,
          pictures: sent, editsBase: !!(it.v && it.i), stem, ext, from, originPath: origin, usd: runUsd({ ...call, masked: itemMasked }, prompt.length, sent.length, !!(it.v && it.i)),
          name: nextName(stem), masked: itemMasked, regions: hasRegions,
          lossless: mode === 'image' && (isLossless(it.v) || (!!nodesOf && !ownName(it.v) && isLossless(lineageSource(it.v, nodesOf)))),
          docs: itemDocs.map((d) => d.name || d.title),
          negative: negativeFor(vars),
        });
      }
    }
  });
  const allPics = (items0[0]?.v ? 1 : 0) + fixed.length;
  if (allPics > cap) warnings.push(`Only the first ${cap} pictures are sent per run (${allPics} wired).`);
  const unfilled = [...new Set([...(items[0]?.prompt ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].filter((u) => !emptyPromptVars.has(u));
  if (unfilled.length) warnings.push(`Unfilled ${unfilled.map((u) => `{${u}}`).join(' ')} in the prompt — sent as written.`);
  if (ctx.hasKey === false) block('Add your Google API key in Settings → AI Provider first.', 'Add your Google key in Settings');

  if (noFolder) warnings.push(`${noFolder === items0.length ? 'The pictures have' : `${noFolder} of ${items0.length} pictures have`} no folder on this machine (imports are library copies): saved to the project folder${sub ? ` as ${sub}-…` : ''}.`);
  const usdTotal = items.reduce((s, it) => s + it.usd, 0);
  const stems = items.map((it) => `${it.name}.${it.ext}`);
  const repeats = stems.length - new Set(stems).size;
  if (repeats > 0) warnings.push(`${repeats} file name${repeats > 1 ? 's repeat' : ' repeats'} — clashes get _2, _3… (add {n} or {var} to the name).`);
  const folderLabel = saveTo === 'folder' ? (str(params.folder).trim() || 'the folder you choose')
    : saveTo === 'same' ? 'the same folder as the picture'
    : saveTo === 'subfolder' ? `a sub-folder “${str(params.subfolder).trim() || 'generated'}” beside the picture`
    // R16 (H9): the library is flat — say "Library", never "<project>/Generated"; a sub-folder is a name prefix.
    // R17 FIX M7: it is the project's own folder (Explorer › Projects › <project>), not the shared Library.
    : `Project folder${sub ? ` · names start with ${sub}-` : ''}`;
  return {
    mode, model, modelLabel: mode === 'text' ? textModelLabel(params) : GENERATE_MODELS[model].label, call, blockers,
    ...(shorts.length ? { blockerShort: shorts[0], blockerShorts: shorts } : {}), emptyInputs, warnings,
    counts: { sets, lists: combos.length, count, runs },
    formula: `${sets} × ${combos.length} × ${count} = ${runs} run${runs === 1 ? '' : 's'}`,
    items, usdPerRun: items[0]?.usd ?? 0, usdTotal,
    names: { first: stems[0] ?? '', last: stems[stems.length - 1] ?? '', repeats },
    folderLabel, cardNotes, textFormat, jsonFields, cast, ok: blockers.length === 0 && items.length > 0,
  };
}

// ── Graph → RunInput[] (panel side; mirrors the store's runNode so preview = run) ─────────────────

function front(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

export function runInputsFromGraph(nodeId: string, nodes: PipelineNode[], edges: PipelineEdge[]): RunInput[] {
  const out: RunInput[] = [];
  for (const e of edges) {
    if (e.to !== nodeId) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const v = front(src);
    const carriesAll = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
    out.push({
      edge: e, port: e.toPort, type: findPort(src, e.fromPort, 'out')?.type ?? e.type, source: src,
      variant: v, variants: carriesAll ? carriedVariants(src) : v ? [v] : [],
    });
  }
  return out;
}

// ── "uses 1 of N" (Generate + W9 Edit family) ────────────────────────────────

/**
 * What a one-picture node does with the pictures wired into `port`: an Import of a folder (or a node sending its
 * versions) carries N pictures, but the W9 Edit family reads ONE — unless the source sends ALL its versions
 * (`outputAll`), then the store runs the node once per picture. Null when there is nothing to say (≤ 1 picture).
 */
export function pictureUse(nodeId: string, nodes: PipelineNode[], edges: PipelineEdge[], port = 'image'): { used: number; wired: number; source: string; batched: boolean } | null {
  const ins = runInputsFromGraph(nodeId, nodes, edges).filter((i) => i.port === port);
  if (!ins.length) return null;
  const wired = ins.reduce((s, i) => s + i.variants.filter((v) => !!v.image).length, 0);
  if (wired <= 1) return null;
  const batched = ins.some((i) => !!i.source.outputAll && i.variants.filter((v) => !!v.image).length > 1);
  return { used: batched ? wired : 1, wired, source: ins[0].source.title, batched };
}

/** One line for a card / panel chip: "Uses 1 of 4 pictures" / "Runs once per picture · 4 runs". */
export function pictureUseText(use: NonNullable<ReturnType<typeof pictureUse>>): string {
  return use.batched ? `Runs once per picture · ${use.wired} runs` : `Uses 1 of ${use.wired} pictures`;
}
