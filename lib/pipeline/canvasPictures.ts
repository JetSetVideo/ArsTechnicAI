import type { Asset, FileNode } from '@/types';
import { projectsToAdopt, type ListedProject } from '@/lib/storage/reconcileRules';
import { projectPathFromName, slugifyProjectName } from '@/utils/project';

/** A picture that actually sits on a project's canvas. */
export interface CanvasPicture {
  nodeId: string;
  nodeTitle: string;
  variantId: string;
  name: string;
  src: string;
  updatedAt: number;
  /** pictureKey of the ORIGINAL src (the API swaps data URLs for previews, the key stays). */
  key?: string;
  /** A file a Generate run saved (version `meta.generated`): listed as its own row, one per file. */
  generated?: boolean;
}

export interface CanvasProjectPictures {
  projectId: string;
  projectName: string;
  updatedAt: number;
  pictures: CanvasPicture[];
  /** Every picture this project's canvas has held (G2): still listed after its node is deleted. */
  held?: HeldPicture[];
}

/**
 * One entry of the project's durable picture record (`.ars-data/held-pictures-<id>.json`).
 * Small on purpose: a file URL, a name, the node it came from and when — never inline data.
 */
export interface HeldPicture {
  /** Identity: the src for files; a fingerprint of the data URL a file was made from. */
  key: string;
  /** File URL (`/generated/…`, `/api/files/…`, http). Never a data: URL. */
  src: string;
  name: string;
  nodeId: string;
  nodeTitle: string;
  heldAt: number;
  /**
   * Set while the file sits in the Trash (id of the trash entry). The entry stays in the record so a
   * restore brings the picture back into every project folder that listed it (D2).
   */
  trashedId?: string;
  /** Computed by the API, never stored: the file is missing or trashed, so the row is hidden. */
  gone?: boolean;
}

/** Records never hold more than this many pictures (oldest go first). */
export const MAX_HELD_PICTURES = 5000;
const MAX_FIELD = 2048;

// ── R15.2 FIX F3 (BRK2-02): data pictures are identified by a SHA-256 of their WHOLE content ──────────────────────
// The old key sampled 64 + 64 + 16×16 chars: two different pictures of one length that differ elsewhere shared a key,
// and the second one was silently replaced by the first one's library file. A full hash cannot collide in practice.
// Synchronous (pictureKey is used in selectors and store subscribers), memoised per string so a picture is hashed once.

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 of bytes, lower-case hex (FIPS 180-4; checked against the standard test vectors in tests/lib/r152-ingest). */
export function sha256Hex(bytes: Uint8Array): string {
  const len = bytes.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const bits = len * 8;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(bits / 0x100000000));
  view.setUint32(total - 4, bits >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const a = w[i - 15]; const b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h[0]; let b = h[1]; let c = h[2]; let d = h[3]; let e = h[4]; let f = h[5]; let g = h[6]; let k = h[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  }
  let out = '';
  for (let i = 0; i < 8; i += 1) out += h[i].toString(16).padStart(8, '0');
  return out;
}

/** Memo: data URL → hash. Bounded by entries AND by characters held (the strings are kept as keys). */
const HASH_MEMO = new Map<string, string>();
const HASH_MEMO_ENTRIES = 256;
const HASH_MEMO_CHARS = 64 * 1024 * 1024;
let hashMemoChars = 0;

/** SHA-256 (hex) of a data URL's whole text — the content identity of an inline picture. Memoised. */
export function dataPictureHash(src: string): string {
  const hit = HASH_MEMO.get(src);
  if (hit !== undefined) {
    HASH_MEMO.delete(src); HASH_MEMO.set(src, hit); // most recently used last
    return hit;
  }
  const hex = sha256Hex(new TextEncoder().encode(src));
  HASH_MEMO.set(src, hex);
  hashMemoChars += src.length;
  while (HASH_MEMO.size > HASH_MEMO_ENTRIES || (hashMemoChars > HASH_MEMO_CHARS && HASH_MEMO.size > 1)) {
    const oldest = HASH_MEMO.keys().next().value as string;
    HASH_MEMO.delete(oldest);
    hashMemoChars -= oldest.length;
  }
  return hex;
}

/**
 * Stable identity of a picture. Files are their URL (query dropped); data URLs are `data:<length>:<sha-256 of the
 * whole data URL>` (F3: never a sample — equal keys mean equal pictures).
 */
export function pictureKey(src: string): string {
  if (!src.startsWith('data:')) return src.split('?')[0];
  return `data:${src.length}:${dataPictureHash(src)}`;
}

/** A record entry may only point at a file: no data: or blob: URLs, no odd schemes. */
export function isRecordableSrc(src: unknown): src is string {
  if (typeof src !== 'string' || !src || src.length > MAX_FIELD) return false;
  if (!(src.startsWith('/') || /^https?:\/\//i.test(src)) || src.startsWith('//')) return false;
  return isPictureSrc(src);
}

/** Canvas pictures → record entries (file pictures only; data URLs must be saved as files first). */
export function heldFromPictures(pictures: CanvasPicture[], now: number): HeldPicture[] {
  return pictures
    .filter((picture) => isRecordableSrc(picture.src))
    .map((picture) => ({
      key: pictureKey(picture.src),
      src: picture.src,
      name: picture.name,
      nodeId: picture.nodeId,
      nodeTitle: picture.nodeTitle,
      heldAt: now,
    }));
}

const clip = (value: unknown, fallback = ''): string => (
  typeof value === 'string' ? value.slice(0, 256) : fallback
);

/** Untrusted JSON (request body, file on disk) → valid record entries. */
export function sanitizeHeld(raw: unknown): HeldPicture[] {
  if (!Array.isArray(raw)) return [];
  const out: HeldPicture[] = [];
  for (const entry of raw.slice(0, MAX_HELD_PICTURES * 2)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (!isRecordableSrc(e.src)) continue;
    const key = typeof e.key === 'string' && e.key && e.key.length <= MAX_FIELD ? e.key : pictureKey(e.src);
    out.push({
      key,
      src: e.src,
      name: clip(e.name) || fileName(e.src) || 'Picture',
      nodeId: clip(e.nodeId),
      nodeTitle: clip(e.nodeTitle, 'Untitled') || 'Untitled',
      heldAt: typeof e.heldAt === 'number' && Number.isFinite(e.heldAt) ? e.heldAt : 0,
      ...(typeof e.trashedId === 'string' && /^[a-z0-9-]{8,64}$/.test(e.trashedId) ? { trashedId: e.trashedId } : {}),
    });
  }
  return out;
}

/**
 * Adds pictures to a record. Only ever grows (forgetHeld is the one way out): an entry seen
 * before keeps its first `heldAt`. `changed` is false when nothing new arrived, so callers can
 * skip the disk write.
 */
export function mergeHeld(record: HeldPicture[], incoming: HeldPicture[]): { pictures: HeldPicture[]; changed: boolean } {
  const byKey = new Map(record.map((entry) => [entry.key, entry] as const));
  const srcs = new Set(record.map((entry) => entry.src));
  let changed = false;
  for (const entry of incoming) {
    if (byKey.has(entry.key) || srcs.has(entry.src)) continue;
    byKey.set(entry.key, entry);
    srcs.add(entry.src);
    changed = true;
  }
  let pictures = [...byKey.values()];
  if (pictures.length > MAX_HELD_PICTURES) {
    pictures = [...pictures].sort((a, b) => b.heldAt - a.heldAt).slice(0, MAX_HELD_PICTURES);
    changed = true;
  }
  return { pictures, changed };
}

/** Drops entries by key or src — an Explorer "Remove from this folder" (the file stays on disk). */
export function forgetHeld(record: HeldPicture[], keysOrSrcs: Iterable<string>): HeldPicture[] {
  const gone = new Set(keysOrSrcs);
  return record.filter((entry) => !gone.has(entry.key) && !gone.has(entry.src));
}

/** Record entries whose picture is no longer on the canvas (matched by key, src or file name). */
export function keptPictures(held: HeldPicture[], onCanvas: CanvasPicture[]): HeldPicture[] {
  const keys = new Set<string>();
  const names = new Set<string>();
  for (const picture of onCanvas) {
    keys.add(picture.key ?? pictureKey(picture.src));
    keys.add(picture.src);
    const named = fileName(picture.src);
    if (named) names.add(named);
  }
  const seen = new Set<string>();
  return held.filter((entry) => {
    if (entry.gone || entry.trashedId) return false;
    if (seen.has(entry.key)) return false;
    seen.add(entry.key);
    if (keys.has(entry.key) || keys.has(entry.src)) return false;
    const named = fileName(entry.src);
    return !(named && names.has(named));
  });
}

/** Renames an entry's label (D9). Same array back when nothing changed. */
export function renameHeld(record: HeldPicture[], keyOrSrc: string, name: string): HeldPicture[] {
  const label = name.trim().slice(0, 256);
  if (!label) return record;
  let changed = false;
  const next = record.map((entry) => {
    if ((entry.key !== keyOrSrc && entry.src !== keyOrSrc) || entry.name === label) return entry;
    changed = true;
    return { ...entry, name: label };
  });
  return changed ? next : record;
}

/** The bare file name of a `/generated/<name>` (or `/api/files/generated/<name>`) URL, else ''. */
export function generatedFileName(src: string): string {
  const m = /^\/(?:api\/files\/)?generated\/([^/?#]+)(?:[?#].*)?$/.exec(src || '');
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return ''; }
}

/** Does this entry point at that generated file (or at that exact src)? */
function sameFile(entry: { src: string; key?: string }, srcOrName: string): boolean {
  const name = generatedFileName(srcOrName) || (srcOrName.includes('/') ? '' : srcOrName);
  if (name && generatedFileName(entry.src) === name) return true;
  return entry.src === srcOrName || entry.key === srcOrName;
}

/** The file went to the Trash: mark (never drop) every entry for it, so a restore can bring it back. */
export function markHeldTrashed(record: HeldPicture[], fileName: string, trashId: string): HeldPicture[] {
  let changed = false;
  const next = record.map((entry) => {
    if (!sameFile(entry, fileName) || entry.trashedId === trashId) return entry;
    changed = true;
    return { ...entry, trashedId: trashId };
  });
  return changed ? next : record;
}

/**
 * The trash entry came back: clear its mark and point the entry at the restored file (a restore can
 * rename `x.png` → `x (restored).png` when the name was taken meanwhile).
 */
export function restoreHeldFromTrash(record: HeldPicture[], trashId: string, newSrc?: string): HeldPicture[] {
  let changed = false;
  const next = record.map((entry) => {
    const marked = entry.trashedId === trashId;
    // Only marked entries follow the file: an unmarked entry for the same name was recorded after
    // the trash and points at the NEW file of that name.
    if (!marked) return entry;
    const moved = !!newSrc && generatedFileName(newSrc) !== generatedFileName(entry.src);
    changed = true;
    const { trashedId: _drop, ...rest } = entry;
    if (!newSrc || !moved) return rest;
    return { ...rest, src: newSrc, key: entry.key === entry.src ? pictureKey(newSrc) : entry.key };
  });
  return changed ? next : record;
}

/** The trash entry was deleted for good: its record entries can never come back. */
export function dropHeldTrashed(record: HeldPicture[], trashId: string): HeldPicture[] {
  const next = record.filter((entry) => entry.trashedId !== trashId);
  return next.length === record.length ? record : next;
}

export interface PictureUsage {
  /** Other projects whose record lists the file (not trashed). */
  records: string[];
  /** Projects whose canvas (saved draft or the live canvas) holds the file. */
  canvases: string[];
  /** Explorer/Library rows (file-store paths) that list the file. */
  listings: string[];
}

export const pictureUsageIsFree = (usage: PictureUsage): boolean => (
  usage.records.length === 0 && usage.canvases.length === 0 && usage.listings.length === 0
);

/**
 * Who else uses this file (D1). Moving a kept picture's FILE to the Trash is offered only when
 * nobody does: the file is global (`/generated`), so other projects' folders, canvases and the
 * Library would lose it too.
 */
export function pictureUsage(
  src: string,
  projectId: string,
  records: Record<string, HeldPicture[]>,
  canvases: Record<string, PictureNode[]>,
): Omit<PictureUsage, 'listings'> {
  const usedBy = (list: { src: string; key?: string }[]) => list.some((entry) => sameFile(entry, src));
  return {
    records: Object.entries(records)
      .filter(([id, held]) => id !== projectId && usedBy(held.filter((entry) => !entry.trashedId)))
      .map(([id]) => id),
    canvases: Object.entries(canvases)
      .filter(([, nodes]) => usedBy(picturesFromNodes(nodes)))
      .map(([id]) => id),
  };
}

/** File-store rows (real files, not display rows) that list this generated file (D8 / D1 Library check). */
export function filesListingPicture(roots: FileNode[], src: string): string[] {
  const name = generatedFileName(src) || fileName(src);
  if (!name) return [];
  const out: string[] = [];
  const walk = (nodes: FileNode[]) => {
    for (const node of nodes) {
      if (node.type === 'folder') { walk(node.children ?? []); continue; }
      if (node.path.includes(CANVAS_FILE_SEGMENT) || node.path.includes(KEPT_FILE_SEGMENT)) continue;
      const asset = node.asset;
      const refs = [asset?.thumbnail, (asset as unknown as Record<string, unknown> | undefined)?.dataUrl, (asset as unknown as Record<string, unknown> | undefined)?.url]
        .filter((v): v is string => typeof v === 'string');
      const diskName = typeof asset?.id === 'string' && asset.id.startsWith('disk-') ? asset.id.slice(5) : '';
      if (refs.some((ref) => (generatedFileName(ref) || '') === name) || diskName === name) out.push(node.path);
    }
  };
  walk(roots);
  return out;
}

interface PictureVariant {
  id: string;
  label?: string;
  image?: string;
  updatedAt?: number;
  createdAt?: number;
  meta?: Record<string, unknown>;
}

export interface PictureNode {
  id: string;
  title?: string;
  params?: Record<string, unknown>;
  variants?: PictureVariant[];
}

const PICTURE_EXT = /\.(png|jpe?g|webp|gif|bmp|svg|avif|mp4|webm|mov)$/i;

export function isPictureSrc(src: string): boolean {
  if (src.startsWith('data:image/') || src.startsWith('data:video/')) return true;
  return PICTURE_EXT.test(src.split('?')[0]);
}

function fileName(src: string): string {
  if (!src.startsWith('/') && !src.startsWith('http')) return '';
  return src.split('/').pop()?.split('?')[0] || '';
}

/** Every image or video a node is holding, active variant first. */
export function picturesFromNodes(nodes: PictureNode[]): CanvasPicture[] {
  const pictures: CanvasPicture[] = [];
  const seen = new Set<string>();
  const add = (picture: CanvasPicture) => {
    if (!picture.src || seen.has(picture.src)) return;
    seen.add(picture.src);
    pictures.push({ ...picture, key: pictureKey(picture.src) });
  };

  for (const node of nodes) {
    const title = node.title || 'Untitled';
    for (const variant of node.variants || []) {
      const src = variant.image || '';
      if (!isPictureSrc(src)) continue;
      const generated = variant.meta?.generated === true;
      const savedName = typeof variant.meta?.name === 'string' ? variant.meta.name : '';
      add({
        nodeId: node.id,
        nodeTitle: title,
        variantId: variant.id,
        name: (generated && savedName) || fileName(src) || variant.label || title,
        src,
        updatedAt: variant.updatedAt || variant.createdAt || 0,
        ...(generated ? { generated: true } : {}),
      });
    }
    const file = node.params?.file;
    if (typeof file === 'string' && isPictureSrc(file)) {
      add({
        nodeId: node.id,
        nodeTitle: title,
        variantId: 'file',
        name: fileName(file) || title,
        src: file,
        updatedAt: 0,
      });
    }
    // Moodboard import stores the picture on `files` (one string, or a list).
    const extra = node.params?.files;
    const files = typeof extra === 'string' ? [extra] : Array.isArray(extra) ? extra : [];
    files.forEach((entry, index) => {
      if (typeof entry !== 'string' || !isPictureSrc(entry)) return;
      add({
        nodeId: node.id,
        nodeTitle: title,
        variantId: `files-${index}`,
        name: fileName(entry) || title,
        src: entry,
        updatedAt: 0,
      });
    });
  }
  return pictures;
}

/**
 * Canvases saved by another launch (another port, another browser profile)
 * that this list has never heard of. Empty drafts are not projects yet —
 * only a canvas that is actually holding a picture.
 */
export function canvasesToAdopt(
  knownIds: Iterable<string>,
  dismissedIds: Iterable<string>,
  canvases: CanvasProjectPictures[],
): ListedProject[] {
  return projectsToAdopt(
    knownIds,
    dismissedIds,
    canvases
      .filter((canvas) => canvas.pictures.length > 0)
      .map((canvas) => ({
        id: canvas.projectId,
        name: canvas.projectName,
        modifiedAt: canvas.updatedAt,
      })),
  );
}

/**
 * The card shows a canvas picture. A stored cover is kept only when that
 * exact image is still on the canvas.
 */
export function displayCover(stored: string | undefined, pictures: CanvasPicture[]): string | undefined {
  if (stored && pictures.some((picture) => picture.src === stored)) return stored;
  const newest = pictures.reduce<CanvasPicture | undefined>((best, picture) => (
    !best || picture.updatedAt >= best.updatedAt ? picture : best
  ), undefined);
  return newest?.src || stored;
}

export interface AssetPlace {
  label: string;
  detail: string;
}

/** Where a library file lives: Generated, Imports, the canvas, and so on. */
export function placeFromPath(path: string): AssetPlace {
  const parts = path.split('/').filter(Boolean);
  const titled = (part: string) => part ? part.charAt(0).toUpperCase() + part.slice(1) : 'Files';
  if (parts[0] === 'projects') {
    return { label: titled(parts[2] || 'project'), detail: parts[1] || '' };
  }
  if (parts[0] === 'generated' || parts[0] === 'imports' || parts[0] === 'library' || parts[0] === 'prompts' || parts[0] === 'exports') {
    return { label: titled(parts[0]), detail: parts[1] && parts[0] === 'library' ? parts[1] : '' };
  }
  if (parts.length >= 2) return { label: titled(parts[parts.length - 2]), detail: '' };
  return { label: 'Library', detail: '' };
}

export type PlacedAsset = Asset & { placeLabel: string; placeDetail: string };

function projectNameForPath(path: string, projects: { id: string; name: string }[]): string {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'projects' || !parts[1]) return '';
  const match = projects.find((project) => slugifyProjectName(project.name) === parts[1]);
  return match?.name || '';
}

const GENERIC_VERSION = /^v\d+$/i;

function isVideo(src: string): boolean {
  return src.startsWith('data:video/') || /\.(mp4|webm|mov)$/i.test(src);
}

/** One card per node. Versions of that node stay together instead of each being named "v1". */
function groupedCanvasAssets(canvas: CanvasProjectPictures, live: boolean): PlacedAsset[] {
  const byNode = new Map<string, CanvasPicture[]>();
  for (const picture of canvas.pictures) {
    const list = byNode.get(picture.nodeId) ?? [];
    list.push(picture);
    byNode.set(picture.nodeId, list);
  }
  const assets: PlacedAsset[] = [];
  for (const pictures of byNode.values()) {
    const sorted = [...pictures].sort((a, b) => b.updatedAt - a.updatedAt);
    const lead = sorted[0];
    const generic = sorted.every((picture) => GENERIC_VERSION.test(picture.name) || picture.name === lead.nodeTitle);
    assets.push({
      id: `canvas:${canvas.projectId}:${lead.nodeId}`,
      name: generic ? lead.nodeTitle : lead.name,
      type: isVideo(lead.src) ? 'video' : 'image',
      path: live
        ? `canvas://${canvas.projectId}/${lead.nodeId}`
        : `/unassigned/${canvas.projectId}/${lead.nodeId}`,
      createdAt: lead.updatedAt,
      modifiedAt: lead.updatedAt,
      thumbnail: lead.src,
      placeLabel: live ? 'Canvas' : 'No project',
      placeDetail: live ? canvas.projectName : 'Not on a current project',
      metadata: {
        source: live ? 'generated' : undefined,
        projectIds: live ? [canvas.projectId] : [],
        variationIds: sorted.map((picture) => picture.variantId),
        prompt: lead.nodeTitle,
      },
    });
  }
  return assets;
}

function alreadyListed(assets: PlacedAsset[], picture: CanvasPicture): boolean {
  const fromSrc = fileName(picture.src);
  const fromName = PICTURE_EXT.test(picture.name) ? picture.name : '';
  const named = fromSrc || fromName;
  return assets.some((asset) => (
    asset.thumbnail === picture.src
    || asset.path === picture.src
    || (named !== '' && (asset.name === named || asset.path.endsWith(`/${named}`)))
  ));
}

/** Folder files, plus every canvas picture that is not already one of those files. */
export function buildLibrary(
  assets: Iterable<Asset>,
  canvases: CanvasProjectPictures[],
  projects: { id: string; name: string }[] = [],
): PlacedAsset[] {
  const listed: PlacedAsset[] = [];
  for (const asset of assets) {
    const place = placeFromPath(asset.path || '');
    const projectName = projectNameForPath(asset.path || '', projects);
    const orphanFolder = (asset.path || '').startsWith('/projects/') && !projectName;
    listed.push({
      ...asset,
      placeLabel: place.label,
      placeDetail: orphanFolder ? 'Not on a current project' : (projectName || place.detail),
    });
  }
  const liveIds = new Set(projects.map((project) => project.id));
  for (const canvas of canvases) {
    const live = liveIds.has(canvas.projectId);
    for (const asset of groupedCanvasAssets(canvas, live)) {
      const pictures = canvas.pictures.filter((picture) => picture.nodeId === asset.id.split(':').pop());
      if (pictures.some((picture) => alreadyListed(listed, picture))) continue;
      listed.push(asset);
    }
  }
  return listed;
}

/** Files in this project's folders, plus pictures on its canvas. */
export function entriesForProject(
  projectId: string,
  projectName: string,
  assets: Iterable<Asset>,
  pictures: CanvasPicture[],
): PlacedAsset[] {
  const prefix = `/projects/${slugifyProjectName(projectName)}/`;
  const folder = buildLibrary(
    Array.from(assets).filter((asset) => (asset.path || '').startsWith(prefix)),
    [],
    [{ id: projectId, name: projectName }],
  );
  for (const asset of groupedCanvasAssets({ projectId, projectName, updatedAt: 0, pictures }, true)) {
    const nodeId = asset.id.split(':').pop();
    const group = pictures.filter((picture) => picture.nodeId === nodeId);
    if (group.some((picture) => alreadyListed(folder, picture))) continue;
    folder.push(asset);
  }
  return folder;
}

/** Display-only path. These files are the canvas pictures, not copies in the file store. */
export const CANVAS_FILE_SEGMENT = '/~canvas/';

const PLACEHOLDER_FOLDERS = new Set(['Generated', 'Exports']);

function filesUnder(nodes: FileNode[]): FileNode[] {
  return nodes.flatMap((node) => (node.type === 'file' ? [node] : filesUnder(node.children ?? [])));
}

function hasFile(node: FileNode): boolean {
  if (node.type === 'file') return true;
  return (node.children ?? []).some(hasFile);
}

/**
 * One row per canvas node (the picture currently shown on it) — except files a Generate run saved: each of those is
 * its own row (fidelity lane: "Run all" then "Run first item" are two files, the folder lists both).
 */
export function canvasPictureFiles(projectPath: string, projectId: string, projectName: string, pictures: CanvasPicture[]): FileNode[] {
  const saved = pictures.filter((p) => p.generated);
  const rest = pictures.filter((p) => !p.generated);
  const savedRows = [...saved].sort((a, b) => b.updatedAt - a.updatedAt).map((p): FileNode => {
    const id = `canvas:${projectId}:${p.nodeId}:${p.variantId}`;
    const path = `${projectPath}${CANVAS_FILE_SEGMENT}${p.nodeId}/${encodeURIComponent(p.variantId)}`;
    return {
      id,
      name: p.name,
      type: 'file' as const,
      path,
      asset: {
        id,
        name: p.name,
        type: isVideo(p.src) ? 'video' as const : 'image' as const,
        path,
        createdAt: p.updatedAt,
        modifiedAt: p.updatedAt,
        thumbnail: p.src,
        metadata: { projectIds: [projectId], prompt: p.nodeTitle },
      },
    };
  });
  return [...savedRows, ...groupedCanvasAssets({ projectId, projectName, updatedAt: 0, pictures: rest }, true).map((asset): FileNode => {
    const nodeId = asset.id.split(':').pop() || asset.id;
    const path = `${projectPath}${CANVAS_FILE_SEGMENT}${nodeId}`;
    return {
      id: asset.id,
      name: asset.name,
      type: 'file' as const,
      path,
      asset: {
        id: asset.id,
        name: asset.name,
        type: asset.type === 'video' ? 'video' : 'image',
        path,
        createdAt: asset.createdAt,
        modifiedAt: asset.modifiedAt,
        thumbnail: asset.thumbnail,
      },
    };
  })];
}

/**
 * Display-only path of a picture the canvas no longer holds but the project keeps (G2). Unlike
 * canvas rows these can be deleted from the Explorer: that moves the file to the Trash and drops
 * it from the record.
 */
export const KEPT_FILE_SEGMENT = '/~kept/';

/** One file row per kept picture (each version is its own file, newest first). */
export function keptPictureFiles(projectPath: string, projectId: string, held: HeldPicture[]): FileNode[] {
  return [...held].sort((a, b) => b.heldAt - a.heldAt).map((entry): FileNode => {
    const id = `kept:${projectId}:${entry.key}`;
    const path = `${projectPath}${KEPT_FILE_SEGMENT}${encodeURIComponent(entry.key)}`;
    const name = entry.name || fileName(entry.src) || entry.nodeTitle;
    return {
      id,
      name,
      type: 'file' as const,
      path,
      asset: {
        id,
        name,
        type: isVideo(entry.src) ? 'video' as const : 'image' as const,
        path,
        createdAt: entry.heldAt,
        modifiedAt: entry.heldAt,
        thumbnail: entry.src,
        metadata: { projectIds: [projectId], prompt: entry.nodeTitle },
      },
    };
  });
}

/** The record key a kept row stands for (`…/~kept/<encoded key>`), or null for other rows. */
export function keptKeyFromPath(rowPath: string): string | null {
  const at = rowPath.indexOf(KEPT_FILE_SEGMENT);
  if (at < 0) return null;
  try { return decodeURIComponent(rowPath.slice(at + KEPT_FILE_SEGMENT.length)); } catch { return null; }
}

export interface OpenProjectPictures {
  id: string;
  name: string;
  path: string;
  pictures: CanvasPicture[];
  /** The store holds this project: `pictures` is the canvas even when empty (all nodes deleted). */
  loaded?: boolean;
  /** Pictures recorded this session (not yet in the fetched list). */
  held?: HeldPicture[];
}

/**
 * The explorer's Projects folder follows the home list. Each project shows the
 * pictures on its canvas. Empty Generated and Exports placeholders are left
 * out, so a count of 2 is two pictures and not two vacant folders.
 */
export function mergeProjectPictures(
  roots: FileNode[],
  projects: { id: string; name: string }[],
  canvases: CanvasProjectPictures[],
  openProject: OpenProjectPictures | null,
): FileNode[] {
  if (projects.length === 0) return roots;
  return roots.map((node) => {
    if (node.type !== 'folder' || node.path !== '/projects') return node;
    const existing = node.children ?? [];
    const taken = new Set(existing.map((child) => child.path));
    const folders = projects.map((project) => {
      const isOpen = openProject?.id === project.id;
      const live = isOpen ? openProject.pictures : [];
      const savedCanvas = canvases.find((canvas) => canvas.projectId === project.id);
      const saved = savedCanvas?.pictures ?? [];
      // A loaded canvas is the truth even when empty; otherwise fall back to the saved draft.
      const pictures = (isOpen && openProject.loaded) || live.length > 0 ? live : saved;
      const held = mergeHeld(savedCanvas?.held ?? [], isOpen ? openProject.held ?? [] : []).pictures;
      const slugPath = projectPathFromName(project.name);
      const preferred = openProject?.id === project.id && openProject.path
        ? openProject.path
        : slugPath;
      // Match the stable id path first, then the open project's folder, so a
      // rename does not abandon the folder and leave the old name behind.
      const match = existing.find((child) => child.type === 'folder' && child.path === `/projects/${project.id}`)
        ?? (openProject?.id === project.id
          ? existing.find((child) => child.type === 'folder' && child.path === openProject.path)
          : undefined)
        ?? existing.find((child) => child.type === 'folder' && (child.path === preferred || child.path === slugPath))
        ?? existing.find((child) => child.type === 'folder' && child.name === project.name);
      const path = match?.path ?? (taken.has(preferred) ? `/projects/${project.id}` : preferred);
      taken.add(path);
      const base = match ?? {
        id: `project-folder:${project.id}`,
        name: project.name,
        type: 'folder' as const,
        path,
        children: [],
      };
      const kept = (base.children ?? []).filter((child) => {
        if (child.path.includes(CANVAS_FILE_SEGMENT) || child.path.includes(KEPT_FILE_SEGMENT)) return false;
        if (child.type === 'folder' && PLACEHOLDER_FOLDERS.has(child.name) && !hasFile(child)) return false;
        return true;
      });
      const seen = new Set(kept.map((child) => child.asset?.thumbnail).filter((src): src is string => !!src));
      const added = canvasPictureFiles(path, project.id, project.name, pictures)
        .filter((file) => !file.asset?.thumbnail || !seen.has(file.asset.thumbnail));
      // Pictures the canvas held before (deleted nodes, groups): still part of the project. Skip
      // any already listed as a file anywhere in the folder (e.g. the disk scan's Generated).
      const listed = filesUnder(kept).map((child) => child.asset?.thumbnail).filter((src): src is string => !!src);
      const listedSrc = new Set(listed);
      const listedNames = new Set(listed.map(fileName).filter(Boolean));
      const keptFiles = keptPictureFiles(path, project.id, keptPictures(held, pictures))
        .filter((file) => {
          const src = file.asset?.thumbnail || '';
          const named = fileName(src);
          return !listedSrc.has(src) && !(named && listedNames.has(named));
        });
      return {
        ...base,
        id: `project-folder:${project.id}`,
        name: project.name,
        path,
        children: [...kept, ...added, ...keptFiles],
      };
    });
    const used = new Set(folders.map((folder) => folder.path));
    const named = new Set(projects.map((project) => project.name));
    const extras = existing.filter((child) => !used.has(child.path) && !(child.type === 'folder' && named.has(child.name)));
    return { ...node, children: [...folders, ...extras] };
  });
}
