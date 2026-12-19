/**
 * W9 lane `tab` — the inspector's ONE "Edit" tab (replaces Retouch + Banana 3).
 * Pure model (12 tools, groups, modes, Make-a-node params against the real node defs), tab list + legacy ids,
 * 2-D roving keys, and the server-rendered panel markup (aria, forms, Make a node).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const state: Record<string, unknown> = {
  nodes: [], edges: [],
  nb3Run: vi.fn(), retouchVariant: vi.fn(), setParam: vi.fn(), select: vi.fn(), spawnLinkedNode: vi.fn(() => 'new-1'),
};
vi.mock('@/stores/pipelineStore', () => {
  const usePipelineStore = (sel: (s: typeof state) => unknown) => sel(state);
  (usePipelineStore as unknown as { getState: () => typeof state }).getState = () => state;
  return { usePipelineStore };
});
vi.mock('@/lib/nb3/client', async (orig) => ({
  ...(await orig<typeof import('@/lib/nb3/client')>()),
  saveMaskCanvas: vi.fn(async () => ({ url: '/generated/nb3-mask-t.png', width: 800, height: 600 })),
  pictureSize: vi.fn(async () => ({ w: 800, h: 600 })),
}));

import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { RETOUCH_OPS } from '@/lib/pipeline/retouch';
import { PICTURE_EDIT_FAMILY } from '@/lib/nb3/editModes';
import {
  EDIT_GROUPS, EDIT_TOOLS, EDIT_TOOL_ORDER, filterToDef, makeNodeParams, nb3NodeParams, nextToolIndex, retouchNodeParams,
  toolsInGroup, type Box,
} from '@/components/workshop/edit/editTools';
import { spawnEditNode } from '@/components/workshop/edit/makeNode';
import { EditPanel } from '@/components/workshop/edit/EditPanel';
import { retouchValuesWithDefaults } from '@/components/workshop/RetouchPanel';
import { canonicalTab, effectiveTab, inspectorTabsFor } from '@/components/workshop/inspector/tabs';
import type { PipelineNode } from '@/types/pipeline';

const ALWAYS = ['angles', 'maskUrl', 'maskSize', 'maskFor'];

describe('Edit tab model: 12 tools, 4 groups', () => {
  it('the 12 tools are exactly the picture-edit node family, each a real node type', () => {
    expect(EDIT_TOOLS).toHaveLength(12);
    expect(new Set(EDIT_TOOLS.map((t) => t.id))).toEqual(new Set(PICTURE_EDIT_FAMILY));
    for (const t of EDIT_TOOLS) expect(PIPELINE_NODE_DEFS[t.id], t.id).toBeTruthy();
  });

  it('groups in order Fix & change · Light & camera · Look · Layers & export, every tool in one', () => {
    expect(EDIT_GROUPS.map((g) => g.label)).toEqual(['Fix & change', 'Light & camera', 'Look', 'Layers & export']);
    expect(EDIT_GROUPS.map((g) => toolsInGroup(g.id).length)).toEqual([4, 3, 3, 2]);
    expect(EDIT_TOOL_ORDER).toHaveLength(12);
  });

  it('covers every Retouch op once and every Banana 3 tool', () => {
    const retouch = EDIT_TOOLS.flatMap((t) => t.modes).filter((m) => m.engine.kind === 'retouch').map((m) => (m.engine as { op: string }).op);
    expect(retouch.sort()).toEqual(RETOUCH_OPS.map((o) => o.id).sort());
    const nb3 = new Set(EDIT_TOOLS.flatMap((t) => t.modes).flatMap((m) => (m.engine.kind === 'nb3' ? [m.engine.tool] : [])));
    for (const k of ['edit', 'layers', 'cutout', 'upscale', 'svg', 'perceive']) expect(nb3.has(k as never), k).toBe(true);
  });

  it('every mode param exists on its node with that option value', () => {
    let n = 0;
    for (const t of EDIT_TOOLS) for (const m of t.modes) {
      if (!m.modeParam) continue;
      const p = PIPELINE_NODE_DEFS[t.id].params.find((d) => d.id === m.modeParam!.id);
      expect(p, `${t.id}.${m.modeParam.id}`).toBeTruthy();
      expect(p!.options?.map((o) => o.value), `${t.id} ${m.id}`).toContain(m.modeParam.value);
      n++;
    }
    expect(n).toBe(11);
  });
});

describe('Make a node: params carried', () => {
  it('each retouch mode lands on ITS tool node and every carried param is declared there', () => {
    for (const t of EDIT_TOOLS) for (const m of t.modes) {
      if (m.engine.kind !== 'retouch') continue;
      const op = RETOUCH_OPS.find((o) => o.id === (m.engine as { op: string }).op)!;
      const { type, params } = retouchNodeParams(m, retouchValuesWithDefaults(op, {}));
      expect(type, m.id).toBe(t.id);
      const { dropped } = filterToDef(PIPELINE_NODE_DEFS[type], makeNodeParams(t, m, params), ALWAYS);
      expect(dropped, `${t.id}/${m.id}`).toEqual([]);
    }
  });

  it('retouch values reach the node (fix flaws → action fix + what + strength)', () => {
    const tool = EDIT_TOOLS.find((t) => t.id === 'nb3-edit')!;
    const mode = tool.modes.find((m) => m.id === 'fix')!;
    const op = RETOUCH_OPS.find((o) => o.id === 'cleanup')!;
    const { params } = retouchNodeParams(mode, retouchValuesWithDefaults(op, { what: 'banding in the sky' }));
    expect(makeNodeParams(tool, mode, params)).toMatchObject({ action: 'fix', what: 'banding in the sky', strength: 0.6 });
  });

  it('NB3 modes: form values map to declared params (+ mode param)', () => {
    const form = { prompt: 'red mug', size: '4K', thinking: 'high', background: 'auto', useMask: true, layerCount: 5, targets: 'gate\ncat',
      placement: 'centered', perceive: 'normals', svgFromPicture: false, colors: ['#ff6b00'], fontStyle: 'bold' };
    for (const t of EDIT_TOOLS) for (const m of t.modes) {
      if (m.engine.kind !== 'nb3') continue;
      if (t.id === 'nb3-cutout' && m.id === 'remove') continue; // edit-form values on a cutout node: only the mode is meaningful
      const params = makeNodeParams(t, m, nb3NodeParams({ ...form, tool: m.engine.tool }));
      const { kept, dropped } = filterToDef(PIPELINE_NODE_DEFS[t.id], params, ALWAYS);
      // Cut out has no Thinking param (the old Nb3Panel sent it too; the def is the judge).
      expect(dropped, `${t.id}/${m.id}`).toEqual(t.id === 'nb3-cutout' ? ['thinking'] : []);
      if (m.modeParam) expect(kept[m.modeParam.id]).toBe(m.modeParam.value);
    }
    expect(nb3NodeParams({ ...form, tool: 'upscale', size: '1K' })).toEqual({ target: '2K' });
    expect(nb3NodeParams({ ...form, tool: 'layers' })).toMatchObject({ layerCount: '5', names: 'gate\ncat', size: '4K', thinking: 'high' });
  });

  it('filterToDef drops undeclared params and unknown select values', () => {
    const def = { params: [{ id: 'mode', widget: 'select', options: [{ value: 'a' }] }, { id: 'x', widget: 'text' }] };
    expect(filterToDef(def, { mode: 'zzz', x: 1, y: 2, maskUrl: 'm' }, ['maskUrl'])).toEqual({ kept: { x: 1, maskUrl: 'm' }, dropped: ['mode', 'y'] });
  });

  it('spawnEditNode wires after this node, sets params, carries the painted mask, selects the new node', async () => {
    const setParam = vi.fn(); const select = vi.fn(); const spawn = vi.fn(() => 'new-1');
    Object.assign(state, { setParam, select, spawnLinkedNode: spawn });
    const src = { id: 'src', type: 'keyframe-gen', params: {}, variants: [] } as unknown as PipelineNode;
    const made = await spawnEditNode(src, 'nb3-edit', { action: 'edit', prompt: 'red mug', bogus: 1 },
      { mask: {} as HTMLCanvasElement, picture: '/generated/x.png', variantId: 'v1' });
    expect(spawn).toHaveBeenCalledWith(expect.objectContaining({ type: 'nb3-edit', sourceId: 'src', sourceSide: 'out', newPortId: 'image' }));
    expect(made).toEqual({ id: 'new-1', dropped: ['bogus'], maskCarried: true });
    const set = Object.fromEntries(setParam.mock.calls.map((c) => [c[1], c[2]]));
    expect(set).toMatchObject({ action: 'edit', prompt: 'red mug', maskUrl: '/generated/nb3-mask-t.png', maskSize: '800x600', maskFor: 'v1' });
    expect(select).toHaveBeenCalledWith('new-1');
  });

  it('spawnEditNode reports a node without picture output', async () => {
    // R19 CATALOG: Animate Image now honestly outputs a picture (a still), so the non-picture example is Mix.
    const src = { id: 'v', type: 'audio-mix', params: {}, variants: [] } as unknown as PipelineNode;
    Object.assign(state, { spawnLinkedNode: vi.fn(() => null) });
    expect(await spawnEditNode(src, 'upscale', {})).toEqual({ error: expect.stringMatching(/no picture output/) });
  });
});

describe('Inspector tabs: Edit replaces Retouch + Banana 3', () => {
  const labels = (type: string, importNode = false) => inspectorTabsFor(PIPELINE_NODE_DEFS[type], { importNode }).map((t) => t.label);
  // R16 H10: Layers + Info merged into one Versions tab.
  it('picture nodes: Params · Edit · Versions', () => {
    expect(labels('keyframe-gen')).toEqual(['Params', 'Edit', 'Versions']);
    expect(labels('image-import', true)).toEqual(['Pictures', 'Edit', 'Versions']);
  });
  it('legacy retouch / nb3 land on edit (or params where there is no Edit)', () => {
    const pic = inspectorTabsFor(PIPELINE_NODE_DEFS['keyframe-gen']);
    // R19 CATALOG: Animate Image makes a still picture now (gets Edit) — a real video card stands in.
    const video = inspectorTabsFor(PIPELINE_NODE_DEFS['stabilize']);
    expect(effectiveTab(pic, 'retouch')).toBe('edit');
    expect(effectiveTab(pic, 'nb3')).toBe('edit');
    expect(effectiveTab(pic, 'edit')).toBe('edit');
    expect(effectiveTab(video, 'nb3')).toBe('params');
    expect(effectiveTab(video, 'edit')).toBe('params');
    expect(canonicalTab('retouch')).toBe('edit');
    expect(canonicalTab('layers')).toBe('layers');
    expect(canonicalTab('info')).toBe('layers');
  });
});

describe('2-D roving keys over the grouped grid', () => {
  // 3 columns, rows per group: [4 tools: 2 rows] [3] [3] [2] with headings between (gaps in y).
  const boxes: Box[] = [];
  let y = 20;
  for (const g of EDIT_GROUPS) {
    const n = toolsInGroup(g.id).length;
    for (let i = 0; i < n; i++) boxes.push({ x: 10 + (i % 3) * 96, y: y + Math.floor(i / 3) * 60, w: 92, h: 54 });
    y += Math.ceil(n / 3) * 60 + 24;
  }
  it('←/→ wrap through reading order; Home/End', () => {
    expect(nextToolIndex('ArrowRight', 11, boxes)).toBe(0);
    expect(nextToolIndex('ArrowLeft', 0, boxes)).toBe(11);
    expect(nextToolIndex('Home', 7, boxes)).toBe(0);
    expect(nextToolIndex('End', 0, boxes)).toBe(11);
    expect(nextToolIndex('Tab', 0, boxes)).toBeNull();
  });
  it('↓/↑ go to the nearest button on the next row, across group headings; stop at the edges', () => {
    expect(nextToolIndex('ArrowDown', 1, boxes)).toBe(3);   // row 1 col 2 → only tool on row 2 (col 1 nearest)
    expect(nextToolIndex('ArrowDown', 3, boxes)).toBe(4);   // 4th "Fix" tool → Light Room (first of next group)
    expect(nextToolIndex('ArrowDown', 5, boxes)).toBe(8);   // middle column stays middle
    expect(nextToolIndex('ArrowUp', 8, boxes)).toBe(5);
    expect(nextToolIndex('ArrowDown', 11, boxes)).toBe(11);
    expect(nextToolIndex('ArrowUp', 0, boxes)).toBe(0);
  });
});

describe('EditPanel markup (server-rendered)', () => {
  const node = {
    id: 'n1', type: 'keyframe-gen', stage: 'visual', title: 'Key', slot: 0, params: {}, status: 'done', activeVariantId: 'v1',
    variants: [{ id: 'v1', label: 'v1', createdAt: 0, image: '/generated/x.png' }],
  } as unknown as PipelineNode;
  const render = (props: Partial<React.ComponentProps<typeof EditPanel>> = {}) =>
    renderToStaticMarkup(React.createElement(EditPanel, { node, apiKey: 'k', ...props }));
  beforeEach(() => { state.nodes = [node]; });

  it('grid: 4 labelled groups, 12 tools, one tab stop, hints wired by aria-describedby', () => {
    const html = render();
    expect(html.match(/role="group"/g)).toHaveLength(4);
    expect(html.match(/data-edit-tool="/g)).toHaveLength(12);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(11);
    for (const g of EDIT_GROUPS) expect(html).toContain(`>${g.label.replace('&', '&amp;')}</h3>`);
    expect(html.match(/aria-describedby="edit-n1-h-/g)).toHaveLength(12);
  });

  // R15 SH-2 (D5): the tab no longer opens inline run forms — each tool button MAKES the tool's node (its own panel
  // has the form + Run). These replace the W9 form-markup checks (radiogroups, NB3/Retouch forms, Make a node).
  it('R15: no inline forms, no Run button, no key use — every tool button is a node maker with a plain name', () => {
    const html = render();
    expect(html).not.toContain('data-edit-form');
    expect(html).not.toContain('data-nb3-form');
    expect(html).not.toContain('data-retouch-form');
    expect(html).not.toContain('data-retouch-run');
    expect(html).not.toContain('role="radiogroup"');
    for (const t of EDIT_TOOLS) expect(html).toContain(`aria-label="Add ${t.label.replace('&', '&amp;')} card"`);
    expect(html).toContain('Nothing runs from this tab');
  });

  it('R15: a tool click makes the wired node with the tool\'s first mode and opens it on Params (no paid call)', async () => {
    const { spawnToolNode } = await import('@/components/workshop/edit/makeNode');
    const spawn = vi.fn((_req: Record<string, unknown>) => 'new-1');
    const setParam = vi.fn();
    const openInspectorTab = vi.fn();
    const select = vi.fn();
    const nb3Run = vi.fn();
    const retouchVariant = vi.fn();
    Object.assign(state, { spawnLinkedNode: spawn, setParam, openInspectorTab, select, nb3Run, retouchVariant });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      for (const t of EDIT_TOOLS) {
        spawn.mockClear(); setParam.mockClear(); openInspectorTab.mockClear();
        const made = await spawnToolNode(node, t.id);
        expect(made, t.id).toMatchObject({ id: 'new-1' });
        expect(spawn, t.id).toHaveBeenCalledTimes(1);
        expect(spawn.mock.calls[0][0], t.id).toMatchObject({ type: t.id, sourceId: 'n1', sourceSide: 'out' });
        const mp = t.modes[0].modeParam;
        if (mp) expect(setParam, t.id).toHaveBeenCalledWith('new-1', mp.id, mp.value);
        expect(openInspectorTab, t.id).toHaveBeenCalledWith('new-1', 'params');
      }
      expect(await spawnToolNode(node, 'no-such-tool')).toEqual({ error: expect.stringMatching(/no-such-tool/) });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(nb3Run).not.toHaveBeenCalled();
      expect(retouchVariant).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
