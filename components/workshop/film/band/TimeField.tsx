// R13 Film — typed time entry (SPEC D5, F-05; SEAMS `<TimeField valueSec fps onCommit(sec) label />`).
// type=text inputmode=decimal + lib/film/timecode parser: `3`, `3.5`, `0:03.5`, `+1`, `-0.5`, `12f`.
// Enter / blur commit; Esc reverts. An invalid entry is refused (value kept, nothing written, reason shown);
// on blur it simply reverts. The owner may refuse a parsed time too (DF1: a clip would be < 0.2 s): `onCommit`
// returns the reason, the field stays open with the typed value. Keys never leave the field (canvas Delete/Space/⌘Z).
import React, { useEffect, useId, useRef, useState } from 'react';
import { formatTime, parseTime, secToFrames } from '@/lib/film/timecode';
import styles from './FilmBand.module.css';

export interface TimeFieldProps {
  valueSec: number;
  fps: number;
  /** Called once per parsed entry, in whole frames converted back to seconds. Return a reason to refuse it (DF1). */
  onCommit: (sec: number) => string | void;
  /** Accessible name, with context ("End of photo2"). */
  label: string;
  /** Closed without a commit (Esc, blur on an invalid or unchanged value). */
  onCancel?: () => void;
  /** Focus + select the text on mount (inline editors). */
  autoFocus?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** Shown instead of `0.0` when the value is unset (≤ 0), e.g. "none" for an unset target. */
  placeholder?: string;
  /** Visible caption before the input ("Ends at", "Length"), part of the accessible name. */
  caption?: string;
  /** Accept `0` (a video In point at its source start); the time parser alone refuses ≤ 0. */
  allowZero?: boolean;
}

/** `0`, `0.0`, `0:00`, `0f` — an explicit zero (only meaningful with `allowZero`). */
const ZERO = /^\s*0+(?:[.,]0*)?(?::0+(?:[.,]0*)?)*\s*(?:f|s)?\s*$/i;

export function TimeField({ valueSec, fps, onCommit, label, onCancel, autoFocus, className, style, placeholder, caption, allowZero }: TimeFieldProps) {
  const shown = placeholder !== undefined && !(valueSec > 0) ? '' : formatTime(secToFrames(valueSec, fps), fps);
  const [text, setText] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  const errorId = useId();

  const commit = (fromBlur: boolean) => {
    if (doneRef.current) return;
    const current = secToFrames(valueSec, fps);
    const parsed = allowZero && ZERO.test(text)
      ? { ok: true as const, frames: 0, relative: false }
      : parseTime(text, fps, current);
    if (!parsed.ok) {
      if (fromBlur) { doneRef.current = true; setText(shown); setError(null); onCancel?.(); return; }
      setError(parsed.reason);
      inputRef.current?.select();
      return;
    }
    if (parsed.frames === current) { doneRef.current = true; setError(null); setText(shown); onCancel?.(); return; }
    const refused = onCommit(parsed.frames / fps);
    if (refused) {
      // Inline editors close on blur; a standing field (inspector) keeps the typed value and the reason (DF1).
      if (fromBlur && onCancel) { doneRef.current = true; setText(shown); setError(null); onCancel(); return; }
      setError(refused);
      inputRef.current?.select();
      return;
    }
    doneRef.current = true;
    setError(null);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(false);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      doneRef.current = true;
      setText(shown);
      setError(null);
      onCancel?.();
    }
  };

  // A new value from outside (undo, another view) resets an idle field.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) setText(shown);
    doneRef.current = false;
  }, [shown]);

  useEffect(() => {
    if (!autoFocus) return;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, [autoFocus]);

  return (
    <span className={`${styles.timeField} ${className ?? ''}`} style={style} data-time-field>
      <span className={styles.timeRow}>
      {caption && <span className={styles.timeCaption} aria-hidden>{caption}</span>}
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        title={`${label} — type 3.5, 0:03.5, +1 or 12f; Enter sets, Esc cancels`}
        value={text}
        placeholder={placeholder}
        onChange={(e) => { setText(e.target.value); setError(null); doneRef.current = false; }}
        onKeyDown={onKeyDown}
        onFocus={() => { doneRef.current = false; }}
        onBlur={() => commit(true)}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      />
      </span>
      {error && <span id={errorId} role="alert" className={styles.timeError}>{error}</span>}
    </span>
  );
}
