// W10 fix (lane reuse) — cards dropped into a group plate JOIN it; dragged out, they LEAVE it (Malik: "dragging
// Annotate inside the plate did not join"). The card drag itself lives in PipelineNodeCard / useCanvasInput (not
// ours): this hook watches the shared drag preview (lib dragPreview) — a card drag commits its position, THEN
// clears the preview — and re-checks the dropped cards' groups with the pure `regroupDropped` (groupTree.ts).
// A single NEW free card (Add node, wire-drop spawn) landing inside a plate joins it the same way.
// The membership write lands within the store's undo window of the move → move + join = ONE undo step.
import { useEffect } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { regroupDropped, groupInfo, type RegroupChange } from '@/lib/pipeline/groupTree';
import { useDragPreview } from '../dragPreview';

function tellUser(changes: RegroupChange[], titleOf: (id: string) => string | undefined): void {
  if (!changes.length) return;
  const into = changes.filter((c) => c.to);
  const out = changes.filter((c) => !c.to);
  const n = (k: number) => (k === 1 ? '1 card' : `${k} cards`);
  const title = into.length
    ? `${n(into.length)} added to “${into[0].toTitle || 'the group'}”`
    : `${n(out.length)} taken out of “${titleOf(out[0].from ?? '') || 'the group'}”`;
  useToastStore.getState().addToast({ type: 'info', title, message: 'Undo (⌘Z) puts it back.', duration: 2500 });
}

/** Apply `regroupDropped` to the live store (one write). Exported for tests. */
export function regroupInStore(ids: string[]): RegroupChange[] {
  const st = usePipelineStore.getState();
  if (st.isLoadingProject) return [];
  const before = st.nodes;
  const { nodes, changes } = regroupDropped(before, ids);
  if (nodes === before) return [];
  usePipelineStore.setState({ nodes });
  tellUser(changes, (id) => groupInfo(before, id)?.title);
  return changes;
}

export function useDropIntoGroup(): void {
  useEffect(() => {
    let session: { ids: string[]; at: Map<string, string> } | null = null;
    const posKey = (id: string) => {
      const n = usePipelineStore.getState().nodes.find((x) => x.id === id);
      return n ? `${n.x},${n.y},${n.inLane ? 1 : 0}` : '';
    };
    const offPreview = useDragPreview.subscribe((s, prev) => {
      const active = s.id !== null || s.group !== null;
      const was = prev.id !== null || prev.group !== null;
      if (active && !was) {
        // Resizes (w/h) and whole-plate header drags keep memberships.
        if ((s.id && (s.w !== undefined || s.h !== undefined)) || s.group?.source === 'plate') { session = null; return; }
        const ids = s.id ? [s.id] : s.group?.ids ?? [];
        session = { ids, at: new Map(ids.map((id) => [id, posKey(id)])) };
        return;
      }
      if (!active && was && session) {
        const done = session;
        session = null;
        // After the card's own pointerup work (settle into a lane, compact) has run.
        queueMicrotask(() => {
          const moved = done.ids.filter((id) => posKey(id) !== done.at.get(id));
          if (moved.length) regroupInStore(moved);
        });
      }
    });
    const offNodes = usePipelineStore.subscribe((s, prev) => {
      if (s.nodes === prev.nodes || s.isLoadingProject || prev.isLoadingProject || s.nodes.length !== prev.nodes.length + 1) return;
      const old = new Set(prev.nodes.map((n) => n.id));
      const added = s.nodes.filter((n) => !old.has(n.id));
      if (added.length !== 1) return;
      const card = added[0];
      if (card.clusterId || card.inLane !== false || card.x === undefined || card.y === undefined) return;
      queueMicrotask(() => regroupInStore([card.id]));
    });
    return () => { offPreview(); offNodes(); };
  }, []);
}
