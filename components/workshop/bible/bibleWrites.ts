// R14 lane BIBLE-PANEL — the panel's writes. Every write goes through the CONTRACT §3 store actions (`bibleEdit`,
// `addRefsToBible`, `addVoiceToBible`, `approveHeroMaster`) = one undo step each, with its own history label.
import { NODE_H, NODE_W, nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { freeSpot } from '@/lib/pipeline/placement';
import { findPort } from '@/lib/pipeline/nodePorts';
import { useToastStore } from '@/stores/toastStore';
import { bibleOf, staleRefIds, type CharacterBible, type NewRef, type NewVoice } from '@/lib/bible';
import { announce } from '../flow/canvasAnnouncer';
import { usableCanvasRect } from '../flow/useViewGlide';
import type { SkippedFile } from '@/lib/import/importKinds';
import { addImportedPictures, pickInto, uploadFile, uploadImportPicture, type ImportedMasterPicture } from '../nodePanels/importFlow';
import { autoTitleFor, isAutoTitle, nodeKindFor } from '@/lib/import/importKinds';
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

// ── R15 CH-5: avatar click → pictures through a NEW Import wired into References ─────────────────────────────────
// Order: the system picker opens on the click; the chosen pictures are uploaded first, then ONE synchronous write
// creates the Import card (kind picture), wires its `out` to the Character's `refs`, and adds the pictures — one undo
// step (the store groups writes within 160 ms), and bibleSync turns the wired pictures into references in the same
// tick. A cancelled picker or failed uploads leave no empty card behind. An Import already wired into `refs` is
// reused instead (its pictures arrive through the same wire).

/** The Import already wired into this Character's References (first one), if any. */
export function wiredRefsImport(characterId: string): string | undefined {
  const s = store();
  return s.edges.find((e) => e.to === characterId && e.toPort === 'refs' && s.nodes.some((n) => n.id === e.from && n.type === 'import'))?.from;
}

type Box = { x: number; y: number; w: number; h: number };
const insideBox = (b: Box, v: Box) => b.x >= v.x && b.y >= v.y && b.x + b.w <= v.x + v.w && b.y + b.h <= v.y + v.h;

/**
 * Pure (R15 FIX ADV-11): where the avatar's new Import lands — left of the Character (wire flows left → right), else
 * below it, else right of it: the first free spot that is wholly inside `view` (the visible canvas, scene px). With no
 * visible room (or no view): the left spot, as before.
 */
export function refsImportSpot(character: Box, size: { w: number; h: number }, taken: Box[], view: Box | null): { x: number; y: number } {
  const gapX = 72;
  const cands: { at: { x: number; y: number }; dir: 1 | -1 }[] = [
    { at: { x: character.x - (size.w + gapX), y: character.y }, dir: -1 },
    { at: { x: character.x, y: character.y + character.h + 32 }, dir: 1 },
    { at: { x: character.x + character.w + gapX, y: character.y }, dir: 1 },
  ];
  const others = taken.filter((t) => !(t.x === character.x && t.y === character.y));
  const spots = cands.map((c) => freeSpot(c.at, size, [...others, character], c.dir));
  if (view) {
    const pad = 12;
    const inner = { x: view.x + pad, y: view.y + pad, w: view.w - pad * 2, h: view.h - pad * 2 };
    const hit = spots.find((s) => insideBox({ ...s, ...size }, inner));
    if (hit) return hit;
  }
  return spots[0];
}

/** The canvas the user sees, in scene px: the canvas minus the docked inspector / Film dock AND any panel drawn over
 *  its left edge (the Explorer). null outside the browser. */
function visibleSceneBox(): Box | null {
  if (typeof document === 'undefined') return null;
  const root = document.querySelector<HTMLElement>('[aria-roledescription="canvas"]');
  if (!root) return null;
  const r = root.getBoundingClientRect();
  const u = usableCanvasRect(root);
  let left = u.left;
  const midY = (u.top + u.bottom) / 2;
  for (let x = u.left + 2; x < u.right - 40; x += 20) {
    const hit = document.elementFromPoint(x, midY);
    if (!hit || root.contains(hit)) { left = x - 2; break; }
  }
  const { viewport: vp } = store();
  const z = vp.zoom || 1;
  return { x: (left - r.left - vp.x) / z, y: (u.top - r.top - vp.y) / z, w: (u.right - left) / z, h: (u.bottom - u.top) / z };
}

/** Create the wired Import with these uploaded pictures — ONE store tick. Returns the new Import id.
 *  The pictures go in BEFORE the wire: bibleSync turns a wired Import into references in variant order when the wire
 *  lands; wiring first would append one reference per added version, in reverse file order. */
export function spawnRefsImport(characterId: string, pictures: (ImportedMasterPicture & { path?: string })[]): string | null {
  if (!pictures.length) return null;
  const s = store();
  const character = s.nodes.find((n) => n.id === characterId);
  if (!character) return null;
  const prevSelected = s.selectedId;
  // Left of the Character, on a free spot (same rule as a wire dropped from an input port) — R15 FIX ADV-11: inside the
  // part of the canvas the user sees (else below, else right of it), never under the Explorer / inspector.
  const from = nodePosition(character);
  const taken = s.nodes.map((n) => ({ ...nodePosition(n), w: n.width ?? NODE_W, h: n.height ?? NODE_H }));
  const at = refsImportSpot({ ...from, w: character.width ?? NODE_W, h: character.height ?? NODE_H }, { w: NODE_W, h: NODE_H }, taken, visibleSceneBox());
  const added = s.addNode('import', { at });
  if (!added) return null;
  const id = added.id;
  addImportedPictures(id, pictures);
  const filled = store().nodes.find((n) => n.id === id);
  if (filled) {
    const title = autoTitleFor('picture', filled.variants);
    store().renameNode(id, title);
    store().retypeNode(id, { kind: nodeKindFor('picture', filled.variants.length), autoTitle: title });
  }
  const out = findPort(store().nodes.find((n) => n.id === id), 'out', 'out');
  const into = findPort(store().nodes.find((n) => n.id === characterId), 'refs', 'in');
  store().startEdge(id, 'out', out?.type ?? 'image-set', 'out');
  const wired = store().completeEdge(characterId, 'refs', into?.type ?? 'image-set', 'in');
  if (!wired) { store().cancelEdge(); store().removeNode(id); return null; }
  // Keep the Character in the inspector (the user was working on it; the new references show there).
  if (prevSelected === characterId) store().select(characterId);
  // R15 CH-5: the import + wire + pictures are one undo step — name it for the History list.
  store().labelLastEdit(`Added ${pictures.length} picture${pictures.length === 1 ? '' : 's'} to ${bibleNameOf(characterId)}`);
  return id;
}

/** Add uploaded pictures to the Import already wired into References (BRK-03) — one labelled undo step. */
export function joinRefsImport(importId: string, characterId: string, pictures: (ImportedMasterPicture & { path?: string })[]): string {
  addImportedPictures(importId, pictures);
  const filled = store().nodes.find((n) => n.id === importId);
  if (filled) {
    // Same rule as removeImported: the count-based kind follows; an automatic title follows, a user title stays.
    const autoTitle = autoTitleFor('picture', filled.variants);
    const kind = nodeKindFor('picture', filled.variants.length);
    const auto = isAutoTitle(filled.title, filled.params);
    if (kind !== filled.params.kind || auto) {
      store().retypeNode(importId, { kind, ...(auto ? { autoTitle } : {}) });
      if (auto) store().renameNode(importId, autoTitle);
    }
  }
  store().labelLastEdit(`Added ${pictures.length} picture${pictures.length === 1 ? '' : 's'} to ${bibleNameOf(characterId)}`);
  return importId;
}

/** Picks still uploading, per Character (the face stays "Adding files…" until the last one lands). */
const inFlight = new Map<string, number>();
/** Is an avatar pick for this Character still uploading? */
export const refsPickInFlight = (characterId: string) => (inFlight.get(characterId) ?? 0) > 0;

let picker: HTMLInputElement | null = null;
let pickerFor: string | null = null;
const onPicked = new Set<(nodeId: string, busy: boolean) => void>();
/** Card faces listen to show "Adding files…" while the picked pictures upload. */
export function subscribeRefsPick(l: (nodeId: string, busy: boolean) => void): () => void { onPicked.add(l); return () => { onPicked.delete(l); }; }

/** Upload the picked files and create the wired Import (see above). Exported for tests (injectable upload). */
export async function addPicturesThroughImport(characterId: string, files: File[],
  upload: (f: File, projectId?: string) => Promise<ImportedMasterPicture> = uploadImportPicture): Promise<{ importId: string | null; added: number; rejected: SkippedFile[] }> {
  const sorted = sortBibleDrop(files);
  const rejected: SkippedFile[] = [...sorted.rejected, ...sorted.audio.map((f) => ({ name: f.name, reason: 'not a picture — drop voice samples on the card' }))];
  const projectId = store().currentProjectId ?? undefined;
  const pics: ImportedMasterPicture[] = [];
  const nameAtPick = bibleNameOf(characterId);
  inFlight.set(characterId, (inFlight.get(characterId) ?? 0) + 1);
  onPicked.forEach((l) => l(characterId, true));
  try {
    const done = await Promise.all(sorted.pictures.map(async (f) => {
      try { return await upload(f, projectId); } catch { rejected.push({ name: f.name, reason: 'upload failed' }); return null; }
    }));
    done.forEach((p) => { if (p) pics.push(p); });
  } finally {
    const left = (inFlight.get(characterId) ?? 1) - 1;
    if (left > 0) inFlight.set(characterId, left); else inFlight.delete(characterId);
    // A second pick still uploading keeps "Adding files…" on the face.
    if (left <= 0) onPicked.forEach((l) => l(characterId, false));
  }
  const before = store().nodes.find((n) => n.id === characterId);
  // R15 FIX BRK-09: the Character was deleted while the pictures uploaded — no card to wire them to. The files stay in
  // the project's library (they are owned by the project, listed in the Explorer); SAY so, never drop them silently.
  if (!before) {
    if (pics.length) {
      useToastStore.getState().addToast({
        type: 'warning', duration: 9000,
        title: `${nameAtPick} was deleted while the pictures uploaded`,
        message: `${plural(pics.length, 'picture')} kept in the project's library (Explorer). Drop them on a Character to use them.`,
      });
    }
    return { importId: null, added: 0, rejected };
  }
  const refsBefore = bibleOf(before).refs.length;
  // R15 FIX BRK-03: a second avatar pick made while the first was uploading joins the Import the first one wired
  // (one Import card, one wire) instead of spawning a second Import.
  const joined = pics.length ? wiredRefsImport(characterId) : undefined;
  const importId = joined ? joinRefsImport(joined, characterId, pics) : spawnRefsImport(characterId, pics);
  const after = store().nodes.find((n) => n.id === characterId);
  const added = after ? bibleOf(after).refs.length - refsBefore : 0;
  if (rejected.length) {
    useToastStore.getState().addToast({ type: 'warning', duration: 8000, title: `${plural(rejected.length, 'file')} not added`, message: rejectedText(rejected) });
  } else if (added) {
    announce(`Added ${plural(added, 'picture')} to ${bibleNameOf(characterId)} through a new Import card.`);
  }
  return { importId, added, rejected };
}

/** Avatar click: reuse the wired Import's picker, else open ours (call from the click itself — user activation). */
export function pickRefsThroughImport(characterId: string): void {
  const existing = wiredRefsImport(characterId);
  if (existing) { pickInto(existing, 'files'); return; }
  if (typeof document === 'undefined') return;
  if (!picker?.isConnected) {
    picker = document.createElement('input');
    picker.type = 'file';
    picker.multiple = true;
    picker.accept = 'image/*,.heic,.heif,.tif,.tiff,.avif';
    picker.tabIndex = -1;
    picker.setAttribute('aria-hidden', 'true');
    picker.dataset.bibleRefsInput = '1';
    // Visually hidden, not display:none — Safari refuses click() on undisplayed file inputs.
    Object.assign(picker.style, { position: 'fixed', left: '-10000px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
    picker.addEventListener('change', () => {
      const id = pickerFor;
      pickerFor = null;
      const files = Array.from(picker?.files ?? []);
      if (picker) picker.value = '';
      if (id && files.length) void addPicturesThroughImport(id, files);
    });
    document.body.appendChild(picker);
  }
  pickerFor = characterId;
  picker.value = '';
  picker.click();
}
