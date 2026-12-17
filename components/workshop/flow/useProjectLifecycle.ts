import { useEffect, useRef } from 'react';
import { usePipelineStore, NODE_W, NODE_H, nodeSize } from '@/stores/pipelineStore';
import { useSettingsStore, useLogStore } from '@/stores';
import { useBlueprintStore } from '@/stores/blueprintStore';
import { PENDING_BLUEPRINT_KEY } from '@/lib/pipeline/blueprintBridge';
import { CLUSTER_GAP_MIN_X, packCluster, plateAround } from '@/lib/pipeline/clusterLayout';
import { withCharacterVersion } from '@/lib/pipeline/characterRefs';
import { PENDING_BLUEPRINT_MODE_KEY, isStudioBlueprint, studioInsertLabel, takeStudioBlueprint } from '@/lib/assets/assetCreatorGraph';
import { BIBLE_NODE_TYPE } from '@/lib/bible';
import { matchShortcut } from '@/lib/shortcuts';
import type { Blueprint } from '@/types/blueprint';
import type { PipelineNode } from '@/types/pipeline';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * R14 STUDIO-BRIDGE: insert a studio / cast blueprint as ONE undo step — the cards (applyBlueprint) and, in the
 * same tick, each bible card's Character version + the lineup picture as the Lineup Import's version (blueprints
 * copy params, never versions). Returns the inserted node ids.
 */
/** STW-12: name the insert's history step (store action `labelLastEdit`, see artifacts/r14-assets/fix-studio/proposals.md). */
function labelInsert(label: string): void {
  usePipelineStore.getState().labelLastEdit(label);
}

export function insertStudioBlueprint(blueprint: Blueprint, mode: 'replace' | 'insert'): string[] {
  const before = new Set(usePipelineStore.getState().nodes.map((n) => n.id));
  usePipelineStore.getState().applyBlueprint(blueprint, mode);
  const now = Date.now();
  const inserted: string[] = [];
  usePipelineStore.setState((s) => ({
    nodes: s.nodes.map((n) => {
      if (mode === 'insert' && before.has(n.id)) return n;
      inserted.push(n.id);
      if (n.type === BIBLE_NODE_TYPE) return withCharacterVersion(n, newId, now);
      const lineup = n.params.lineup as { width?: number; height?: number } | undefined;
      if (n.type === 'import' && lineup && typeof n.params.file === 'string' && n.variants.length === 0) {
        const id = newId();
        const name = n.params.file.split('/').pop() ?? 'lineup.png';
        return {
          ...n, activeVariantId: id,
          variants: [{ id, label: name, createdAt: now, image: n.params.file, meta: { imported: true, name, width: lineup.width, height: lineup.height, sourceKind: 'file', board: 'lineup' } }],
        };
      }
      return n;
    }),
  }));
  labelInsert(studioInsertLabel(blueprint));
  return inserted;
}

interface Project { id: string; name: string }

/**
 * Everything the workshop does around a project's life: load on open/switch, one-time
 * clean-ups once it is loaded, a pending blueprint from the dashboard, undo shortcut,
 * history/debug handles, final save on unmount, and the one-time cluster spacing settle.
 * (Split out of WorkshopFlow, behaviour unchanged.)
 */
export function useProjectLifecycle(
  currentProject: Project,
  isLoadingProject: boolean,
  loadedProjectId: string | null,
  nodes: PipelineNode[],
): void {
  // Workshop state is scoped per-project (stores/pipelineStore.ts) — load the
  // right project's nodes/scenes on mount/switch. Saving is handled by the
  // store's own dirty-checked, debounced autosave; we only flush on unmount/switch.
  useEffect(() => {
    void usePipelineStore.getState().loadForProject(currentProject.id, currentProject.name);
  }, [currentProject.id, currentProject.name]);

  // A lone imported picture is not a moodboard. Release it once the project is open
  // so an older drop (slotted into Concept) does not keep a hidden lane membership.
  useEffect(() => {
    if (isLoadingProject || loadedProjectId !== currentProject.id) return;
    usePipelineStore.getState().releaseSparseMoodboard();
    usePipelineStore.getState().compactLanes();
  }, [isLoadingProject, loadedProjectId, currentProject.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isLoadingProject || loadedProjectId !== currentProject.id) return;
    const applyPending = () => {
      // STW-13: carriers left in Saved graphs by older builds (or an aborted navigation) are not saved graphs.
      for (const leftover of useBlueprintStore.getState().blueprints.filter(isStudioBlueprint)) useBlueprintStore.getState().removeBlueprint(leftover.id);
      const blueprintId = sessionStorage.getItem(PENDING_BLUEPRINT_KEY);
      if (!blueprintId) return;
      const mode = sessionStorage.getItem(PENDING_BLUEPRINT_MODE_KEY) === 'insert' ? 'insert' : 'replace';
      sessionStorage.removeItem(PENDING_BLUEPRINT_KEY);
      sessionStorage.removeItem(PENDING_BLUEPRINT_MODE_KEY);
      if (isStudioBlueprint({ id: blueprintId })) {
        // Studio / cast graphs are one-off carriers (sessionStorage): drop them once on the canvas.
        const carrier = takeStudioBlueprint(sessionStorage, blueprintId);
        if (carrier) insertStudioBlueprint(carrier, mode);
        return;
      }
      useBlueprintStore.getState().ensureStarters();
      const blueprint = useBlueprintStore.getState().blueprints.find((item) => item.id === blueprintId);
      if (blueprint) usePipelineStore.getState().applyBlueprint(blueprint, mode);
    };
    if (useBlueprintStore.persist.hasHydrated()) {
      applyPending();
      return;
    }
    return useBlueprintStore.persist.onFinishHydration(applyPending);
  }, [isLoadingProject, loadedProjectId, currentProject.id]);

  useEffect(() => {
    usePipelineStore.getState().clearRetiredModelErrors();
  }, []);

  useEffect(() => {
    const history = {
      steps: () => useLogStore.getState().getEntriesForCurrentProject()
        .filter((entry) => entry.type === 'workshop_edit')
        .map((entry) => ({
          id: entry.id,
          sentence: entry.description,
          at: entry.timestamp,
          returned: entry.data?.undone === true,
        })),
      undo: () => usePipelineStore.getState().undo(),
      redo: () => usePipelineStore.getState().redo(),
      depth: () => usePipelineStore.getState().undoDepth,
    };
    (window as unknown as Record<string, unknown>).__arsHistory = history;
    return () => {
      delete (window as unknown as Record<string, unknown>).__arsHistory;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      // Redo: ⇧⌘Z / ⇧Ctrl+Z, or Ctrl+Y (checked first: ⇧⌘Z would also match a loose undo shortcut).
      const key = event.key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;
      if (mod && !event.altKey && ((key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.metaKey))) {
        event.preventDefault();
        usePipelineStore.getState().redo();
        return;
      }
      const shortcut = useSettingsStore.getState().settings.shortcuts?.undo ?? 'mod+z';
      if (!matchShortcut(event, shortcut)) return;
      event.preventDefault();
      usePipelineStore.getState().undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    return () => {
      usePipelineStore.getState().saveForProject(currentProject.id, currentProject.name);
    };
  }, [currentProject.id, currentProject.name]);

  // Debug handle for automated driving/tests
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__arsPipeline = usePipelineStore;
  }, []);

  // Older plates were packed with a 52 px gap: re-pack them once per session.
  const clusterSpacingSettled = useRef(false);
  useEffect(() => {
    if (clusterSpacingSettled.current) return;
    if (isLoadingProject || loadedProjectId !== currentProject.id) return;
    const live = usePipelineStore.getState();
    if (live.nodes.length === 0) return;
    clusterSpacingSettled.current = true;
    const seen = new Set<string>();
    for (const node of live.nodes) {
      if (!node.clusterId || seen.has(node.clusterId) || node.x === undefined) continue;
      seen.add(node.clusterId);
      // Nested or arranged groups keep their layout: no re-pack.
      if (node.clusterParents?.length || (node.clusterLayout && node.clusterLayout !== 'free')
        || live.nodes.some((item) => item.clusterParents?.some((g) => g.id === node.clusterId))) continue;
      const members = live.nodes.filter((item) => item.clusterId === node.clusterId && item.x !== undefined);
      const ordered = [...members].sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
      let gap = Infinity;
      for (let index = 1; index < ordered.length; index += 1) {
        const left = ordered[index - 1];
        const right = ordered[index];
        const between = (right.x ?? 0) - (left.x ?? 0) - nodeSize(left).w;
        if (between > 0) gap = Math.min(gap, between);
      }
      const previousDefault = Number.isFinite(gap) && Math.abs(gap - 52) < 3;
      if (ordered.length < 2 || !Number.isFinite(gap) || (gap >= CLUSTER_GAP_MIN_X && !previousDefault)) continue;
      const ids = members.map((item) => item.id);
      const idSet = new Set(ids);
      const links = live.edges.filter((link) => idSet.has(link.from) && idSet.has(link.to));
      const frame = members.find((item) => item.clusterFrame)?.clusterFrame
        ?? plateAround(members.map((item) => {
          const size = nodeSize(item);
          return { x: item.x ?? 0, y: item.y ?? 0, w: size.w, h: size.h };
        }));
      const sizeOf = (memberId: string) => {
        const member = members.find((item) => item.id === memberId);
        return member ? nodeSize(member) : { w: NODE_W, h: NODE_H };
      };
      const packed = packCluster(ids, links, sizeOf);
      live.resizeCluster(node.clusterId, { x: frame.x, y: frame.y, w: packed.width, h: packed.height });
    }
  }, [nodes, isLoadingProject, loadedProjectId, currentProject.id]);
}
