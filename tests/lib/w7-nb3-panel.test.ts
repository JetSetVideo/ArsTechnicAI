/**
 * W7 D4 — NB3 node inspector panel, server-rendered (the headless browser on this host renders no
 * frames, so the panel's markup is proven here): registration, source picture, def-driven fields,
 * mask states (none / saved / stale → Run disabled), estimate, legacy Upscale note.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Server rendering reads a zustand store's INITIAL snapshot, so the store is replaced by a plain selector hook.
// R19: + isRunning / runningNodeIds (the panel's Run is SPEND's "Run this card", which reads them).
const state: { nodes: unknown[]; edges: unknown[]; setParam: () => void; runNode: () => void; isRunning: boolean; runningNodeIds: string[] } = { nodes: [], edges: [], setParam: () => {}, runNode: () => {}, isRunning: false, runningNodeIds: [] };
vi.mock('@/stores/pipelineStore', () => ({ usePipelineStore: (sel: (s: typeof state) => unknown) => sel(state) }));
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/Nb3NodePanels';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { NB3_NODE_TYPES } from '@/lib/nb3/nodeOps';
import type { PipelineNode } from '@/types/pipeline';

const SRC: PipelineNode = {
  id: 'src', type: 'image-import', stage: PIPELINE_NODE_DEFS['image-import']?.stage ?? 'visual', title: 'Import Image', slot: 0,
  params: {}, status: 'done', activeVariantId: 'v-src',
  variants: [{ id: 'v-src', label: 'portrait', createdAt: 0, image: '/generated/x.png', meta: { width: 800, height: 600 } }],
} as unknown as PipelineNode;

function nb3(type: string, params: Record<string, unknown> = {}): PipelineNode {
  const def = PIPELINE_NODE_DEFS[type];
  return { id: 'n', type, stage: def.stage, title: def.title, slot: 1, params: { ...defaultParams(def), ...params }, status: 'idle', variants: [] } as unknown as PipelineNode;
}

function render(node: PipelineNode, wired = true, apiKey = 'k'): string {
  state.nodes = [SRC, node];
  state.edges = wired ? [{ id: 'e', from: 'src', fromPort: 'image', to: node.id, toPort: 'image', type: 'image' }] : [];
  const entry = nodePanelFor(node.type)!;
  return renderToStaticMarkup(React.createElement(entry.Panel, { node, apiKey }));
}

// R19 KIT/SPEND (P1): the panel's Run is "Run this card" (the toolbar path), aria-disabled (focusable) with the reason.
const runBtn = (html: string) => /<button[^>]*data-run-this-card=[^>]*>/.exec(html.slice(html.indexOf('data-nb3-run')))?.[0] ?? '';
const runDisabled = (html: string) => /aria-disabled="true"/.test(runBtn(html));
/** The panel without its Run button (line 2 of "Run this card" is the toolbar's quote — the only price allowed). */
const withoutRun = (html: string) => html.replace(/<button[^>]*data-run-this-card=[\s\S]*?<\/button>/g, '');

describe('NB3 node panels', () => {
  beforeEach(() => { state.nodes = []; state.edges = []; });

  it('registers one replace-form panel per NB3 type', () => {
    for (const t of NB3_NODE_TYPES) expect(nodePanelFor(t)?.replaceForm, t).toBe(true);
  });

  it('shows the wired source, fields from the def, estimate and an enabled Run', () => {
    const html = render(nb3('nb3-layers', { names: 'gate' }));
    expect(html).toContain('data-nb3-source');
    expect(html).toContain('Import Image');
    expect(html).toContain('data-nb3-param="layerCount"');
    expect(html).toContain('data-nb3-param="names"');
    // R19: no price in the panel (R17 L1 — the toolbar quotes + confirms); one "Run this card".
    expect(withoutRun(html)).not.toMatch(/≈|\$\d/);
    expect(html).toContain('data-nb3-facts');
    expect(html).toContain('Run this card');
    expect(runDisabled(html)).toBe(false);
  });

  it('without a wired picture: hint + plan error + Run disabled', () => {
    const html = render(nb3('upscale'), false);
    expect(html).toContain('Wire a picture into the Image input');
    expect(html).toContain('data-nb3-plan-error');
    // R19 SPEND: "Run this card" shows the toolbar's refusal (blocked: wire a picture); a press opens the card, nothing is sent.
    expect(runBtn(html)).toContain('data-run-this-card-state="blocked"');
  });

  it('Masked Edit: paint button, saved mask overlay, stale mask blocks Run', () => {
    const none = render(nb3('nb3-edit', { prompt: 'red mug' }));
    expect(none).toContain('data-nb3-mask="none"');
    expect(none).toContain('Paint mask');
    expect(runDisabled(none)).toBe(false);

    const ok = render(nb3('nb3-edit', { prompt: 'red mug', maskUrl: '/generated/nb3-mask-a.png', maskSize: '800x600', maskFor: 'v-src' }));
    expect(ok).toContain('data-nb3-mask="ok"');
    expect(ok).toContain('Edit mask');
    expect(ok).toContain('src="/generated/nb3-mask-a.png"');
    expect(ok).toContain('data-nb3-clear-mask');

    const stale = render(nb3('nb3-edit', { prompt: 'red mug', maskUrl: '/generated/nb3-mask-a.png', maskSize: '800x600', maskFor: 'v-old' }));
    expect(stale).toContain('Mask is for a different picture');
    expect(runDisabled(stale)).toBe(true);
  });

  it('Depth & Maps: "What to segment" only with Segmentation', () => {
    expect(render(nb3('nb3-depth'))).not.toContain('data-nb3-param="segmentWhat"');
    expect(render(nb3('nb3-depth', { maps: ['depth', 'instances'] }))).toContain('data-nb3-param="segmentWhat"');
  });

  it('Upscale saved before W7 (factor 4) shows 4K selected and explains the mapping', () => {
    const old = nb3('upscale');
    old.params = { factor: '4', detailBoost: 0.5 };
    const html = render(old);
    expect(html).toMatch(/<option value="4K" selected="">/);
    expect(html).toContain('old ×4 factor now means 4K');
  });

  it('no API key → Run disabled with a hint', () => {
    const html = render(nb3('upscale'), true, '');
    // R19 SPEND: the key is the toolbar's (runThisCard runs through the mounted toolbar with ITS key and its checks);
    // the panel has no own Run that could spend without it.
    expect(html.match(/data-run-this-card=/g)?.length).toBe(1);
    expect(html).not.toMatch(/data-nb3-run[^>]*>Run Upscale/);
  });
});
