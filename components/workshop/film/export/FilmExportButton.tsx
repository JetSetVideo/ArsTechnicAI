// R13 lane EXPORT — "Export MP4": renders the film on this computer (ffmpeg, free) through /api/video/create and adds
// the file to the Film card as a video version. Placed on the card face (BAND) and in the dock header (DOCK).
// States: idle → rendering (elapsed seconds, Cancel) → done (file link + measured length, transitions rendered as cuts)
// or error (message + Retry). Pointer/key events stop here so the card never drags and canvas shortcuts never fire.
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Loader2 } from 'lucide-react';
import { useFilmFormat, useFilmLayout } from '@/lib/film/useFilmLayout';
import { formatDuration } from '@/lib/film/timecode';
import { sizeForFormat } from '@/lib/media/filmRender';
import { usePipelineStore } from '@/stores/pipelineStore';
import { announce } from '../../flow/canvasAnnouncer';
import { uploadFile, uploadImportPicture } from '../../nodePanels/importFlow';
import {
  degradedLines, exportRequest, exportVersion, inlineFile, postFilmExport, uploadInlineClips, type FilmExportResult,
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
  const abortRef = useRef<AbortController | null>(null);

  const layout = useFilmLayout(filmId);
  const title = usePipelineStore((st) => st.nodes.find((n) => n.id === filmId)?.title ?? 'Film');
  const format = useFilmFormat(filmId);
  const projectId = usePipelineStore((st) => st.currentProjectId) || undefined;
  const projectName = usePipelineStore((st) => st.currentProjectName);

  // File name: the card title, or the project name while the card keeps its default title ("film-<project>-1.mp4").
  const fileTitle = title === 'Film' && projectName ? projectName : title;
  const size = sizeForFormat(format);
  const total = layout ? formatDuration(layout.totalF, layout.fps) : '';
  const empty = !layout || layout.clips.length === 0;
  const rendering = state.kind === 'rendering';
  const label = rendering ? `Rendering… ${Math.max(0, Math.round((now - state.startedAt) / 1000))} s` : 'Export MP4';
  const hint = empty
    ? 'Export MP4 — wire pictures or clips into the film first'
    : rendering
      ? 'Rendering the film on this computer — press to cancel'
      : `Export MP4 — ${total}, ${size.width}×${size.height}, renders on this computer (free)`;

  const start = async () => {
    if (empty || !layout) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const { body, meta } = exportRequest(fileTitle, layout, format);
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
