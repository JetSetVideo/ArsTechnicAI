/**
 * W7 D4 — NB3 node inspector panel, server-rendered (the headless browser on this host renders no
 * frames, so the panel's markup is proven here): registration, source picture, def-driven fields,
 * mask states (none / saved / stale → Run disabled), estimate, legacy Upscale note.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Server rendering reads a zustand store's INITIAL snapshot, so the store is replaced by a plain selector hook.
const state: { nodes: unknown[]; edges: unknown[]; setParam: () => void; runNode: () => void } = { nodes: [], edges: [], setParam: () => {}, runNode: () => {} };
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

const runDisabled = (html: string) => /<button[^>]*disabled=""[^>]*data-nb3-run|<button[^>]*data-nb3-run[^>]*disabled=""/.test(html);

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
    expect(html).toMatch(/data-nb3-estimate[^>]*>Estimate ≈ <b>\$/);
    expect(html).toContain('Run Split Layers');
    expect(runDisabled(html)).toBe(false);
  });

  it('without a wired picture: hint + plan error + Run disabled', () => {
    const html = render(nb3('upscale'), false);
    expect(html).toContain('Wire a picture into the Image input');
    expect(html).toContain('data-nb3-plan-error');
    expect(runDisabled(html)).toBe(true);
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
    expect(html).toContain('(needs API key)');
    expect(runDisabled(html)).toBe(true);
  });
});
