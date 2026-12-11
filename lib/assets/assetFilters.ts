/**
 * Home Assets grid filtering + sorting (round 10, lane ASSETS). Pure: the grid passes each asset with its summary.
 * The faceted chip row (Source · Model · Edits · Sort) and the grid's type ▸ kind chips all land here, so one
 * function decides what is shown.
 */
import type { AssetSummary, FactAsset } from './assetFacts';

export type AssetSource = 'ai-generated' | 'imported' | 'remixed' | 'manual';
export type AssetSort = 'recent' | 'oldest' | 'alpha' | 'size';
export const NO_MODEL_FILTER = '__none__';

const IMPORT_NODES = new Set(['image-import', 'moodboard-import', 'import']);
const MANUAL_NODES = new Set(['sketch', 'annotate', 'drawing', 'rough-sketch']);

/** Which Source chip an asset answers to (several can be true: an edited generation is both AI and remixed). */
export function sourcesOf(asset: FactAsset, s: AssetSummary): Set<AssetSource> {
  const out = new Set<AssetSource>();
  const name = asset.name.toLowerCase();
  if (s.model || /^(gen_|nb3-)/.test(name)) out.add('ai-generated');
  if ((s.nodeType && IMPORT_NODES.has(s.nodeType)) || /^imp-[0-9a-f]{16}-/.test(name) || asset.metadata?.source === 'imported') out.add('imported');
  if (s.editState === 'edited' || asset.metadata?.source === 'modified') out.add('remixed');
  if (s.editedBy === 'Drawing Studio' || (s.nodeType && MANUAL_NODES.has(s.nodeType)) || asset.metadata?.source === 'duplicated') out.add('manual');
  // A folder file nobody generated or edited: the user put it there.
  if (out.size === 0 && !asset.id.startsWith('canvas:')) out.add('imported');
  return out;
}

export interface AssetFilterState {
  model: string | null;
  edit: 'edited' | 'original' | null;
  source: AssetSource | null;
  /** Kind inside the chosen type (JPG, MP4…); null = every kind. */
  kind: string | null;
}

export function matchesFilters(
  asset: FactAsset,
  s: AssetSummary & { kind: string },
  f: AssetFilterState,
): boolean {
  if (f.model === NO_MODEL_FILTER ? !!s.model : f.model && s.model !== f.model) return false;
  if (f.edit && s.editState !== f.edit) return false;
  if (f.source && !sourcesOf(asset, s).has(f.source)) return false;
  if (f.kind && s.kind !== f.kind) return false;
  return true;
}

/** Comparator for the chip row's Sort on the Assets tab. */
export function compareAssets<T extends FactAsset>(sort: AssetSort, bytes: (a: T) => number) {
  return (a: T, b: T): number => {
    switch (sort) {
      case 'alpha': return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      case 'oldest': return (a.modifiedAt ?? 0) - (b.modifiedAt ?? 0);
      case 'size': return bytes(b) - bytes(a);
      default: return (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0);
    }
  };
}
