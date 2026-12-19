import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PIPELINE_NODE_DEFS } from '../../lib/pipeline/catalog';
import {
  effectiveTab,
  fieldDomId,
  hasPictureOutput,
  inspectorTabsFor,
  nextTabIndex,
} from '../../components/workshop/inspector/tabs';

const ids = (type: string, importNode = false) => inspectorTabsFor(PIPELINE_NODE_DEFS[type], { importNode }).map((t) => t.id);
const labels = (type: string, importNode = false) => inspectorTabsFor(PIPELINE_NODE_DEFS[type], { importNode }).map((t) => t.label);

describe('D11 inspector tabs by output kind', () => {
  const defs = Object.values(PIPELINE_NODE_DEFS);

  // R16 H10: Layers + Info merged into one Versions tab (id `layers`), always last.
  it('covers every node type (45+) and always ends with Versions', () => {
    expect(defs.length).toBeGreaterThanOrEqual(45);
    for (const d of defs) {
      const tabs = inspectorTabsFor(d);
      expect(tabs[tabs.length - 1].id).toBe('layers');
      expect(tabs[tabs.length - 1].label).toBe('Versions');
      expect(tabs.some((t) => (t.id as string) === 'info')).toBe(false);
      expect(tabs[0].id).toBe('params');
      expect(new Set(tabs.map((t) => t.id)).size).toBe(tabs.length);
    }
  });

  it('picture tools only on image / image-set outputs', () => {
    for (const d of defs) {
      const pic = d.outputs.some((o) => o.type === 'image' || o.type === 'image-set');
      expect(hasPictureOutput(d)).toBe(pic);
      const t = inspectorTabsFor(d).map((x) => x.id);
      // W9: Retouch + Banana 3 merged into one Edit tab.
      expect(t.includes('edit')).toBe(pic);
      expect(t.includes('retouch' as never)).toBe(false);
      expect(t.includes('nb3' as never)).toBe(false);
    }
  });

  it('picture nodes: Params · Edit · Versions', () => {
    expect(labels('keyframe-gen')).toEqual(['Params', 'Edit', 'Versions']);
    expect(labels('moodboard-import', true)).toEqual(['Pictures', 'Edit', 'Versions']);
    expect(ids('keyframe-gen')).toEqual(['params', 'edit', 'layers']);
  });

  it('video / audio / data / manual nodes: Params · Versions', () => {
    // R19 CATALOG: Animate Image left this list — it honestly outputs a still picture now (Params · Edit · Versions).
    expect(labels('image-to-video')).toEqual(['Params', 'Edit', 'Versions']);
    for (const t of ['stabilize', 'music-gen', 'video-import', 'audio-mix', 'sequence', 'palette-extract', 'character-profile', 'publish', 'script-gen', 'transcode', 'model3d-import']) {
      expect(labels(t)).toEqual(['Params', 'Versions']);
      expect(ids(t)).toEqual(['params', 'layers']);
    }
  });

  it('a remembered picture tab falls back to Params on a non-picture node', () => {
    const video = inspectorTabsFor(PIPELINE_NODE_DEFS['stabilize']); // R19: Animate Image is a picture card now
    expect(effectiveTab(video, 'retouch')).toBe('params');
    expect(effectiveTab(video, 'nb3')).toBe('params');
    // R16 H10: a remembered Info tab (store, saved state, old walks) lands on Versions on every card type.
    expect(effectiveTab(video, 'info')).toBe('layers');
    expect(effectiveTab(inspectorTabsFor(PIPELINE_NODE_DEFS['keyframe-gen']), 'info')).toBe('layers');
    expect(effectiveTab(video, 'layers')).toBe('layers');
    // W9: the legacy picture tab ids land on Edit.
    expect(effectiveTab(inspectorTabsFor(PIPELINE_NODE_DEFS['image-import'], { importNode: true }), 'retouch')).toBe('edit');
  });

  it('R16 H10: the inspector renders one Versions body — linked assets once, version facts inside it, no Info body', () => {
    const src = readFileSync(resolve(__dirname, '../../components/workshop/NodeInspector.tsx'), 'utf8');
    expect(src.match(/<LinkedAssetsPanel /g)?.length).toBe(1);
    expect(src.match(/<VariantInfoBody /g)?.length).toBe(1);
    expect(src).not.toMatch(/tab === 'info'/);
    const body = src.slice(src.indexOf("{tab === 'layers' && ("), src.indexOf("{tab === 'params' &&"));
    expect(body).toContain('<VariantInfoBody ');
    expect(body).toContain('<LinkedAssetsPanel ');
    expect(body).toContain('<LayersPanelBody');
  });

  it('roving arrows wrap, Home/End jump, other keys ignored', () => {
    expect(nextTabIndex('ArrowRight', 4, 5)).toBe(0);
    expect(nextTabIndex('ArrowLeft', 0, 5)).toBe(4);
    expect(nextTabIndex('Home', 3, 5)).toBe(0);
    expect(nextTabIndex('End', 0, 3)).toBe(2);
    expect(nextTabIndex('Enter', 0, 3)).toBeNull();
    expect(nextTabIndex('ArrowRight', 0, 0)).toBeNull();
  });

  it('field ids are unique per node+param and DOM-safe', () => {
    expect(fieldDomId('n 1', 'a.b')).toBe('insp-n_1-a_b');
    const all = new Set<string>();
    for (const d of defs) for (const p of d.params) all.add(fieldDomId('n1', p.id));
    for (const d of defs) expect(new Set(d.params.map((p) => fieldDomId('n1', p.id))).size).toBe(d.params.length);
    expect(all.size).toBeGreaterThan(0);
  });
});

describe('D11 source guards (inspector files)', () => {
  const read = (p: string) => readFileSync(resolve(__dirname, '../../', p), 'utf8');

  it('LayerTree has exactly one "Add layer" button (header), the empty state only points at it', () => {
    const src = read('components/workshop/LayerTree.tsx');
    const empty = src.slice(src.indexOf('rows.length === 0 ?'), src.indexOf(') : (', src.indexOf('rows.length === 0 ?')));
    expect(empty).not.toMatch(/<button/);
    expect(empty).toMatch(/Add layer/);
    expect(src.match(/aria-label="Add layer"/g)?.length).toBe(1);
  });

  it('NodeInspector: tablist, Delete node not beside Close, every Params label has htmlFor', () => {
    const src = read('components/workshop/NodeInspector.tsx');
    expect(src).toMatch(/role="tablist"/);
    expect(src).toMatch(/role="tab"/);
    expect(src).toMatch(/aria-selected=\{selected\}/);
    const header = src.slice(src.indexOf('styles.inspectorHeader'), src.indexOf('role="tablist"'));
    expect(header).not.toMatch(/removeNode/);
    expect(src).toMatch(/data-confirm-delete-node/);
    const params = src.slice(src.indexOf('section.params.map'), src.indexOf('fieldHelp'));
    const plainLabels = params.match(/<label(?![^>]*htmlFor)[^>]*>/g) ?? [];
    expect(plainLabels).toEqual([]);
  });

  it('preview cap is 200 px', () => {
    const css = read('components/workshop/inspector/Inspector.module.css');
    expect(css).toMatch(/\.preview \{[^}]*max-height: 200px/);
  });
});
