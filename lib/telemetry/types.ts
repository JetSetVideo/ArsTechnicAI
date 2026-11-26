/**
 * W5H event contract — frozen for swarm wave W1/W2 (docs/swarm/CONTRACT.md).
 *
 * Every event the app or an agent records answers the same six questions, so a
 * user session and an agent's run can be read side by side by tools/logs/analyze.ts.
 * Producers: lib/telemetry/w5h.ts (lane `chronicler`).
 * Store:     pages/api/telemetry/logs.ts → .ars-data/logs/<stream>-YYYY-MM-DD.jsonl (lane `archivist`).
 * Reader:    tools/logs/analyze.ts (lane `analyst`).
 * New fields must be OPTIONAL; never rename a field below.
 */

export type W5HStream = 'user' | 'agent' | 'perf' | 'error';

export interface W5HEvent {
  /** Schema version. Bump only with a migration note in CONTRACT.md. */
  v: 1;
  /** Unique id (crypto.randomUUID or `${ts}-${rand}`). */
  id: string;
  stream: W5HStream;
  /** WHEN — epoch ms, plus ms since page load for ordering within a session. */
  when: { ts: number; sinceLoadMs?: number };
  /** WHERE — route, UI surface and the element acted on. */
  where: { route: string; surface: string; element?: string; viewport?: { w: number; h: number; dpr: number } };
  /** WHAT — a dotted verb and an optional payload (never secrets, never data URLs). */
  what: { action: string; detail?: Record<string, unknown> };
  /** WHY — the intent or step of the journey this event serves (e.g. 'create-project', 'comic-ww2'). */
  why: { intent: string; step?: string };
  /** HOW — input device and the outcome. */
  how: { input?: 'mouse' | 'keyboard' | 'touch' | 'pen' | 'programmatic'; outcome: 'ok' | 'noop' | 'error' | 'cancel'; durationMs?: number; error?: string };
  /** WHO — the actor: a human session or a named agent. */
  who: { actor: 'user' | 'agent'; name?: string; session: string };
}

/** Upper bounds the archivist enforces (and the optimiser stress-tests). */
export const W5H_LIMITS = {
  maxEventBytes: 8 * 1024,
  maxBatch: 200,
  maxDetailKeys: 32,
} as const;
