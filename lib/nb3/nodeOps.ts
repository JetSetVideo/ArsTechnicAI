// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 node types (W7 D4) — node params → the Nb3 calls to make.
//
// Pure + client-safe. The runner (lib/pipeline/runners/nb3.ts) and the node
// panels (components/workshop/nodePanels/Nb3NodePanels.tsx) both read this, so
// the panel's estimate and the run use the SAME plan. Prompts stay exactly
// `buildInstruction()` in ./ops.ts; this file only maps params → Nb3Op.
// ─────────────────────────────────────────────────────────────────────────────

import type { Nb3Request } from './client';
import { validateOp, type Nb3Background, type Nb3Size, type Nb3Thinking, type PerceiveMode } from './ops';
import { estimateUsd } from './estimate';

export const NB3_NODE_TYPES = ['nb3-edit', 'nb3-layers', 'nb3-cutout', 'nb3-svg', 'nb3-depth', 'upscale'] as const;
export type Nb3NodeType = (typeof NB3_NODE_TYPES)[number];

export const isNb3NodeType = (t: string): t is Nb3NodeType => (NB3_NODE_TYPES as readonly string[]).includes(t);

/** Node params that hold the painted mask (not declared as form params: the panel owns them). */
export const MASK_PARAMS = { url: 'maskUrl', size: 'maskSize', for: 'maskFor' } as const;

export interface Nb3Call {
  op: Nb3Request;
  /** Version label suffix ("Depth", "Upscale 4K", …). */
  label: string;
  /** Send the hard mask (nb3-edit only). */
  useMask: boolean;
  /** Send no source picture (nb3-svg from text only). */
  noImage: boolean;
  /** Pictures this call returns (for the estimate). */
  outputs: number;
  perceive?: PerceiveMode;
}

export type Nb3Plan = { ok: true; calls: Nb3Call[] } | { ok: false; error: string };

export interface PlanContext {
  /** A picture is wired into the `image` port. */
  hasPicture: boolean;
  /** A usable mask exists (painted on the node and not stale, or wired into `mask`). */
  hasMask?: boolean;
  /** Text wired into the `prompt` port. */
  wiredPrompt?: string;
}

const SIZES: Nb3Size[] = ['1K', '2K', '4K', '8K'];
const THINK: Nb3Thinking[] = ['minimal', 'medium', 'high'];
const PERCEIVE: PerceiveMode[] = ['depth', 'normals', 'instances'];
export const PERCEIVE_LABEL: Record<PerceiveMode, string> = { depth: 'Depth', normals: 'Normals', instances: 'Segments' };

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const sizeOf = (v: unknown, fallback: Nb3Size): Nb3Size => (SIZES.includes(v as Nb3Size) ? (v as Nb3Size) : fallback);
const thinkOf = (v: unknown, fallback: Nb3Thinking): Nb3Thinking => (THINK.includes(v as Nb3Thinking) ? (v as Nb3Thinking) : fallback);

/** One entry per non-empty line. */
export function lines(v: unknown): string[] {
  const list = Array.isArray(v) ? v.map(str) : str(v).split('\n');
  return list.map((t) => t.trim()).filter(Boolean);
}

/** `#RRGGBB` values from a list or free text, lower-case, de-duplicated, max 8. */
export function hexColors(v: unknown): string[] {
  const text = Array.isArray(v) ? v.map(str).join(' ') : str(v);
  const found = (text.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((c) => c.toLowerCase());
  return [...new Set(found)].slice(0, 8);
}

/** Upscale target tier; legacy banana2 `factor` (1.5/2 → 2K, 4 → 4K) for projects saved before W7. */
export function upscaleTarget(params: Record<string, unknown>): '2K' | '4K' | '8K' {
  const t = params.target;
  if (t === '2K' || t === '4K' || t === '8K') return t;
  const f = Number(params.factor);
  if (Number.isFinite(f) && f >= 4) return '4K';
  return '2K';
}

/** Maps selected on a Depth & Maps node (multiselect array, or one string). Default: depth. */
export function perceiveMaps(params: Record<string, unknown>): PerceiveMode[] {
  const raw = Array.isArray(params.maps) ? params.maps : params.maps !== undefined ? [params.maps] : ['depth'];
  const maps = PERCEIVE.filter((m) => raw.includes(m));
  return maps.length ? maps : ['depth'];
}

export type MaskStatus = 'none' | 'ok' | 'stale';

/**
 * Painted mask vs the picture now wired in. The mask is stale when it was painted on another
 * version, or on a picture of another shape (a painted mask is stretched onto the picture).
 */
export function maskStatus(
  params: Record<string, unknown>,
  picture?: { variantId?: string; width?: number; height?: number },
): MaskStatus {
  const url = str(params[MASK_PARAMS.url]);
  if (!url) return 'none';
  if (!picture) return 'ok';
  const forId = str(params[MASK_PARAMS.for]);
  if (forId && picture.variantId && forId !== picture.variantId) return 'stale';
  const m = /^(\d+)x(\d+)$/.exec(str(params[MASK_PARAMS.size]));
  if (m && picture.width && picture.height) {
    const a = Number(m[1]) / Number(m[2]);
    const b = picture.width / picture.height;
    if (Math.abs(Math.log(a / b)) > 0.01) return 'stale';
  }
  return 'ok';
}

const DUMMY = { mime: 'image/png', data: 'AA==' };

/** The calls a node of `type` makes with `params`, validated exactly as /api/nb3/run will. */
export function planNb3Node(type: string, params: Record<string, unknown>, ctx: PlanContext): Nb3Plan {
  if (!isNb3NodeType(type)) return { ok: false, error: `${type} is not a Nano Banana 3 node` };
  const wired = ctx.wiredPrompt?.trim() ?? '';
  const own = str(params.prompt).trim();
  const prompt = [own, wired].filter(Boolean).join('\n');
  const needsPicture = type !== 'nb3-svg' || params.usePicture !== false;
  if (needsPicture && !ctx.hasPicture) {
    return { ok: false, error: 'Wire a picture into the Image input first.' };
  }

  const calls: Nb3Call[] = [];
  switch (type) {
    case 'nb3-edit': {
      const op: Nb3Request = {
        kind: 'edit', size: sizeOf(params.size, '2K'), thinking: thinkOf(params.thinking, 'medium'),
        background: (['auto', 'transparent', 'opaque'].includes(str(params.background)) ? str(params.background) : 'auto') as Nb3Background,
      };
      if (prompt) op.prompt = prompt;
      const colors = hexColors(params.brandColors);
      if (colors.length) op.brandColors = colors;
      if (str(params.fontStyle).trim()) op.fontStyle = str(params.fontStyle).trim();
      const useMask = params.onlyMasked !== false && !!ctx.hasMask;
      if (useMask && op.size !== '1K') op.size = '2K'; // hard masks live in the 2K patch budget
      calls.push({ op, label: useMask ? 'Masked edit' : 'Edit', useMask, noImage: false, outputs: 1 });
      break;
    }
    case 'nb3-layers': {
      const n = Math.min(6, Math.max(3, Math.round(Number(params.layerCount) || 4)));
      const op: Nb3Request = { kind: 'layers', layerCount: n, size: sizeOf(params.size, '2K'), thinking: thinkOf(params.thinking, 'high') };
      const names = lines(params.names).slice(0, n - 1);
      if (names.length) op.targets = names;
      if (prompt) op.prompt = prompt;
      calls.push({ op, label: `${n} layers`, useMask: false, noImage: false, outputs: n });
      break;
    }
    case 'nb3-cutout': {
      const objects = lines(params.objects).slice(0, 8);
      if (!objects.length) return { ok: false, error: 'Name at least one object to cut out (one per line).' };
      const op: Nb3Request = {
        kind: 'cutout', targets: objects, placement: params.placement === 'centered' ? 'centered' : 'in-place',
        size: sizeOf(params.size, '2K'), thinking: thinkOf(params.thinking, objects.length > 1 ? 'high' : 'medium'),
      };
      if (prompt) op.prompt = prompt;
      calls.push({ op, label: 'Cut out', useMask: false, noImage: false, outputs: objects.length });
      break;
    }
    case 'nb3-svg': {
      if (!prompt) return { ok: false, error: 'Describe the SVG (or wire a text into Prompt).' };
      const op: Nb3Request = { kind: 'svg', prompt, size: sizeOf(params.size, '2K'), thinking: thinkOf(params.thinking, 'medium') };
      const colors = hexColors(params.brandColors);
      if (colors.length) op.brandColors = colors;
      if (str(params.fontStyle).trim()) op.fontStyle = str(params.fontStyle).trim();
      calls.push({ op, label: 'Layered SVG', useMask: false, noImage: !needsPicture, outputs: 1 });
      break;
    }
    case 'nb3-depth': {
      for (const m of perceiveMaps(params)) {
        const op: Nb3Request = { kind: 'perceive', perceive: m, size: sizeOf(params.size, '2K'), thinking: thinkOf(params.thinking, 'high') };
        const extra = m === 'instances' ? str(params.segmentWhat).trim() : prompt;
        if (extra) op.prompt = extra;
        calls.push({ op, label: PERCEIVE_LABEL[m], useMask: false, noImage: false, outputs: 1, perceive: m });
      }
      break;
    }
    case 'upscale': {
      const size = upscaleTarget(params);
      calls.push({ op: { kind: 'upscale', size }, label: `Upscale ${size}`, useMask: false, noImage: false, outputs: 1 });
      break;
    }
  }

  for (const c of calls) {
    const v = validateOp({ ...c.op, ...(c.noImage ? {} : { image: DUMMY }), ...(c.useMask ? { mask: DUMMY } : {}) });
    if (!v.ok) return { ok: false, error: v.error };
  }
  return { ok: true, calls };
}

/** USD estimate of a whole plan (sum of its calls). */
export function estimatePlanUsd(plan: Nb3Plan): number {
  if (!plan.ok) return 0;
  return plan.calls.reduce((sum, c) => sum + estimateUsd(
    c.op.kind, c.op.size ?? '2K', c.outputs, c.op.thinking ?? 'medium', c.useMask,
  ), 0);
}
