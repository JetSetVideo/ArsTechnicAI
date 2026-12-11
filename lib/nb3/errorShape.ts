// ─────────────────────────────────────────────────────────────────────────────
// R12 FIX lane RUN (LK1) — the JSON body /api/nb3/run answers for a failed Nano Banana 3 call.
//
// Google answers a key that cannot reach Nano Banana 3 with 404 "models/… is not found", 400 "… not supported" or
// 403 "… does not have permission to access the model". Those become the same structured shape as
// /api/pipeline/generate (spec R4): 502 { error, code: 'model-unavailable', tried, suggestion }, so the card shows
// "Fix model" instead of "Retry". A bad key (401, "API key not valid") or a quota (429) stays what it is.
// Pure: no fs / sharp, so the route and vitest share it.
// ─────────────────────────────────────────────────────────────────────────────

import { isUnavailableModelError } from '@/lib/pipeline/bananaModels';
import { NB3_MODEL } from './ops';

export interface Nb3ErrorBody {
  error: string;
  code?: 'model-unavailable';
  tried?: string[];
  suggestion?: string;
}

/** A failure that says the KEY is wrong (not the model): never "model unavailable". */
const KEY_PROBLEM = /api key|api_key_invalid|unauthenticated|invalid authentication/i;

/** Is this Google failure "the key cannot reach Nano Banana 3"? */
export function isNb3ModelUnavailable(status: number, message: string): boolean {
  if (status === 401 || status === 429 || KEY_PROBLEM.test(message)) return false;
  if (isUnavailableModelError(status, message)) return true;
  return status === 403 && /model|permission/i.test(message);
}

/** Status + body for a failed /api/nb3/run call (`message` is already scrubbed of the key). */
export function nb3ErrorResponse(status: number, message: string): { status: number; body: Nb3ErrorBody } {
  if (!isNb3ModelUnavailable(status, message)) return { status, body: { error: message } };
  return {
    status: 502,
    body: {
      error: `Model unavailable (${NB3_MODEL}). Use a Google AI Studio key that can call Nano Banana 3.`,
      code: 'model-unavailable',
      tried: [NB3_MODEL],
      suggestion: `Google said: ${message.replace(new RegExp(`^${NB3_MODEL}:\\s*`), '').slice(0, 200)} `
        + '— pick Nano Banana 2 on the card, or use a key that can call Nano Banana 3.',
    },
  };
}
