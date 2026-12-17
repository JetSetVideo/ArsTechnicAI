// ─────────────────────────────────────────────────────────────────────────────
// W10 fix (lane `reuse`) — the Character node (`character-profile`) as Generate reads it.
//
// A Character holds a LOCKED description (name + look) and its reference pictures (model sheet, turnaround):
//   • `params.refs` = picture URLs (`/generated/imp-…` files from the import route), first = avatar;
//   • ONE working version: `text` = the prompt line (name + look only — no Role / Age / Voice noise),
//     `image` = the first reference, `meta.refs` = every reference, `meta.character = true`.
// Generate reads `variant.text` ("Characters: …") and the version's picture (lib/pipeline/generatePlan.ts);
// a Prompt `{character}` wired from it is filled with `characterFill` (name + description).
// Pure module: no store, no React.
// ─────────────────────────────────────────────────────────────────────────────

// R14 CORE: a card with a stored Character Bible (`params.bible`) is read through lib/bible (all refs, hero first;
// line from the bible); a legacy card (no bible) keeps the exact old text, so nothing goes stale (AR-21).
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { bibleLine, bibleOf, hasStoredBible, type CharacterBible } from '@/lib/bible';

export const CHARACTER_TYPE = 'character-profile';
/** Max reference pictures a Character keeps. */
export const CHARACTER_REFS_MAX = 8;

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const strip = (s: string) => s.replace(/[.;,\s]+$/, '');

const storedBible = (params: Record<string, unknown> | undefined): CharacterBible | undefined =>
  (params && hasStoredBible({ params }) ? bibleOf({ params, title: '' }) : undefined);

/** Bible ref URLs, hero master first (R14: ALL of them — consumers cap per model, BUG-5). */
const bibleRefUrls = (b: CharacterBible) => {
  const hero = b.refs.find((r) => r.id === b.heroRefId);
  return [...(hero ? [hero] : []), ...b.refs.filter((r) => r !== hero)].map((r) => r.url);
};

/** Reference picture URLs of a Character (clean, unique; legacy cards capped at CHARACTER_REFS_MAX). */
export function characterRefs(params: Record<string, unknown> | undefined): string[] {
  const bible = storedBible(params);
  if (bible) return bibleRefUrls(bible);
  const raw = params?.refs;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const r of raw) {
    const url = typeof r === 'string' ? r.trim() : '';
    if (url && !out.includes(url)) out.push(url);
    if (out.length >= CHARACTER_REFS_MAX) break;
  }
  return out;
}

/** The look in words: gender, appearance, wardrobe (empty parts dropped). */
export function characterLook(params: Record<string, unknown> | undefined): string {
  const p = params ?? {};
  const parts = [str(p.gender), str(p.appearance)].filter(Boolean).map(strip);
  const wardrobe = strip(str(p.wardrobe));
  if (wardrobe) parts.push(/^(wearing|in|dressed)\b/i.test(wardrobe) ? wardrobe : `wearing ${wardrobe}`);
  return parts.join('; ');
}

/** The name a Character goes by (its `name` param, else a user-renamed card title). */
export function characterName(node: Pick<PipelineNode, 'title' | 'params'>): string {
  const bible = storedBible(node.params);
  const name = bible ? str(bible.name) : str(node.params?.name);
  if (name) return name;
  const title = str(node.title);
  return title && title !== 'Character' ? title : '';
}

/** The prompt line Generate sends: "Nia — short black hair; wearing a red scarf". Name + look only. */
export function characterLine(node: Pick<PipelineNode, 'title' | 'params'>): string {
  const bible = storedBible(node.params);
  if (bible) return bibleLine({ ...bible, name: characterName(node) });
  const name = characterName(node);
  const look = characterLook(node.params);
  if (name && look) return `${name} — ${look}`;
  return name || look;
}

/** What a Prompt `{character}` becomes: "Nia (short black hair; wearing a red scarf)". */
export function characterFill(node: Pick<PipelineNode, 'title' | 'params'>): string {
  const bible = storedBible(node.params);
  if (bible) {
    const name = characterName(node);
    const rest = bibleLine({ ...bible, name: '' });
    return name && rest ? `${name} (${rest})` : name || rest;
  }
  const name = characterName(node);
  const look = characterLook(node.params);
  if (name && look) return `${name} (${look})`;
  return name || look;
}

/** The working version a Character should have (null when it has nothing to say yet). */
export function characterVersion(node: Pick<PipelineNode, 'title' | 'params'>):
  { label: string; text: string; image?: string; meta: Record<string, unknown> } | null {
  const text = characterLine(node);
  const refs = characterRefs(node.params);
  if (!text && refs.length === 0) return null;
  const name = characterName(node);
  return {
    label: name || 'Character',
    text,
    ...(refs[0] ? { image: refs[0] } : {}),
    meta: { character: true, refs, ...(name ? { name } : {}) },
  };
}

/** Is this version the Character's own working version (not an old "Character spec")? */
export const isCharacterVersion = (v: NodeVariant | undefined) => !!v && v.meta?.character === true;

/** Does the front version already say exactly this (no write needed)? */
export function characterVersionMatches(front: NodeVariant | undefined, want: ReturnType<typeof characterVersion>): boolean {
  if (!want) return true;
  if (!front || !isCharacterVersion(front)) return false;
  const refs = Array.isArray(front.meta?.refs) ? (front.meta!.refs as unknown[]) : [];
  const wantRefs = want.meta.refs as string[];
  return (front.text ?? '') === want.text
    && (front.image ?? undefined) === (want.image ?? undefined)
    && refs.length === wantRefs.length && refs.every((r, i) => r === wantRefs[i])
    && (front.label ?? '') === want.label;
}

/**
 * R14 CORE: the node with its working version in step with its params/bible (pure twin of the panel's
 * syncCharacterVersion): front Character version updated in place, else a new one stacked on top. Same node back
 * when nothing changes. Used by store bibleEdit / bibleSync so the version moves in the SAME undo step.
 */
export function withCharacterVersion<N extends PipelineNode>(node: N, newId: () => string, now = Date.now()): N {
  const want = characterVersion(node);
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  if (!want || characterVersionMatches(front, want)) return node;
  if (front && isCharacterVersion(front)) {
    const updated: NodeVariant = { ...front, label: want.label, text: want.text, image: want.image, meta: { ...(front.meta ?? {}), ...want.meta }, updatedAt: now };
    if (!want.image) delete updated.image;
    return { ...node, variants: node.variants.map((v) => (v.id === front.id ? updated : v)) };
  }
  const added: NodeVariant = { id: newId(), createdAt: now, ...want, paramsSnapshot: { ...node.params } };
  return { ...node, variants: [added, ...node.variants], activeVariantId: added.id };
}
