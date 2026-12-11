// ─────────────────────────────────────────────────────────────────────────────
// Import nodes (Import Image, Import References): choose pictures or a whole
// folder, tick the ones you want, and they land in the node as its pictures.
//
//   requestImport(nodeId, 'files' | 'folder')  — call from a click: opens the
//                                               system picker (hidden inputs)
//   <ImportPicturesHost/>                      — mounted once by WorkshopFlow
//   <ImportPanel node/>                        — the inspector body of an import node
//
// Pictures are stored as files (/api/import/picture → /generated/imp-….webp), so
// a folder does not bloat the project file; generators read them back as data URLs.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FolderOpen, Images, Loader2, Trash2, X } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore, IMPORT_VARIANT_CAP } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import wf from '../WorkshopFlow.module.css';
import styles from './ImportPictures.module.css';

export const IMPORT_PICTURE_TYPES = new Set(['image-import', 'moodboard-import']);
export const isImportPictureNode = (type: string) => IMPORT_PICTURE_TYPES.has(type);

const PICTURE_EXT = /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|heic|heif)$/i;
export function isPictureFile(file: File): boolean {
  if (file.name.startsWith('.')) return false;
  return file.type.startsWith('image/') || PICTURE_EXT.test(file.name);
}

/** Uppercase format token for an imported asset (JPG, PNG, WEBP…). */
export function assetFormatLabel(name?: string | null, imageUrl?: string | null): string | null {
  const fromName = String(name || '').match(/\.([a-z0-9]+)(?:\?|#|$)/i);
  if (fromName) {
    const ext = fromName[1].toLowerCase();
    return ext === 'jpeg' ? 'JPG' : ext.toUpperCase();
  }
  const data = String(imageUrl || '').match(/^data:image\/([a-z0-9+.-]+)/i);
  if (data) {
    const kind = data[1].toLowerCase().replace('jpeg', 'jpg');
    return kind.toUpperCase();
  }
  const path = String(imageUrl || '').match(/\.([a-z0-9]+)(?:\?|#|$)/i);
  if (path) {
    const ext = path[1].toLowerCase();
    return ext === 'jpeg' ? 'JPG' : ext.toUpperCase();
  }
  return null;
}

/** Folder order: path, then natural number order (IMG_2 before IMG_10). */
export function sortPictureFiles(files: File[]): File[] {
  const key = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
  return [...files].sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true, sensitivity: 'base' }));
}

export interface ImportedPicture {
  url: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
  originalWidth?: number;
  originalHeight?: number;
}

export async function uploadPicture(file: File, projectId?: string): Promise<ImportedPicture> {
  const resp = await fetch('/api/import/picture', {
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
  return data as ImportedPicture;
}

/** Add pictures to a node; the first one in folder order ends up shown on the card. */
export function addPicturesToNode(nodeId: string, pictures: (ImportedPicture & { path?: string })[]): void {
  const store = usePipelineStore.getState();
  for (const pic of [...pictures].reverse()) {
    store.addVariant(nodeId, {
      label: pic.name,
      image: pic.url,
      meta: {
        imported: true, name: pic.name, path: pic.path, width: pic.width, height: pic.height, bytes: pic.bytes,
        originalWidth: pic.originalWidth, originalHeight: pic.originalHeight, sourceKind: 'file',
      },
    });
  }
  const first = pictures[0];
  if (first) {
    store.setParam(nodeId, 'file', first.url);
    const node = store.nodes.find((n) => n.id === nodeId);
    // Stamp the catalog Import title with the active asset extension (e.g. Import .png).
    if (node && isImportPictureNode(node.type)) {
      const format = assetFormatLabel(first.name, first.url);
      if (format && (!node.title || /^Import(\s|\.|$)/i.test(node.title) || node.title === 'Import Image' || node.title === 'Import References')) {
        store.renameNode(nodeId, `Import .${format.toLowerCase()}`);
      }
    }
  }
}

// ── Picker bridge: the card / inspector call requestImport from a click ─────

type Kind = 'files' | 'folder';
let filesInput: HTMLInputElement | null = null;
let folderInput: HTMLInputElement | null = null;
let pendingNodeId: string | null = null;

export function requestImport(nodeId: string, kind: Kind = 'files'): void {
  pendingNodeId = nodeId;
  const input = kind === 'folder' ? folderInput : filesInput;
  if (!input) return;
  input.value = '';
  input.click();
}

const OFFSCREEN: React.CSSProperties = { position: 'fixed', left: -10000, top: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none' };

interface Batch {
  nodeId: string;
  files: File[];
  folder?: string;
}

export const ImportPicturesHost: React.FC = () => {
  const [batch, setBatch] = useState<Batch | null>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    filesInput = filesRef.current;
    folderInput = folderRef.current;
    // webkitdirectory is not in React's input attribute types.
    folderRef.current?.setAttribute('webkitdirectory', '');
    folderRef.current?.setAttribute('directory', '');
    return () => { filesInput = null; folderInput = null; };
  }, []);

  const onPicked = (fromFolder: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const nodeId = pendingNodeId;
    pendingNodeId = null;
    const all = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!nodeId) return;
    const files = sortPictureFiles(all.filter(isPictureFile));
    if (files.length === 0) {
      if (all.length > 0) window.alert('No pictures in this selection (PNG, JPEG, WebP, TIFF, AVIF, GIF).');
      return;
    }
    const first = files[0] as File & { webkitRelativePath?: string };
    const folder = fromFolder ? (first.webkitRelativePath || '').split('/')[0] || undefined : undefined;
    setBatch({ nodeId, files, folder });
  };

  return (
    <>
      {/* Visually hidden, not display:none — Safari refuses click() on undisplayed file inputs. */}
      <input ref={filesRef} type="file" accept="image/*,.heic,.heif,.tif,.tiff,.avif" multiple style={OFFSCREEN}
        tabIndex={-1} aria-hidden data-import-input="files" onChange={onPicked(false)} />
      <input ref={folderRef} type="file" multiple style={OFFSCREEN} tabIndex={-1} aria-hidden
        data-import-input="folder" onChange={onPicked(true)} />
      {batch && typeof document !== 'undefined' && createPortal(
        <ImportChooser batch={batch} onClose={() => setBatch(null)} />,
        document.body,
      )}
    </>
  );
};

// ── Chooser: tick the pictures to import ────────────────────────────────────

const ImportChooser: React.FC<{ batch: Batch; onClose: () => void }> = ({ batch, onClose }) => {
  const node = usePipelineStore((s) => s.nodes.find((n) => n.id === batch.nodeId));
  const projectId = useUserStore((s) => s.currentProject?.id);
  const room = Math.max(0, IMPORT_VARIANT_CAP - (node?.variants.length ?? 0));
  const [picked, setPicked] = useState<boolean[]>(() => batch.files.map((_, i) => i < room));
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const lastClick = useRef<number | null>(null);
  const urls = useMemo(() => batch.files.map((f) => URL.createObjectURL(f)), [batch.files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const count = picked.filter(Boolean).length;
  const over = count > room;

  const toggle = (i: number, range: boolean) => {
    const anchor = range ? lastClick.current : null; // read now: the updater runs later
    lastClick.current = i;
    setPicked((prev) => {
      const next = [...prev];
      const value = !prev[i];
      if (anchor !== null) {
        for (let k = Math.min(anchor, i); k <= Math.max(anchor, i); k += 1) next[k] = value;
      } else next[i] = value;
      return next;
    });
  };

  const run = useCallback(async () => {
    const chosen = batch.files.filter((_, i) => picked[i]).slice(0, room);
    if (chosen.length === 0) return;
    setBusy({ done: 0, total: chosen.length });
    const results: ((ImportedPicture & { path?: string }) | null)[] = new Array(chosen.length).fill(null);
    const failed: string[] = [];
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < chosen.length) {
        const i = next++;
        const file = chosen[i] as File & { webkitRelativePath?: string };
        try {
          results[i] = { ...(await uploadPicture(file, projectId)), path: file.webkitRelativePath || undefined };
        } catch (err) {
          failed.push(err instanceof Error ? err.message : `${file.name}: failed`);
        }
        done += 1;
        setBusy({ done, total: chosen.length });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const ok = results.filter((r): r is NonNullable<typeof r> => !!r);
    if (ok.length) {
      addPicturesToNode(batch.nodeId, ok);
      usePipelineStore.getState().select(batch.nodeId);
    }
    if (failed.length) {
      setErrors(failed);
      setBusy(null);
      return;
    }
    onClose();
  }, [batch, picked, room, projectId, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  return (
    <div className={styles.backdrop} onPointerDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Choose the pictures to import" data-import-chooser>
        <div className={styles.head}>
          <div>
            <div className={styles.title}>Import into {node?.title ?? 'node'}</div>
            <div className={styles.sub}>
              {batch.folder ? <>Folder <b>{batch.folder}</b> · </> : null}
              {batch.files.length} picture{batch.files.length === 1 ? '' : 's'} · click to tick or untick, ⇧-click for a range
            </div>
          </div>
          <button type="button" className={styles.close} aria-label="Close" disabled={!!busy} onClick={onClose}><X size={16} /></button>
        </div>
        <div className={styles.bar}>
          <button type="button" className={wf.layerAddBtn} disabled={!!busy} onClick={() => setPicked(batch.files.map(() => true))}>Select all</button>
          <button type="button" className={wf.layerAddBtn} disabled={!!busy} onClick={() => setPicked(batch.files.map(() => false))}>Select none</button>
          <span className={styles.count}><b>{count}</b> selected</span>
        </div>
        <div className={styles.grid}>
          {batch.files.map((file, i) => (
            <button
              key={`${file.name}-${i}`}
              type="button"
              className={`${styles.tile} ${picked[i] ? styles.tileOn : ''}`}
              aria-pressed={picked[i]}
              title={(file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name}
              disabled={!!busy}
              onClick={(e) => toggle(i, e.shiftKey)}
              data-import-tile
            >
              <img src={urls[i]} alt="" loading="lazy" draggable={false} />
              <span className={styles.check}>{picked[i] ? <Check size={12} /> : null}</span>
              <span className={styles.name}>{file.name}</span>
            </button>
          ))}
        </div>
        {over && <div className={styles.warn}>This node holds {IMPORT_VARIANT_CAP} pictures; {count - room} will not fit. Add another Import node for the rest.</div>}
        {errors.length > 0 && <div className={styles.warn}>{errors.slice(0, 4).join(' · ')}{errors.length > 4 ? ` · +${errors.length - 4} more` : ''}</div>}
        <div className={styles.foot}>
          {busy && (
            <div className={styles.progress} aria-live="polite">
              <span style={{ width: `${Math.round((busy.done / busy.total) * 100)}%` }} />
              <em>Importing {busy.done} / {busy.total}</em>
            </div>
          )}
          <button type="button" className={wf.layerAddBtn} disabled={!!busy} onClick={onClose}>{errors.length ? 'Close' : 'Cancel'}</button>
          <button type="button" className={`${wf.tbtn} ${wf.runBtn}`} disabled={!!busy || count === 0} onClick={() => void run()} data-import-run>
            {busy ? <Loader2 size={14} className={wf.spin} /> : <Images size={14} />}
            Import {Math.min(count, room)} picture{Math.min(count, room) === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Inspector body for import nodes ─────────────────────────────────────────

export const ImportPanel: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const { selectVariant, removeVariant } = usePipelineStore.getState();
  const active = node.activeVariantId ?? node.variants[0]?.id;
  const pictures = node.variants.filter((v) => v.image);
  return (
    <div className={styles.panel}>
      <div className={styles.row}>
        <button type="button" className={wf.layerAddBtn} onClick={() => requestImport(node.id, 'files')}>
          <Images size={11} /> Pictures…
        </button>
        <button type="button" className={wf.layerAddBtn} onClick={() => requestImport(node.id, 'folder')}>
          <FolderOpen size={11} /> Folder…
        </button>
        <span className={styles.count}>{pictures.length} picture{pictures.length === 1 ? '' : 's'}</span>
      </div>
      {pictures.length === 0 ? (
        <button type="button" className={styles.dropHint} onClick={() => requestImport(node.id, 'files')}>
          <Images size={18} />
          Choose pictures, a folder, or drop them on the node
        </button>
      ) : (
        <div className={styles.panelGrid}>
          {pictures.map((v) => (
            <div key={v.id} className={`${styles.thumb} ${v.id === active ? styles.thumbOn : ''}`}>
              <button type="button" className={styles.thumbPick} title={`${v.label} — show this one on the card and send it on`}
                onClick={() => selectVariant(node.id, v.id)} aria-pressed={v.id === active}>
                <img src={v.image} alt={v.label} loading="lazy" draggable={false} />
              </button>
              <button type="button" className={styles.thumbDel} aria-label={`Remove ${v.label}`} title="Remove from this node"
                onClick={() => removeVariant(node.id, v.id)}>
                <Trash2 size={10} />
              </button>
              <span className={styles.thumbName}>{v.label}</span>
            </div>
          ))}
        </div>
      )}
      <div className={styles.next}>
        <b>Next:</b> drag the round <span className={styles.dot} /> output on the right of the node and release it on empty
        canvas — pick what to do with these pictures (edit, expand, upscale, grade, animate…). It is the same list as
        <b> Add node</b>, already connected.
      </div>
    </div>
  );
};
