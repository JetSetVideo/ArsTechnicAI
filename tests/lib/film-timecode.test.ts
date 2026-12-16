import { describe, expect, it } from 'vitest';
import { formatDuration, formatTime, parseTime } from '../../lib/film/timecode';

const ok = (text: string, current?: number) => {
  const r = parseTime(text, 24, current);
  if (!r.ok) throw new Error(`${text} rejected: ${r.reason}`);
  return r.frames;
};
const rejected = (text: string, current?: number) => parseTime(text, 24, current).ok === false;

describe('R13 film · timecode parse (SPEC D5, F-05)', () => {
  it('reads seconds, m:ss.f, frames', () => {
    expect(ok('3')).toBe(72);
    expect(ok('3.5')).toBe(84);
    expect(ok('0:03.5')).toBe(84);
    expect(ok('1:02.3')).toBe(Math.round(62.3 * 24));
    expect(ok('12f')).toBe(12);
    expect(ok(' 3,5 s ')).toBe(84);
  });

  it('relative input adds to the current value', () => {
    expect(ok('+1', 72)).toBe(96);
    expect(ok('-0.5', 72)).toBe(60);
    expect(ok('+3f', 72)).toBe(75);
  });

  it('rejects 0, a result ≤ 0, garbage and relative without a current value', () => {
    expect(rejected('0')).toBe(true);
    expect(rejected('-2', 48)).toBe(true);
    expect(rejected('-2')).toBe(true);
    expect(rejected('abc')).toBe(true);
    expect(rejected('')).toBe(true);
    expect(rejected('0:75')).toBe(true);
  });
});

describe('R13 film · timecode format', () => {
  it('s.f under a minute, m:ss.f above', () => {
    expect(formatTime(84, 24)).toBe('3.5');
    expect(formatTime(0, 24)).toBe('0.0');
    expect(formatTime(Math.round(62.3 * 24), 24)).toBe('1:02.3');
    expect(formatDuration(84, 24)).toBe('3.5 s');
    expect(formatDuration(24 * 75, 24)).toBe('1:15.0');
  });
});
