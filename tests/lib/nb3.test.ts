/**
 * Nano Banana 3: op validation, Interactions API request bodies (per the Dec 2026 docs),
 * reply parsing, SVG sanitising, and the server runner with a mocked fetch (no real call).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  buildInteraction, buildInstruction, closestAspectRatio, parseInteraction, sanitizeSvg, validateOp, NB3_MODEL, INTERACTIONS_URL,
} from '@/lib/nb3/ops';
import { Nb3Error, fromDataUrl, runNb3 } from '@/lib/nb3/server';
import { maskWorkingSize } from '@/lib/nb3/client';
import { readUsage } from '@/lib/usage/ledger';

const IMG = { mime: 'image/png', data: 'iVBORw0KGgo=' };

describe('validateOp', () => {
  it('accepts each documented op', () => {
    expect(validateOp({ kind: 'edit', image: IMG, prompt: 'make it red' }).ok).toBe(true);
    expect(validateOp({ kind: 'layers', image: IMG, layerCount: 4 }).ok).toBe(true);
    expect(validateOp({ kind: 'cutout', image: IMG, targets: ['the cat'] }).ok).toBe(true);
    expect(validateOp({ kind: 'upscale', image: IMG, size: '8K' }).ok).toBe(true);
    expect(validateOp({ kind: 'svg', prompt: 'a poster' }).ok).toBe(true);
    expect(validateOp({ kind: 'perceive', image: IMG, perceive: 'depth' }).ok).toBe(true);
  });
  it('rejects what the API would 400 on', () => {
    expect(validateOp({ kind: 'upscale', image: IMG, size: '1K' }).ok).toBe(false);
    expect(validateOp({ kind: 'layers', image: IMG, layerCount: 7 }).ok).toBe(false);
    expect(validateOp({ kind: 'edit', image: IMG, prompt: 'x', mask: { mime: 'image/jpeg', data: 'AA' } }).ok).toBe(false);
    expect(validateOp({ kind: 'cutout', image: IMG, mask: IMG, targets: ['a'] }).ok).toBe(false);
    expect(validateOp({ kind: 'edit', image: IMG }).ok).toBe(false);
    expect(validateOp({ kind: 'cutout', image: IMG, targets: ['  '] }).ok).toBe(false);
    expect(validateOp({ kind: 'edit', image: IMG, prompt: 'x', brandColors: ['red'] }).ok).toBe(false);
    // R16 H1: `edit` without an image is a picture made from words (allowed); a mask still needs its picture.
    expect(validateOp({ kind: 'edit', prompt: 'x' }).ok).toBe(true);
    expect(validateOp({ kind: 'edit', prompt: 'x', mask: IMG }).ok).toBe(false);
    expect(validateOp({ kind: 'edit' }).ok).toBe(false);
    expect(validateOp({ kind: 'layers', prompt: 'x' }).ok).toBe(false);
  });
});

describe('buildInteraction', () => {
  it('hard mask: base_image + mask annotations, PNG, 2K cap, text+image modalities', () => {
    const body = buildInteraction({ kind: 'edit', image: IMG, mask: IMG, prompt: 'swap the mug', size: '4K', brandColors: ['#ff6b00'] }) as any;
    expect(body.model).toBe(NB3_MODEL);
    expect(body.input[0].annotations).toEqual([{ type: 'image_metadata', reference_type: 'base_image' }]);
    expect(body.input[1]).toMatchObject({ mime_type: 'image/png', annotations: [{ type: 'image_metadata', reference_type: 'mask' }] });
    expect(body.input[2].text).toContain('#FF6B00');
    expect(body.response_format).toMatchObject({ type: 'image', image_size: '2K', mime_type: 'image/png' });
    expect(body.response_format.aspect_ratio).toBeUndefined();
    expect(body.response_modalities).toEqual(['text', 'image']);
  });

  it('upscale: image only, task upscale, no aspect ratio, no text', () => {
    const body = buildInteraction({ kind: 'upscale', image: IMG, size: '4K', aspectRatio: '16:9', prompt: 'ignored' }) as any;
    expect(body.input).toHaveLength(1);
    expect(body.generation_config).toEqual({ image_config: { task: 'upscale' } });
    expect(body.response_format).toEqual({ type: 'image', image_size: '4K', mime_type: 'image/png' });
  });

  it('layers: PNG, never forced transparent, high thinking, names the layers', () => {
    const body = buildInteraction({ kind: 'layers', image: IMG, layerCount: 4, targets: ['the gate', 'the cat'], aspectRatio: '3:4' }) as any;
    expect(body.response_format.background).toBeUndefined();
    expect(body.response_format).toMatchObject({ mime_type: 'image/png', aspect_ratio: '3:4' });
    expect(body.generation_config.thinking_level).toBe('high');
    expect(body.input[1].text).toMatch(/Decompose this image into 4 separate full-canvas registered layers/);
    expect(body.input[1].text).toContain('(2) the gate');
    expect(body.input[1].text).toContain('(3) the cat');
    // Named split: unnamed text stays in the background layer.
    expect(body.input[1].text).toMatch(/ONLY the elements of the other layers removed.*including any text/);
    const unnamed = buildInteraction({ kind: 'layers', image: IMG, layerCount: 3 }) as any;
    expect(unnamed.input[1].text).toMatch(/all foreground subjects and text removed/);
  });

  it('cutout forces transparent PNG; svg uses svg_layering', () => {
    const cut = buildInteraction({ kind: 'cutout', image: IMG, targets: ['the red espresso machine'] }) as any;
    expect(cut.response_format).toMatchObject({ background: 'transparent', mime_type: 'image/png' });
    expect(cut.input[1].text).toMatch(/^Segment and extract only the red espresso machine/);
    const svg = buildInteraction({ kind: 'svg', prompt: 'jazz poster' }) as any;
    expect(svg.generation_config.image_config).toEqual({ task: 'svg_layering' });
    expect(svg.input).toEqual([{ type: 'text', text: 'jazz poster' }]);
  });

  it('perception prompts', () => {
    expect(buildInstruction({ kind: 'perceive', perceive: 'depth' })).toMatch(/metric depth map/);
    expect(buildInstruction({ kind: 'perceive', perceive: 'normals' })).toMatch(/surface normal map/);
    expect(buildInstruction({ kind: 'perceive', perceive: 'instances', prompt: 'each car' })).toMatch(/^Segment each car in a distinct solid color/);
  });
});

describe('helpers', () => {
  it('closest supported ratio', () => {
    expect(closestAspectRatio(1920, 1080)).toBe('16:9');
    expect(closestAspectRatio(1000, 1000)).toBe('1:1');
    expect(closestAspectRatio(1080, 1350)).toBe('4:5');
    expect(closestAspectRatio(3000, 400)).toBe('8:1');
  });
  it('mask working size stays inside 512 px … 2K patch budget', () => {
    expect(maskWorkingSize(4096, 4096)).toEqual({ w: 2048, h: 2048 });
    expect(maskWorkingSize(300, 200)).toEqual({ w: 768, h: 512 });
    const s = maskWorkingSize(5440, 3060);
    expect(s.w * s.h).toBeLessThanOrEqual(2048 * 2048);
  });
  it('sanitises SVG', () => {
    const dirty = '<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:x()"><text>Hi</text></a><foreignObject><div/></foreignObject></svg>';
    const clean = sanitizeSvg(dirty);
    expect(clean).not.toMatch(/script|onload|javascript:|foreignObject/i);
    expect(clean).toContain('<text>Hi</text>');
  });
  it('parses steps, collects images and the svg', () => {
    const svg = Buffer.from('<svg><text>A</text></svg>').toString('base64');
    const out = parseInteraction({
      id: 'int-1',
      steps: [
        { type: 'thought', content: [{ type: 'image', data: 'TOO', mime_type: 'image/png' }] },
        { type: 'model_output', content: [{ type: 'text', text: 'done' }, { type: 'image', data: 'AAA', mime_type: 'image/png' }, { type: 'image', data: svg, mime_type: 'image/svg+xml' }] },
      ],
      usage: { total_input_tokens: 5 },
    });
    expect(out.images).toEqual([{ mime: 'image/png', data: 'AAA' }]);
    expect(out.svg).toBe('<svg><text>A</text></svg>');
    expect(out.text).toBe('done');
    expect(out.interactionId).toBe('int-1');
  });
  it('fromDataUrl', () => {
    expect(fromDataUrl('data:image/png;base64,AAAA')).toEqual({ mime: 'image/png', data: 'AAAA' });
    expect(fromDataUrl('data:image/gif;base64,AAAA')).toBeUndefined();
    expect(fromDataUrl('/generated/x.png')).toBeUndefined();
  });
});

describe('runNb3 (mocked Google)', () => {
  let gen = ''; let usage = '';
  let png = '';
  beforeEach(async () => {
    gen = mkdtempSync(path.join(tmpdir(), 'ars-gen-'));
    usage = mkdtempSync(path.join(tmpdir(), 'ars-usage-'));
    process.env.ARS_GENERATED_DIR = gen;
    process.env.ARS_USAGE_DIR = usage;
    png = (await sharp({ create: { width: 64, height: 48, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0.5 } } }).png().toBuffer()).toString('base64');
  });
  afterEach(() => {
    delete process.env.ARS_GENERATED_DIR; delete process.env.ARS_USAGE_DIR;
    rmSync(gen, { recursive: true, force: true }); rmSync(usage, { recursive: true, force: true });
  });

  it('layer split: saves every layer, records reported usage, key only in the header', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({
      id: 'abc',
      steps: [{ type: 'model_output', content: [0, 1, 2].map(() => ({ type: 'image', mime_type: 'image/png', data: png })) }],
      usage: { total_input_tokens: 1400, total_output_tokens: 5040, total_thought_tokens: 300, output_tokens_by_modality: [{ modality: 'image', tokens: 5040 }] },
    }), { status: 200 }));
    const res = await runNb3({ kind: 'layers', image: { mime: 'image/png', data: png }, layerCount: 3 }, 'KEY123', { fetchImpl: fetchImpl as unknown as typeof fetch });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(INTERACTIONS_URL);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('KEY123');
    expect(String(init.body)).not.toContain('KEY123');
    expect(res.images).toHaveLength(3);
    expect(res.images[0]).toMatchObject({ width: 64, height: 48, mime: 'image/png' });
    expect(res.images[0].url).toMatch(/^\/generated\/nb3-[0-9a-f]{16}-layers-0\.png$/);
    expect(readdirSync(gen).filter((n) => n.startsWith('nb3-'))).toHaveLength(3); // one file per layer index
  });

  it('records the spend in the ledger', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: png }] }],
      usage: { total_input_tokens: 1120, total_output_tokens: 3780, output_tokens_by_modality: [{ modality: 'image', tokens: 3780 }] },
    }), { status: 200 }));
    const res = await runNb3({ kind: 'upscale', image: { mime: 'image/png', data: png }, size: '4K' }, 'K', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(res.estimated).toBe(false);
    expect(res.cost).toBeCloseTo((1120 * 1.5 + 3780 * 30) / 1e6, 7);
    const rows = await readUsage(null);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ model: 'gemini-nano-banana-3', feature: 'nb3-upscale', images: 1 });
  });

  it('estimates from the size tier when Google sends no usage', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: png }] }] }), { status: 200 }));
    const res = await runNb3({ kind: 'cutout', image: { mime: 'image/png', data: png }, targets: ['x'], size: '2K' }, 'K', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(res.estimated).toBe(true);
    expect(res.tokens.outputImage).toBe(1680);
  });

  it('saves a sanitised SVG', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script><text>PARIS</text></svg>').toString('base64');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [
      { type: 'image', mime_type: 'image/svg+xml', data: svg }, { type: 'image', mime_type: 'image/png', data: png },
    ] }] }), { status: 200 }));
    const res = await runNb3({ kind: 'svg', prompt: 'poster' }, 'K', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(res.svgUrl).toMatch(/\.svg$/);
    const text = readFileSync(path.join(gen, path.basename(res.svgUrl!)), 'utf8');
    expect(text).toContain('<text>PARIS</text>');
    expect(text).not.toContain('script');
  });

  it('mirrors Google errors with the key scrubbed', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'API key SECRETKEY not valid' } }), { status: 400 }));
    await expect(runNb3({ kind: 'upscale', image: { mime: 'image/png', data: png } }, 'SECRETKEY', { fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects.toSatisfy((e: unknown) => e instanceof Nb3Error && e.status === 400 && !e.message.includes('SECRETKEY'));
  });
});
