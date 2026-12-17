// R13 lane EXPORT — "Export MP4": renders the film on this computer (ffmpeg, free) through /api/video/create and adds
// the file to the Film card as a video version. Placed on the card face (BAND) and in the dock header (DOCK).
// States: idle → rendering (elapsed seconds, Cancel) → done (file link + measured length, transitions rendered as cuts)
// or error (message + Retry). Pointer/key events stop here so the card never drags and canvas shortcuts never fire.
// R14 FIX (lane VOICE): the audio rule is stated (FILM_AUDIO_RULE: lines in order, music under — BRK-11); tracks above
// the 8-track cap are named, not a failed export (BRK-12); audio longer than the picture is said BEFORE export with a
// "Hold last picture" toggle, and AFTER export the cut seconds are reported (ADVOCATE-22).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Loader2 } from 'lucide-react';
import { useFilmFormat, useFilmLayout } from '@/lib/film/useFilmLayout';
import { formatDuration } from '@/lib/film/timecode';
import { sizeForFormat } from '@/lib/media/filmRender';
import { usePipelineStore } from '@/stores/pipelineStore';
import { announce } from '../../flow/canvasAnnouncer';
import { uploadFile, uploadImportPicture } from '../../nodePanels/importFlow';
import {
  FILM_AUDIO_RULE, degradedLines, exportRequest, exportVersion, filmAudioPlan, inlineFile, postFilmExport, uploadInlineClips, type FilmExportResult,
} from './filmExport';
import wf from '../../WorkshopFlow.module.css';
import s from './FilmExport.module.css';

type ExportState =
  | { kind: 'idle' }
  | { kind: 'rendering'; startedAt: number }
  | { kind: 'done'; result: FilmExportResult }
  | { kind: 'error'; message: string };

interface FilmExportButtonProps { filmId: string }

export const FilmExportButton: React.FC<FilmExportButtonProps> = ({ filmId }) => {
  const [state, setState] = useState<ExportState>({ kind: 'idle' });
  const [now, setNow] = useState(() => Date.now());
  const [hold, setHold] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const layout = useFilmLayout(filmId);
  const title = usePipelineStore((st) => st.nodes.find((n) => n.id === filmId)?.title ?? 'Film');
  const format = useFilmFormat(filmId);
  const projectId = usePipelineStore((st) => st.currentProjectId) || undefined;
  const projectName = usePipelineStore((st) => st.currentProjectName);
  // A string selector: card drags (positions) never re-render the button; only the soundtrack plan does.
  const audioKey = usePipelineStore((st) => JSON.stringify(filmAudioPlan(filmId, st.nodes, st.edges)));
  const audio = useMemo(() => JSON.parse(audioKey) as ReturnType<typeof filmAudioPlan>, [audioKey]);

  // File name: the card title, or the project name while the card keeps its default title ("film-<project>-1.mp4").
  const fileTitle = title === 'Film' && projectName ? projectName : title;
  const size = sizeForFormat(format);
  const total = layout ? formatDuration(layout.totalF, layout.fps) : '';
  const empty = !layout || layout.clips.length === 0;
  const filmSec = layout ? layout.totalF / layout.fps : 0;
  const longAudio = audio.mixes.length > 0 && audio.audioSec > filmSec + 0.05;
  const mixCount = audio.mixes.length;
  const audioNote = !mixCount ? ''
    : `${FILM_AUDIO_RULE}${audio.dropped.length ? ` Only the first ${mixCount} audio tracks are mixed — left out: ${audio.dropped.join(', ')}.` : ''}`
      + (longAudio ? ` The audio lasts ${audio.audioSec.toFixed(1)} s, the film ${filmSec.toFixed(1)} s: ${hold ? 'the last picture is held until the audio ends' : 'the end of the audio is cut'}.` : '');
  const rendering = state.kind === 'rendering';
  const label = rendering ? `Rendering… ${Math.max(0, Math.round((now - state.startedAt) / 1000))} s` : 'Export MP4';
  const hint = empty
    ? 'Export MP4 — wire pictures or clips into the film first'
    : rendering
      ? 'Rendering the film on this computer — press to cancel'
      : `Export MP4 — ${total}, ${size.width}×${size.height}${mixCount ? `, ${mixCount} audio track${mixCount === 1 ? '' : 's'} mixed` : ', no sound'}, renders on this computer (free)${audioNote ? `. ${audioNote}` : ''}`;

  const start = async () => {
    if (empty || !layout) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const live = usePipelineStore.getState();
    const { body, meta } = exportRequest(fileTitle, layout, format, filmAudioPlan(filmId, live.nodes, live.edges).mixes, hold && longAudio);
    setState({ kind: 'rendering', startedAt: Date.now() });
    announce(`Exporting ${title} (${total})`);
    // DF4: inline pictures of older cards go to the library first (Import's picture route, owned by the project).
    const upload = async (src: string, clipLabel: string) => {
      const file = await inlineFile(src, clipLabel);
      const saved = file.type.startsWith('image/') ? await uploadImportPicture(file, projectId) : await uploadFile(file, projectId);
      return saved.url;
    };
    try {
      const ready = await uploadInlineClips(body, upload);
      if (ctrl.signal.aborted) throw new Error('aborted');
      const result = await postFilmExport(ready, projectId, ctrl.signal);
      usePipelineStore.getState().addFilmExport(filmId, exportVersion(result, meta, layout));
      setState({ kind: 'done', result });
      announce(`Exported ${title} to ${result.name}`);
    } catch (e) {
      if (ctrl.signal.aborted) { setState({ kind: 'idle' }); announce('Export cancelled'); return; }
      const message = (e as Error).message || 'Export failed.';
      setState({ kind: 'error', message });
      announce(`Export failed: ${message}`);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
    }
  };
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (rendering) { abortRef.current?.abort(); return; }
    if (!empty) void start();
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  useEffect(() => {
    if (!rendering) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [rendering]);
  useEffect(() => () => abortRef.current?.abort(), []);

  return (
    <div className={s.wrap} data-film-export data-export-state={state.kind} onPointerDown={stop} onDoubleClick={stop} onKeyDown={stop}>
      <button
        type="button"
        className={`${wf.tbtn} ${s.btn}`}
        aria-disabled={empty || undefined}
        aria-label={hint}
        title={hint}
        onClick={onClick}
      >
        {rendering ? <Loader2 size={13} className={s.spin} aria-hidden /> : <Download size={13} aria-hidden />}
        <span>{label}</span>
      </button>
      {longAudio && !rendering && (
        <button type="button" className={`${wf.tbtn} ${s.btn}`} data-film-export-hold aria-pressed={hold}
          title={`The audio (${audio.audioSec.toFixed(1)} s) is longer than the film (${filmSec.toFixed(1)} s): hold the last picture until it ends, or cut the audio at the film end`}
          onClick={(e) => { e.stopPropagation(); setHold((h) => !h); }}>
          <span>{hold ? `Holding last picture to ${audio.audioSec.toFixed(1)} s` : `Audio ${audio.audioSec.toFixed(1)} s > film · hold last picture`}</span>
        </button>
      )}
      <span className={s.status} role="status" aria-live="polite">
        {state.kind === 'done' && (
          <>
            <Check size={12} aria-hidden className={s.ok} />
            <a href={state.result.url} target="_blank" rel="noreferrer" className={s.link} title={`Open ${state.result.name}`}>
              {state.result.name}
            </a>
            <span className={s.meta}>
              {(state.result.probedSec ?? state.result.durationSec).toFixed(2)} s · {state.result.width}×{state.result.height}
            </span>
            {(state.result.audioCutSec ?? 0) > 0.05 && (
              <span className={s.warn} data-film-export-audio-cut title="Press “hold last picture” and export again to keep the whole soundtrack">
                <AlertTriangle size={12} aria-hidden /> {state.result.audioCutSec!.toFixed(1)} s of audio cut at the film end
              </span>
            )}
            {(state.result.heldSec ?? 0) > 0 && (
              <span className={s.meta} data-film-export-held>last picture held {state.result.heldSec!.toFixed(1)} s for the audio</span>
            )}
            {state.result.degraded.length > 0 && (
              <span className={s.warn} title={degradedLines(state.result.degraded).join('\n')}>
                <AlertTriangle size={12} aria-hidden /> {state.result.degraded.length} transition{state.result.degraded.length === 1 ? '' : 's'} rendered as cuts
              </span>
            )}
          </>
        )}
        {state.kind === 'error' && (
          <span className={s.error} title={state.message}>
            <AlertTriangle size={12} aria-hidden /> {state.message}
          </span>
        )}
      </span>
    </div>
  );
};

export default FilmExportButton;
