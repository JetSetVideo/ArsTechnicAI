// R17 lane MODEL — L1 (no price on the card subtitle: `pending` replaces it) and L2 (ModelChip + model menu: every
// Google picture model, served first, others greyed with a reason; price per 1K picture per row; pick = ONE labelled
// undo step "Switched <card> to <Model>"; options the new model refuses snap with a notice; nothing is sent).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { clearKeyModels, servedFirst } from '../../lib/ai/keyModels';
import {
  cardModel, cardSubtitle, clearUnreachableModels, GOOGLE_IMAGE_MODELS, modelFailureFix, modelMenuNote, modelMenuRows,
  modelSwitch, pictureUsd1K, pictureUsdLabel,
} from '../../lib/pipeline/runState';
import { MODEL_OPTIONS } from '../../lib/pipeline/generateModels';
import type { PipelineNode } from '../../types/pipeline';

const ROOT = join(__dirname, '..', '..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const NB3 = 'gemini-nano-banana-3';
const NB2 = 'gemini-3.1-flash-image';
const card = (params: Record<string, unknown>, title = 'Generate') =>
  ({ id: 'g1', type: 'generate', title, params, variants: [], status: 'idle' } as unknown as PipelineNode);

describe('L1 · Generate subtitle = status · model, the price left the card', () => {
  const nb3 = cardModel(card({ model: 'nb3' }))!;
  it('ready / done / changed-after-done / set up / running: never a "$"; changed after done reads Ready', () => {
    const all = [
      cardSubtitle({ base: '', state: 'ready', model: nb3, pending: true }),
      cardSubtitle({ base: '', state: 'done', model: nb3, pending: false }),
      cardSubtitle({ base: '', state: 'done', model: nb3, pending: true }),
      cardSubtitle({ base: '', state: 'needs-setup', model: nb3, pending: true, blocker: 'add a prompt or a picture' }),
      cardSubtitle({ base: '', state: 'running', model: nb3, pending: true, progress: 0.5 }),
    ];
    expect(all.map((x) => x.text)).toEqual([
      'Ready · Nano Banana 3', 'Done · Nano Banana 3', 'Ready · Nano Banana 3', 'Set up first · Nano Banana 3', 'Running 50%… · Nano Banana 3',
    ]);
    for (const x of all) expect(`${x.text} ${x.title}`).not.toMatch(/\$/);
  });
  it('the old `price` arg is accepted (wave compat) and never printed', () => {
    expect(cardSubtitle({ base: '', state: 'done', model: nb3, price: '≈ $0.11' }).text).toBe('Ready · Nano Banana 3');
    expect(cardSubtitle({ base: '', state: 'done', model: nb3, price: '' }).text).toBe('Done · Nano Banana 3');
  });
  it('source: the subtitle code prints no price any more', () => {
    const body = src('lib/pipeline/runState.ts').split('export function cardSubtitle')[1].split('export function versionsLabel')[0];
    expect(body).not.toMatch(/priced|\$\{ctx\.price\}/);
  });
});

describe('L2 · model menu rows (pure)', () => {
  afterEach(() => { clearUnreachableModels(); clearKeyModels(); });

  it('lists every Google picture model, each with a price per 1K picture and what it does', () => {
    const rows = modelMenuRows(card({ model: 'nb3' }), { served: null });
    expect(rows.map((r) => r.apiModel).sort()).toEqual([...GOOGLE_IMAGE_MODELS].sort());
    for (const r of rows) {
      expect(r.price).toMatch(/^≈ \$\d+\.\d+ per picture$/);
      expect(r.does).toMatch(/words → picture/);
      expect(r.sizes).toMatch(/shapes/);
    }
    expect(rows.find((r) => r.apiModel === NB3)!.price).toBe('≈ $0.034 per picture');
    expect(rows.find((r) => r.apiModel === NB2)!.price).toBe('≈ $0.067 per picture');
    expect(rows.find((r) => r.apiModel === NB3)!.special).toEqual(expect.arrayContaining(['8K', 'transparent background', 'masked edits']));
    expect(rows.find((r) => r.current)!.apiModel).toBe(NB3);
    // key unknown → nothing greyed for a model Generate can send to, no key note
    expect(rows.filter((r) => r.id && !r.enabled)).toHaveLength(0);
    expect(rows.every((r) => r.keyNote === '')).toBe(true);
  });

  it('fake ListModels = NB3 only → NB3 first, every other row "not on your key", greyed with a reason', () => {
    const rows = modelMenuRows(card({ model: 'nb3' }), { served: [NB3] });
    expect(rows[0].apiModel).toBe(NB3);
    expect(rows[0]).toMatchObject({ current: true, enabled: true, keyNote: 'on your key' });
    for (const r of rows.slice(1)) {
      expect(r.enabled).toBe(false);
      expect(r.keyNote).toBe('not on your key');
      expect(r.reason).toMatch(/Not on your key/);
    }
  });

  it('a model the key failed on is greyed ("your key could not reach it"), a worked one counts as served', () => {
    const rows = modelMenuRows(card({ model: 'nb3' }), { served: [NB3, NB2], failed: [NB2], worked: ['gemini-3-pro-image'] });
    expect(rows.slice(0, 2).map((r) => r.apiModel)).toEqual([NB3, 'gemini-3-pro-image']);
    const nb2 = rows.find((r) => r.apiModel === NB2)!;
    expect(nb2).toMatchObject({ enabled: false, keyNote: 'your key could not reach it' });
    expect(rows.find((r) => r.apiModel === 'gemini-3-pro-image')!).toMatchObject({ enabled: true, keyNote: 'worked with your key' });
  });

  it('the current model stays pickable (closes the menu) even when the key does not list it', () => {
    const rows = modelMenuRows(card({ model: 'nb2' }), { served: [NB3] });
    const nb2 = rows.find((r) => r.apiModel === NB2)!;
    expect(nb2).toMatchObject({ current: true, enabled: true });
    expect(nb2.reason).toBeUndefined();
  });

  it('text mode lists the text models with their token prices', () => {
    const rows = modelMenuRows(card({ mode: 'text' }), { served: null });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.current)).toHaveLength(1);
    for (const r of rows) expect(r.price).toMatch(/per 1M tokens|price unknown/);
  });

  it('servedFirst keeps order inside each part; unknown key → as given', () => {
    expect(servedFirst(['a', 'b', 'c', 'd'], ['c', 'a'])).toEqual(['a', 'c', 'b', 'd']);
    expect(servedFirst(['a', 'b'], null)).toEqual(['a', 'b']);
    expect(servedFirst(['a', 'b', 'c'], ['a', 'b'], { failed: ['a'], worked: ['c'] })).toEqual(['b', 'c', 'a']);
  });

  it('menu note + price helpers', () => {
    expect(modelMenuNote({ status: 'no-key' })).toMatch(/No Google key yet/);
    // R17 FIX M4: menu prices are the card's own (toolbar) price for one picture, not the 1K list price.
    expect(modelMenuNote({ status: 'ready' })).toBe('Models on your key come first. Prices are for one picture with this card’s settings.');
    expect(pictureUsdLabel(pictureUsd1K('gemini-3-pro-image'))).toBe('≈ $0.134 per picture');
    expect(pictureUsdLabel(pictureUsd1K('gemini-2.5-flash-image'))).toBe('≈ $0.039 per picture');
    expect(pictureUsdLabel(null)).toBe('price unknown');
  });
});

const noMem = (p: Record<string, unknown>) => { const { __perModel, ...rest } = p; void __perModel; return rest; };  // R17 FIX M2: the switch also writes the per-model memory (out of every key)

describe('L2 · modelSwitch (pure): one patch, refused options snap with a notice', () => {
  it('NB3 1:8 · 8K · web+image search → Pro: 9:16, 4K, web only; label "Switched Night to Nano Banana Pro"', () => {
    const sw = modelSwitch(card({ model: 'nb3', aspectRatio: '1:8', imageSize: '8K', thinking: 'medium', grounding: 'web-image' }, 'Night'), 'pro')!;
    expect(sw.label).toBe('Switched Night to Nano Banana Pro');
    expect(noMem(sw.patch)).toEqual({ model: 'pro', aspectRatio: '9:16', imageSize: '4K', grounding: 'web' });
    expect(sw.notices).toHaveLength(3);
    expect(sw.notices.join(' | ')).toMatch(/Shape 1:8 → 9:16.*Size 8K → 4K.*web only/);
  });
  it('thinking "medium" → NB2 (minimal/high) snaps to the nearest lower level; background is announced, not sent', () => {
    const sw = modelSwitch(card({ model: 'nb3', thinking: 'medium', background: 'transparent', aspectRatio: '16:9', imageSize: '1K' }), 'nb2')!;
    expect(noMem(sw.patch)).toEqual({ model: 'nb2', thinking: 'minimal' });
    expect(sw.notices.some((n) => /background/.test(n))).toBe(true);
  });
  it('a choice the new model takes is kept untouched; same model / unknown id → null', () => {
    expect(noMem(modelSwitch(card({ model: 'nb3', aspectRatio: '16:9', imageSize: '2K' }), 'nb2')!.patch)).toEqual({ model: 'nb2' });
    expect(modelSwitch(card({ model: 'nb3' }), 'nb3')).toBeNull();
    expect(modelSwitch(card({ model: 'nb3' }), 'imagen-9')).toBeNull();
  });
  it('every MODEL_OPTIONS id can be switched to', () => {
    for (const id of Object.keys(MODEL_OPTIONS)) {
      const from = id === 'nb3' ? 'nb2' : 'nb3';
      expect(modelSwitch(card({ model: from }), id)?.patch.model).toBe(id);
    }
  });
});

describe('GX-10 · model failure = one plain sentence + ONE fix; raw text under Details', () => {
  it('a served untried model → "Use <it>"; none left → check the key', () => {
    const failure = { message: 'models/gemini-nano-banana-3 is not found for API version v1beta', tried: [NB3], code: 'model-unavailable' } as never;
    const a = modelFailureFix(card({ model: 'nb3' }), { failure, served: [NB3, NB2] });
    expect(a.sentence).toBe('Nano Banana 3 is not available to your Google key, so nothing was made.');
    expect(a.fix).toEqual({ kind: 'switch', id: 'nb2', label: 'Use Nano Banana 2' });
    expect(a.details).toMatch(/not found/);
    expect(a.sentence).not.toMatch(/v1beta|models\//);
    const b = modelFailureFix(card({ model: 'nb3' }), { failure, served: [NB3] });
    expect(b.fix).toEqual({ kind: 'key', label: 'Check your key in Settings → AI Models' });
  });
});

describe('L2 · switching through the store = ONE labelled undo step, no fetch', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('the chip write path (retypeNode + labelLastEdit) → +1 step "Switched Generate to Nano Banana 2"; ⌘Z restores', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const g = S().addNode('generate')!;
    S().setParam(g.id, 'model', 'nb3');
    S().setParam(g.id, 'aspectRatio', '1:8');
    settle();
    const depth = S().undoDepth;
    const node = S().nodes.find((n) => n.id === g.id)!;
    const sw = modelSwitch(node, 'pro')!;
    S().retypeNode(g.id, sw.patch);
    S().labelLastEdit(sw.label);
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe(`Switched ${node.title} to Nano Banana Pro`);
    expect(S().nodes.find((n) => n.id === g.id)!.params).toMatchObject({ model: 'pro', aspectRatio: '9:16' });
    S().undo();
    expect(S().nodes.find((n) => n.id === g.id)!.params).toMatchObject({ model: 'nb3', aspectRatio: '1:8' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('ModelChip source gates (a11y + spend rules)', () => {
  const chip = src('components/workshop/nodePanels/ModelChip.tsx');
  const css = src('components/workshop/nodePanels/ModelChip.module.css');
  it('chip: haspopup + expanded + label/title; menu: portal, canvas overlay, menuitemradio + aria-disabled (not disabled)', () => {
    expect(chip).toMatch(/aria-haspopup="menu"/);
    expect(chip).toMatch(/aria-expanded=\{!!open\}/);
    expect(chip).toMatch(/aria-label=\{chipLabel\}/);
    expect(chip).toMatch(/title=\{chipLabel\}/);
    expect(chip).toMatch(/createPortal\(/);
    expect(chip).toMatch(/data-canvas-overlay/);
    expect(chip).toMatch(/role="menuitemradio"/);
    expect(chip).toMatch(/aria-disabled=/);
    expect(chip).not.toMatch(/\sdisabled=\{/);
  });
  it('Esc stops propagation and returns focus; pick = retypeNode + labelLastEdit; no fetch/run in the chip', () => {
    expect(chip).toMatch(/onKeyDown=\{onMenuKey\}/);
    expect(chip).toMatch(/const onMenuKey[\s\S]*?e\.stopPropagation\(\)/);
    expect(chip).toMatch(/case 'Escape': e\.preventDefault\(\); close\(true\)/);
    expect(chip).toMatch(/store\.retypeNode\(node\.id, change\.patch\);\s*store\.labelLastEdit\(change\.label\)/);
    expect(chip).not.toMatch(/fetch\(|runNode|runAll|approveGenerateRun/);
  });
  it('targets ≥ 24 px, text ≥ 11 px, opaque menu, greyed rows without opacity', () => {
    expect(css).toMatch(/\.chipCard \{[^}]*min-height: 24px/);
    expect(css).toMatch(/\.row \{[^}]*min-height: 40px/);
    // rows never shrink in a short window (they overlapped at 1280×720 before): the menu scrolls instead
    expect(css).toMatch(/\.row \{[^}]*flex: 0 0 auto/);
    expect(css).toMatch(/\.menu \{[^}]*background: rgb\(34, 34, 40\)/);
    const sizes = [...css.matchAll(/font-size: (\d+)px/g)].map((m) => Number(m[1]));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
    expect(css).not.toMatch(/opacity:/);
  });
});
