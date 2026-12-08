import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { runExpand, featherAlpha, type ExpandResult, type ExpandPlan } from '@/lib/expand/server';
import { listPictures } from '@/lib/expand/api';
import { cleanUserPath, assertReadableImagePath } from '@/lib/expand/paths';
import { makeGeminiCaller, type ModelCall, type ModelCaller } from '@/lib/expand/gemini';

// Real files in a temp folder under $HOME (macOS tmp lives in /var, which the
// path guard refuses on purpose).
let dir = '';
const calls: ModelCall[] = [];

/** Stand-in model: answers with a solid red picture of the requested shape, 1K-ish. */
const fakeModel: ModelCaller = async (call) => {
  calls.push(call);
  const [a, b] = call.aspectRatio.split(':').map(Number);
  const w = 1024;
  const h = Math.round((1024 * b) / a);
  const image = await sharp({ create: { width: w, height: h, channels: 3, background: { r: 255, g: 0, b: 0 } } }).png().toBuffer();
  return { image, mime: 'image/png', model: 'fake-model' };
};

async function pixel(file: string, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
}

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.homedir(), '.ars-expand-test-'));
  await fs.mkdir(path.join(dir, 'Holiday Photos'));
  // 400×300 blue picture (PNG) and a 300×300 green one (JPEG) in a folder with a space.
  await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 0, g: 0, b: 255 } } })
    .png().toFile(path.join(dir, 'Holiday Photos', 'beach.png'));
  await sharp({ create: { width: 300, height: 300, channels: 3, background: { r: 0, g: 200, b: 0 } } })
    .jpeg({ quality: 95 }).toFile(path.join(dir, 'Holiday Photos', 'forest.jpg'));
  await fs.writeFile(path.join(dir, 'Holiday Photos', 'notes.txt'), 'not a picture');
});

afterAll(async () => {
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

describe('runExpand (sharp pipeline, fake model)', () => {
  it('expands to 16:9 beside the original, keeps the original pixels, fills the new area', async () => {
    const src = path.join(dir, 'Holiday Photos', 'beach.png');
    const before = await fs.readFile(src);
    calls.length = 0;
    const r = await runExpand({ source: { path: src }, size: 'ratio-16-9', feather: 8 }, { callModel: fakeModel, apiKey: 'k' }) as ExpandResult;

    expect(r.outputPath).toBe(path.join(dir, 'Holiday Photos', 'beach_expanded_533x300.png'));
    const meta = await sharp(r.outputPath).metadata();
    expect([meta.width, meta.height]).toEqual([533, 300]);
    // centre = original blue, far left/right = generated red
    expect(await pixel(r.outputPath, 266, 150)).toEqual([0, 0, 255]);
    expect(await pixel(r.outputPath, 3, 150)).toEqual([255, 0, 0]);
    expect(await pixel(r.outputPath, 529, 150)).toEqual([255, 0, 0]);
    // the seam is a ramp inside the original's edge, not outside it
    const seam = await pixel(r.outputPath, r.rect.x + 2, 150);
    expect(seam[0]).toBeGreaterThan(0);
    expect(seam[2]).toBeGreaterThan(0);
    // source untouched
    expect(Buffer.compare(before, await fs.readFile(src))).toBe(0);
    // model got one grey-padded frame of the right shape
    expect(calls).toHaveLength(1);
    expect(calls[0].aspectRatio).toBe('16:9');
    expect(calls[0].prompt).toContain('left and right sides');
    const up = await sharp(calls[0].image.data).metadata();
    expect((up.width ?? 0) / (up.height ?? 1)).toBeCloseTo(16 / 9, 1);
    expect(r.thumb.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(r.model).toBe('fake-model');
  });

  it('never overwrites: a second run writes name_2', async () => {
    const src = path.join(dir, 'Holiday Photos', 'beach.png');
    const r = await runExpand({ source: { path: src }, size: 'ratio-16-9' }, { callModel: fakeModel, apiKey: 'k' }) as ExpandResult;
    expect(r.fileName).toBe('beach_expanded_533x300_2.png');
  });

  it('keeps JPEG as JPEG, honours a moved/scaled original, writes into a sub-folder', async () => {
    const src = path.join(dir, 'Holiday Photos', 'forest.jpg');
    const r = await runExpand({
      source: { path: src }, size: 'custom', customWidth: 1200, customHeight: 600,
      placement: { x: 0.25, y: 0.5, scale: 2 }, saveTo: 'subfolder', subfolder: '../escape/wide',
      nameTemplate: '{name}-{ratio}', feather: 0,
    }, { callModel: fakeModel, apiKey: 'k' }) as ExpandResult;
    expect(r.folder).toBe(path.join(dir, 'Holiday Photos', '.._escape_wide'.replace(/^\.+/, '')));
    expect(r.fileName).toBe('forest-2x1.jpg');
    expect(r.rect).toEqual({ x: 0, y: 0, w: 600, h: 600 });
    const g = await pixel(r.outputPath, 300, 300);
    expect(g[1]).toBeGreaterThan(150);
    expect(g[0]).toBeLessThan(40);
    const red = await pixel(r.outputPath, 1000, 300);
    expect(red[0]).toBeGreaterThan(200);
  });

  it('skips the model when the original already covers the canvas', async () => {
    calls.length = 0;
    const src = path.join(dir, 'Holiday Photos', 'beach.png');
    const r = await runExpand({ source: { path: src }, size: 'custom', customWidth: 200, customHeight: 200, placement: { x: 0.5, y: 0.5, scale: 2 } },
      { callModel: fakeModel, apiKey: '' }) as ExpandResult;
    expect(calls).toHaveLength(0);
    expect(r.generated).toBe(false);
    expect(await pixel(r.outputPath, 100, 100)).toEqual([0, 0, 255]);
  });

  it('dry run plans without calling the model or writing', async () => {
    calls.length = 0;
    const src = path.join(dir, 'Holiday Photos', 'beach.png');
    const before = await fs.readdir(path.join(dir, 'Holiday Photos'));
    const plan = await runExpand({ source: { path: src }, size: 'px-1080x1920', dryRun: true }, { callModel: fakeModel, apiKey: '' }) as ExpandPlan;
    expect(plan.canvas).toEqual({ w: 1080, h: 1920 });
    expect(plan.frame.ratio).toBe('9:16');
    expect(plan.fileName).toBe('beach_expanded_1080x1920.png');
    expect(calls).toHaveLength(0);
    expect(await fs.readdir(path.join(dir, 'Holiday Photos'))).toEqual(before);
  });

  it('needs a key only when something must be generated', async () => {
    const src = path.join(dir, 'Holiday Photos', 'beach.png');
    await expect(runExpand({ source: { path: src }, size: 'ratio-1-1' }, { callModel: fakeModel, apiKey: '' })).rejects.toThrow(/API key/);
  });

  it('refuses system folders and non-pictures', async () => {
    await expect(runExpand({ source: { path: '/etc/hosts.png' } }, { callModel: fakeModel, apiKey: 'k' })).rejects.toThrow(/System folders/);
    expect(() => assertReadableImagePath(path.join(dir, 'Holiday Photos', 'notes.txt'))).toThrow(/Not a supported picture/);
    expect(() => cleanUserPath('relative/pic.png')).toThrow(/full path/);
  });
});

describe('listPictures', () => {
  it('lists a folder, skips earlier outputs and non-pictures, accepts pasted forms', async () => {
    const folder = path.join(dir, 'Holiday Photos');
    const escaped = folder.replace(/ /g, '\\ ');
    const res = await listPictures([escaped], {});
    expect(res.files.map((f) => f.name)).toEqual(['beach.png', 'forest.jpg']);
    expect(res.skippedOutputs).toBeGreaterThanOrEqual(2);
    expect(res.files[0]).toMatchObject({ width: 400, height: 300, folder });
    const viaUrl = await listPictures([`file://${encodeURI(path.join(folder, 'forest.jpg'))}`]);
    expect(viaUrl.files).toHaveLength(1);
    const outputs = await listPictures([folder], { skipOutputs: false });
    expect(outputs.files.length).toBeGreaterThan(2);
  });
});

describe('featherAlpha', () => {
  it('ramps only the sides that meet generated pixels', () => {
    const w = 10, h = 10;
    const buf = Buffer.alloc(w * h * 4, 255);
    featherAlpha(buf, w, h, 4, { left: true, right: false, top: false, bottom: false });
    const alpha = (x: number, y: number) => buf[(y * w + x) * 4 + 3];
    expect(alpha(0, 1)).toBeLessThan(64);
    expect(alpha(3, 1)).toBeLessThan(255);
    expect(alpha(4, 1)).toBe(255);
    expect(alpha(9, 1)).toBe(255);
  });
});

describe('makeGeminiCaller', () => {
  it('reports billed usage to the sink, even when it throws', async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
    const fakeFetch = (async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }],
      usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 1680, candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1680 }] },
    }), { status: 200 })) as unknown as typeof fetch;
    const got: unknown[] = [];
    const call = makeGeminiCaller(fakeFetch, (u) => { got.push(u); throw new Error('sink down'); });
    const out = await call({ apiKey: 'K', model: 'gemini-nano-banana-3', prompt: 'p', image: { mime: 'image/png', data: png }, aspectRatio: '1:1' });
    expect(out.model).toBe('gemini-nano-banana-3');
    expect(got).toEqual([{ model: 'gemini-nano-banana-3', images: 1, tokens: { input: 600, outputImage: 1680, outputText: 0, thoughts: 0, searches: 0 } }]);
  });

  it('sends the key in a header, falls back past a missing model, scrubs the key from errors', async () => {
    const seen: { url: string; headers: Record<string, string>; body: any }[] = [];
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
    const fakeFetch = (async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      seen.push({ url, headers: init.headers as Record<string, string>, body });
      if (url.includes('gemini-3-pro-image')) return new Response(JSON.stringify({ error: { message: 'models/x is not found' } }), { status: 404 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const call = makeGeminiCaller(fakeFetch);
    const out = await call({ apiKey: 'SECRET', model: 'gemini-3-pro-image', prompt: 'p', image: { mime: 'image/jpeg', data: png }, aspectRatio: '16:9', imageSize: '2K' });
    // Next in EXPAND_MODELS after Pro: Nano Banana 3.
    expect(out.model).toBe('gemini-nano-banana-3');
    expect(seen[0].url).not.toContain('SECRET');
    expect(seen[0].headers['x-goog-api-key']).toBe('SECRET');
    expect(seen[0].body.generationConfig.imageConfig).toEqual({ aspectRatio: '16:9', imageSize: '2K' });

    const failing = makeGeminiCaller((async () => new Response(JSON.stringify({ error: { message: 'API key not valid: SECRET' } }), { status: 400 })) as unknown as typeof fetch);
    await expect(failing({ apiKey: 'SECRET', prompt: 'p', image: { mime: 'image/png', data: png }, aspectRatio: '1:1' }))
      .rejects.toThrow('API key not valid: ***');
  });
});
