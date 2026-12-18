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

/**
 * R16 STR-07: a model route answer that means "this model is not there for this key" even without the structured
 * `code` (a raw Google 404 "models/… is not found", "not supported for generateContent", "not available").
 * Quota / key / rate-limit sentences are NOT model failures.
 */
export function isModelNotFound(status: number, message: string): boolean {
  const m = message.toLowerCase();
  if (/api key|quota|rate limit|permission|billing/.test(m)) return false;
  if (/\bmodels?\/[\w.\-]+.*\b(is )?not found\b/.test(m) || /\bmodel\b.*\bnot (found|supported|available)\b/.test(m)) return true;
  if (/not supported for (generatecontent|interactions)/.test(m)) return true;
  return status === 404 && /not found/.test(m);
}

/**
 * Error for a failed JSON route call: structured for model failures, a plain Error otherwise.
 * R16 STR-07: pass `model` (the API id the call asked for) and an UNSTRUCTURED "not found" answer becomes a
 * ModelUnavailableError with `tried: [model]` — so every caller (Generate batch, Sheet, Edit) stops at the first one.
 */
export function apiErrorFrom(url: string, status: number, data: unknown, model?: string): Error {
  const body = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const message = typeof body.error === 'string' && body.error ? body.error : `${url} failed (${status})`;
  if (body.code !== MODEL_UNAVAILABLE) {
    if (model && isModelNotFound(status, message)) {
      return new ModelUnavailableError({ code: MODEL_UNAVAILABLE, message, tried: [model] });
    }
    return new Error(message);
  }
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
