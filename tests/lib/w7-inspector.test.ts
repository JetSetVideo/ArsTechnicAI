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

  it('covers every node type (45+) and always ends with Info', () => {
    expect(defs.length).toBeGreaterThanOrEqual(45);
    for (const d of defs) {
      const tabs = inspectorTabsFor(d);
      expect(tabs[tabs.length - 1].id).toBe('info');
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

  it('picture nodes: Params · Edit · Layers · Info', () => {
    expect(labels('keyframe-gen')).toEqual(['Params', 'Edit', 'Layers', 'Info']);
    expect(labels('moodboard-import', true)).toEqual(['Pictures', 'Edit', 'Layers', 'Info']);
  });

  it('video / audio / data / manual nodes: Params · Versions · Info', () => {
    for (const t of ['image-to-video', 'video-import', 'audio-mix', 'sequence', 'palette-extract', 'character-profile', 'publish', 'script-gen', 'transcode', 'model3d-import']) {
      expect(labels(t)).toEqual(['Params', 'Versions', 'Info']);
      expect(ids(t)).toEqual(['params', 'layers', 'info']);
    }
  });

  it('a remembered picture tab falls back to Params on a non-picture node', () => {
    const video = inspectorTabsFor(PIPELINE_NODE_DEFS['image-to-video']);
    expect(effectiveTab(video, 'retouch')).toBe('params');
    expect(effectiveTab(video, 'nb3')).toBe('params');
    expect(effectiveTab(video, 'info')).toBe('info');
    // W9: the legacy picture tab ids land on Edit.
    expect(effectiveTab(inspectorTabsFor(PIPELINE_NODE_DEFS['image-import'], { importNode: true }), 'retouch')).toBe('edit');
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
