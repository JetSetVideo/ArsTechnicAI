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
// Pure: no fetch, no store, no DOM. Pictures stay as their source strings (URL or data URL) + layers; the runner
// turns them into data URLs right before the paid call.
// ─────────────────────────────────────────────────────────────────────────────

import type { AssetLayer, NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import type { LineageRef, RunInput } from '@/lib/pipeline/runners';
import { PIPELINE_NODE_DEFS, describeReferencePictures } from '@/lib/pipeline/catalog';
import { findPort, portPicture } from '@/lib/pipeline/nodePorts';
import { normalizeAspectRatio, normalizeImageSize } from '@/lib/pipeline/bananaModels';
import { MODEL_PRICES, NB3_IMAGE_TOKENS } from '@/lib/usage/pricing';
import { estimateUsd } from '@/lib/nb3/estimate';
import { fillTemplate, wiredPromptVars } from '@/lib/pipeline/promptVars';
import { finalStem, outputFormat, renderOutputStem, type OutputFormat } from '@/lib/files/outputName';

// ── Vocabulary ───────────────────────────────────────────────────────────────

export type GenerateMode = 'image' | 'text';
export type GenerateModel = 'nb2' | 'nb3';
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

/** Plain-language model names (no "banana2 / NB3" jargon alone). */
export const GENERATE_MODELS: Record<GenerateModel, { label: string; apiModel: string; needsPicture: boolean }> = {
  nb2: { label: 'Nano Banana 2 · fast, text → picture', apiModel: 'gemini-3.1-flash-image', needsPicture: false },
  nb3: { label: 'Nano Banana 3 · editing, needs a picture', apiModel: 'gemini-nano-banana-3', needsPicture: true },
};
export const TEXT_MODEL = { label: 'Gemini 3.8 Flash · reads pictures and documents', apiModel: 'gemini-3.8-flash' };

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
/** /api/pipeline/generate sends at most 6 pictures; Nano Banana 3 takes the source + 12 references. */
export const MAX_PICTURES: Record<'generate' | 'nb3', number> = { generate: 6, nb3: 13 };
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
  imageSize?: '1K' | '2K' | '4K';
  /** Nano Banana 3: the change regions of the annotated picture become a hard mask (outside stays pixel-identical). */
  masked: boolean;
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
  seed?: number;
  /** Stem without extension, already library-safe for "project" (the server adds _2 on a clash). */
  stem: string;
  ext: string;
  from: LineageRef[];
  /** Folder of the subject picture on disk (Same folder / Sub-folder). */
  originPath?: string;
  usd: number;
}

export interface GeneratePlan {
  mode: GenerateMode;
  model: GenerateModel;
  modelLabel: string;
  call: PlanCall;
  /** Wired-but-empty inputs, missing picture for Nano Banana 3, nothing to say, too many runs… Run stays off. */
  blockers: string[];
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
  textFormat: 'plain' | 'json';
  jsonFields: string[];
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
export function regionInstructions(layers: AssetLayer[] | undefined): { lines: string[]; change: number; keep: number } {
  const masks = (layers ?? []).filter((l) => l.kind === 'mask' && l.visible !== false);
  const lines: string[] = [];
  let change = 0;
  let keep = 0;
  masks.forEach((l, i) => {
    const r = l.region;
    const n = r?.n ?? i + 1;
    const kind = r?.kind ?? (l.maskMode === 'exclude' ? 'keep' : 'change');
    const text = str(l.prompt).trim();
    if (kind === 'keep') {
      keep += 1;
      lines.push(`Region ${n} (${where(l)}): keep exactly as it is, pixel for pixel.`);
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
  return { lines, change, keep };
}

export function sketchPhrase(strength: number): string {
  if (strength >= 0.8) return 'follow its composition, framing and poses closely';
  if (strength >= 0.4) return 'follow its composition and poses loosely';
  return 'treat it only as a loose hint of the layout';
}

/** What a wire carries right now: pictures (with layers) and text. */
function payloadOf(input: RunInput): { pics: NodeVariant[]; text: string } {
  const fromPort = input.edge.fromPort;
  const variants = input.variants.length ? input.variants : input.variant ? [input.variant] : [];
  const pics = variants
    .map((v) => {
      const src = portPicture(v, fromPort);
      return src ? (src === v.image ? v : { ...v, image: src, layers: undefined }) : undefined;
    })
    .filter((v): v is NodeVariant => !!v);
  const text = str(input.variant?.text).trim();
  return { pics, text };
}

/** A picture's own name (imported file name, else a meaningful version label), else the source node title. */
const pictureName = (input: RunInput, v?: NodeVariant) =>
  metaStr(v, 'name') || (v?.label && !/^v\d+$/i.test(v.label) ? v.label : '') || input.source.title;

const usableDir = (p: string | undefined): string | undefined =>
  p && (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('~/')) && !p.startsWith('/generated/') ? p : undefined;

// ── Cost ─────────────────────────────────────────────────────────────────────

/** USD of ONE run (one call → one picture or one text). */
export function runUsd(call: PlanCall, promptChars: number, pictures: number): number {
  const promptTokens = Math.max(50, Math.round(promptChars * PROMPT_TOKENS_PER_CHAR));
  if (call.route === 'nb3') {
    const size = call.imageSize ?? '1K';
    const extra = Math.max(0, pictures - 1) * IMAGE_INPUT_TOKENS + promptTokens;
    return estimateUsd('edit', size, 1, 'minimal', call.masked) + (extra * MODEL_PRICES['gemini-nano-banana-3'].input) / 1e6;
  }
  if (call.kind === 'text') {
    const p = MODEL_PRICES[TEXT_MODEL.apiModel];
    return ((promptTokens + pictures * IMAGE_INPUT_TOKENS) * p.input + TEXT_OUTPUT_TOKENS * p.outputText) / 1e6;
  }
  const p = MODEL_PRICES[GENERATE_MODELS.nb2.apiModel];
  const out = NB3_IMAGE_TOKENS[call.imageSize ?? '1K'];
  return ((promptTokens + pictures * IMAGE_INPUT_TOKENS) * p.input + out * (p.outputImage ?? 0)) / 1e6;
}

// ── The plan ─────────────────────────────────────────────────────────────────

export interface PlanNode { id: string; title: string; params: Record<string, unknown> }

export function generatePlan(node: PlanNode, inputs: RunInput[], ctx: PlanContext = {}): GeneratePlan {
  const params = node.params ?? {};
  const mode: GenerateMode = paramOf<string>(params, 'mode') === 'text' ? 'text' : 'image';
  const model: GenerateModel = paramOf<string>(params, 'model') === 'nb3' ? 'nb3' : 'nb2';
  const blockers: string[] = [];
  const warnings: string[] = [];
  const by = (port: string) => inputs.filter((i) => i.port === port);
  const label = (i: RunInput) => `“${i.source.title}”`;

  // 1. Input checks: a wire that carries nothing blocks (never pay for a run that silently drops an input).
  for (const i of inputs) {
    const { pics, text } = payloadOf(i);
    const wantsPicture = ['pictures', 'sketch', 'annotated'].includes(i.port);
    const wantsText = ['prompt', 'documents'].includes(i.port);
    const empty = wantsPicture ? pics.length === 0 : wantsText ? !text : pics.length === 0 && !text;
    if (empty) {
      const port = findPort({ type: 'generate', params } as PipelineNode, i.port, 'in')?.label ?? i.port;
      blockers.push(`${port}: ${label(i)} is wired but empty — ${wantsPicture ? 'give it a picture' : wantsText ? 'write or run it' : 'fill it'} first. Nothing was sent.`);
    }
  }

  // 2. Text parts.
  const promptInputs = by('prompt');
  // A Prompt's own `{variables}` are filled from the wires into that Prompt (list names stay for the combos below).
  const wiredFill = (i: RunInput, text: string): string => {
    if (!ctx.graph || !text || i.source.type !== 'prompt') return text;
    const wired = wiredPromptVars(i.source, ctx.graph.nodes, ctx.graph.edges);
    if (!Object.keys(wired.values).length) return text;
    return fillTemplate(text, wired.values).text;
  };
  const promptTexts = promptInputs.map((i) => wiredFill(i, payloadOf(i).text)).filter(Boolean);
  const negatives = promptInputs.map((i) => wiredFill(i, str(i.variant?.meta?.negative).trim())).filter(Boolean);
  const lists: Record<string, string[]> = {};
  for (const i of promptInputs) for (const [k, v] of Object.entries(listsOf(i))) if (!lists[k]) lists[k] = v;
  const instruction = str(paramOf<string>(params, 'instruction')).trim();
  const docs = by('documents').map((i) => ({ title: i.source.title, text: payloadOf(i).text })).filter((d) => d.text);
  const textOf = (port: string) => by(port).map((i) => payloadOf(i).text).filter(Boolean).join('; ');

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
  const regions = regionInstructions(annotatedPic?.layers);
  const sketchStrength = Number(paramOf<number>(params, 'sketchStrength') ?? 0.7);

  // Fixed (non-batch) pictures, in send order after the item's own picture.
  const fixed: PlanPicture[] = [];
  const pic = (v: NodeVariant, role: PlanPicture['role'], i: RunInput, lbl?: string, keepLayers = false): PlanPicture => ({
    src: v.image!, layers: keepLayers ? v.layers : v.layers?.filter((l) => l.kind !== 'mask'), role, label: lbl ?? pictureName(i, v),
    nodeId: i.source.id, variantId: v.id, port: i.port,
  });
  for (const i of by('sketch')) for (const v of payloadOf(i).pics.slice(0, 1)) fixed.push(pic(v, 'sketch', i, `${i.source.title} (sketch)`));
  for (const i of by('characters')) for (const v of payloadOf(i).pics.slice(0, 2)) fixed.push(pic(v, 'character', i, `${i.source.title} (character)`));
  for (const w of roleWires) {
    if (w.role === 'subject') {
      if (w !== axis && w.pics[0] && (axis || w !== subjects[0] || annotatedPic)) fixed.push(pic(w.pics[0], 'reference', w.input));
      continue;
    }
    for (const v of w.pics) fixed.push(pic(v, w.role, w.input));
  }
  for (const port of ['location', 'style', 'palette'] as const) {
    for (const i of by(port)) for (const v of payloadOf(i).pics.slice(0, 1)) fixed.push(pic(v, port === 'palette' ? 'style' : port, i));
  }

  // The picture each run works on: the set item, else the annotated picture, else the first subject.
  const single = !axis ? (annotatedPic && annotated ? { v: annotatedPic, i: annotated } : subjects[0] ? { v: subjects[0].pics[0], i: subjects[0].input } : undefined) : undefined;
  const items0: { v?: NodeVariant; i?: RunInput; label?: string }[] = axis
    ? axis.pics.map((v) => ({ v, i: axis.input, label: pictureName(axis.input, v) }))
    : [{ v: single?.v, i: single?.i, label: single ? pictureName(single.i, single.v) : undefined }];
  if (axis && annotatedPic) warnings.push(`Regions from ${label(annotated!)} apply to every picture of the set.`);

  // 4. Model / call.
  const hasBase = !!(axis || single);
  const sizeParam = normalizeImageSize(paramOf<string>(params, 'imageSize')) ?? '1K';
  const ratioParam = str(paramOf<string>(params, 'aspectRatio'));
  const aspectRatio = ratioParam === 'source' ? undefined : normalizeAspectRatio(ratioParam);
  const masked = mode === 'image' && model === 'nb3' && !axis && !!annotatedPic && single?.v === annotatedPic && regions.change > 0;
  const call: PlanCall = mode === 'text'
    ? { route: 'generate', kind: 'text', model: TEXT_MODEL.apiModel, masked: false }
    : model === 'nb3'
      ? { route: 'nb3', kind: 'edit', model: GENERATE_MODELS.nb3.apiModel, aspectRatio, imageSize: sizeParam, masked }
      : { route: 'generate', kind: hasBase ? 'image-edit' : 'image', model: GENERATE_MODELS.nb2.apiModel, aspectRatio, imageSize: sizeParam, masked: false };
  if (mode === 'image' && model === 'nb3' && !hasBase) {
    blockers.push('Nano Banana 3 edits a picture: wire one into Pictures (as Subject) or Picture + notes — or switch to Nano Banana 2 to make one from words.');
  }
  const cap = MAX_PICTURES[call.route];

  // 5. Text mode task.
  const preset = (TEXT_PRESETS[paramOf<string>(params, 'textPreset') as TextPreset] ? paramOf<string>(params, 'textPreset') : 'describe') as TextPreset;
  const textFormat: 'plain' | 'json' = paramOf<string>(params, 'textFormat') === 'json' ? 'json' : 'plain';
  const fieldsRaw = str(paramOf<string>(params, 'jsonFields')).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const jsonFields = fieldsRaw.length ? fieldsRaw : TEXT_PRESETS[preset].fields;
  if (mode === 'text' && preset === 'free' && !instruction && !promptTexts.length) {
    blockers.push('Free instruction: write what you want in Instruction (or wire a Prompt).');
  }
  if (mode === 'text' && !hasBase && !fixed.length && !docs.length && !promptTexts.length && !instruction) {
    blockers.push('Nothing to read: wire a picture, a document or a prompt.');
  }
  if (mode === 'image' && !promptTexts.length && !instruction && !regions.lines.length && !hasBase && !fixed.length) {
    blockers.push('Nothing to make: write an Instruction or wire a Prompt.');
  }

  // 6. Batch size.
  const combos = combinations(lists);
  const count = Math.max(1, Math.min(6, Math.round(Number(paramOf<number>(params, 'variantCount') ?? 1)) || 1));
  const sets = items0.length;
  const runs = sets * combos.length * count;
  if (runs > MAX_RUNS) blockers.push(`${runs} runs is over the ${MAX_RUNS}-run limit of one Run all — split the set or the lists.`);

  // 7. Save settings.
  const saveTo = str(paramOf<string>(params, 'saveTo')) || 'project';
  const fmt: OutputFormat = outputFormat(paramOf<string>(params, 'format'));
  const ext = mode === 'text' ? (textFormat === 'json' ? 'json' : 'txt') : fmt;
  if (saveTo === 'folder' && !str(params.folder).trim()) blockers.push('Save to: choose a folder (or save to the project folder).');
  const seedParam = Number(paramOf<number>(params, 'seed') ?? -1);
  const seedLock = paramOf<boolean>(params, 'seedLock') === true;
  const template = paramOf<string>(params, 'nameTemplate');

  // 8. Prompt (shared part).
  const pictureListFor = (pics: PlanPicture[]) => describeReferencePictures(pics.map((p) => ({
    title: p.label,
    portLabel: p.role === 'sketch' ? `composition sketch — ${sketchPhrase(sketchStrength)}; do not copy its lines as ink`
      : p.role === 'character' ? 'character — keep this face, hair and costume'
      : p.role === 'notes' ? 'the picture to change — only where the regions say'
      : ROLE_PHRASE[p.role as PictureRole] ?? p.role,
  }))).replace(/^Reference pictures, in order:/, 'Pictures attached, in order:');

  const sharedLines = (vars: Record<string, string>): string[] => {
    const lines: string[] = [];
    if (instruction) lines.push(fillVars(instruction, vars));
    for (const t of promptTexts) lines.push(fillVars(t, vars));
    const chars = by('characters').map((i) => payloadOf(i).text).filter(Boolean);
    if (chars.length) lines.push(`Characters: ${chars.join('; ')}.`);
    for (const [port, name] of [['location', 'Location'], ['style', 'Style'], ['palette', 'Palette']] as const) {
      const t = textOf(port);
      if (t) lines.push(`${name}: ${t}.`);
    }
    if (regions.lines.length) {
      lines.push(...regions.lines);
      if (regions.change > 0) lines.push('Everything outside the numbered regions stays exactly as it is.');
    }
    if (negatives.length) lines.push(`Avoid: ${negatives.map((n) => fillVars(n, vars)).join('; ')}.`);
    return lines;
  };

  // 9. Items.
  const items: PlanItem[] = [];
  let n = 0;
  items0.forEach((it, setIndex) => {
    for (const vars of combos) {
      for (let copy = 1; copy <= count; copy += 1) {
        n += 1;
        if (n > MAX_RUNS) return;
        const pictures: PlanPicture[] = [];
        if (it.v && it.i) pictures.push(pic(it.v, it.v === annotatedPic ? 'notes' : 'subject', it.i, it.label, true));
        pictures.push(...fixed);
        const sent = pictures.slice(0, cap);
        const lines = sharedLines(vars);
        let prompt: string;
        if (mode === 'text') {
          const task = TEXT_PRESETS[preset].task;
          const parts = [task, ...lines].filter(Boolean);
          if (docs.length) parts.push(`Documents:\n${docs.map((d) => `— ${d.title}:\n${d.text.slice(0, 8000)}`).join('\n')}`);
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
        const stem = finalStem(renderOutputStem(template, { project: ctx.project, node: node.title, name, n, vars, now: ctx.now }), saveTo, params.subfolder);
        const seed = seedLock ? (seedParam >= 0 ? seedParam : lockedSeed(node.id)) : seedParam >= 0 ? seedParam + n - 1 : undefined;
        const from: LineageRef[] = sent.map((p) => ({ nodeId: p.nodeId, variantId: p.variantId, port: p.port }));
        const origin = it.v ? usableDir(metaStr(it.v, 'path') ?? metaStr(it.v, 'outputPath')) : undefined;
        items.push({
          n, setIndex: axis ? setIndex : undefined, setLabel: axis ? it.label : undefined, vars, copy, prompt,
          pictures: sent, seed, stem, ext, from, originPath: origin, usd: runUsd(call, prompt.length, sent.length),
        });
      }
    }
  });
  const allPics = (items0[0]?.v ? 1 : 0) + fixed.length;
  if (allPics > cap) warnings.push(`Only the first ${cap} pictures are sent per run (${allPics} wired).`);
  const unfilled = [...new Set([...(items[0]?.prompt ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];
  if (unfilled.length) warnings.push(`Unfilled ${unfilled.map((u) => `{${u}}`).join(' ')} in the prompt — sent as written.`);
  if (ctx.hasKey === false) blockers.push('Add your Google API key in Settings → AI Provider first.');

  const usdTotal = items.reduce((s, it) => s + it.usd, 0);
  const stems = items.map((it) => `${it.stem}.${it.ext}`);
  const repeats = stems.length - new Set(stems).size;
  if (repeats > 0) warnings.push(`${repeats} file name${repeats > 1 ? 's repeat' : ' repeats'} — clashes get _2, _3… (add {n} or {var} to the name).`);
  const folderLabel = saveTo === 'folder' ? (str(params.folder).trim() || 'the folder you choose')
    : saveTo === 'same' ? 'the same folder as the picture'
    : saveTo === 'subfolder' ? `a sub-folder “${str(params.subfolder).trim() || 'generated'}” beside the picture`
    : `${ctx.project || 'project'}/Generated`;
  return {
    mode, model, modelLabel: mode === 'text' ? TEXT_MODEL.label : GENERATE_MODELS[model].label, call, blockers, warnings,
    counts: { sets, lists: combos.length, count, runs },
    formula: `${sets} × ${combos.length} × ${count} = ${runs} run${runs === 1 ? '' : 's'}`,
    items, usdPerRun: items[0]?.usd ?? 0, usdTotal,
    names: { first: stems[0] ?? '', last: stems[stems.length - 1] ?? '', repeats },
    folderLabel, textFormat, jsonFields, ok: blockers.length === 0 && items.length > 0,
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
      variant: v, variants: carriesAll ? src.variants : v ? [v] : [],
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
