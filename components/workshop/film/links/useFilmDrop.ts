// R13 lane WIRING (SPEC D3/D10): drag a card, picked cards or a whole plate onto a Film card = add it to that Film.
// The card drag itself is not ours (PipelineNodeCard / GroupPlates): like useDropIntoGroup we watch the shared drag
// preview. While it is active the pointer is tested against every Film card's drawn rect (highlight); when it ends
// over a Film, the dragged cards go back where they were and `addToFilm` runs — move + add land in the store's undo
// window, so the whole gesture is ONE undo step labelled "Added N clips to <Film>". A drag that does not end on a
// Film is left alone (normal move, drop-into-plate).
import { useEffect, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { FILM_TYPE, type FilmSource } from '@/lib/film/model';
import { groupMembers } from '@/lib/pipeline/groupTree';
import type { PipelineNode } from '@/types/pipeline';
import { useDragPreview } from '../../dragPreview';
import { filmRequestOf, sendToFilm } from './filmActions';

interface DropSession {
  ids: string[];
  /** The dragged cards as they were before the drag (restored on a Film drop). */
  before: Map<string, PipelineNode>;
  plate: boolean;
}

/** The Film card under a client point (dragged cards excluded), by drawn rect. */
export function filmAt(x: number, y: number, skip: ReadonlySet<string>): string | null {
  const films = usePipelineStore.getState().nodes.filter((n) => n.type === FILM_TYPE && !skip.has(n.id));
  for (const film of films) {
    const el = document.querySelector<HTMLElement>(`[data-node][data-node-id="${CSS.escape(film.id)}"]`);
    const r = el?.getBoundingClientRect();
    if (r && r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return film.id;
  }
  return null;
}

/** The plate whose members are exactly the dragged ids (a header drag moves every member). */
function draggedPlate(nodes: readonly PipelineNode[], ids: readonly string[]): string | null {
  const want = new Set(ids);
  const candidates = new Set<string>();
  for (const id of ids) {
    const n = nodes.find((x) => x.id === id);
    if (n?.clusterId) candidates.add(n.clusterId);
    n?.clusterParents?.forEach((p) => candidates.add(p.id));
  }
  for (const groupId of candidates) {
    const members = groupMembers(nodes, groupId).map((n) => n.id);
    if (members.length === want.size && members.every((id) => want.has(id))) return groupId;
  }
  return null;
}

/** Returns the Film card id under the dragged item (drop highlight), or null. */
export function useFilmDrop(): string | null {
  const [over, setOver] = useState<string | null>(null);

  useEffect(() => {
    let session: DropSession | null = null;
    let target: string | null = null;
    const setTarget = (id: string | null) => { if (id !== target) { target = id; setOver(id); } };
    const onMove = (event: PointerEvent) => {
      if (!session) return;
      setTarget(filmAt(event.clientX, event.clientY, new Set(session.ids)));
    };
    // The release point decides (capture phase: before the card / plate commits and clears the preview).
    const offPreview = useDragPreview.subscribe((s, prev) => {
      const active = s.id !== null || s.group !== null;
      const was = prev.id !== null || prev.group !== null;
      if (active && !was) {
        // Resizes keep their place; a Film card dragged alone is never dropped into itself or another Film.
        if (s.id && (s.w !== undefined || s.h !== undefined)) { session = null; return; }
        const ids = s.id ? [s.id] : s.group?.ids ?? [];
        const nodes = usePipelineStore.getState().nodes;
        const before = new Map(nodes.filter((n) => ids.includes(n.id)).map((n) => [n.id, n]));
        if ([...before.values()].every((n) => n.type === FILM_TYPE)) { session = null; return; }
        session = { ids, before, plate: s.group?.source === 'plate' };
        return;
      }
      if (!active && was && session) {
        const done = session;
        const filmId = target;
        session = null;
        setTarget(null);
        if (!filmId) return;
        // After the drag's own commit and useDropIntoGroup's regroup (both queued before this one).
        queueMicrotask(() => queueMicrotask(() => dropOnFilm(done, filmId)));
      }
    });
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onMove, true);
    return () => {
      offPreview();
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onMove, true);
    };
  }, []);

  return over;
}

function dropOnFilm(done: DropSession, filmId: string): void {
  const store = usePipelineStore.getState();
  const groupId = done.plate ? draggedPlate(store.nodes, done.ids) : null;
  // Back where they were (position, lane, plate membership): the gesture means "send", not "move".
  const restored = store.nodes.map((n) => done.before.get(n.id) ?? n);
  if (restored.some((n, i) => n !== store.nodes[i])) usePipelineStore.setState({ nodes: restored });
  const nodes = usePipelineStore.getState().nodes;
  const request = groupId
    ? { sources: [{ kind: 'group', id: groupId } as FilmSource] }
    : filmRequestOf(nodes, { ids: done.ids, groupId: null });
  sendToFilm({ sources: request.sources, filmId });
}
