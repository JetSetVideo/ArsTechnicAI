/**
 * Create / Edit Project — option tables and pure field helpers (designer lane D1, extracted in H1-B).
 *
 * Every group says its rule in its legend: "Pick any" (aria-pressed toggles) or "Pick one" (radiogroup).
 * Format and Frame are multi-select; the FIRST choice is the "main" one that older readers see as
 * `type` / `aspectRatio`. Nothing here touches React or a store, so it is unit-tested directly.
 */
import type { Asset } from '../../../types';

export type FormatTone = 'image' | 'video' | 'audio' | 'text' | 'folder';

export const INTERNAL_TAGS = new Set(['blueprint', 'image', 'video', 'audio', 'full-pipeline', '3d', 'social']);

/** `aspect` = the frame a format suggests (ghost chip) while no frame is chosen. `timed` = has a runtime. */
export const FORMAT_OPTIONS: { id: string; label: string; tone: FormatTone; type: string; aspect: string; timed: boolean }[] = [
  { id: 'still', label: 'Still', tone: 'image', type: 'generic', aspect: '16:9', timed: false },
  { id: 'reel', label: 'Reel', tone: 'video', type: 'short', aspect: '9:16', timed: true },
  { id: 'movie', label: 'Movie', tone: 'video', type: 'feature', aspect: '2.35:1', timed: true },
  { id: 'video', label: 'Video', tone: 'video', type: 'video', aspect: '16:9', timed: true },
  { id: 'script', label: 'Script', tone: 'text', type: 'script', aspect: '16:9', timed: false },
  { id: 'comic', label: 'Comic', tone: 'image', type: 'comic', aspect: '4:3', timed: false },
  { id: 'storyboard', label: 'Storyboard', tone: 'image', type: 'storyboard', aspect: '16:9', timed: true },
  { id: 'audio', label: 'Audio', tone: 'audio', type: 'audio', aspect: '16:9', timed: true },
];

export const ASPECT_OPTIONS = ['16:9', '9:16', '1:1', '4:5', '2.35:1', '4:3'];
/** Print / scroll pages for comics. Stored in `aspectRatios` next to screen frames. */
export const PAGE_SIZE_OPTIONS: { id: string; label: string; ratio: number; hint: string }[] = [
  { id: 'A4', label: 'A4', ratio: 210 / 297, hint: '210 × 297 mm' },
  { id: 'US Letter', label: 'US Letter', ratio: 8.5 / 11, hint: '8.5 × 11 in' },
  { id: 'US comic', label: 'US comic', ratio: 6.625 / 10.25, hint: '6.625 × 10.25 in' },
  { id: 'BD album', label: 'BD album', ratio: 240 / 320, hint: '24 × 32 cm (Franco-Belgian album)' },
  { id: 'Webtoon', label: 'Webtoon vertical', ratio: 9 / 20, hint: '800 px wide, endless scroll' },
];
export const PAGE_SIZE_IDS = new Set(PAGE_SIZE_OPTIONS.map((option) => option.id));

export const PLATFORM_OPTIONS: { id: string; label: string; tone: FormatTone; frames: string[] }[] = [
  { id: 'instagram', label: 'Instagram', tone: 'image', frames: ['9:16', '1:1', '4:5'] },
  { id: 'tiktok', label: 'TikTok', tone: 'video', frames: ['9:16'] },
  { id: 'youtube', label: 'YouTube', tone: 'video', frames: ['16:9', '9:16'] },
  { id: 'twitter', label: 'X (Twitter)', tone: 'text', frames: ['16:9', '1:1'] },
  { id: 'facebook', label: 'Facebook', tone: 'text', frames: ['16:9', '1:1', '9:16', '4:5'] },
  { id: 'linkedin', label: 'LinkedIn', tone: 'text', frames: ['16:9', '1:1', '4:5'] },
];
export const LOCATION_OPTIONS = ['Studio', 'Interior', 'Exterior', 'City', 'Nature', 'Stage', 'Home'];
/** Film looks — how the camera sees it. */
export const STYLE_OPTIONS = ['Noir', 'Documentary', 'Anime', 'Realistic', 'Painterly', 'Minimal'];
/** Drawing styles — how the hand draws it (artist, Q-artist-6). Stored in `style` with the film looks. */
export const DRAWING_STYLE_OPTIONS = ['Ligne claire', 'Ink & wash', 'Halftone', 'Flat colour', 'Painted'];
export const GENRE_OPTIONS = ['Sci-Fi', 'Drama', 'Comedy', 'Thriller', 'Horror', 'Romance', 'War', 'History'];
/** Stored values stay the legacy strings; the chip shows time code (Q-director-19). */
export const LENGTH_OPTIONS = ['15s', '30s', '60s', '3 min', '10 min', '90 min'];
export const LENGTH_TIMECODE: Record<string, string> = {
  '15s': '0:15', '30s': '0:30', '60s': '1:00', '3 min': '3:00', '10 min': '10:00', '90 min': '1:30:00',
};
export const PAGE_COUNT_OPTIONS = ['1 page', '4 pages', '8 pages', '24 pages', '48 pages'];
/** How the project starts. Stored as `source:<id>` tags until a `sources[]` field exists (Requests @PARENT). */
export const SOURCE_OPTIONS: { id: string; label: string }[] = [
  { id: 'empty', label: 'Start empty' },
  { id: 'import', label: 'Import files' },
  { id: 'script', label: 'Write a script' },
  { id: 'draw', label: 'Draw' },
  { id: 'prompt', label: 'Prompt a model' },
];
export const SOURCE_TAG = 'source:';
/** Category names behind the design codes (docs/swarm/DESIGN_CODES.md). */
export const CATEGORY_NAMES: Record<string, string> = {
  create: 'Create', sources: 'Sources & world', write: 'Write', generate: 'Generate', edit: 'Edit & draw',
  sequence: 'Sequence & montage', sound: 'Sound', publish: 'Publish & deliver', library: 'Library & organise', system: 'System',
};

export function splitList(value?: string): string[] {
  return (value || '').split(',').map((part) => part.trim()).filter(Boolean);
}

export function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Options first, then any stored value the table does not know (kept, shown on). */
export function withExtras(options: string[], chosen: string[]): string[] {
  return [...options, ...chosen.filter((value) => !options.includes(value))];
}

export function formatIdOf(type?: string, aspect?: string): string {
  if (type === 'feature') return 'movie';
  if (type === 'short' || aspect === '9:16') return 'reel';
  if (type === 'video') return 'video';
  if (type === 'script') return 'script';
  if (type === 'comic') return 'comic';
  if (type === 'storyboard') return 'storyboard';
  if (type === 'audio') return 'audio';
  return 'still';
}

/** Lazy migration: projects saved before multi-select carry only `type` / `aspectRatio`. */
export function formatsOf(project: { formats?: string[]; type?: string; aspectRatio?: string }): string[] {
  if (project.formats) return project.formats;
  if (!project.type && !project.aspectRatio) return [];
  // Exact `type` match first so Edit → Save never rewrites a legacy type (storyboard + 9:16 stays storyboard).
  const exact = FORMAT_OPTIONS.find((option) => option.type === project.type);
  return [exact?.id ?? formatIdOf(project.type, project.aspectRatio)];
}

export function aspectsOf(project: { aspectRatios?: string[]; aspectRatio?: string }): string[] {
  if (project.aspectRatios) return project.aspectRatios;
  return project.aspectRatio ? [project.aspectRatio] : [];
}

/** `length` holds "runtime · pages" (either part optional). */
export function splitLength(value?: string): { runtime: string; pages: string } {
  const parts = (value || '').split(' · ').map((part) => part.trim()).filter(Boolean);
  const pages = parts.find((part) => /\bpages?$/.test(part)) ?? '';
  const runtime = parts.find((part) => part !== pages) ?? '';
  return { runtime, pages };
}

export function ratioOf(frame: string): number {
  const page = PAGE_SIZE_OPTIONS.find((option) => option.id === frame);
  if (page) return page.ratio;
  const [w, h] = frame.split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

export function hardwareLabel(device: { platform?: string; hardwareConcurrency?: number; deviceMemory?: number | null } | null): string {
  if (!device) return 'This computer';
  const cores = device.hardwareConcurrency ? `${device.hardwareConcurrency} cores` : null;
  const memory = device.deviceMemory ? `${device.deviceMemory} GB` : null;
  return [device.platform || 'This computer', cores, memory].filter(Boolean).join(' · ');
}

/** Card chips (read side): one chip per stored format/frame/platform/location/style/genre/length/tag. */
export function formatChips(
  project: { type?: string; aspectRatio?: string; formats?: string[]; aspectRatios?: string[]; tags: string[]; style?: string; genre?: string; length?: string; platforms?: string[]; locations?: string[] },
  assets: Pick<Asset, 'type'>[],
): { id: string; label: string; tone: FormatTone }[] {
  const type = project.type;
  const aspect = project.aspectRatio;
  const tags = project.tags;
  const onlyImages = assets.length > 0 && assets.every((asset) => asset.type === 'image');
  const chips: { id: string; label: string; tone: FormatTone }[] = [];

  if (project.formats) {
    // Multi-select record: one chip per stored format and frame, in click order.
    for (const id of project.formats) {
      const known = FORMAT_OPTIONS.find((option) => option.id === id);
      chips.push({ id: `format-${id}`, label: known?.label ?? id, tone: known?.tone ?? 'text' });
    }
    for (const frame of aspectsOf(project)) chips.push({ id: `aspect-${frame}`, label: frame, tone: chips[0]?.tone ?? 'text' });
  } else {
    if (type === 'feature' || (type === 'video' && (aspect === '2.35:1' || aspect === '16:9'))) {
      chips.push({ id: 'movie', label: 'Movie', tone: 'video' });
    } else if (type === 'short' || aspect === '9:16' || tags.includes('social')) {
      chips.push({ id: 'reel', label: 'Reel', tone: 'video' });
    } else if (type === 'video' || tags.includes('video')) {
      chips.push({ id: 'video', label: 'Video', tone: 'video' });
    } else if (type === 'audio' || tags.includes('audio')) {
      chips.push({ id: 'audio', label: 'Audio', tone: 'audio' });
    } else if (type === 'script') {
      chips.push({ id: 'script', label: 'Script', tone: 'text' });
    } else if (type === 'comic') {
      chips.push({ id: 'comic', label: 'Comic', tone: 'image' });
    } else if (type === 'storyboard') {
      chips.push({ id: 'storyboard', label: 'Storyboard', tone: 'image' });
    } else if (tags.includes('3d')) {
      chips.push({ id: '3d', label: '3D', tone: 'folder' });
    } else if (type === 'generic' || tags.includes('image') || tags.includes('full-pipeline') || onlyImages) {
      chips.push({ id: 'still', label: 'Still', tone: 'image' });
    }
    if (aspect) chips.push({ id: 'aspect', label: aspect, tone: chips[0]?.tone ?? 'text' });
  }

  for (const platform of project.platforms ?? []) {
    const known = PLATFORM_OPTIONS.find((option) => option.id === platform);
    chips.push({ id: `platform-${platform}`, label: known?.label ?? platform, tone: known?.tone ?? 'video' });
  }
  for (const location of project.locations ?? []) {
    chips.push({ id: `location-${location}`, label: location, tone: 'folder' });
  }
  for (const style of splitList(project.style)) chips.push({ id: `style-${style}`, label: style, tone: 'text' });
  for (const genre of splitList(project.genre)) chips.push({ id: `genre-${genre}`, label: genre, tone: 'text' });
  if (project.length) chips.push({ id: 'length', label: project.length, tone: 'text' });
  for (const tag of tags) {
    if (INTERNAL_TAGS.has(tag)) continue;
    if (tag.startsWith(SOURCE_TAG)) {
      const source = SOURCE_OPTIONS.find((option) => option.id === tag.slice(SOURCE_TAG.length));
      chips.push({ id: `tag-${tag}`, label: source?.label ?? tag, tone: 'folder' });
      continue;
    }
    chips.push({ id: `tag-${tag}`, label: tag, tone: 'folder' });
  }
  return chips;
}
