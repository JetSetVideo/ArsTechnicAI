// Import node panel + card face ('import') — W10, lane `import`.
// ONE node for every file kind: pick files or a folder (mixed kinds OK) or drop them on the card. A mixed pick
// makes one Import per kind, grouped (importFlow.ts). The card face shows the kind chip, counts per format, px size,
// 🔒 "original kept" for pictures and "skipped N (why)". Contract: artifacts/w10-generate/CONTRACT.md §Import.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Box, FileAudio, FileText, FileVideo, FolderOpen, Image as ImageIcon, Images, Layers, Loader2, Lock, Trash2, Upload,
  type LucideIcon,
} from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { importSummary, formatBytes, formatDuration, formatToken, variantFormat, type FileKind } from '@/lib/import/importKinds';
import { versionsLabel } from '@/lib/pipeline/runState';
import { VERSIONS_TAB } from '../inspector/tabs';
import { registerNodePanel, type NodePanelProps } from './registry';
import { AudioPlayer } from '../voice/AudioPlayer';
import {
  dragHasFiles, filesFromDrop, importInto, pickInto, progressOf, removeImported, subscribeProgress,
} from './importFlow';
import styles from './ImportNodePanel.module.css';

const KIND_ICON: Record<FileKind, LucideIcon> = {
  picture: ImageIcon, video: FileVideo, audio: FileAudio, document: FileText, '3d': Box,
};
const KIND_CHIP: Record<FileKind, string> = {
  picture: 'Picture', video: 'Video', audio: 'Audio', document: 'Document', '3d': '3D model',
};

function useProgress(nodeId: string) {
  return useSyncExternalStore(subscribeProgress, () => progressOf(nodeId), () => undefined);
}

function KindChip({ node }: { node: PipelineNode }) {
  const s = importSummary(node);
  if (!s.kind) return null;
  const Icon = s.kind === 'picture' && s.count > 1 ? Images : KIND_ICON[s.kind];
  const label = s.kind === 'picture' && s.count > 1 ? 'Pictures' : KIND_CHIP[s.kind];
  return (
    <span className={styles.chip} data-import-kind={String(node.params.kind)}>
      <Icon size={11} /> {label}{s.count > 1 ? ` · ${s.count}` : ''}
    </span>
  );
}

/** Drop handlers for a card face / panel zone: files and folders, mixed kinds. */
function useFileDrop(nodeId: string) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver: (e: React.DragEvent) => {
        if (!dragHasFiles(e.dataTransfer)) return;
        e.preventDefault(); e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        if (!dragHasFiles(e.dataTransfer)) return;
        // Stop here: the canvas drop handler would otherwise make a second (picture) node.
        e.preventDefault(); e.stopPropagation();
        setOver(false);
        void filesFromDrop(e.dataTransfer).then(({ files, folder }) => importInto(nodeId, files, { folder }));
      },
    },
  };
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Versions count, drawn inside the import face (the card footer is gone so the picture can fill the body). */
function VersionsBadge({ node }: { node: PipelineNode }) {
  const n = node.variants.length;
  return (
    <button
      type="button"
      data-deck
      className={styles.versionsBadge}
      title={`Open ${VERSIONS_TAB.label} in the inspector`}
      aria-label={`${versionsLabel(n)} — open ${VERSIONS_TAB.label}`}
      onPointerDown={stop}
      onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().openInspectorTab(node.id, 'layers'); }}
    >
      <Layers size={10} aria-hidden />
      {n > 0 ? n : '+'}
    </button>
  );
}

const numOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** Source file format: the name the user imported (PNG, JPG…), never the WebP card copy. */
export function pictureSourceFormat(meta: Record<string, unknown> | undefined, label?: string): string {
  const name = typeof meta?.name === 'string' ? meta.name : label ?? '';
  const fromName = formatToken(name);
  if (fromName !== 'FILE') return fromName;
  if (typeof meta?.masterFormat === 'string' && meta.masterFormat) {
    return meta.masterFormat.toUpperCase().replace('JPEG', 'JPG');
  }
  return variantFormat({ meta, label });
}

/** "1 PNG · 2 JPG" from the source file names (the working copies are all WebP). */
export function pictureFormats(variants: NodeVariant[]): string {
  const counts = new Map<string, number>();
  for (const v of variants) {
    const f = pictureSourceFormat((v.meta ?? {}) as Record<string, unknown>, v.label);
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return [...counts.entries()].map(([f, n]) => `${n} ${f}`).join(' · ');
}

/**
 * Honest picture sizes (fidelity lane): the ORIGINAL (kept as the master when imported by this node), the working
 * copy the card shows (≤ 2048 px WebP) and what a model receives. Exported for tests.
 */
export function pictureSizes(meta: Record<string, unknown>): { line: string; detail: string; masterKept: boolean; format?: string } {
  const ow = numOf(meta.originalWidth) ?? numOf(meta.width);
  const oh = numOf(meta.originalHeight) ?? numOf(meta.height);
  const ww = numOf(meta.width); const wh = numOf(meta.height);
  const mw = numOf(meta.modelWidth); const mh = numOf(meta.modelHeight);
  const masterKept = typeof meta.masterUrl === 'string';
  const format = pictureSourceFormat(meta);
  if (!ow || !oh) return { line: '', detail: '', masterKept, format };
  const orig = `${ow} × ${oh} px`;
  const scaled = !!ww && !!wh && (ww !== ow || wh !== oh);
  const copy = scaled ? `${ww} × ${wh}` : '';
  if (masterKept) {
    const sent = mw && mh && (mw !== ow || mh !== oh) ? ` · AI gets ${mw} × ${mh}` : ' · AI gets the source file';
    return {
      line: copy ? `${orig} · shown ${copy}` : orig,
      detail: `${format} ${orig}${meta.masterBytes ? ` · ${formatBytes(meta.masterBytes)}` : ''} kept unchanged${copy ? ` · card copy WebP ${copy}${meta.bytes ? ` · ${formatBytes(meta.bytes)}` : ''}` : ''}${sent}`.replace(/\s+/g, ' '),
      masterKept, format,
    };
  }
  // Imported before the master was kept: the library holds only the working copy — say so.
  return {
    line: scaled ? `shown ${copy} of ${orig}` : orig,
    detail: scaled ? `Working copy WebP ${copy}${meta.bytes ? ` · ${formatBytes(meta.bytes)}` : ''} — the only copy here (${orig} source not kept; re-import to keep it)` : `${orig}${meta.bytes ? ` · ${formatBytes(meta.bytes)}` : ''}`,
    masterKept, format,
  };
}

/** 2+ imported files: a rail in file order. Wheel or a click changes the preview; cursor scrub stays on the picture. */
function ImportFilmstrip({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const items = node.variants;
  const railRef = useRef<HTMLDivElement>(null);
  const activeId = active?.id ?? items[0]?.id;
  const index = Math.max(0, items.findIndex((v) => v.id === activeId));
  const step = (dir: number) => {
    const next = items[Math.min(items.length - 1, Math.max(0, index + dir))];
    if (next && next.id !== activeId) usePipelineStore.getState().selectVariant(node.id, next.id);
  };
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const dir = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
      step(dir);
    };
    rail.addEventListener('wheel', onWheel, { passive: false });
    return () => rail.removeEventListener('wheel', onWheel);
  });
  useEffect(() => {
    const rail = railRef.current;
    const thumb = rail?.querySelector<HTMLElement>(`[data-import-thumb="${activeId}"]`);
    thumb?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [activeId]);
  if (items.length < 2) return null;
  const current = items[index];
  return (
    <div className={styles.film} data-import-film data-canvas-overlay>
      <div className={styles.filmMeta} data-import-order>
        <span>{index + 1} / {items.length} · {current?.label ?? ''}</span>
        {items.some((v) => v.image) && (
          <span className={styles.filmSwitch} role="group" aria-label="What the output sends">
            <button type="button" data-output-mode="one" aria-pressed={!node.outputAll}
              onPointerDown={stop}
              onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().setOutputAll(node.id, false); }}>
              This one
            </button>
            <button type="button" data-output-mode="all" aria-pressed={!!node.outputAll}
              onPointerDown={stop}
              onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().setOutputAll(node.id, true); }}>
              All {items.length}
            </button>
          </span>
        )}
      </div>
      <div className={styles.filmRail} ref={railRef} role="list" aria-label="Imported files in order">
        {items.map((v, i) => (
          <button
            key={v.id}
            type="button"
            role="listitem"
            data-import-thumb={v.id}
            className={`${styles.filmThumb} ${v.id === activeId ? styles.filmThumbOn : ''}`}
            aria-pressed={v.id === activeId}
            title={`${i + 1}. ${v.label}`}
            onPointerDown={stop}
            onClick={(e) => { e.stopPropagation(); usePipelineStore.getState().selectVariant(node.id, v.id); }}
          >
            {v.image ? <img src={v.image} alt="" draggable={false} /> : <span>{i + 1}</span>}
            <span className={styles.filmIndex}>{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PickButtons({ nodeId }: { nodeId: string }) {
  return (
    <span className={styles.pickRow}>
      <button type="button" className={styles.pickBtn} data-import-pick="files" onPointerDown={stop}
        onClick={(e) => { e.stopPropagation(); pickInto(nodeId, 'files'); }}>
        <Upload size={11} /> Files…
      </button>
      <button type="button" className={styles.pickBtn} data-import-pick="folder" onPointerDown={stop}
        onClick={(e) => { e.stopPropagation(); pickInto(nodeId, 'folder'); }}>
        <FolderOpen size={11} /> Folder…
      </button>
    </span>
  );
}

// ── Card face (drawn inside the card's preview box via the registry `Card` slot) ─────────────────────────────

export function ImportCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const busy = useProgress(node.id);
  const { over, handlers } = useFileDrop(node.id);
  const s = importSummary(node);
  const front = active ?? node.variants[0];
  const meta = (front?.meta ?? {}) as Record<string, unknown>;

  if (!s.kind || node.variants.length === 0) {
    return (
      <div className={`${styles.face} ${styles.faceEmpty} ${over ? styles.faceOver : ''}`} data-import-face="empty" {...handlers}>
        {busy ? <Loader2 size={20} className={styles.spin} /> : <Upload size={20} />}
        <span className={styles.faceLead}>{busy ? `Importing ${busy.done} / ${busy.total}…` : 'Drop files or a folder here'}</span>
        <span className={styles.faceHint}>Pictures, video, audio, documents (txt, md, csv, pdf) or 3D</span>
        {!busy && <PickButtons nodeId={node.id} />}
        {s.skipped && <span className={styles.skipped} data-import-skipped>{s.skipped}</span>}
        <VersionsBadge node={node} />
      </div>
    );
  }

  const Icon = KIND_ICON[s.kind];
  const opaque = s.kind !== 'picture';
  const sizes = s.kind === 'picture' ? pictureSizes(meta) : null;
  const sizeText = sizes ? sizes.line : s.size;
  const formats = s.kind === 'picture' ? pictureFormats(node.variants) : s.formats;
  const sourceFormat = s.kind === 'picture' ? pictureSourceFormat(meta, front?.label) : undefined;
  const poster = typeof meta.poster === 'string' ? meta.poster : undefined;
  const pictureDock = s.kind === 'picture';
  return (
    <div className={`${pictureDock ? styles.faceDock : `${styles.face} ${opaque ? styles.faceFile : styles.faceOverlay}`} ${over ? styles.faceOver : ''}`}
      data-import-face={s.kind} {...handlers}>
      {opaque && (
        <div className={styles.fileBody}>
          {s.kind === 'video' && poster ? (
            <>
              <img className={styles.poster} src={poster} alt="" draggable={false} />
              <span className={styles.playMark} aria-hidden><FileVideo size={18} /></span>
            </>
          ) : s.kind === 'audio' && typeof meta.url === 'string' ? (
            <AudioPlayer src={meta.url} label={String(meta.name ?? front?.label ?? 'audio')} compact
              peaks={Array.isArray(meta.peaks) ? (meta.peaks as number[]) : undefined} durationSec={numOf(meta.durationSec)} />
          ) : s.kind === 'document' && front?.text ? (
            <pre className={styles.docText}>{front.text.slice(0, 600)}</pre>
          ) : (
            <span className={styles.bigIcon}><Icon size={30} /></span>
          )}
          {/* One file: the card title already is its name — give the room to the preview. */}
          {node.variants.length > 1 && (
            <span className={styles.fileName} title={String(meta.name ?? front?.label ?? '')}>
              {String(meta.name ?? front?.label ?? '')}
            </span>
          )}
        </div>
      )}
      <ImportFilmstrip node={node} active={front} />
      <div className={styles.strip} data-import-strip>
        <div className={styles.stripRow}>
          <KindChip node={node} />
          {formats && <span className={styles.stat} data-import-formats>{formats}</span>}
          {busy && <span className={styles.stat}><Loader2 size={10} className={styles.spin} /> {busy.done}/{busy.total}</span>}
          <VersionsBadge node={node} />
        </div>
        {(sizeText || s.originalKept || s.unread > 0) && (
          <div className={styles.stripRow}>
            {sizeText && <span className={styles.stat} data-import-size title={sizes?.detail || undefined}>{sizeText}</span>}
            {s.originalKept && (
              <span className={styles.kept} data-import-kept title={sizes?.masterKept
                ? `The ${sourceFormat ?? 'source'} file is kept unchanged in the library and is what Generate sends (up to 4096 px)`
                : 'Your file on disk is never modified; this import keeps only a working copy'}>
                <Lock size={9} /> {sizes?.masterKept ? `${sourceFormat ?? 'File'} kept` : 'copy only'}
              </span>
            )}
            {s.unread > 0 && <span className={styles.warnStat}>{s.unread} not read</span>}
          </div>
        )}
        {s.skipped && <div className={styles.skipped} data-import-skipped title={skippedTitle(node)}>{s.skipped}</div>}
      </div>
    </div>
  );
}

function skippedTitle(node: PipelineNode): string {
  const list = Array.isArray(node.params.skipped) ? (node.params.skipped as { name: string; reason: string }[]) : [];
  return list.slice(0, 20).map((x) => `${x.name} — ${x.reason}`).join('\n') + (list.length > 20 ? `\n+${list.length - 20} more` : '');
}

// ── Inspector panel ──────────────────────────────────────────────────────────

function ItemRow({ node, v }: { node: PipelineNode; v: NodeVariant }) {
  const meta = (v.meta ?? {}) as Record<string, unknown>;
  const kind = (meta.kind as FileKind | undefined) ?? (v.image ? 'picture' : 'document');
  const Icon = KIND_ICON[kind] ?? FileText;
  const [open, setOpen] = useState(false);
  const isFront = (node.activeVariantId ?? node.variants[0]?.id) === v.id;
  const sizes = kind === 'picture' ? pictureSizes(meta) : null;
  const details = [
    (sizes?.format ?? variantFormat(v)),
    sizes?.detail ?? '',
    kind === 'video' && meta.width ? `${meta.width} × ${meta.height} px` : '',
    meta.durationSec ? formatDuration(meta.durationSec) : '',
    typeof meta.pages === 'number' ? `${meta.pages} page${meta.pages === 1 ? '' : 's'}` : '',
    typeof meta.rows === 'number' ? `${meta.rows} rows` : '',
    meta.textStatus === 'unread' ? 'text not read' : typeof meta.chars === 'number' ? `${meta.chars} chars` : '',
    !sizes && meta.bytes ? formatBytes(meta.bytes) : '',
  ].filter(Boolean).join(' · ');
  return (
    <li className={`${styles.item} ${isFront ? styles.itemOn : ''}`} data-import-item={kind}>
      <div className={styles.itemHead}>
        <button type="button" className={styles.itemPick} aria-pressed={isFront}
          title="Show this one on the card (it is what a single-file input receives)"
          onClick={() => usePipelineStore.getState().selectVariant(node.id, v.id)}>
          {v.image ? <img src={v.image} alt="" loading="lazy" draggable={false} /> : <Icon size={16} />}
        </button>
        <div className={styles.itemText}>
          <div className={styles.itemName} title={String(meta.path ?? v.label)}>{v.label}</div>
          <div className={styles.itemMeta}>{details}</div>
        </div>
        {kind === 'document' && v.text && (
          <button type="button" className={styles.smallBtn} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'Hide text' : 'Text'}
          </button>
        )}
        <button type="button" className={styles.delBtn} aria-label={`Remove ${v.label}`} title="Remove from this node (the file stays in the library)"
          onClick={() => removeImported(node.id, v.id)}>
          <Trash2 size={11} />
        </button>
      </div>
      {kind === 'video' && typeof meta.url === 'string' && (
        <video className={styles.media} src={meta.url} controls preload="metadata" poster={typeof meta.poster === 'string' ? meta.poster : undefined} />
      )}
      {kind === 'audio' && typeof meta.url === 'string' && (
        <AudioPlayer src={meta.url} label={v.label} peaks={Array.isArray(meta.peaks) ? (meta.peaks as number[]) : undefined} durationSec={numOf(meta.durationSec)} />
      )}
      {kind === 'document' && meta.textStatus === 'unread' && (
        <div className={styles.unread}>No text layer could be read (a scanned PDF?). The file is kept; nothing is sent as text.</div>
      )}
      {open && v.text && <pre className={styles.fullText}>{v.text.slice(0, 20000)}</pre>}
    </li>
  );
}

export function ImportNodePanel({ node }: NodePanelProps) {
  const busy = useProgress(node.id);
  const { over, handlers } = useFileDrop(node.id);
  const s = importSummary(node);
  const note = typeof node.params.note === 'string' ? node.params.note : '';
  const skippedList = Array.isArray(node.params.skipped) ? (node.params.skipped as { name: string; reason: string }[]) : [];
  return (
    <div className={styles.panel} data-w10-panel="import">
      <div className={`${styles.drop} ${over ? styles.faceOver : ''}`} {...handlers} data-import-drop>
        <PickButtons nodeId={node.id} />
        <span className={styles.dropHint}>{busy ? `Importing ${busy.done} / ${busy.total}…` : 'or drop files / a folder here — mixed kinds are fine'}</span>
      </div>
      {s.kind ? (
        <div className={styles.summary} data-import-summary>
          <KindChip node={node} />
          <span>{s.kind === 'picture' ? pictureFormats(node.variants) : s.formats}</span>
          {s.size && <span>· {s.kind === 'picture' ? (pictureSizes((node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0])?.meta ?? {}).line || s.size) : s.size}</span>}
          {s.originalKept && <span className={styles.kept}><Lock size={9} /> file kept</span>}
        </div>
      ) : (
        <div className={styles.help}>
          One Import for every kind: pictures, video, audio, documents (txt, md, csv, pdf — the text is read) and 3D
          models. A mixed pick makes one Import per kind, grouped together.
        </div>
      )}
      {s.pick && <div className={styles.help}>This pick: {s.pick} — one Import card per kind.</div>}
      {s.skipped && (
        <details className={styles.skipBox}>
          <summary data-import-skipped>{s.skipped}</summary>
          <ul>{skippedList.map((x, i) => <li key={i}>{x.name} — {x.reason}</li>)}</ul>
        </details>
      )}
      {s.kind === 'picture' && (
        <div className={styles.help}>
          Your file is never changed. The library keeps the original bytes (the master — what Generate sends, up to
          4096 px) plus a WebP card copy up to 2048 px.
        </div>
      )}
      {node.variants.length > 0 && (
        <ul className={styles.items}>
          {node.variants.map((v) => <ItemRow key={v.id} node={node} v={v} />)}
        </ul>
      )}
      <label className={styles.noteLabel}>
        Why these? <span>(optional note)</span>
        <textarea className={styles.note} value={note} rows={2} placeholder="What to borrow: light, texture, framing…"
          onChange={(e) => usePipelineStore.getState().setParam(node.id, 'note', e.target.value)} />
      </label>
    </div>
  );
}

// ownsRun: hides the inspector's no-op "Apply" (an Import never runs; its card button already reads "Open").
registerNodePanel('import', { Panel: ImportNodePanel, replaceForm: true, ownsRun: true, cardRun: false, Card: ImportCardFace });
