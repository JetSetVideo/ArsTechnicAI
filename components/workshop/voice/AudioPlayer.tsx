// R14 lane VOICE — one audio player for cards and panels (CB-09, VO-17/28): play/pause, a 64-bar waveform that fills
// as it plays (click or arrow keys to seek), and a clock. Peaks come from the version (`meta.peaks`, written by the
// voice routes) or from GET /api/voice/peaks (cached per src). Pointer/key events stop here so the card never drags
// and canvas shortcuts (Space, Delete) never fire. Walk hooks: [data-voice-player] (data-playing, data-src),
// [data-voice-waveform] (data-peaks = bar count).
import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { clock, displayPeaks } from '@/lib/voice/peaks';
import s from './Voice.module.css';

export interface AudioPlayerProps {
  src: string;
  /** Spoken name for the controls ("sample.wav", "Mara Voss · Kore"). */
  label: string;
  peaks?: readonly number[];
  durationSec?: number;
  /** Card size: smaller bars, no seek keys hint. */
  compact?: boolean;
}

const PEAKS = new Map<string, Promise<{ peaks: number[]; durationSec: number } | null>>();

/** Peaks of a library file (one request per src for the page's life). */
function fetchPeaks(src: string) {
  if (!PEAKS.has(src)) {
    PEAKS.set(src, fetch(`/api/voice/peaks?src=${encodeURIComponent(src)}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null));
  }
  return PEAKS.get(src)!;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function AudioPlayer({ src, label, peaks: given, durationSec, compact }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [fetched, setFetched] = useState<{ peaks: number[]; durationSec: number } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(durationSec ?? 0);

  const peaks = given?.length ? given : fetched?.peaks ?? [];
  const bars = displayPeaks(peaks);
  const total = length || fetched?.durationSec || durationSec || 0;
  const progress = total > 0 ? Math.min(1, time / total) : 0;
  const playLabel = `${playing ? 'Pause' : 'Play'} ${label}`;

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  };
  const seekTo = (sec: number) => {
    const a = audioRef.current;
    if (!a || !total) return;
    a.currentTime = Math.max(0, Math.min(total, sec));
    setTime(a.currentTime);
  };
  const onWavePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    seekTo(((e.clientX - r.left) / Math.max(1, r.width)) * total);
  };
  const onWaveKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      seekTo(time + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 1));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      seekTo(e.key === 'Home' ? 0 : total);
    }
  };

  useEffect(() => {
    if (given?.length) return undefined;
    let live = true;
    void fetchPeaks(src).then((p) => { if (live) setFetched(p); });
    return () => { live = false; };
  }, [src, given?.length]);
  useEffect(() => {
    setPlaying(false);
    setTime(0);
  }, [src]);

  return (
    <div className={`${s.player} ${compact ? s.compact : ''}`} data-voice-player data-src={src} data-playing={playing ? '1' : '0'}
      onPointerDown={stop} onDoubleClick={stop} onKeyDown={stop}>
      <button type="button" className={s.play} aria-label={playLabel} title={playLabel} onClick={toggle}>
        {playing ? <Pause size={compact ? 12 : 14} aria-hidden /> : <Play size={compact ? 12 : 14} aria-hidden />}
      </button>
      <div className={s.wave} data-voice-waveform data-peaks={bars.length}
        role="slider" tabIndex={0} aria-label={`Position in ${label} (arrow keys seek 1 s, Shift 5 s)`}
        aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(time)} aria-valuetext={`${clock(time)} of ${clock(total)}`}
        onPointerDown={onWavePointer} onKeyDown={onWaveKey}>
        {bars.length ? bars.map((b, i) => (
          <span key={i} className={`${s.bar} ${(i + 0.5) / bars.length <= progress ? s.barOn : ''}`} style={{ height: `${Math.round(b * 100)}%` }} />
        )) : <span className={s.waveEmpty} />}
      </div>
      <span className={s.clock} aria-hidden>{playing || time > 0 ? `${clock(time)} / ` : ''}{clock(total)}</span>
      <audio ref={audioRef} src={src} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setTime(0); }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { if (Number.isFinite(e.currentTarget.duration)) setLength(e.currentTarget.duration); }} />
    </div>
  );
}

export default AudioPlayer;
