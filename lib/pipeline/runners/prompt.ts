// ─────────────────────────────────────────────────────────────────────────────
// Prompt runner + "Improve with AI" — W10 lane `authoring`, R12 fix L3.
//
// A hand-written Prompt never runs (no version, no cost). A Prompt in an AI writing mode (New draft · Weave @tags ·
// Continue · Refine — `isAiWritingPrompt`) is a paid text card: Run pipeline / Run selection / its card Run call
// `runPromptWriting` (registered below) through the same quote + spend guard as every paid card. ONE text call;
// the answer becomes the card's OUTPUT version (`meta.aiOutput`), and the brief the user wrote (params.text, with
// its @tags) is left as it is — so the next run reads the same brief and the card stays up to date until the
// brief, its settings or a tagged card change. Downstream cards receive the output (promptPayload = front version).
// Model failures are structured (apiErrorFrom → "Fix model", like Generate).
//
// "Improve with AI" stays a panel-only call, on request: the answer is shown as a word diff; Accept adds a NEW
// version (`meta.from` → the version it improved), Reject throws it away. Tests inject `fetchImpl` (no paid call).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { promptVariables, promptPayload } from '@/lib/pipeline/promptVars';
import { expandText, promptBrief, tagParentIds, tagSourceText } from '@/lib/pipeline/promptTags';
import { buildScriptGenerationPrompt, estimateTargetWords, unchangedError, type ScriptFormatId } from '@/lib/pipeline/scriptComposition';
import { isAiWritingPrompt } from '@/lib/pipeline/runQuote';
import { apiErrorFrom, clearModelFailure, modelFailureOf, noteModelFailure } from '@/lib/pipeline/runState';
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';

const DEFAULT_WRITING_MODEL = 'gemini-3.8-flash';
const WRITING_LABEL: Record<string, string> = { generate: 'New draft', merge: 'Weave @tags', continue: 'Continue', refine: 'Refine' };

export interface WritingRequest {
  mode: string;
  model: string;
  prompt: string;
  /** The brief with its @tags expanded (Continue appends the answer to it). */
  expandedBrief: string;
}

/**
 * The one text call an AI writing Prompt makes, or why it cannot run yet (needs-setup). Pure: reads the brief
 * (params.text), its @tags expanded (missing cards skipped), and the tagged cards' words.
 */
export function writingRequest(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): WritingRequest | { blocker: string } {
  if (!isAiWritingPrompt(node)) return { blocker: 'Hand-written Prompt — nothing to run.' };
  const mode = String(node.params.generationMode);
  const brief = promptBrief(node);
  const expandedBrief = expandText(brief, nodes, node.id).text;
  const parents = tagParentIds(node.id, edges)
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is PipelineNode => !!n)
    .map((n) => ({ title: n.title || n.type, text: expandText(tagSourceText(n), nodes, n.id).text }));
  if ((mode === 'continue' || mode === 'refine') && !expandedBrief.trim()) {
    return { blocker: `${WRITING_LABEL[mode]} works on your text — write something in the Prompt first.` };
  }
  if (mode === 'merge' && !parents.length && !expandedBrief.trim()) {
    return { blocker: 'Weave @tags needs a tagged Prompt or some text.' };
  }
  const format = (typeof node.params.format === 'string' ? node.params.format : 'fountain') as ScriptFormatId;
  const target = estimateTargetWords(Number(node.params.length ?? 2), format);
  const prompt = buildScriptGenerationPrompt({
    params: { ...node.params, targetWords: target.words },
    currentRawText: brief,
    expandedCurrentText: expandedBrief,
    linkedParents: parents,
  });
  const model = typeof node.params.model === 'string' && node.params.model ? node.params.model : DEFAULT_WRITING_MODEL;
  return { mode, model, prompt, expandedBrief };
}

/** The output text of a writing run: Continue appends the answer to the (expanded) brief, other modes replace it. */
export function writtenText(req: Pick<WritingRequest, 'mode' | 'expandedBrief'>, answer: string): string {
  return req.mode === 'continue' && req.expandedBrief.trim() ? `${req.expandedBrief.replace(/\s+$/, '')}\n\n${answer.trim()}` : answer.trim();
}

/** Runner for `prompt` (registered below). Refuses a hand-written Prompt before any call. */
export async function runPromptWriting(ctx: RunContext, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<void> {
  const graph = ctx.graph ?? { nodes: [ctx.node], edges: [] };
  const req = writingRequest(ctx.node, graph.nodes, graph.edges);
  if ('blocker' in req) throw new Error(req.blocker);
  clearModelFailure(ctx.node.id);
  const url = '/api/pipeline/generate';
  let resp: Response;
  try {
    resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'text', prompt: req.prompt, model: req.model, temperature: 0.9, ...(ctx.apiKey ? { apiKey: ctx.apiKey } : {}) }),
    });
  } catch {
    throw new Error('Could not reach the AI — nothing was written.');
  }
  const data = (await resp.json().catch(() => ({}))) as { text?: string; model?: string };
  if (!resp.ok) {
    const err = apiErrorFrom(url, resp.status, data);
    const failure = modelFailureOf(err);
    if (failure) noteModelFailure(ctx.node.id, failure, ctx.apiKey);
    throw err;
  }
  const answer = data.text?.trim();
  if (!answer) throw new Error('The AI sent back nothing — nothing was written.');
  const before = promptPayload(ctx.node);
  ctx.addVersion({
    label: WRITING_LABEL[req.mode] ?? 'AI writing',
    text: writtenText(req, answer),
    meta: {
      aiOutput: true, writtenBy: data.model ?? req.model, writingMode: req.mode,
      brief: promptBrief(ctx.node), negative: before.negative, lists: before.lists,
    },
  });
}

registerRunner('prompt', (ctx) => runPromptWriting(ctx), {
  // Run pipeline lists a writing Prompt that cannot run yet (e.g. Continue/Refine with no text) as "Set up", never sends it.
  blocker: (node, nodes, edges, q) => {
    if (q?.upstreamChanges) return undefined; // the upstream run may give it text
    const req = writingRequest(node, nodes, edges); return 'blocker' in req ? req.blocker : undefined;
  },
});

export interface ImproveInput {
  text: string;
  negative: string;
  /** Optional steer from the user ("more cinematic", "shorter"). */
  hint?: string;
  /** R12 LK6: the card's AI writing model (params.model); the server's default when absent. */
  model?: string;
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
  return { kind: 'text', system: IMPROVE_SYSTEM, prompt: lines.join('\n'), temperature: 0.4, ...(input.model ? { model: input.model } : {}), ...(apiKey ? { apiKey } : {}) };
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
  // R12 LK6: a model the key cannot reach comes back structured (the panel shows the Fix model note).
  if (!resp.ok) throw unchangedError(apiErrorFrom('/api/pipeline/generate', resp.status, { ...data, error: data.error || `The AI did not answer (${resp.status})` }));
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
