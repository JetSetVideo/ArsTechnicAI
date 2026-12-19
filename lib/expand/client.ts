// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — browser side: list the pictures, run them one by one through
// /api/expand/run, report progress. Client-safe.
// ─────────────────────────────────────────────────────────────────────────────

import type { Placement } from './geometry';
import { resizeIsFree, resizeModel } from './plan';
import { apiErrorFrom } from '@/lib/pipeline/modelError';

export interface ListedPicture {
  path: string;
  name: string;
  folder: string;
  width: number;
  height: number;
  bytes: number;
}

export interface ListResponse {
  files: ListedPicture[];
  skippedOutputs: number;
  errors: { path: string; error: string }[];
  truncated: boolean;
}

export interface RunResponse {
  outputPath: string;
  fileName: string;
  folder: string;
  canvas: { w: number; h: number };
  rect: { x: number; y: number; w: number; h: number };
  source: { path?: string; name: string; width: number; height: number };
  frame: { ratio: string; width: number; height: number };
  imageSize: string;
  model?: string;
  /** R18 N3: a real fallback happened (the asked model did not answer, a cheaper one did). */
  fellBackFrom?: string;
  generated: boolean;
  url?: string;
  thumb: string;
  bytes: number;
  ms: number;
}

/** Lines of the Source box → paths (blank lines and # comments ignored). */
export function parseSourceLines(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  return [...new Set(text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')))];
}

async function jsonOrError<T>(resp: Response): Promise<T> {
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error((data as { error?: string }).error || `Request failed (${resp.status})`);
  return data as T;
}

export async function listExpandSources(
  paths: string[],
  opts: { recursive?: boolean; nameTemplate?: string },
  signal?: AbortSignal,
): Promise<ListResponse> {
  const resp = await fetch('/api/expand/list', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paths, recursive: Boolean(opts.recursive), nameTemplate: opts.nameTemplate }),
    signal,
  });
  return jsonOrError<ListResponse>(resp);
}

export function previewUrl(path: string, max = 512): string {
  return `/api/expand/preview?path=${encodeURIComponent(path)}&max=${max}`;
}

export interface ExpandParams {
  size?: string;
  customWidth?: number;
  customHeight?: number;
  placement?: Placement;
  prompt?: string;
  negative?: string;
  fillMode?: string;
  lighting?: string;
  artStyle?: string;
  model?: string;
  resolution?: string;
  keepOriginal?: boolean;
  feather?: number;
  nameTemplate?: string;
  saveTo?: string;
  subfolder?: string;
  format?: string;
  // Resize (W7 D1–D3)
  ratio?: string;
  customRatioW?: number;
  customRatioH?: number;
  fit?: string;
  anchor?: string;
  extendTop?: number;
  extendRight?: number;
  extendBottom?: number;
  extendLeft?: number;
  outputSize?: string;
  exactWidth?: number;
  exactHeight?: number;
  fitColour?: string;
  originalPixels?: string;
  framing?: string;
  subjectNote?: string;
  quality?: number;
  folder?: string;
  node?: string;
  // R18 N2: Zoom focus + Scale percent (free modes).
  zoom?: number;
  focusX?: number;
  focusY?: number;
  scalePct?: number;
}

/**
 * Node params → the request fields the server understands. R18 N3: Creativity (temperature) and Seed are never
 * sent; the model is sent only for Extend (a card without a stored model ran on Pro and stays on it).
 */
export function expandParamsFrom(params: Record<string, unknown>, upstreamPrompt?: string): ExpandParams {
  const str = (k: string) => (typeof params[k] === 'string' ? (params[k] as string) : undefined);
  const num = (k: string) => (typeof params[k] === 'number' && Number.isFinite(params[k]) ? (params[k] as number) : undefined);
  const prompt = [upstreamPrompt?.trim(), str('prompt')?.trim()].filter(Boolean).join(' ');
  return {
    size: str('size'),
    customWidth: num('customWidth'),
    customHeight: num('customHeight'),
    placement: (params.placement && typeof params.placement === 'object' ? params.placement : undefined) as Placement | undefined,
    prompt: prompt || undefined,
    negative: str('negative'),
    fillMode: str('fillMode'),
    lighting: str('lighting'),
    artStyle: str('artStyle'),
    model: resizeIsFree(params) ? undefined : (resizeModel(params) ?? undefined),
    resolution: str('resolution'),
    keepOriginal: params.keepOriginal !== false,
    feather: num('feather'),
    nameTemplate: str('nameTemplate'),
    saveTo: str('saveTo'),
    subfolder: str('subfolder'),
    format: str('format'),
    ratio: str('ratio'),
    customRatioW: num('customRatioW'),
    customRatioH: num('customRatioH'),
    fit: str('fit'),
    anchor: str('anchor'),
    extendTop: num('extendTop'),
    extendRight: num('extendRight'),
    extendBottom: num('extendBottom'),
    extendLeft: num('extendLeft'),
    outputSize: str('outputSize'),
    exactWidth: num('exactWidth'),
    exactHeight: num('exactHeight'),
    fitColour: str('fitColour'),
    originalPixels: str('originalPixels'),
    framing: str('framing'),
    subjectNote: str('subjectNote'),
    quality: num('quality'),
    folder: str('folder'),
    zoom: num('zoom'),
    focusX: num('focusX'),
    focusY: num('focusY'),
    scalePct: num('scalePct'),
  };
}

export async function runExpandOne(
  body: ExpandParams & { source: { path?: string; dataUrl?: string; name?: string; originPath?: string }; seed?: number; n?: number; v?: number; dryRun?: boolean; apiKey: string; projectId?: string },
  signal?: AbortSignal,
): Promise<RunResponse> {
  const resp = await fetch('/api/expand/run', {
    method: 'POST',
    // R18 N1: the project travels like save-output's (library saves get their owner sidecar).
    headers: { 'Content-Type': 'application/json', ...(typeof body.projectId === 'string' && body.projectId ? { 'x-ars-project': encodeURIComponent(body.projectId) } : {}) },
    body: JSON.stringify(body),
    signal,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    // R18 N3: structured model failures (502 model-unavailable + tried) become ModelUnavailableError (card "Fix model");
    // a billed answer without a picture (422 no-picture) is marked so the runner stops the batch.
    const err = apiErrorFrom('/api/expand/run', resp.status, data, typeof body.model === 'string' ? body.model : undefined);
    const d = data as { code?: unknown; billed?: unknown };
    if (d.code === 'no-picture' || d.billed === true) Object.assign(err, { code: 'no-picture', billed: d.billed === true });
    throw err;
  }
  return data as RunResponse;
}

/** R18 N1: the save checks only (`checkOnly`) — no picture read, no model, nothing written. Throws the refusal sentence. */
export async function checkExpandTarget(
  body: { saveTo?: string; folder?: string; subfolder?: string; source: { path?: string; originPath?: string }; projectId?: string },
): Promise<{ ok: true; folder?: string; library?: boolean }> {
  const resp = await fetch('/api/expand/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, checkOnly: true }),
  });
  return jsonOrError<{ ok: true; folder?: string; library?: boolean }>(resp);
}

// ── Stop requests (one flag per node) ─────────────────────────────────────────

const stopRequested = new Set<string>();
export function requestExpandStop(nodeId: string): void { stopRequested.add(nodeId); }
export function consumeExpandStop(nodeId: string): boolean {
  const hit = stopRequested.has(nodeId);
  stopRequested.delete(nodeId);
  return hit;
}
export function clearExpandStop(nodeId: string): void { stopRequested.delete(nodeId); }
