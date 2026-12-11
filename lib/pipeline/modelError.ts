// ─────────────────────────────────────────────────────────────────────────────
// R12 R4 / FIX LK6 — structured model failures, dependency-free (no catalog import), so any module that calls a
// model route (Generate runner, NB3 client, Prompt AI writing / Improve) can throw them without import cycles.
// Re-exported by lib/pipeline/runState.ts.
// ─────────────────────────────────────────────────────────────────────────────

export const MODEL_UNAVAILABLE = 'model-unavailable';

// ── Structured model errors (R4) ────────────────────────────────────────────

export interface ModelFailure {
  code: typeof MODEL_UNAVAILABLE;
  /** The server's sentence (kept for old clients and for the inspector). */
  message: string;
  /** Model ids the server tried, in order. */
  tried: string[];
  /** What to do next, in words. */
  suggestion?: string;
}

/** Thrown by `apiErrorFrom` when a route answers `code: 'model-unavailable'`. */
export class ModelUnavailableError extends Error {
  readonly failure: ModelFailure;
  constructor(failure: ModelFailure) {
    super(failure.message);
    this.name = 'ModelUnavailableError';
    this.failure = failure;
  }
}

/** Error for a failed JSON route call: structured for model failures, a plain Error otherwise. */
export function apiErrorFrom(url: string, status: number, data: unknown): Error {
  const body = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const message = typeof body.error === 'string' && body.error ? body.error : `${url} failed (${status})`;
  if (body.code !== MODEL_UNAVAILABLE) return new Error(message);
  return new ModelUnavailableError({
    code: MODEL_UNAVAILABLE,
    message,
    tried: Array.isArray(body.tried) ? body.tried.filter((t): t is string => typeof t === 'string') : [],
    suggestion: typeof body.suggestion === 'string' && body.suggestion ? body.suggestion : undefined,
  });
}

/** The structured failure carried by an error, if it is a model failure. */
export function modelFailureOf(err: unknown): ModelFailure | null {
  return err instanceof ModelUnavailableError ? err.failure : null;
}
