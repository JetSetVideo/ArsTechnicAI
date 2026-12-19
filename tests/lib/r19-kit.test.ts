/**
 * R19 KIT (P3, NODE-AUDIT fix 6) — the shared panel kit.
 *  1. Generate + Resize switched to the kit with NO behaviour change: their server-rendered panels (default folds and every
 *     section open, several fixtures) equal the HEAD 360eed5 markup (r19-kit.golden.json, written from the pre-kit files with
 *     R19_KIT_GOLDEN=write). Only the kit's new `data-panel-section*` hooks and React's useId values are normalised.
 *  2. The kit's parts on their own (fold memory per type, reveal, output line, results, Run this card).
 *  3. The NB3 tool panels in the kit order: What will be sent first, no price, one "Run this card" (no own Run).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

// SPEND's toolbar path, as the kit sees it (loaded on click, duck-typed): absent until the test installs it.
const rtb = vi.hoisted(() => ({ runThisCard: undefined as undefined | ((id: string) => unknown) }));
vi.mock('@/components/workshop/flow/RunTargetButton', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, get runThisCard() { return rtb.runThisCard; } };
});

// Server rendering reads a zustand store's INITIAL snapshot: read the LIVE state instead (no subscription needed for a
// one-shot render), so fixtures built with the real store actions render as the user would see them.
vi.mock('@/stores/pipelineStore', async (orig) => {
  const real = (await orig()) as { usePipelineStore: { getState: () => unknown } };
  const hook = Object.assign((sel: (s: unknown) => unknown) => sel(real.usePipelineStore.getState()), real.usePipelineStore);
  return { ...real, usePipelineStore: hook };
});
vi.mock('@/components/workshop/nodePanels/panelSections', async (orig) => {
  const real = (await orig()) as typeof import('@/components/workshop/nodePanels/panelSections');
  const st = () => real.usePanelSectionStore.getState();
  return {
    ...real,
    usePanelSections: (type: string) => {
      const isOpen = (key: string, dflt = true) => real.isPanelSectionOpen(st(), type, key, dflt);
      return { isOpen, setOpen: (key: string, v: boolean) => st().setOpen(type, key, v), toggle: (key: string, dflt = true) => st().setOpen(type, key, !isOpen(key, dflt)), reveal: (key: string) => st().reveal(type, key) };
    },
  };
});
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { usePipelineStore } from '@/stores/pipelineStore';
import { usePanelSectionStore } from '@/components/workshop/nodePanels/panelSections';
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/index';
import { GENERATE_SECTIONS } from '@/components/workshop/nodePanels/GeneratePanel';
import { RESIZE_SECTIONS } from '@/components/workshop/expand/frameRules';
import type { PipelineNode } from '@/types/pipeline';
import {
  currentPanelField, missingText, requestPanelField, resultsSectionSummary, runCardThroughToolbar, subscribePanelField,
} from '@/components/workshop/nodePanels/panelKit';
import { NB3_SECTIONS, nb3SectionOf } from '@/components/workshop/nodePanels/Nb3NodePanels';
import { isPanelSectionOpen } from '@/components/workshop/nodePanels/panelSections';

const ROOT = resolve(__dirname, '../../');
const GOLDEN = resolve(__dirname, 'r19-kit.golden.json');
const src = (f: string) => readFileSync(resolve(ROOT, f), 'utf8');
const S = () => usePipelineStore.getState();
const NOW = new Date(2026, 11, 19, 15, 0).getTime();

/** useId values depend on the component tree (the kit adds components) → number them by first appearance. */
function normalise(html: string): string {
  const ids = new Map<string, string>();
  return html
    .replace(/ data-panel-section(-toggle|-summary)?="[^"]*"/g, '')
    // The one deliberate markup change: Generate's "Choose folder…" said aria-disabled="false" when idle (Resize's said
    // nothing); the shared ChooseFolderRow omits it when idle — same meaning for assistive tech.
    .replace(/(class="[^"]*layerAddBtn[^"]*") aria-disabled="false"/g, '$1')
    .replace(/:[Rr][0-9a-zA-Z]*:/g, (m) => { if (!ids.has(m)) ids.set(m, `:id${ids.size}:`); return ids.get(m)!; })
    // Card ids are random per run (addNode).
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (m) => { if (!ids.has(m)) ids.set(m, `uuid${ids.size}`); return ids.get(m)!; });
}

/** null when equal, else the first difference with 120 chars of context (keeps failures readable). */
function firstDiff(a: string, b: string): string | null {
  if (a === b) return null;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `@${i}\n  now:  …${a.slice(Math.max(0, i - 120), i + 120)}…\n  head: …${b.slice(Math.max(0, i - 120), i + 120)}…`;
}

function reset() {
  usePipelineStore.setState({ nodes: [], edges: [], selectedNodeId: null } as never);
  usePanelSectionStore.setState({ open: {}, revealed: {} });
}

function render(node: PipelineNode, apiKey = 'k-test'): string {
  const entry = nodePanelFor(node.type)!;
  return renderToStaticMarkup(React.createElement(entry.Panel, { node, apiKey }));
}

function openAll(type: string, keys: readonly string[]) {
  for (const k of keys) usePanelSectionStore.getState().setOpen(type, k, true);
}

function variant(i: number, extra: Record<string, unknown> = {}) {
  return {
    id: `v${i}`, label: `P_generate_${i}.png`, createdAt: NOW - i * 60_000, image: `/generated/P_generate_${i}.png`,
    meta: { name: `P_generate_${i}.png`, url: `/generated/P_generate_${i}.png`, width: 1024, height: 1024, batchRun: 'b-1', batchTotal: 2, ...extra },
  };
}

/** Fixtures: fresh cards, cards with results, folder saves, Resize modes. */
function scenes(): Record<string, () => PipelineNode> {
  const gen = (params: Record<string, unknown> = {}, variants: unknown[] = []) => () => {
    reset();
    const n = S().addNode('generate')!;
    S().setParam(n.id, 'model', 'nb3');
    for (const [k, v] of Object.entries(params)) S().setParam(n.id, k, v);
    usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id === n.id ? { ...x, variants, activeVariantId: (variants[0] as { id?: string })?.id } : x)) } as never);
    return S().nodes.find((x) => x.id === n.id)!;
  };
  const rs = (params: Record<string, unknown> = {}, variants: unknown[] = []) => () => {
    reset();
    const n = S().addNode('image-expand')!;
    for (const [k, v] of Object.entries(params)) S().setParam(n.id, k, v);
    usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id === n.id ? { ...x, variants, activeVariantId: (variants[0] as { id?: string })?.id } : x)) } as never);
    return S().nodes.find((x) => x.id === n.id)!;
  };
  return {
    'gen-fresh': gen(),
    'gen-text': gen({ mode: 'text' }),
    'gen-results': gen({ instruction: 'a red fox' }, [variant(1), variant(2)]),
    'gen-folder': gen({ saveTo: 'folder', folder: '/Users/me/out', format: 'jpg' }, [variant(3, { folder: '/Users/me/out', outputPath: '/Users/me/out/P_generate_3.png', url: '/api/x' })]),
    'rs-fresh': rs(),
    'rs-extend': rs({ fit: 'extend', ratio: '16:9' }),
    'rs-folder': rs({ saveTo: 'folder', folder: '/Users/me/out', format: 'jpg' }, [variant(4)]),
    'rs-legacy': () => {
      const n = rs()();
      usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id === n.id ? { ...x, params: { size: 'ratio-16-9', keepOriginal: true } } : x)) } as never);
      return S().nodes.find((x) => x.id === n.id)!;
    },
  };
}

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, make] of Object.entries(scenes())) {
    const node = make();
    out[`${name}:default`] = render(node);
    openAll(node.type, node.type === 'generate' ? GENERATE_SECTIONS.map((x) => x.key) : RESIZE_SECTIONS.map((x) => x.key));
    out[`${name}:open`] = render(S().nodes.find((x) => x.id === node.id)!);
  }
  return out;
}

describe('R19 KIT — Generate + Resize unchanged on the kit (HEAD 360eed5 markup)', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
  afterAll(() => { vi.useRealTimers(); reset(); });

  it('every fixture renders the HEAD markup (default folds + all sections open)', () => {
    const now = snapshot();
    if (process.env.R19_KIT_GOLDEN === 'write' || !existsSync(GOLDEN)) {
      writeFileSync(GOLDEN, JSON.stringify(Object.fromEntries(Object.entries(now).map(([k, v]) => [k, normalise(v)])), null, 1));
    }
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, string>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort());
    expect(Object.keys(golden).length).toBe(16);
    for (const [k, html] of Object.entries(now)) expect(firstDiff(normalise(html), golden[k]), k).toBeNull();
  });

  it('the panels really use the kit (no local Section / output line / results / folder dialog left)', () => {
    for (const f of ['components/workshop/nodePanels/GeneratePanel.tsx', 'components/workshop/nodePanels/ResizePanel.tsx']) {
      const p = src(f);
      expect(p, f).toMatch(/from '\.\/panelKit'/);
      expect(p, f).toMatch(/<PanelSection\b/);
      expect(p, f).toMatch(/<OutputBlock\b/);
      expect(p, f).not.toMatch(/= usePanelSections\(|sections\.isOpen\(/); // the fold memory is the kit's
      expect(p, f).not.toMatch(/fetch\('\/api\/expand\/pick'/);
      expect(p, f).not.toMatch(/Saved <b data-/);
    }
    expect(src('components/workshop/nodePanels/ResizePanel.tsx')).toMatch(/<WhatWillBeMade /);
    expect(src('components/workshop/nodePanels/GeneratePanel.tsx')).toMatch(/<ResultsList node=\{node\} \/>/);
  });
});

// ─── NB3 tool panels in the kit ───────────────────────────────────────────────────────────────────────────────────

function nb3Scene(type: string, params: Record<string, unknown> = {}, wired = true): PipelineNode {
  reset();
  const imp = S().addNode('image-import')!;
  usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id === imp.id ? { ...x, status: 'done', activeVariantId: 'v-src', variants: [{ id: 'v-src', label: 'portrait', createdAt: NOW, image: '/generated/x.png', meta: { width: 1600, height: 900 } }] } : x)) } as never);
  const n = S().addNode(type)!;
  for (const [k, v] of Object.entries(params)) S().setParam(n.id, k, v);
  if (wired) usePipelineStore.setState({ edges: [{ id: 'e1', from: imp.id, fromPort: 'image', to: n.id, toPort: 'image', type: 'image' }] } as never);
  return S().nodes.find((x) => x.id === n.id)!;
}
const withoutRun = (html: string) => html.replace(/<button[^>]*data-run-this-card=[\s\S]*?<\/button>/g, '');
const order = (html: string, needles: string[]) => needles.map((x) => { const i = html.indexOf(x); expect(i, x).toBeGreaterThan(-1); return i; });

describe('R19 KIT — the NB3 tool panels in the kit order', () => {
  beforeEach(() => reset());
  const TOOLS = ['nb3-edit', 'nb3-layers', 'nb3-cutout', 'nb3-depth', 'upscale', 'edit-restyle', 'edit-time-weather', 'edit-character', 'color-grade'];

  it('What will be sent → Picture & mask → Settings → Output → Results, then Run this card (every tool)', () => {
    for (const type of TOOLS) {
      const html = render(nb3Scene(type, type === 'nb3-edit' ? { prompt: 'a red mug' } : {}));
      const pos = order(html, ['data-nb3-section="sent"', 'data-nb3-sentence', 'data-nb3-source', 'data-nb3-section="inputs"',
        'data-nb3-section="settings"', 'data-nb3-param=', 'data-nb3-section="output"', 'data-nb3-section="results"', 'data-run-this-card']);
      expect([...pos].sort((a, b) => a - b), type).toEqual(pos);
      expect(NB3_SECTIONS.map((x) => x.key)).toEqual(['sent', 'inputs', 'settings', 'output', 'results']);
    }
  });

  it('no price anywhere and no own Run: one "Run this card" (the toolbar path)', () => {
    for (const type of TOOLS) {
      const html = render(nb3Scene(type));
      // The only price is line 2 of SPEND's "Run this card" (the toolbar's own quote); none anywhere else in the panel.
      expect(withoutRun(html), type).not.toMatch(/≈|\$\s?\d|formatUsd|Estimate/);
      expect(html.match(/data-run-this-card=/g)?.length, type).toBe(1);
      expect(html, type).not.toMatch(/>Run [A-Z][^<]* ·/);
      expect(html, type).toContain('Run this card');
    }
    const src = readFileSync(resolve(ROOT, 'components/workshop/nodePanels/Nb3NodePanels.tsx'), 'utf8');
    expect(src).not.toMatch(/runNode\(|estimatePlanUsd|formatUsd/);
  });

  it('the exact words sent are in the first section (Prompt sent to Banana 3), from the runner\'s plan', () => {
    const html = render(nb3Scene('color-grade', { direction: 'teal' }));
    const sent = html.slice(html.indexOf('data-nb3-section="sent"'), html.indexOf('data-nb3-section="inputs"'));
    expect(sent).toContain('Prompt sent to Banana 3');
    expect(sent).toContain('Adapt the color grading: teal.');
  });

  it('Run this card = SPEND\'s button (toolbar quote on line 2); a panel-only block keeps it focusable, aria-disabled, with the reason', () => {
    const btn = (html: string) => /<button[^>]*data-run-this-card=[^>]*>/.exec(html)?.[0] ?? '';
    const none = btn(render(nb3Scene('upscale', {}, false)));
    expect(none).toMatch(/data-run-this-card-state="(blocked|nothing)"/); // the toolbar quote: wire a picture
    expect(none).not.toMatch(/ disabled=""/);
    const ok = render(nb3Scene('upscale'));
    expect(btn(ok)).toMatch(/data-run-this-card-state="(ready|confirm)"/);
    expect(btn(ok)).toMatch(/data-run-usd="0\.\d{4}"/);
    // A painted mask for another picture: only the panel knows → its own reason, nothing sent.
    const stale = render(nb3Scene('nb3-edit', { prompt: 'x', maskUrl: '/generated/m.png', maskSize: '1600x900', maskFor: 'v-old' }));
    expect(btn(stale)).toContain('data-run-this-card-state="panel-blocked"');
    expect(btn(stale)).toContain('aria-disabled="true"');
    expect(stale).toContain('The mask is for a different picture');
  });

  it('a face word opens the folded section that holds its field (generic requestPanelField)', () => {
    expect(nb3SectionOf('mask')).toBe('inputs');
    expect(nb3SectionOf('style')).toBe('settings');
    const n = nb3Scene('edit-restyle');
    usePanelSectionStore.getState().setOpen('edit-restyle', 'settings', false);
    expect(render(n)).not.toContain('data-nb3-param="style"');
    let heard = 0;
    const off = subscribePanelField(() => { heard += 1; });
    requestPanelField(n.id, 'style');
    off();
    expect(heard).toBe(1);
    expect(currentPanelField()).toMatchObject({ nodeId: n.id, field: 'style' });
    // The reveal effect runs in the browser; the store rule it applies is the kit's: reveal wins, the choice is kept.
    usePanelSectionStore.getState().reveal('edit-restyle', 'settings');
    expect(isPanelSectionOpen(usePanelSectionStore.getState(), 'edit-restyle', 'settings', true)).toBe(true);
    expect(usePanelSectionStore.getState().open['edit-restyle'].settings).toBe(false);
    expect(render(n)).toContain('data-nb3-param="style"');
  });

  it('folds are remembered per card TYPE (folding Results on one Restyle folds it on every Restyle, not on Upscale)', () => {
    const restyle = nb3Scene('edit-restyle');
    usePanelSectionStore.getState().setOpen('edit-restyle', 'sent', false);
    expect(render(restyle)).not.toContain('data-nb3-sentence');
    expect(render(restyle)).toContain('data-panel-section-summary'); // nothing folded is silent: the header still says what it holds
    const up = S().addNode('upscale')!;
    expect(render(S().nodes.find((x) => x.id === up.id)!)).toContain('data-nb3-sentence');
  });
});

describe('R19 KIT — parts', () => {
  beforeEach(() => { rtb.runThisCard = undefined; reset(); });

  it('Run this card = SPEND\'s runThisCard when published; otherwise it only selects the card (never spends)', async () => {
    const n = nb3Scene('upscale');
    const spend = vi.spyOn(S(), 'runNode');
    expect(await runCardThroughToolbar(n.id)).toBe('toolbar');
    expect(spend).not.toHaveBeenCalled();
    const calls: string[] = [];
    rtb.runThisCard = (id) => { calls.push(id); };
    expect(await runCardThroughToolbar(n.id)).toBe('ran');
    expect(calls).toEqual([n.id]);
    spend.mockRestore();
  });

  it('Results helpers moved into the kit keep their words (and GeneratePanel still exports them)', async () => {
    const gp = await import('@/components/workshop/nodePanels/GeneratePanel');
    expect(gp.missingText).toBe(missingText);
    expect(gp.resultsSectionSummary).toBe(resultsSectionSummary);
    expect(missingText({ name: 'a.png', where: 'Library', library: true })).toBe('File missing — a.png (not in the project folder any more)');
  });

  it('an NB3 card with results: Output says the last file + where; Results lists the version', () => {
    const n = nb3Scene('upscale');
    usePipelineStore.setState({ nodes: S().nodes.map((x) => (x.id === n.id ? { ...x, variants: [{ id: 'r1', label: 'Upscale 4K', createdAt: NOW, image: '/generated/nb3-abc-upscale-0.png', meta: { width: 3840, height: 2160 } }], activeVariantId: 'r1' } : x)) } as never);
    for (const k of ['output', 'results']) usePanelSectionStore.getState().setOpen('upscale', k, true);
    const html = render(S().nodes.find((x) => x.id === n.id)!);
    expect(html).toMatch(/Saved <b data-nb3-out-last="true">nb3-abc-upscale-0\.png<\/b>/);
    expect(html).toContain('data-nb3-out-where="true">Project folder');
    expect(html).toContain('data-nb3-result="r1"');
  });
});
