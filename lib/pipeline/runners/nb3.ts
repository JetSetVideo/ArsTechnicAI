// Runners for the Nano Banana 3 node types + Upscale — OWNER: W7 lane `nb3nodes` (D4).
//
// Every NB3 node: picture on `image` (+ optional mask) → plan (lib/nb3/nodeOps.ts) → one
// /api/nb3/run call per planned op → versions stacked on THIS node, each stamped with lineage
// (`from` = the wired picture, and the wired mask when there is one). Results mirror the
// inspector tab's store action nb3Run: a layer split is ONE version (layer 0 = picture, the rest
// = full-canvas image layers), a cut-out returns one version per object, Depth & Maps one per map.
import { registerRunner, type LineageRef, type NodeRunner, type RunContext, type RunInput } from '@/lib/pipeline/runners';
import { asDataUrl, createLayer } from '@/lib/pipeline/layers';
import { buildBaseAndMask, callNb3, maskToCanvas, pictureSize } from '@/lib/nb3/client';
import { MASK_PARAMS, NB3_NODE_TYPES, maskStatus, planNb3Node, type Nb3Call } from '@/lib/nb3/nodeOps';
import { legacyColorGradePrompt, modeOf } from '@/lib/nb3/editModes';
import { NB3_KIND_LABEL } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
import { BIBLE_NODE_TYPE, bibleFor, type BibleRequest, type LabelledRef } from '@/lib/bible';

export interface Nb3RunnerDeps {
  call: typeof callNb3;
  /** Base + binary hard mask (same size, PNG data URLs); null when the mask has no editable pixel. */
  prepareMask: (pictureSrc: string, maskSrc: string) => Promise<{ base: string; mask: string } | null>;
  toDataUrl: (src: string) => Promise<string>;
  /** Pixel size of a picture whose size the wire did not carry (W9 "enhance detail" keeps the size). */
  measure?: (src: string) => Promise<{ w: number; h: number }>;
}

export const defaultNb3Deps: Nb3RunnerDeps = {
  call: (body) => callNb3(body),
  prepareMask: async (pictureSrc, maskSrc) => {
    const paint = await maskToCanvas(maskSrc);
    const built = await buildBaseAndMask(pictureSrc, paint, []);
    return built ? { base: built.base, mask: built.mask } : null;
  },
  toDataUrl: (src) => asDataUrl(src),
  measure: (src) => pictureSize(src),
};

// ── R14 CONSUMERS: the wired cast (CB-03) — shared by Edit "Character & expression", Camera Angle and Light Room ──

/** Nano Banana 3 takes at most 12 reference pictures after the source (lib/nb3/ops validateOp). */
export const NB3_MAX_REFS = 12;
/** A ref label stays under validateOp's 120 characters. */
const shortLabel = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 110);

export interface CastRef { url: string; label: string; nodeId: string; variantId: string; port: string; hero: boolean }
export interface CastMember { nodeId: string; variantId: string; name: string; prompt: string; refs: LabelledRef[] }
export interface Cast {
  members: CastMember[];
  /** Every member's labelled references in send order ("Reference n — {name} {tag}", numbered across the cast). */
  refs: CastRef[];
  /** One bible prompt per member ("Character: Mara Voss, 20 years old… Identity lock (never change): …"). */
  text: string;
  names: string[];
}

export const EMPTY_CAST: Cast = { members: [], refs: [], text: '', names: [] };

/**
 * The Character Bibles wired into `port` (one member per card, wire order) via `bibleFor`: compiled phrases + labelled
 * references, `budget` pictures shared out evenly (hero masters first). `request` may differ per member.
 */
export function castFrom(
  inputs: RunInput[] | undefined, port: string,
  opts: { budget: number; request?: BibleRequest | ((nodeId: string) => BibleRequest) },
): Cast {
  const sources: RunInput[] = [];
  for (const i of inputs ?? []) {
    if (i.port === port && i.source.type === BIBLE_NODE_TYPE && !sources.some((x) => x.source.id === i.source.id)) sources.push(i);
  }
  if (!sources.length) return EMPTY_CAST;
  const budget = Math.max(0, Math.floor(opts.budget));
  const base = Math.floor(budget / sources.length);
  const extra = budget % sources.length;
  const members: CastMember[] = [];
  const refs: CastRef[] = [];
  sources.forEach((i, k) => {
    const req = typeof opts.request === 'function' ? opts.request(i.source.id) : opts.request ?? {};
    const r = bibleFor(i.source, { model: 'nb3', ...req, budget: base + (k < extra ? 1 : 0) }, { start: refs.length + 1 });
    const variantId = i.variant?.id ?? '';
    members.push({ nodeId: i.source.id, variantId, name: r.name.trim() || i.source.title, prompt: r.prompt, refs: r.refs });
    for (const l of r.refs) refs.push({ url: l.url, label: shortLabel(l.label), nodeId: i.source.id, variantId, port, hero: l.hero });
  });
  return { members, refs, text: members.map((m) => m.prompt).filter(Boolean).join(' '), names: members.map((m) => m.name) };
}

/** The sentence every cast-aware edit ends with (identity kept from the references). */
export const castKeepSentence = (cast: Cast): string => (cast.refs.length
  ? `Keep ${cast.names.length === 1 ? `${cast.names[0]}'s face` : 'each character\'s face'} exactly as in the character references.`
  : '');

/** Cast refs → the `refs` body of /api/nb3/run (data URLs, labelled). */
export async function castRefBodies(cast: Cast, toDataUrl: (src: string) => Promise<string>, room = NB3_MAX_REFS): Promise<{ src: string; label: string }[]> {
  return Promise.all(cast.refs.slice(0, Math.max(0, room)).map(async (r) => ({ src: await toDataUrl(r.url), label: r.label })));
}

/** Lineage of the cast pictures actually sent. */
export const castLineage = (cast: Cast, room = NB3_MAX_REFS): LineageRef[] => {
  const out: LineageRef[] = [];
  for (const m of cast.members) if (cast.refs.slice(0, room).some((r) => r.nodeId === m.nodeId)) out.push({ nodeId: m.nodeId, variantId: m.variantId, port: cast.refs[0].port });
  return out;
};

export const STALE_MASK_ERROR = 'Mask is for a different picture — repaint it (Paint mask) or clear it.';

function addResult(ctx: RunContext, type: string, call: Nb3Call, result: Nb3Result, from: LineageRef[], title: string): number {
  const { op } = call;
  const label = NB3_KIND_LABEL[op.kind];
  const meta: Record<string, unknown> = {
    model: result.model, nb3: op.kind, nodeType: type, cost: result.cost, tokens: result.tokens,
    ...(op.prompt ? { prompt: op.prompt } : {}),
    ...(call.perceive ? { perceive: call.perceive } : {}),
    ...(op.kind === 'upscale' ? { target: op.size } : {}),
    ...(call.mode ? { mode: call.mode } : {}),
  };
  const base = { paramsSnapshot: { ...ctx.node.params, __prompt: op.prompt ?? call.label }, from };

  if (op.kind === 'layers' && result.images.length > 1) {
    const [bg, ...fg] = result.images;
    const names = op.targets ?? [];
    ctx.addVersion({
      ...base,
      label: `${title} · ${result.images.length} layers`,
      image: bg.url,
      layers: fg.map((pic, i) => createLayer('image', { name: names[i] || `Layer ${i + 1}`, image: pic.url, x: 0, y: 0, w: 1, h: 1 })),
      meta: { ...meta, width: bg.width, height: bg.height, layerCount: result.images.length },
    });
    return 1;
  }
  const pics = result.images;
  if (!pics.length && result.svgUrl) {
    ctx.addVersion({ ...base, label: `${title} · ${label}`, image: result.svgUrl, layers: [], meta: { ...meta, svg: result.svgUrl } });
    return 1;
  }
  // Oldest first so the first returned picture ends on top of the deck.
  for (let i = pics.length - 1; i >= 0; i -= 1) {
    const pic = pics[i];
    const which = op.kind === 'cutout' ? op.targets?.[i] : undefined;
    ctx.addVersion({
      ...base,
      label: `${title} · ${which || call.label}${pics.length > 1 && !which ? ` ${i + 1}` : ''}`,
      image: pic.url,
      layers: [],
      meta: { ...meta, width: pic.width, height: pic.height, ...(which ? { object: which } : {}), ...(result.svgUrl && i === 0 ? { svg: result.svgUrl } : {}) },
    });
  }
  return pics.length;
}

export function makeNb3Runner(type: string, deps: Nb3RunnerDeps = defaultNb3Deps): NodeRunner {
  return async (ctx) => {
    const params = ctx.node.params ?? {};
    const pic = ctx.pictures.find((p) => p.port === 'image');
    const wiredMask = type === 'nb3-edit' ? ctx.pictures.find((p) => p.port === 'mask') : undefined;
    const painted = type === 'nb3-edit' ? maskStatus(params, pic) : 'none';
    const wantsMask = params.onlyMasked !== false;
    // A wired mask wins over the painted one; a stale painted mask blocks the run (no wasted spend).
    if (type === 'nb3-edit' && wantsMask && !wiredMask && painted === 'stale') throw new Error(STALE_MASK_ERROR);
    const hasMask = !!wiredMask || painted === 'ok';

    let width = pic?.width;
    let height = pic?.height;
    if (pic && !(width && height) && type === 'upscale' && modeOf(type, params) === 'enhance' && deps.measure) {
      const m = await deps.measure(pic.src).catch(() => null);
      if (m) { width = m.w; height = m.h; }
    }
    const legacyPrompt = type === 'color-grade' ? legacyColorGradePrompt(params, ctx.texts) : undefined;
    // R14 (CB-03): Edit "Character & expression" reads the wired bibles — names, identity lock, labelled refs.
    const cast = type === 'edit-character' ? castFrom(ctx.inputs, 'characters', { budget: NB3_MAX_REFS }) : EMPTY_CAST;
    const who = typeof params.who === 'string' ? params.who.trim() : '';
    const planParams = cast.members.length && (!who || who === 'the main character') ? { ...params, who: cast.names.join(' and ') } : params;
    const plan = planNb3Node(type, planParams, { hasPicture: !!pic, hasMask, wiredPrompt: ctx.texts.prompt, width, height, legacyPrompt });
    if (!plan.ok) throw new Error(plan.error);
    if (!ctx.apiKey) throw new Error('Add your Google API key in Settings → AI Provider first.');

    const from: LineageRef[] = [];
    if (pic) from.push({ nodeId: pic.nodeId, variantId: pic.variantId, port: 'image' });
    if (wiredMask) from.push({ nodeId: wiredMask.nodeId, variantId: wiredMask.variantId, port: 'mask' });
    for (const p of ctx.pictures) if (p.port !== 'image' && p.port !== 'mask') from.push({ nodeId: p.nodeId, variantId: p.variantId, port: p.port });
    const title = pic?.title ?? 'Picture';
    const castRefs = cast.refs.length ? await castRefBodies(cast, deps.toDataUrl) : [];
    const castText = [cast.text, castKeepSentence(cast)].filter(Boolean).join(' ');

    let made = 0;
    for (let i = 0; i < plan.calls.length; i += 1) {
      if (i > 0 && ctx.stopped()) break;
      ctx.progress(i / plan.calls.length);
      const planned = plan.calls[i];
      const call = castText && planned.op.prompt ? { ...planned, op: { ...planned.op, prompt: `${planned.op.prompt} ${castText}` } } : planned;
      let image: string | undefined;
      let mask: string | undefined;
      if (call.useMask && pic) {
        const maskSrc = wiredMask?.src ?? String(params[MASK_PARAMS.url]);
        const built = await deps.prepareMask(pic.src, maskSrc);
        if (!built) throw new Error('The mask is empty — paint the area to change, or untick "Only the painted area".');
        image = built.base;
        mask = built.mask;
      } else if (!call.noImage && pic) {
        image = await deps.toDataUrl(pic.src);
      }
      const result = await deps.call({ apiKey: ctx.apiKey, op: call.op, ...(image ? { image } : {}), ...(mask ? { mask } : {}), ...(castRefs.length ? { refs: castRefs } : {}) });
      made += addResult(ctx, type, call, result, from, title);
    }
    ctx.progress(1);
    if (!made) throw new Error('Stopped before any result.');
  };
}

for (const type of NB3_NODE_TYPES) registerRunner(type, makeNb3Runner(type));
