// R14 lane CORE — Character Sheet runner (BUG-1/4/5, CB-01/02/03). Replaces the generic banana branch for
// `character-sheet-gen`: the prompt is the wired Character's bible compiled for the sheet's layout (identity once,
// fixed phrase order, no empty slots), the style is the wired Style DNA compiled LIVE (negatives in the request's
// `negative` channel, no contradicting default style), and EVERY bible reference goes along (hero master first, up to
// the model cap) labelled \"Reference n — {name} {tag}\", then the face ref and the style pictures.
// Pure planning is exported (`sheetPlan`) so tests and the SHEET+STYLE lane read the exact request without spend.
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { pictureForGenerator } from '@/lib/pipeline/layers';
import { normalizeAspectRatio } from '@/lib/pipeline/bananaModels';
import { answeredBy, apiErrorFrom, cardModel, type CardModel } from '@/lib/pipeline/runState';
import { checkSaveFolder } from '@/lib/files/saveFolder';
import { finalStem, hasVersionToken, nextVersion, outputFormat, renderOutputStem, withVersion, type OutputFormat } from '@/lib/files/outputName';
import { checkSaveTarget, needsSaveCheck, savedPictureUrl, saveOutputFile, type SavedOutput } from '@/lib/files/saveClient';
import { useUserStore } from '@/stores/userStore';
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
export interface SheetPlan { prompt: string; negative: string; pictures: SheetPicture[]; heroKey: string; characterId?: string; warnings: string[]; /** R15: the character name the sheet shows ('' = none). */ name: string }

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
  return { prompt, negative: negativeText(out.negatives), pictures, heroKey: heroKeyOf(out.bible), warnings, name: out.name ?? '' };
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

// ── R15 SH-1: the fields a Sheet run reads, in run order ─────────────────────

/** One field the Sheet panel shows, in the order the run uses it. `section` = the panel heading. */
export interface SheetField { id: string; section: 'Character' | 'Sheet' | 'Style' | 'Picture' }

/**
 * Exactly the params the run reads (sheetPlan + the request body), in run order: the person (only when no Character
 * is wired), the layout and pose, the expression (not on a neutral expressions grid), the art style (only when no
 * style is wired), then picture shape/quality and how many. Seed is not listed: /api/pipeline/generate does not
 * take one, so the field would promise something the run never sends. Pure.
 */
export function sheetFields(params: Record<string, unknown> | undefined, wired: { character?: boolean; style?: boolean }): SheetField[] {
  const p = params ?? {};
  const out: SheetField[] = [];
  if (!wired.character) out.push({ id: 'name', section: 'Character' }, { id: 'appearance', section: 'Character' });
  out.push({ id: 'layout', section: 'Sheet' }, { id: 'pose', section: 'Sheet' }, { id: 'emotion', section: 'Sheet' });
  const layout = str(p.layout) || 'turnaround';
  const emotion = str(p.emotion) || 'neutral';
  // sheetPlan sends the intensity only with an expression (a neutral expressions grid sends none).
  if (!(emotion === 'neutral' && layout === 'expressions')) out.push({ id: 'emotionIntensity', section: 'Sheet' });
  if (!wired.style) out.push({ id: 'artStyle', section: 'Style' });
  out.push({ id: 'aspectRatio', section: 'Picture' }, { id: 'imageSize', section: 'Picture' }, { id: 'variantCount', section: 'Picture' });
  return out;
}

// ── R15 SH-1/D6: one model name (card subtitle + panel) ──────────────────────

/**
 * The model line of a Sheet: the model it asks for, or — when the newest version came from the server's fallback —
 * \"Nano Banana 3 (fallback — the card asks for Nano Banana 2)\". Same functions (cardModel / answeredBy) and the
 * same wording as the card's run line, so the panel and the card can never name two models.
 */
export function sheetModelText(node: Pick<PipelineNode, 'type' | 'params' | 'variants'>): { model?: CardModel; shown?: CardModel; fallback: boolean; text: string } {
  const model = cardModel(node);
  const answered = answeredBy(node, model);
  const shown = answered ?? model;
  const text = shown ? `${shown.short}${answered ? ` (fallback — the card asks for ${model?.short})` : ''}` : 'Nano Banana 2';
  return { model, shown, fallback: !!answered, text };
}

// ── R15 SH-3: Save to (name template + folder), through the Generate save path ─

/** Default file name: \"Mara-Voss_sheet_v1.png\", then _v2… (`{v}` = next free version in the folder). */
export const SHEET_NAME_TEMPLATE = '{name}_sheet_v{v}';
export type SheetSaveTo = 'project' | 'folder';
export interface SheetSave { nameTemplate: string; saveTo: SheetSaveTo; folder: string; format: OutputFormat }

/**
 * Save settings of a Sheet. Panel-owned params (the Sheet def has no Save fields yet — proposal in
 * artifacts/r15-character-flow/sheet/proposals.md); missing values take these defaults.
 */
export function sheetSaveOf(params: Record<string, unknown> | undefined): SheetSave {
  const p = params ?? {};
  const tpl = typeof p.nameTemplate === 'string' && p.nameTemplate.trim() ? p.nameTemplate.trim() : SHEET_NAME_TEMPLATE;
  return {
    nameTemplate: tpl,
    saveTo: p.saveTo === 'folder' ? 'folder' : 'project',
    folder: typeof p.folder === 'string' ? p.folder : '',
    format: p.format === undefined ? 'png' : outputFormat(p.format),
  };
}

/** The folder problem BEFORE any paid call (same rules as Generate and the server), or null. */
export function sheetSaveProblem(params: Record<string, unknown> | undefined): string | null {
  const s = sheetSaveOf(params);
  return checkSaveFolder({ saveTo: s.saveTo, folder: s.folder });
}

/** The stem sent to save-output (keeps `{v}` for the server). `name` = the character name, else the card title. */
export function sheetStem(params: Record<string, unknown> | undefined, t: { project?: string; node?: string; name?: string; n: number; now?: Date }): string {
  const s = sheetSaveOf(params);
  return finalStem(renderOutputStem(s.nameTemplate, { project: t.project, node: t.node, name: t.name, n: t.n, now: t.now }), s.saveTo, undefined);
}

/** Preview of the next file name (`{v}` guessed from the names this card already saved; the server decides). */
export function sheetNextName(node: Pick<PipelineNode, 'params' | 'title' | 'variants'>, t: { project?: string; name?: string; now?: Date }): string {
  const s = sheetSaveOf(node.params);
  const stem = sheetStem(node.params, { ...t, node: node.title, n: 1 });
  const names = node.variants.map((v) => (typeof v.meta?.name === 'string' ? v.meta.name : '')).filter(Boolean);
  return `${hasVersionToken(stem) ? withVersion(stem, nextVersion(stem, names)) : stem}.${s.format}`;
}

/** Where the files land, in words. */
export function sheetFolderLabel(params: Record<string, unknown> | undefined, project?: string): string {
  const s = sheetSaveOf(params);
  return s.saveTo === 'folder' ? (s.folder.trim() || 'the folder you choose') : `${project || 'Project'}/Generated`;
}

registerRunner(CHARACTER_SHEET_TYPE, async (ctx) => {
  const node = ctx.node;
  const wires = sheetWires(ctx);
  const plan = sheetPlan(node, wires);
  // R15 SH-3: the folder is checked BEFORE any paid call (the server would refuse the file after the model was paid).
  const folderProblem = sheetSaveProblem(node.params);
  if (folderProblem) throw new Error(`Not run: ${folderProblem}`);
  const save = sheetSaveOf(node.params);
  const project = useUserStore.getState().currentProject;
  // R15 FIX BRK-08: the SERVER's folder rules too (owner-only folders) — asked before the first paid call, so a
  // session that may not write there pays nothing. Project-library saves need no question (always allowed).
  if (needsSaveCheck(save.saveTo)) {
    try {
      await checkSaveTarget({ saveTo: save.saveTo, folder: save.folder, projectId: project?.id });
    } catch (err) {
      throw new Error(`Not run: ${err instanceof Error ? err.message : String(err)} — nothing was sent to the model.`);
    }
  }
  const characterName = plan.name || (wires.character?.title ?? '') || str(node.params.name) || node.title;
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
    // R15 SH-3 / D10: save through the Generate path (name template + folder, never overwrites, `{v}` resolved by
    // the server). A refused save keeps the paid picture on the card and stops the batch (the next runs would be
    // paid for files that cannot be written).
    let saved: SavedOutput | null = null;
    let saveError = '';
    if (data.dataUrl) {
      try {
        saved = await saveOutputFile({
          kind: 'image', data: data.dataUrl, format: save.format, saveTo: save.saveTo,
          stem: sheetStem(node.params, { project: project?.name, node: node.title, name: characterName, n: node.variants.length + i + 1 }),
          ...(save.saveTo === 'folder' ? { folder: save.folder } : {}), projectId: project?.id,
        });
      } catch (err) {
        saveError = err instanceof Error ? err.message : String(err);
      }
    }
    ctx.addVersion({
      label: saved?.fileName ?? `v${node.variants.length + i + 1}`,
      // R15 FIX ADV-02: an other-folder save is shown from that file (never the inline thumb → no library copy).
      image: saved ? (savedPictureUrl(saved) ?? data.dataUrl) : data.dataUrl, text: data.text, seed,
      paramsSnapshot: { ...node.params, __prompt: plan.prompt, ...(plan.negative ? { __negative: plan.negative } : {}) },
      meta: {
        model: data.model, ...(data.imageSize ? { imageSize: data.imageSize } : {}), heroKey: plan.heroKey, bibleRefs: plan.pictures.filter((x) => x.refId).map((x) => x.refId),
        ...(saved ? { name: saved.fileName, outputPath: saved.outputPath, folder: saved.folder, url: saved.url, width: saved.width, height: saved.height, generated: true } : {}),
      },
      from,
    });
    ctx.progress((i + 1) / count);
    if (data.dataUrl && !saved) {
      const left = count - i - 1;
      ctx.warn?.(`Not saved: ${saveError || 'the file could not be written'} — the picture stays on this card only. Fix Save to and run again${left ? ` (${left} more not run, nothing sent)` : ''}.`);
      break;
    }
  }
}, {
  // R15 SH-3: a bad Save to folder blocks the card in the Run quote (nothing is sent).
  blocker: (node) => sheetSaveProblem(node.params) ?? undefined,
});
