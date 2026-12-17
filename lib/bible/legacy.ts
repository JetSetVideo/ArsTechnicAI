// R14 lane CORE — lazy reading of Character cards (AR-21, CB-05). `bibleOf(node)` = `params.bible` (normalised) ??
// `fromLegacy(params)`; NEVER writes: an old card keeps its params until the user's first bible edit (one undo
// step, store `bibleEdit`). Memoised per params object so selectors get the SAME bible while nothing changed.
import type { PipelineNode } from '@/types/pipeline';
import {
  BIBLE_PARAM, emptyBible, normalizeBible, type CharacterBible,
} from './model';

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const strip = (s: string) => s.replace(/[.;,\s]+$/, '');

/**
 * Old `character-profile` params → a bible. Deterministic ids (`legacy-ref-1`, `look-a`) so two reads agree.
 * name/gender/appearance/wardrobe/age/role/personality/want/need/arc/voiceStyle/accent/refs (first ref = hero master,
 * approved, like the old \"main picture\").
 */
export function fromLegacy(params: Record<string, unknown> | undefined, title?: string): CharacterBible {
  const p = params ?? {};
  const b = emptyBible();
  b.name = str(p.name) || (title && str(title) !== 'Character' ? str(title) : '');
  if (str(p.gender)) b.gender = str(p.gender);
  if (str(p.appearance)) b.appearance = strip(str(p.appearance));
  const age = typeof p.age === 'number' ? p.age : Number(p.age);
  if (p.age !== undefined && p.age !== '' && Number.isFinite(age)) b.ageYears = Math.min(110, Math.max(0, age));
  const wardrobe = strip(str(p.wardrobe)).replace(/^(wearing|dressed in)\s+/i, '');
  if (wardrobe) b.looks = [{ id: 'look-a', name: 'Look A', wardrobe }];
  for (const k of ['role', 'personality', 'want', 'need', 'arc'] as const) if (str(p[k])) b.notes[k] = str(p[k]);
  if (str(p.voiceStyle)) b.voice.style = str(p.voiceStyle);
  if (str(p.accent)) b.voice.accent = str(p.accent);
  const urls = Array.isArray(p.refs) ? [...new Set((p.refs as unknown[]).filter((u): u is string => typeof u === 'string' && !!u.trim()).map((u) => u.trim()))] : [];
  b.refs = urls.map((url, i) => ({ id: `legacy-ref-${i + 1}`, url, tags: {}, source: 'import' as const, ...(i === 0 ? { approved: true } : {}) }));
  if (b.refs[0]) b.heroRefId = b.refs[0].id;
  return b;
}

const CACHE = new WeakMap<object, CharacterBible>();
const EMPTY_PARAMS = {};

/** Does this card already store a bible (written by a bible edit)? */
export const hasStoredBible = (node: Pick<PipelineNode, 'params'>) => !!node.params && typeof node.params[BIBLE_PARAM] === 'object' && node.params[BIBLE_PARAM] !== null;

/** THE read: stored bible, else the legacy params converted. Same object back while `params` is the same object. */
export function bibleOf(node: Pick<PipelineNode, 'params' | 'title'>): CharacterBible {
  const params = node.params ?? EMPTY_PARAMS;
  const hit = CACHE.get(params);
  if (hit) return hit;
  const bible = hasStoredBible(node as Pick<PipelineNode, 'params'>) ? normalizeBible(params[BIBLE_PARAM as keyof typeof params]) : fromLegacy(params, node.title);
  CACHE.set(params, bible);
  return bible;
}

/**
 * The node with `params.bible` = bible (same node back when it already holds exactly this object and name).
 * R15.2 CH-9a (SPEC2 E1): `params.name` mirrors `bible.name` on every bible write, so the two can never disagree
 * again (the old W10 panel edited params.name while the bible kept another name). The ONLY writer of a Character's
 * `params.name` (source gate in tests/lib/r152-model.test.ts). No load-time write: old cards keep a stale
 * params.name until their next bible write.
 */
export function withBible<N extends Pick<PipelineNode, 'params'>>(node: N, bible: CharacterBible): N {
  if (node.params?.[BIBLE_PARAM] === bible && node.params?.name === bible.name) return node;
  const params = { ...(node.params ?? {}), [BIBLE_PARAM]: bible, name: bible.name };
  CACHE.set(params, bible);
  return { ...node, params };
}

/**
 * An old-style flat patch (`name`, `gender`, `appearance`, `wardrobe`, `age`, `role`…, `voiceStyle`, `accent`,
 * `refs` = ordered URL list) applied to a bible — lets flat editors keep working on cards that already store one.
 * `refs`: order follows the list (first = hero master), URLs not in the list are removed, new URLs are added.
 */
export function applyLegacyPatch(bible: CharacterBible, patch: Record<string, unknown>): CharacterBible {
  const next: CharacterBible = { ...bible, notes: { ...bible.notes }, voice: { ...bible.voice } };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'name') next.name = str(v);
    else if (k === 'gender' || k === 'appearance') { if (str(v)) next[k] = str(v); else delete next[k]; }
    else if (k === 'age') { const n = Number(v); if (v !== '' && Number.isFinite(n)) next.ageYears = Math.min(110, Math.max(0, n)); else delete next.ageYears; }
    else if (k === 'wardrobe') {
      const w = strip(str(v)).replace(/^(wearing|dressed in)\s+/i, '');
      const first = next.looks[0] ?? { id: 'look-a', name: 'Look A' };
      next.looks = [{ ...first, wardrobe: w || undefined }, ...next.looks.slice(1)];
    } else if (k === 'role' || k === 'personality' || k === 'want' || k === 'need' || k === 'arc') next.notes[k] = str(v) || undefined;
    else if (k === 'voiceStyle') next.voice.style = str(v) || undefined;
    else if (k === 'accent') next.voice.accent = str(v) || undefined;
    else if (k === 'refs' && Array.isArray(v)) {
      const urls = (v as unknown[]).filter((u): u is string => typeof u === 'string' && !!u.trim());
      next.refs = urls.map((url, i) => bible.refs.find((r) => r.url === url) ?? { id: `ref-${Date.now().toString(36)}-${i}`, url, tags: {}, source: 'import' as const });
      const hero = next.refs[0];
      if (hero) { next.heroRefId = hero.id; next.refs[0] = { ...hero, approved: true }; } else delete next.heroRefId;
    }
  }
  return next;
}
