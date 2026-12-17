/**
 * W7 D11 — which inspector tabs a node gets (P-ux-4 ≡ P-graph-6 ≡ P-critic-2b). Pure, no React.
 *
 * Picture tools (Edit / Layers) only on nodes whose output is a picture (`image` | `image-set`);
 * every other node gets Params · Versions · Info. The tab id `layers` is kept for the store (`inspectorTab`),
 * only its label changes.
 *
 * W9: Retouch + Banana 3 merged into ONE tab `edit`. The old ids `retouch` / `nb3` (store value, saved state, code
 * calling openInspectorTab) are LEGACY aliases that land on `edit` (`effectiveTab` / `canonicalTab`).
 */
import type { PipelineNodeDef } from '@/types/pipeline';

export type InspectorTab = 'params' | 'edit' | 'layers' | 'info';
/** Tab ids from before W9 — still accepted as input, never offered. */
export type LegacyInspectorTab = 'retouch' | 'nb3';
export const LEGACY_TABS: Record<LegacyInspectorTab, InspectorTab> = { retouch: 'edit', nb3: 'edit' };

/** Any stored/requested tab id → today's id (`retouch` / `nb3` → `edit`; unknown ids pass through). */
export function canonicalTab(id: string): string {
  return (LEGACY_TABS as Record<string, InspectorTab>)[id] ?? id;
}

export interface TabSpec {
  id: InspectorTab;
  label: string;
  /** Longer name for title / screen readers. */
  hint?: string;
}

const PICTURE_TYPES = new Set(['image', 'image-set']);

export function hasPictureOutput(def: Pick<PipelineNodeDef, 'outputs'> | undefined): boolean {
  return !!def && def.outputs.some((o) => PICTURE_TYPES.has(o.type));
}

export function inspectorTabsFor(
  def: Pick<PipelineNodeDef, 'outputs'> | undefined,
  opts: { importNode?: boolean } = {},
): TabSpec[] {
  const first: TabSpec = opts.importNode
    ? { id: 'params', label: 'Pictures', hint: 'Import pictures' }
    : { id: 'params', label: 'Params', hint: 'Parameters' };
  if (!hasPictureOutput(def)) {
    return [first, { id: 'layers', label: 'Versions', hint: 'Versions and linked assets' }, { id: 'info', label: 'Info', hint: 'Version info and lineage' }];
  }
  return [
    first,
    { id: 'edit', label: 'Edit', hint: 'Edit this picture: 12 tools (fix, relight, camera, look, layers…) — each adds its card wired from this one' },
    { id: 'layers', label: 'Layers', hint: 'Versions, overlay layers and linked assets' },
    { id: 'info', label: 'Info', hint: 'Version info and lineage' },
  ];
}

/** Tab to show: the stored one (legacy ids mapped) when offered on this node, else Params (e.g. Edit remembered from a picture node). */
export function effectiveTab(tabs: TabSpec[], stored: InspectorTab | LegacyInspectorTab | string): InspectorTab {
  const id = canonicalTab(stored);
  return tabs.find((t) => t.id === id)?.id ?? 'params';
}

/** Roving focus inside a tablist (WAI-ARIA APG): ←/→ wrap, Home/End jump. Returns null for other keys. */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight': return (index + 1) % count;
    case 'ArrowLeft': return (index - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

/** Stable DOM ids for a field label ↔ control pair (labels linked to inputs, P-critic-6). */
export function fieldDomId(nodeId: string, paramId: string): string {
  return `insp-${nodeId}-${paramId}`.replace(/[^A-Za-z0-9_-]/g, '_');
}
