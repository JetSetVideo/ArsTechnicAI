// Edit actions + keyboard for a rig (shared by the inspector panel and the stage).
import { useCallback } from 'react';
import {
  addLight, canAdd, changeType, duplicateLight, newLightId, nudgeLight, removeLight, toggleLight, updateLight,
  type LightSource, type LightType,
} from '@/lib/lightroom/lights';

const EDITABLE = 'input, textarea, select, [contenteditable="true"]';

export function useRigActions(lights: LightSource[], commit: (next: LightSource[]) => void, selectedId: string | null, select: (id: string | null) => void) {
  const add = useCallback((type: LightType, x = 0.5, y = 0.5) => {
    if (!canAdd(lights)) return;
    const id = newLightId();
    commit(addLight(lights, type, x, y, id));
    select(id);
  }, [commit, lights, select]);
  const update = useCallback((id: string, patch: Partial<Omit<LightSource, 'id'>>) => commit(updateLight(lights, id, patch)), [commit, lights]);
  const setType = useCallback((id: string, type: LightType) => commit(changeType(lights, id, type)), [commit, lights]);
  const toggle = useCallback((id: string) => commit(toggleLight(lights, id)), [commit, lights]);
  const duplicate = useCallback((id: string) => {
    const nid = newLightId();
    const next = duplicateLight(lights, id, nid);
    if (next !== lights) { commit(next); select(nid); }
  }, [commit, lights, select]);
  const remove = useCallback((id: string) => {
    const i = lights.findIndex((l) => l.id === id);
    const next = removeLight(lights, id);
    if (next === lights) return;
    commit(next);
    select(next[Math.min(i, next.length - 1)]?.id ?? null);
  }, [commit, lights, select]);
  const wheel = useCallback((id: string, dPower: number, dSoft: number) => {
    const l = lights.find((v) => v.id === id);
    if (l) update(id, { power: l.power + dPower, softness: l.softness + dSoft });
  }, [lights, update]);

  /** Arrows nudge 1 % (⇧ 10 %), Delete/Backspace removes, ⌘D duplicates. Returns true when handled. */
  const onKey = useCallback((e: { key: string; shiftKey: boolean; metaKey: boolean; ctrlKey: boolean; target: EventTarget | null; preventDefault(): void; stopPropagation(): void }) => {
    if (!selectedId) return false;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.(EDITABLE)) return false;
    const step = e.shiftKey ? 0.1 : 0.01;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (d[e.key]) {
      commit(nudgeLight(lights, selectedId, d[e.key][0], d[e.key][1]));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      remove(selectedId);
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      duplicate(selectedId);
    } else {
      return false;
    }
    e.preventDefault();
    e.stopPropagation();
    return true;
  }, [commit, duplicate, lights, remove, selectedId]);

  return { add, update, setType, toggle, duplicate, remove, wheel, onKey };
}
