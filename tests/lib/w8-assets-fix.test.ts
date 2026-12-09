// W8 fix lane `assets`: j-critic D1, D2, D8, D9, D10 (artifacts/w8-groups/J-critic.md).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';
import {
  dropHeldTrashed,
  filesListingPicture,
  generatedFileName,
  heldFromPictures,
  KEPT_FILE_SEGMENT,
  CANVAS_FILE_SEGMENT,
  keptPictures,
  markHeldTrashed,
  mergeProjectPictures,
  pictureUsage,
  pictureUsageIsFree,
  picturesFromNodes,
  renameHeld,
  restoreHeldFromTrash,
  sanitizeHeld,
  type HeldPicture,
} from '../../lib/pipeline/canvasPictures';
import { heldPictureUsage, startHeldPictureRecorder, type HeldRecorderStore } from '../../hooks/useCanvasPictures';
import {
  forgetHeldPictures,
  heldFileName,
  markTrashedEverywhere,
  readHeld,
  recordHeld,
  renameHeldPicture,
  restoreTrashedEverywhere,
  dropTrashedEverywhere,
  usageOf,
} from '../../pages/api/workspace/canvas-pictures-record';
import { restoreItem, trashItem } from '../../lib/storage/trash';
import type { FileNode } from '../../types';

vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));

const entry = (name: string, extra: Partial<HeldPicture> = {}): HeldPicture => ({
  key: `/generated/${name}`, src: `/generated/${name}`, name, nodeId: `n-${name}`, nodeTitle: 'Import Image', heldAt: 1, ...extra,
});
const nodeWith = (name: string) => ({ id: `n-${name}`, title: 'Import Image', params: { file: `/generated/${name}` }, variants: [] });

describe('D1 — who else uses a kept picture (Move file to Trash only when nobody)', () => {
  const records = { A: [entry('x.png')], B: [entry('x.png')], C: [entry('y.png')] };

  it('another project record that lists the file blocks the trash; this project\'s own record does not', () => {
    expect(pictureUsage('/generated/x.png', 'A', records, {})).toEqual({ records: ['B'], canvases: [] });
    expect(pictureUsage('/generated/y.png', 'C', records, {})).toEqual({ records: [], canvases: [] });
  });

  it('a canvas (any project, also this one) holding the file blocks it; trashed entries do not', () => {
    expect(pictureUsage('/generated/y.png', 'C', records, { A: [nodeWith('y.png')] }).canvases).toEqual(['A']);
    expect(pictureUsage('/generated/y.png', 'C', records, { C: [nodeWith('y.png')] }).canvases).toEqual(['C']);
    const trashedElsewhere = { C: [entry('y.png')], D: [entry('y.png', { trashedId: 'abc12345-x' })] };
    expect(pictureUsage('/generated/y.png', 'C', trashedElsewhere, {}).records).toEqual([]);
  });

  it('matches /api/files/generated and ?query URLs as the same file', () => {
    expect(pictureUsage('/api/files/generated/x.png?v=2', 'A', records, {}).records).toEqual(['B']);
    expect(generatedFileName('/generated/a%20b.png')).toBe('a b.png');
    expect(generatedFileName('/elsewhere/a.png')).toBe('');
  });

  it('a Library / folder row listing the file counts; display rows (canvas, kept) do not', () => {
    const roots: FileNode[] = [
      { id: 'lib', name: 'Library', type: 'folder', path: '/library', children: [
        { id: 'disk-y.png', name: 'y.png', type: 'file', path: '/library/y.png', asset: { id: 'disk-y.png', name: 'y.png', type: 'image', path: '/library/y.png', createdAt: 0, modifiedAt: 0, thumbnail: '/generated/y.png' } },
      ] },
      { id: 'p', name: 'Projects', type: 'folder', path: '/projects', children: [
        { id: 'k', name: 'z.png', type: 'file', path: `/projects/a${KEPT_FILE_SEGMENT}z`, asset: { id: 'k', name: 'z.png', type: 'image', path: '', createdAt: 0, modifiedAt: 0, thumbnail: '/generated/z.png' } },
        { id: 'c', name: 'z.png', type: 'file', path: `/projects/a${CANVAS_FILE_SEGMENT}n1`, asset: { id: 'c', name: 'z.png', type: 'image', path: '', createdAt: 0, modifiedAt: 0, thumbnail: '/generated/z.png' } },
      ] },
    ];
    expect(filesListingPicture(roots, '/generated/y.png')).toEqual(['/library/y.png']);
    expect(filesListingPicture(roots, '/generated/z.png')).toEqual([]);
    expect(pictureUsageIsFree({ records: [], canvases: [], listings: [] })).toBe(true);
    expect(pictureUsageIsFree({ records: [], canvases: [], listings: ['/library/y.png'] })).toBe(false);
  });

  it('usageOf reads every record and draft on disk and writes nothing', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'w8fix-usage-'));
    try {
      await recordHeld('projA', [entry('x.png')], dir);
      await recordHeld('projB', [entry('x.png')], dir);
      await fs.writeFile(path.join(dir, 'pipeline-projC-draft.json'), JSON.stringify({ nodes: [nodeWith('x.png')] }));
      const before = (await fs.readdir(dir)).sort();
      expect(await usageOf('/generated/x.png', 'projA', dir)).toEqual({ records: ['projB'], canvases: ['projC'] });
      expect(await usageOf('/generated/free.png', 'projA', dir)).toEqual({ records: [], canvases: [] });
      expect((await fs.readdir(dir)).sort()).toEqual(before);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('Remove from folder = forget the entry; the shared file stays on disk', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'w8fix-forget-'));
    try {
      const file = path.join(dir, 'x.png');
      await fs.writeFile(file, 'png');
      await recordHeld('projA', [entry('x.png')], dir);
      await recordHeld('projB', [entry('x.png')], dir);
      expect(await forgetHeldPictures('projA', ['/generated/x.png'], dir)).toEqual([]);
      expect(await readHeld('projB', dir)).toHaveLength(1);
      await expect(fs.access(file)).resolves.toBeUndefined();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('D2 — trash marks entries, restore brings them back, purge drops them', () => {
  it('pure: mark → hidden from kept rows → restore (same or new name) → visible again', () => {
    const record = [entry('x.png'), entry('y.png')];
    const marked = markHeldTrashed(record, 'x.png', 'trash-0001');
    expect(marked[0].trashedId).toBe('trash-0001');
    expect(marked[1].trashedId).toBeUndefined();
    expect(markHeldTrashed(marked, 'x.png', 'trash-0001')).toBe(marked);
    expect(keptPictures(marked, []).map((e) => e.name)).toEqual(['y.png']);
    const back = restoreHeldFromTrash(marked, 'trash-0001', '/generated/x.png');
    expect(back[0]).toEqual(entry('x.png'));
    const renamed = restoreHeldFromTrash(marked, 'trash-0001', `/generated/${encodeURIComponent('x (restored).png')}`);
    expect(generatedFileName(renamed[0].src)).toBe('x (restored).png');
    expect(renamed[0].key).toBe(renamed[0].src);
    // An unmarked entry of the same name (recorded after the trash) is not rewritten.
    const later = [...marked, entry('x.png', { key: 'later', nodeId: 'later' })];
    expect(restoreHeldFromTrash(later, 'trash-0001', '/generated/x%20(restored).png')[2].src).toBe('/generated/x.png');
    expect(dropHeldTrashed(marked, 'trash-0001').map((e) => e.name)).toEqual(['y.png']);
  });

  it('sanitizeHeld keeps a valid trashedId and drops junk / the computed `gone` flag', () => {
    const [a, b] = sanitizeHeld([
      { ...entry('a.png'), trashedId: 'mabc1234-0123456789ab', gone: true },
      { ...entry('b.png'), trashedId: '../../etc' },
    ]);
    expect(a.trashedId).toBe('mabc1234-0123456789ab');
    expect('gone' in a).toBe(false);
    expect(b.trashedId).toBeUndefined();
  });

  it('a gone entry gives no kept row in the project folder', () => {
    const roots: FileNode[] = [{ id: 'projects', name: 'Projects', type: 'folder', path: '/projects', children: [] }];
    const tree = mergeProjectPictures(roots, [{ id: 'p1', name: 'P' }], [{
      projectId: 'p1', projectName: 'P', updatedAt: 0, pictures: [], held: [entry('x.png', { gone: true }), entry('y.png')],
    }], null);
    expect(tree[0].children![0].children!.map((c) => c.name)).toEqual(['y.png']);
  });

  it('on disk: trash a file used by two projects → both hide it → restore → both list it again', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'w8fix-trash-'));
    const dirs = { generatedDir: path.join(root, 'generated'), trashDir: path.join(root, 'trash') };
    const held = path.join(root, 'held');
    try {
      await fs.mkdir(dirs.generatedDir, { recursive: true });
      await fs.writeFile(path.join(dirs.generatedDir, 'W8FIX_1.png'), 'png');
      await recordHeld('projA', [entry('W8FIX_1.png')], held);
      await recordHeld('projB', [entry('W8FIX_1.png'), entry('other.png')], held);
      const item = await trashItem({ filename: 'W8FIX_1.png', name: 'W8FIX_1.png', folderPath: '/projects/a' }, dirs);
      expect((await markTrashedEverywhere(item.filename!, item.id, held)).sort()).toEqual(['projA', 'projB']);
      expect(keptPictures(await readHeld('projA', held), [])).toEqual([]);
      expect(keptPictures(await readHeld('projB', held), []).map((e) => e.name)).toEqual(['other.png']);
      const restored = await restoreItem(item.id, dirs);
      await restoreTrashedEverywhere(restored.id, restored.url, held);
      expect(keptPictures(await readHeld('projA', held), []).map((e) => e.src)).toEqual(['/generated/W8FIX_1.png']);
      expect(keptPictures(await readHeld('projB', held), []).map((e) => e.name).sort()).toEqual(['W8FIX_1.png', 'other.png']);
      await expect(fs.access(path.join(dirs.generatedDir, 'W8FIX_1.png'))).resolves.toBeUndefined();
      // Purge: entries for a file deleted for good go away.
      const again = await trashItem({ filename: 'W8FIX_1.png', name: 'W8FIX_1.png', folderPath: '/x' }, dirs);
      await markTrashedEverywhere('W8FIX_1.png', again.id, held);
      await dropTrashedEverywhere(again.id, held);
      expect((await readHeld('projA', held))).toEqual([]);
      expect((await readHeld('projB', held)).map((e) => e.name)).toEqual(['other.png']);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('D9 — Rename on a kept row relabels the record entry', () => {
  it('pure + on disk', async () => {
    const record = [entry('x.png')];
    expect(renameHeld(record, '/generated/x.png', '  Hero shot ')[0].name).toBe('Hero shot');
    expect(renameHeld(record, '/generated/x.png', '   ')).toBe(record);
    expect(renameHeld(record, '/generated/nope.png', 'A')).toBe(record);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'w8fix-rename-'));
    try {
      await recordHeld('projA', record, dir);
      await renameHeldPicture('projA', '/generated/x.png', 'Hero shot', dir);
      const [renamed] = await readHeld('projA', dir);
      expect(renamed.name).toBe('Hero shot');
      expect(renamed.src).toBe('/generated/x.png');
      const roots: FileNode[] = [{ id: 'projects', name: 'Projects', type: 'folder', path: '/projects', children: [] }];
      const tree = mergeProjectPictures(roots, [{ id: 'projA', name: 'A' }], [{ projectId: 'projA', projectName: 'A', updatedAt: 0, pictures: [], held: [renamed] }], null);
      expect(tree[0].children![0].children!.map((c) => c.name)).toEqual(['Hero shot']);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('D8 / D2 / D10 — API routes against a temp workspace', () => {
  let root = '';
  let cwd: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'w8fix-api-'));
    await fs.mkdir(path.join(root, '.ars-data'), { recursive: true });
    await fs.mkdir(path.join(root, 'public', 'generated'), { recursive: true });
    cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.resetModules();
  });
  afterEach(async () => {
    cwd.mockRestore();
    await fs.rm(root, { recursive: true, force: true });
  });

  function call(handler: (req: NextApiRequest, res: NextApiResponse) => unknown, method: string, body?: unknown, query: Record<string, string> = {}) {
    let status = 0;
    let payload: unknown;
    const res = {
      setHeader: () => res,
      status(code: number) { status = code; return res; },
      json(data: unknown) { payload = data; return res; },
    } as unknown as NextApiResponse;
    const req = { method, body, query, headers: {}, socket: {} } as unknown as NextApiRequest;
    return Promise.resolve(handler(req, res)).then(() => ({ status, payload: payload as Record<string, unknown> }));
  }

  it('D10: GET canvas-pictures lists draft pictures as held but writes no file; POST seed writes', async () => {
    await fs.writeFile(path.join(root, 'public', 'generated', 'W8FIX_2.png'), 'png');
    await fs.writeFile(path.join(root, '.ars-data', 'pipeline-projA-draft.json'), JSON.stringify({ projectName: 'A', savedAt: 5, nodes: [nodeWith('W8FIX_2.png')] }));
    const { default: handler } = await import('../../pages/api/workspace/canvas-pictures');
    const before = (await fs.readdir(path.join(root, '.ars-data'))).sort();
    const got = await call(handler, 'GET');
    expect(got.status).toBe(200);
    const [project] = got.payload.projects as Array<{ held: HeldPicture[] }>;
    expect(project.held.map((e) => e.src)).toEqual(['/generated/W8FIX_2.png']);
    expect((await fs.readdir(path.join(root, '.ars-data'))).sort()).toEqual(before);
    const seeded = await call(handler, 'POST', { action: 'seed' });
    expect(seeded.payload).toEqual({ seeded: 1 });
    expect(await fs.readdir(path.join(root, '.ars-data'))).toContain(heldFileName('projA'));
  });

  it('D1/D10: once a record exists, a stale draft does not bring back a removed picture', async () => {
    await fs.writeFile(path.join(root, 'public', 'generated', 'W8FIX_4.png'), 'png');
    await fs.writeFile(path.join(root, '.ars-data', 'pipeline-projA-draft.json'), JSON.stringify({ projectName: 'A', savedAt: 5, nodes: [nodeWith('W8FIX_4.png')] }));
    const dir = path.join(root, '.ars-data');
    await recordHeld('projA', [entry('W8FIX_4.png')], dir);
    await forgetHeldPictures('projA', ['/generated/W8FIX_4.png'], dir);
    const { default: handler } = await import('../../pages/api/workspace/canvas-pictures');
    const [project] = (await call(handler, 'GET')).payload.projects as Array<{ held: HeldPicture[]; pictures: unknown[] }>;
    expect(project.held).toEqual([]);
    expect(project.pictures).toHaveLength(1); // still a canvas picture of that saved draft
  });

  it('D2 via the routes: trash flags the entry gone in GET, restore brings it back', async () => {
    await fs.writeFile(path.join(root, 'public', 'generated', 'W8FIX_3.png'), 'png');
    await fs.writeFile(path.join(root, '.ars-data', 'pipeline-projA-draft.json'), JSON.stringify({ projectName: 'A', savedAt: 5, nodes: [] }));
    await recordHeld('projA', [entry('W8FIX_3.png')], path.join(root, '.ars-data'));
    const { default: pictures } = await import('../../pages/api/workspace/canvas-pictures');
    const { default: trash } = await import('../../pages/api/trash/index');
    const held = async () => ((await call(pictures, 'GET')).payload.projects as Array<{ held: HeldPicture[] }>)[0].held;

    const trashed = await call(trash, 'POST', { action: 'trash', filename: 'W8FIX_3.png', name: 'W8FIX_3.png', folderPath: '/projects/a' });
    expect(trashed.status).toBe(200);
    const hidden = await held();
    expect(hidden).toHaveLength(1);
    expect(hidden[0].gone).toBe(true);
    expect(keptPictures(hidden, [])).toEqual([]);

    const id = (trashed.payload.item as { id: string }).id;
    expect((await call(trash, 'POST', { action: 'restore', id })).status).toBe(200);
    const back = await held();
    expect(back[0].gone).toBeUndefined();
    expect(back[0].trashedId).toBeUndefined();
    expect(keptPictures(back, []).map((e) => e.name)).toEqual(['W8FIX_3.png']);
  });
});

describe('Recorder — a picture deleted within the debounce is still recorded', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('collects at every change, not only at flush time', async () => {
    let state = { currentProjectId: 'p1' as string | null, nodes: [] as unknown[] };
    const subs = new Set<(s: typeof state, p: typeof state) => void>();
    const store: HeldRecorderStore = { getState: () => state, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); } };
    const set = (next: Partial<typeof state>) => { const prev = state; state = { ...state, ...next }; subs.forEach((fn) => fn(state, prev)); };
    const posted: Array<[string, string[]]> = [];
    const stop = startHeldPictureRecorder(store, {
      upload: async () => null,
      post: async (id, pics) => { posted.push([id, pics.map((p) => p.name)]); return true; },
      remember: () => undefined,
      delayMs: 50,
    });
    set({ nodes: [nodeWith('quick.png')] });
    set({ nodes: [] }); // deleted 0 ms later
    set({ currentProjectId: 'p2', nodes: [nodeWith('other.png')] });
    await vi.advanceTimersByTimeAsync(60);
    expect(posted).toEqual([['p1', ['quick.png']], ['p2', ['other.png']]]);
    stop();
  });
});

describe('D1 — client usage: the open project\'s live canvas overrides its stale draft', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const stub = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));

  it('stale draft of the open project no longer blocks once the live canvas lost the picture', async () => {
    stub({ records: [], canvases: ['open', 'other'] });
    expect(await heldPictureUsage('open', '/generated/x.png', { liveProjectId: 'open', liveCanvas: [], listings: [] }))
      .toEqual({ records: [], canvases: ['other'], listings: [] });
  });

  it('the live canvas still blocks when it holds the file; no live canvas = trust the draft', async () => {
    stub({ records: [], canvases: [] });
    const live = picturesFromNodes([nodeWith('x.png')]);
    expect((await heldPictureUsage('open', '/generated/x.png', { liveProjectId: 'open', liveCanvas: live }))!.canvases).toEqual(['open']);
    stub({ records: [], canvases: ['open'] });
    expect((await heldPictureUsage('open', '/generated/x.png', { liveProjectId: 'open' }))!.canvases).toEqual(['open']);
  });

  it('a failed check never reports the file as free', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 500 })));
    expect(await heldPictureUsage('open', '/generated/x.png', {})).toBeNull();
  });
});

// Guard: heldFromPictures shape unchanged (no trash fields on new entries).
it('new record entries carry no trash fields', () => {
  const [h] = heldFromPictures(picturesFromNodes([nodeWith('a.png')]), 1);
  expect(h.trashedId).toBeUndefined();
  expect(h.gone).toBeUndefined();
});
