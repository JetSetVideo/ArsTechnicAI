/**
 * Pure domain logic for Prompt composition (R12: the former Write Script `script-gen` card is the Prompt card's
 * AI writing mode):
 * - Canonical `@Tag` token parsing, serialization, syncing, removal, and cycle-safe expansion
 *   for multi-prompt parent → child composition (`expandTagsTree` keeps who wrote which part, for Unroll).
 * - Live script metrics (words, expanded words, scenes, pages, screen time).
 * - Clear generation expectations (word count, pages, model, language, format, mode).
 * - Text-only node detection so Retouch tabs are never shown for text nodes.
 */
import type { PipelineNodeDef } from '@/types/pipeline';
import { BANANA_TEXT_MODELS } from './bananaModels';
import { apiErrorFrom, modelFailureOf, ModelUnavailableError } from './modelError';

export const SCRIPT_REF_REGEX = /@\{script:([a-zA-Z0-9_-]+)\}/g;

export type ScriptSegment =
  | { kind: 'text'; value: string }
  | { kind: 'ref'; nodeId: string };

export interface ParentScriptInfo {
  nodeId: string;
  edgeId: string;
  title: string;
  text: string;
  wordCount: number;
  preview: string;
  /** R12 P3: the source card's colour (stage), for its chip. */
  color?: string;
}

export interface ScriptMetrics {
  directWords: number;
  expandedWords: number;
  scenes: number;
  estimatedMinutes: number;
  estimatedPages: number;
}

export type ScriptFormatId = 'fountain' | 'treatment' | 'beat-sheet' | 'voiceover' | 'dialogue-only';
export type ScriptGenModeId = 'merge' | 'generate' | 'continue' | 'refine';

export const SCRIPT_TEXT_MODEL_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: BANANA_TEXT_MODELS[0], label: 'Gemini 3.8 Flash', hint: 'Fastest · latest' },
  { value: BANANA_TEXT_MODELS[1], label: 'Gemini 3.7 Flash', hint: 'Balanced' },
  { value: BANANA_TEXT_MODELS[2], label: 'Gemini 3.6 Flash', hint: 'Stable' },
  { value: BANANA_TEXT_MODELS[3], label: 'Gemini 3.5 Flash', hint: 'Lightweight' },
];

export const SCRIPT_FORMATS: { id: ScriptFormatId; label: string; wordsPerMin: number; desc: string }[] = [
  { id: 'fountain', label: 'Fountain', wordsPerMin: 165, desc: 'Standard screenplay (INT./EXT., action, dialogue)' },
  { id: 'treatment', label: 'Treatment', wordsPerMin: 180, desc: 'Narrative prose story treatment' },
  { id: 'beat-sheet', label: 'Beat sheet', wordsPerMin: 120, desc: 'Structured scene beats & turning points' },
  { id: 'voiceover', label: 'Voice-over', wordsPerMin: 140, desc: 'Narration & spoken documentary script' },
  { id: 'dialogue-only', label: 'Dialogue', wordsPerMin: 190, desc: 'Character lines & subtext focus' },
];

export const SCRIPT_MODES: { id: ScriptGenModeId; label: string; desc: string }[] = [
  { id: 'generate', label: 'New draft', desc: 'Write a fresh script from your brief & parameters' },
  { id: 'merge', label: 'Weave @tags', desc: 'Combine connected @Script nodes & your text into one cohesive script' },
  { id: 'continue', label: 'Continue', desc: 'Extend from where your current draft ends' },
  { id: 'refine', label: 'Refine', desc: 'Polish pacing, dialogue & formatting while keeping your beats' },
];

export const SCRIPT_LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  fr: 'French (Français)',
  es: 'Spanish (Español)',
  de: 'German (Deutsch)',
  it: 'Italian (Italiano)',
  pt: 'Portuguese (Português)',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  zh: 'Chinese (中文)',
  ar: 'Arabic (العربية)',
  hi: 'Hindi (हिन्दी)',
  ru: 'Russian (Русский)',
};

export function makeScriptTagToken(nodeId: string): string {
  return `@{script:${nodeId}}`;
}

export function parseScriptSegments(raw: string): ScriptSegment[] {
  if (typeof raw !== 'string' || !raw) return [];
  const segments: ScriptSegment[] = [];
  let lastIndex = 0;
  SCRIPT_REF_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SCRIPT_REF_REGEX.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: raw.slice(lastIndex, match.index) });
    }
    segments.push({ kind: 'ref', nodeId: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', value: raw.slice(lastIndex) });
  }
  return segments;
}

export function serializeScriptSegments(segments: ScriptSegment[]): string {
  return segments
    .map((seg) => (seg.kind === 'ref' ? makeScriptTagToken(seg.nodeId) : seg.value))
    .join('');
}

/**
 * Join the text on both sides of a removed tag with ONE separator: the line break or space the tag was inserted
 * with goes with it (R12 fix PWR-12: deleting a tagged card left a stray leading newline). Nothing at the edges.
 */
function joinAround(before: string, after: string): string {
  const left = before.replace(/[ \t]*$/, '');
  const right = after.replace(/^[ \t]*/, '');
  const leftBreak = /\n$/.test(left);
  const rightBreak = /^\n/.test(right);
  if (!left.trim()) return right.replace(/^\s+/, '');
  // Only space between this tag and the next piece: keep ONE separator (trailing ones are trimmed at the end).
  if (!right.trim()) return `${left.replace(/\s+$/, '')}${/\n/.test(before + after) ? '\n' : ' '}`;
  if (leftBreak && rightBreak) return `${left.replace(/\n+$/, '')}\n${right.replace(/^\n+/, '')}`;
  if (leftBreak || rightBreak) return `${left}${right}`;
  const glue = /^[,.;:!?)]/.test(right) || /\($/.test(left) ? '' : ' ';
  return `${left}${glue}${right}`;
}

/** Drop the tags `drop(id)` says, joining their neighbours cleanly (see joinAround). */
export function dropScriptTags(raw: string, drop: (nodeId: string) => boolean): string {
  let out = '';
  let dropped = false;
  for (const seg of parseScriptSegments(raw)) {
    if (seg.kind === 'ref' && drop(seg.nodeId)) { dropped = true; continue; }
    const piece = seg.kind === 'ref' ? makeScriptTagToken(seg.nodeId) : seg.value;
    out = dropped ? joinAround(out, piece) : out + piece;
    dropped = false;
  }
  if (dropped) out = out.replace(/\s+$/, '');
  return out;
}

export interface TagSyncOptions {
  /** Tags kept although not wired (R12 fix: tags to cards that no longer exist stay as "missing card" chips). */
  keep?: (nodeId: string) => boolean;
  /** Title of a wired card: a literal `@Title` the user typed becomes its tag instead of appending one (NB-05). */
  titleOf?: (nodeId: string) => string | undefined;
}

/** Index of a literal `@Title` (case-insensitive, whole word, outside tokens) in `raw`, or -1. */
function literalTitleAt(raw: string, title: string): number {
  if (!title.trim()) return -1;
  const escaped = title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^\\w{])@${escaped}(?![\\p{L}\\p{N}_])`, 'iu');
  const m = re.exec(raw);
  return m ? m.index + m[1].length : -1;
}

/**
 * Syncs `@{script:<id>}` tags inside `raw` with the currently connected `parentIds`:
 * - Keeps existing tags in the exact positions the user dragged/placed them.
 * - Drops tags whose incoming edge was removed (unless `keep` says otherwise), with their separator.
 * - A newly wired card whose title the user typed as `@Title` takes that place; others are appended on a new line.
 */
export function syncScriptTagsWithParents(raw: string, parentIds: string[], opts: TagSyncOptions = {}): string {
  const allowed = new Set(parentIds);
  const present = new Set<string>();
  const text = typeof raw === 'string' ? raw : '';
  const seen = new Set<string>();
  let result = dropScriptTags(text, (id) => {
    const duplicate = seen.has(id);
    seen.add(id);
    if (duplicate) return true;
    if (allowed.has(id) || opts.keep?.(id)) { present.add(id); return false; }
    return true;
  }).replace(/\n{3,}/g, '\n\n');

  for (const id of parentIds.filter((p) => !present.has(p))) {
    const token = makeScriptTagToken(id);
    const title = opts.titleOf?.(id);
    const at = title ? literalTitleAt(result, title) : -1;
    if (at >= 0) {
      result = `${result.slice(0, at)}${token}${result.slice(at + 1 + title!.trim().length)}`;
    } else if (!result.trim()) {
      result = token;
    } else {
      result = `${result.replace(/\s+$/, '')}\n${token}`;
    }
  }
  return result;
}

/**
 * NB-05: the `@query` being typed right before the caret (letters, digits, spaces inside a title are not allowed —
 * the picker filters on the first word), or null when the caret is not after an `@` that starts a word.
 */
export function atQueryBefore(textBeforeCaret: string): string | null {
  const m = /(^|[\s(“"«'])@([\p{L}\p{N}_'’&-]{0,30})$/u.exec(textBeforeCaret ?? '');
  return m ? m[2] : null;
}

/**
 * A16: move a tag one word left (-1) or right (+1) — the keyboard alternative to dragging a chip. The tag swaps
 * places with the neighbouring word (or tag), so the spaces and line breaks between them stay where they were.
 * Same string back at either end or when the tag is not in the text.
 */
export function moveScriptTag(raw: string, nodeId: string, dir: -1 | 1): string {
  const token = makeScriptTagToken(nodeId);
  const pieces: string[] = (typeof raw === 'string' ? raw : '').match(/@\{script:[a-zA-Z0-9_-]+\}|\s+|[^\s@]+|@/g) ?? [];
  const at = pieces.indexOf(token);
  if (at < 0) return raw;
  let to = at + dir;
  while (to >= 0 && to < pieces.length && /^\s+$/.test(pieces[to])) to += dir;
  if (to < 0 || to >= pieces.length) return raw;
  const next = [...pieces];
  [next[at], next[to]] = [next[to], next[at]];
  return next.join('');
}

/** Removes a single `@{script:<parentNodeId>}` token cleanly from `raw` (its separator goes with it). */
export function removeScriptTag(raw: string, parentNodeId: string): string {
  return dropScriptTags(raw, (id) => id === parentNodeId)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractReferencedScriptIds(raw: string): string[] {
  const ids: string[] = [];
  for (const seg of parseScriptSegments(raw)) {
    if (seg.kind === 'ref' && !ids.includes(seg.nodeId)) {
      ids.push(seg.nodeId);
    }
  }
  return ids;
}

export function countWords(text: string): number {
  if (typeof text !== 'string' || !text) return 0;
  const stripped = text.replace(SCRIPT_REF_REGEX, ' ').trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).filter(Boolean).length;
}

export function summarizeScriptSnippet(text: string, maxChars = 110): string {
  const safeText = typeof text === 'string' ? text : '';
  const clean = safeText.replace(SCRIPT_REF_REGEX, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Empty script draft';
  if (typeof maxChars !== 'number' || Number.isNaN(maxChars)) {
    return clean.length > 110 ? `${clean.slice(0, 109)}…` : clean;
  }
  if (maxChars === Infinity) return clean;
  const limit = Math.floor(maxChars);
  if (limit <= 0) return '';
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}

/**
 * Recursively expands all `@{script:<parentId>}` tokens into the connected parent scripts' text.
 * Cycle-safe via `visited`.
 */
export function expandScriptReferences(
  raw: string,
  resolveParent: (nodeId: string) => { title: string; text: string } | undefined,
  visited: Set<string> = new Set(),
): string {
  if (!raw) return '';
  return parseScriptSegments(raw)
    .map((seg) => {
      if (seg.kind === 'text') return seg.value;
      if (visited.has(seg.nodeId)) return '';
      const parent = resolveParent(seg.nodeId);
      if (!parent) return '';
      const nextVisited = new Set(visited);
      nextVisited.add(seg.nodeId);
      const body = expandScriptReferences(parent.text, resolveParent, nextVisited).trim();
      return body || `[${parent.title}]`;
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ── R12 P4: nested @tag expansion as a tree (Unroll) ─────────────────────────

/** Shown where a tag would loop back into a card already being expanded. */
export const TAG_CYCLE_MARK = '↻ cycle stopped';

/** Expansion stops this deep even without a cycle (a long chain stays readable and bounded). */
export const TAG_MAX_DEPTH = 12;

export interface TagSource {
  title: string;
  /** Raw text of the source card (may hold its own @tags). */
  text: string;
}

export type TagTreeStatus = 'ok' | 'empty' | 'missing' | 'cycle' | 'too-deep';

export type TagTreePart =
  | { kind: 'text'; value: string }
  | {
    kind: 'tag';
    nodeId: string;
    /** Source card title ('' when the card is missing). */
    title: string;
    /** 1 = a tag in the root text, 2 = a tag inside that card's text, … */
    depth: number;
    status: TagTreeStatus;
    /** The source card's text, itself expanded (empty unless status is 'ok'). */
    parts: TagTreePart[];
  };

/**
 * Expands every `@{script:<id>}` in `raw` recursively into a tree that remembers which card each part came from.
 * `rootId` (the card that owns `raw`) counts as already open, so a card tagging itself is a cycle.
 * A cycle (A → B → A) stops with status 'cycle'; an unknown id is 'missing'; a card with no words is 'empty'.
 */
export function expandTagsTree(
  raw: string,
  resolve: (nodeId: string) => TagSource | undefined,
  rootId?: string,
): TagTreePart[] {
  const walk = (text: string, open: string[], depth: number): TagTreePart[] => parseScriptSegments(text).map((seg) => {
    if (seg.kind === 'text') return seg;
    const source = resolve(seg.nodeId);
    const base = { kind: 'tag' as const, nodeId: seg.nodeId, title: source?.title ?? '', depth };
    if (!source) return { ...base, status: 'missing' as const, parts: [] };
    if (open.includes(seg.nodeId)) return { ...base, status: 'cycle' as const, parts: [] };
    if (depth > TAG_MAX_DEPTH) return { ...base, status: 'too-deep' as const, parts: [] };
    if (!source.text.trim()) return { ...base, status: 'empty' as const, parts: [] };
    return { ...base, status: 'ok' as const, parts: walk(source.text, [...open, seg.nodeId], depth + 1) };
  });
  return walk(typeof raw === 'string' ? raw : '', rootId ? [rootId] : [], 1);
}

/** The final text of an expanded tree (what the model receives): tags become their cards' words, nothing else. */
export function tagTreeText(parts: TagTreePart[]): string {
  const flat = (list: TagTreePart[]): string => list
    .map((p) => (p.kind === 'text' ? p.value : p.status === 'ok' ? flat(p.parts).trim() : ''))
    .join('');
  return flat(parts).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Deepest tag level in a tree (0 = no tag). */
export function tagTreeDepth(parts: TagTreePart[]): number {
  let max = 0;
  for (const p of parts) if (p.kind === 'tag') max = Math.max(max, p.depth, tagTreeDepth(p.parts));
  return max;
}

/** Every problem tag in a tree, depth-first (missing cards, cycles, empty cards). */
export function tagTreeProblems(parts: TagTreePart[]): Extract<TagTreePart, { kind: 'tag' }>[] {
  const out: Extract<TagTreePart, { kind: 'tag' }>[] = [];
  for (const p of parts) {
    if (p.kind !== 'tag') continue;
    if (p.status !== 'ok') out.push(p);
    out.push(...tagTreeProblems(p.parts));
  }
  return out;
}

export function countScriptMetrics(raw: string, expanded: string, format: ScriptFormatId = 'fountain'): ScriptMetrics {
  const directWords = countWords(raw);
  const expandedWords = countWords(expanded);
  const sceneMatches = expanded.match(/^\s*(INT\.|EXT\.|INT\/EXT\.|I\/E\.|SCENE\s+\d+)/gim);
  const scenes = sceneMatches ? sceneMatches.length : 0;
  const wpm = SCRIPT_FORMATS.find((f) => f.id === format)?.wordsPerMin ?? 165;
  const estimatedMinutes = expandedWords > 0 ? Math.max(0.1, Math.round((expandedWords / wpm) * 10) / 10) : 0;
  const estimatedPages = expandedWords > 0 ? Math.max(0.2, Math.round((expandedWords / 165) * 10) / 10) : 0;
  return { directWords, expandedWords, scenes, estimatedMinutes, estimatedPages };
}

export function estimateTargetWords(lengthMin: number, format: ScriptFormatId = 'fountain'): {
  words: number;
  pages: number;
  minutes: number;
} {
  const clampedMin = Math.max(0.5, Math.min(60, Number.isFinite(lengthMin) ? lengthMin : 2));
  const wpm = SCRIPT_FORMATS.find((f) => f.id === format)?.wordsPerMin ?? 165;
  const words = Math.round((clampedMin * wpm) / 10) * 10;
  const pages = Math.max(0.5, Math.round(clampedMin * 10) / 10);
  return { words, pages, minutes: clampedMin };
}

/**
 * Returns true when a node is strictly a text/script/data node with no image output,
 * so image-only tools like "Retouch" are hidden in both NodeDeck and NodeInspector.
 */
export function isTextOnlyNode(def?: PipelineNodeDef): boolean {
  if (!def) return false;
  if (def.execution === 'banana-text') return true;
  if (def.type === 'script-import') return true;
  const hasVisualOutput = def.outputs.some((o) =>
    o.type === 'image' || o.type === 'image-set' || o.type === 'video' || o.type === 'storyboard',
  );
  if (hasVisualOutput) return false;
  return def.outputs.some((o) =>
    o.type === 'text' || o.type === 'script' || o.type === 'shotlist' || o.type === 'subtitle' || o.type === 'data',
  );
}

export function buildScriptGenerationPrompt(opts: {
  params: Record<string, unknown>;
  currentRawText: string;
  expandedCurrentText: string;
  upstreamLogline?: string;
  linkedParents: { title: string; text: string }[];
}): string {
  const params = opts.params && typeof opts.params === 'object' ? opts.params : {};
  const currentRawText = typeof opts.currentRawText === 'string' ? opts.currentRawText : '';
  const expandedCurrentText = typeof opts.expandedCurrentText === 'string' ? opts.expandedCurrentText : '';
  const upstreamLogline = typeof opts.upstreamLogline === 'string' ? opts.upstreamLogline : undefined;
  const linkedParents = Array.isArray(opts.linkedParents) ? opts.linkedParents : [];
  const format = (typeof params.format === 'string' ? params.format : 'fountain') as ScriptFormatId;
  const formatMeta = SCRIPT_FORMATS.find((f) => f.id === format) ?? SCRIPT_FORMATS[0];
  const rawLength = Number(params.length);
  const lengthMin = Number.isFinite(rawLength) && rawLength > 0
    ? Math.max(0.5, Math.min(60, rawLength))
    : 2;
  const rawTargetWords = Number(params.targetWords);
  const targetWords = Number.isFinite(rawTargetWords) && rawTargetWords > 0
    ? Math.round(rawTargetWords)
    : estimateTargetWords(lengthMin, format).words;
  const langCode = typeof params.language === 'string' ? params.language : 'en';
  const langName = SCRIPT_LANGUAGE_NAMES[langCode] ?? langCode;
  const genre = String(params.genre ?? 'drama');
  const tone = String(params.tone ?? 'grounded');
  const structure = String(params.actStructure ?? 'three-act');
  const dialogueStyle = String(params.dialogueStyle ?? 'naturalistic');
  const audience = String(params.audience ?? 'general');
  const setting = typeof params.setting === 'string' ? params.setting.trim() : '';
  const logline = [typeof params.logline === 'string' ? params.logline.trim() : '', upstreamLogline?.trim() ?? '']
    .filter(Boolean)
    .join(' ');
  const notes = typeof params.notes === 'string' ? params.notes.trim() : '';

  const hasLinked = linkedParents.length > 0;
  const requestedMode = (typeof params.generationMode === 'string' ? params.generationMode : (hasLinked ? 'merge' : 'generate')) as ScriptGenModeId;

  const lines: string[] = [];

  if (requestedMode === 'merge' && (hasLinked || expandedCurrentText.trim())) {
    lines.push(
      `Combine and weave the provided script segments into one cohesive ${genre} script in ${formatMeta.label} format (${formatMeta.desc}).`,
      `Target length: approximately ${targetWords} words (~${lengthMin} minutes). Write strictly in ${langName}.`,
      'Preserve the order, character continuity, and intent of the source segments while smoothing transitions and unifying tone.',
    );
  } else if (requestedMode === 'continue' && expandedCurrentText.trim()) {
    lines.push(
      `Continue the following ${genre} script seamlessly in ${formatMeta.label} format (${formatMeta.desc}).`,
      `Add approximately ${targetWords} words (~${lengthMin} minutes) in ${langName}, keeping character voices and scene momentum consistent.`,
    );
  } else if (requestedMode === 'refine' && expandedCurrentText.trim()) {
    lines.push(
      `Refine and elevate the following ${genre} script in ${formatMeta.label} format (${formatMeta.desc}).`,
      `Target approximately ${targetWords} words (~${lengthMin} minutes) in ${langName}. Tighten action lines, sharpen subtext, and preserve key story beats.`,
    );
  } else {
    lines.push(
      `Write a complete ${genre} script in ${formatMeta.label} format (${formatMeta.desc}).`,
      `Target length: approximately ${targetWords} words (~${lengthMin} minutes). Write strictly in ${langName}.`,
    );
  }

  lines.push(
    `Structure: ${structure}. Tone: ${tone}. Dialogue style: ${dialogueStyle}. Audience: ${audience}.`,
  );
  if (setting) lines.push(`Setting: ${setting}.`);
  if (logline) lines.push(`Logline / Premise: ${logline}`);
  if (notes) lines.push(`Director notes: ${notes}`);

  if (expandedCurrentText.trim()) {
    lines.push(`\nCURRENT DRAFT & ORDERED @TAG SECTIONS:\n${expandedCurrentText.trim()}`);
  } else if (hasLinked && !currentRawText.trim()) {
    lines.push(
      '\nCONNECTED SOURCE SCRIPTS:\n' +
      linkedParents.map((p, i) => `--- [${i + 1}] ${p.title} ---\n${p.text.trim() || '(empty)'}`).join('\n\n'),
    );
  }

  lines.push('\nReturn only the formatted script text with no meta commentary.');
  return lines.join('\n');
}

/**
 * R12 P1: one AI writing call for a Prompt card in a writing mode (New draft · Weave @tags · Continue · Refine).
 * Made ONLY from the Prompt panel's Write button; never writes anything — the panel shows the answer and the user
 * accepts it as a new version. Tests inject `fetchImpl`.
 */
/** R12 LK6: every failure says the prompt is unchanged; a model failure stays structured (→ the Fix model note). */
export function unchangedError(err: Error): Error {
  const failure = modelFailureOf(err);
  const message = `${err.message} — your prompt is unchanged.`;
  return failure ? new ModelUnavailableError({ ...failure, message }) : new Error(message);
}

export async function requestScriptDraft(
  body: { prompt: string; model?: string; temperature?: number },
  apiKey: string | undefined,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<{ text: string; model?: string }> {
  let resp: Response;
  try {
    resp = await fetchImpl('/api/pipeline/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'text', prompt: body.prompt, model: body.model, temperature: body.temperature ?? 0.9, ...(apiKey ? { apiKey } : {}) }),
    });
  } catch {
    throw new Error('Could not reach the AI — your prompt is unchanged.');
  }
  const data = (await resp.json().catch(() => ({}))) as { text?: string; error?: string; model?: string };
  // R12 LK6: a model the key cannot reach comes back structured (ModelUnavailableError → the Fix model note).
  if (!resp.ok) throw unchangedError(apiErrorFrom('/api/pipeline/generate', resp.status, { ...data, error: data.error || `The AI did not answer (${resp.status})` }));
  const text = data.text?.trim();
  if (!text) throw new Error('The AI sent back nothing — your prompt is unchanged.');
  return { text, model: data.model };
}
