// R14 lane CORE — Character Sheet runner (BUG-1/4/5, CB-01/02/03). Replaces the generic banana branch for
// `character-sheet-gen`: the prompt is the wired Character's bible compiled for the sheet's layout (identity once,
// fixed phrase order, no empty slots), the style is the wired Style DNA compiled LIVE (negatives in the request's
// `negative` channel, no contradicting default style), and EVERY bible reference goes along (hero master first, up to
// the model cap) labelled \"Reference n — {name} {tag}\", then the face ref and the style pictures.
// Pure planning is exported (`sheetPlan`) so tests and the SHEET+STYLE lane read the exact request without spend.
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { pictureForGenerator } from '@/lib/pipeline/layers';
import { normalizeAspectRatio } from '@/lib/pipeline/bananaModels';
import { apiErrorFrom } from '@/lib/pipeline/runState';
import {
  BIBLE_NODE_TYPE, bibleFor, fromLegacy, heroKeyOf, negativeText, refCap, refsLine, styleFromNode, styleRefsOf,
  STYLE_DNA_TYPE, withBible, type BibleRequest, type CompiledStyle, type Intensity,
} from '@/lib/bible';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export const CHARACTER_SHEET_TYPE = 'character-sheet-gen';

/** Sheet layout → what the bible is asked for (view/lens) + the layout sentence (last phrase). */
export const SHEET_LAYOUTS: Record<string, { request: BibleRequest; layout: string }> = {
  turnaround: { request: { view: 'front', lens: 'ortho' }, layout: 'Layout: turnaround board — front, three-quarter, side profile and back views of the same character on one baseline at the same scale' },
  expressions: { request: { view: 'front', lens: 85 }, layout: 'Layout: 3×3 grid of facial expressions of the same face, head and shoulders' },
  poses: { request: {}, layout: 'Layout: action pose sheet — several full-body poses of the same character' },
  closeup: { request: { view: 'front', lens: 85 }, layout: 'Layout: portrait close-up, head and shoulders' },
  'full-outfits': { request: { view: 'front', lens: 'ortho' }, layout: 'Layout: outfit variations — one full-body figure per look, same pose' },
};

const INTENSITY: Record<string, Intensity> = { subtle: 1, moderate: 2, strong: 3, extreme: 3 };
const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

export interface SheetPicture { url: string; label: string; role: 'bible' | 'face' | 'style'; refId?: string; nodeId?: string; variantId?: string }
export interface SheetPlan { prompt: string; negative: string; pictures: SheetPicture[]; heroKey: string; characterId?: string; warnings: string[] }

/** Where a Sheet's style comes from: the wired Style DNA, a wired style text, or the Sheet's own Art style. */
export type SheetStyleSource = 'style-dna' | 'wired-text' | 'own';

/**
 * R14 FIX STUDIO (ADVOCATE-14): the ONE style decision of a Sheet, shared by the run (sheetPlan) and the inspector
 * (\"Style from Style DNA: …\"), so the panel can never show a style the request does not send. Wired Style DNA
 * compiled live; a plain style text as is; else the sheet's OWN art style only (no default \"cinematic\" next to a
 * wired style — BUG-4).
 */
export function sheetStyle(params: Record<string, unknown> | undefined, wiredStyle: Pick<PipelineNode, 'type' | 'params'> | string | undefined): { style: CompiledStyle; source: SheetStyleSource } {
  const p = params ?? {};
  if (typeof wiredStyle === 'object' && wiredStyle.type === STYLE_DNA_TYPE) return { style: styleFromNode(wiredStyle), source: 'style-dna' };
  if (typeof wiredStyle === 'string' && wiredStyle.trim()) return { style: { positive: wiredStyle.trim(), negatives: [], key: wiredStyle.trim() }, source: 'wired-text' };
  return { style: { positive: str(p.artStyle) ? `Style: ${str(p.artStyle).replace(/-/g, ' ')}.` : '', negatives: [], key: '' }, source: 'own' };
}

/**
 * The exact request a Sheet run sends (pure). `character` = the wired Character card (else the Sheet's own
 * \"Name/Appearance (if no input)\" fields), `style` = the wired Style DNA card or a style text, `face` = the wired face ref.
 */
export function sheetPlan(sheet: Pick<PipelineNode, 'params'>, wired: {
  character?: Pick<PipelineNode, 'params' | 'title' | 'type'>;
  style?: Pick<PipelineNode, 'type' | 'params' | 'id'> | string;
  face?: { url: string; title: string; nodeId?: string; variantId?: string };
  graph?: { nodes: PipelineNode[]; edges: PipelineEdge[] };
}): SheetPlan {
  const p = sheet.params ?? {};
  const warnings: string[] = [];
  const shape = SHEET_LAYOUTS[str(p.layout)] ?? SHEET_LAYOUTS.turnaround;
  const pose = str(p.pose);
  const emotion = str(p.emotion);
  const request: BibleRequest = {
    ...shape.request,
    ...(emotion && (emotion !== 'neutral' || str(p.layout) !== 'expressions') ? { expression: { id: emotion, intensity: INTENSITY[str(p.emotionIntensity)] ?? 2 } } : {}),
    layout: `${shape.layout}${pose ? `. Pose: ${pose}` : ''}. Neutral background, consistent identity across views`,
    model: str(p.model) || undefined,
  };
  const { style } = sheetStyle(p, wired.style);
  const styleNode = typeof wired.style === 'object' ? wired.style : undefined;
  const subject = wired.character && wired.character.type === BIBLE_NODE_TYPE
    ? wired.character
    : withBible({ params: {}, title: '' }, fromLegacy({ name: p.name, appearance: p.appearance }));
  const styleRefs = styleNode && wired.graph ? styleRefsOf(styleNode.id, wired.graph.nodes, wired.graph.edges) : [];
  const cap = refCap(request.model);
  const reserved = (wired.face ? 1 : 0) + Math.min(styleRefs.length, 2);
  const out = bibleFor(subject, { ...request, budget: Math.max(1, cap - reserved) }, { style });
  if (!out.name && !out.refs.length) warnings.push('No character wired and no name — the sheet will invent one.');
  // R14 SHEET+STYLE: say what the model will NOT get (hero order, references over the model's cap).
  if (out.bible.refs.length > 1 && !out.bible.heroRefId) warnings.push('No hero master approved — references are sent in import order. Approve one in the Character bible.');
  const sent = new Set(out.refs.map((r) => r.refId));
  const userLeft = out.bible.refs.filter((r) => r.source !== 'board' && !sent.has(r.id)).length;
  if (userLeft) warnings.push(`${out.refs.length} of ${out.bible.refs.length} references sent (this model takes ${cap}) — ${userLeft} of your pictures left out.`);
  const pictures: SheetPicture[] = out.refs.map((r) => ({ url: r.url, label: r.label, role: 'bible', refId: r.refId }));
  let n = pictures.length;
  if (wired.face && pictures.length < cap && !pictures.some((x) => x.url === wired.face!.url)) {
    pictures.push({ url: wired.face.url, label: `Reference ${++n} — ${out.name || 'the character'} face reference (${wired.face.title})`, role: 'face', nodeId: wired.face.nodeId, variantId: wired.face.variantId });
  }
  for (const s of styleRefs) {
    if (pictures.length >= cap) break;
    pictures.push({ url: s.url, label: `Reference ${++n} — style reference (${s.title}): borrow palette and texture only`, role: 'style', nodeId: s.nodeId, variantId: s.variantId });
  }
  const refsSentence = refsLine(pictures);
  const prompt = [refsSentence, 'Character reference sheet.', out.prompt].filter(Boolean).join(' ');
  return { prompt, negative: negativeText(out.negatives), pictures, heroKey: heroKeyOf(out.bible), warnings };
}

/** The sheet's wires read from a RunContext (first Character, first style, first face ref). */
export function sheetWires(ctx: Pick<RunContext, 'inputs' | 'pictures' | 'texts' | 'graph'>) {
  const inputs = ctx.inputs ?? [];
  const character = inputs.find((i) => i.port === 'character')?.source;
  const styleIn = inputs.find((i) => i.port === 'style');
  const facePic = ctx.pictures.find((p) => p.port === 'ref');
  return {
    character,
    style: styleIn?.source.type === STYLE_DNA_TYPE ? styleIn.source : ctx.texts.style,
    face: facePic ? { url: facePic.src, title: facePic.title, nodeId: facePic.nodeId, variantId: facePic.variantId } : undefined,
    graph: ctx.graph,
    extraCharacters: inputs.filter((i) => i.port === 'character').length - 1,
  };
}

/** R14 parent: the same wires read from the graph (Run all quote) — first Character, style, face ref. Pure. */
export function sheetWiresFromGraph(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]) {
  const into = edges.filter((e) => e.to === node.id);
  const source = (port: string) => nodes.find((n) => n.id === into.find((e) => e.toPort === port)?.from);
  const styleNode = source('style');
  const faceNode = source('ref');
  const face = faceNode?.variants.find((v) => v.image);
  return {
    character: source('character'),
    style: styleNode?.type === STYLE_DNA_TYPE ? styleNode : (styleNode?.variants[0]?.text ?? undefined),
    face: face?.image ? { url: face.image, title: faceNode!.title, nodeId: faceNode!.id, variantId: face.id } : undefined,
    graph: { nodes, edges },
  };
}

registerRunner(CHARACTER_SHEET_TYPE, async (ctx) => {
  const node = ctx.node;
  const wires = sheetWires(ctx);
  const plan = sheetPlan(node, wires);
  if (wires.extraCharacters > 0) ctx.warn?.(`A sheet shows one character — only ${wires.character?.title ?? 'the first'} was used.`);
  for (const w of plan.warnings) ctx.warn?.(w);
  const images: string[] = [];
  for (const pic of plan.pictures) {
    const data = pic.url.startsWith('data:') ? pic.url : await pictureForGenerator({ id: pic.refId ?? pic.url, label: pic.label, createdAt: 0, image: pic.url } as NodeVariant);
    if (data) images.push(data);
  }
  const count = Math.max(1, Math.min(6, Number(node.params.variantCount ?? 1)));
  const seedParam = Number(node.params.seed ?? -1);
  const from = [
    ...(wires.character ? [{ nodeId: wires.character.id, variantId: wires.character.variants[0]?.id ?? '', port: 'character' }] : []),
    ...plan.pictures.filter((x) => x.nodeId && x.variantId).map((x) => ({ nodeId: x.nodeId!, variantId: x.variantId!, port: x.role === 'face' ? 'ref' : 'style' })),
  ];
  for (let i = 0; i < count; i += 1) {
    if (ctx.stopped()) break;
    const seed = seedParam >= 0 ? seedParam + i : Math.floor(Math.random() * 1e9);
    const resp = await fetch('/api/pipeline/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'image', prompt: plan.prompt, ...(plan.negative ? { negative: plan.negative } : {}), images,
        model: typeof node.params.model === 'string' && node.params.model.trim() ? node.params.model.trim() : undefined,
        aspectRatio: normalizeAspectRatio(node.params.aspectRatio),
        imageSize: typeof node.params.imageSize === 'string' ? node.params.imageSize : undefined,
        apiKey: ctx.apiKey,
      }),
    });
    const data = await resp.json().catch(() => ({})) as { dataUrl?: string; text?: string; model?: string; imageSize?: string; error?: string };
    if (!resp.ok) throw apiErrorFrom('/api/pipeline/generate', resp.status, data);
    ctx.addVersion({
      label: `v${node.variants.length + i + 1}`,
      image: data.dataUrl, text: data.text, seed,
      paramsSnapshot: { ...node.params, __prompt: plan.prompt, ...(plan.negative ? { __negative: plan.negative } : {}) },
      meta: { model: data.model, ...(data.imageSize ? { imageSize: data.imageSize } : {}), heroKey: plan.heroKey, bibleRefs: plan.pictures.filter((x) => x.refId).map((x) => x.refId) },
      from,
    });
    ctx.progress((i + 1) / count);
  }
});
