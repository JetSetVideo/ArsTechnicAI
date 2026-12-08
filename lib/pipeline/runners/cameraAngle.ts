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
import { registerRunner, type LineageRef, type RunContext, type UpstreamPicture } from '@/lib/pipeline/runners';
import { callNb3 } from '@/lib/nb3/client';
import { closestAspectRatio, NB3_ASPECT_RATIOS } from '@/lib/nb3/ops';
import type { Nb3Result } from '@/lib/nb3/server';
import { asDataUrl } from '@/lib/pipeline/layers';
import { readShots, shotLabel, type CameraShot } from '@/lib/camera/shots';
import { buildReanglePrompt } from '@/lib/camera/prompt';
import { readConsistency, readSize, refBudget } from '@/lib/camera/plan';
import { CAMERA_ANGLE_TYPE } from '@/lib/pipeline/nodes/cameraAngle';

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
  const character = ctx.texts.character ?? '';
  const runId = `cam-run-${Date.now().toString(36)}`;
  const sourceData = await deps.asDataUrl(source.src);
  const subjectData = await Promise.all(subjectRefs.map(async (r) => ({ pic: r, src: await deps.asDataUrl(r.src) })));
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
      ...budget.subjects.map((s) => ({ src: s.src, label: refLabel(`reference: ${s.pic.title}`) })),
    ];
    const prompt = buildReanglePrompt({
      shot, k: index + 1, chainedRefs: budget.angles.length, subjectRefs: budget.subjects.length,
      subject: str(p.subject), otsFrom: str(p.otsFrom), reveal: str(p.reveal), lightLock: p.lightLock !== false, character,
    });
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
      ...budget.subjects.map((s) => ({ nodeId: s.pic.nodeId, variantId: s.pic.variantId, port: 'refs' })),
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

registerRunner(CAMERA_ANGLE_TYPE, (ctx) => runCameraAngle(ctx));
