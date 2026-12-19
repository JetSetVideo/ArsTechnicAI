// R19 lane CUT-UI — a card-face word opens ONE field of the Cut panel (NODE-SENTENCE S1, the `requestGenerateField`
// pattern): the inspector opens on Params, the field's section is revealed (not a remembered fold) and the field is
// focused. Also "open the large view" requests (double-click on the card picture → the Cuts section).
import { usePipelineStore } from '@/stores/pipelineStore';

export type CutField = 'source' | 'cuts' | 'pieces' | 'fit' | 'background' | 'format' | 'large';

export const CUT_SECTIONS = { made: 'What will be made', source: 'Source', cuts: 'Cuts', output: 'Output' } as const;
export type CutSectionKey = keyof typeof CUT_SECTIONS;

/** The panel section each field lives in. */
export function sectionOfCutField(field: string): CutSectionKey | undefined {
  switch (field) {
    case 'source': return 'source';
    case 'cuts': case 'large': return 'cuts';
    case 'pieces': case 'fit': case 'background': case 'format': return 'output';
    default: return undefined;
  }
}

type Req = { nodeId: string; field: CutField; at: number } | null;
let current: Req = null;
const subs = new Set<() => void>();

export function subscribeCutField(cb: () => void): () => void { subs.add(cb); return () => { subs.delete(cb); }; }
export function currentCutField(): Req { return current; }

/** Ask the panel for a field. Opens the inspector on Params for the card and focuses `[data-cut-field="<field>"]`. */
export function requestCutField(nodeId: string, field: CutField): void {
  current = { nodeId, field, at: Date.now() };
  subs.forEach((f) => f());
  const st = usePipelineStore.getState();
  if (st.selectedId !== nodeId) st.select(nodeId);
  st.openInspectorTab(nodeId, 'params');
  if (typeof document === 'undefined' || field === 'large') return;
  let tries = 0;
  const look = () => {
    tries += 1;
    const el = document.querySelector<HTMLElement>(`[data-cut-field="${field}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center' });
      const t = el.matches('input, select, button') ? el : el.querySelector<HTMLElement>('[aria-checked="true"], input, select, button');
      t?.focus({ preventScroll: true });
      return;
    }
    if (tries < 15) setTimeout(look, 50);
  };
  setTimeout(look, 30);
}

/** The panel consumed a "large" request. */
export function clearCutField(): void { current = null; }
