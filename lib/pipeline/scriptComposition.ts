/**
 * Pure domain logic for the Write Script (`script-gen`) node:
 * - Canonical `@Tag` token parsing, serialization, syncing, removal, and cycle-safe expansion
 *   for multi-script parent → child composition.
 * - Live script metrics (words, expanded words, scenes, pages, screen time).
 * - Clear generation expectations (word count, pages, model, language, format, mode).
 * - Text-only node detection so Retouch tabs are never shown for text nodes.
 */
import type { PipelineNodeDef } from '@/types/pipeline';
import { BANANA_TEXT_MODELS } from './bananaModels';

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
 * Syncs `@{script:<id>}` tags inside `raw` with the currently connected `parentIds`:
 * - Keeps existing tags in the exact positions the user dragged/placed them.
 * - Drops tags whose incoming edge was removed.
 * - Appends any newly wired parent IDs cleanly on a new line at the bottom.
 */
export function syncScriptTagsWithParents(raw: string, parentIds: string[]): string {
  const allowed = new Set(parentIds);
  const present = new Set<string>();
  const kept: ScriptSegment[] = [];

  for (const seg of parseScriptSegments(raw)) {
    if (seg.kind === 'ref') {
      if (allowed.has(seg.nodeId) && !present.has(seg.nodeId)) {
        present.add(seg.nodeId);
        kept.push(seg);
      }
    } else {
      kept.push(seg);
    }
  }

  let result = serializeScriptSegments(kept).replace(/\n{3,}/g, '\n\n');
  const missing = parentIds.filter((id) => !present.has(id));
  for (const id of missing) {
    const token = makeScriptTagToken(id);
    if (!result.trim()) {
      result = token;
    } else {
      result = `${result.replace(/\s+$/, '')}\n${token}`;
    }
  }
  return result;
}

/** Removes a single `@{script:<parentNodeId>}` token cleanly from `raw`. */
export function removeScriptTag(raw: string, parentNodeId: string): string {
  const segments = parseScriptSegments(raw).filter(
    (seg) => !(seg.kind === 'ref' && seg.nodeId === parentNodeId),
  );
  return serializeScriptSegments(segments)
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
