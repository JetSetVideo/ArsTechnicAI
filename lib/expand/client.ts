// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — browser side: list the pictures, run them one by one through
// /api/expand/run, report progress. Client-safe.
// ─────────────────────────────────────────────────────────────────────────────

import type { Placement } from './geometry';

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
  temperature?: number;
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
}

/** Node params → the request fields the server understands. */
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
    model: str('model'),
    resolution: str('resolution'),
    temperature: num('temperature'),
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
  };
}

export async function runExpandOne(
  body: ExpandParams & { source: { path?: string; dataUrl?: string; name?: string; originPath?: string }; seed?: number; n?: number; v?: number; dryRun?: boolean; apiKey: string },
  signal?: AbortSignal,
): Promise<RunResponse> {
  const resp = await fetch('/api/expand/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  return jsonOrError<RunResponse>(resp);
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
