// Character node panel + card face ('character-profile') — W10 fix lane `reuse` (Malik: "a Character holds its
// model sheet"). Name + look (what Generate sends) and reference PICTURES (model sheet, turnaround) stored as
// files in `params.refs`; ONE working version kept in sync (text = name + look, image = main picture,
// meta.refs = all) — lib/pipeline/characterRefs.ts. Role / age / voice stay as bible notes, never sent.
import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Star, X } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import {
  CHARACTER_REFS_MAX, CHARACTER_TYPE, characterLine, characterRefs, characterVersion, characterVersionMatches,
  isCharacterVersion,
} from '@/lib/pipeline/characterRefs';
import { uploadPicture } from '../import/ImportPictures';
import { applyLegacyPatch, hasStoredBible } from '@/lib/bible';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';

function frontOf(node: PipelineNode | undefined): NodeVariant | undefined {
  return node?.variants.find((v) => v.id === node.activeVariantId) ?? node?.variants[0];
}

/**
 * Bring the Character's working version in line with its params: update it in place when the front version is
 * the Character's own, else add one (old "Character spec" versions stay below). No write when nothing changed.
 * Exported for tests.
 */
export function syncCharacterVersion(nodeId: string): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const want = characterVersion(node);
  const front = frontOf(node);
  if (!want || characterVersionMatches(front, want)) return;
  if (front && isCharacterVersion(front)) {
    st.updateVariant(nodeId, front.id, { label: want.label, text: want.text, image: want.image, meta: { ...(front.meta ?? {}), ...want.meta } });
  } else {
    st.addVariant(nodeId, { ...want, paramsSnapshot: { ...node.params } });
  }
}

/** One edit = params in ONE set (retypeNode merges + re-checks wires) + the version. Exported for tests. */
export function writeCharacter(nodeId: string, patch: Record<string, unknown>): void {
  // R14 CORE: a card that already stores a Character Bible is edited through it (one undo step, version included).
  const card = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (card && hasStoredBible(card)) {
    usePipelineStore.getState().bibleEdit(nodeId, `Edited ${characterLine(card).split(' — ')[0] || 'character'}`, (b) => applyLegacyPatch(b, patch));
    return;
  }
  usePipelineStore.getState().retypeNode(nodeId, patch);
  syncCharacterVersion(nodeId);
}

/** Upload picked/dropped picture files and add them as references (first one = main picture if none yet). */
export async function addCharacterPictures(nodeId: string, files: File[]): Promise<number> {
  const pics = files.filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp|tiff?|heic)$/i.test(f.name));
  if (!pics.length) return 0;
  const projectId = usePipelineStore.getState().currentProjectId ?? undefined;
  const urls: string[] = [];
  const failed: string[] = [];
  for (const f of pics) {
    try { urls.push((await uploadPicture(f, projectId)).url); } catch (e) { failed.push((e as Error).message); }
  }
  const node = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (!node) return 0;
  const before = characterRefs(node.params);
  const next = [...before, ...urls.filter((u) => !before.includes(u))].slice(0, CHARACTER_REFS_MAX);
  if (next.length !== before.length) writeCharacter(nodeId, { refs: next });
  if (failed.length || before.length + urls.length > CHARACTER_REFS_MAX) {
    useToastStore.getState().addToast({
      type: 'warning', title: 'Some pictures were not added', duration: 5000,
      message: [...failed, before.length + urls.length > CHARACTER_REFS_MAX ? `A character keeps at most ${CHARACTER_REFS_MAX} pictures.` : ''].filter(Boolean).join(' · '),
    });
  }
  return next.length - before.length;
}

const LOOK: { id: string; label: string; area?: boolean; placeholder: string }[] = [
  { id: 'name', label: 'Name', placeholder: 'Nia' },
  { id: 'gender', label: 'Who (optional)', placeholder: 'young woman' },
  { id: 'appearance', label: 'Look', area: true, placeholder: 'Short black bob, round glasses, freckles…' },
  { id: 'wardrobe', label: 'Wearing', area: true, placeholder: 'red scarf, yellow raincoat' },
];
const BIBLE: { id: string; label: string }[] = [
  { id: 'role', label: 'Role' }, { id: 'age', label: 'Age' }, { id: 'personality', label: 'Personality' },
  { id: 'want', label: 'Want' }, { id: 'need', label: 'Need' }, { id: 'arc', label: 'Arc' },
  { id: 'voiceStyle', label: 'Voice' }, { id: 'accent', label: 'Accent / speech' },
];

export function CharacterPanel({ node }: NodePanelProps) {
  const refs = characterRefs(node.params);
  const line = characterLine(node);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const val = (id: string) => (node.params[id] === undefined || node.params[id] === null ? '' : String(node.params[id]));

  const add = async (files: File[]) => {
    setBusy(true);
    try { await addCharacterPictures(node.id, files); } finally { setBusy(false); }
  };
  const setRefs = (next: string[]) => writeCharacter(node.id, { refs: next });

  return (
    <div className={styles.panel} data-character-panel={node.id}>
      <section className={styles.block}>
        <h4 className={styles.blockTitle}>Sent to Generate</h4>
        {LOOK.map((f) => (
          <label key={f.id} className={styles.charField}>
            <span>{f.label}</span>
            {f.area ? (
              <textarea className={wf.textarea} rows={2} value={val(f.id)} placeholder={f.placeholder} data-character-field={f.id}
                onChange={(e) => writeCharacter(node.id, { [f.id]: e.target.value })} />
            ) : (
              <input className={wf.input} value={val(f.id)} placeholder={f.placeholder} data-character-field={f.id}
                onChange={(e) => writeCharacter(node.id, { [f.id]: e.target.value })} />
            )}
          </label>
        ))}
        <p className={styles.muted} data-character-line>
          {line ? <>Prompt line: <b className={styles.charLine}>{line}</b></> : 'Give the character a name and a look.'}
        </p>
      </section>

      <section className={`${styles.block} ${over ? styles.charDropOver : ''}`} data-character-refs={refs.length}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
        <h4 className={styles.blockTitle}>Pictures <span className={styles.badge}>{refs.length} ref{refs.length === 1 ? '' : 's'}</span></h4>
        <p className={styles.muted}>Model sheet, turnaround, face close-ups. The main picture (★) goes to Generate with the name and look.</p>
        {refs.length > 0 && (
          <ul className={styles.charRefs}>
            {refs.map((url, i) => (
              <li key={url} className={styles.charRef} data-character-ref={i}>
                <img src={url} alt="" draggable={false} />
                {i === 0 ? <span className={styles.charMain} title="Main picture — sent to Generate"><Star size={10} /> Main</span> : (
                  <button type="button" className={styles.charRefBtn} title="Make this the main picture" aria-label={`Make picture ${i + 1} the main picture`}
                    onClick={() => setRefs([url, ...refs.filter((u) => u !== url)])}><Star size={11} /></button>
                )}
                <button type="button" className={`${styles.charRefBtn} ${styles.charRefDel}`} aria-label={`Remove picture ${i + 1}`} title="Remove"
                  onClick={() => setRefs(refs.filter((u) => u !== url))}><X size={11} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className={styles.row}>
          <button type="button" className={wf.tbtn} disabled={busy || refs.length >= CHARACTER_REFS_MAX} onClick={() => fileRef.current?.click()} data-character-pick>
            <ImagePlus size={13} /> {busy ? 'Adding…' : refs.length ? 'Add pictures…' : 'Pictures…'}
          </button>
          <span className={styles.muted}>or drop picture files here</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden data-character-input
          onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void add(files); }} />
      </section>

      <details className={styles.block}>
        <summary className={styles.blockTitle}>Bible notes (not sent to Generate)</summary>
        {BIBLE.map((f) => (
          <label key={f.id} className={styles.charField}>
            <span>{f.label}</span>
            <input className={wf.input} value={val(f.id)} data-character-field={f.id}
              onChange={(e) => usePipelineStore.getState().setParam(node.id, f.id, f.id === 'age' ? Number(e.target.value) || 0 : e.target.value)} />
          </label>
        ))}
      </details>
    </div>
  );
}

/** Card face: avatar (main picture) + name + "N refs" + the look. A character with no version gets one (insert). */
export function CharacterCard({ node }: { node: PipelineNode; active?: NodeVariant }) {
  const refs = characterRefs(node.params);
  const line = characterLine(node);
  const name = typeof node.params.name === 'string' && node.params.name.trim() ? node.params.name.trim() : '';
  const look = name && line.startsWith(name) ? line.slice(name.length).replace(/^\s*—\s*/, '') : line;
  const [over, setOver] = useState(false);
  // A Character inserted from a workflow / starter carries params but no version: make it, so Generate sees it.
  useEffect(() => {
    if (node.variants.length === 0 && characterVersion(node)) syncCharacterVersion(node.id);
  }, [node]);
  return (
    <div className={`${styles.charFace} ${over ? styles.charDropOver : ''}`} data-character-card={refs.length}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); setOver(false); void addCharacterPictures(node.id, [...e.dataTransfer.files]); }}>
      <div className={styles.charAvatar}>
        {refs[0] ? <img src={refs[0]} alt="" draggable={false} /> : <ImagePlus size={20} aria-hidden />}
      </div>
      <div className={styles.charInfo}>
        <strong className={styles.charName}>{name || 'Unnamed character'}</strong>
        <span className={styles.charRefsChip} data-character-refs-chip>{refs.length ? `${refs.length} ref${refs.length === 1 ? '' : 's'}` : 'no pictures yet — drop a model sheet'}</span>
        {look && <span className={styles.charLook}>{look}</span>}
      </div>
    </div>
  );
}

registerNodePanel(CHARACTER_TYPE, { Panel: CharacterPanel, replaceForm: true, ownsRun: true, Card: CharacterCard });
