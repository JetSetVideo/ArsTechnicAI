/**
 * W9 lane `nodes` — node panels of the 12-node Edit family, server-rendered: every type has a
 * replace-form panel with its own Run; multi-mode nodes show their modes as radio chips and only
 * the current mode's fields; Light Room shows the Quick setup (18 LIGHTING setups).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// R19: + isRunning / runningNodeIds (the panel's Run is SPEND's "Run this card", which reads them).
const state: { nodes: unknown[]; edges: unknown[]; setParam: () => void; runNode: () => void; isRunning: boolean; runningNodeIds: string[] } = { nodes: [], edges: [], setParam: () => {}, runNode: () => {}, isRunning: false, runningNodeIds: [] };
vi.mock('@/stores/pipelineStore', () => ({ usePipelineStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) }));
import { nodePanelFor } from '@/components/workshop/nodePanels/registry';
import '@/components/workshop/nodePanels/index';
import { PIPELINE_NODE_DEFS, defaultParams } from '@/lib/pipeline/catalog';
import { MODE_PARAMS, PICTURE_EDIT_FAMILY } from '@/lib/nb3/editModes';
import type { PipelineNode } from '@/types/pipeline';

const SRC: PipelineNode = {
  id: 'src', type: 'image-import', stage: 'visual', title: 'Import Image', slot: 0,
  params: {}, status: 'done', activeVariantId: 'v-src',
  variants: [{ id: 'v-src', label: 'portrait', createdAt: 0, image: '/generated/x.png', meta: { width: 1600, height: 900 } }],
} as unknown as PipelineNode;

function nodeOf(type: string, params: Record<string, unknown> = {}): PipelineNode {
  const def = PIPELINE_NODE_DEFS[type];
  return { id: 'n', type, stage: def.stage, title: def.title, slot: 1, params: { ...defaultParams(def), ...params }, status: 'idle', variants: [] } as unknown as PipelineNode;
}

function render(node: PipelineNode): string {
  state.nodes = [SRC, node];
  state.edges = [{ id: 'e', from: 'src', fromPort: 'image', to: node.id, toPort: 'image', type: 'image' }];
  return renderToStaticMarkup(React.createElement(nodePanelFor(node.type)!.Panel, { node, apiKey: 'k' }));
}
const params = (html: string) => [...html.matchAll(/data-nb3-param="([^"]+)"/g)].map((m) => m[1]);
const modes = (html: string) => [...html.matchAll(/data-mode-value="([^"]+)"/g)].map((m) => m[1]);

describe('W9 Edit family panels', () => {
  beforeEach(() => { state.nodes = []; state.edges = []; });

  it('all 12 types register a replace-form panel that owns its Run', () => {
    for (const t of PICTURE_EDIT_FAMILY) {
      expect(nodePanelFor(t)?.replaceForm, t).toBe(true);
      expect(nodePanelFor(t)?.ownsRun, t).toBe(true);
    }
  });

  it('multi-mode nodes render their modes as a radiogroup, current one checked', () => {
    for (const [type, m] of Object.entries(MODE_PARAMS)) {
      const html = render(nodeOf(type, { [m.param]: m.values[1].value }));
      expect(modes(html), type).toEqual(m.values.map((v) => v.value));
      expect(html, type).toContain('role="radiogroup"');
      expect(html, type).toMatch(new RegExp(`aria-checked="true"[^>]*data-mode-value="${m.values[1].value}"`));
    }
  });

  it('nb3-edit shows the fields of its action only (and the mask in every action)', () => {
    const edit = render(nodeOf('nb3-edit'));
    expect(params(edit)).toContain('prompt');
    expect(params(edit)).not.toContain('what');
    expect(edit).toContain('Prompt starters');
    const add = render(nodeOf('nb3-edit', { action: 'add', what: 'a lamp' }));
    expect(params(add)).toEqual(expect.arrayContaining(['what', 'where']));
    expect(params(add)).not.toContain('prompt');
    expect(add).toContain('What to add');
    expect(add).toContain('data-nb3-mask');
    expect(add).not.toContain('Prompt starters');
    expect(add).toContain('Prompt sent to Banana 3');
    const fix = render(nodeOf('nb3-edit', { action: 'fix' }));
    expect(params(fix)).toEqual(expect.arrayContaining(['what', 'strength']));
    expect(fix).toContain('type="range"');
  });

  it('upscale / cutout / depth fields follow their mode', () => {
    expect(params(render(nodeOf('upscale', { mode: 'enhance' })))).toEqual(['mode', 'strength']);
    expect(params(render(nodeOf('upscale')))).toEqual(['mode', 'target']);
    expect(params(render(nodeOf('nb3-cutout', { mode: 'replace-bg' })))).toEqual(['mode', 'bg', 'size']);
    expect(params(render(nodeOf('nb3-cutout', { mode: 'remove-bg' })))).toEqual(['mode', 'size']);
    expect(params(render(nodeOf('nb3-depth', { mode: 'refocus' })))).toEqual(['mode', 'subject', 'dof', 'bokeh', 'size', 'thinking']);
  });

  it('new nodes + color grade render their fields, an estimate and Run', () => {
    const tw = render(nodeOf('edit-time-weather'));
    expect(params(tw)).toEqual(['time', 'weather', 'size', 'thinking']);
    // R19 KIT/SPEND (P1): no panel price, one "Run this card" (the toolbar quote + confirm).
    expect(tw).toContain('data-nb3-facts');
    expect(tw).toContain('Run this card');
    expect(tw.replace(/<button[^>]*data-run-this-card=[\s\S]*?<\/button>/g, '')).not.toMatch(/≈/);
    expect(params(render(nodeOf('edit-character', { to: 'smile' })))).toEqual(['who', 'change', 'to', 'keepPose', 'size', 'thinking']);
    expect(params(render(nodeOf('edit-restyle')))).toEqual(['style', 'strength', 'size', 'thinking']);
    const cg = render(nodeOf('color-grade', { direction: 'teal' }));
    expect(params(cg).slice(0, 3)).toEqual(['direction', 'mood', 'look']);
    expect(cg).toContain('type="color"');
    expect(cg).toContain('Adapt the color grading: teal.');
  });

  it('light room: Quick setup with none + 18 setups; active when no light → own Relight + hides the rig button', () => {
    const none = render(nodeOf('light-room'));
    expect(none).toContain('data-light-setup');
    const options = none.slice(none.indexOf('data-light-setup')).split('</select>')[0].match(/<option /g) ?? [];
    expect(options.length).toBe(19);
    expect(none).toContain('data-light-quick="off"');
    const quick = render(nodeOf('light-room', { setup: 'rembrandt' }));
    expect(quick).toContain('data-light-quick="on"');
    expect(quick).toContain('data-quick-relight');
    expect(quick).toContain('Relight the scene with rembrandt lighting.');
  });
});
