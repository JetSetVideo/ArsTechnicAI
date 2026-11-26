/**
 * Typed generation errors (lane `genfill`). The UI shows `message` and points the user at `settingsPath`.
 * Messages are built here or sanitised with `scrubSecret` — a provider key never reaches a message.
 */

export type GenErrorCode = 'NO_KEY' | 'UNSUPPORTED' | 'PROVIDER' | 'NETWORK' | 'ABORTED' | 'TOO_LARGE';

export const SETTINGS_PATH = 'Settings › AI Models';

export interface GenErrorInfo {
  code: GenErrorCode;
  message: string;
  settingsPath: string;
  status?: number;
}

export class GenError extends Error implements GenErrorInfo {
  code: GenErrorCode;
  settingsPath: string;
  status?: number;
  constructor(code: GenErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GenError';
    this.code = code;
    this.settingsPath = SETTINGS_PATH;
    if (status !== undefined) this.status = status;
  }
  toJSON(): GenErrorInfo {
    return { code: this.code, message: this.message, settingsPath: this.settingsPath, ...(this.status !== undefined ? { status: this.status } : {}) };
  }
}

export function isGenError(e: unknown): e is GenError {
  return !!e && typeof e === 'object' && (e as { name?: string }).name === 'GenError' && typeof (e as { code?: unknown }).code === 'string';
}

/** Remove every occurrence of the secret (and obvious key-shaped tokens) from a string. */
export function scrubSecret(text: string, secret?: string | null): string {
  let out = String(text ?? '');
  if (secret && secret.length >= 4) out = out.split(secret).join('[redacted]');
  // Bearer tokens, OpenAI-style keys, Google keys, ?key= query params.
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [redacted]')
    .replace(/\bsk-[A-Za-z0-9_\-]{8,}/g, '[redacted]')
    .replace(/\bAIza[0-9A-Za-z_\-]{20,}/g, '[redacted]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]');
  return out.slice(0, 500);
}

export function isAbortError(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { name?: string }).name === 'AbortError';
}

/** Normalise anything thrown during a generation into a GenError (never leaking the key). */
export function toGenError(e: unknown, secret?: string | null): GenError {
  if (isGenError(e)) return e;
  if (isAbortError(e)) return new GenError('ABORTED', 'Generation cancelled.');
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof TypeError) return new GenError('NETWORK', `Network error: ${scrubSecret(msg, secret)}`);
  return new GenError('PROVIDER', scrubSecret(msg, secret));
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new GenError('ABORTED', 'Generation cancelled.');
}
