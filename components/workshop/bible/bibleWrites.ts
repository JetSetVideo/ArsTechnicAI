// R14 lane BIBLE-PANEL — the panel's writes. Every write goes through the CONTRACT §3 store actions (`bibleEdit`,
// `addRefsToBible`, `addVoiceToBible`, `approveHeroMaster`) = one undo step each, with its own history label.
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { bibleOf, staleRefIds, type CharacterBible, type NewRef, type NewVoice } from '@/lib/bible';
import { announce } from '../flow/canvasAnnouncer';
import type { SkippedFile } from '@/lib/import/importKinds';
import { uploadFile, uploadImportPicture } from '../nodePanels/importFlow';
import { dropLabel, plural, rejectedText, sortBibleDrop } from './bibleModel';

const store = () => usePipelineStore.getState();

/** The character's name for labels ("Mara Voss", else the card title). */
export function bibleNameOf(nodeId: string): string {
  const node = store().nodes.find((n) => n.id === nodeId);
  return node ? bibleOf(node).name.trim() || node.title || 'character' : 'character';
}

/** One labelled bible edit (false = nothing changed, no undo step). */
export function editBible(nodeId: string, label: string | ((name: string) => string), fn: (b: CharacterBible) => CharacterBible): boolean {
  return store().bibleEdit(nodeId, typeof label === 'function' ? label(bibleNameOf(nodeId)) : label, fn);
}

/** Approve a hero master and SAY it (A11Y-06): "a.png is now the hero master of Mara — 2 boards stale (7 pictures)". */
export function approveHero(nodeId: string, refId: string): boolean {
  const ok = store().approveHeroMaster(nodeId, refId);
  const node = store().nodes.find((n) => n.id === nodeId);
  if (!ok || !node) return ok;
  const b = bibleOf(node);
  const ref = b.refs.find((r) => r.id === refId);
  const stale = b.refs.filter((r) => staleRefIds(b).includes(r.id));
  const boards = new Set(stale.map((r) => r.board ?? 'other')).size;
  const file = ref?.name || decodeURIComponent(ref?.url.split('/').pop() || 'picture');
  announce(`${file} is now the hero master of ${bibleNameOf(nodeId)}${stale.length ? ` — ${plural(boards, 'board')} stale (${plural(stale.length, 'picture')})` : ''}.`);
  return ok;
}

export interface DropOutcome { pictures: number; voices: number; rejected: SkippedFile[] }

/**
 * Drop / pick on the bible: pictures → references, audio → voice samples (uploaded to the library), everything else
 * named in a toast. ONE `addRefsToBible` + ONE `addVoiceToBible` call per drop, same label (merged undo step).
 */
export async function dropOnBible(nodeId: string, files: File[]): Promise<DropOutcome> {
  const sorted = sortBibleDrop(files);
  const projectId = store().currentProjectId ?? undefined;
  const rejected: SkippedFile[] = [...sorted.rejected];
  const refs: NewRef[] = [];
  const voices: NewVoice[] = [];
  await Promise.all([
    ...sorted.pictures.map(async (f) => {
      try {
        const pic = await uploadImportPicture(f, projectId);
        refs.push({ url: pic.url, source: 'import', name: f.name, width: pic.width, height: pic.height });
      } catch { rejected.push({ name: f.name, reason: 'upload failed' }); }
    }),
    ...sorted.audio.map(async (f) => {
      try {
        const a = await uploadFile(f, projectId);
        voices.push({ url: a.url, label: f.name, durationSec: a.durationSec, format: a.format });
      } catch { rejected.push({ name: f.name, reason: 'upload failed' }); }
    }),
  ]);
  // Keep the drop's own order (uploads finish in any order).
  const order = (name?: string) => files.findIndex((f) => f.name === name);
  refs.sort((a, b) => order(a.name) - order(b.name));
  voices.sort((a, b) => order(a.label) - order(b.label));

  // BRK-16: the history label counts what is NEW (pictures / samples already in the bible are not "added").
  const node = store().nodes.find((n) => n.id === nodeId);
  const have = node ? bibleOf(node) : undefined;
  const newRefs = refs.filter((r) => !have?.refs.some((x) => x.url === r.url)).length;
  const newVoices = voices.filter((v) => !have?.voice.samples.some((x) => x.url === v.url)).length;
  const label = dropLabel(bibleNameOf(nodeId), newRefs, newVoices);
  const pictures = refs.length ? store().addRefsToBible(nodeId, refs, label) : 0;
  let added = 0;
  if (voices.length) {
    const out = store().addVoiceToBible(nodeId, voices, label);
    added = out.added;
    for (const name of out.refused) rejected.push({ name, reason: 'over the 5-sample limit' });
  }
  const duplicates = refs.length - pictures;
  const done = [pictures ? plural(pictures, 'picture') : '', added ? plural(added, 'voice sample') : ''].filter(Boolean).join(' and ');
  if (rejected.length || duplicates) {
    useToastStore.getState().addToast({
      type: 'warning', duration: 8000,
      title: `${done ? `Added ${done}. ` : ''}${plural(rejected.length + duplicates, 'file')} not added`,
      message: [rejectedText(rejected), duplicates ? `${plural(duplicates, 'picture')} already in the bible` : ''].filter(Boolean).join(' · '),
    });
  } else if (done) {
    useToastStore.getState().addToast({ type: 'success', duration: 3500, title: `Added ${done} to ${bibleNameOf(nodeId)}`, message: 'Pictures are references, audio files are voice samples.' });
  }
  return { pictures, voices: added, rejected };
}
