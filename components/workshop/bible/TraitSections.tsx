// R15.2 lane BIBLE-UI — Character panel parts: Kind (CH-11), skin / eye / hair colours that SHOW colour (CH-10),
// Size for any kind, States over time, Relations (CH-11) and the Save buttons (CH-12, LIBRARY's `saveCharacter`).
// Pure edits in bibleTraits.ts; every write = one `editBible` call = one labelled undo step.
// File name differs from bibleTraits.ts by more than case on purpose (case-insensitive Mac disk, SKILL pitfall).
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookmarkPlus, Library, Plus, Save, Trash2 } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import {
  BIBLE_KINDS, BIBLE_NODE_TYPE, MONK_SCALE, SIZE_UNITS, kindLabel, kindOf, statesOf,
  type BibleKind, type CharacterBible, type SizeUnit,
} from '@/lib/bible';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { LIBRARY_CHANGED_EVENT, fetchLibrary, runSaveButton, saveProblem } from '../cast/libraryClient';
import { saveButtons, type SaveButton } from '../cast/libraryModel';
import { CommitText } from './BibleFields';
import {
  COLOUR_LISTS, KIND_HELP, MONK_HELP, RELATION_WORDS, UNIT_WORDS, addRelation, addState, customColour, deltaProblem, fieldsOf, formatSize,
  keptNotSentLine, marksProblem, moveState, parseMarks, parseSizeText, pickColour, pickedSwatch, relationCapProblem, relationKindProblem,
  relationTargetName, removeRelation, removeState, setKind, setSize, setSizeUnit, setSkinStep, setSpecies, shownHex, skinWord,
  stateCapProblem, typeColourWord, updateRelation, updateState,
  type ColourPart,
} from './bibleTraits';
import { editBible } from './bibleWrites';
import styles from './Bible.module.css';

/** Roving radio group (arrow keys move + pick, Home/End, one tab stop). */
function useRoving(count: number, current: number, pick: (i: number) => void) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % count;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + count) % count;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = count - 1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation();
    pick(j);
    refs.current[j]?.focus();
  };
  const tabIndex = (i: number) => (i === (current >= 0 ? current : 0) ? 0 : -1);
  return { refs, onKeyDown, tabIndex };
}

// ── Kind ──
export function KindPicker({ id, b }: { id: string; b: CharacterBible }) {
  const kind = kindOf(b);
  const cur = BIBLE_KINDS.indexOf(kind);
  const pick = (i: number) => { const k = BIBLE_KINDS[i] as BibleKind; editBible(id, (n) => `Set ${n} kind to ${kindLabel(k).toLowerCase()}`, (x) => setKind(x, k)); };
  const r = useRoving(BIBLE_KINDS.length, cur, pick);
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel} id={`kind-${id}`}>Kind</span>
      <div role="radiogroup" aria-labelledby={`kind-${id}`} className={styles.kindRow} data-bible-kind={kind}>
        {BIBLE_KINDS.map((k, i) => (
          <button key={k} ref={(el) => { r.refs.current[i] = el; }} type="button" role="radio" aria-checked={k === kind}
            tabIndex={r.tabIndex(i)} className={styles.kindChip} data-kind={k} title={KIND_HELP[k]}
            onKeyDown={(e) => r.onKeyDown(e, i)} onClick={() => pick(i)}>{kindLabel(k)}</button>
        ))}
      </div>
      <span className={styles.hint}>{KIND_HELP[kind]}</span>
      {/* ADV2-13: values this kind does not send are never dropped silently — they stay, and the panel says so. */}
      {keptNotSentLine(b) && <span className={styles.hint} data-bible-kept-not-sent>{keptNotSentLine(b)}</span>}
    </div>
  );
}

export function SpeciesField({ id, b }: { id: string; b: CharacterBible }) {
  const f = fieldsOf(b);
  if (!f.species) return null;
  return (
    <CommitText label={f.speciesLabel} value={b.species ?? ''} placeholder={kindOf(b) === 'vehicle' ? 'e.g. red vintage motorbike' : kindOf(b) === 'animal' ? 'e.g. red fox' : 'e.g. small stone golem'}
      data={{ 'bible-field': 'species' }}
      onCommit={(v) => editBible(id, (n) => `Set ${n} ${f.speciesLabel.toLowerCase()} to ${v.trim() || 'none'}`, (x) => setSpecies(x, v))} />
  );
}

// ── Skin tone (Monk) ──
export function SkinSwatches({ id, b }: { id: string; b: CharacterBible }) {
  const options = [undefined, ...MONK_SCALE.map((m) => m.step)];
  const cur = options.indexOf(b.skinTone);
  const pick = (i: number) => {
    const step = options[i];
    editBible(id, (n) => `Set ${n} skin tone to ${skinWord(step)}`, (x) => setSkinStep(x, step));
  };
  const r = useRoving(options.length, cur, pick);
  return (
    <div className={styles.field} data-bible-skin={b.skinTone ?? ''}>
      <span className={styles.fieldLabel} id={`skin-${id}`}>Skin tone{b.skinTone ? ` — ${skinWord(b.skinTone)}` : ' — not set'}</span>
      <div role="radiogroup" aria-labelledby={`skin-${id}`} aria-describedby={`skin-${id}-help`} className={styles.swatchRow}>
        {options.map((step, i) => {
          const m = MONK_SCALE.find((x) => x.step === step);
          const label = m ? `Monk ${m.step} — ${m.name.replace(/^\d+ — /, '')}` : 'Not set';
          return (
            <button key={step ?? 'none'} ref={(el) => { r.refs.current[i] = el; }} type="button" role="radio" aria-checked={i === cur}
              aria-label={label} title={label} tabIndex={r.tabIndex(i)}
              className={m ? styles.swatch : styles.swatchNone} data-monk={step ?? 'none'}
              style={m ? { background: m.hex } : undefined}
              onKeyDown={(e) => r.onKeyDown(e, i)} onClick={() => pick(i)}>
              {m ? <span className={styles.swatchNum} aria-hidden>{m.step}</span> : <span aria-hidden>—</span>}
            </button>
          );
        })}
      </div>
      <span className={styles.hint} id={`skin-${id}-help`}>{MONK_HELP}</span>
    </div>
  );
}

// ── Eyes / hair: swatch row + plain name + hex (native picker only as \"More colours…\") ──
export function ColourRow({ id, b, part, label }: { id: string; b: CharacterBible; part: ColourPart; label: string }) {
  const list = COLOUR_LISTS[part];
  const on = pickedSwatch(b, part);
  const cur = on ? list.indexOf(on) : -1;
  const hex = shownHex(b, part);
  const what = part === 'eyes' ? 'eye colour' : `${fieldsOf(b).hairWord} colour`;
  const pick = (i: number) => { const c = list[i]; editBible(id, (n) => `Set ${n} ${what} to ${c.name}`, (x) => pickColour(x, part, c)); };
  const r = useRoving(list.length, cur, pick);
  const native = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.field} data-bible-colour={part} data-hex={hex ?? ''}>
      <span className={styles.fieldLabel} id={`${part}-${id}`}>{label}</span>
      <div role="radiogroup" aria-labelledby={`${part}-${id}`} className={styles.swatchRow}>
        {list.map((c, i) => (
          <button key={c.name} ref={(el) => { r.refs.current[i] = el; }} type="button" role="radio" aria-checked={i === cur}
            aria-label={c.name} title={`${c.name} ${c.hex}`} tabIndex={r.tabIndex(i)} className={styles.swatch}
            data-swatch={c.name} style={{ background: c.hex }}
            onKeyDown={(e) => r.onKeyDown(e, i)} onClick={() => pick(i)} />
        ))}
      </div>
      <div className={styles.colourLine}>
        <span className={styles.colourChip} style={hex ? { background: hex } : undefined} aria-hidden data-empty={hex ? '0' : '1'} />
        <CommitText label="Name" ariaLabel={`${label} — name`} value={b[part] ?? ''} placeholder={part === 'eyes' ? 'e.g. green' : 'e.g. auburn'} className={styles.grow}
          data={{ 'bible-field': part }}
          onCommit={(v) => editBible(id, (n) => `Set ${n} ${what} to ${v.trim() || 'none'}`, (x) => typeColourWord(x, part, v))} />
        <CommitText label="Colour code" ariaLabel={`${label} — colour code`} value={b.colours?.[part] ?? ''} placeholder="e.g. #4f7a3a" className={styles.hexField}
          data={{ 'bible-field': `${part}Hex` }}
          onCommit={(v) => {
            let out: string | undefined;
            editBible(id, (n) => `Set ${n} ${what} to ${v.trim() || 'none'}`, (x) => { const res = customColour(x, part, v); if (typeof res === 'string') { out = res; return x; } return res; });
            return out;
          }} />
      </div>
      <button type="button" className={styles.linkBtn} onClick={() => native.current?.click()} data-bible-more-colours={part}>More colours…</button>
      <input ref={native} type="color" hidden value={hex ?? '#808080'} aria-label={`${label} — any colour`}
        onChange={(e) => { const v = e.target.value; editBible(id, (n) => `Set ${n} ${what} to ${v}`, (x) => { const res = customColour(x, part, v); return typeof res === 'string' ? x : res; }); }} />
    </div>
  );
}

// ── Size (length / width / height for non-person kinds, 1 cm-100 m; unit is display only) ──
export function SizeFields({ id, b }: { id: string; b: CharacterBible }) {
  const f = fieldsOf(b);
  if (!f.lengthCm && !f.widthCm) return null;
  const unit = b.sizeUnit ?? 'cm';
  const field = (key: 'lengthCm' | 'widthCm' | 'heightCm', label: string) => (
    <CommitText label={`${label} (${unit})`} inputMode="decimal" value={b[key] !== undefined ? formatSize(b[key], unit).replace(/ \S+$/, '') : ''}
      placeholder={key === 'lengthCm' ? 'e.g. 4.5 m' : key === 'widthCm' ? 'e.g. 1.8 m' : 'e.g. 1.5 m'} data={{ 'bible-field': key }}
      onCommit={(v) => {
        const p = parseSizeText(v, unit);
        if ('error' in p) return p.error;
        editBible(id, (n) => (p.cm === undefined ? `Cleared ${n} ${label.toLowerCase()}` : `Set ${n} ${label.toLowerCase()} to ${formatSize(p.cm, unit)}`), (x) => setSize(x, key, p.cm));
        return undefined;
      }} />
  );
  return (
    <>
      <div className={styles.grid2}>
        {f.lengthCm && field('lengthCm', 'Length')}
        {f.widthCm && field('widthCm', 'Width')}
        {f.heightCm && !f.headsTall && field('heightCm', 'Height')}
      </div>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Show sizes in</span>
        <select className={styles.select} value={unit} aria-label="Show sizes in" data-bible-size-unit
          onChange={(e) => { const u = e.target.value as SizeUnit; editBible(id, (n) => `Show ${n} sizes in ${UNIT_WORDS[u]}`, (x) => setSizeUnit(x, u)); }}>
          {SIZE_UNITS.map((u) => <option key={u} value={u}>{UNIT_WORDS[u]}</option>)}
        </select>
      </label>
    </>
  );
}

// ── States over time ──
export function StatesBody({ id, b }: { id: string; b: CharacterBible }) {
  const all = statesOf(b);
  const ages = all.filter((s) => s.source === 'age');
  const named = all.filter((s) => s.source === 'named');
  return (
    <>
      <p className={styles.hint}>A state = how the character is at one point of the story (“after the battle”). Permanent traits go in the identity lock; marks here belong to this state only.</p>
      {ages.length > 0 && <p className={styles.hint} data-bible-states-ages>Ages: {ages.map((s) => s.name).join(', ')} — edit them in Age.</p>}
      <ul className={styles.list}>
        {named.map((s, i) => (
          <li key={s.id} className={styles.look} data-bible-state={s.id}>
            <div className={styles.lookHead}>
              <CommitText label="State name" value={s.name} className={styles.grow} data={{ 'state-field': 'name' }}
                onCommit={(v) => editBible(id, (n) => `Renamed ${n} state ${s.name} to ${v.trim() || s.name}`, (x) => updateState(x, s.id, { name: v }))} />
              <button type="button" className={styles.iconBtn} aria-label={`Move ${s.name} earlier`} title="Earlier in the story" aria-disabled={i === 0 || undefined}
                onClick={() => { if (i > 0) editBible(id, (n) => `Moved ${n} state ${s.name} earlier`, (x) => moveState(x, s.id, -1)); }}><ArrowUp size={14} aria-hidden /></button>
              <button type="button" className={styles.iconBtn} aria-label={`Move ${s.name} later`} title="Later in the story" aria-disabled={i === named.length - 1 || undefined}
                onClick={() => { if (i < named.length - 1) editBible(id, (n) => `Moved ${n} state ${s.name} later`, (x) => moveState(x, s.id, 1)); }}><ArrowDown size={14} aria-hidden /></button>
              <button type="button" className={styles.iconBtn} aria-label={`Remove state ${s.name}`} title={`Remove state ${s.name}`}
                onClick={() => editBible(id, (n) => `Removed state ${s.name} from ${n}`, (x) => removeState(x, s.id))}><Trash2 size={14} aria-hidden /></button>
            </div>
            <CommitText label="What changes" value={s.delta ?? ''} placeholder="e.g. loses the left hand, hair cut short" data={{ 'state-field': 'delta' }}
              onCommit={(v) => deltaProblem(v) ?? void editBible(id, (n) => `Edited ${n} state ${s.name}`, (x) => updateState(x, s.id, { delta: v }))} />
            <CommitText label="Marks in this state (one per line)" area rows={2} value={(s.marks ?? []).join('\n')} placeholder={'e.g. scar on the left cheek\nbandaged arm'}
              data={{ 'state-field': 'marks' }}
              onCommit={(v) => marksProblem(v) ?? void editBible(id, (n) => `Edited ${n} marks in ${s.name}`, (x) => updateState(x, s.id, { marks: parseMarks(v) }))} />
            {b.looks.length > 0 && (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Look worn</span>
                <select className={styles.select} value={s.lookId ?? ''} aria-label={`Look worn in ${s.name}`} data-state-field="look"
                  onChange={(e) => { const v = e.target.value; const ln = b.looks.find((l) => l.id === v)?.name; editBible(id, (n) => `Set ${n} look in ${s.name} to ${ln ?? 'default'}`, (x) => updateState(x, s.id, { lookId: v })); }}>
                  <option value="">Default look</option>
                  {b.looks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className={styles.btn} data-bible-add-state aria-disabled={stateCapProblem(b) ? true : undefined}
        title={stateCapProblem(b) ?? 'Add a state of this character at one point of the story'}
        onClick={() => { if (!stateCapProblem(b)) editBible(id, (n) => `Added a state to ${n}`, (x) => addState(x).bible); }}>
        <Plus size={14} aria-hidden /> Add state
      </button>
      {stateCapProblem(b) && <span className={styles.hint} data-bible-state-cap>{stateCapProblem(b)}</span>}
    </>
  );
}

/** Looks over time: which state a look is worn from (rendered inside each look). */
export function LookStateSelect({ id, b, lookId, lookName, value, onPick }: {
  id: string; b: CharacterBible; lookId: string; lookName: string; value?: string; onPick: (stateId: string) => void;
}) {
  const states = statesOf(b);
  if (!states.length) return null;
  return (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>Worn from</span>
      <select className={styles.select} value={value ?? ''} aria-label={`${lookName} worn from`} data-look-field="state" data-look-id={lookId} data-character={id}
        onChange={(e) => onPick(e.target.value)}>
        <option value="">Any time</option>
        {states.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>
  );
}

// ── Relations (story only) ──
/** Suggestions shown as one-click chips (no pre-filled word: ADV2-14 — a pre-filled \"sister of\" got typed into). */
const RELATION_CHIPS = RELATION_WORDS.slice(0, 8);

export function RelationsBody({ id, b }: { id: string; b: CharacterBible }) {
  const nodes = usePipelineStore((s) => s.nodes);
  const others = nodes.filter((n) => n.type === BIBLE_NODE_TYPE && n.id !== id);
  const liveName = (nodeId: string) => { const n = nodes.find((x) => x.id === nodeId); return n ? cardName(n) : undefined; };
  const [kind, setKindWord] = useState('');
  // '' = someone not on the canvas (typed name); else a Character card id. Buttons, not a native select list (mouse-only walks).
  const [to, setTo] = useState('');
  const [typed, setTyped] = useState('');
  const [why, setWhy] = useState<string | null>(null);
  const target = others.find((n) => n.id === to);
  const name = target ? cardName(target) : typed.trim();
  const problem = relationCapProblem(b) ?? relationKindProblem(kind) ?? (!name ? 'Pick a character on this canvas or type a name.' : undefined);
  const word = kind.trim() || 'related to';
  const add = () => {
    if (problem) { setWhy(problem); return; }
    if (editBible(id, (n) => `Added ${n} ${word} ${name}`, (x) => addRelation(x, word, target ? { nodeId: target.id, name } : { name }))) {
      setTyped(''); setKindWord(''); setWhy(null);
    }
  };
  const targets = [...others.map((n) => ({ key: n.id, label: cardName(n) })), { key: '', label: 'Someone else…' }];
  const cur = Math.max(0, targets.findIndex((t) => t.key === (target ? to : '')));
  const r = useRoving(targets.length, cur, (i) => { setTo(targets[i].key); setWhy(null); });
  return (
    <>
      <p className={styles.hint}>Story only — relations are never sent to picture prompts.</p>
      <ul className={styles.list}>
        {(b.relations ?? []).map((rel) => {
          const t = relationTargetName(rel, liveName);
          return (
            <li key={rel.id} className={styles.relRow} data-bible-relation={rel.id} data-on-canvas={t.onCanvas ? '1' : '0'}>
              <CommitText label="Relation" value={rel.kind} className={styles.grow} data={{ 'relation-field': 'kind' }}
                onCommit={(v) => relationKindProblem(v) ?? void editBible(id, (n) => `Edited ${n} relation to ${t.name}`, (x) => updateRelation(x, rel.id, { kind: v }))} />
              <span className={styles.relTo} title={t.onCanvas ? `${t.name} (on this canvas)` : `${t.name} (not on this canvas)`}>{t.name}</span>
              <button type="button" className={styles.iconBtn} aria-label={`Remove relation ${rel.kind} ${t.name}`} title="Remove relation"
                onClick={() => editBible(id, (n) => `Removed ${n} relation ${rel.kind} ${t.name}`, (x) => removeRelation(x, rel.id))}><Trash2 size={14} aria-hidden /></button>
            </li>
          );
        })}
      </ul>
      <div className={styles.relAdd} data-bible-relation-add>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Is</span>
          <input className={styles.input} value={kind} placeholder="e.g. sister of (empty = related to)" aria-label="Relation" data-bible-relation-kind
            onChange={(e) => { setKindWord(e.target.value); setWhy(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') e.stopPropagation(); }} />
        </label>
        <div className={styles.relChips} role="group" aria-label="Relation suggestions">
          {RELATION_CHIPS.map((w) => (
            <button key={w} type="button" className={styles.relChip} aria-pressed={kind.trim() === w} data-bible-relation-word={w}
              onClick={() => { setKindWord(w); setWhy(null); }}>{w}</button>
          ))}
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel} id={`rel-to-${id}`}>Of</span>
          <div role="radiogroup" aria-labelledby={`rel-to-${id}`} className={styles.relChips} data-bible-relation-to>
            {targets.map((t, i) => (
              <button key={t.key || 'typed'} ref={(el) => { r.refs.current[i] = el; }} type="button" role="radio" aria-checked={i === cur}
                tabIndex={r.tabIndex(i)} className={styles.relChip} data-bible-relation-target={t.key || 'typed'}
                onKeyDown={(e) => r.onKeyDown(e, i)} onClick={() => { setTo(t.key); setWhy(null); }}>{t.label}</button>
            ))}
          </div>
        </div>
        {!target && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Name</span>
            <input className={styles.input} value={typed} placeholder="e.g. Jonas" aria-label="Related character name" data-bible-relation-name
              onChange={(e) => { setTyped(e.target.value); setWhy(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') e.stopPropagation(); }} />
          </label>
        )}
        <button type="button" className={styles.btn} data-bible-add-relation aria-disabled={problem ? true : undefined}
          title={problem ?? `Add “${word} ${name}”`} onClick={add}>
          <Plus size={14} aria-hidden /> Add relation
        </button>
        {why && <span className={styles.warn} role="alert" data-bible-relation-problem>{why}</span>}
      </div>
    </>
  );
}

// ── Save (CH-12; R15.2 FIX F4 buttons from LIBRARY's `saveButtons`, run by `runSaveButton`) ──
type SavedWhere = { scope: 'project' | 'library'; projectId?: string; name: string };

/** Saved copies (id → where + name) for the owner note / Move buttons; refreshed when any list saves or deletes. */
function useSavedIndex(projectId: string | null): Map<string, SavedWhere> {
  const [index, setIndex] = useState<Map<string, SavedWhere>>(() => new Map());
  useEffect(() => {
    let live = true;
    const load = () => {
      fetchLibrary(projectId).then((d) => {
        if (!live) return;
        const m = new Map<string, SavedWhere>();
        for (const x of [...d.saved.library, ...d.saved.project, ...d.saved.others]) m.set(x.id, { scope: x.scope, projectId: x.projectId, name: x.name });
        setIndex(m);
      }).catch(() => { /* list unavailable (degraded server): the bar still works from the card's own link */ });
    };
    load();
    window.addEventListener(LIBRARY_CHANGED_EVENT, load);
    return () => { live = false; window.removeEventListener(LIBRARY_CHANGED_EVENT, load); };
  }, [projectId]);
  return index;
}

export function SaveBar({ id, b }: { id: string; b: CharacterBible }) {
  const [busy, setBusy] = useState<string | null>(null);
  const nodes = usePipelineStore((s) => s.nodes);
  const projectId = usePipelineStore((s) => s.currentProjectId ?? null);
  const index = useSavedIndex(projectId);
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  const problem = saveProblem(b);
  const bar = saveButtons(node, nodes, {
    projectId,
    savedScope: (sid) => { const w = index.get(sid); return w ? { scope: w.scope, ...(w.projectId ? { projectId: w.projectId } : {}) } : undefined; },
    savedName: (sid) => index.get(sid)?.name,
  });
  const run = async (btn: SaveButton) => {
    if (busy) return;
    if (btn.disabled) { useToastStore.getState().addToast({ type: 'info', duration: 4000, title: btn.label, message: btn.disabled }); return; }
    if (problem) { useToastStore.getState().addToast({ type: 'warning', duration: 6000, title: 'Not saved', message: problem }); return; }
    setBusy(btn.id);
    try {
      const r = await runSaveButton(id, btn);
      useToastStore.getState().addToast({ type: 'success', duration: 3500, title: r.title, message: r.message });
    } catch (err) {
      useToastStore.getState().addToast({ type: 'warning', duration: 6000, title: 'Not saved', message: (err as Error).message });
    } finally { setBusy(null); }
  };
  const icon = (bid: SaveButton['id']) => (bid === 'update' ? <Save size={14} aria-hidden /> : bid === 'save-library' || bid === 'move-library' ? <Library size={14} aria-hidden /> : <BookmarkPlus size={14} aria-hidden />);
  return (
    <div className={styles.saveBar} data-bible-save={bar.role}>
      {bar.note && <span className={styles.hint} data-bible-save-note>{bar.note}</span>}
      {bar.buttons.map((btn) => (
        <button key={btn.id} type="button" className={styles.btn} data-bible-save-button={btn.id}
          aria-busy={busy === btn.id || undefined} aria-disabled={busy || btn.disabled ? true : undefined}
          title={btn.disabled ?? problem ?? btn.title} onClick={() => { void run(btn); }}>
          {icon(btn.id)} {busy === btn.id ? 'Saving…' : btn.label}
        </button>
      ))}
      {problem && <span className={styles.warn} data-bible-save-problem>{problem}</span>}
    </div>
  );
}
