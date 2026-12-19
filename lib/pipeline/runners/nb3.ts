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
import { MASK_PARAMS, NB3_NODE_TYPES, maskStatus, planNb3Node, type Nb3Call, type Nb3Plan } from '@/lib/nb3/nodeOps';
import { legacyColorGradePrompt, modeOf } from '@/lib/nb3/editModes';
import { NB3_KIND_LABEL } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
import { BIBLE_NODE_TYPE, bibleFor, type BibleRequest, type LabelledRef } from '@/lib/bible';
import { estimateUsd } from '@/lib/nb3/estimate';
import { hashKey, onCardKeys, pictureIdentityOf, registerMadeLedger } from '@/lib/pipeline/madeLedger';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { portPicture } from '@/lib/pipeline/nodePorts';
import { wireText } from '@/lib/pipeline/promptVars';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { carriedVariants } from '@/lib/cut/pieceList';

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

// ── R19 P5 (lane LEDGER): per-item made ledger for the NB3 tools ─────────────────────────────────────────────────
// One ITEM = one /api/nb3/run call for one picture: key = hash of what is SENT (tool type, the picture's content
// identity, the mask when one is sent, the op body incl. the cast sentence, the cast reference pictures). Titles,
// names, positions and version ids are not in it. A folder batch ("all versions" upstream) = one shot per picture,
// the same `~k` rule as Generate/Resize for the same picture twice. Versions carry `meta.itemKey` + `meta.doneItems`;
// a run (or a resume after Stop, or a re-run with one changed picture) sends only the items not on the card. When
// EVERY item is already on the card the run is a deliberate Run again (the toolbar confirmed it): it re-makes all.

/** Executions the store runs once per picture of an "all versions" upstream (pipelineStore BATCHABLE_EXECUTIONS). */
const BATCHABLE = new Set(['banana-image', 'banana-image-edit', 'nb3']);

/** What one shot (one run of the card, one picture of a batch) reads — from ctx.inputs or from the graph. */
export interface Nb3Shot {
  pic?: { identity: string; variantId?: string; width?: number; height?: number };
  /** Identity of the picture wired into Mask (wins over the painted one). */
  wiredMask?: string;
  texts: Record<string, string>;
  inputs?: RunInput[];
}

export interface Nb3ShotPlan {
  plan: Nb3Plan;
  cast: Cast;
  /** One key per planned call (empty when the plan failed). */
  keys: string[];
  /** ≈ USD per planned call (estimatePlanUsd's terms). */
  usd: number[];
  /** The painted mask is for another picture (the run refuses, nothing is sent). */
  staleMask: boolean;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The picture identity a wire sends (a Sketch `composite` port sends its own picture). */
function wiredIdentity(v: NodeVariant | undefined, fromPort: string): string | undefined {
  if (!v) return undefined;
  const src = portPicture(v, fromPort);
  return src && src !== v.image ? pictureIdentityOf({ image: src }) : pictureIdentityOf(v);
}

/** A shot from the store's RunInputs (+ the texts it built). */
export function shotFromInputs(inputs: readonly RunInput[], texts: Record<string, string>): Nb3Shot {
  const shot: Nb3Shot = { texts, inputs: [...inputs] };
  for (const i of inputs) {
    const id = wiredIdentity(i.variant, i.edge.fromPort);
    if (!id) continue;
    if (i.port === 'image' && !shot.pic) {
      shot.pic = { identity: id, variantId: i.variant?.id, width: num(i.variant?.meta?.width), height: num(i.variant?.meta?.height) };
    } else if (i.port === 'mask' && !shot.wiredMask) shot.wiredMask = id;
  }
  return shot;
}

/** The plan + item keys of one shot. ONE function for the runner and the toolbar quote (`nb3Items`). */
export function nb3ShotPlan(type: string, params: Record<string, unknown>, shot: Nb3Shot): Nb3ShotPlan {
  const pic = shot.pic;
  const painted = type === 'nb3-edit' ? maskStatus(params, pic) : 'none';
  const staleMask = type === 'nb3-edit' && params.onlyMasked !== false && !shot.wiredMask && painted === 'stale';
  const hasMask = !!shot.wiredMask || painted === 'ok';
  const legacyPrompt = type === 'color-grade' ? legacyColorGradePrompt(params, shot.texts) : undefined;
  const cast = type === 'edit-character' ? castFrom(shot.inputs, 'characters', { budget: NB3_MAX_REFS }) : EMPTY_CAST;
  const who = typeof params.who === 'string' ? params.who.trim() : '';
  const planParams = cast.members.length && (!who || who === 'the main character') ? { ...params, who: cast.names.join(' and ') } : params;
  const plan = planNb3Node(type, planParams, { hasPicture: !!pic, hasMask, wiredPrompt: shot.texts.prompt, width: pic?.width, height: pic?.height, legacyPrompt });
  if (!plan.ok) return { plan, cast, keys: [], usd: [], staleMask };
  const castText = [cast.text, castKeepSentence(cast)].filter(Boolean).join(' ');
  const refs = cast.refs.slice(0, NB3_MAX_REFS).map((r) => [pictureIdentityOf({ image: r.url }) ?? r.url, r.label]);
  const maskId = shot.wiredMask ?? `paint:${String(params[MASK_PARAMS.url] ?? '')}`;
  const keys = plan.calls.map((c) => {
    const op = castText && c.op.prompt ? { ...c.op, prompt: `${c.op.prompt} ${castText}` } : c.op;
    return hashKey(JSON.stringify(['nb3', type, c.noImage ? null : pic?.identity ?? null, c.useMask ? maskId : null, op, refs]));
  });
  const usd = plan.calls.map((c) => estimateUsd(c.op.kind, c.op.size ?? '2K', c.outputs, c.op.thinking ?? 'medium', c.useMask));
  return { plan, cast, keys, usd, staleMask };
}

export interface Nb3Item { key: string; usd: number; shot: number; call: number }

export interface Nb3CardItems {
  /** The batch source ("all versions" upstream with > 1 picture), when the store loops over its pictures. */
  batchSourceId?: string;
  /** One entry per shot, in the store's batch order: the picked version id (batch) and its items. */
  shots: { variantId?: string; items: Nb3Item[]; error?: string }[];
  items: Nb3Item[];
}

const activeOf = (n: PipelineNode): NodeVariant | undefined => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];

/**
 * R19 P5: every item a Run of this NB3 card would send, built from the graph exactly as the store builds the runner's
 * inputs (batch loop over an "all versions" upstream, wired texts via `wireText`). Pure; the toolbar quote prices
 * `madeState(node, items).pending` with it (proposal SPEND) and the runner reads its keys.
 */
export function nb3Items(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): Nb3CardItems {
  const incoming = edges.filter((e) => e.to === node.id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const def = PIPELINE_NODE_DEFS[node.type];
  const batchSrc = def && BATCHABLE.has(def.execution)
    ? incoming.map((e) => byId.get(e.from)).find((n): n is PipelineNode => !!n && !!n.outputAll && carriedVariants(n).filter((v) => v.image).length > 1)
    : undefined;
  const picks: (string | undefined)[] = batchSrc ? carriedVariants(batchSrc).filter((v) => v.image).map((v) => v.id) : [undefined];
  const seen = new Map<string, number>();
  const shots: Nb3CardItems['shots'] = [];
  const items: Nb3Item[] = [];
  picks.forEach((pick, s) => {
    const inputs: RunInput[] = [];
    const texts: Record<string, string> = {};
    for (const e of incoming) {
      const src = byId.get(e.from);
      if (!src) continue;
      const v = (pick && batchSrc && src.id === batchSrc.id ? carriedVariants(src).find((x) => x.id === pick) : undefined) ?? activeOf(src);
      const carriesAll = PIPELINE_NODE_DEFS[src.type]?.execution === 'import' || !!src.outputAll;
      inputs.push({ edge: e, port: e.toPort, type: e.type, source: src, variant: v, variants: carriesAll && !(pick && batchSrc && src.id === batchSrc.id) ? carriedVariants(src) : v ? [v] : [] });
      const wired = wireText(src, v, nodes, edges);
      if (wired) texts[e.toPort] = (texts[e.toPort] ? `${texts[e.toPort]}\n` : '') + wired;
    }
    const sp = nb3ShotPlan(node.type, node.params ?? {}, shotFromInputs(inputs, texts));
    const shotItems = sp.keys.map((base, call) => {
      const k = (seen.get(base) ?? 0) + 1;
      seen.set(base, k);
      return { key: k === 1 ? base : `${base}~${k}`, usd: sp.usd[call], shot: s, call };
    });
    shots.push({ variantId: pick, items: shotItems, ...(sp.plan.ok ? {} : { error: sp.plan.error }) });
    items.push(...shotItems);
  });
  return { batchSourceId: batchSrc?.id, shots, items };
}

/**
 * Per card: is the current batch a deliberate re-make (every item was on the card when it started)? Decided once at the
 * batch's FIRST shot (the store's loop always starts there) so a resume stays a resume while it fills the card.
 */
const REMAKE = new Map<string, boolean>();

export const STALE_MASK_ERROR = 'Mask is for a different picture — repaint it (Paint mask) or clear it.';

function addResult(ctx: RunContext, type: string, call: Nb3Call, result: Nb3Result, from: LineageRef[], title: string, keyed: Record<string, unknown> = {}): number {
  const { op } = call;
  const label = NB3_KIND_LABEL[op.kind];
  const meta: Record<string, unknown> = {
    model: result.model, nb3: op.kind, nodeType: type, cost: result.cost, tokens: result.tokens,
    ...(op.prompt ? { prompt: op.prompt } : {}),
    ...(call.perceive ? { perceive: call.perceive } : {}),
    ...(op.kind === 'upscale' ? { target: op.size } : {}),
    ...(call.mode ? { mode: call.mode } : {}),
    // R19 P5: the item this call made + every item of the card made so far (resume pays only what is missing).
    ...keyed,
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
  registerMadeLedger(type);
  return async (ctx) => {
    const params = ctx.node.params ?? {};
    const pic = ctx.pictures.find((p) => p.port === 'image');
    const wiredMask = type === 'nb3-edit' ? ctx.pictures.find((p) => p.port === 'mask') : undefined;
    // R19 P5: the shot this run reads — picture identities from the store's inputs (as the quote reads them), else
    // from the picture itself; what is wired at all stays exactly what the runner was handed (ctx.pictures).
    const local = ctx.inputs?.length ? shotFromInputs(ctx.inputs, ctx.texts) : null;
    const shot: Nb3Shot = {
      texts: ctx.texts,
      inputs: ctx.inputs,
      ...(pic ? { pic: { identity: local?.pic?.identity ?? pictureIdentityOf(undefined, pic.src) ?? pic.variantId, variantId: pic.variantId, width: pic.width, height: pic.height } } : {}),
      ...(wiredMask ? { wiredMask: local?.wiredMask ?? pictureIdentityOf(undefined, wiredMask.src) ?? wiredMask.variantId } : {}),
    };
    const keyed = nb3ShotPlan(type, params, shot);
    // A wired mask wins over the painted one; a stale painted mask blocks the run (no wasted spend).
    if (keyed.staleMask) throw new Error(STALE_MASK_ERROR);

    let width = pic?.width;
    let height = pic?.height;
    if (pic && !(width && height) && type === 'upscale' && modeOf(type, params) === 'enhance' && deps.measure) {
      const m = await deps.measure(pic.src).catch(() => null);
      if (m) { width = m.w; height = m.h; }
    }
    const { cast } = keyed;
    // Same plan as the key's, re-made only when a measured size changes what is sent (W9 "enhance detail").
    const plan = width === pic?.width && height === pic?.height ? keyed.plan : nb3ShotPlan(type, params, { ...shot, ...(shot.pic ? { pic: { ...shot.pic, width, height } } : {}) }).plan;
    if (!plan.ok) throw new Error(plan.error);
    if (!ctx.apiKey) throw new Error('Add your Google API key in Settings → AI Provider first.');

    // R19 P5: which calls are already made (on the card) — sent again only on a deliberate Run again (all made).
    const on = onCardKeys(ctx.node.variants ?? []);
    let keys = keyed.keys;
    let doneItems: string[];
    let remake: boolean;
    const graph = ctx.graph;
    const card = graph ? nb3Items(graph.nodes.find((n) => n.id === ctx.node.id) ?? ctx.node, graph.nodes, graph.edges) : null;
    const pickId = card?.batchSourceId ? ctx.inputs?.find((i) => i.source.id === card.batchSourceId)?.variant?.id : undefined;
    const at = card ? (card.batchSourceId ? card.shots.findIndex((s) => s.variantId === pickId) : 0) : -1;
    if (card && at >= 0 && card.shots[at].items.length === keys.length
      && card.shots[at].items.every((it, i) => it.key === keys[i] || it.key.startsWith(`${keys[i]}~`))) {
      keys = card.shots[at].items.map((it) => it.key);
      if (at === 0 || !REMAKE.has(ctx.node.id)) REMAKE.set(ctx.node.id, card.items.every((it) => on.has(it.key)));
      remake = REMAKE.get(ctx.node.id)!;
      doneItems = card.items.filter((it) => on.has(it.key)).map((it) => it.key);
    } else {
      remake = keys.every((k) => on.has(k));
      doneItems = keys.filter((k) => on.has(k));
    }

    const from: LineageRef[] = [];
    if (pic) from.push({ nodeId: pic.nodeId, variantId: pic.variantId, port: 'image' });
    if (wiredMask) from.push({ nodeId: wiredMask.nodeId, variantId: wiredMask.variantId, port: 'mask' });
    for (const p of ctx.pictures) if (p.port !== 'image' && p.port !== 'mask') from.push({ nodeId: p.nodeId, variantId: p.variantId, port: p.port });
    const title = pic?.title ?? 'Picture';
    const todo = plan.calls.map((_, i) => remake || !keys[i] || !on.has(keys[i]));
    const castRefs = cast.refs.length && todo.some(Boolean) ? await castRefBodies(cast, deps.toDataUrl) : [];
    const castText = [cast.text, castKeepSentence(cast)].filter(Boolean).join(' ');

    let made = 0;
    let sent = 0;
    for (let i = 0; i < plan.calls.length; i += 1) {
      if (!todo[i]) continue; // made and still on the card: 0 calls
      if (sent > 0 && ctx.stopped()) break;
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
      sent += 1;
      const result = await deps.call({ apiKey: ctx.apiKey, op: call.op, ...(image ? { image } : {}), ...(mask ? { mask } : {}), ...(castRefs.length ? { refs: castRefs } : {}) });
      const key = keys[i];
      if (key && !doneItems.includes(key)) doneItems.push(key);
      made += addResult(ctx, type, call, result, from, title, key ? { itemKey: key, doneItems: [...doneItems] } : {});
    }
    ctx.progress(1);
    // R19 P5: every call of this picture was already made (a resume skipping a done picture) — nothing to do, no error.
    if (!made && sent === 0 && todo.some((t) => !t)) return;
    if (!made) throw new Error('Stopped before any result.');
  };
}

for (const type of NB3_NODE_TYPES) registerRunner(type, makeNb3Runner(type));
