// ─────────────────────────────────────────────────────────────────────────────
// Prompt "Improve with AI" — W10 lane `authoring`.
// Prompt is execution 'author': runNode NEVER calls a runner for it (no version, no cost on Run / Run all).
// The paid call lives here and is made ONLY by the Prompt panel's "Improve with AI" button, on request. The
// panel shows the answer as a word diff; Accept adds a NEW version (`meta.from` → the version it improved),
// Reject throws it away. Tests inject `fetchImpl` (no paid call in tests).
// ─────────────────────────────────────────────────────────────────────────────

import { promptVariables } from '@/lib/pipeline/promptVars';

export interface ImproveInput {
  text: string;
  negative: string;
  /** Optional steer from the user ("more cinematic", "shorter"). */
  hint?: string;
}

export interface ImproveResult {
  text: string;
  negative: string;
  /** Variables the AI dropped (we warn; the user decides). */
  lostVariables: string[];
  model?: string;
}

export const IMPROVE_SYSTEM = [
  'You improve image-generation prompts written by an artist. Keep their intent, subject, composition and wording',
  'style; make it clearer and more concrete (subject, setting, light, lens/medium) and fix grammar. Do not add new',
  'subjects. Keep every {variable} in curly braces exactly as written. Keep it under 120 words.',
  'Answer ONLY with JSON: {"text": "<improved prompt>", "avoid": "<improved avoid list, comma separated>"}.',
].join(' ');

export function improveRequestBody(input: ImproveInput, apiKey: string | undefined): Record<string, unknown> {
  const lines = [`Prompt: ${input.text.trim()}`, `Avoid: ${input.negative.trim() || '(none)'}`];
  if (input.hint?.trim()) lines.push(`The artist asks: ${input.hint.trim()}`);
  return { kind: 'text', system: IMPROVE_SYSTEM, prompt: lines.join('\n'), temperature: 0.4, ...(apiKey ? { apiKey } : {}) };
}

/** Pull {text, avoid} out of a model answer (JSON, fenced JSON, or plain text = the prompt only). */
export function parseImproveAnswer(raw: string, fallbackNegative: string): { text: string; negative: string } {
  const s = (raw ?? '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  const body = fenced ? fenced[1] : s;
  const start = body.indexOf('{'); const end = body.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const j = JSON.parse(body.slice(start, end + 1)) as { text?: unknown; avoid?: unknown; negative?: unknown };
      const text = typeof j.text === 'string' ? j.text.trim() : '';
      const neg = typeof j.avoid === 'string' ? j.avoid : typeof j.negative === 'string' ? j.negative : fallbackNegative;
      if (text) return { text, negative: neg.trim() };
    } catch { /* fall through: plain text */ }
  }
  return { text: s, negative: fallbackNegative };
}

/** Ask the text model for an improved prompt. Throws a plain-language error; never writes anything. */
export async function improvePrompt(
  input: ImproveInput,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<ImproveResult> {
  if (!input.text.trim()) throw new Error('Write a prompt first — there is nothing to improve.');
  let resp: Response;
  try {
    resp = await fetchImpl('/api/pipeline/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(improveRequestBody(input, apiKey)),
    });
  } catch {
    throw new Error('Could not reach the AI — your prompt is unchanged.');
  }
  const data = (await resp.json().catch(() => ({}))) as { text?: string; error?: string; model?: string };
  if (!resp.ok) throw new Error(`${data.error || `The AI did not answer (${resp.status})`} — your prompt is unchanged.`);
  if (!data.text?.trim()) throw new Error('The AI sent back nothing — your prompt is unchanged.');
  const got = parseImproveAnswer(data.text, input.negative);
  const before = promptVariables(input.text, input.negative);
  const after = promptVariables(got.text, got.negative);
  return { ...got, lostVariables: before.filter((v) => !after.includes(v)), model: data.model };
}

export interface DiffPart { op: 'same' | 'add' | 'del'; text: string }

/** Word-level diff (LCS over words, spaces and punctuation). Adjacent parts of the same op are merged. */
export function wordDiff(a: string, b: string): DiffPart[] {
  // Words, spaces and punctuation are separate tokens: "legs" → "legs," is one added comma, not a rewrite.
  const TOKEN = /\s+|[\p{L}\p{N}{}_'’-]+|[^\s\p{L}\p{N}{}_'’-]/gu;
  const ta = (a ?? '').match(TOKEN) ?? [];
  const tb = (b ?? '').match(TOKEN) ?? [];
  const n = ta.length, m = tb.length;
  if (n * m > 4_000_000) return [...(a ? [{ op: 'del' as const, text: a }] : []), ...(b ? [{ op: 'add' as const, text: b }] : [])];
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = ta[i] === tb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffPart[] = [];
  const push = (op: DiffPart['op'], text: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += text; else out.push({ op, text });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (ta[i] === tb[j]) { push('same', ta[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push('del', ta[i++]);
    else push('add', tb[j++]);
  }
  while (i < n) push('del', ta[i++]);
  while (j < m) push('add', tb[j++]);
  return out;
}
