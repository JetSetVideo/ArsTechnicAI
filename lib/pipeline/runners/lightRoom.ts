// Runner for the Light Room node — OWNER: W7 lane `lightroom`; W9 lane `nodes` added Quick setup.
// The rig run lives in lib/lightroom/run.ts (dependency-injected, unit-tested). With no light switched
// on and a Quick setup picked (params.setup, Retouch "Lighting" merged in), Relight sends Retouch's
// prompt instead: one Nano Banana 3 edit per version, stamped with lineage like the rig run.
import { registerRunner, type LineageRef, type NodeRunner, type RunContext } from '@/lib/pipeline/runners';
import { runLightRoom, lightRoomSettings, defaultLightRoomDeps, type LightRoomDeps } from '@/lib/lightroom/run';
import { readLights } from '@/lib/lightroom/lights';
import { buildQuickSetupPrompt, lightRoomUsesQuickSetup, REFERENCE_LABEL } from '@/lib/lightroom/prompt';
import { closestAspectRatio } from '@/lib/nb3/ops';

export async function runQuickSetup(ctx: RunContext, deps: Pick<LightRoomDeps, 'callNb3' | 'measure'> = defaultLightRoomDeps): Promise<void> {
  const { node } = ctx;
  const s = lightRoomSettings(node.params);
  const source = ctx.pictures.find((p) => p.port === 'image');
  if (!source) throw new Error('Wire a picture into Image');
  const reference = ctx.pictures.find((p) => p.port === 'reference');
  const setup = typeof node.params.setup === 'string' ? node.params.setup : '';
  const built = buildQuickSetupPrompt({ setup, notes: s.notes, reference: !!reference });
  if (!built.ok) throw new Error(built.error);
  let w = source.width; let h = source.height;
  if (!(w && h)) {
    const m = await deps.measure(source.src).catch(() => null);
    if (m) { w = m.w; h = m.h; }
  }
  const from: LineageRef[] = [{ nodeId: source.nodeId, variantId: source.variantId, port: 'image' }];
  if (reference) from.push({ nodeId: reference.nodeId, variantId: reference.variantId, port: 'reference' });

  ctx.progress(0);
  for (let i = 0; i < s.versions; i += 1) {
    if (i > 0 && ctx.stopped()) break;
    const res = await deps.callNb3({
      apiKey: ctx.apiKey,
      op: { kind: 'edit', prompt: built.prompt, size: s.size, thinking: s.thinking, ...(w && h ? { aspectRatio: closestAspectRatio(w, h) } : {}) },
      image: source.src,
      ...(reference ? { refs: [{ src: reference.src, label: REFERENCE_LABEL }] } : {}),
    });
    const pic = res.images?.[0];
    if (!pic?.url) throw new Error('Nano Banana 3 returned no picture');
    ctx.addVersion({
      label: `Relight · ${setup}${s.versions > 1 ? ` (${i + 1}/${s.versions})` : ''}`,
      image: pic.url,
      paramsSnapshot: { ...node.params },
      meta: {
        nb3: 'relight', mode: 'quick-setup', setup, model: res.model, prompt: built.prompt, nodeType: 'light-room',
        size: s.size, width: pic.width, height: pic.height, cost: res.cost, estimated: res.estimated, tokens: res.tokens,
      },
      from,
    });
    ctx.progress((i + 1) / s.versions);
  }
}

export function makeLightRoomRunner(deps: LightRoomDeps = defaultLightRoomDeps): NodeRunner {
  return (ctx) => (lightRoomUsesQuickSetup(readLights(ctx.node.params.lights), ctx.node.params.setup)
    ? runQuickSetup(ctx, deps)
    : runLightRoom(ctx, deps));
}

registerRunner('light-room', makeLightRoomRunner());
