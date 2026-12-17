// R15 FIX lane SHEET — ADV-02 (other-folder save never copies into the library), BRK-08 (server folder check before
// the paid call), BRK-07 (non-Latin names keep a readable file name), BRK-04 (2nd click of a maker dblclick is
// swallowed), ADV-06 (made card revealed), ADV-07 (maker wires from the Edit tab's own card).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { usePipelineStore } from '../../stores/pipelineStore';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { sheetNextName, sheetStem } from '../../lib/pipeline/runners/characterSheet';
import { libraryStem } from '../../lib/files/outputName';
import { latinName } from '../../lib/files/translit';
import { savedPictureUrl } from '../../lib/files/saveClient';
import { handleSaveOutput } from '../../pages/api/pipeline/save-output';
import { FOLLOW_UP_MS, isFollowUpPress, swallowFollowUpClicks } from '../../components/workshop/edit/clickGuard';
import { shownInside } from '../../components/workshop/edit/makeNode';
import { PNG, edge, mara, node } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;
const S = () => usePipelineStore.getState();
const src = (f: string) => readFileSync(path.join(process.cwd(), f), 'utf8');

describe('BRK-07 — a non-Latin character name keeps a readable library file name', () => {
  it('Cyrillic, Greek, Korean, Japanese kana are spelled in Latin; accents still dropped', () => {
    expect(latinName('Мара Восс')).toBe('Mara Voss');
    expect(latinName('Ζωή')).toBe('Zoi');
    expect(latinName('김민준')).toBe('gimminjun');
    expect(latinName('さくら')).toBe('sakura');
    expect(latinName('キョウコ')).toBe('kyouko');
    expect(latinName('Jürgen Øst')).toBe('Jurgen Ost');
    expect(libraryStem('é_{v}')).toBe('e_{v}');
  });
  it('letters with no table (Chinese) keep a unique code — two names never share \"sheet_vN\"', () => {
    const a = sheetStem({}, { name: '李雷', n: 1, node: 'Character Sheet' });
    const b = sheetStem({}, { name: '韩梅梅', n: 1, node: 'Character Sheet' });
    expect(a).toBe('u674e-u96f7_sheet_v{v}');
    expect(b).not.toBe(a);
    expect(a).not.toBe('sheet_v{v}');
    expect(sheetStem({}, { name: 'Мара Восс', n: 1 })).toBe('Mara-Voss_sheet_v{v}');
  });
  it('the panel preview says the same name the run writes; another folder keeps the real letters', () => {
    const sheet = node('s', 'character-sheet-gen', [], { params: {} });
    expect(sheetNextName(sheet, { name: '김민준' })).toBe('gimminjun_sheet_v1.png');
    expect(sheetStem({ saveTo: 'folder', folder: '~/Sheets' }, { name: '李雷', n: 1 })).toBe('李雷_sheet_v{v}');
  });
});

describe('Sheet runs (fetch faked; every call counted)', () => {
  let calls: { url: string; body: Record<string, unknown> }[] = [];
  let checkStatus = 200;
  beforeEach(() => {
    S().clearAll();
    calls = [];
    checkStatus = 200;
    vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
      const url = String(u);
      const body = JSON.parse(String(init?.body ?? '{}'));
      calls.push({ url, body });
      if (url.includes('/api/pipeline/save-output')) {
        if (body.checkOnly) {
          return checkStatus === 200
            ? new Response(JSON.stringify({ ok: true, folder: '/Users/me/Sheets', library: false }), { status: 200 })
            : new Response(JSON.stringify({ error: 'Local folders are available to the machine owner only' }), { status: checkStatus });
        }
        const fileName = `${String(body.stem).replace('{v}', '1')}.${body.format}`;
        return new Response(JSON.stringify({ fileName, outputPath: `/Users/me/Sheets/${fileName}`, folder: '/Users/me/Sheets', thumb: 'data:image/jpeg;base64,AAAA', library: false, width: 8, height: 8 }), { status: 200 });
      }
      return new Response(JSON.stringify({ dataUrl: PNG, model: 'gemini-3.1-flash-image' }), { status: 200 });
    }));
  });
  afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });

  const scene = (params: Record<string, unknown> = {}) => {
    let b = addRefs(mara(), [{ url: `${PNG}#1` }], ids);
    b = { ...b, heroRefId: b.refs[0].id };
    const char = withBible(node('char', 'character-profile'), b);
    const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', ...params } });
    usePipelineStore.setState({ nodes: [char, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character')] });
  };
  const count = (part: string) => calls.filter((c) => c.url.includes(part)).length;
  const FOLDER = { saveTo: 'folder', folder: '~/Sheets' };

  it('BRK-08: the server refuses the folder → 0 paid calls, \"Not run … nothing was sent\" on the card', async () => {
    scene(FOLDER);
    checkStatus = 403;
    await S().runNode('sheet', 'k');
    expect(count('/api/pipeline/generate')).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ checkOnly: true, saveTo: 'folder', folder: '~/Sheets' });
    const sheet = S().nodes.find((x) => x.id === 'sheet')!;
    expect(sheet.error).toMatch(/^Not run: Local folders are available to the machine owner only — nothing was sent to the model\.$/);
    expect(sheet.variants).toHaveLength(0);
  });

  it('BRK-08: the check comes BEFORE the paid call; a project-library save asks nothing extra', async () => {
    scene(FOLDER);
    await S().runNode('sheet', 'k');
    expect(calls.map((c) => (c.body.checkOnly ? 'check' : c.url.replace('/api/pipeline/', '')))).toEqual(['check', 'generate', 'save-output']);
    calls = [];
    scene();
    await S().runNode('sheet', 'k');
    expect(calls.some((c) => c.body.checkOnly)).toBe(false);
    expect(count('/api/pipeline/generate')).toBe(1);
  });

  it('ADV-02: an other-folder save is shown from that file — never the inline thumb the autosave would copy', async () => {
    scene(FOLDER);
    await S().runNode('sheet', 'k');
    const v = S().nodes.find((x) => x.id === 'sheet')!.variants[0];
    expect(v.image).toBe(`/api/pipeline/save-output?file=${encodeURIComponent('/Users/me/Sheets/Mara-Voss_sheet_v1.png')}`);
    expect(v.image?.startsWith('data:')).toBe(false);
    expect(v.meta).toMatchObject({ outputPath: '/Users/me/Sheets/Mara-Voss_sheet_v1.png', folder: '/Users/me/Sheets' });
    expect(v.meta?.url).toBeUndefined();
    expect(savedPictureUrl({ url: '/generated/a.png', outputPath: '/x/a.png' })).toBe('/generated/a.png');
  });
});

describe('save-output route: checkOnly + read back an other-folder picture', () => {
  const owner = { kind: 'local' } as never;
  const viewer = { kind: 'user', roles: ['USER'], userId: 'u1' } as never;
  let root = '';
  let lib = '';
  let prevDir: string | undefined;
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.homedir(), '.ars-r15-fix-sheet-'));
    lib = path.join(root, 'generated');
    await fs.mkdir(lib, { recursive: true });
    prevDir = process.env.ARS_GENERATED_DIR;
    process.env.ARS_GENERATED_DIR = lib;
  });
  afterAll(async () => {
    if (prevDir === undefined) delete process.env.ARS_GENERATED_DIR; else process.env.ARS_GENERATED_DIR = prevDir;
    if (root) await fs.rm(root, { recursive: true, force: true });
  });
  function mockRes() {
    const res: any = { statusCode: 0, body: undefined, headers: {}, ended: false };
    res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
    res.status = (c: number) => { res.statusCode = c; return res; };
    res.json = (b: unknown) => { res.body = b; return res; };
    res.end = () => { res.ended = true; return res; };
    return res;
  }
  const post = async (body: Record<string, unknown>, who = owner) => {
    const res = mockRes();
    await handleSaveOutput({ method: 'POST', headers: {}, body } as never, res, who);
    return res;
  };

  it('checkOnly: owner 200 with the folder, nothing written; non-owner 403; system folder 400', async () => {
    const shop = path.join(root, 'Shop');
    const ok = await post({ kind: 'image', stem: 'check', format: 'png', saveTo: 'folder', folder: shop, checkOnly: true });
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, folder: shop, library: false });
    await expect(fs.stat(shop)).rejects.toThrow();
    expect((await post({ kind: 'image', stem: 'check', saveTo: 'folder', folder: shop, checkOnly: true }, viewer)).statusCode).toBe(403);
    expect((await post({ kind: 'image', stem: 'check', saveTo: 'folder', folder: '/etc', checkOnly: true })).statusCode).toBe(400);
    expect(await fs.readdir(lib)).toEqual([]);
  });

  it('GET ?file= serves a saved picture to the owner only, pictures only, no system folders', async () => {
    const shop = path.join(root, 'Out');
    const buf = await sharp({ create: { width: 8, height: 6, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
    const saved = await post({ kind: 'image', data: `data:image/png;base64,${buf.toString('base64')}`, stem: 'Mara_sheet_v{v}', format: 'png', saveTo: 'folder', folder: shop });
    expect(saved.statusCode).toBe(200);
    const head = mockRes();
    await handleSaveOutput({ method: 'HEAD', headers: {}, query: { file: saved.body.outputPath } } as never, head, owner);
    expect(head.statusCode).toBe(200);
    expect(head.headers['Content-Type']).toBe('image/png');
    expect(Number(head.headers['Content-Length'])).toBeGreaterThan(0);
    const no = mockRes();
    await handleSaveOutput({ method: 'GET', headers: {}, query: { file: saved.body.outputPath } } as never, no, viewer);
    expect(no.statusCode).toBe(403);
    const txt = path.join(shop, 'notes.txt');
    await fs.writeFile(txt, 'secret');
    const bad = mockRes();
    await handleSaveOutput({ method: 'GET', headers: {}, query: { file: txt } } as never, bad, owner);
    expect(bad.statusCode).toBe(400);
    const sys = mockRes();
    await handleSaveOutput({ method: 'GET', headers: {}, query: { file: '/etc/hosts.png' } } as never, sys, owner);
    expect(sys.statusCode).toBe(400);
    const gone = mockRes();
    await handleSaveOutput({ method: 'GET', headers: {}, query: { file: path.join(shop, 'gone.png') } } as never, gone, owner);
    expect(gone.statusCode).toBe(404);
    expect(await fs.readdir(lib)).toEqual([]);
  });
});

describe('BRK-04 — the 2nd click of a maker double-click is swallowed', () => {
  it('pure rule: same spot inside the double-click time only', () => {
    const at = { x: 100, y: 200, t: 1000 };
    expect(isFollowUpPress(at, { x: 102, y: 203, t: 1200 })).toBe(true);
    expect(isFollowUpPress(at, { x: 100, y: 200, t: 1000 + FOLLOW_UP_MS + 1 })).toBe(false);
    expect(isFollowUpPress(at, { x: 140, y: 200, t: 1100 })).toBe(false);
    expect(isFollowUpPress(null, { x: 100, y: 200, t: 1100 })).toBe(false);
  });
  it('capture listener stops the press at the same spot before the new panel sees it; elsewhere passes', () => {
    const win = Object.assign(new EventTarget(), { setTimeout: (fn: () => void) => { void fn; return 0; } }) as unknown as Window;
    const remove = swallowFollowUpClicks(50, 60, win);
    const seen: string[] = [];
    win.addEventListener('click', (e) => seen.push(`${(e as MouseEvent).clientX}`));
    const press = (x: number, y: number) => {
      const e = new Event('click', { cancelable: true });
      Object.defineProperties(e, { clientX: { value: x }, clientY: { value: y } });
      win.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(press(51, 61)).toBe(true);
    expect(press(300, 60)).toBe(false);
    expect(seen).toEqual(['300']);
    remove();
    press(50, 60);
    expect(seen).toEqual(['300', '50']);
    expect(swallowFollowUpClicks(0, 0, win)).toBeTypeOf('function');
  });
  it('the Edit tab ignores a click with detail ≥ 2 and arms the guard on the first', () => {
    const s = src('components/workshop/edit/EditPanel.tsx');
    expect(s).toMatch(/if \(e\.detail >= 2\) return;\s*swallowFollowUpClicks\(e\.clientX, e\.clientY\);\s*void make\(t\);/);
  });
});

describe('ADV-06 / ADV-07 — made card revealed, wired from the Edit tab\'s own card', () => {
  it('shownInside: a card past the bottom / under the inspector is not shown', () => {
    const view = { left: 0, top: 50, right: 1116, bottom: 900 };
    expect(shownInside({ left: 400, top: 300, right: 692, bottom: 500 }, view)).toBe(true);
    expect(shownInside({ left: 814, top: 882, right: 1106, bottom: 1082 }, view)).toBe(false);
    expect(shownInside({ left: 1000, top: 300, right: 1292, bottom: 500 }, view)).toBe(false);
  });
  it('spawnToolNode wires from the Edit tab card by id, opens Params, then reveals with the shared helper', () => {
    const s = src('components/workshop/edit/makeNode.ts');
    expect(s).toMatch(/nodes\.find\(\(n\) => n\.id === node\.id\) \?\? node/);
    expect(s).toMatch(/openInspectorTab\?\.\(made\.id, 'params'\);\s*revealMadeCard\(source\.id, made\.id\);/);
    expect(s).toContain("import { revealCards } from '../film/links/revealCards';");
  });
});
