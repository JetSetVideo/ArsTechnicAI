// R13 Film — card face + inspector panel (lane BAND). Contract: docs/r13-film/CONTRACT.md §5.
// Card: components/workshop/film/band/FilmCardFace.tsx. Panel (Params tab): header line + Play / Open editor /
// Export, frame + still length + target (typed), Fit to target, Reorder from canvas, and every block with its timing,
// transition, lock, clips (typed Length; videos In/Out, DF9) and Remove. Typed values that would leave a clip
// < 0.2 s are refused in the field (DF1). Reads useFilmLayout + filmDocOf; writes filmEdit /
// removeFilmEntry only (one undo step per commit, labels per CONTRACT §3).
import React from 'react';
import { registerNodePanel, type NodePanelProps } from './registry';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { useFilmLayout, useFilmTargetSec } from '@/lib/film/useFilmLayout';
import { filmDocOf, type FilmBlock, type FilmClip, type FilmDoc, type FilmFormat, type FilmLayout } from '@/lib/film/model';
import { formatDuration, secToFrames } from '@/lib/film/timecode';
import {
  evenOut, hideClip, isVideoClip, reorderFromCanvas, setEntryLocked, setEntryTransition, setStillSec, setTargetSec,
  trySetLength, trySetVideoTrim, type FilmEditResult,
} from '@/lib/film/timing';
import { FILM_FORMATS, filmFormatOf, setFilmFormat, setFilmFormatLabel } from '@/lib/film/format';
import { TRANSITIONS } from '@/lib/pipeline/catalog';
import { announce } from '../flow/canvasAnnouncer';
import { FilmExportButton } from '../film/export/FilmExportButton';
import {
  FilmCardFace, FilmEmptyState, FilmTotal, OpenEditorButton, PlayButton, fitFilmToTarget,
} from '../film/band/FilmCardFace';
import { clipPath } from '../film/band/bandModel';
import { TimeField } from '../film/band/TimeField';
import styles from '../film/band/FilmBand.module.css';

function edit(filmId: string, label: string, op: (doc: FilmDoc, layout: FilmLayout) => FilmDoc) {
  if (usePipelineStore.getState().filmEdit(filmId, label, op)) announce(`${label}.`);
}

/** A checked edit (DF1): the reason goes back to the field, nothing is written, no undo step. */
function tryEdit(filmId: string, label: string, check: (doc: FilmDoc, layout: FilmLayout) => FilmEditResult, doc: FilmDoc, layout: FilmLayout): string | void {
  const res = check(doc, layout);
  if (!res.ok) return res.error;
  if (res.doc === doc) return;
  edit(filmId, label, (d, l) => { const r = check(d, l); return r.ok ? r.doc : d; });
}

/** Typed Length of a clip; videos also get In / Out in source time (DF2, DF9). */
function ClipTimes({ filmId, clip, doc, layout }: { filmId: string; clip: FilmClip; doc: FilmDoc; layout: FilmLayout }) {
  const fps = layout.fps;
  const index = clip.index;
  if (!isVideoClip(clip)) {
    return (
      <TimeField valueSec={clip.frames / fps} fps={fps} caption="Length" label={`Length of ${clip.label}`}
        onCommit={(sec) => {
          const frames = secToFrames(sec, fps);
          return tryEdit(filmId, `Trimmed ${clip.label} to ${formatDuration(frames, fps)}`, (d, l) => trySetLength(d, l, index, frames), doc, layout);
        }} />
    );
  }
  const trim = (side: 'inF' | 'outF', sec: number) => {
    const f = secToFrames(sec, fps);
    const word = side === 'inF' ? 'start' : 'end';
    return tryEdit(filmId, `Trimmed ${word} of ${clip.label} to ${formatDuration(f, fps)}`, (d, l) => trySetVideoTrim(d, l, index, { [side]: f }), doc, layout);
  };
  return (
    <span className={styles.panelTrim}>
      <TimeField valueSec={(clip.inF ?? 0) / fps} fps={fps} caption="In" allowZero label={`In point of ${clip.label} (video time)`}
        onCommit={(sec) => trim('inF', sec)} />
      <TimeField valueSec={(clip.outF ?? clip.frames) / fps} fps={fps} caption="Out" label={`Out point of ${clip.label} (video time)`}
        onCommit={(sec) => trim('outF', sec)} />
    </span>
  );
}

function BlockItem({ filmId, filmTitle, block, doc, layout }: { filmId: string; filmTitle: string; block: FilmBlock; doc: FilmDoc; layout: FilmLayout }) {
  const fps = layout.fps;
  const multi = block.clips.length > 1;
  const length = formatDuration(block.endF - block.startF, fps);
  return (
    <li className={styles.panelBlock} data-film-panel-block data-entry-id={block.entryId}>
      <div className={styles.panelBlockHead}>
        <strong title={block.label}>{block.label}</strong>
        <span>{length}</span>
        {multi && block.timing === 'manual' && <span className={styles.badge}>manual</span>}
      </div>
      {multi && (
        <div className={styles.panelRow}>
          <span className={styles.panelHint}>
            {block.timing === 'manual'
              ? 'Each picture keeps its own time'
              : `${block.clips.length} pictures · ${formatDuration(Math.round((block.endF - block.startF) / block.clips.length), fps)} each`}
          </span>
          {block.timing === 'manual' && (
            <button type="button" className={styles.faceBtn} data-film-even-out
              aria-label={`Even out ${block.label}`} title="Every picture gets the same time"
              onClick={() => edit(filmId, `Evened out ${block.label}`, (d, l) => evenOut(d, l, block.entryId))}>
              Even out
            </button>
          )}
        </div>
      )}
      <ul className={styles.panelList}>
        {block.clips.map((c) => (
          <li key={c.key} className={styles.panelClip}>
            <span title={clipPath(c)}>{c.label}</span>
            <ClipTimes filmId={filmId} clip={c} doc={doc} layout={layout} />
            {multi && (
              <button type="button" className={styles.faceBtn} aria-label={`Remove ${c.label} from ${filmTitle}`}
                title={`Remove ${c.label} from ${filmTitle}`}
                onClick={() => edit(filmId, `Removed ${c.label} from ${filmTitle}`, (d) => hideClip(d, block.entryId, c.key))}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className={styles.panelRow}>
        <label htmlFor={`tr-${block.entryId}`}>Then</label>
        <select id={`tr-${block.entryId}`} className={styles.panelSelect} value={block.entry.transition}
          aria-label={`Transition after ${block.label}`}
          onChange={(e) => {
            const value = e.target.value;
            const name = TRANSITIONS.find((t) => t.value === value)?.label ?? value;
            edit(filmId, `Set ${block.label} transition to ${name}`, (d) => setEntryTransition(d, block.entryId, value));
          }}>
          {TRANSITIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <label className={styles.panelRow}>
          <input type="checkbox" checked={!!block.entry.locked}
            onChange={(e) => {
              const locked = e.target.checked;
              edit(filmId, `${locked ? 'Locked' : 'Unlocked'} ${block.label}`, (d) => setEntryLocked(d, block.entryId, locked));
            }} />
          Keep length on Fit
        </label>
        <button type="button" className={styles.faceBtn} aria-label={`Remove ${block.label} from ${filmTitle}`}
          title={`Remove ${block.label} from ${filmTitle}`}
          onClick={() => { usePipelineStore.getState().removeFilmEntry(filmId, block.entryId); announce(`Removed ${block.label} from ${filmTitle}.`); }}>
          Remove block
        </button>
      </div>
    </li>
  );
}

function FilmPanel({ node }: NodePanelProps) {
  const filmId = node.id;
  const layout = useFilmLayout(filmId);
  const doc = filmDocOf(node);
  const targetSec = useFilmTargetSec(filmId);
  if (!layout) return null;
  const fps = layout.fps;
  const empty = layout.clips.length === 0;
  const canFit = targetSec !== undefined && !empty && secToFrames(targetSec, fps) !== layout.totalF;
  const format = filmFormatOf(doc);

  return (
    <div className={styles.panel} data-film-panel>
      <div className={styles.panelRow}>
        <FilmTotal layout={layout} targetSec={targetSec} />
        <PlayButton filmId={filmId} disabled={empty} />
        <OpenEditorButton filmId={filmId} />
        <FilmExportButton filmId={filmId} />
      </div>
      <div className={styles.panelRow}>
        <label htmlFor={`fmt-${filmId}`}>Frame</label>
        <select id={`fmt-${filmId}`} className={styles.panelSelect} value={format}
          title="Frame of the preview and the exported MP4"
          onChange={(e) => {
            const next = e.target.value as FilmFormat;
            edit(filmId, setFilmFormatLabel(node.title, next), (d) => setFilmFormat(d, next));
          }}>
          {FILM_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      <div className={styles.panelRow}>
        <label>Each picture</label>
        <TimeField valueSec={doc.stillSec} fps={fps} label="Default picture length"
          onCommit={(sec) => edit(filmId, `Set still length to ${formatDuration(secToFrames(sec, fps), fps)}`, (d) => setStillSec(d, secToFrames(sec, fps) / fps))} />
        <label>Target</label>
        <TimeField valueSec={targetSec ?? 0} fps={fps} label="Target film length" placeholder="none"
          onCommit={(sec) => edit(filmId, `Set ${node.title} target to ${formatDuration(secToFrames(sec, fps), fps)}`, (d) => setTargetSec(d, secToFrames(sec, fps) / fps))} />
        {doc.targetSec !== undefined && (
          <button type="button" className={styles.faceBtn} aria-label={`Clear the ${node.title} target`} title={`Clear the ${node.title} target`}
            onClick={() => edit(filmId, `Cleared ${node.title} target`, (d) => setTargetSec(d, undefined))}>Clear</button>
        )}
      </div>
      {!empty && (
        <div className={styles.panelRow}>
          {canFit && (
            <button type="button" className={styles.faceBtn} data-film-fit
              aria-label={`Fit to target ${formatDuration(secToFrames(targetSec as number, fps), fps)}`}
              title="Scale the stills so the film lasts the target length (videos and locked blocks keep theirs)"
              onClick={() => fitFilmToTarget(filmId, layout, targetSec as number)}>Fit to target</button>
          )}
          <button type="button" className={styles.faceBtn} title="Order the blocks like the cards on the canvas (top to bottom, left to right)"
            onClick={() => {
              const nodes = usePipelineStore.getState().nodes;
              edit(filmId, 'Reordered Film from canvas', (d) => reorderFromCanvas(d, nodes, nodePosition));
            }}>Reorder from canvas</button>
        </div>
      )}
      {empty ? <FilmEmptyState filmId={filmId} stillSec={doc.stillSec} /> : (
        <ul className={styles.panelList} aria-label="Blocks of this film">
          {layout.blocks.filter((b) => b.clips.length > 0).map((b) => (
            <BlockItem key={b.entryId} filmId={filmId} filmTitle={node.title} block={b} doc={doc} layout={layout} />
          ))}
        </ul>
      )}
    </div>
  );
}

registerNodePanel('film', { Panel: FilmPanel, replaceForm: true, ownsRun: false, Card: FilmCardFace });
