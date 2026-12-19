// R19 FIX integrate — the parent-applied proposals: fix-spend P1 (draft rev is a sync stamp), fix-cut P-CUT-1 (the
// Pieces port passes every saved piece, beyond the 256 kept versions, from the card's piece list), fix-cut-ui
// P-STRIP-1 (strip "Piece 3 of 9"), fix-words P1–P6 (Resize "trim", Add-menu crop line + hints, Light Room with no light
// is blocked, never priced) and the "cut" search decision (Cut card before Film).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { quoteRun, resizeQuote } from '../../lib/pipeline/runQuote';
import { registerRunner } from '../../lib/pipeline/runners';
import { runResize } from '../../lib/pipeline/runners/resize';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { bundleDigestInput } from '../../lib/sync/bundle';
import { batchText, versionRows } from '../../lib/pipeline/versionInfo';
import { carriedVariants, PIECE_LIST_MAX, withDroppedPieces } from '../../lib/cut/pieceList';
import { CUT_VARIANT_CAP } from '../../lib/cut/types';
import { cutPlan, specFromParams } from '../../lib/cut/plan';
import { shortWarning } from '../../components/workshop/cut/faceWords';
import { rankNodeDefs, searchHint } from '../../lib/pipeline/addMenuSearch';
import { lightMatrixBlocker, lightRoomBlocker } from '../../lib/pipeline/runners/lightRoom';
import { RESIZE_MODES } from '../../components/workshop/expand/frameRules';
import type { NodeVariant, PipelineEdge, PipelineNode } from '../../types/pipeline';
import { PNG } from './bible-fixtures';
import * as fs from 'node:fs';
import * as path from 'node:path';

const S = () => usePipelineStore.getState();
const card = (id: string) => S().nodes.find((n) => n.id === id)!;
const src = (p: string) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

describe('fix-spend P1 — the draft revision is a stamp, never content (sync sees no change after a save)', () => {
  it('two drafts that differ only in rev digest the same; a real change still differs', () => {
    const a = bundleDigestInput({ pipeline: { rev: 3, nodes: [] } } as never);
    const b = bundleDigestInput({ pipeline: { rev: 9, nodes: [] } } as never);
    expect(a).toBe(b);
    expect(bundleDigestInput({ pipeline: { rev: 9, nodes: [{ id: 'x' }] } } as never)).not.toBe(a);
  });
});

describe('P-CUT-1 — a 300-piece Cut hands on all 300 (piece list), the card keeps 256', () => {
  let runs: Record<string, unknown>[] = [];
  beforeEach(() => {
    S().clearAll();
    usePipelineStore.setState({ runningNodeIds: [], isRunning: false } as never);
    useToastStore.setState({ toasts: [] } as never);
    runs = [];
    registerRunner('image-expand', (ctx) => runResize(ctx, {
      run: async (b) => {
        runs.push(b as never);
        const i = runs.length;
        return {
          outputPath: `/scratch/fit-${i}.png`, fileName: `fit-${i}.png`, folder: '/scratch', canvas: { w: 512, h: 512 }, rect: { x: 0, y: 0, w: 1, h: 1 },
          source: { name: 'p', width: 100, height: 100 }, frame: { ratio: '1:1', width: 512, height: 512 }, imageSize: '1K',
          model: typeof (b as { model?: unknown }).model === 'string' ? (b as { model: string }).model : undefined,
          generated: typeof (b as { model?: unknown }).model === 'string', url: `/generated/fit-${i}.png`, thumb: PNG, bytes: 1, ms: 1,
        } as never;
      },
      list: async () => ({ files: [], skippedOutputs: 0, errors: [], truncated: false }),
    }));
  });
  afterEach(() => S().clearAll());

  const addPieces = (cutId: string, n: number) => {
    for (let i = 1; i <= n; i += 1) {
      S().addVariant(cutId, {
        label: `a_cut_${i}.png`, image: `${PNG}#piece${i}`, paramsSnapshot: { big: 'x'.repeat(50) },
        meta: { name: `a_cut_${i}.png`, width: 100, height: 100, generated: true, itemKey: `cut:id:spec:${i}`, doneItems: [`cut:id:spec:${i}`], cut: { piece: i, of: n, source: { nodeId: 'imp', variantId: 'v1' } } },
      } as Partial<NodeVariant> as never);
    }
  };

  it('300 pieces → 256 kept on the card + 44 in the piece list (compact), carriedVariants = all 300 in order', () => {
    const cut = S().addNode('cut' as never) as unknown as PipelineNode;
    addPieces(cut.id, 300);
    const c = card(cut.id);
    expect(c.variants).toHaveLength(CUT_VARIANT_CAP);
    expect(c.pieceList).toHaveLength(44);
    // the oldest pieces (1…44) left the card; the list keeps them newest first, without snapshots / doneItems
    expect(c.pieceList!.map((v) => (v.meta!.cut as { piece: number }).piece)).toEqual(Array.from({ length: 44 }, (_, i) => 44 - i));
    expect(c.pieceList!.every((v) => !('paramsSnapshot' in v) && v.meta!.doneItems === undefined && v.meta!.itemKey)).toBe(true);
    const all = carriedVariants(c);
    expect(all).toHaveLength(300);
    expect(new Set(all.map((v) => v.id)).size).toBe(300);
    expect(carriedVariants(c)).toBe(all); // memoised (stable identity for selectors)
  });

  it('cards without a piece list are untouched (same array: no key / fingerprint change for old drafts)', () => {
    const n = { id: 'x', variants: [{ id: 'a' }] } as unknown as PipelineNode;
    expect(carriedVariants(n)).toBe(n.variants);
    const imp = S().addNode('prompt' as never) as unknown as PipelineNode;
    for (let i = 0; i < 30; i += 1) S().addVariant(imp.id, { label: `v${i}`, text: `t${i}` } as never);
    expect(card(imp.id).variants).toHaveLength(24);
    expect(card(imp.id).pieceList).toBeUndefined();
  });

  it('the piece list is capped (oldest drop first) and never duplicates a version', () => {
    const many = Array.from({ length: PIECE_LIST_MAX + 10 }, (_, i) => ({ id: `p${i}`, image: 'x', layers: [] } as unknown as NodeVariant));
    const list = withDroppedPieces(undefined, many)!;
    expect(list).toHaveLength(PIECE_LIST_MAX);
    expect(list[0].id).toBe('p0');
    expect(withDroppedPieces(list.slice(0, 3), [list[1]])!.map((v) => v.id)).toEqual(['p1', 'p0', 'p2']);
  });

  it('Cut (300 pieces) → Resize Fit: quoted 300 items at $0, runs 300 times, 0 paid (model) calls, every piece once', async () => {
    const cut = S().addNode('cut' as never) as unknown as PipelineNode;
    addPieces(cut.id, 300);
    const rz: PipelineNode = {
      id: 'rz', type: 'image-expand', stage: 'visual', title: 'Resize', slot: 1, x: 300, y: 0, status: 'idle',
      params: { ...defaultParams(PIPELINE_NODE_DEFS['image-expand']), fit: 'crop', ratio: '1:1', outputSize: '1K' }, variants: [],
    } as PipelineNode;
    const edge = { id: 'e-cut-rz', from: cut.id, fromPort: 'out', to: 'rz', toPort: 'image', type: 'image' } as PipelineEdge;
    usePipelineStore.setState({ nodes: [...S().nodes, rz], edges: [edge] });
    const q = resizeQuote(card('rz'), S().nodes, S().edges);
    expect(q.items).toHaveLength(300);
    expect(q.usd).toBe(0);
    expect(quoteRun(S().nodes, S().edges, { only: ['rz'] }).usd).toBe(0);
    await S().runNode('rz', 'k');
    expect(runs).toHaveLength(300);
    expect(runs.filter((b) => typeof b.model === 'string')).toHaveLength(0);
    const names = new Set(runs.map((b) => (b.source as { name?: string }).name));
    expect(names.size).toBe(300);
    expect(names.has('a_cut_1.png') && names.has('a_cut_300.png')).toBe(true);
    expect(card('rz').error).toBeFalsy();
  });

  it('the card wording follows: it SHOWS the latest 256, all go on (plan + short form)', () => {
    const plan = cutPlan(specFromParams({ cuts: [{ kind: 'grid', cols: 3, rows: 3 }] }), Array.from({ length: 40 }, () => ({ w: 300, h: 300 })));
    const w = plan.warnings.find((x) => /latest/.test(x));
    expect(w).toBe('360 pieces · the card shows the latest 256 — all 360 are saved and go on');
    expect(shortWarning(w!)).toBe('card shows 256');
  });
});

describe('P-STRIP-1 — the results strip says "Piece n of N" on Cut cards', () => {
  const piece = (i: number, of: number, variantId = 'v1', extra: Record<string, unknown> = {}) => ({
    id: `p${variantId}${i}`, image: PNG, createdAt: 1000 + i, layers: [], meta: { batchRun: 'run1', cut: { piece: i, of, source: { nodeId: 'imp', variantId }, ...extra } },
  } as unknown as NodeVariant);
  it('one picture: "Piece 9 of 9" (newest first)', () => {
    const vs = Array.from({ length: 9 }, (_, i) => piece(i + 1, 9)).reverse();
    expect(batchText(versionRows({ variants: vs, activeVariantId: vs[0].id })[0])).toBe('Piece 9 of 9');
  });
  it('two pictures in one run (old pieces, no picture meta): "Picture 2 of 2 · piece 9 of 9"', () => {
    const vs = [...Array.from({ length: 9 }, (_, i) => piece(i + 1, 9)), ...Array.from({ length: 9 }, (_, i) => ({ ...piece(i + 1, 9, 'v2'), createdAt: 2000 + i }))].reverse();
    expect(batchText(versionRows({ variants: vs, activeVariantId: vs[0].id })[0])).toBe('Picture 2 of 2 · piece 9 of 9');
  });
  it('fix-cut meta.cut.picture/pictures: "Picture 2 of 3 · piece 3 of 9"', () => {
    const v = piece(3, 9, 'v2', { picture: 2, pictures: 3 });
    expect(batchText(versionRows({ variants: [v], activeVariantId: v.id })[0])).toBe('Picture 2 of 3 · piece 3 of 9');
  });
  it('a Generate version still reads "Batch 1 of 1"', () => {
    const g = { id: 'g', image: PNG, createdAt: 1, layers: [], meta: { batchRun: 'b' } } as unknown as NodeVariant;
    expect(batchText(versionRows({ variants: [g], activeVariantId: 'g' })[0])).toBe('Batch 1 of 1');
  });
});

describe('fix-words P1–P6 + the "cut" search decision', () => {
  it('P1–P3: Resize help, stage legend and card legend say trim, never cut', () => {
    expect(RESIZE_MODES.find((m) => m.value === 'fit')!.help).toBe('Trim the picture to the new format (or keep it all with bands). No model — free.');
    expect(src('components/workshop/expand/FrameEditor.tsx')).toContain("'The dimmed part is trimmed away — no model, free.'");
    const face = src('components/workshop/nodePanels/resizeFaceModel.ts');
    expect(face).not.toMatch(/% cut away|nothing cut|% cut`/);
    expect(face).toContain('% trimmed');
  });
  it('P4: the Resize Add-menu line names crop', () => {
    expect(PIPELINE_NODE_DEFS['image-expand'].subtitle).toBe('Crop to a format, reframe, extend or set the size · one picture each');
  });
  it('P5: the Add menu shows why a card matched (searchHint) instead of its subtitle', () => {
    expect(src('components/workshop/flow/AddNodeMenu.tsx')).toContain('{searchHint(def.type, query) ?? def.subtitle}');
    expect(searchHint('cut', 'crop')).toBe('crop = exact pieces or shapes by hand');
    expect(searchHint('image-expand', 'crop')).toBe('crop = trim to a format · one picture');
    expect(searchHint('film', 'crop')).toBeNull();
  });
  it('decision: "cut" lists the Cut card before Film (Film still found)', () => {
    const types = rankNodeDefs(Object.values(PIPELINE_NODE_DEFS).filter((d) => !d.legacy), 'cut').map((d) => d.type);
    expect(types.indexOf('cut')).toBe(0);
    expect(types).toContain('film');
    expect(rankNodeDefs(Object.values(PIPELINE_NODE_DEFS).filter((d) => !d.legacy), 'timeline')[0].type).toBe('film');
  });
  it('P6: a Light Room with no light and no quick setup is blocked with the reason, never priced', () => {
    const lr = { id: 'lr', type: 'light-room', stage: 'visual', title: 'Light Room', slot: 0, status: 'idle',
      params: { ...defaultParams(PIPELINE_NODE_DEFS['light-room']), lights: [], setup: '' }, variants: [] } as unknown as PipelineNode;
    const imp = { id: 'imp', type: 'import', stage: 'visual', title: 'Import', slot: 0, status: 'idle', params: {}, variants: [{ id: 'v', image: PNG, layers: [] }] } as unknown as PipelineNode;
    const e = { id: 'e', from: 'imp', fromPort: 'out', to: 'lr', toPort: 'image', type: 'image' } as PipelineEdge;
    expect(lightRoomBlocker(lr, [imp, lr], [e])).toBe('add at least one light, or pick a quick setup');
    expect(lightMatrixBlocker(lr, [imp, lr], [e])).toBeUndefined(); // the matrix-only check the panel reads is unchanged
    expect(lightRoomBlocker(lr, [lr], [])).toBeUndefined(); // nothing wired: quoteRun's "wire a picture" comes first
    const q = quoteRun([imp, lr], [e], { only: ['lr'] });
    expect(q.usd).toBe(0);
    expect(q.blocked.map((b) => b.id)).toContain('lr');
    const quick = { ...lr, params: { ...lr.params, setup: 'rembrandt' } } as PipelineNode;
    expect(lightRoomBlocker(quick, [imp, quick], [e])).toBeUndefined();
    const lit = { ...lr, params: { ...lr.params, lights: [{ id: 'l1', type: 'key', on: true }] } } as PipelineNode;
    expect(lightRoomBlocker(lit, [imp, lit], [e])).toBeUndefined();
  });
});
