/**
 * Explorer import used to persist the full base64 picture into localStorage and crash with an
 * unhandled QuotaExceededError. Persist must slim big inline pictures and never throw.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { slimAssetsForStorage, useFileStore } from '@/stores/fileStore';

const BIG = `data:image/png;base64,${'A'.repeat(300_000)}`;
const THUMB = `data:image/jpeg;base64,${'B'.repeat(20_000)}`;

describe('slimAssetsForStorage', () => {
  it('drops big inline pictures, keeps thumbnails and file URLs', () => {
    const out = slimAssetsForStorage([
      ['a', { id: 'a', dataUrl: BIG, thumbnail: THUMB }],
      ['b', { id: 'b', dataUrl: '/generated/imp-1.webp', thumbnail: THUMB }],
    ]);
    expect(out[0][1]).toEqual({ id: 'a', thumbnail: THUMB });
    expect(out[1][1]).toEqual({ id: 'b', dataUrl: '/generated/imp-1.webp', thumbnail: THUMB });
  });
  it('force drops every inline picture', () => {
    expect(slimAssetsForStorage([['a', { id: 'a', thumbnail: THUMB }]], true)[0][1]).toEqual({ id: 'a' });
  });
});

describe('fileStore persist under a full localStorage', () => {
  const calls: [string, string][] = [];
  beforeEach(() => {
    calls.length = 0;
    // Quota: refuse any write over 100 KB, like a nearly-full origin.
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      calls.push([k, v]);
      if (v.length > 100_000) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      original(k, v);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('adding a huge inline asset does not throw, and the slim copy is saved', () => {
    const asset = {
      id: 'q1', name: 'photo.png', type: 'image' as const, path: '/library/photo.png', size: 1,
      createdAt: 1, modifiedAt: 1, width: 10, height: 10, dataUrl: BIG, thumbnail: THUMB, metadata: {},
    };
    expect(() => useFileStore.getState().addAssetToFolder(asset as never, '/library')).not.toThrow();
    // The full write really hit the quota first (the path that used to crash)…
    expect(calls.some(([, v]) => v.length > 100_000)).toBe(true);
    // …and a slim copy (no base64 photo) was saved after it.
    expect(calls.some(([k, v]) => k.includes('file') && v.length <= 100_000 && v.includes('photo.png'))).toBe(true);
  });
});
