// R14 lane BIBLE-PANEL — Character Bible inspector (docs/r14-assets/PROMPT.md §3 order): identity + identity lock →
// body & scale (height cm + ft/in, heads, build) → age + age stages → looks → references (tags, hero master) →
// voice (samples, consent, VOICE lane profile) → style lock (wired Style DNA, read-only) → boards (SHEET+STYLE) → notes.
// Reads ONLY through `bibleOf`; writes only through bibleWrites.ts (CONTRACT §3 actions, one labelled undo step each).
import React, { useEffect, useMemo, useRef } from 'react';
import { Check, ChevronDown, ChevronRight, FilePlus2, Plus, Star, Trash2, X } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  BIBLE_LIMITS, BUILDS, EXPRESSIONS, LIGHT_SETUPS, STYLE_DNA_TYPE, VIEWS,
  bibleOf, cmToFtIn, statesOf, formatHeight, heightCmOf, headsTallForAge, isRefStale, negativeText, parseAgesText, parseHeightText, staleRefIds, styleFromNode,
  type BibleRef, type CharacterBible,
} from '@/lib/bible';
import { formatDuration } from '@/lib/import/importKinds';
import { BibleBoards } from '../boards/BibleBoards';
import { VoiceProfile } from '../voice/VoiceProfile';
import type { NodePanelProps } from '../nodePanels/registry';
import { CommitText, useBibleDrop } from './BibleFields';
import {
  addLook, nextLookName, parseLock, plural, refTagLine, removeLook, removeRef, removeVoice, setActiveLook,
  setAgeDelta, setAgeYears, setConsent, setField, setLock, tagRef, updateLook, type TagKey,
} from './bibleModel';
import { approveHero, editBible } from './bibleWrites';
import { BiblePrompt } from './BiblePrompt';
import { isSectionOpen, scrollBelowJumps, sectionDomId, useBibleSections, type BibleSectionKey } from './bibleSections';
import { cleanName, otherCharacterNames, renameLabel, renameProblem } from '../cast/castListModel';
import { fieldsOf, formatSize, setLookState } from './bibleTraits';
import { ColourRow, KindPicker, LookStateSelect, RelationsBody, SaveBar, SizeFields, SkinSwatches, SpeciesField, StatesBody } from './TraitSections';
import styles from './Bible.module.css';

const fileName = (ref: BibleRef) => ref.name || decodeURIComponent(ref.url.split('/').pop() || 'picture');
const LOOK_FIELDS = [
  { key: 'makeup', label: 'Make-up', placeholder: 'e.g. natural, light freckles' },
  { key: 'hair', label: 'Hair', placeholder: 'e.g. loose shoulder-length waves' },
  { key: 'wardrobe', label: 'Wardrobe', placeholder: 'e.g. yellow raincoat, grey jeans' },
] as const;
const DIRT_WORDS = ['clean', 'lightly dirty', 'dirty', 'filthy'];
const TAG_WORDS: Record<TagKey, string> = { view: 'view', expression: 'expression', look: 'look', light: 'light', age: 'age' };
const TAG_PHRASE: Record<TagKey, (w: string) => string> = {
  view: (w) => `${w} view`, expression: (w) => `${w} expression`, look: (w) => `look ${w}`, light: (w) => `${w} light`, age: (w) => `age ${w}`,
};

/** R15 CH-2: every section is a disclosure — the title is a button (aria-expanded) and the badge summarises a folded
 *  section. Open state per card for the session (bibleSections.ts). The body stays MOUNTED when folded (`hidden`), so a
 *  field being typed in never loses its draft. */
function Section({ id, k, title, children, badge, empty }: { id: string; k: BibleSectionKey; title: string; children: React.ReactNode; badge?: string; empty?: boolean }) {
  const open = useBibleSections((s) => isSectionOpen(s, id, k, empty));
  const dom = sectionDomId(id, k);
  return (
    <section className={styles.section} data-bible-section={k} data-open={open ? '1' : '0'}>
      <h4 className={styles.sectionTitle}>
        <button type="button" id={`${dom}-h`} className={styles.sectionToggle} aria-expanded={open} aria-controls={dom}
          onClick={(e) => {
            const head = e.currentTarget;
            useBibleSections.getState().setOpen(id, k, !open);
            // ADV-04: a fold shrinks the panel and the browser may clamp the scroll — the title must not end up under
            // the sticky jump bar (the next click hit the bar). setTimeout: the body hides on the next render.
            setTimeout(() => scrollBelowJumps(head), 0);
          }}>
          {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
          <span>{title}</span>
          {badge && <span className={styles.badge}>{badge}</span>}
        </button>
      </h4>
      <div id={dom} role="region" aria-labelledby={`${dom}-h`} className={styles.sectionBody} hidden={!open}>{children}</div>
    </section>
  );
}

function Select({ label, value, options, onChange, data }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; data?: Record<string, string>;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <select className={styles.select} value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} {...data}>
        <option value="">—</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** R15 FIX BRK-06: the inspector Name field follows the Explorer list's rule (castListModel `renameProblem`): a name
 *  another Character already has (case / spaces / invisible characters ignored) is refused with the reason. */
export function renameFromInspector(id: string, typed: string): string | undefined {
  const name = cleanName(typed);
  const problem = renameProblem(name, otherCharacterNames(usePipelineStore.getState().nodes, id));
  if (problem) return problem;
  editBible(id, renameLabel(name || 'Unnamed'), (x) => setField(x, 'name', name));
  return undefined;
}

// ── Identity ──
function IdentitySection({ id, b }: { id: string; b: CharacterBible }) {
  const lockN = b.identityLock.length;
  const lockHint = lockN === 0 ? `One trait per line, ${BIBLE_LIMITS.identityLock.min}-${BIBLE_LIMITS.identityLock.max} traits.`
    : lockN < BIBLE_LIMITS.identityLock.min ? `${plural(lockN, 'trait')} — add ${BIBLE_LIMITS.identityLock.min - lockN} more to lock the identity.`
      : `${plural(lockN, 'trait')} locked.`;
  const f = fieldsOf(b);
  return (
    <Section id={id} k="identity" title="Identity" badge={b.name.trim() || undefined}>
      <CommitText label="Name" value={b.name} placeholder="e.g. Mara Voss" data={{ 'bible-field': 'name' }}
        onCommit={(v) => renameFromInspector(id, v)} />
      <KindPicker id={id} b={b} />
      <SpeciesField id={id} b={b} />
      {f.gender && <CommitText label="Who (optional)" value={b.gender ?? ''} placeholder="e.g. woman" data={{ 'bible-field': 'gender' }}
        onCommit={(v) => editBible(id, (n) => `Set ${n} who to ${v.trim() || 'none'}`, (x) => setField(x, 'gender', v))} />}
      <div data-bible-identity-lock={lockN}>
        <CommitText label="Identity lock (never change)" area rows={3} value={b.identityLock.join('\n')} hint={lockHint}
          placeholder={'e.g. freckles across the nose\nleft eyebrow scar\ngreen eyes'} data={{ 'bible-field': 'identityLock' }}
          onCommit={(v) => editBible(id, (n) => `Edited ${n} identity lock`, (x) => setLock(x, parseLock(v)))} />
      </div>
      {f.skinTone && <SkinSwatches id={id} b={b} />}
      {f.eyes && <ColourRow id={id} b={b} part="eyes" label="Eyes" />}
      {f.hair && <ColourRow id={id} b={b} part="hair" label={f.hairWord === 'fur' ? 'Fur' : 'Hair'} />}
      <CommitText label="Appearance" area value={b.appearance ?? ''} placeholder="Anything the fields above do not say (optional)" data={{ 'bible-field': 'appearance' }}
        onCommit={(v) => editBible(id, (n) => `Edited ${n} appearance`, (x) => setField(x, 'appearance', v))} />
    </Section>
  );
}

// ── Body & scale ──
function BodySection({ id, b }: { id: string; b: CharacterBible }) {
  // ONE parser for both fields and the Cast dialog (lib/bible parseHeightText): out of range / unreadable → refused with a reason.
  const setHeight = (raw: string): string | undefined => {
    const parsed = raw.trim() ? parseHeightText(raw) : undefined;
    if (parsed && 'error' in parsed) return parsed.error;
    const v = parsed?.cm;
    editBible(id, (n) => (v === undefined ? `Cleared ${n} height` : `Set ${n} height to ${formatHeight(v)}`), (x) => setField(x, 'heightCm', v));
    return undefined;
  };
  const headsAuto = headsTallForAge(b.ageYears ?? 30);
  const f = fieldsOf(b);
  const person = f.headsTall;
  // F6: the stored height keeps any size; a person reads it inside 40-250 cm, other kinds show it in their unit.
  const shown = heightCmOf(b);
  const sizes = [b.lengthCm, b.widthCm].filter((x) => x !== undefined).length;
  const badge = person ? (shown !== undefined ? formatHeight(shown) : undefined)
    : shown !== undefined ? `${formatSize(shown, b.sizeUnit)} tall` : sizes ? `${sizes} size${sizes === 1 ? '' : 's'} set` : undefined;
  const empty = shown === undefined && !sizes && b.headsTall === undefined && !b.build;
  return (
    <Section id={id} k="body" title={person ? 'Body and scale' : 'Size'} badge={badge} empty={empty}>
      <SizeFields id={id} b={b} />
      {person && f.heightCm && <><div className={styles.grid2}>
        <CommitText label="Height (cm)" inputMode="decimal" value={shown !== undefined ? String(shown) : ''} placeholder="e.g. 175"
          data={{ 'bible-field': 'heightCm' }} onCommit={setHeight} />
        <CommitText label="Height (ft/in)" value={shown !== undefined ? cmToFtIn(shown).text : ''} placeholder={'e.g. 5′9″'}
          data={{ 'bible-field': 'heightFtIn' }} onCommit={(v) => setHeight(/^\d$/.test(v.trim()) ? `${v.trim()}'` : v)} />
      </div>
      <p className={styles.readout} data-bible-height data-cm={shown ?? ''}>
        {shown !== undefined ? formatHeight(shown) : 'Height not set — the prompt says nothing about height.'}
      </p></>}
      {(f.headsTall || f.build) && <div className={styles.grid2}>
        {f.headsTall && <CommitText label="Heads tall" inputMode="decimal" value={b.headsTall !== undefined ? String(b.headsTall) : ''}
          placeholder={`Empty = ${headsAuto} (from age)`} data={{ 'bible-field': 'headsTall' }}
          onCommit={(v) => { const n = v.trim() ? Number(v.replace(',', '.')) : undefined; if (n !== undefined && !Number.isFinite(n)) return `"${v.trim()}" is not a number.`; editBible(id, (nm) => `Set ${nm} heads tall to ${n ?? 'from age'}`, (x) => setField(x, 'headsTall', n)); return undefined; }} />}
        {f.build && <Select label="Build" value={b.build ?? ''} options={BUILDS.map((v) => ({ value: v, label: v }))}
          data={{ 'data-bible-field': 'build' }}
          onChange={(v) => editBible(id, (n) => `Set ${n} build to ${v || 'none'}`, (x) => setField(x, 'build', v || undefined))} />}
      </div>}
    </Section>
  );
}

// ── Age ──
function AgeSection({ id, b }: { id: string; b: CharacterBible }) {
  return (
    <Section id={id} k="age" title="Age" badge={b.ageStages.length ? plural(b.ageStages.length, 'stage') : b.ageYears !== undefined ? `${b.ageYears} y` : undefined}>
      <div className={styles.grid2}>
        <CommitText label="Age (years)" inputMode="numeric" value={b.ageYears !== undefined ? String(b.ageYears) : ''} placeholder="e.g. 30"
          data={{ 'bible-field': 'ageYears' }}
          onCommit={(v) => { const n = v.trim() ? Number(v) : undefined; if (n !== undefined && !Number.isFinite(n)) return `"${v.trim()}" is not a number.`; editBible(id, (nm) => `Set ${nm} age to ${n ?? 'none'}`, (x) => setField(x, 'ageYears', n)); return undefined; }} />
        <CommitText label="Age stages" value={b.ageStages.map((s) => s.years).join(', ')} placeholder="e.g. 20, 45, 70"
          data={{ 'bible-field': 'ageStages' }}
          onCommit={(v) => {
            const parsed = parseAgesText(v);
            if ('error' in parsed) return parsed.error; // BRK-02: a typo never wipes the stages
            const { years } = parsed;
            editBible(id, (n) => (years.length ? `Set ${n} ages to ${years.join(', ')}` : `Cleared ${n} age stages`), (x) => setAgeYears(x, years));
            return undefined;
          }} />
      </div>
      {b.ageStages.length > 0 && (
        <ul className={styles.list}>
          {b.ageStages.map((s) => (
            <li key={s.id} className={styles.ageRow} data-bible-age data-years={s.years}>
              <span className={styles.ageYears}>{s.years} y</span>
              <CommitText label={`What changes at ${s.years}`} value={s.delta ?? ''} placeholder="e.g. grey temples, reading glasses" className={styles.grow}
                onCommit={(v) => editBible(id, (n) => `Edited ${n} at ${s.years}`, (x) => setAgeDelta(x, s.id, v))} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ── Looks ──
function LooksSection({ id, b }: { id: string; b: CharacterBible }) {
  const active = b.activeLookId ?? b.looks[0]?.id;
  return (
    <Section id={id} k="looks" title="Looks" badge={b.looks.length ? plural(b.looks.length, 'look') : undefined} empty={b.looks.length === 0}>
      {b.looks.length === 0 && <p className={styles.hint}>A look = make-up + hair + wardrobe. Boards and Generate use the default look.</p>}
      <ul className={styles.list}>
        {b.looks.map((l) => (
          <li key={l.id} className={styles.look} data-bible-look data-look-id={l.id}>
            <div className={styles.lookHead}>
              <CommitText label="Look name" value={l.name} className={styles.grow}
                onCommit={(v) => editBible(id, (n) => `Renamed ${n} look ${l.name} to ${v.trim() || l.name}`, (x) => updateLook(x, l.id, { name: v }))} />
              <button type="button" className={styles.iconBtn} aria-pressed={active === l.id}
                aria-label={active === l.id ? `${l.name} is the default look` : `Make ${l.name} the default look`}
                title={active === l.id ? 'Default look' : 'Make this the default look'}
                onClick={() => editBible(id, (n) => `Set ${n} default look to ${l.name}`, (x) => setActiveLook(x, l.id))}>
                <Check size={14} aria-hidden />
              </button>
              <button type="button" className={styles.iconBtn} aria-label={`Remove look ${l.name}`} title={`Remove look ${l.name}`}
                onClick={() => editBible(id, (n) => `Removed look ${l.name} from ${n}`, (x) => removeLook(x, l.id))}>
                <Trash2 size={14} aria-hidden />
              </button>
            </div>
            {LOOK_FIELDS.map((f) => (
              <CommitText key={f.key} label={f.label} value={l[f.key] ?? ''} placeholder={f.placeholder} data={{ 'look-field': f.key }}
                onCommit={(v) => editBible(id, (n) => `Edited ${n} look ${l.name} ${f.label.toLowerCase()}`, (x) => updateLook(x, l.id, { [f.key]: v }))} />
            ))}
            <Select label="Dirt and wear" value={l.dirt ? String(l.dirt) : ''}
              options={DIRT_WORDS.slice(1).map((w, i) => ({ value: String(i + 1), label: w }))}
              onChange={(v) => editBible(id, (n) => `Set ${n} look ${l.name} to ${DIRT_WORDS[Number(v) || 0]}`, (x) => updateLook(x, l.id, { dirt: Number(v) || 0 }))} />
            <LookStateSelect id={id} b={b} lookId={l.id} lookName={l.name} value={l.stateId}
              onPick={(v) => editBible(id, (n) => `Set ${n} look ${l.name} worn from ${v ? (statesOf(b).find((st) => st.id === v)?.name ?? v) : 'any time'}`, (x) => setLookState(x, l.id, v))} />
          </li>
        ))}
      </ul>
      <button type="button" className={styles.btn} data-bible-add-look
        onClick={() => { const name = nextLookName(b); editBible(id, `Added look ${name}`, (x) => addLook(x, name).bible); }}>
        <Plus size={14} aria-hidden /> Add look
      </button>
    </Section>
  );
}

// ── References ──
function RefRow({ id, b, r }: { id: string; b: CharacterBible; r: BibleRef }) {
  const hero = b.heroRefId === r.id;
  const stale = isRefStale(b, r);
  // R15.2 blind Q10: with no hero yet, the ★ says what it does in words, and glows when the card face chip sent us here.
  const noHero = !b.heroRefId;
  const flash = useBibleSections((s) => s.starFlash?.nodeId === id);
  const file = fileName(r);
  const ages = [...new Set([...(b.ageYears !== undefined ? [b.ageYears] : []), ...b.ageStages.map((s) => s.years)])].sort((x, y) => x - y);
  const tag = (key: TagKey, v: string, word: string) => editBible(id,
    v ? `Tagged ${file} as ${TAG_PHRASE[key](word)}` : `Cleared ${TAG_WORDS[key]} tag of ${file}`,
    (x) => tagRef(x, r.id, key, key === 'age' && v ? Number(v) : v));
  const tagSelect = (key: TagKey, label: string, opts: { value: string; label: string }[]) => (
    <Select label={label} value={r.tags[key] !== undefined ? String(r.tags[key]) : ''} options={opts} data={{ 'data-bible-ref-tag': '', 'data-tag': key }}
      onChange={(v) => tag(key, v, opts.find((o) => o.value === v)?.label ?? v)} />
  );
  return (
    <li className={`${styles.ref} ${hero ? styles.refHero : ''}`} data-bible-ref data-ref-id={r.id} data-ref-source={r.source}
      data-ref-hero={hero ? '1' : '0'} data-ref-stale={stale ? '1' : '0'}>
      <div className={styles.refThumb}>
        <img src={r.url} alt={`${file} — ${refTagLine(b, r)}`} draggable={false} />

        {stale && <span className={styles.staleBadge} title="Made from an older hero master">Stale</span>}
      </div>
      <div className={styles.refBody}>
        <div className={styles.refHead}>
          <span className={styles.refName} title={file}>{file}</span>
          <button type="button" className={noHero ? styles.starBtn : styles.iconBtn} data-bible-ref-approve aria-pressed={hero}
            data-flash={flash && noHero ? '1' : undefined}
            aria-disabled={hero || undefined}
            aria-label={hero ? `${file} is the hero master` : `Approve ${file} as hero master`}
            title={hero ? 'Hero master' : 'Approve as hero master (boards made from another hero turn stale)'}
            onClick={() => { if (!hero) approveHero(id, r.id); }}>
            <Star size={14} aria-hidden fill={hero ? 'currentColor' : 'none'} />{noHero && <span>Make hero</span>}
          </button>
          <button type="button" className={styles.iconBtn} data-bible-ref-remove aria-label={`Remove ${file}`}
            title={r.source === 'wired' ? `Remove ${file} from this character (the Import card and its wire stay)` : `Remove ${file}`}
            onClick={() => editBible(id, (n) => `Removed ${file}${hero ? ' (hero master)' : ''} from ${n}`, (x) => removeRef(x, r.id))}>
            <X size={14} aria-hidden />
          </button>
        </div>
        <div className={styles.grid2}>
          {tagSelect('view', 'View', VIEWS.map((v) => ({ value: v.id, label: v.label })))}
          {tagSelect('expression', 'Expression', EXPRESSIONS.map((e) => ({ value: e, label: e })))}
          {b.looks.length > 0 && tagSelect('look', 'Look', b.looks.map((l) => ({ value: l.id, label: l.name })))}
          {tagSelect('light', 'Light', LIGHT_SETUPS.map((l) => ({ value: l.id, label: l.label })))}
          {ages.length > 0 && tagSelect('age', 'Age', ages.map((a) => ({ value: String(a), label: String(a) })))}
        </div>
      </div>
    </li>
  );
}

function DropZone({ id }: { id: string }) {
  const { over, busy, add, handlers } = useBibleDrop(id);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`${styles.drop} ${over ? styles.dropOver : ''}`} data-bible-drop="panel" data-over={over ? '1' : '0'} {...handlers}>
      <button type="button" className={styles.btn} onClick={() => input.current?.click()} aria-busy={busy || undefined} data-bible-pick>
        <FilePlus2 size={14} aria-hidden /> {busy ? 'Adding files…' : 'Add pictures or voice samples…'}
      </button>
      <span className={styles.hint}>or drop files here — pictures become references, audio becomes voice samples.</span>
      <input ref={input} type="file" multiple hidden accept="image/*,audio/*,.wav,.mp3,.m4a,.aif,.aiff,.flac,.ogg"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void add(files); }} />
    </div>
  );
}

function RefsSection({ id, b }: { id: string; b: CharacterBible }) {
  return (
    <Section id={id} k="refs" title="References" badge={b.refs.length ? plural(b.refs.length, 'picture') : undefined}>
      {!b.heroRefId && b.refs.length > 0 && <p className={styles.warn}>No hero master yet — approve one picture (★). Every board receives it first.</p>}
      <ul className={styles.list}>{b.refs.map((r) => <RefRow key={r.id} id={id} b={b} r={r} />)}</ul>
      <DropZone id={id} />
    </Section>
  );
}

// ── Voice ──
function VoiceSection({ id, b }: { id: string; b: CharacterBible }) {
  const c = b.consent;
  const scope = c?.scope ?? [];
  const toggle = (s: 'likeness' | 'voice') => editBible(id, (n) => `Recorded consent for ${n}`,
    (x) => setConsent(x, { scope: scope.includes(s) ? scope.filter((y) => y !== s) : [...scope, s] }));
  return (
    <Section id={id} k="voice" title="Voice" badge={b.voice.samples.length ? `${b.voice.samples.length}/${BIBLE_LIMITS.voiceSamples} samples` : undefined}>
      {b.voice.samples.length === 0 && <p className={styles.hint}>Drop up to {BIBLE_LIMITS.voiceSamples} clean takes (10-30 s each). Voice data never goes into picture prompts.</p>}
      <ul className={styles.list}>
        {b.voice.samples.map((s) => (
          <li key={s.id} className={styles.voice} data-bible-voice data-sample-id={s.id}>
            <div className={styles.refHead}>
              <span className={styles.refName} title={s.label ?? s.url}>{s.label ?? s.url.split('/').pop()}</span>
              {s.durationSec !== undefined && <span className={styles.hint}>{formatDuration(s.durationSec)}</span>}
              <button type="button" className={styles.iconBtn} aria-label={`Remove voice sample ${s.label ?? ''}`.trim()}
                title={s.link ? 'Remove this voice sample from the character (the Import card and its wire stay)' : 'Remove voice sample'}
                onClick={() => editBible(id, (n) => `Removed voice sample ${s.label ?? ''} from ${n}`.replace('  ', ' '), (x) => removeVoice(x, s.id))}>
                <X size={14} aria-hidden />
              </button>
            </div>
            <audio className={styles.audio} controls preload="none" src={s.url} aria-label={`Play ${s.label ?? 'voice sample'}`} />
          </li>
        ))}
      </ul>
      <fieldset className={styles.consent} data-bible-consent={scope.join(',') || 'none'}>
        <legend className={styles.fieldLabel}>Consent</legend>
        <CommitText label="Subject (person who consents)" value={c?.subject ?? ''} placeholder="e.g. the actor's full name"
          onCommit={(v) => editBible(id, (n) => `Recorded consent for ${n}`, (x) => setConsent(x, { subject: v }))} />
        <div className={styles.checks}>
          {(['likeness', 'voice'] as const).map((s) => (
            <label key={s} className={styles.check}>
              <input type="checkbox" checked={scope.includes(s)} onChange={() => toggle(s)} /> {s === 'likeness' ? 'Likeness' : 'Voice'}
            </label>
          ))}
        </div>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Expires</span>
          <input type="date" className={styles.input} value={c?.expires ?? ''} aria-label="Consent expires"
            onChange={(e) => editBible(id, (n) => `Recorded consent for ${n}`, (x) => setConsent(x, { expires: e.target.value }))} />
        </label>
        <p className={scope.length ? styles.hint : styles.warn}>
          {scope.length ? `Consent recorded${c?.recordedAt ? ` on ${new Date(c.recordedAt).toLocaleDateString()}` : ''} for ${scope.join(' and ')}.`
            : 'No consent recorded — required before voice cloning or a real person\'s likeness.'}
        </p>
      </fieldset>
      <VoiceProfile nodeId={id} />
    </Section>
  );
}

// ── Style lock (read-only: Style DNA wired next to this character) ──
function StyleSection({ id }: { id: string }) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const styleNodes = useMemo(() => {
    const consumers = new Set(edges.filter((e) => e.from === id).map((e) => e.to));
    const ids = new Set(edges.filter((e) => consumers.has(e.to)).map((e) => e.from));
    return nodes.filter((n): n is PipelineNode => n.type === STYLE_DNA_TYPE && ids.has(n.id));
  }, [nodes, edges, id]);
  return (
    <Section id={id} k="style" title="Style lock" badge={styleNodes.length ? plural(styleNodes.length, 'Style DNA') : undefined}>
      {styleNodes.length === 0
        ? <p className={styles.hint}>No Style DNA feeds the same cards as this character. Wire one into the Sheet or Generate to lock the style.</p>
        : styleNodes.map((n) => {
          const s = styleFromNode(n);
          return (
            <div key={n.id} className={styles.style} data-style-dna-compiled={n.id}>
              <span className={styles.fieldLabel}>{n.title}</span>
              <p className={styles.styleText} data-style-positive>{s.positive || 'Style DNA is empty.'}</p>
              {s.negatives.length > 0 && <p className={styles.hint} data-style-negative>Avoid: {negativeText(s.negatives)}</p>}
            </div>
          );
        })}
    </Section>
  );
}

// ── Notes ──
const NOTES = [
  { key: 'role', label: 'Role' }, { key: 'personality', label: 'Personality' }, { key: 'want', label: 'Want' },
  { key: 'need', label: 'Need' }, { key: 'arc', label: 'Arc' },
] as const;

function NotesSection({ id, b }: { id: string; b: CharacterBible }) {
  return (
    <Section id={id} k="notes" title="Story notes (not sent to models)" badge={Object.values(b.notes).filter(Boolean).length ? plural(Object.values(b.notes).filter(Boolean).length, 'note') : undefined}>
      {NOTES.map((f) => (
        <CommitText key={f.key} label={f.label} value={b.notes[f.key] ?? ''}
          onCommit={(v) => editBible(id, (n) => `Edited ${n} ${f.label.toLowerCase()}`, (x) => {
            const t = v.replace(/\s+/g, ' ').trim();
            if ((x.notes[f.key] ?? '') === t) return x;
            const notes = { ...x.notes };
            if (t) notes[f.key] = t; else delete notes[f.key];
            return { ...x, notes };
          })} />
      ))}
    </Section>
  );
}

// ADVOCATE-10: the bible is long — one click opens a section and jumps to it (R15: jumps open folded sections first).
const JUMPS: { label: string; key: BibleSectionKey }[] = [
  { label: 'Prompt', key: 'prompt' },
  { label: 'References', key: 'refs' },
  { label: 'Voice', key: 'voice' },
  { label: 'Style lock', key: 'style' },
  { label: 'Boards', key: 'boards' },
];

function SectionJumps({ id }: { id: string }) {
  return (
    <nav className={styles.jumps} aria-label="Jump to a bible section" data-bible-jumps>
      {JUMPS.map((j) => (
        <button key={j.key} type="button" className={styles.jump} data-bible-jump={j.label.toLowerCase().replace(/\s+/g, '-')}
          title={`Open ${j.label}`} onClick={() => useBibleSections.getState().revealSection(id, j.key)}>{j.label}</button>
      ))}
    </nav>
  );
}

/** Open + scroll to + focus the section someone asked for (jump bar, prompt chip, card face chip). */
function useRevealSection(id: string) {
  const reveal = useBibleSections((s) => s.reveal);
  useEffect(() => {
    if (!reveal || reveal.nodeId !== id) return undefined;
    // setTimeout, not rAF: the section body un-hides on this render; a hidden tab never fires rAF.
    const t = setTimeout(() => {
      const head = document.getElementById(`${sectionDomId(id, reveal.key)}-h`);
      // ADV-04: land right UNDER the sticky jump bar (its height varies with the panel width).
      scrollBelowJumps(head, { always: true });
      head?.focus({ preventScroll: true });
      useBibleSections.getState().clearReveal();
    }, 0);
    return () => clearTimeout(t);
  }, [reveal, id]);
}

function BoardsSection({ id, b }: { id: string; b: CharacterBible }) {
  const stale = staleRefIds(b).length;
  return (
    <Section id={id} k="boards" title="Boards" badge={stale ? plural(stale, 'stale picture') : undefined}>
      <div className={styles.boardsWrap}><BibleBoards nodeId={id} /></div>
    </Section>
  );
}

export function BiblePanel({ node }: NodePanelProps) {
  const b = bibleOf(node);
  const f = fieldsOf(b);
  useRevealSection(node.id);
  return (
    <div className={styles.panel} data-bible-panel={node.id}>
      <SectionJumps id={node.id} />
      <SaveBar id={node.id} b={b} />
      <Section id={node.id} k="prompt" title="Full prompt"><BiblePrompt node={node} /></Section>
      <IdentitySection id={node.id} b={b} />
      <BodySection id={node.id} b={b} />
      {/* ADV2-13: a kind without an age (object, vehicle) hides Age; stored ages stay and the Kind field lists them as not sent. */}
      {f.age && <AgeSection id={node.id} b={b} />}
      <Section id={node.id} k="states" title="States over time" badge={b.states?.length ? plural(b.states.length, 'state') : undefined}>
        <StatesBody id={node.id} b={b} />
      </Section>
      <LooksSection id={node.id} b={b} />
      <RefsSection id={node.id} b={b} />
      {(f.voice || b.voice.samples.length > 0) && <VoiceSection id={node.id} b={b} />}
      <StyleSection id={node.id} />
      <BoardsSection id={node.id} b={b} />
      <Section id={node.id} k="relations" title="Relations (not sent to models)" badge={b.relations?.length ? plural(b.relations.length, 'relation') : undefined}>
        <RelationsBody id={node.id} b={b} />
      </Section>
      <NotesSection id={node.id} b={b} />
    </div>
  );
}
