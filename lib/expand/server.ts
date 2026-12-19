// ─────────────────────────────────────────────────────────────────────────────
// Expand Image — the server pipeline (Node only: sharp + fs).
//
//   source picture ─► canvas (size preset) ─► placement rect
//        │                                         │
//        └─► model frame (closest Gemini shape, grey where new) ─► Gemini
//                                                   │
//   result resized to the frame ─► cut to the canvas ─► original pixels laid
//   back on top with a feathered seam ─► written beside the source, new name
//
// Laying the original back means the picture you started from is preserved
// pixel for pixel; only the new area comes from the model.
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import {
  coverage, modelFrame, outputExtension,
  renderName, sizePreset, uniqueName, visiblePart,
  type ImageSizeTier, type OutputFormat, type Placement, type Rect, type Size,
} from './geometry';
import { buildExpandPrompt, NEUTRAL_FILL } from './prompt';
import { resizeLayout, resizeSettings, wantsRedetail, type FitMode } from './resize';
import { assertReadableImagePath, cleanSubfolder, cleanUserPath, ExpandPathError, isSystemPath } from './paths';
import { ModelError, scrub, type ModelCall, type ModelCaller, type ModelResult, type UsageSink } from './gemini';
import { extendCall, nb3MaskPlan, NB3_EXTEND_MODEL } from './plan';
import { buildInteraction, INTERACTIONS_URL, parseInteraction } from '@/lib/nb3/ops';
import { isNb3ModelUnavailable } from '@/lib/nb3/errorShape';
import { tokensFromInteraction } from '@/lib/usage/pricing';
import { generatedDir } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
// R18 N1: Resize saves through the SAME guards as save-output (typed folder, real path, agent/app folders, write
// permission, exclusive write) and records every file it writes outside the library so the card preview serves it.
import {
  assertRealFolder, assertWritableFolder, isOffLimitsFolder, rememberSavedFile, SaveOutputError,
  writeExclusive as writeExclusiveSaved,
} from '@/lib/files/saveOutput';
import { alignmentHelps, channelStats, colourTransfer, findAlignment } from './align';

export const UPLOAD_LONG_EDGE = 2048;
export const MAX_SOURCE_PIXELS = 80_000_000;

export interface ExpandRequest {
  /** `originPath`: where a wired picture came from on disk (UpstreamPicture.path) — enables Same folder / Sub-folder. */
  source: { path?: string; dataUrl?: string; name?: string; originPath?: string };
  // ── Resize (W7 D1): present `outputSize` switches from the legacy `size` preset to shape × output size ──
  ratio?: string;
  customRatioW?: number;
  customRatioH?: number;
  fit?: FitMode;
  anchor?: string;
  extendTop?: number;
  extendRight?: number;
  extendBottom?: number;
  extendLeft?: number;
  outputSize?: 'source' | '1K' | '2K' | '4K' | '8K' | 'exact';
  exactWidth?: number;
  exactHeight?: number;
  /** Fit mode letterbox colour (#rrggbb). */
  fitColour?: string;
  /** auto | redetail | keep (Resize); legacy requests use keepOriginal. */
  originalPixels?: string;
  framing?: string;
  subjectNote?: string;
  /** JPEG/WebP quality 60–100 (default 95). */
  quality?: number;
  /** {v}: version number of the node's output. */
  v?: number;
  /** {node}: node title. */
  node?: string;
  /** saveTo 'folder': the chosen folder (owner only). */
  folder?: string;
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
  resolution?: 'auto' | ImageSizeTier;
  temperature?: number;
  seed?: number;
  keepOriginal?: boolean;
  feather?: number;
  nameTemplate?: string;
  /** 'project' = 'library' (Generate's word for the same place; stored values are never rewritten). */
  saveTo?: 'same' | 'subfolder' | 'library' | 'project' | 'folder';
  /** Owner project of a library save (`x-ars-project`): the file gets its owner sidecar like save-output's. */
  projectId?: string;
  subfolder?: string;
  format?: OutputFormat;
  /** Alternative number for this source (fills {n}). */
  n?: number;
  /** Plan only: no model call, nothing written. */
  dryRun?: boolean;
}

export interface ExpandPlan {
  source: { path?: string; name: string; width: number; height: number };
  canvas: Size;
  rect: Rect;
  pads: { top: number; right: number; bottom: number; left: number };
  newArea: number;
  frame: { ratio: string; width: number; height: number; offset: { x: number; y: number } };
  imageSize: ImageSizeTier;
  /** Resize: Extend / Crop / Fit, where the original sits, how much it was enlarged, whether the model is called. */
  fit: FitMode;
  anchor: string;
  enlarge: number;
  needsModel: boolean;
  keepOriginal: boolean;
  prompt: string;
  folder: string;
  fileName: string;
  outputPath: string;
}

export interface ExpandResult extends ExpandPlan {
  model?: string;
  /** R18 N3: the asked model did not answer and a cheaper one did (gemini.ts). */
  fellBackFrom?: string;
  generated: boolean;
  /** Browser URL for library saves. */
  url?: string;
  /** 640 px JPEG data URL for the node card. */
  thumb: string;
  /** How the model's redraw was lined up / colour-matched to the original (absent = untouched). */
  correction?: { scale: number; dx: number; dy: number; colour: boolean };
  /** R18 FIX O2: Nano Banana 3 got the hard mask (base + mask, Interactions) — the original is pixel-exact. */
  masked?: boolean;
  /**
   * R18 FIX O4: the picture was paid for but the chosen folder refused the file AFTER the model call: it was kept in
   * the Library instead (`folder`/`outputPath` say where). The runner stops the batch and says so.
   */
  keptInLibrary?: { wanted: string; reason: string };
  bytes: number;
  ms: number;
}

export class ExpandError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** R18 FIX O4: paid, and the picture could not be written anywhere (not even the Library) — the batch must stop. */
export class PaidNotSavedError extends ExpandError {
  readonly billed = true;
  constructor(message: string) { super(message, 500); }
}

interface LoadedSource {
  buffer: Buffer;        // auto-oriented, decoded once
  width: number;
  height: number;
  name: string;          // stem
  ext: string;           // without dot
  absPath?: string;
  /** Absolute folder a wired picture came from (Same folder for wires). */
  originDir?: string;
}

const DATA_URL_RE = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;

async function loadSource(src: ExpandRequest['source']): Promise<LoadedSource> {
  let raw: Buffer;
  let name: string;
  let ext: string;
  let absPath: string | undefined;
  if (src.path) {
    absPath = assertReadableImagePath(src.path);
    try {
      const st = await fs.stat(absPath);
      if (!st.isFile()) throw new ExpandPathError(`Not a file: ${absPath}`);
    } catch (err) {
      if (err instanceof ExpandPathError) throw err;
      throw new ExpandError(`Picture not found: ${absPath}`, 404);
    }
    raw = await fs.readFile(absPath);
    ext = path.extname(absPath).slice(1).toLowerCase();
    name = path.basename(absPath, path.extname(absPath));
  } else if (src.dataUrl) {
    const m = DATA_URL_RE.exec(src.dataUrl);
    if (!m) throw new ExpandError('source.dataUrl must be a base64 image data URL');
    raw = Buffer.from(m[2], 'base64');
    // Keep the picture's own format in the output name (a wired IMG_1.jpg → IMG_1_expanded….jpg),
    // even though the canvas hands it over as WebP/PNG.
    const named = src.name ? path.extname(src.name).slice(1).toLowerCase() : '';
    ext = /^(jpe?g|png|webp|tiff?)$/.test(named) ? named : m[1].split('/')[1].replace('jpeg', 'jpg').replace('+xml', '');
    name = (src.name && path.basename(src.name, path.extname(src.name))) || 'picture';
  } else {
    throw new ExpandError('source.path or source.dataUrl is required');
  }
  let oriented: { data: Buffer; info: sharp.OutputInfo };
  try {
    const meta = await sharp(raw, { limitInputPixels: MAX_SOURCE_PIXELS }).metadata();
    if (!meta.width || !meta.height) throw new Error('no size');
    oriented = await sharp(raw, { limitInputPixels: MAX_SOURCE_PIXELS }).rotate().png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  } catch (err) {
    throw new ExpandError(`Could not decode the picture (${err instanceof Error ? err.message : String(err)})`, 422);
  }
  let originDir: string | undefined;
  if (!absPath && typeof src.originPath === 'string' && src.originPath.trim()) {
    try {
      const o = cleanUserPath(src.originPath);
      if (!isSystemPath(o)) originDir = path.dirname(o);
    } catch { /* relative (browser folder import) — no folder known */ }
  }
  return { buffer: oriented.data, width: oriented.info.width, height: oriented.info.height, name, ext, absPath, originDir };
}

/** True when `dir` is the project library (public/generated) or inside it. */
function inLibrary(dir: string): boolean {
  const lib = path.resolve(generatedDir());
  const d = path.resolve(dir);
  return d === lib || d.startsWith(`${lib}${path.sep}`);
}

/**
 * Where a Resize result goes (typed path). R18 N1: the same folder rules as save-output (lib/files/saveOutput.ts
 * `resolveOutputFolder`): never a system folder, ~/Library (cloud-sync folders excepted), an agent dot-folder or the
 * app checkout / data folder; a picture that lives in the library saves into the library by the library's rules.
 */
export function outputFolder(req: ExpandRequest, source: Pick<LoadedSource, 'absPath' | 'originDir'>): string {
  const saveTo = req.saveTo ?? 'same';
  if (saveTo === 'folder') {
    if (typeof req.folder !== 'string' || !req.folder.trim()) throw new ExpandError('Choose a folder to save to');
    const abs = cleanUserPath(req.folder);
    if (isOffLimitsFolder(abs)) throw new ExpandError('System folders are off limits', 400);
    return abs;
  }
  const from = source.absPath ? path.dirname(source.absPath) : source.originDir;
  if (saveTo === 'library' || saveTo === 'project' || !from || inLibrary(from)) return generatedDir();
  const dir = saveTo === 'subfolder' ? path.join(from, cleanSubfolder(req.subfolder)) : from;
  if (isOffLimitsFolder(dir)) throw new ExpandError('System folders are off limits', 400);
  return dir;
}

/**
 * R16 SEC-04/07 for Resize: the REAL folder must pass the same rules and be writable — checked while planning, so a
 * refused folder costs nothing (the model is called only after the plan). Library saves use the library's own rules.
 */
async function assertSaveTarget(folder: string): Promise<void> {
  if (path.resolve(folder) === path.resolve(generatedDir())) return;
  try {
    await assertRealFolder(folder);
    await assertWritableFolder(folder);
  } catch (err) {
    if (err instanceof SaveOutputError) throw new ExpandError(err.message, err.status);
    throw err;
  }
}

/** POST /api/expand/run `{ checkOnly: true, … }`: the folder this Resize would save into, nothing read or written. */
export async function checkExpandTarget(req: Pick<ExpandRequest, 'saveTo' | 'folder' | 'subfolder' | 'source'>): Promise<{ folder: string; library: boolean }> {
  let absPath: string | undefined;
  if (typeof req.source?.path === 'string' && req.source.path.trim()) absPath = assertReadableImagePath(req.source.path);
  let originDir: string | undefined;
  if (!absPath && typeof req.source?.originPath === 'string' && req.source.originPath.trim()) {
    try { const o = cleanUserPath(req.source.originPath); if (!isSystemPath(o)) originDir = path.dirname(o); } catch { /* none */ }
  }
  const folder = outputFolder(req as ExpandRequest, { absPath, originDir });
  await assertSaveTarget(folder);
  return { folder, library: folder === generatedDir() };
}

/** public/generated only accepts plain ASCII names (sync + static serving). */
function libraryStem(stem: string): string {
  const s = stem.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 150);
  return s || 'expanded';
}

async function existsIn(folder: string): Promise<Set<string>> {
  try { return new Set(await fs.readdir(folder)); } catch { return new Set(); }
}

export async function planExpand(req: ExpandRequest, source: LoadedSource): Promise<ExpandPlan> {
  const src = { w: source.width, h: source.height };
  const preset = sizePreset(req.size);
  const settings = resizeSettings(req as unknown as Record<string, unknown>);
  const layout = resizeLayout(src, settings, req.resolution, req.model); // R18 N8: the model's own ratios
  const { canvas, rect } = layout;
  const cov = layout.coverage;
  const mf = modelFrame(canvas, req.model);
  const imageSize = layout.tier;
  const keepOriginal = settings.legacy ? req.keepOriginal !== false : !wantsRedetail(req.originalPixels, layout.enlarge);
  const prompt = buildExpandPrompt({
    prompt: req.prompt, negative: req.negative, fillMode: req.fillMode,
    framing: req.framing, subjectNote: req.subjectNote,
    lighting: req.lighting, artStyle: req.artStyle, coverage: cov,
    anchor: settings.legacy || layout.anchor === 'free' ? undefined : layout.anchor,
    redetail: !keepOriginal,
  });
  const folder = outputFolder(req, source);
  await assertSaveTarget(folder);
  const library = folder === generatedDir();
  let stem = renderName(req.nameTemplate, {
    name: source.name, w: canvas.w, h: canvas.h, preset: settings.legacy ? preset.id : settings.ratio, model: req.model, n: req.n,
    node: req.node, v: req.v, q: settings.legacy ? imageSize : settings.outputSize === 'source' || settings.outputSize === 'exact' ? `${canvas.w}x${canvas.h}` : settings.outputSize,
  });
  if (library) stem = libraryStem(stem);
  const ext = outputExtension(req.format, source.ext);
  const taken = await existsIn(folder);
  const fileName = uniqueName(stem, ext, (f) => taken.has(f));
  return {
    source: { path: source.absPath, name: source.name, width: source.width, height: source.height },
    canvas, rect, pads: cov.pads, newArea: cov.newArea,
    frame: { ratio: mf.ratio, width: mf.frame.w, height: mf.frame.h, offset: mf.offset },
    imageSize, fit: layout.fit, anchor: layout.anchor, enlarge: Math.round(layout.enlarge * 1000) / 1000,
    needsModel: layout.needsModel, keepOriginal,
    prompt, folder, fileName, outputPath: path.join(folder, fileName),
  };
}

/** Alpha ramp on the sides of the original that meet generated pixels. */
export function featherAlpha(rgba: Buffer, w: number, h: number, feather: number, sides: { left: boolean; right: boolean; top: boolean; bottom: boolean }): void {
  const f = Math.max(0, Math.min(feather, Math.floor(Math.min(w, h) / 2)));
  if (f < 1) return;
  const ramp = (d: number) => (d >= f ? 1 : (d + 0.5) / f);
  const colAlpha = new Float32Array(w);
  for (let x = 0; x < w; x += 1) {
    colAlpha[x] = Math.min(sides.left ? ramp(x) : 1, sides.right ? ramp(w - 1 - x) : 1);
  }
  for (let y = 0; y < h; y += 1) {
    const rowA = Math.min(sides.top ? ramp(y) : 1, sides.bottom ? ramp(h - 1 - y) : 1);
    if (rowA >= 1 && y >= f && y < h - f && !sides.left && !sides.right) continue;
    for (let x = 0; x < w; x += 1) {
      const a = Math.min(rowA, colAlpha[x]);
      if (a >= 1) continue;
      const i = (y * w + x) * 4 + 3;
      rgba[i] = Math.round(rgba[i] * a);
    }
  }
}

async function encode(img: sharp.Sharp, ext: string, quality = 95): Promise<Buffer> {
  const q = Math.max(60, Math.min(100, Math.round(Number.isFinite(quality) ? quality : 95)));
  if (ext === 'jpg') return img.flatten({ background: '#ffffff' }).jpeg({ quality: q, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
  if (ext === 'webp') return img.webp({ quality: q }).toBuffer();
  if (ext === 'tif') return img.tiff({ compression: 'lzw' }).toBuffer();
  return img.png({ compressionLevel: 6 }).toBuffer();
}

/**
 * R18 N1: one writer for every save — save-output's exclusive write (same off-limits rule, `_2`, `_3`… never
 * replaces a file), then the file is recorded (outside the library) so GET save-output?file= serves it, or gets its
 * owner sidecar (library, like save-output). Returns the name written.
 */
async function writeExclusive(folder: string, fileName: string, data: Buffer, projectId?: string): Promise<string> {
  let name: string;
  try {
    name = await writeExclusiveSaved(folder, fileName, data);
  } catch (err) {
    if (err instanceof SaveOutputError) throw new ExpandError(err.message, err.status);
    throw err;
  }
  const library = path.resolve(folder) === path.resolve(generatedDir());
  if (!library) await rememberSavedFile(path.join(folder, name));
  const owner = library ? cleanProjectId(projectId) : null;
  if (owner) {
    await fs.writeFile(path.join(folder, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(owner)), { flag: 'wx' }).catch(() => {});
  }
  return name;
}

const ALIGN_SIZE = 192;

/**
 * Model output → canvas-sized base layer. The model's redraw of the original is
 * located (scale + shift search on small grey copies, lib/expand/align.ts) and the
 * whole output is warped by the inverse, then given the original's exposure and
 * colour, so lines and tones run straight through the seam.
 */
export async function fitModelOutput(
  modelImage: Buffer,
  sourceOriented: Buffer,
  canvas: Size,
  rect: Rect,
  visible: Rect | null,
  frame: Size,
  offset: { x: number; y: number },
): Promise<{ base: Buffer; correction?: { scale: number; dx: number; dy: number; colour: boolean } }> {
  const full = await sharp(modelImage).removeAlpha().resize(frame.w, frame.h, { fit: 'fill', kernel: 'lanczos3' }).png({ compressionLevel: 1 }).toBuffer();
  const plain = () => sharp(full).extract({ left: offset.x, top: offset.y, width: canvas.w, height: canvas.h });
  if (!visible || visible.w < 16 || visible.h < 16) return { base: await plain().png({ compressionLevel: 1 }).toBuffer() };

  // The original as it sits on the canvas (visible part), flattened like the upload.
  const placed = await sharp(sourceOriented)
    .flatten({ background: NEUTRAL_FILL })
    .resize(rect.w, rect.h, { fit: 'fill' })
    .extract({ left: visible.x - rect.x, top: visible.y - rect.y, width: visible.w, height: visible.h })
    .png({ compressionLevel: 1 })
    .toBuffer();

  const q = Math.min(1, ALIGN_SIZE / Math.max(visible.w, visible.h));
  const ow = Math.max(8, Math.round(visible.w * q));
  const oh = Math.max(8, Math.round(visible.h * q));
  const mw = Math.max(8, Math.round(frame.w * q));
  const mh = Math.max(8, Math.round(frame.h * q));
  const [origSmall, modelSmall] = await Promise.all([
    sharp(placed).resize(ow, oh, { fit: 'fill' }).greyscale().raw().toBuffer(),
    sharp(full).resize(mw, mh, { fit: 'fill' }).greyscale().raw().toBuffer(),
  ]);
  const smallRect = { x: (offset.x + visible.x) * (mw / frame.w), y: (offset.y + visible.y) * (mh / frame.h), w: ow * (mw / frame.w) / q, h: oh * (mh / frame.h) / q };
  const al = findAlignment({ data: modelSmall, w: mw, h: mh }, { data: origSmall, w: ow, h: oh }, { ...smallRect, w: ow, h: oh });

  let warped: sharp.Sharp = plain();
  let geometry: { scale: number; dx: number; dy: number } | undefined;
  if (alignmentHelps(al)) {
    // B(p) = M(c + s·(p − c) + d)  →  M scaled by 1/s, read at p + c/s − c + d/s.
    const s = al.scale;
    const d = { x: al.dx * (frame.w / mw), y: al.dy * (frame.h / mh) };
    const c = { x: offset.x + visible.x + visible.w / 2, y: offset.y + visible.y + visible.h / 2 };
    const e = { x: c.x / s - c.x + d.x / s, y: c.y / s - c.y + d.y / s };
    const sw = Math.max(1, Math.round(frame.w / s));
    const sh = Math.max(1, Math.round(frame.h / s));
    const left = Math.round(offset.x + e.x);
    const top = Math.round(offset.y + e.y);
    const pad = Math.ceil(Math.max(0, -left, -top, left + canvas.w - sw, top + canvas.h - sh)) + 2;
    const scaled = await sharp(full).resize(sw, sh, { fit: 'fill', kernel: 'lanczos3' })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'mirror' })
      .png({ compressionLevel: 1 })
      .toBuffer();
    warped = sharp(scaled).extract({ left: left + pad, top: top + pad, width: canvas.w, height: canvas.h });
    geometry = { scale: s, dx: Math.round(d.x * 10) / 10, dy: Math.round(d.y * 10) / 10 };
  }
  let base = await warped.png({ compressionLevel: 1 }).toBuffer();

  // Colour: compare the redraw and the original over the original's area.
  const [redrawPx, origPx] = await Promise.all([
    sharp(base).extract({ left: visible.x, top: visible.y, width: visible.w, height: visible.h }).resize(96, 96, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }),
    sharp(placed).removeAlpha().resize(96, 96, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }),
  ]);
  const t = colourTransfer(channelStats(redrawPx.data, redrawPx.info.channels), channelStats(origPx.data, origPx.info.channels));
  if (t.needed) base = await sharp(base).linear(t.a, t.b).png({ compressionLevel: 1 }).toBuffer();

  if (!geometry && !t.needed) return { base };
  return { base, correction: { scale: geometry?.scale ?? 1, dx: geometry?.dx ?? 0, dy: geometry?.dy ?? 0, colour: t.needed } };
}

/** '#1a1a1a' → rgb; anything else → black. */
export function hexColour(v: unknown): { r: number; g: number; b: number } {
  const m = typeof v === 'string' ? /^#?([0-9a-f]{6})$/i.exec(v.trim()) : null;
  if (!m) return { r: 0, g: 0, b: 0 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export interface ExpandDeps {
  callModel: ModelCaller;
  apiKey: string;
}

export async function runExpand(req: ExpandRequest, deps: ExpandDeps): Promise<ExpandResult | ExpandPlan> {
  const started = Date.now();
  const source = await loadSource(req.source);
  const plan = await planExpand(req, source);
  if (req.dryRun) return plan;

  const { canvas, rect } = plan;
  const visible = visiblePart(canvas, rect);
  const covered = coverage(canvas, rect).covered;
  const keepOriginal = plan.keepOriginal;
  let base: Buffer;
  let model: string | undefined;
  let fellBackFrom: string | undefined;
  let correction: ExpandResult['correction'];

  let masked = false;
  const sent = plan.needsModel ? extendCall(req.model, plan.imageSize, canvas, rect) : null;
  if (sent?.masked) {
    if (!deps.apiKey) throw new ExpandError('Google API key required — add it in Settings → AI Provider.', 400);
    // R18 FIX O2: Nano Banana 3 ≤ 2K = the hard mask. Base = the output canvas (scaled into the mask budget), grey
    // where new, the original where it sits; mask white (editable) everywhere except the original's visible part.
    const mp = nb3MaskPlan(canvas, rect);
    const s = mp.scale;
    const keep = keptArea(mp.base, rect, s);
    const layers: sharp.OverlayOptions[] = [];
    if (keep) {
      const piece = await sharp(source.buffer)
        .flatten({ background: NEUTRAL_FILL })
        .resize(keep.rw, keep.rh, { fit: 'fill' })
        .extract({ left: keep.x - keep.rx, top: keep.y - keep.ry, width: keep.w, height: keep.h })
        .png()
        .toBuffer();
      layers.push({ input: piece, left: keep.x, top: keep.y });
    }
    const basePic = await sharp({ create: { width: mp.base.w, height: mp.base.h, channels: 3, background: NEUTRAL_FILL } })
      .composite(layers).png().toBuffer();
    const mask = await maskPng(mp.base, keep);
    const call: ExtendModelCall = {
      apiKey: deps.apiKey, model: NB3_EXTEND_MODEL, prompt: plan.prompt,
      image: { mime: 'image/png', data: basePic }, mask: { mime: 'image/png', data: mask },
      aspectRatio: plan.frame.ratio, imageSize: '2K',
    };
    const result = await deps.callModel(call);
    model = result.model;
    masked = true;
    const fitted = await fitModelOutput(result.image, source.buffer, canvas, rect, visible, canvas, { x: 0, y: 0 });
    base = fitted.base;
    correction = fitted.correction;
  } else if (plan.needsModel) {
    if (!deps.apiKey) throw new ExpandError('Google API key required — add it in Settings → AI Provider.', 400);
    // 1. The frame the model sees: grey everywhere new, the original where it sits.
    const { frame, offset } = modelFrame(canvas, req.model);
    const u = Math.min(1, UPLOAD_LONG_EDGE / Math.max(frame.w, frame.h));
    const fw = Math.max(1, Math.round(frame.w * u));
    const fh = Math.max(1, Math.round(frame.h * u));
    const layers: sharp.OverlayOptions[] = [];
    if (visible) {
      const rw = Math.max(1, Math.round(rect.w * u));
      const rh = Math.max(1, Math.round(rect.h * u));
      const left = Math.round((offset.x + rect.x) * u);
      const top = Math.round((offset.y + rect.y) * u);
      const cx0 = Math.max(0, -left);
      const cy0 = Math.max(0, -top);
      const cw = Math.min(rw - cx0, fw - Math.max(0, left));
      const ch = Math.min(rh - cy0, fh - Math.max(0, top));
      if (cw > 0 && ch > 0) {
        const piece = await sharp(source.buffer)
          .flatten({ background: NEUTRAL_FILL })
          .resize(rw, rh, { fit: 'fill' })
          .extract({ left: cx0, top: cy0, width: cw, height: ch })
          .png()
          .toBuffer();
        layers.push({ input: piece, left: Math.max(0, left), top: Math.max(0, top) });
      }
    }
    const upload = await sharp({ create: { width: fw, height: fh, channels: 3, background: NEUTRAL_FILL } })
      .composite(layers)
      .jpeg({ quality: 92 })
      .toBuffer();

    // 2. Generate.
    const result = await deps.callModel({
      apiKey: deps.apiKey,
      model: req.model,
      prompt: plan.prompt,
      image: { mime: 'image/jpeg', data: upload },
      aspectRatio: plan.frame.ratio,
      imageSize: plan.imageSize,
      temperature: req.temperature,
      seed: req.seed,
    });
    model = result.model;
    fellBackFrom = (result as { fellBackFrom?: string }).fellBackFrom;

    // 3. Back to full size, lined up with the original, cut to the canvas, colour-matched.
    const fitted = await fitModelOutput(result.image, source.buffer, canvas, rect, visible, frame, offset);
    base = fitted.base;
    correction = fitted.correction;
  } else {
    const bg = plan.fit === 'fit' ? hexColour(req.fitColour) : NEUTRAL_FILL;
    base = await sharp({ create: { width: canvas.w, height: canvas.h, channels: 3, background: bg } }).png().toBuffer();
  }

  // 4. Lay the original back, feathered only where it meets new pixels.
  let out = sharp(base);
  if (visible && (keepOriginal || !plan.needsModel)) {
    const piece = await sharp(source.buffer)
      .ensureAlpha()
      .resize(rect.w, rect.h, { fit: 'fill', kernel: 'lanczos3' })
      .extract({ left: visible.x - rect.x, top: visible.y - rect.y, width: visible.w, height: visible.h })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const feather = !plan.needsModel ? 0 : Math.max(0, Math.min(256, Number(req.feather ?? 24)));
    featherAlpha(piece.data, piece.info.width, piece.info.height, feather, {
      left: visible.x > 0,
      top: visible.y > 0,
      right: visible.x + visible.w < canvas.w,
      bottom: visible.y + visible.h < canvas.h,
    });
    out = sharp(base).composite([{
      input: piece.data,
      raw: { width: piece.info.width, height: piece.info.height, channels: 4 },
      left: visible.x,
      top: visible.y,
    }]);
  }
  // composite() is applied at output time; materialise before encoding so encoders see one image.
  const flat = await out.png({ compressionLevel: 1 }).toBuffer();
  const ext = path.extname(plan.fileName).slice(1);
  const encoded = await encode(sharp(flat), ext, Number(req.quality ?? 95));
  let folder = plan.folder;
  let fileName: string;
  let keptInLibrary: ExpandResult['keptInLibrary'];
  try {
    fileName = await writeExclusive(plan.folder, plan.fileName, encoded, req.projectId);
  } catch (err) {
    // R18 FIX O4 (BRK-04): the model was PAID and the chosen folder refused the file (provider offline, dangling link,
    // disk full, name too long…). Keep the picture in the Library (as Generate does); the runner then stops the batch.
    if (!plan.needsModel) throw err;
    const reason = err instanceof Error ? err.message : String(err);
    const lib = generatedDir();
    if (path.resolve(plan.folder) === path.resolve(lib)) throw new PaidNotSavedError(`Paid, but the picture could not be saved: ${reason}`);
    try {
      await fs.mkdir(lib, { recursive: true });
      const taken = await existsIn(lib);
      const libName = uniqueName(libraryStem(path.basename(plan.fileName, path.extname(plan.fileName))), ext, (f) => taken.has(f));
      fileName = await writeExclusive(lib, libName, encoded, req.projectId);
    } catch (err2) {
      throw new PaidNotSavedError(`Paid, but the picture could not be saved: ${reason} (and not in the Library either: ${err2 instanceof Error ? err2.message : String(err2)})`);
    }
    folder = lib;
    keptInLibrary = { wanted: plan.folder, reason };
  }
  const outputPath = path.join(folder, fileName);
  const thumbBuf = await sharp(flat).resize(640, 640, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
  const library = folder === generatedDir();

  return {
    ...plan,
    folder,
    fileName,
    outputPath,
    model,
    ...(fellBackFrom ? { fellBackFrom } : {}),
    ...(masked ? { masked: true } : {}),
    ...(keptInLibrary ? { keptInLibrary } : {}),
    correction,
    generated: plan.needsModel,
    url: library ? `/generated/${encodeURIComponent(fileName)}` : undefined,
    thumb: `data:image/jpeg;base64,${thumbBuf.toString('base64')}`,
    bytes: encoded.length,
    ms: Date.now() - started,
  };
}


// ── R18 FIX O2: the Nano Banana 3 hard-mask call ──────────────────────────────────────────────────────────────────

/** A model call that may carry the hard mask (white = the model may paint; same size as `image`, PNG). */
export interface ExtendModelCall extends ModelCall {
  mask?: { mime: 'image/png'; data: Buffer };
}

/** The part of the mask base the original covers (whole px, inside the base), and the scaled original's own box. */
export function keptArea(base: Size, rect: Rect, scale: number): { x: number; y: number; w: number; h: number; rx: number; ry: number; rw: number; rh: number } | null {
  const rx = Math.round(rect.x * scale); const ry = Math.round(rect.y * scale);
  const rw = Math.max(1, Math.round(rect.w * scale)); const rh = Math.max(1, Math.round(rect.h * scale));
  const x = Math.max(0, rx); const y = Math.max(0, ry);
  const w = Math.min(base.w, rx + rw) - x; const h = Math.min(base.h, ry + rh) - y;
  return w > 0 && h > 0 ? { x, y, w, h, rx, ry, rw, rh } : null;
}

/** Binary PNG mask: white (255) = new area the model paints, black (0) = the original (kept). */
export async function maskPng(base: Size, keep: { x: number; y: number; w: number; h: number } | null): Promise<Buffer> {
  const white = sharp({ create: { width: base.w, height: base.h, channels: 3, background: { r: 255, g: 255, b: 255 } } });
  if (!keep) return white.png().toBuffer();
  const black = await sharp({ create: { width: keep.w, height: keep.h, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer();
  return sharp(await white.png().toBuffer()).composite([{ input: black, left: keep.x, top: keep.y }]).png().toBuffer();
}

/**
 * One Nano Banana 3 hard-mask edit through the Interactions API (lib/nb3/ops body). Errors come back as the same
 * structured ModelError the plain caller throws: model missing → 502 model-unavailable; a 200 without a picture is
 * billed → 422 no-picture; key / quota → 401/403/429; Google 5xx → 502 (the runner stops the batch).
 */
export function makeNb3MaskCaller(fetchImpl: typeof fetch = fetch, onUsage?: UsageSink): (call: ExtendModelCall) => Promise<ModelResult> {
  return async (call) => {
    if (!call.mask) throw new ModelError('a masked call needs its mask', 400, NB3_EXTEND_MODEL);
    const body = buildInteraction({
      kind: 'edit',
      image: { mime: call.image.mime, data: call.image.data.toString('base64') },
      mask: { mime: 'image/png', data: call.mask.data.toString('base64') },
      prompt: call.prompt, size: '2K', thinking: 'medium',
    });
    let resp: Response;
    try {
      resp = await fetchImpl(INTERACTIONS_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': call.apiKey }, body: JSON.stringify(body),
      });
    } catch (err) {
      throw new ModelError(`Google API unreachable: ${scrub(err instanceof Error ? err.message : String(err), call.apiKey)}`, 502, NB3_EXTEND_MODEL);
    }
    const json: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const message = scrub(String(json?.error?.message ?? `HTTP ${resp.status}`), call.apiKey);
      if (resp.status === 401 || /api key not valid/i.test(message)) throw new ModelError(message, 401, NB3_EXTEND_MODEL);
      if (resp.status === 429 || /quota|rate limit/i.test(message)) throw new ModelError(`Google quota or rate limit: ${message}`, 429, NB3_EXTEND_MODEL);
      if (isNb3ModelUnavailable(resp.status, message)) {
        throw new ModelError(`${NB3_EXTEND_MODEL}: ${message}`, 502, NB3_EXTEND_MODEL, 'model-unavailable', [NB3_EXTEND_MODEL]);
      }
      throw new ModelError(`${NB3_EXTEND_MODEL}: ${message}`, resp.status >= 500 ? 502 : resp.status, NB3_EXTEND_MODEL, undefined, [NB3_EXTEND_MODEL]);
    }
    const parsed = parseInteraction(json);
    if (onUsage) {
      try { await onUsage({ model: NB3_EXTEND_MODEL, tokens: tokensFromInteraction(parsed.usage), images: parsed.images.length }); } catch { /* never fail the call */ }
    }
    const img = parsed.images[0];
    if (!img) {
      throw new ModelError(`${NB3_EXTEND_MODEL} returned no image${parsed.text ? `: ${parsed.text.slice(0, 160)}` : ''}`, 422, NB3_EXTEND_MODEL, 'no-picture', [NB3_EXTEND_MODEL], true);
    }
    return { image: Buffer.from(img.data, 'base64'), mime: img.mime, model: NB3_EXTEND_MODEL, text: parsed.text };
  };
}

/** The route's caller: a call with a mask goes to Nano Banana 3's masked edit, every other one to generateContent. */
export function makeExtendCaller(plain: ModelCaller, masked: (call: ExtendModelCall) => Promise<ModelResult>): ModelCaller {
  return (call) => ((call as ExtendModelCall).mask ? masked(call as ExtendModelCall) : plain(call));
}

// ── R18 FIX O1: how many pictures a Source box holds (owner-only, read-only, cached by folder mtime) ─────────────

interface CountEntry { count: number; truncated: boolean; stamps: [string, number][]; at: number }
const COUNT_CACHE = new Map<string, CountEntry>();
const COUNT_TTL_MS = 60_000;

async function mtimeOf(p: string): Promise<number> {
  try { return (await fs.stat(p)).mtimeMs; } catch { return -1; }
}

/**
 * The number of pictures `/api/expand/list` would hand the runner for these Source lines (the SAME listing — so the
 * quote equals what the runner makes). Cached per (lines, recursive, template) while every listed folder keeps its
 * mtime (a picture added or removed changes its folder's mtime), at most a minute.
 */
export async function countSourcePictures(
  lines: string[], opts: { recursive?: boolean; nameTemplate?: string } = {}, now = Date.now(),
): Promise<{ count: number; truncated: boolean; cached: boolean }> {
  const key = JSON.stringify([lines, !!opts.recursive, opts.nameTemplate ?? '']);
  const hit = COUNT_CACHE.get(key);
  if (hit && now - hit.at < COUNT_TTL_MS) {
    const same = (await Promise.all(hit.stamps.map(async ([p, m]) => (await mtimeOf(p)) === m))).every(Boolean);
    if (same) return { count: hit.count, truncated: hit.truncated, cached: true };
  }
  const { listPictures } = await import('./api');
  const listed = await listPictures(lines, { recursive: opts.recursive === true, nameTemplate: opts.nameTemplate });
  const dirs = new Set<string>(listed.files.map((f) => f.folder));
  for (const l of lines) { try { dirs.add(cleanUserPath(l)); } catch { /* refused line: listed as an error */ } }
  const stamps: [string, number][] = await Promise.all([...dirs].map(async (d) => [d, await mtimeOf(d)] as [string, number]));
  COUNT_CACHE.set(key, { count: listed.files.length, truncated: listed.truncated, stamps, at: now });
  if (COUNT_CACHE.size > 200) COUNT_CACHE.delete(COUNT_CACHE.keys().next().value as string);
  return { count: listed.files.length, truncated: listed.truncated, cached: false };
}

/** Tests: forget the folder counts. */
export function forgetSourceCounts(): void { COUNT_CACHE.clear(); }
