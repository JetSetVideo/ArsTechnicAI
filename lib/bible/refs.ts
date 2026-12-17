// R14 lane CORE — labelled references + `bibleFor` (AR-19, CB-01/CB-03). Every consumer (Sheet, Generate, Edit
// character, Light Room, Camera Angle, boards) asks the bible for ONE request and gets the compiled phrases and the
// best references, labelled "Reference n — {name} {tag}", capped per model. Pure.
import type { PipelineNode } from '@/types/pipeline';
import { bibleOf } from './legacy';
import { compileBible, type BiblePhrase } from './compile';
import {
  INTENSITY_WORDS, lightSetupOf, viewOf,
  type BibleRef, type BibleRequest, type CharacterBible, type Intensity, type VoiceProfile,
} from './model';
import { isRefStale } from './stale';
import { resolveStateRequest } from './states';
import type { CompiledStyle } from './style';

/** Reference pictures a model takes (Gemini 2.5 Flash Image 3, Gemini 3.x image / NB3 14, unknown 6 = the store's old cap). */
export const REF_CAP_DEFAULT = 6;
export function refCap(model?: string): number {
  const m = (model ?? '').toLowerCase();
  if (!m) return REF_CAP_DEFAULT;
  if (m.includes('2.5-flash-image') || m.includes('flash-lite-image')) return 3;
  if (/gemini-3(\.\d+)?-(pro|flash)-image|nano-banana|nb3/.test(m)) return 14;
  return REF_CAP_DEFAULT;
}

export interface LabelledRef {
  refId: string;
  url: string;
  /** "Reference 2 — Mara Voss front view". */
  label: string;
  /** "hero master" | "front view, joy expression" | "reference". */
  tag: string;
  hero: boolean;
  stale: boolean;
}

/** Words for a ref's tags: "hero master" / "three-quarter left view, strong joy expression, look Smoky, age 45". */
export function refTagText(bible: CharacterBible, ref: BibleRef): string {
  if (ref.id === bible.heroRefId) return 'hero master';
  const t = ref.tags ?? {};
  const parts: string[] = [];
  if (t.view) parts.push(`${viewOf(t.view)?.label ?? t.view} view`);
  if (t.expression) parts.push(`${t.expression} expression`);
  if (t.look) parts.push(`look ${bible.looks.find((l) => l.id === t.look)?.name ?? t.look}`);
  if (t.light) parts.push(`${lightSetupOf(t.light)?.label ?? t.light} light`);
  if (typeof t.age === 'number') parts.push(`age ${t.age}`);
  return parts.join(', ') || (ref.name ? `reference (${ref.name})` : 'reference');
}

const reqExpression = (req: BibleRequest) => (typeof req.expression === 'string' ? req.expression : req.expression?.id);
const reqLight = (req: BibleRequest) => (typeof req.light === 'string' ? req.light : req.light?.setup);

/** How well a ref matches a request (higher = better). Mismatched tags cost; approved / fresh help. */
function score(bible: CharacterBible, ref: BibleRef, req: BibleRequest): number {
  const t = ref.tags ?? {};
  let s = 0;
  const cmp = (want: unknown, have: unknown, w: number) => { if (want === undefined) return; if (have === want) s += w; else if (have !== undefined) s -= w / 2; };
  cmp(req.view, t.view, 4);
  cmp(reqExpression(req), t.expression, 3);
  cmp(req.look, t.look, 3);
  cmp(reqLight(req), t.light, 2);
  cmp(req.age, t.age, 3);
  if (ref.approved) s += 1;
  if (isRefStale(bible, ref)) s -= 5; // R14: stale board pictures never outrank the user's own
  return s;
}

/** A Hero master board candidate that is not the approved hero master (SPEC §2: the hero master is the ONE approved one). */
export const isRejectedCandidate = (bible: CharacterBible, ref: BibleRef) => ref.board === 'hero' && ref.id !== bible.heroRefId;
/** The user's own pictures (dropped, wired, studio) — never pushed out by board outputs (CB-03). */
export const isUserRef = (ref: BibleRef) => ref.source !== 'board';

/**
 * The refs a request gets (ADVOCATE-09/16): hero master first; hero candidates that were NOT approved are never sent;
 * then the best matches (stable order on ties), with at least half of the remaining slots kept for the user's own
 * pictures (when there are that many), at most `cap`.
 */
export function pickRefs(bible: CharacterBible, req: BibleRequest = {}, cap = refCap(req.model)): BibleRef[] {
  const n = Math.max(0, Math.min(cap, req.budget ?? cap));
  if (!n) return [];
  const hero = bible.refs.find((r) => r.id === bible.heroRefId);
  const ranked = bible.refs.filter((r) => r !== hero && !isRejectedCandidate(bible, r))
    .map((r, i) => ({ r, i, s: score(bible, r, req) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.r);
  const slots = n - (hero ? 1 : 0);
  const userMin = Math.min(ranked.filter(isUserRef).length, Math.ceil(slots / 2));
  const chosen: BibleRef[] = [];
  let users = 0;
  for (const r of ranked) {
    if (chosen.length >= slots) break;
    const user = isUserRef(r);
    // A board output may take a slot only while enough slots stay free for the reserved user pictures.
    if (!user && slots - chosen.length <= userMin - users) continue;
    chosen.push(r);
    if (user) users += 1;
  }
  const keep = new Set(chosen);
  return [...(hero ? [hero] : []), ...ranked.filter((r) => keep.has(r))].slice(0, n);
}

/** Label refs in send order: "Reference {start+i} — {name} {tag}". */
export function labelRefs(bible: CharacterBible, refs: BibleRef[], start = 1): LabelledRef[] {
  const name = bible.name.trim() || 'the character';
  return refs.map((r, i) => {
    const tag = refTagText(bible, r);
    return { refId: r.id, url: r.url, label: `Reference ${start + i} — ${name} ${tag}`, tag, hero: r.id === bible.heroRefId, stale: isRefStale(bible, r) };
  });
}

/** One sentence naming every attached reference, in order (goes FIRST in the prompt). */
export function refsLine(labelled: { label: string }[]): string {
  return labelled.length ? `Reference pictures, in order: ${labelled.map((l) => l.label).join('; ')}.` : '';
}

export interface BibleForResult {
  bible: CharacterBible;
  name: string;
  /** Phrases in fixed order + their joined text (no refs line). */
  phrases: BiblePhrase[];
  prompt: string;
  /** Style negatives → request `negative` (never positive text). */
  negatives: string[];
  refs: LabelledRef[];
  refsLine: string;
  /** Voice profile — for TTS only, never sent in image prompts. */
  voice: VoiceProfile;
}

/**
 * THE consumer entry point. `request.model` sets the ref cap; `start` numbers labels after earlier pictures (a
 * Generate with two characters: second bible starts at 1 + first.refs.length).
 */
export function bibleFor(node: Pick<PipelineNode, 'params' | 'title'>, request: BibleRequest = {}, opts: { style?: CompiledStyle; start?: number } = {}): BibleForResult {
  const bible = bibleOf(node);
  const compiled = compileBible(bible, request, opts.style);
  const refs = labelRefs(bible, pickRefs(bible, resolveStateRequest(bible, request)), opts.start ?? 1);
  return {
    bible, name: bible.name, phrases: compiled.phrases, prompt: compiled.text, negatives: compiled.negatives,
    refs, refsLine: refsLine(refs), voice: bible.voice,
  };
}

/** Expression id + intensity → words used by boards ("strong joy"). */
export const expressionWords = (id: string, intensity: Intensity = 2) => `${INTENSITY_WORDS[intensity]} ${id}`;
