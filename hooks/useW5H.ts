/**
 * useW5H — W5H tracking bound to one UI surface.
 *
 *   const t = useW5H('create-project-modal');
 *   t.track('chip.toggle', { detail: { group: 'format', value: 'comic', on: true }, target: e.currentTarget });
 *   const s = t.span('project.create'); …; s.end('ok');
 *
 * Stable identity across renders (safe in deps arrays). No-op on the server.
 * In debug mode each render of the calling component is counted under `surface`.
 *
 * useW5HBoot() — mount once (pages/_app.tsx): binds the browser client (window.__ars,
 * input-device listeners, 5 s flush, pagehide beacon, window.onerror) and mirrors
 * new logStore / errorStore entries as W5H events.
 */

import { useEffect, useMemo } from 'react';
import { getW5H, takeNew, w5h, type W5HInput, type W5HSpan } from '@/lib/telemetry/w5h';
import { countRender } from '@/lib/telemetry/debug';
import type { W5HEvent } from '@/lib/telemetry/types';
import { useLogStore } from '@/stores/logStore';
import { useErrorStore } from '@/stores/errorStore';

export interface BoundW5H {
  surface: string;
  track(action: string, rest?: Omit<W5HInput, 'action'>): W5HEvent | null;
  span(name: string, meta?: Partial<W5HInput>): W5HSpan;
  setIntent(intent: string, step?: string): void;
}

export function useW5H(surface: string): BoundW5H {
  countRender(surface);
  return useMemo<BoundW5H>(() => ({
    surface,
    track: (action, rest = {}) => w5h.track({ surface, ...rest, action }),
    span: (name, meta = {}) => w5h.span(name, { surface, ...meta }),
    setIntent: (intent, step) => w5h.setIntent(intent, step),
  }), [surface]);
}

/** Boots the browser client and the store bridge. Entries present at boot are history, not mirrored. */
export function useW5HBoot(): void {
  useEffect(() => {
    const c = getW5H();
    if (!c) return;
    const seenErr = new Set(useErrorStore.getState().events.map((e) => e.id));
    const seenLog = new Set(useLogStore.getState().entries.map((e) => e.id));

    const offErr = useErrorStore.subscribe((s) => {
      for (const e of takeNew(s.events, seenErr)) {
        c.track({
          action: `error.${e.code}`,
          stream: 'error',
          outcome: 'error',
          error: e.message,
          detail: { code: e.code, context: e.context, sourceId: e.id, source: 'errorStore' },
        });
      }
    });
    const offLog = useLogStore.subscribe((s) => {
      for (const e of takeNew(s.entries, seenLog)) {
        // Digests are folds of older entries (lib/analytics/historyDigest.ts), not new actions.
        if ((e as { isDigest?: boolean }).isDigest) continue;
        const failed = e.type.endsWith('_fail');
        c.track({
          action: e.type.replace(/_/g, '.'),
          ...(failed ? { stream: 'error' as const, outcome: 'error' as const, error: e.description } : {}),
          detail: { description: e.description, data: e.data, projectId: e.projectId, undoable: e.undoable, sourceId: e.id, source: 'logStore' },
        });
      }
    });
    return () => { offErr(); offLog(); };
  }, []);
}

export default useW5H;
