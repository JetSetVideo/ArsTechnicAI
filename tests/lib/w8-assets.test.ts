import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  forgetHeld,
  heldFromPictures,
  isRecordableSrc,
  KEPT_FILE_SEGMENT,
  keptKeyFromPath,
  CANVAS_FILE_SEGMENT,
  keptPictures,
  mergeHeld,
  mergeProjectPictures,
  pictureKey,
  picturesFromNodes,
  sanitizeHeld,
  type CanvasProjectPictures,
  type HeldPicture,
} from '../../lib/pipeline/canvasPictures';
import { startHeldPictureRecorder, type HeldRecorderStore } from '../../hooks/useCanvasPictures';
import { forgetHeldPictures, readHeld, recordHeld, heldFileName } from '../../pages/api/workspace/canvas-pictures-record';
import type { FileNode } from '../../types';

const BIG_DATA = `data:image/png;base64,${'A'.repeat(1_500_000)}`;

const groupNodes = [
  { id: 'imp1', title: 'Import Image', params: { file: '/generated/imp-aaa-cat.webp' }, variants: [] },
  { id: 'imp2', title: 'Import Image', params: { file: '/generated/imp-bbb-dog.webp' }, variants: [] },
  { id: 'gen1', title: 'Restyle', variants: [{ id: 'v1', label: 'v1', image: '/generated/gen-ccc.png', updatedAt: 5 }] },
];
const otherNode = { id: 'keep', title: 'Import Image', params: { file: '/generated/imp-ddd-sky.webp' }, variants: [] };

const roots = (): FileNode[] => [{ id: 'projects', name: 'Projects', type: 'folder', path: '/projects', children: [] }];
const project = { id: 'proj-1', name: 'W8 assets sandbox' };

function folderOf(tree: FileNode[]): FileNode {
  return tree[0].children![0];
}

describe('G2 record — pure rules', () => {
  // R15.2 FIX F3 (BRK2-02): the sampled O(1) fingerprint let two different pictures share a key; data URLs are now
  // `data:<length>:<sha-256 of the whole data URL>` (memoised), so the format pin changed.
  it('pictureKey: files are their URL without query; data URLs get a whole-content SHA-256', () => {
    expect(pictureKey('/generated/a.png?v=2')).toBe('/generated/a.png');
    const k = pictureKey(BIG_DATA);
    expect(k).toMatch(/^data:\d+:[0-9a-f]{64}$/);
    expect(k.length).toBeLessThan(90);
    expect(pictureKey(BIG_DATA)).toBe(k);
    expect(pictureKey(BIG_DATA.slice(0, -10) + 'BBBBBBBBBB')).not.toBe(k);
  });

  it('never records inline data, blob or odd-scheme URLs', () => {
    expect(isRecordableSrc('/generated/a.webp')).toBe(true);
    expect(isRecordableSrc('https://cdn.example/a.png')).toBe(true);
    expect(isRecordableSrc(BIG_DATA)).toBe(false);
    expect(isRecordableSrc('data:image/png;base64,AAA')).toBe(false);
    expect(isRecordableSrc('blob:http://x/1')).toBe(false);
    expect(isRecordableSrc('javascript:alert(1).png')).toBe(false);
    expect(isRecordableSrc('//evil/a.png')).toBe(false);
    expect(isRecordableSrc('/generated/notes.txt')).toBe(false);
  });

  it('heldFromPictures keeps url + name + node title + time only', () => {
    const held = heldFromPictures(picturesFromNodes([...groupNodes, { id: 'd', title: 'Inline', params: { file: BIG_DATA } }]), 42);
    expect(held).toHaveLength(3);
    expect(Object.keys(held[0]).sort()).toEqual(['heldAt', 'key', 'name', 'nodeId', 'nodeTitle', 'src']);
    expect(held.every((h) => h.heldAt === 42 && !h.src.startsWith('data:'))).toBe(true);
    expect(JSON.stringify(held).length).toBeLessThan(1000);
  });

  it('mergeHeld only grows, keeps first heldAt, reports changed', () => {
    const a = heldFromPictures(picturesFromNodes(groupNodes), 1);
    const first = mergeHeld([], a);
    expect(first.changed).toBe(true);
    const again = mergeHeld(first.pictures, heldFromPictures(picturesFromNodes(groupNodes), 99));
    expect(again.changed).toBe(false);
    expect(again.pictures.every((p) => p.heldAt === 1)).toBe(true);
    // An empty canvas never shrinks the record.
    expect(mergeHeld(first.pictures, []).pictures).toHaveLength(3);
  });

  it('forgetHeld drops by key or src (Explorer delete only)', () => {
    const held = heldFromPictures(picturesFromNodes(groupNodes), 1);
    expect(forgetHeld(held, ['/generated/imp-aaa-cat.webp']).map((h) => h.nodeId)).toEqual(['imp2', 'gen1']);
    expect(forgetHeld(held, [held[2].key])).toHaveLength(2);
  });

  it('sanitizeHeld rejects junk and data URLs from untrusted JSON', () => {
    const out = sanitizeHeld([
      { src: '/generated/a.png', name: 'a.png', nodeId: 'n', nodeTitle: 't', heldAt: 3 },
      { src: BIG_DATA, name: 'x' },
      { src: 12 },
      null,
      'nope',
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].key).toBe('/generated/a.png');
    expect(sanitizeHeld({})).toEqual([]);
  });

  it('keptPictures hides what is still on the canvas (by key, src or file name)', () => {
    const held = heldFromPictures(picturesFromNodes([...groupNodes, otherNode]), 1);
    const onCanvas = picturesFromNodes([otherNode, { id: 'x', title: 'Gen', variants: [{ id: 'v', image: '/api/files/generated/gen-ccc.png' }] }]);
    expect(keptPictures(held, onCanvas).map((h) => h.nodeId)).toEqual(['imp1', 'imp2']);
  });

  it('a data-URL picture uploaded as a file is not listed twice while its node is on the canvas', () => {
    const node = { id: 'd', title: 'Inline', params: { file: BIG_DATA } };
    const held: HeldPicture[] = [{ key: pictureKey(BIG_DATA), src: '/generated/imp-eee-inline.webp', name: 'imp-eee-inline.webp', nodeId: 'd', nodeTitle: 'Inline', heldAt: 1 }];
    expect(keptPictures(held, picturesFromNodes([node]))).toEqual([]);
    expect(keptPictures(held, [])).toHaveLength(1);
  });
});

describe('G2 — deleting a group keeps its pictures in the project folder', () => {
  const held = heldFromPictures(picturesFromNodes([...groupNodes, otherNode]), 10);
  const saved = (nodes: typeof groupNodes): CanvasProjectPictures[] => [{
    projectId: project.id, projectName: project.name, updatedAt: 1, pictures: picturesFromNodes(nodes), held,
  }];

  it('before the delete: 4 canvas rows, no kept rows', () => {
    const tree = mergeProjectPictures(roots(), [project], saved([...groupNodes, otherNode]), {
      id: project.id, name: project.name, path: '', pictures: picturesFromNodes([...groupNodes, otherNode]), loaded: true,
    });
    const rows = folderOf(tree).children!;
    expect(rows.filter((r) => r.path.includes(CANVAS_FILE_SEGMENT))).toHaveLength(4);
    expect(rows.filter((r) => r.path.includes(KEPT_FILE_SEGMENT))).toHaveLength(0);
  });

  it('after the delete (live canvas): the 3 group pictures stay as kept rows', () => {
    const tree = mergeProjectPictures(roots(), [project], saved([otherNode]), {
      id: project.id, name: project.name, path: '', pictures: picturesFromNodes([otherNode]), loaded: true,
    });
    const rows = folderOf(tree).children!;
    expect(rows.filter((r) => r.path.includes(CANVAS_FILE_SEGMENT)).map((r) => r.name)).toEqual(['imp-ddd-sky.webp']);
    const kept = rows.filter((r) => r.path.includes(KEPT_FILE_SEGMENT));
    expect(kept.map((r) => r.name).sort()).toEqual(['gen-ccc.png', 'imp-aaa-cat.webp', 'imp-bbb-dog.webp']);
    expect(kept.every((r) => r.asset?.thumbnail?.startsWith('/generated/'))).toBe(true);
    expect(kept.map((r) => keptKeyFromPath(r.path)).sort()).toEqual(['/generated/gen-ccc.png', '/generated/imp-aaa-cat.webp', '/generated/imp-bbb-dog.webp']);
    expect(kept.every((r) => r.asset?.metadata?.projectIds?.[0] === project.id)).toBe(true);
    expect(keptKeyFromPath('/projects/x/~canvas/n1')).toBeNull();
  });

  it('after a reload (no open canvas, saved draft only): still listed', () => {
    const tree = mergeProjectPictures(roots(), [project], saved([otherNode]), null);
    expect(folderOf(tree).children!.length).toBe(4);
  });

  it('deleting EVERY node: a loaded empty canvas no longer shows stale canvas rows, kept rows remain', () => {
    const tree = mergeProjectPictures(roots(), [project], saved([...groupNodes, otherNode]), {
      id: project.id, name: project.name, path: '', pictures: [], loaded: true,
    });
    const rows = folderOf(tree).children!;
    expect(rows.filter((r) => r.path.includes(CANVAS_FILE_SEGMENT))).toHaveLength(0);
    expect(rows.filter((r) => r.path.includes(KEPT_FILE_SEGMENT))).toHaveLength(4);
  });

  it('a kept picture already listed in a nested folder (disk-scan Generated) is not listed twice', () => {
    const r = roots();
    r[0].children = [{
      id: 'f', name: project.name, type: 'folder', path: '/projects/w8-assets-sandbox', children: [{
        id: 'g', name: 'Generated', type: 'folder', path: '/projects/w8-assets-sandbox/generated', children: [{
          id: 'x', name: 'imp-bbb-dog.webp', type: 'file', path: '/projects/w8-assets-sandbox/generated/imp-bbb-dog.webp',
          asset: { id: 'x', name: 'imp-bbb-dog.webp', type: 'image', path: '/projects/w8-assets-sandbox/generated/imp-bbb-dog.webp', createdAt: 1, modifiedAt: 1, thumbnail: '/generated/imp-bbb-dog.webp' },
        }],
      }],
    }];
    const tree = mergeProjectPictures(r, [project], saved([otherNode]), null);
    const kept = folderOf(tree).children!.filter((c) => c.path.includes(KEPT_FILE_SEGMENT)).map((c) => c.name).sort();
    expect(kept).toEqual(['gen-ccc.png', 'imp-aaa-cat.webp']);
  });

  it('a kept picture already listed as a folder file is not listed twice', () => {
    const r = roots();
    r[0].children = [{
      id: 'f', name: project.name, type: 'folder', path: '/projects/w8-assets-sandbox', children: [{
        id: 'x', name: 'imp-aaa-cat.webp', type: 'file', path: '/projects/w8-assets-sandbox/imp-aaa-cat.webp',
        asset: { id: 'x', name: 'imp-aaa-cat.webp', type: 'image', path: '/projects/w8-assets-sandbox/imp-aaa-cat.webp', createdAt: 1, modifiedAt: 1, thumbnail: '/api/files/generated/imp-aaa-cat.webp' },
      }],
    }];
    const tree = mergeProjectPictures(r, [project], saved([otherNode]), null);
    const names = folderOf(tree).children!.map((c) => c.name);
    expect(names.filter((n) => n === 'imp-aaa-cat.webp')).toHaveLength(1);
  });
});

describe('G2 — record file on disk', () => {
  let dir = '';
  beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'w8-assets-')); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('record → read → forget round trip; writes small JSON; never deletes a file', async () => {
    const pic = path.join(dir, 'imp-aaa-cat.webp');
    await fs.writeFile(pic, 'x');
    const held = heldFromPictures(picturesFromNodes(groupNodes), 7);
    expect(await recordHeld('proj-1', held, dir)).toHaveLength(3);
    // Concurrent writers do not lose entries.
    await Promise.all([
      recordHeld('proj-1', heldFromPictures(picturesFromNodes([otherNode]), 8), dir),
      recordHeld('proj-1', [{ key: '/generated/z.png', src: '/generated/z.png', name: 'z.png', nodeId: 'z', nodeTitle: 'Z', heldAt: 9 }], dir),
    ]);
    expect(await readHeld('proj-1', dir)).toHaveLength(5);
    const raw = await fs.readFile(path.join(dir, heldFileName('proj-1')), 'utf-8');
    expect(raw.length).toBeLessThan(2000);
    expect(raw).not.toContain('data:');
    expect(await forgetHeldPictures('proj-1', ['/generated/z.png'], dir)).toHaveLength(4);
    await expect(fs.access(pic)).resolves.toBeUndefined();
  });

  it('refuses unsafe project ids and data URLs', async () => {
    expect(await recordHeld('../etc', heldFromPictures(picturesFromNodes(groupNodes), 1), dir)).toEqual([]);
    await recordHeld('p2', [{ key: 'k', src: BIG_DATA, name: 'n', nodeId: 'n', nodeTitle: 't', heldAt: 1 }], dir);
    expect(await readHeld('p2', dir)).toEqual([]);
  });
});

describe('G2 — canvas recorder', () => {
  function fakeStore(initial: { currentProjectId: string | null; nodes: unknown[] }) {
    let state = initial;
    const subs = new Set<(s: typeof state, p: typeof state) => void>();
    const store: HeldRecorderStore & { set(next: Partial<typeof state>): void } = {
      getState: () => state,
      subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
      set(next) { const prev = state; state = { ...state, ...next }; subs.forEach((fn) => fn(state, prev)); },
    };
    return store;
  }

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('records canvas pictures, uploads data URLs once, and keeps them after the nodes go', async () => {
    const store = fakeStore({ currentProjectId: 'proj-1', nodes: [...groupNodes, { id: 'd', title: 'Inline', params: { file: BIG_DATA } }] });
    const posted: HeldPicture[] = [];
    const remembered: HeldPicture[] = [];
    const upload = vi.fn(async () => '/generated/imp-eee-inline.webp');
    const stop = startHeldPictureRecorder(store, {
      upload,
      post: async (_id, pictures) => { posted.push(...pictures); return true; },
      remember: (_id, pictures) => { remembered.push(...pictures); },
      delayMs: 10,
      now: () => 100,
    });
    await vi.advanceTimersByTimeAsync(20);
    expect(posted.map((p) => p.src).sort()).toEqual([
      '/generated/gen-ccc.png', '/generated/imp-aaa-cat.webp', '/generated/imp-bbb-dog.webp', '/generated/imp-eee-inline.webp',
    ]);
    expect(posted.find((p) => p.src.includes('inline'))!.key).toBe(pictureKey(BIG_DATA));
    expect(remembered).toHaveLength(4);
    // Delete the group: nothing new to send, nothing removed.
    store.set({ nodes: [{ id: 'd', title: 'Inline', params: { file: BIG_DATA } }] });
    await vi.advanceTimersByTimeAsync(20);
    expect(posted).toHaveLength(4);
    expect(upload).toHaveBeenCalledTimes(1);
    // A new picture arrives later: only it is sent.
    store.set({ nodes: [otherNode] });
    await vi.advanceTimersByTimeAsync(20);
    expect(posted.map((p) => p.nodeId).slice(4)).toEqual(['keep']);
    stop();
  });

  it('retries when the post fails, and switches project ids', async () => {
    const store = fakeStore({ currentProjectId: 'a', nodes: [otherNode] });
    let ok = false;
    const calls: string[] = [];
    const stop = startHeldPictureRecorder(store, {
      upload: async () => null,
      post: async (id) => { calls.push(id); return ok; },
      remember: () => undefined,
      delayMs: 5,
    });
    await vi.advanceTimersByTimeAsync(10);
    ok = true;
    store.set({ nodes: [otherNode, groupNodes[0]] });
    await vi.advanceTimersByTimeAsync(10);
    store.set({ currentProjectId: 'b', nodes: [groupNodes[1]] });
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual(['a', 'a', 'b']);
    stop();
  });
});
