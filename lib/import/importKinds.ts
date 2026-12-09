// ─────────────────────────────────────────────────────────────────────────────
// W10 Import — what a picked / dropped file IS, and how an Import node describes what it holds. PURE (no store,
// no DOM, no fetch): the panel, the card face, the upload route and the tests all share these rules.
//
//   classifyFile(file)          → { kind, format } or { skip: reason }
//   planImport(files)           → files grouped per kind (folder order) + skipped list
//   nodeKindFor(kind, count)    → the Import node's params.kind ('picture' ×2+ → 'pictures')
//   importTitle(kind, names)    → card title: the file name, or "Import · 40 pictures"
//   importSummary(node)         → counts per format, px size, duration, skipped line (card + panel)
// ─────────────────────────────────────────────────────────────────────────────

import type { ImportKind } from '@/lib/pipeline/nodeDisplay';

/** Kind of ONE file (a node holding 2+ pictures is 'pictures'). */
export type FileKind = 'picture' | 'video' | 'audio' | 'document' | '3d';

export const FILE_KINDS: readonly FileKind[] = ['picture', 'video', 'audio', 'document', '3d'];

/** Extensions per kind (lower case, no dot). */
export const KIND_EXTENSIONS: Readonly<Record<FileKind, readonly string[]>> = {
  picture: ['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'avif', 'heic', 'heif'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'],
  audio: ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'aif', 'aiff', 'opus'],
  document: ['txt', 'md', 'markdown', 'csv', 'pdf'],
  '3d': ['obj', 'glb', 'gltf', 'stl', 'fbx', 'ply', 'usdz', '3mf'],
};

const EXT_KIND: ReadonlyMap<string, FileKind> = new Map(
  FILE_KINDS.flatMap((kind) => KIND_EXTENSIONS[kind].map((ext) => [ext, kind] as const)),
);

/** Upload caps (bytes). Pictures go through /api/import/picture (80 MB), the rest through /api/import/file. */
export const MAX_FILE_BYTES: Readonly<Record<FileKind, number>> = {
  picture: 80 * 1024 * 1024,
  video: 500 * 1024 * 1024,
  audio: 200 * 1024 * 1024,
  document: 50 * 1024 * 1024,
  '3d': 200 * 1024 * 1024,
};

/** Minimal file shape (a DOM File fits; tests pass plain objects). */
export interface FileLike {
  name: string;
  type?: string;
  size?: number;
  /** Folder picks: "Folder/sub/file.png". */
  webkitRelativePath?: string;
}

export type Classified =
  | { kind: FileKind; format: string }
  | { skip: string };

export function fileExt(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
}

/** Format token shown on cards: "PNG", "JPG", "PDF", "MP4"… */
export function formatToken(name: string): string {
  const ext = fileExt(name);
  if (!ext) return 'FILE';
  if (ext === 'jpeg') return 'JPG';
  if (ext === 'markdown') return 'MD';
  if (ext === 'tiff') return 'TIF';
  if (ext === 'aiff') return 'AIF';
  return ext.toUpperCase();
}

function mimeKind(type: string): FileKind | null {
  if (type.startsWith('image/')) return 'picture';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'application/pdf' || type === 'text/plain' || type === 'text/markdown' || type === 'text/csv') return 'document';
  if (type.startsWith('model/')) return '3d';
  return null;
}

/** What one file is, or why it is skipped (plain words, shown on the card). */
export function classifyFile(file: FileLike): Classified {
  const base = (file.name || '').split('/').pop() ?? '';
  if (!base) return { skip: 'no name' };
  if (base.startsWith('.') || base === 'Thumbs.db' || base === 'desktop.ini') return { skip: 'hidden file' };
  const rel = file.webkitRelativePath || '';
  if (rel.split('/').some((part, i, all) => i < all.length - 1 && part.startsWith('.'))) return { skip: 'hidden folder' };
  if (file.size === 0) return { skip: 'empty file' };
  const ext = fileExt(base);
  // A known extension decides; the mime type only helps files WITHOUT an extension (a .psd reports image/… but no
  // picture reader here can open it — it must be skipped with a reason, not fail at upload).
  const kind = EXT_KIND.get(ext) ?? (!ext && file.type ? mimeKind(file.type) : null);
  if (!kind) return { skip: ext ? `.${ext} not supported` : 'unknown type' };
  if (typeof file.size === 'number' && file.size > MAX_FILE_BYTES[kind]) {
    return { skip: `too large (max ${Math.round(MAX_FILE_BYTES[kind] / 1024 / 1024)} MB)` };
  }
  return { kind, format: formatToken(base) };
}

export interface SkippedFile { name: string; reason: string }

export interface ImportPlan<F extends FileLike = FileLike> {
  /** One entry per kind present, in FILE_KINDS order; files in folder order (natural numbers). */
  groups: { kind: FileKind; files: F[] }[];
  skipped: SkippedFile[];
}

const pathKey = (f: FileLike) => f.webkitRelativePath || f.name;

/** Folder order: path, then natural number order (IMG_2 before IMG_10). */
export function sortFiles<F extends FileLike>(files: readonly F[]): F[] {
  return [...files].sort((a, b) => pathKey(a).localeCompare(pathKey(b), undefined, { numeric: true, sensitivity: 'base' }));
}

/** Split a pick (files and/or a folder, mixed kinds) into one group per kind + the skipped files. */
export function planImport<F extends FileLike>(files: readonly F[]): ImportPlan<F> {
  const byKind = new Map<FileKind, F[]>();
  const skipped: SkippedFile[] = [];
  for (const file of sortFiles(files)) {
    const c = classifyFile(file);
    if ('skip' in c) { skipped.push({ name: pathKey(file), reason: c.skip }); continue; }
    const list = byKind.get(c.kind) ?? [];
    list.push(file);
    byKind.set(c.kind, list);
  }
  return {
    groups: FILE_KINDS.filter((k) => byKind.has(k)).map((kind) => ({ kind, files: byKind.get(kind)! })),
    skipped,
  };
}

/** A file kind + how many the node will hold → the node's params.kind. */
export function nodeKindFor(kind: FileKind, count: number): ImportKind {
  return kind === 'picture' ? (count > 1 ? 'pictures' : 'picture') : kind;
}

/** The file kind an Import node holds (params.kind 'pictures' → 'picture'); null when empty / unknown. */
export function fileKindOf(kind: unknown): FileKind | null {
  if (kind === 'pictures') return 'picture';
  return typeof kind === 'string' && (FILE_KINDS as readonly string[]).includes(kind) ? (kind as FileKind) : null;
}

/** Can files of `kind` join a node whose params.kind is `nodeKind`? (empty node: anything) */
export function fitsNode(nodeKind: unknown, kind: FileKind): boolean {
  const held = fileKindOf(nodeKind);
  return !held || held === kind;
}

const NOUN: Readonly<Record<FileKind, [string, string]>> = {
  picture: ['picture', 'pictures'],
  video: ['video', 'videos'],
  audio: ['audio file', 'audio files'],
  document: ['document', 'documents'],
  '3d': ['3D model', '3D models'],
};

export function kindNoun(kind: FileKind, n: number): string {
  return `${n} ${NOUN[kind][n === 1 ? 0 : 1]}`;
}

/** Card title: one file → its name; several → "Import · 40 pictures". */
export function importTitle(kind: FileKind, names: readonly string[]): string {
  if (names.length === 0) return 'Import';
  if (names.length === 1) return names[0].split('/').pop() || names[0];
  return `Import · ${kindNoun(kind, names.length)}`;
}

/** "skipped 2 (1 hidden file, 1 .xyz not supported)" — '' when nothing was skipped. */
export function skippedLine(skipped: readonly SkippedFile[]): string {
  if (!skipped.length) return '';
  const counts = new Map<string, number>();
  for (const s of skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
  const why = [...counts.entries()].map(([reason, n]) => `${n} ${reason}`).join(', ');
  return `skipped ${skipped.length} (${why})`;
}

/** "4 pictures · 2 documents · 1 video" for a whole pick. */
export function pickLine(counts: Partial<Record<FileKind, number>>): string {
  return FILE_KINDS.filter((k) => (counts[k] ?? 0) > 0).map((k) => kindNoun(k, counts[k]!)).join(' · ');
}

export function formatBytes(bytes: unknown): string {
  const b = typeof bytes === 'number' && Number.isFinite(bytes) ? bytes : 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

/** 3.2 → "0:03", 125 → "2:05", 3725 → "1:02:05". */
export function formatDuration(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '';
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

// ── Node summary (card face + panel) ─────────────────────────────────────────

interface VariantLike { id?: string; image?: string; text?: string; label?: string; meta?: Record<string, unknown> }
interface NodeLike { params: Record<string, unknown>; variants: readonly VariantLike[]; activeVariantId?: string; }

export interface ImportSummary {
  kind: FileKind | null;
  count: number;
  /** "2 PNG · 1 JPG" */
  formats: string;
  /** Front file: px size ("1200 × 800 px", original size when it was scaled), duration, bytes. */
  size: string;
  /** Pictures only: the library copy is a scaled WebP and the original file on disk is never touched. */
  originalKept: boolean;
  skipped: string;
  /** Documents: how many could not be read (PDF without a text layer). */
  unread: number;
  /** Whole pick this node came from, when it was split across kinds ("4 pictures · 2 documents"). */
  pick: string;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function variantFormat(v: VariantLike): string {
  const fmt = v.meta?.format;
  if (typeof fmt === 'string' && fmt) return fmt.toUpperCase();
  const name = typeof v.meta?.name === 'string' ? v.meta.name : v.label ?? '';
  return formatToken(name);
}

export function importSummary(node: NodeLike): ImportSummary {
  const kind = fileKindOf(node.params.kind);
  const variants = node.variants;
  const formats = new Map<string, number>();
  for (const v of variants) {
    const f = variantFormat(v);
    formats.set(f, (formats.get(f) ?? 0) + 1);
  }
  const front = variants.find((v) => v.id !== undefined && v.id === node.activeVariantId) ?? variants[0];
  const m = front?.meta ?? {};
  let size = '';
  if (kind === 'picture') {
    const ow = num(m.originalWidth) ?? num(m.width);
    const oh = num(m.originalHeight) ?? num(m.height);
    if (ow && oh) size = `${ow} × ${oh} px`;
  } else if (kind === 'video') {
    const w = num(m.width); const h = num(m.height);
    size = [w && h ? `${w} × ${h} px` : '', formatDuration(m.durationSec), m.bytes ? formatBytes(m.bytes) : ''].filter(Boolean).join(' · ');
  } else if (kind === 'audio') {
    size = [formatDuration(m.durationSec), m.bytes ? formatBytes(m.bytes) : ''].filter(Boolean).join(' · ');
  } else if (kind === 'document') {
    const pages = num(m.pages); const rows = num(m.rows); const chars = num(m.chars);
    size = [pages ? `${pages} page${pages === 1 ? '' : 's'}` : '', rows ? `${rows} rows` : '',
      m.textStatus === 'unread' ? 'text not read' : chars !== undefined ? `${chars.toLocaleString('en-US')} characters` : ''].filter(Boolean).join(' · ');
  } else if (kind === '3d') {
    size = m.bytes ? formatBytes(m.bytes) : '';
  }
  const skipped = Array.isArray(node.params.skipped) ? (node.params.skipped as SkippedFile[]) : [];
  const pickCounts = node.params.pick && typeof node.params.pick === 'object' ? node.params.pick as Partial<Record<FileKind, number>> : {};
  const pickKinds = FILE_KINDS.filter((k) => (pickCounts[k] ?? 0) > 0);
  return {
    kind,
    count: variants.length,
    formats: [...formats.entries()].map(([f, n]) => `${n} ${f}`).join(' · '),
    size,
    originalKept: kind === 'picture' && variants.length > 0,
    skipped: skippedLine(skipped),
    unread: variants.filter((v) => v.meta?.textStatus === 'unread').length,
    pick: pickKinds.length > 1 ? pickLine(pickCounts) : '',
  };
}

/** Title the panel gives a node after an import (only while the title is still automatic). */
export function autoTitleFor(kind: FileKind, variants: readonly VariantLike[]): string {
  const names = [...variants].reverse().map((v) => (typeof v.meta?.name === 'string' ? v.meta.name : v.label ?? '')).filter(Boolean);
  return importTitle(kind, names);
}

/** Is `title` still one the node got automatically (so a new import may replace it)? */
export function isAutoTitle(title: string | undefined, params: Record<string, unknown>): boolean {
  const t = (title ?? '').trim();
  return !t || t === 'Import' || t === params.autoTitle;
}

// ── Text from documents ──────────────────────────────────────────────────────

/** Rows in a CSV (non-empty lines, header included). Quoted newlines are honoured. */
export function csvRowCount(text: string): number {
  let rows = 0; let inQuote = false; let lineHasData = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') inQuote = !inQuote;
    if ((ch === '\n' || ch === '\r') && !inQuote) {
      if (lineHasData) rows += 1;
      lineHasData = false;
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      continue;
    }
    if (ch.trim()) lineHasData = true;
  }
  return rows + (lineHasData ? 1 : 0);
}

/** Cap on text kept in a version (the project file must stay small). */
export const MAX_DOC_CHARS = 200_000;
