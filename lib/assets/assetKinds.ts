/**
 * Asset type ▸ file kind hierarchy (round 10, lane ASSETS).
 *
 * A file kind (JPG, PNG, MP4…) always belongs to one asset type (image, video, audio, text): "JPG" is necessarily an
 * Image. Pure: no React, no store. Used by the home Assets grid filter bar (type chips with kind sub-chips) and by the
 * card badge ("IMAGE ▸ PNG").
 */

export type KindType = 'image' | 'video' | 'audio' | 'text' | 'prompt' | 'other';

/** Extension (lower case, no dot) → display kind + the type it belongs to. */
const KINDS: Record<string, { kind: string; type: KindType }> = {
  png: { kind: 'PNG', type: 'image' },
  jpg: { kind: 'JPG', type: 'image' },
  jpeg: { kind: 'JPG', type: 'image' },
  webp: { kind: 'WEBP', type: 'image' },
  gif: { kind: 'GIF', type: 'image' },
  bmp: { kind: 'BMP', type: 'image' },
  svg: { kind: 'SVG', type: 'image' },
  'svg+xml': { kind: 'SVG', type: 'image' },
  tif: { kind: 'TIFF', type: 'image' },
  tiff: { kind: 'TIFF', type: 'image' },
  avif: { kind: 'AVIF', type: 'image' },
  heic: { kind: 'HEIC', type: 'image' },
  psd: { kind: 'PSD', type: 'image' },
  mp4: { kind: 'MP4', type: 'video' },
  m4v: { kind: 'M4V', type: 'video' },
  mov: { kind: 'MOV', type: 'video' },
  quicktime: { kind: 'MOV', type: 'video' },
  webm: { kind: 'WEBM', type: 'video' },
  avi: { kind: 'AVI', type: 'video' },
  mkv: { kind: 'MKV', type: 'video' },
  ogv: { kind: 'OGV', type: 'video' },
  flv: { kind: 'FLV', type: 'video' },
  wmv: { kind: 'WMV', type: 'video' },
  mp3: { kind: 'MP3', type: 'audio' },
  mpeg: { kind: 'MP3', type: 'audio' },
  wav: { kind: 'WAV', type: 'audio' },
  'x-wav': { kind: 'WAV', type: 'audio' },
  ogg: { kind: 'OGG', type: 'audio' },
  flac: { kind: 'FLAC', type: 'audio' },
  aac: { kind: 'AAC', type: 'audio' },
  m4a: { kind: 'M4A', type: 'audio' },
  aiff: { kind: 'AIFF', type: 'audio' },
  opus: { kind: 'OPUS', type: 'audio' },
  txt: { kind: 'TXT', type: 'text' },
  plain: { kind: 'TXT', type: 'text' },
  md: { kind: 'MD', type: 'text' },
  markdown: { kind: 'MD', type: 'text' },
  pdf: { kind: 'PDF', type: 'text' },
  json: { kind: 'JSON', type: 'text' },
  csv: { kind: 'CSV', type: 'text' },
  srt: { kind: 'SRT', type: 'text' },
  vtt: { kind: 'VTT', type: 'text' },
  html: { kind: 'HTML', type: 'text' },
  rtf: { kind: 'RTF', type: 'text' },
  docx: { kind: 'DOCX', type: 'text' },
};

export interface KindSource {
  name: string;
  type: string;
  path?: string;
  thumbnail?: string;
  metadata?: { mimeType?: string };
}

/** Extension of a file name or URL (`a/b.PNG?x` → `png`); '' when none. */
export function extOf(nameOrUrl: string | undefined): string {
  if (!nameOrUrl || nameOrUrl.startsWith('data:')) return '';
  const clean = nameOrUrl.split(/[?#]/)[0];
  const last = clean.split('/').pop() || '';
  const m = last.match(/\.([a-z0-9+]{2,5})$/i);
  return m ? m[1].toLowerCase() : '';
}

function fromMime(mime: string | undefined): string {
  if (!mime) return '';
  const sub = mime.split(';')[0].split('/')[1];
  return sub ? sub.toLowerCase() : '';
}

function dataMime(src: string | undefined): string {
  const m = src?.match(/^data:([a-z]+\/[a-z0-9+.-]+)/i);
  return m ? m[1] : '';
}

/**
 * File kind of an asset. Order: the file's own name, its path, a file URL thumbnail, the recorded mime type, the
 * ORIGINAL picture src when known (`originalSrc`, e.g. the canvas variant behind a preview), and only last the
 * thumbnail data URL — the library swaps canvas data URLs for JPEG previews, so that one says nothing about the file.
 */
export function kindOf(asset: KindSource, originalSrc?: string): string {
  const candidates = [
    extOf(asset.name),
    extOf(asset.path && !asset.path.startsWith('canvas://') ? asset.path : ''),
    extOf(asset.thumbnail),
    fromMime(asset.metadata?.mimeType),
    extOf(originalSrc) || fromMime(dataMime(originalSrc)),
  ];
  for (const c of candidates) if (c && KINDS[c]) return KINDS[c].kind;
  const preview = fromMime(dataMime(asset.thumbnail));
  if (preview && KINDS[preview]) return KINDS[preview].kind;
  for (const c of candidates) if (c) return c.toUpperCase();
  return '';
}

/** The type a kind belongs to ('other' when the kind is not known). */
export function typeOfKind(kind: string): KindType {
  const hit = Object.values(KINDS).find((k) => k.kind === kind);
  return hit ? hit.type : 'other';
}

export interface KindCount { kind: string; count: number }

/**
 * Kind counts per asset type, only the kinds present, most common first (ties: A–Z). Assets without a kind are
 * counted as '' only when `keepUnknown` is set.
 */
export function kindsByType(
  items: { type: string; kind: string }[],
  keepUnknown = false,
): Record<string, KindCount[]> {
  const counts = new Map<string, Map<string, number>>();
  for (const { type, kind } of items) {
    if (!kind && !keepUnknown) continue;
    const per = counts.get(type) ?? new Map<string, number>();
    per.set(kind, (per.get(kind) ?? 0) + 1);
    counts.set(type, per);
  }
  const out: Record<string, KindCount[]> = {};
  for (const [type, per] of counts) {
    out[type] = [...per.entries()]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
  }
  return out;
}

export const TYPE_LABEL: Record<string, string> = {
  image: 'Image', video: 'Video', audio: 'Audio', text: 'Text', prompt: 'Prompt', template: 'Template', other: 'File',
};
