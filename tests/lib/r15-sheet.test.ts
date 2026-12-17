// R15 lane SHEET — SH-1 (fields the run uses, one model name), SH-3 (Save to through the Generate save path, folder
// checked before any paid call). SH-2 (Edit tab = node makers) is covered in tests/lib/w9-tab.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { usePipelineStore } from '../../stores/pipelineStore';
import { addRefs } from '../../lib/bible/edit';
import { withBible } from '../../lib/bible/legacy';
import { PIPELINE_NODE_DEFS } from '../../lib/pipeline/catalog';
import { runnerOptions } from '../../lib/pipeline/runners';
import {
  SHEET_NAME_TEMPLATE, sheetFields, sheetModelText, sheetNextName, sheetSaveOf, sheetSaveProblem, sheetStem,
} from '../../lib/pipeline/runners/characterSheet';
import { PNG, edge, mara, node } from './bible-fixtures';

let n = 0;
const ids = (p: string) => `${p}-${++n}`;
const S = () => usePipelineStore.getState();
const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

describe('SH-1 — the Sheet panel shows only what the run reads, in run order', () => {
  it('Character wired + Style DNA wired: no Name / Appearance / Art style, no Seed', () => {
    const ids = sheetFields({ layout: 'turnaround' }, { character: true, style: true }).map((f) => f.id);
    expect(ids).toEqual(['layout', 'pose', 'emotion', 'emotionIntensity', 'aspectRatio', 'imageSize', 'variantCount']);
  });
  it('nothing wired: the person first, then the sheet, the style, the picture', () => {
    const ids = sheetFields({}, {}).map((f) => f.id);
    expect(ids).toEqual(['name', 'appearance', 'layout', 'pose', 'emotion', 'emotionIntensity', 'artStyle', 'aspectRatio', 'imageSize', 'variantCount']);
    expect(ids).not.toContain('seed');
  });
  it('a neutral expressions grid sends no intensity, so the field hides', () => {
    expect(sheetFields({ layout: 'expressions', emotion: 'neutral' }, { character: true }).map((f) => f.id)).not.toContain('emotionIntensity');
    expect(sheetFields({ layout: 'expressions', emotion: 'joy' }, { character: true }).map((f) => f.id)).toContain('emotionIntensity');
  });
  it('every listed field exists on the Sheet def (labels/options come from the catalog)', () => {
    const def = PIPELINE_NODE_DEFS['character-sheet-gen'];
    for (const f of sheetFields({}, {})) expect(def.params.some((p) => p.id === f.id), f.id).toBe(true);
  });
  it('one model name with the fallback wording', () => {
    const sheet = node('s', 'character-sheet-gen', [], { params: {} });
    expect(sheetModelText(sheet).text).toBe('Nano Banana 2');
    const fell = { ...sheet, variants: [{ id: 'v1', label: 'v1', createdAt: 0, image: '/x.png', paramsSnapshot: {}, meta: { model: 'gemini-3-pro-image-preview' } }] };
    const t = sheetModelText(fell as typeof sheet);
    expect(t.fallback).toBe(true);
    expect(t.text).toMatch(/ \(fallback — the card asks for Nano Banana 2\)$/);
  });
  it('panel registration: own panel replaces the form, no card Run, no inspector Run, owner named', () => {
    expect(src('components/workshop/nodePanels/SheetPanel.tsx'))
      .toContain("registerNodePanel(CHARACTER_SHEET_TYPE, { Panel: SheetPanel, replaceForm: true, ownsRun: true, cardRun: false }, 'nodePanels/SheetPanel');");
    expect(src('components/workshop/nodePanels/StyleDnaPanel.tsx')).not.toMatch(/registerNodePanel\(CHARACTER_SHEET_TYPE/);
  });
});

describe('SH-3 — Save to (name template + folder)', () => {
  it('defaults: project folder, PNG, "{name}_sheet_v{v}" keeping {v} for the server', () => {
    expect(sheetSaveOf({})).toEqual({ nameTemplate: SHEET_NAME_TEMPLATE, saveTo: 'project', folder: '', format: 'png' });
    expect(sheetStem({}, { name: 'Mara Voss', n: 1, node: 'Character Sheet' })).toBe('Mara-Voss_sheet_v{v}');
    expect(sheetStem({ nameTemplate: '{project}_{name}_{n}', saveTo: 'folder', folder: '~/Sheets' }, { project: 'Reel', name: 'Mara', n: 3 })).toBe('Reel_Mara_3');
  });
  it('preview guesses the next version from the names the card already saved', () => {
    const sheet = { title: 'Character Sheet', params: {}, variants: [{ id: 'a', label: 'x', createdAt: 0, meta: { name: 'Mara-Voss_sheet_v1.png' } }] };
    expect(sheetNextName(sheet as never, { name: 'Mara Voss' })).toBe('Mara-Voss_sheet_v2.png');
  });
  it('folder rules = Generate rules; the runner blocks the quote on a bad folder', () => {
    expect(sheetSaveProblem({})).toBeNull();
    expect(sheetSaveProblem({ saveTo: 'folder', folder: '' })).toMatch(/choose a folder/);
    expect(sheetSaveProblem({ saveTo: 'folder', folder: 'relative/path' })).toMatch(/not a full path/);
    expect(sheetSaveProblem({ saveTo: 'folder', folder: '/etc' })).toMatch(/system folder/);
    const sheet = node('s', 'character-sheet-gen', [], { params: { saveTo: 'folder', folder: '/etc' } });
    expect(runnerOptions('character-sheet-gen').blocker?.(sheet, [sheet], [])).toMatch(/system folder/);
  });

  describe('store runs (fetch faked: generate + save-output counted)', () => {
    let calls: { url: string; body: Record<string, unknown> }[] = [];
    let refuseSave = false;
    beforeEach(() => {
      S().clearAll();
      calls = [];
      refuseSave = false;
      vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
        const url = String(u);
        const body = JSON.parse(String(init?.body ?? '{}'));
        calls.push({ url, body });
        if (url.includes('/api/pipeline/save-output')) {
          if (refuseSave) return new Response(JSON.stringify({ error: 'Local folders are available to the machine owner only' }), { status: 403 });
          const fileName = `${String(body.stem).replace('{v}', '1')}.${body.format}`;
          return new Response(JSON.stringify({ fileName, url: `/generated/${fileName}`, outputPath: `/lib/${fileName}`, folder: '/lib', width: 8, height: 8 }), { status: 200 });
        }
        return new Response(JSON.stringify({ dataUrl: PNG, model: 'gemini-3.1-flash-image' }), { status: 200 });
      }));
    });
    afterEach(() => { S().clearAll(); vi.unstubAllGlobals(); });

    const scene = (params: Record<string, unknown> = {}) => {
      let b = addRefs(mara(), [{ url: `${PNG}#1` }], ids);
      b = { ...b, heroRefId: b.refs[0].id };
      const char = withBible(node('char', 'character-profile'), b);
      const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', ...params } });
      usePipelineStore.setState({ nodes: [char, sheet], edges: [edge('char', 'sheet', 'character', 'character', 'character')] });
    };
    const count = (part: string) => calls.filter((c) => c.url.includes(part)).length;

    it('one run → 1 generate + 1 save-output; the version is the saved file (name, folder, url)', async () => {
      scene();
      await S().runNode('sheet', 'k');
      expect(count('/api/pipeline/generate')).toBe(1);
      expect(count('/api/pipeline/save-output')).toBe(1);
      const save = calls.find((c) => c.url.includes('save-output'))!.body;
      expect(save).toMatchObject({ kind: 'image', stem: 'Mara-Voss_sheet_v{v}', format: 'png', saveTo: 'project', data: PNG });
      const v = S().nodes.find((x) => x.id === 'sheet')!.variants[0];
      expect(v.image).toBe('/generated/Mara-Voss_sheet_v1.png');
      expect(v.label).toBe('Mara-Voss_sheet_v1.png');
      expect(v.meta).toMatchObject({ name: 'Mara-Voss_sheet_v1.png', folder: '/lib', url: '/generated/Mara-Voss_sheet_v1.png', generated: true });
    });

    it('another folder: the folder goes to save-output', async () => {
      scene({ saveTo: 'folder', folder: '~/Pictures/Sheets', nameTemplate: '{name}_v{v}' });
      await S().runNode('sheet', 'k');
      // R15 FIX BRK-08: a folder save first asks the server (checkOnly) — the real save is the call after it.
      expect(calls.find((c) => c.url.includes('save-output') && !c.body.checkOnly)!.body).toMatchObject({ saveTo: 'folder', folder: '~/Pictures/Sheets', stem: 'Mara-Voss_v{v}' });
    });

    it('a forbidden folder → 0 calls of any kind and a "Not run" error on the card', async () => {
      scene({ saveTo: 'folder', folder: '/etc' });
      await S().runNode('sheet', 'k');
      expect(calls).toHaveLength(0);
      const sheet = S().nodes.find((x) => x.id === 'sheet')!;
      expect(sheet.error).toMatch(/^Not run: Save to: .*system folder/);
      expect(sheet.variants).toHaveLength(0);
    });

    it('a refused save keeps the paid picture on the card and stops the batch (no more paid calls)', async () => {
      scene({ variantCount: 3 });
      refuseSave = true;
      await S().runNode('sheet', 'k');
      expect(count('/api/pipeline/generate')).toBe(1);
      expect(count('/api/pipeline/save-output')).toBe(1);
      const sheet = S().nodes.find((x) => x.id === 'sheet')!;
      expect(sheet.variants).toHaveLength(1);
      expect(sheet.variants[0].image).toBe(PNG);
    });
  });
});
