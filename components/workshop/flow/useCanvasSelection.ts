import { groupInfo, groupMembers } from '@/lib/pipeline/groupTree';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { STAGES } from '@/lib/pipeline/catalog';
import { sharedPlate } from '@/lib/pipeline/nodeGroups';
import type { PipelineNode, PipelineStageId, PipelineViewport } from '@/types/pipeline';

export type SelectionMode = 'nodes' | 'group' | 'lane' | null;

interface Options {
  canvasRef: React.RefObject<HTMLDivElement>;
  nodes: PipelineNode[];
  selectedId: string | null;
  viewport: PipelineViewport;
  /** the marquee is being drawn: the selection bar waits */
  selecting: boolean;
  focusElements: (elements: HTMLElement[], mode: 'center' | 'fit') => void;
}

/**
 * Canvas selection beyond the store's single `selectedId`: marquee-picked nodes, a selected
 * group plate or stage lane — what the selection bar shows, where it sits, and its actions
 * (group ⌘G / ungroup ⇧⌘G / delete / clear). Split out of WorkshopFlow, behaviour unchanged.
 */
export function useCanvasSelection({ canvasRef, nodes, selectedId, viewport, selecting, focusElements }: Options) {
  const [picked, setPicked] = useState<string[]>([]);
  const pickedRef = useRef<string[]>([]);
  pickedRef.current = picked;
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [selectedLane, setSelectedLane] = useState<PipelineStageId | null>(null);
  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) return;
    setSelectedClusterId(null);
    setSelectedLane(null);
  }, [selectedId]);

  /** Select one thing (a lane or a plate) and drop every other selection. */
  const selectOnly = useCallback((target: { lane?: PipelineStageId; cluster?: string }) => {
    setSelectedLane(target.lane ?? null);
    setSelectedClusterId(target.cluster ?? null);
    setPicked([]);
    usePipelineStore.getState().select(null);
  }, []);

  const deleteTarget = useMemo(() => {
    if (selectedClusterId) {
      const members = groupMembers(nodes, selectedClusterId);
      if (members.length === 0) return null;
      return { ids: members.map((node) => node.id), label: groupInfo(nodes, selectedClusterId)?.title || 'group' };
    }
    if (selectedLane) {
      const members = nodes.filter((node) => node.stage === selectedLane && node.inLane !== false);
      if (members.length === 0) return null;
      return { ids: members.map((node) => node.id), label: STAGES[selectedLane].title };
    }
    if (selectedNode) return { ids: [selectedNode.id], label: selectedNode.title };
    if (picked.length > 0) {
      const members = nodes.filter((node) => picked.includes(node.id));
      if (members.length === 0) return null;
      return {
        ids: members.map((node) => node.id),
        label: members.length === 1 ? members[0].title : `${members.length} nodes`,
      };
    }
    return null;
  }, [nodes, picked, selectedClusterId, selectedLane, selectedNode]);

  const pickedOrSelected = useMemo(
    () => (picked.length > 0 ? picked : selectedId ? [selectedId] : []),
    [picked, selectedId],
  );
  const selectionMode: SelectionMode = selectedClusterId
    ? 'group'
    : selectedLane
      ? 'lane'
      : picked.length > 0
        ? 'nodes'
        : null;
  const [barAnchor, setBarAnchor] = useState<{ x: number; y: number } | null>(null);

  /** The drawn elements of whatever is selected (cards, a plate, a lane). */
  const selectionElements = useCallback((): HTMLElement[] => {
    const root = canvasRef.current;
    if (!root) return [];
    const esc = (value: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value);
    if (selectedClusterId) return [...root.querySelectorAll<HTMLElement>(`[data-cluster-id="${esc(selectedClusterId)}"]`)];
    if (selectedLane) return [...root.querySelectorAll<HTMLElement>(`[data-lane-stage="${esc(selectedLane)}"]`)];
    return pickedOrSelected.flatMap((id) => [...root.querySelectorAll<HTMLElement>(`[data-node][data-node-id="${esc(id)}"]`)]);
  }, [canvasRef, selectedClusterId, selectedLane, pickedOrSelected]);

  // Keep the bar just above the selection (or below it near the top edge).
  // A group has its tools in its own header (GroupToolbar): no floating bar for it.
  useLayoutEffect(() => {
    if (!selectionMode || selectionMode === 'group' || selecting) { setBarAnchor(null); return; }
    const root = canvasRef.current;
    const elements = selectionElements();
    if (!root || elements.length === 0) { setBarAnchor(null); return; }
    const bounds = root.getBoundingClientRect();
    const boxes = elements.map((el) => el.getBoundingClientRect());
    const left = Math.min(...boxes.map((b) => b.left)) - bounds.left;
    const right = Math.max(...boxes.map((b) => b.right)) - bounds.left;
    const top = Math.min(...boxes.map((b) => b.top)) - bounds.top;
    const bottom = Math.max(...boxes.map((b) => b.bottom)) - bounds.top;
    const x = Math.min(bounds.width - 140, Math.max(140, (left + right) / 2));
    const above = top - 10;
    const y = above > 56 ? above : Math.min(bounds.height - 12, bottom + 56);
    setBarAnchor((prev) => (prev && Math.abs(prev.x - x) < 0.5 && Math.abs(prev.y - y) < 0.5 ? prev : { x, y }));
  }, [canvasRef, selectionMode, selecting, selectionElements, viewport, nodes]);

  const centerSelection = useCallback(() => focusElements(selectionElements(), 'center'), [focusElements, selectionElements]);

  const deleteSelection = useCallback(() => {
    if (!deleteTarget) return;
    if (deleteTarget.ids.length > 1) {
      // G2 wording (lane assets): deleting removes cards from the canvas only, never the pictures.
      const confirmed = window.confirm(`Delete ${deleteTarget.label} from the canvas?\n\nIts pictures stay in this project's folder in the Explorer. Undo brings the cards back.`);
      if (!confirmed) return;
    }
    usePipelineStore.getState().removeNodes(deleteTarget.ids);
    if (selectedLane) usePipelineStore.getState().closeStage(selectedLane);
    setSelectedClusterId(null);
    setSelectedLane(null);
    setPicked([]);
  }, [deleteTarget, selectedLane]);

  const clearSelection = useCallback(() => {
    setPicked([]);
    setSelectedClusterId(null);
    setSelectedLane(null);
    usePipelineStore.getState().select(null);
  }, []);

  const groupSelection = useCallback(() => {
    if (pickedOrSelected.length === 0) return;
    const clusterId = usePipelineStore.getState().groupNodes(pickedOrSelected);
    if (!clusterId) return;
    setPicked([]);
    setSelectedLane(null);
    setSelectedClusterId(clusterId);
    // The plate may land in free space off-screen: bring it into view.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const root = canvasRef.current;
      const plate = root?.querySelector<HTMLElement>(`[data-cluster-id="${clusterId}"]`);
      if (!root || !plate) return;
      const view = root.getBoundingClientRect();
      const box = plate.getBoundingClientRect();
      const visible = box.left >= view.left && box.right <= view.right && box.top >= view.top && box.bottom <= view.bottom;
      if (!visible) focusElements([plate], box.width > view.width || box.height > view.height ? 'fit' : 'center');
    }));
  }, [canvasRef, pickedOrSelected, focusElements]);

  const ungroupSelection = useCallback(() => {
    const clusterId = selectedClusterId ?? sharedPlate(usePipelineStore.getState().nodes, pickedOrSelected);
    if (!clusterId) return;
    const members = groupMembers(usePipelineStore.getState().nodes, clusterId).map((node) => node.id);
    usePipelineStore.getState().ungroupCluster(clusterId);
    setSelectedClusterId(null);
    setPicked(members);
  }, [selectedClusterId, pickedOrSelected]);

  // ⌘G groups the selection, ⇧⌘G dissolves the selected group.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'g') return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      // The layers list has its own ⌘G / ⇧⌘G for layers.
      if (target?.closest?.('[data-layer-tree]')) return;
      if (event.shiftKey) {
        if (!selectedClusterId && !sharedPlate(usePipelineStore.getState().nodes, pickedOrSelected)) return;
        event.preventDefault();
        ungroupSelection();
      } else {
        if (pickedOrSelected.length === 0 || selectedClusterId) return;
        event.preventDefault();
        groupSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [groupSelection, ungroupSelection, pickedOrSelected, selectedClusterId]);

  return {
    picked, setPicked, pickedRef, selectedClusterId, setSelectedClusterId, selectedLane, setSelectedLane, selectOnly,
    selectedNode, deleteTarget, pickedOrSelected, selectionMode, barAnchor,
    centerSelection, deleteSelection, clearSelection, groupSelection, ungroupSelection,
  };
}
