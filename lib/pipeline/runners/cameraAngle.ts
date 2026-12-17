// Runner for the Camera Angle node (D6 / U9) — OWNER: W7 lane `camera`.
//
// One Nano Banana 3 `edit` call per angle (no mask, thinking high), each result a
// new version of THIS node with `meta.camera = shot` and `meta.from` = every picture
// actually sent (source, chained angles, wired refs).
//   chain    — sequential; angle k also sends angles 1…k−1 of this run as labelled refs
//              (budget: wired refs first, then the most recent angles, ≤ 12 refs).
//   parallel — each angle from the original only, 2 calls in flight.
// `ctx.stopped()` is checked before every paid call; a failure stops the run,
// keeps the finished angles and throws (the store marks the node error).
import { registerRunner, type LineageRef, type RunContext, type RunInput, type UpstreamPicture } from '@/lib/pipeline/runners';
import { callNb3 } from '@/lib/nb3/client';
import { closestAspectRatio, NB3_ASPECT_RATIOS } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
import { asDataUrl } from '@/lib/pipeline/layers';
import { readShots, shotLabel, type CameraShot } from '@/lib/camera/shots';
import { buildReanglePrompt } from '@/lib/camera/prompt';
import { estimateRunUsd, readConsistency, readSize, refBudget } from '@/lib/camera/plan';
import { CAMERA_ANGLE_TYPE } from '@/lib/pipeline/nodes/cameraAngle';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { castFrom, castKeepSentence, NB3_MAX_REFS } from './nb3';

export interface CameraRunDeps {
  callNb3: typeof callNb3;
  asDataUrl: (src: string) => Promise<string>;
  /** Parallel mode: calls in flight. */
  concurrency?: number;
}

interface DoneAngle { index: number; shot: CameraShot; src: string; variantId: string; label: string }

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Aspect param → an NB3 ratio, or undefined (model keeps the source's). */
export function resolveAspect(param: unknown, source?: UpstreamPicture): string | undefined {
  if (typeof param === 'string' && (NB3_ASPECT_RATIOS as readonly string[]).includes(param)) return param;
  if (source?.width && source?.height) return closestAspectRatio(source.width, source.height);
  return undefined;
}

/** A reference sent after the chained angles: a wired subject picture or a Character Bible reference. */
interface SubjectRef { src: string; label: string; nodeId: string; variantId: string; port: string }

/** Bible references a Camera Angle run sends: at most 8, leaving the chained angles room in Banana 3's 12. */
export const cameraCastBudget = (wiredRefs: number) => Math.max(0, Math.min(8, NB3_MAX_REFS - wiredRefs));

/** Short ref label (≤ 120 chars: validateOp). */
const refLabel = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 110);

export async function runCameraAngle(ctx: RunContext, deps: CameraRunDeps = { callNb3, asDataUrl }): Promise<void> {
  const { node } = ctx;
  const source = ctx.pictures.find((p) => p.port === 'image');
  if (!source) throw new Error('Wire a picture into Image first.');
  if (!ctx.apiKey) throw new Error('Google API key required — add it in Settings → AI Provider.');
  const shots = readShots(node.params.angles);
  if (shots.length === 0) throw new Error('Add at least one angle (preset chip or the orbit).');

  const p = node.params;
  const consistency = readConsistency(p.consistency);
  const size = readSize(p.size);
  const aspectRatio = resolveAspect(p.aspect, source);
  const subjectRefs = ctx.pictures.filter((pic) => pic.port === 'refs');
  // R14 (CB-03): wired Character Bibles send their labelled references (after the wired subject refs) + their phrases.
  const cast = castFrom(ctx.inputs, 'character', { budget: cameraCastBudget(subjectRefs.length) });
  const character = cast.members.length ? cast.names.join(' and ') : ctx.texts.character ?? '';
  const castText = [cast.text, castKeepSentence(cast)].filter(Boolean).join(' ');
  const runId = `cam-run-${Date.now().toString(36)}`;
  const sourceData = await deps.asDataUrl(source.src);
  const subjectData: SubjectRef[] = [
    ...await Promise.all(subjectRefs.map(async (r) => ({
      src: await deps.asDataUrl(r.src), label: `reference: ${r.title}`, nodeId: r.nodeId, variantId: r.variantId, port: 'refs',
    }))),
    ...await Promise.all(cast.refs.map(async (r) => ({ src: await deps.asDataUrl(r.url), label: r.label, nodeId: r.nodeId, variantId: r.variantId, port: 'character' }))),
  ];
  const sourceRef: LineageRef = { nodeId: source.nodeId, variantId: source.variantId, port: 'image' };

  const done: DoneAngle[] = [];
  const total = shots.length;
  ctx.progress(0);

  const runOne = async (index: number, earlier: DoneAngle[]): Promise<DoneAngle | null> => {
    if (ctx.stopped()) return null;
    const shot = shots[index];
    const budget = refBudget(consistency === 'chain' ? earlier : [], subjectData);
    const refs = [
      ...budget.angles.map((a) => ({ src: a.src, label: refLabel(`angle ${a.index + 1}: ${a.shot.label}`) })),
      ...budget.subjects.map((s) => ({ src: s.src, label: refLabel(s.label) })),
    ];
    const reangle = buildReanglePrompt({
      shot, k: index + 1, chainedRefs: budget.angles.length, subjectRefs: budget.subjects.length,
      subject: str(p.subject), otsFrom: str(p.otsFrom), reveal: str(p.reveal), lightLock: p.lightLock !== false, character,
    });
    const prompt = castText ? `${reangle} ${castText}` : reangle;
    let result: Nb3Result;
    try {
      result = await deps.callNb3({
        apiKey: ctx.apiKey,
        op: { kind: 'edit', prompt, size, thinking: 'high', ...(aspectRatio ? { aspectRatio } : {}) },
        image: sourceData,
        ...(refs.length ? { refs } : {}),
      });
    } catch (err) {
      throw new Error(`Angle ${index + 1} (${shot.label}) failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    const picture = result.images?.[0];
    if (!picture?.url) throw new Error(`Angle ${index + 1} (${shot.label}): Nano Banana 3 returned no picture.`);
    const label = shotLabel(shot, index);
    const from: LineageRef[] = [
      sourceRef,
      ...budget.angles.map((a) => ({ nodeId: node.id, variantId: a.variantId, port: 'angle' })),
      ...budget.subjects.map((s) => ({ nodeId: s.nodeId, variantId: s.variantId, port: s.port })),
    ];
    const version = ctx.addVersion({
      label,
      image: picture.url,
      paramsSnapshot: { ...p, angles: shots },
      meta: {
        nb3: 'reangle', camera: shot, cameraRun: runId, angleIndex: index, angleCount: total,
        consistency, prompt, model: result.model, cost: result.cost, estimated: result.estimated, tokens: result.tokens,
        width: picture.width, height: picture.height,
      },
      from,
    });
    // Later angles need pixels, not a /generated URL.
    const src = consistency === 'chain' && index < total - 1 ? await deps.asDataUrl(picture.url) : picture.url;
    return { index, shot, src, variantId: version.id, label };
  };

  const fail = (err: unknown): never => {
    const kept = done.length;
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(kept > 0 ? `${msg} — ${kept} of ${total} angle${total === 1 ? '' : 's'} kept.` : msg);
  };

  if (consistency === 'chain') {
    for (let i = 0; i < total; i++) {
      let a: DoneAngle | null;
      try { a = await runOne(i, done.slice()); } catch (err) { fail(err); return; }
      if (!a) return; // stopped: finished angles stay
      done.push(a);
      ctx.progress(done.length / total);
    }
    return;
  }

  // Parallel: a small pool; after the first failure no new call starts.
  let next = 0;
  let firstError: unknown = null;
  const worker = async () => {
    while (next < total && !firstError) {
      const i = next++;
      try {
        const a = await runOne(i, []);
        if (!a) return;
        done.push(a);
        ctx.progress(done.length / total);
      } catch (err) {
        firstError ??= err;
      }
    }
  };
  const width = Math.max(1, Math.min(deps.concurrency ?? 2, total));
  await Promise.all(Array.from({ length: width }, worker));
  if (firstError) fail(firstError);
}

/**
 * R14 FIX (ADVOCATE-18 / BRK-08): what one Run really costs — one Nano Banana 3 edit PER ANGLE, each with its
 * chained angles + wired subject refs + the wired Characters' references (the same budget the run uses). Run all
 * read "1 output" before and quoted an 8-angle turnaround as one call.
 */
export function cameraRunEstimate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): { usd: number; runs: number } {
  const shots = readShots(node.params.angles);
  const into = edges.filter((e) => e.to === node.id);
  const frontHasImage = (n?: PipelineNode) => !!(n && (n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0])?.image);
  // The store sends one picture per wire (the front version), like ctx.pictures.
  const subjectRefs = into.filter((e) => e.toPort === 'refs' && frontHasImage(nodes.find((n) => n.id === e.from))).length;
  const inputs: RunInput[] = [];
  for (const e of into) {
    const source = e.toPort === 'character' ? nodes.find((n) => n.id === e.from) : undefined;
    if (source) inputs.push({ edge: e, port: e.toPort, type: e.type, source, variants: [] });
  }
  const castRefs = castFrom(inputs, 'character', { budget: cameraCastBudget(subjectRefs) }).refs.length;
  const usd = estimateRunUsd(shots.length, readSize(node.params.size), readConsistency(node.params.consistency), subjectRefs + castRefs);
  return { usd, runs: shots.length };
}

registerRunner(CAMERA_ANGLE_TYPE, (ctx) => runCameraAngle(ctx), { estimate: cameraRunEstimate });
