// ─────────────────────────────────────────────────────────────────────────────
// Light Room run: rig → prompt + light plan → N Nano Banana 3 edit calls →
// N versions stamped with the rig snapshot and lineage (`from`).
// Dependencies are injectable so vitest can run it with a mocked fetch and
// without a DOM (the light plan is a canvas drawing in the browser).
// ─────────────────────────────────────────────────────────────────────────────

import type { RunContext, LineageRef } from '@/lib/pipeline/runners';
import { callNb3 as realCallNb3, pictureSize } from '@/lib/nb3/client';
import { closestAspectRatio } from '@/lib/nb3/ops';
import { readLights, type ExistingLight } from './lights';
import { buildRelightPrompt, GUIDE_LABEL, REFERENCE_LABEL } from './prompt';
import { renderGuidePicture } from './guide';
import type { RelightSize, RelightThinking } from './estimate';

export interface LightRoomDeps {
  callNb3: typeof realCallNb3;
  /** Light plan as a PNG data URL + the source's pixel size. */
  renderGuide: (src: string, lights: ReturnType<typeof readLights>) => Promise<{ dataUrl: string; srcWidth: number; srcHeight: number }>;
  /** Source pixel size when no light plan is drawn. */
  measure: (src: string) => Promise<{ w: number; h: number }>;
}

export const defaultLightRoomDeps: LightRoomDeps = {
  callNb3: realCallNb3,
  renderGuide: renderGuidePicture,
  measure: pictureSize,
};

export interface LightRoomSettings {
  existing: ExistingLight;
  notes: string;
  guide: boolean;
  size: RelightSize;
  thinking: RelightThinking;
  versions: number;
}

/** Node params → settings, with the node-def defaults for anything missing or invalid. */
export function lightRoomSettings(params: Record<string, unknown>): LightRoomSettings {
  const existing = params.existing === 'keep' || params.existing === 'kill' ? params.existing : 'reduce';
  const size = params.size === '1K' || params.size === '4K' ? params.size : '2K';
  const thinking = params.thinking === 'medium' ? 'medium' : 'high';
  const n = Number(params.variantCount);
  return {
    existing, size, thinking,
    notes: typeof params.notes === 'string' ? params.notes : '',
    guide: params.guide !== false,
    versions: Number.isFinite(n) ? Math.min(4, Math.max(1, Math.round(n))) : 1,
  };
}

export async function runLightRoom(ctx: RunContext, deps: LightRoomDeps = defaultLightRoomDeps): Promise<void> {
  const { node } = ctx;
  const lights = readLights(node.params.lights);
  const s = lightRoomSettings(node.params);
  const source = ctx.pictures.find((p) => p.port === 'image');
  if (!source) throw new Error('Wire a picture into Image');
  const reference = ctx.pictures.find((p) => p.port === 'reference');
  const built = buildRelightPrompt({ lights, existing: s.existing, notes: s.notes, guide: s.guide, reference: !!reference });
  if (!built.ok) throw new Error(built.error);

  const refs: { src: string; label?: string }[] = [];
  let w = source.width; let h = source.height;
  if (s.guide) {
    const g = await deps.renderGuide(source.src, lights);
    refs.push({ src: g.dataUrl, label: GUIDE_LABEL });
    w = g.srcWidth; h = g.srcHeight;
  } else if (!(w && h)) {
    const m = await deps.measure(source.src);
    w = m.w; h = m.h;
  }
  if (reference) refs.push({ src: reference.src, label: REFERENCE_LABEL });

  const from: LineageRef[] = [{ nodeId: source.nodeId, variantId: source.variantId, port: 'image' }];
  if (reference) from.push({ nodeId: reference.nodeId, variantId: reference.variantId, port: 'reference' });
  const rig = lights.map((l) => ({ ...l, color: { ...l.color } }));
  const on = built.lights.length;

  ctx.progress(0);
  for (let i = 0; i < s.versions; i += 1) {
    if (i > 0 && ctx.stopped()) break;
    const res = await deps.callNb3({
      apiKey: ctx.apiKey,
      op: { kind: 'edit', prompt: built.prompt, size: s.size, thinking: s.thinking, ...(w && h ? { aspectRatio: closestAspectRatio(w, h) } : {}) },
      image: source.src,
      ...(refs.length ? { refs } : {}),
    });
    const pic = res.images?.[0];
    if (!pic?.url) throw new Error('Nano Banana 3 returned no picture');
    ctx.addVersion({
      label: `Relight · ${on} light${on === 1 ? '' : 's'}${s.versions > 1 ? ` (${i + 1}/${s.versions})` : ''}`,
      image: pic.url,
      paramsSnapshot: { ...node.params },
      meta: {
        nb3: 'relight', model: res.model, lights: rig, existing: s.existing, prompt: built.prompt,
        guide: s.guide, size: s.size, width: pic.width, height: pic.height,
        cost: res.cost, estimated: res.estimated, tokens: res.tokens,
      },
      from,
    });
    ctx.progress((i + 1) / s.versions);
  }
}
