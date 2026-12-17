// R14 lane CORE — pure bible edits the store actions use (CONTRACT §2/§3): add references / voice samples, and keep
// WIRED ones in step with the Import cards wired into the Character's `refs` / `voice` inputs (CB-04).
// Every op returns the SAME bible when nothing changes (→ no store write, no undo step).
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import {
  BIBLE_LIMITS, BIBLE_REFS_PORT, BIBLE_VOICE_PORT, newBibleId,
  type BibleLink, type BibleRef, type CharacterBible, type RefSource, type RefTags, type VoiceSample,
} from './model';

export interface NewRef {
  url: string;
  tags?: RefTags;
  source?: RefSource;
  board?: string;
  heroKey?: string;
  approved?: boolean;
  link?: BibleLink;
  name?: string;
  width?: number;
  height?: number;
}
export interface NewVoice { url: string; label?: string; durationSec?: number; format?: string; link?: BibleLink }

const same = (a?: BibleLink, b?: BibleLink) => !!a && !!b && a.nodeId === b.nodeId && a.variantId === b.variantId;

/**
 * A URL a bible may STORE (CONTRACT §1, STW-03): a library file `/generated/…` (or another same-origin / web file).
 * Data and blob URLs are never stored by the WIRED sync — they would put megabytes into the draft and make
 * `/api/bibles` refuse the bible. R15.2 CH-9c: a data-URL picture is WAITING (the workshop moves it into the library,
 * components/workshop/import/promotePicture.ts) and the ref appears / follows once its version holds the file URL.
 */
export function isStorableUrl(url: string | undefined): boolean {
  const t = (url ?? '').trim().toLowerCase();
  return !!t && (t.startsWith('/') ? !t.startsWith('//') : /^https?:\/\//.test(t));
}

/** Append refs whose URL the bible does not hold yet (input order kept). */
export function addRefs(bible: CharacterBible, items: NewRef[], newId: (p: string) => string = newBibleId): CharacterBible {
  const have = new Set(bible.refs.map((r) => r.url));
  const add: BibleRef[] = [];
  for (const it of items) {
    const url = it.url?.trim();
    if (!url || have.has(url)) continue;
    have.add(url);
    add.push({
      id: newId('ref'), url, tags: { ...(it.tags ?? {}) }, source: it.source ?? 'import',
      ...(it.approved ? { approved: true } : {}), ...(it.board ? { board: it.board } : {}), ...(it.heroKey !== undefined ? { heroKey: it.heroKey } : {}),
      ...(it.link ? { link: { ...it.link } } : {}), ...(it.name ? { name: it.name } : {}),
      ...(it.width ? { width: it.width } : {}), ...(it.height ? { height: it.height } : {}),
    });
  }
  return add.length ? { ...bible, refs: [...bible.refs, ...add] } : bible;
}

/** Append voice samples (unique URL, at most BIBLE_LIMITS.voiceSamples). Returns `{bible, refused}`. */
export function addVoices(bible: CharacterBible, items: NewVoice[], newId: (p: string) => string = newBibleId): { bible: CharacterBible; refused: string[] } {
  const have = new Set(bible.voice.samples.map((s) => s.url));
  const add: VoiceSample[] = [];
  const refused: string[] = [];
  for (const it of items) {
    const url = it.url?.trim();
    if (!url || have.has(url)) continue;
    if (bible.voice.samples.length + add.length >= BIBLE_LIMITS.voiceSamples) { refused.push(it.label ?? url); continue; }
    have.add(url);
    add.push({ id: newId('voice'), url, ...(it.label ? { label: it.label } : {}), ...(it.durationSec ? { durationSec: it.durationSec } : {}), ...(it.format ? { format: it.format } : {}), ...(it.link ? { link: { ...it.link } } : {}) });
  }
  return { bible: add.length ? { ...bible, voice: { ...bible.voice, samples: [...bible.voice.samples, ...add] } } : bible, refused };
}

export interface WiredInputs { refs: NewRef[]; voices: NewVoice[] }

const front = (n: PipelineNode) => n.variants.find((v) => v.id === n.activeVariantId) ?? n.variants[0];
const nameOf = (v: { label?: string; meta?: Record<string, unknown> }) => (typeof v.meta?.name === 'string' ? v.meta.name : v.label) || undefined;

/**
 * What the wires into a Character carry now: `refs` port → every picture of an Import (else the front version),
 * `voice` port → every audio version (`meta.url`) of the source. Wire order, then file order.
 */
export function wiredBibleInputs(charId: string, nodes: PipelineNode[], edges: PipelineEdge[]): WiredInputs {
  const out: WiredInputs = { refs: [], voices: [] };
  for (const e of edges) {
    if (e.to !== charId || (e.toPort !== BIBLE_REFS_PORT && e.toPort !== BIBLE_VOICE_PORT)) continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const all = src.type === 'import' || !!src.outputAll;
    const versions = all ? src.variants : [front(src)].filter(Boolean);
    for (const v of versions) {
      const link = { nodeId: src.id, variantId: v.id };
      if (e.toPort === BIBLE_REFS_PORT && v.image && v.meta?.kind !== 'video') {
        out.refs.push({ url: v.image, source: 'wired', link, name: nameOf(v), width: typeof v.meta?.width === 'number' ? v.meta.width : undefined, height: typeof v.meta?.height === 'number' ? v.meta.height : undefined });
      } else if (e.toPort === BIBLE_VOICE_PORT && typeof v.meta?.url === 'string') {
        out.voices.push({ url: v.meta.url, link, label: nameOf(v), durationSec: typeof v.meta?.durationSec === 'number' ? v.meta.durationSec : undefined, format: typeof v.meta?.format === 'string' ? v.meta.format : undefined });
      }
    }
  }
  return out;
}

export interface ReconcileResult {
  bible: CharacterBible;
  /** Wired items NOT mirrored, with the reason (STW-03 blob URLs, STW-09 over the voice limit) — shown, never silent. */
  refused: string[];
  /** R15.2 CH-9c: wired data-URL pictures not stored YET (being moved into the library) — named, not an error. */
  waiting: string[];
}

/** An inline picture the workshop promotes to a library file (lib/pipeline/legacyPictures.ts `isDataPicture`). */
const isInlinePicture = (url: string) => /^data:image\//i.test(url.trim());

/**
 * Wired refs/samples = exactly what the wires carry: keep the ones still carried (with their tags/approval, URL
 * updated to what the wire carries now — BRK-04), drop the rest, append new ones. Items the user removed
 * (`bible.excluded`, STW-02) are not re-added while the wire carries them. Refs added by hand / boards are never
 * touched. Same bible when consistent.
 */
export function reconcileWiredOutcome(bible: CharacterBible, wired: WiredInputs, newId: (p: string) => string = newBibleId): ReconcileResult {
  const refused: string[] = [];
  const waiting: string[] = [];
  const excluded = bible.excluded ?? [];
  const isExcluded = (l?: BibleLink) => excluded.some((x) => same(x, l));
  const storable = (w: { url: string; name?: string; label?: string }, what: string) => {
    if (isStorableUrl(w.url)) return true;
    if (what === 'picture' && isInlinePicture(w.url)) waiting.push(w.name ?? w.label ?? what);
    else refused.push(`${w.name ?? w.label ?? what} (not a library file yet)`);
    return false;
  };
  const refs = wired.refs.filter((w) => !isExcluded(w.link));
  const voices = wired.voices.filter((w) => !isExcluded(w.link));
  let next = bible;
  // Exclusions whose version is no longer carried are forgotten (re-wiring brings the picture back).
  const carried = (l: BibleLink) => wired.refs.some((w) => same(w.link, l)) || wired.voices.some((w) => same(w.link, l));
  if (excluded.length && !excluded.every(carried)) {
    const keep = excluded.filter(carried);
    next = { ...next, excluded: keep };
    if (!keep.length) delete next.excluded;
  }
  // CH-9c (P8): an ACCEPTED wired ref stays while its wire still carries the version — even when that version is (again)
  // a data URL waiting for the library. Only unwiring / deleting the version / removing the ref drops it.
  const keepRef = (r: BibleRef) => r.source !== 'wired' || refs.some((w) => same(w.link, r.link));
  if (!next.refs.every(keepRef)) {
    const kept = next.refs.filter(keepRef);
    next = { ...next, refs: kept, ...(next.heroRefId && !kept.some((r) => r.id === next.heroRefId) ? { heroRefId: undefined } : {}) };
    if (next.heroRefId === undefined) delete next.heroRefId;
  }
  // BRK-04: a kept wired ref follows its version's CURRENT picture (re-import, data URL ingested to a library file).
  const moved = next.refs.map((r) => {
    const w = r.source === 'wired' ? refs.find((x) => same(x.link, r.link)) : undefined;
    return w && w.url !== r.url && isStorableUrl(w.url) && !next.refs.some((o) => o !== r && o.url === w.url) ? { ...r, url: w.url } : r;
  });
  if (moved.some((r, i) => r !== next.refs[i])) next = { ...next, refs: moved };
  next = addRefs(next, refs.filter((w) => !next.refs.some((r) => same(r.link, w.link)) && storable(w, 'picture')), newId);
  const keepVoice = (s: VoiceSample) => !s.link || voices.some((w) => same(w.link, s.link));
  if (!next.voice.samples.every(keepVoice)) next = { ...next, voice: { ...next.voice, samples: next.voice.samples.filter(keepVoice) } };
  const added = addVoices(next, voices.filter((w) => !next.voice.samples.some((s) => same(s.link, w.link)) && storable(w, 'voice sample')), newId);
  for (const name of added.refused) refused.push(`${name} (over the ${BIBLE_LIMITS.voiceSamples}-sample limit)`);
  return { bible: added.bible, refused, waiting };
}

export function reconcileWired(bible: CharacterBible, wired: WiredInputs, newId: (p: string) => string = newBibleId): CharacterBible {
  return reconcileWiredOutcome(bible, wired, newId).bible;
}

/**
 * Remove one reference / voice sample. A WIRED one (STW-02) is remembered in `excluded`, so the sync does not bring it
 * back while the wire stays; the other refs keep their ids, tags and approval. Same bible when unknown.
 */
export function removeBibleItem(bible: CharacterBible, kind: 'ref' | 'voice', id: string): CharacterBible {
  const item = kind === 'ref' ? bible.refs.find((r) => r.id === id) : bible.voice.samples.find((s) => s.id === id);
  if (!item) return bible;
  let next: CharacterBible = kind === 'ref'
    ? { ...bible, refs: bible.refs.filter((r) => r.id !== id) }
    : { ...bible, voice: { ...bible.voice, samples: bible.voice.samples.filter((s) => s.id !== id) } };
  if (next.heroRefId === id) { next = { ...next }; delete next.heroRefId; }
  const link = item.link;
  if (link && !(bible.excluded ?? []).some((x) => same(x, link))) next = { ...next, excluded: [...(bible.excluded ?? []), { nodeId: link.nodeId, variantId: link.variantId }] };
  return next;
}

/** Does this Character take part in wired sync (wires into refs/voice, or wired items left over)? */
export function hasWiredBible(charId: string, bible: CharacterBible | undefined, edges: PipelineEdge[]): boolean {
  if (edges.some((e) => e.to === charId && (e.toPort === BIBLE_REFS_PORT || e.toPort === BIBLE_VOICE_PORT))) return true;
  return !!bible && (bible.refs.some((r) => r.source === 'wired') || bible.voice.samples.some((s) => !!s.link));
}
