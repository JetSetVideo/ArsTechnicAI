// ─────────────────────────────────────────────────────────────────────────────
// W10 Import — the client flow behind the Import node (lane `import`). Shared by the inspector panel and the card
// face (ImportNodePanel.tsx):
//
//   pickInto(nodeId, 'files' | 'folder')   — from a click: opens the system picker (any kind, mixed OK)
//   importInto(nodeId, files)              — files → uploads → versions; one Import per kind, grouped
//   filesFromDrop(dataTransfer)            — dropped files AND folders (walked recursively)
//   removeImported(nodeId, variantId)      — remove one file; the node's kind follows what is left
//
// Pictures use the shared picture route (/api/import/picture) with the master kept (`x-ars-master: 1`): the version
// image is the ≤2048-px working copy, `meta.masterUrl` the original bytes, `meta.modelUrl` what Generate sends. Everything else goes through POST /api/import/file.
// The original files are never modified: imports are copies in the library (public/generated).
// ─────────────────────────────────────────────────────────────────────────────

import { usePipelineStore, IMPORT_VARIANT_CAP } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { useToastStore } from '@/stores/toastStore';
import type { ImportedPicture } from '../import/ImportPictures';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { freeSpot, type Box } from '@/lib/pipeline/placement';
import {
  autoTitleFor, fileKindOf, isAutoTitle, nodeKindFor, planImport, skippedLine,
  type FileKind, type SkippedFile,
} from '@/lib/import/importKinds';
import type { PipelineNode } from '@/types/pipeline';

/** A picked or dropped file with the path it had inside its folder. */
export interface PickedFile {
  file: File;
  name: string;
  type: string;
  size: number;
  webkitRelativePath: string;
}

export function asPicked(file: File, path?: string): PickedFile {
  const rel = path ?? (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
  return { file, name: file.name, type: file.type, size: file.size, webkitRelativePath: rel };
}

/** What /api/import/file answers. */
export interface ImportedFile {
  url: string; name: string; kind: FileKind; format: string; bytes: number;
  text?: string; textStatus?: 'read' | 'unread'; chars?: number; pages?: number; rows?: number; truncated?: boolean;
  durationSec?: number; width?: number; height?: number; poster?: string;
}

export async function uploadFile(file: File, projectId?: string): Promise<ImportedFile> {
  const resp = await fetch('/api/import/file', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-ars-name': encodeURIComponent(file.name),
      ...(projectId ? { 'x-ars-project': projectId } : {}),
    },
    body: file,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `${file.name}: import failed (${resp.status})`);
  return data as ImportedFile;
}

/** /api/import/picture with the master kept (fidelity lane): the working copy + the original bytes + the model copy. */
export interface ImportedMasterPicture extends ImportedPicture {
  masterUrl?: string; masterBytes?: number; masterFormat?: string;
  modelUrl?: string; modelWidth?: number; modelHeight?: number; modelBytes?: number;
}

export async function uploadImportPicture(file: File, projectId?: string): Promise<ImportedMasterPicture> {
  const resp = await fetch('/api/import/picture', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-ars-name': encodeURIComponent(file.name),
      // Keep the original bytes as the master (Generate is sent the original, up to the model's max size).
      'x-ars-master': '1',
      ...(projectId ? { 'x-ars-project': projectId } : {}),
    },
    body: file,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `${file.name}: import failed (${resp.status})`);
  return data as ImportedMasterPicture;
}

/** Version meta of an imported picture: the working copy's size + bytes, and the master's (shown honestly on the card). */
export function pictureVariantMeta(pic: ImportedMasterPicture & { path?: string }): Record<string, unknown> {
  const meta: Record<string, unknown> = {
    imported: true, name: pic.name, path: pic.path, width: pic.width, height: pic.height, bytes: pic.bytes,
    originalWidth: pic.originalWidth, originalHeight: pic.originalHeight, sourceKind: 'file',
  };
  for (const k of ['masterUrl', 'masterBytes', 'masterFormat', 'modelUrl', 'modelWidth', 'modelHeight', 'modelBytes'] as const) {
    if (pic[k] !== undefined) meta[k] = pic[k];
  }
  return meta;
}

/** Add pictures to an Import; the first one in folder order ends up in front (addVariant puts each new one first). */
export function addImportedPictures(nodeId: string, pictures: (ImportedMasterPicture & { path?: string })[]): void {
  const store = usePipelineStore.getState();
  for (const pic of [...pictures].reverse()) {
    store.addVariant(nodeId, { label: pic.name, image: pic.url, meta: pictureVariantMeta(pic) });
  }
  if (pictures[0]) store.setParam(nodeId, 'file', pictures[0].url);
}

// ── Progress (card + panel read it) ─────────────────────────────────────────

export interface ImportProgress { done: number; total: number }
const progress = new Map<string, ImportProgress>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function subscribeProgress(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }
export function progressOf(nodeId: string): ImportProgress | undefined { return progress.get(nodeId); }

// ── Picker (hidden inputs created once, outside React: card and panel share them) ──

let filesInput: HTMLInputElement | null = null;
let folderInput: HTMLInputElement | null = null;
let pendingNodeId: string | null = null;

function ensureInputs(): void {
  if (typeof document === 'undefined') return;
  if (filesInput?.isConnected && folderInput?.isConnected) return;
  const make = (mode: 'files' | 'folder') => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    input.dataset.importInput = `any-${mode}`;
    if (mode === 'folder') { input.setAttribute('webkitdirectory', ''); input.setAttribute('directory', ''); }
    // Visually hidden, not display:none — Safari refuses click() on undisplayed file inputs.
    Object.assign(input.style, { position: 'fixed', left: '-10000px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
    input.addEventListener('change', () => {
      const nodeId = pendingNodeId;
      pendingNodeId = null;
      const files = Array.from(input.files ?? []).map((f) => asPicked(f));
      input.value = '';
      if (nodeId && files.length) void importInto(nodeId, files, { folder: mode === 'folder' });
    });
    document.body.appendChild(input);
    return input;
  };
  filesInput = make('files');
  folderInput = make('folder');
}

/** Open the system picker for this node (call from a click). */
export function pickInto(nodeId: string, mode: 'files' | 'folder' = 'files'): void {
  ensureInputs();
  pendingNodeId = nodeId;
  const input = mode === 'folder' ? folderInput : filesInput;
  if (!input) return;
  input.value = '';
  input.click();
}

// ── Drop: files and whole folders ───────────────────────────────────────────

interface FsEntry { isFile: boolean; isDirectory: boolean; name: string; fullPath: string }
interface FsFileEntry extends FsEntry { file(ok: (f: File) => void, err: (e: unknown) => void): void }
interface FsDirEntry extends FsEntry { createReader(): { readEntries(ok: (e: FsEntry[]) => void, err: (e: unknown) => void): void } }

async function walk(entry: FsEntry, out: PickedFile[], depth = 0): Promise<void> {
  if (depth > 12 || out.length > 5000) return;
  if (entry.isFile) {
    const file = await new Promise<File | null>((ok) => (entry as FsFileEntry).file(ok, () => ok(null)));
    if (file) out.push(asPicked(file, entry.fullPath.replace(/^\//, '')));
    return;
  }
  if (!entry.isDirectory) return;
  const reader = (entry as FsDirEntry).createReader();
  // readEntries returns batches (100 in Chrome) until an empty one.
  for (;;) {
    const batch = await new Promise<FsEntry[]>((ok) => reader.readEntries(ok, () => ok([])));
    if (!batch.length) break;
    for (const e of batch) await walk(e, out, depth + 1);
  }
}

export async function filesFromDrop(dt: DataTransfer): Promise<{ files: PickedFile[]; folder: boolean }> {
  const items = Array.from(dt.items ?? []).filter((it) => it.kind === 'file');
  const entries: FsEntry[] = [];
  for (const it of items) {
    const entry = (it as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }
  if (entries.length && entries.length === items.length) {
    const out: PickedFile[] = [];
    for (const e of entries) await walk(e, out);
    return { files: out, folder: entries.some((e) => e.isDirectory) };
  }
  return { files: Array.from(dt.files ?? []).map((f) => asPicked(f)), folder: false };
}

/** True when a drag carries files (not an Explorer row or a wire). */
export function dragHasFiles(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types ?? []).includes('Files');
}

// While OS files are dragged over the window, `body[data-file-drag]` lets a picture card's face catch the drop
// (it is click-through the rest of the time, so the card's own picture controls keep working).
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  let depth = 0;
  const clear = () => { depth = 0; delete document.body.dataset.fileDrag; };
  window.addEventListener('dragenter', (e) => { if (dragHasFiles(e.dataTransfer)) { depth += 1; document.body.dataset.fileDrag = ''; } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (depth === 0) clear(); });
  window.addEventListener('drop', clear);
  window.addEventListener('dragend', clear);
}

// ── Import ──────────────────────────────────────────────────────────────────

async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>, tick: () => void): Promise<(R | Error)[]> {
  const out: (R | Error)[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch (err) { out[i] = err instanceof Error ? err : new Error(String(err)); }
      tick();
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** Variant for a non-picture file (contract: document → text; video/audio/3d → meta.url). */
export function fileVariant(f: ImportedFile, path?: string): { label: string; text?: string; meta: Record<string, unknown> } {
  const meta: Record<string, unknown> = {
    imported: true, sourceKind: 'file', kind: f.kind, url: f.url, name: f.name, format: f.format, bytes: f.bytes,
    ...(path ? { path } : {}),
  };
  for (const k of ['textStatus', 'chars', 'pages', 'rows', 'truncated', 'durationSec', 'width', 'height', 'poster'] as const) {
    if (f[k] !== undefined) meta[k] = f[k];
  }
  return { label: f.name, ...(f.kind === 'document' && f.text ? { text: f.text } : {}), meta };
}

/** Spots for new Import cards beside `origin` (free cards only), never on top of another card. */
export function siblingSpots(origin: PipelineNode, others: PipelineNode[], count: number): { x: number; y: number }[] | null {
  if (origin.inLane !== false || origin.x === undefined || origin.y === undefined) return null;
  const size = nodeSize(origin);
  const taken: Box[] = others
    .filter((n) => n.x !== undefined && n.y !== undefined && n.inLane === false)
    .map((n) => { const s = nodeSize(n); return { x: n.x!, y: n.y!, w: s.w, h: s.h }; });
  const spots: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const at = freeSpot({ x: origin.x, y: origin.y + (size.h + 32) * (i + 1) }, size, taken);
    spots.push(at);
    taken.push({ ...at, w: size.w, h: size.h });
  }
  return spots;
}

export interface ImportResult { nodeIds: string[]; imported: number; skipped: SkippedFile[]; groupId: string | null }

/**
 * Import a pick into `nodeId`. Files of the kind the node already holds (or the first kind, when empty) land in it;
 * every other kind gets its own new Import card next to it, and the cards are grouped (folder name or
 * "Imported files"). Each node's `params.kind` is set with `retypeNode` (wires that no longer fit are dropped).
 */
export async function importInto(nodeId: string, files: PickedFile[], opts: { folder?: boolean } = {}): Promise<ImportResult> {
  const store = () => usePipelineStore.getState();
  const origin = store().nodes.find((n) => n.id === nodeId);
  const empty: ImportResult = { nodeIds: [], imported: 0, skipped: [], groupId: null };
  if (!origin || files.length === 0) return empty;
  const plan = planImport(files);
  const skipped: SkippedFile[] = [...plan.skipped];
  const pickCounts: Partial<Record<FileKind, number>> = {};
  for (const g of plan.groups) pickCounts[g.kind] = g.files.length;
  if (plan.groups.length === 0) {
    store().retypeNode(nodeId, { skipped });
    useToastStore.getState().info('Nothing to import', skippedLine(skipped) || 'No files in this selection.');
    return { ...empty, skipped };
  }

  const held = fileKindOf(origin.params.kind);
  // An EMPTY node takes the first kind even if a wire typed it (it then retypes; misfit wires drop with a toast).
  const mine = plan.groups.find((g) => g.kind === held) ?? (!held || origin.variants.length === 0 ? plan.groups[0] : null);
  const others = plan.groups.filter((g) => g !== mine);
  const projectId = useUserStore.getState().currentProject?.id;
  const folderName = opts.folder ? (files.find((f) => f.webkitRelativePath)?.webkitRelativePath.split('/')[0] || '') : '';

  // Upload everything first (one progress bar on the card that was used), then create nodes: a failed pick leaves
  // no empty cards behind.
  const jobs = plan.groups.flatMap((g) => g.files.map((f) => ({ kind: g.kind, f })));
  let done = 0;
  progress.set(nodeId, { done: 0, total: jobs.length }); emit();
  const results = await pool(jobs, 4, async ({ kind, f }) => (
    kind === 'picture' ? { pic: await uploadImportPicture(f.file, projectId) } : { doc: await uploadFile(f.file, projectId) }
  ), () => { done += 1; progress.set(nodeId, { done, total: jobs.length }); emit(); });
  progress.delete(nodeId); emit();

  const okByKind = new Map<FileKind, { pic?: ImportedMasterPicture; doc?: ImportedFile; path: string }[]>();
  results.forEach((r, i) => {
    const job = jobs[i];
    if (r instanceof Error) { skipped.push({ name: job.f.webkitRelativePath || job.f.name, reason: 'upload failed' }); return; }
    const list = okByKind.get(job.kind) ?? [];
    list.push({ ...r, path: job.f.webkitRelativePath });
    okByKind.set(job.kind, list);
  });

  const targets: { id: string; kind: FileKind }[] = [];
  if (mine && okByKind.has(mine.kind)) targets.push({ id: nodeId, kind: mine.kind });
  const spots = siblingSpots(origin, store().nodes.filter((n) => n.id !== nodeId), others.length);
  others.forEach((g, i) => {
    if (!okByKind.has(g.kind)) return;
    const added = store().addNode('import', spots ? { at: spots[i] } : undefined);
    if (added) targets.push({ id: added.id, kind: g.kind });
  });

  let imported = 0;
  for (const t of targets) {
    const items = okByKind.get(t.kind) ?? [];
    const node = store().nodes.find((n) => n.id === t.id);
    if (!node) continue;
    const room = Math.max(0, IMPORT_VARIANT_CAP - node.variants.length);
    const fit = items.slice(0, room);
    for (const over of items.slice(room)) skipped.push({ name: over.path || over.pic?.name || over.doc?.name || 'file', reason: `node full (${IMPORT_VARIANT_CAP} max)` });
    if (t.kind === 'picture') {
      addImportedPictures(t.id, fit.map((x) => ({ ...x.pic!, path: x.path || undefined })));
    } else {
      // addVariant puts each new version in front: add in reverse so the first file in folder order is shown.
      for (const x of [...fit].reverse()) store().addVariant(t.id, fileVariant(x.doc!, x.path || undefined));
    }
    imported += fit.length;
    const after = store().nodes.find((n) => n.id === t.id)!;
    const kind = nodeKindFor(t.kind, after.variants.length);
    const title = autoTitleFor(t.kind, after.variants);
    const isOrigin = t.id === nodeId;
    const keepTitle = !isAutoTitle(after.title, after.params);
    // Rename first: the retype toast ("1 link removed — <title> changed what it sends") then names the file.
    if (!keepTitle) store().renameNode(t.id, title);
    store().retypeNode(t.id, {
      kind,
      autoTitle: keepTitle ? after.params.autoTitle : title,
      pick: pickCounts,
      skipped: isOrigin ? skipped : [],
    });
  }
  // Skipped files are reported on the card the user used, even when none of its own kind arrived.
  if (!targets.some((t) => t.id === nodeId)) store().retypeNode(nodeId, { skipped, pick: pickCounts });

  let groupId: string | null = null;
  if (targets.length > 1) {
    groupId = store().groupNodes(targets.map((t) => t.id), folderName || 'Imported files');
    // A compact grid keeps 3–5 kind cards on screen instead of a tall column.
    if (groupId && targets.length > 2) store().setGroupLayout(groupId, 'grid');
  }
  store().select(nodeId);
  if (skipped.some((s) => s.reason === 'upload failed')) {
    useToastStore.getState().error('Some files did not import', skippedLine(skipped.filter((s) => s.reason === 'upload failed')));
  }
  return { nodeIds: targets.map((t) => t.id), imported, skipped, groupId };
}

/** Remove one imported file; the node's kind follows what is left (pictures → picture → nothing). */
export function removeImported(nodeId: string, variantId: string): void {
  const s = usePipelineStore.getState();
  s.removeVariant(nodeId, variantId);
  const node = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const fk = fileKindOf(node.params.kind);
  if (!fk) return;
  const next = node.variants.length ? nodeKindFor(fk, node.variants.length) : '';
  const autoTitle = node.variants.length ? autoTitleFor(fk, node.variants) : 'Import';
  const auto = isAutoTitle(node.title, node.params);
  if (next !== node.params.kind || auto) {
    s.retypeNode(nodeId, { kind: next, ...(auto ? { autoTitle } : {}) });
    if (auto) s.renameNode(nodeId, autoTitle);
  }
}
