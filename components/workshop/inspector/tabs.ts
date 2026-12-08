/**
 * W7 D11 — which inspector tabs a node gets (P-ux-4 ≡ P-graph-6 ≡ P-critic-2b). Pure, no React.
 *
 * Picture tools (Retouch / Banana 3 / Layers) only on nodes whose output is a picture (`image` | `image-set`);
 * every other node gets Params · Versions · Info. The tab id `layers` is kept for the store (`inspectorTab`),
 * only its label changes.
 */
import type { PipelineNodeDef } from '@/types/pipeline';

export type InspectorTab = 'params' | 'retouch' | 'nb3' | 'layers' | 'info';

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
    { id: 'retouch', label: 'Retouch', hint: 'Retouch the active picture (banana2)' },
    { id: 'nb3', label: 'Banana 3', hint: 'Nano Banana 3: edit only a painted part, split into layers, cut out, upscale to 8K, layered SVG' },
    { id: 'layers', label: 'Layers', hint: 'Versions, overlay layers and linked assets' },
    { id: 'info', label: 'Info', hint: 'Version info and lineage' },
  ];
}

/** Tab to show when the stored tab is not offered on this node (e.g. Retouch remembered from a picture node). */
export function effectiveTab(tabs: TabSpec[], stored: InspectorTab): InspectorTab {
  return tabs.some((t) => t.id === stored) ? stored : 'params';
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
