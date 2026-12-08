import { describe, it, expect } from 'vitest';
import { rovingNext, rovingStop } from '@/components/ui/primitives/roving';
import { nextSelection, isSelected, pickHint, toSet } from '@/components/ui/primitives/selection';
import { resolveState, dataState } from '@/components/ui/primitives/shared';

describe('rovingNext (APG roving tabindex maths)', () => {
  it('moves right/left with wrap', () => {
    expect(rovingNext(0, 'ArrowRight', 3)).toBe(1);
    expect(rovingNext(2, 'ArrowRight', 3)).toBe(0);
    expect(rovingNext(0, 'ArrowLeft', 3)).toBe(2);
  });
  it('does not wrap when loop=false', () => {
    expect(rovingNext(2, 'ArrowRight', 3, { loop: false })).toBe(2);
    expect(rovingNext(0, 'ArrowLeft', 3, { loop: false })).toBe(0);
  });
  it('Home/End go to first/last usable', () => {
    const disabled = [true, false, false, true];
    expect(rovingNext(2, 'Home', 4, { disabled })).toBe(1);
    expect(rovingNext(1, 'End', 4, { disabled })).toBe(2);
  });
  it('skips disabled items unless focusDisabled', () => {
    const disabled = [false, true, false];
    expect(rovingNext(0, 'ArrowRight', 3, { disabled })).toBe(2);
    expect(rovingNext(0, 'ArrowRight', 3, { disabled, focusDisabled: true })).toBe(1);
  });
  it('respects orientation: vertical ignores Left/Right, horizontal ignores Up/Down', () => {
    expect(rovingNext(0, 'ArrowRight', 3, { orientation: 'vertical' })).toBeNull();
    expect(rovingNext(0, 'ArrowDown', 3, { orientation: 'vertical' })).toBe(1);
    expect(rovingNext(0, 'ArrowDown', 3, { orientation: 'horizontal' })).toBeNull();
    expect(rovingNext(0, 'ArrowDown', 3, { orientation: 'both' })).toBe(1);
    expect(rovingNext(0, 'ArrowRight', 3, { orientation: 'both' })).toBe(1);
  });
  it('rtl flips Left/Right', () => {
    expect(rovingNext(0, 'ArrowLeft', 3, { rtl: true })).toBe(1);
  });
  it('non-navigation keys return null; empty list returns null', () => {
    expect(rovingNext(0, 'a', 3)).toBeNull();
    expect(rovingNext(0, 'ArrowRight', 0)).toBeNull();
  });
  it('all disabled → stays put', () => {
    expect(rovingNext(1, 'ArrowRight', 3, { disabled: [true, true, true] })).toBe(1);
  });
  it('rovingStop prefers the selected usable item, else first usable', () => {
    expect(rovingStop(3, 2)).toBe(2);
    expect(rovingStop(3, 2, [false, false, true])).toBe(0);
    expect(rovingStop(3, -1, [true, false, false])).toBe(1);
    expect(rovingStop(0, 0)).toBe(-1);
  });
});

describe('ChipGroup selection logic', () => {
  it("mode 'one' picks and never empties by default", () => {
    expect(nextSelection('one', null, 'a')).toBe('a');
    expect(nextSelection('one', 'a', 'b')).toBe('b');
    expect(nextSelection('one', 'a', 'a')).toBe('a');
    expect(nextSelection('one', 'a', 'a', { allowEmpty: true })).toBeNull();
  });
  it("mode 'any' toggles, keeps order, honours max", () => {
    expect(nextSelection('any', [], 'a')).toEqual(['a']);
    expect(nextSelection('any', ['a', 'b'], 'a')).toEqual(['b']);
    expect(nextSelection('any', ['b'], 'a')).toEqual(['b', 'a']);
    expect(nextSelection('any', ['a', 'b'], 'c', { max: 2 })).toEqual(['a', 'b']);
    expect(nextSelection('any', ['a', 'b'], 'b', { max: 2 })).toEqual(['a']);
  });
  it('does not mutate the input', () => {
    const cur = ['a'];
    nextSelection('any', cur, 'b');
    expect(cur).toEqual(['a']);
  });
  it('isSelected/toSet normalise both shapes', () => {
    expect(isSelected('one', 'a', 'a')).toBe(true);
    expect(isSelected('any', ['a', 'b'], 'b')).toBe(true);
    expect(isSelected('any', null, 'b')).toBe(false);
    expect(toSet('one', '')).toEqual([]);
    expect(toSet('one', ['x', 'y'])).toEqual(['x']);
  });
  it('pickHint', () => {
    expect(pickHint('one')).toBe('Pick one');
    expect(pickHint('any')).toBe('Pick any');
    expect(pickHint('any', 3)).toBe('Pick up to 3');
  });
});

describe('state resolution', () => {
  it('state prop maps 1:1; booleans win', () => {
    expect(resolveState('on', {})).toEqual({ on: true, busy: false, invalid: false, disabled: false });
    expect(resolveState('loading', {}).busy).toBe(true);
    expect(resolveState('error', {}).invalid).toBe(true);
    expect(resolveState('disabled', {}).disabled).toBe(true);
    expect(resolveState('on', { selected: false }).on).toBe(false);
    expect(resolveState(undefined, {}).on).toBeUndefined();
    expect(resolveState('rest', {}).on).toBe(false);
  });
  it('dataState joins tokens or returns undefined', () => {
    expect(dataState([false, 'suggested', null])).toBe('suggested');
    expect(dataState(['empty', 'ancestor'])).toBe('empty ancestor');
    expect(dataState([false])).toBeUndefined();
  });
});
