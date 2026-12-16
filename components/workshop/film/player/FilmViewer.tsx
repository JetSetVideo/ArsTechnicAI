// R13 Film — preview picture at the playhead (SEAMS: FilmViewer). Stills as <img>, clips as muted <video> kept in
// step with the shared clock; dissolve / fade blends; the next clip is mounted at opacity 0 so it is loaded before
// the cut. Fills its parent; the frame keeps the film format (letterboxed).
import React, { useEffect, useRef } from 'react';
import { formatRatio } from '@/lib/film/format';
import { useFilmFormat, useFilmLayout } from '@/lib/film/useFilmLayout';
import { useFilmPlayer } from './useFilmPlayer';
import { viewerFrame, type ViewerLayer } from './viewerLayers';
import styles from './FilmViewer.module.css';

interface FilmViewerProps {
  filmId: string;
  size: 'card' | 'dock';
}

/** Seconds a playing <video> may drift from the clock before it is re-seeked. */
const DRIFT_PLAYING = 0.25;

const ClipLayer: React.FC<{ layer: ViewerLayer; playing: boolean }> = ({ layer, playing }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { clip, opacity, videoSec } = layer;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (videoSec === undefined) {
      // Preloaded, not on screen yet: parked at its in point.
      if (!video.paused) video.pause();
      return;
    }
    const drift = Math.abs(video.currentTime - videoSec);
    if (playing) {
      if (drift > DRIFT_PLAYING) video.currentTime = videoSec;
      if (video.paused) video.play().catch(() => { /* autoplay refused: the poster stays */ });
    } else {
      if (!video.paused) video.pause();
      if (drift > 0.02) video.currentTime = videoSec;
    }
  });

  const style = { opacity };
  if (clip.media === 'video') {
    return (
      <video
        ref={videoRef}
        className={styles.media}
        style={style}
        src={clip.src}
        poster={clip.thumb}
        muted
        playsInline
        preload="auto"
        data-film-viewer-clip={clip.key}
        aria-hidden={opacity === 0 || undefined}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={styles.media}
      style={style}
      src={clip.src}
      alt={opacity > 0 ? clip.label : ''}
      draggable={false}
      data-film-viewer-clip={clip.key}
    />
  );
};

export const FilmViewer: React.FC<FilmViewerProps> = ({ filmId, size }) => {
  const layout = useFilmLayout(filmId);
  const format = useFilmFormat(filmId);
  const { t, playing } = useFilmPlayer(filmId);

  const frame = viewerFrame(layout, t);
  const onScreen = frame.layers.find((l) => l.opacity > 0);

  return (
    <div className={styles.viewer} data-film-viewer={size} data-film-id={filmId}>
      <div
        className={styles.frame}
        style={{ aspectRatio: formatRatio(format) }}
        data-backdrop={frame.backdrop}
        role="img"
        aria-label={onScreen ? `Preview: ${onScreen.clip.label}` : 'Preview: the film is empty'}
      >
        {frame.layers.map((layer) => <ClipLayer key={layer.clip.key} layer={layer} playing={playing} />)}
        {frame.layers.length === 0 && <span className={styles.empty}>No clips yet</span>}
      </div>
    </div>
  );
};
