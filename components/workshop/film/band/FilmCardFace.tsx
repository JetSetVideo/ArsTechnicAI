// R13 Film card face (lane BAND, SPEC D7/D8/D10, first-timer FT4/FT5): header "N clips · total / target" with
// Fit to target, Play (shared clock), Open editor, Export MP4; the current frame (FilmViewer); the band fitted to the
// card width. Empty film → first-timer empty state with "Add from canvas…". Buttons stop pointerdown so the card never
// drags from them; the band stops its own.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Pause, Play } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useFilmLayout, useFilmTargetSec } from '@/lib/film/useFilmLayout';
import { filmDocOf, FILM_TYPE, type FilmLayout } from '@/lib/film/model';
import { formatDuration, secToFrames } from '@/lib/film/timecode';
import { filmHeader, fitToTargetLabel } from '@/lib/film/header';
import { fitToTarget } from '@/lib/film/timing';
import { sourceAssets } from '@/lib/film/entries';
import { groupTitle } from '@/lib/film/groupAssets';
import { mediaOutputOf } from '@/lib/film/migrate';
import { announce } from '../../flow/canvasAnnouncer';
import { filmClock } from '../player/filmClock';
import { useFilmPlaying } from '../player/useFilmPlayer';
import { FilmViewer } from '../player/FilmViewer';
import { useFilmEditor } from '../filmEditorStore';
import { FilmExportButton } from '../export/FilmExportButton';
import { FilmBand } from './FilmBand';
import styles from './FilmBand.module.css';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** "Fit to target": one undo step, unlocked stills scaled, videos keep length (D8). Same label everywhere. */
export function fitFilmToTarget(filmId: string, layout: FilmLayout, targetSec: number): void {
  const targetF = secToFrames(targetSec, layout.fps);
  const title = usePipelineStore.getState().nodes.find((n) => n.id === filmId)?.title ?? 'Film';
  const label = fitToTargetLabel(title, targetF, layout.fps);
  if (usePipelineStore.getState().filmEdit(filmId, label, (d, l) => fitToTarget(d, l, targetF))) announce(`${label}.`);
}

/** Header text: "3 clips · 9.0 s / 12.0 s +2.0 s" ([data-film-total]); the signed over/under shows in a warning colour (RC-J4). */
export function FilmTotal({ layout, targetSec }: { layout: FilmLayout; targetSec?: number }) {
  const h = filmHeader(layout, targetSec);
  const off = h.status === 'over' || h.status === 'under';
  return (
    <span className={styles.faceTotal} data-film-total data-off-target={off ? '' : undefined} title={h.diffText}>
      {h.line}
      {h.targetText && <span className={styles.target}> / {h.targetText}</span>}
      {off && (
        <span className={styles.delta} data-film-delta aria-label={h.diffText}>
          {' '}{h.diffF > 0 ? '+' : '−'}{formatDuration(Math.abs(h.diffF), layout.fps)}
        </span>
      )}
    </span>
  );
}

/** Card footer of a Film (DF8): no Run — the film is free and plays at once. */
export function FilmFooterNote() {
  return <span className={styles.footNote} data-film-free>Free · plays instantly</span>;
}

export function PlayButton({ filmId, disabled }: { filmId: string; disabled?: boolean }) {
  const playing = useFilmPlaying(filmId);
  const name = playing ? 'Pause film' : 'Play film';
  return (
    <button type="button" className={styles.faceBtn} data-film-play aria-label={name} aria-pressed={playing}
      aria-disabled={disabled || undefined} title={`${name} (Space or K in the band)`}
      onPointerDown={stop} onDoubleClick={stop}
      onClick={() => { if (!disabled) filmClock(filmId).toggle(); }}>
      {playing ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
    </button>
  );
}

export function OpenEditorButton({ filmId }: { filmId: string }) {
  return (
    <button type="button" className={styles.faceBtn} data-film-open-editor aria-label="Open the Film editor"
      title="Open the Film editor (or double-click the band)" onPointerDown={stop} onDoubleClick={stop}
      onClick={() => useFilmEditor.getState().open(filmId)}>
      <Maximize2 size={13} aria-hidden /> Open editor
    </button>
  );
}

interface Choice { kind: 'node' | 'group'; id: string; label: string; count: number }

const countText = (n: number) => `${n} picture${n === 1 ? '' : 's'}`;

function choicesFor(nodes: readonly PipelineNode[]): Choice[] {
  const out: Choice[] = [];
  const groups = new Set<string>();
  for (const n of nodes) {
    if (n.type === FILM_TYPE) continue;
    for (const g of [n.clusterId, ...(n.clusterParents ?? []).map((p) => p.id)]) if (g) groups.add(g);
    if (!mediaOutputOf(n)) continue;
    const count = sourceAssets(n).length;
    if (count > 0) out.push({ kind: 'node', id: n.id, label: n.title || n.type, count });
  }
  for (const g of groups) out.push({ kind: 'group', id: g, label: `${groupTitle(nodes, g)} (group)`, count: 0 });
  return out;
}

/** "Add from canvas…" — a portaled list of every picture-bearing card and group (first-timer §6). */
function AddFromCanvas({ filmId }: { filmId: string }) {
  const [open, setOpen] = useState<DOMRect | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const choices = open ? choicesFor(usePipelineStore.getState().nodes) : [];

  const pick = (c: Choice) => {
    setOpen(null);
    // The empty state (and this button) unmounts once the film has clips: land on the band's clip, else Play (FT-J6).
    const host = buttonRef.current?.closest<HTMLElement>('[data-film-face], [data-film-panel]') ?? null;
    const res = usePipelineStore.getState().addToFilm([{ kind: c.kind, id: c.id }], { filmId });
    if (res) announce(`Added ${c.label} to the film.`);
    window.setTimeout(() => {
      const target = buttonRef.current
        ?? host?.querySelector<HTMLElement>('[data-film-clip][tabindex="0"]')
        ?? host?.querySelector<HTMLElement>('[data-film-play]');
      target?.focus({ preventScroll: true });
    }, 0);
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node) || buttonRef.current?.contains(e.target as Node)) return;
      setOpen(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); setOpen(null); buttonRef.current?.focus({ preventScroll: true }); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
  };

  return (
    <>
      <button ref={buttonRef} type="button" className={styles.faceBtn} aria-haspopup="menu" aria-expanded={!!open}
        data-film-add-from-canvas onPointerDown={stop} onDoubleClick={stop}
        onClick={() => setOpen(open ? null : buttonRef.current?.getBoundingClientRect() ?? null)}>
        Add from canvas…
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={menuRef} role="menu" aria-label="Add to this film" className={styles.picker} data-canvas-overlay
          style={{ left: open.left, top: Math.min(open.bottom + 4, window.innerHeight - 290) }} onKeyDown={onMenuKey}
          onPointerDown={stop}>
          {choices.length === 0
            ? <p className={styles.pickerNone}>No pictures yet — import or generate some first.</p>
            : choices.map((c) => (
              <button key={`${c.kind}:${c.id}`} type="button" role="menuitem" className={styles.pickerItem} onClick={() => pick(c)}>
                <span>{c.label}</span>
                {c.kind === 'node' && !c.label.includes(countText(c.count)) && <span>{countText(c.count)}</span>}
              </button>
            ))}
        </div>,
        document.body,
      )}
    </>
  );
}

export function FilmEmptyState({ filmId, stillSec }: { filmId: string; stillSec: number }) {
  return (
    <div className={styles.empty} data-film-empty>
      <strong>Your film is empty</strong>
      <p>Drag a wire from any picture, clip or group into <b>Pictures &amp; clips</b> ← here.</p>
      <p>Each picture plays for {stillSec} s; drag a border or click a time to change it.</p>
      <AddFromCanvas filmId={filmId} />
    </div>
  );
}

export function FilmCardFace({ node }: { node: PipelineNode }) {
  const filmId = node.id;
  const layout = useFilmLayout(filmId);
  const stillSec = filmDocOf(node).stillSec;
  const targetSec = useFilmTargetSec(filmId);
  if (!layout) return null;
  const empty = layout.clips.length === 0;
  const canFit = targetSec !== undefined && !empty && secToFrames(targetSec, layout.fps) !== layout.totalF;

  return (
    <div className={styles.face} data-film-face>
      {/* Actions first (left): a selected Film's inspector covers the card's right side (RC-J6). */}
      <div className={styles.faceHead}>
        <PlayButton filmId={filmId} disabled={empty} />
        <OpenEditorButton filmId={filmId} />
        <span onPointerDown={stop} onDoubleClick={stop}><FilmExportButton filmId={filmId} /></span>
        {canFit && (
          <button type="button" className={styles.faceBtn} data-film-fit onPointerDown={stop} onDoubleClick={stop}
            aria-label={`Fit to target ${formatDuration(secToFrames(targetSec as number, layout.fps), layout.fps)}`}
            title="Fit to target — scale the stills so the film lasts the target length (videos keep theirs)"
            onClick={() => fitFilmToTarget(filmId, layout, targetSec as number)}>
            Fit to target
          </button>
        )}
        <FilmTotal layout={layout} targetSec={targetSec} />
      </div>
      {empty ? <FilmEmptyState filmId={filmId} stillSec={stillSec} /> : (
        <>
          <div className={styles.viewer}><FilmViewer filmId={filmId} size="card" /></div>
          <FilmBand filmId={filmId} size="card" />
        </>
      )}
    </div>
  );
}
