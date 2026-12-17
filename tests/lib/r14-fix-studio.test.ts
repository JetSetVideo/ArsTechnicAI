// R14 FIX lane STUDIO — regression tests (ADVOCATE-01/08 toasts, ADVOCATE-04 drop zone, ADVOCATE-14 Sheet style,
// A11Y-03/12/13/14, STW-12/13). Pure helpers + source gates (vitest has no document).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PENDING_STUDIO_BLUEPRINT_KEY, isStudioBlueprint, sortStudioDrop, stashStudioBlueprint, studioInsertLabel, takeStudioBlueprint,
} from '@/lib/assets/assetCreatorGraph';
import { castToBlueprint, newCastRow } from '@/components/home/cast/castModel';
import { trapTab } from '@/components/home/cast/CastDialog';
import { pointerUnderToast } from '@/components/ui/Toast';
import { sheetPlan, sheetStyle } from '@/lib/pipeline/runners/characterSheet';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { STYLE_DNA_TYPE } from '@/lib/bible';

const ROOT = join(__dirname, '..', '..');
const src = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const rect = (left: number, top: number, w: number, h: number) =>
  ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON: () => ({}) }) as DOMRectReadOnly;

describe('ADVOCATE-01/08 — toasts never eat a click on content', () => {
  it('toast bodies pass the pointer through; only their own buttons take it', () => {
    const css = src('components/ui/Toast.module.css');
    const toastRule = css.slice(css.indexOf('.toast {'), css.indexOf('}', css.indexOf('.toast {')));
    expect(toastRule).toMatch(/pointer-events:\s*none/);
    expect(toastRule).not.toMatch(/pointer-events:\s*auto/);
    expect(css).toMatch(/\.actionButton,\s*\.closeButton\s*\{\s*pointer-events:\s*auto/);
    // The stack moves left of the open workshop inspector column.
    expect(css).toMatch(/:global\(body:has\(\[data-inspector='open'\]\)\) \.container\s*\{\s*right:\s*340px/);
  });

  it('fades only while the pointer is over a toast body (not its buttons)', () => {
    const toasts = [rect(1036, 786, 380, 90)];
    const buttons = [rect(1390, 792, 24, 24)];
    expect(pointerUnderToast({ x: 1100, y: 830 }, toasts, buttons)).toBe(true);
    expect(pointerUnderToast({ x: 1400, y: 800 }, toasts, buttons)).toBe(false);
    expect(pointerUnderToast({ x: 600, y: 400 }, toasts, buttons)).toBe(false);
  });
});

describe('ADVOCATE-04 — one studio drop zone sorts pictures and voices', () => {
  const f = (name: string, size = 10) => ({ name, size, type: '' });
  it('5 files in one drop: 3 pictures, 2 voices; others named with a reason', () => {
    const plan = sortStudioDrop([f('a.png'), f('b.jpg'), f('c.webp'), f('v1.wav'), f('v2.m4a'), f('notes.txt'), f('x.psd'), f('.DS_Store')], { character: true, voiceRoom: 5 });
    expect(plan.pictures.map((x) => x.name)).toEqual(['a.png', 'b.jpg', 'c.webp']);
    expect(plan.voices.map((x) => x.name)).toEqual(['v1.wav', 'v2.m4a']);
    expect(plan.rejected.map((r) => r.name)).toEqual(['notes.txt', 'x.psd', '.DS_Store']);
    expect(plan.rejected[0].reason).toMatch(/only pictures and voice samples/);
  });
  it('voices over the 5 limit and voices for non-characters are refused by name', () => {
    expect(sortStudioDrop([f('v1.wav'), f('v2.wav')], { character: true, voiceRoom: 1 }).rejected).toEqual([{ name: 'v2.wav', reason: 'over the limit of 5 voice samples' }]);
    expect(sortStudioDrop([f('v1.wav')], { character: false, voiceRoom: 5 }).rejected[0].reason).toBe('voice samples are for characters');
  });
  it('the studio has ONE picker and a drop handler (no separate Upload Photo(s) / Voice samples buttons)', () => {
    const tsx = src('components/home/AssetCreatorStudio.tsx');
    expect(tsx).toMatch(/data-studio-drop/);
    expect(tsx).toMatch(/onDrop=/);
    expect(tsx).not.toMatch(/Upload Photo\(s\)/);
    expect(tsx).not.toMatch(/voiceInputRef/);
  });
});

describe('ADVOCATE-14 — the Sheet says which style it sends', () => {
  const dna = { id: 'dna', type: STYLE_DNA_TYPE, params: { artStyle: 'watercolor', keywords: ['ink wash'] } };
  it('wired Style DNA wins over the Sheet art style, in the panel and in the request alike', () => {
    const sheet = { params: { artStyle: 'cinematic', layout: 'turnaround' } };
    const s = sheetStyle(sheet.params, dna);
    expect(s.source).toBe('style-dna');
    expect(s.style.positive).toMatch(/watercolor/);
    expect(s.style.positive).not.toMatch(/cinematic/);
    const plan = sheetPlan(sheet, { style: dna });
    expect(plan.prompt).toContain(s.style.positive);
    expect(plan.prompt).not.toMatch(/cinematic/i);
  });
  it('no wire: the Sheet own art style is the source', () => {
    expect(sheetStyle({ artStyle: 'anime' }, undefined)).toMatchObject({ source: 'own', style: { positive: 'Style: anime.' } });
    expect(sheetStyle({}, 'noir comic').source).toBe('wired-text');
  });
  it('the Sheet form has no fields the run never sends (Mood, Color notes, strength) and labels its art style', () => {
    const ids = PIPELINE_NODE_DEFS['character-sheet-gen'].params.map((p) => p.id);
    expect(ids).not.toContain('mood');
    expect(ids).not.toContain('colorNotes');
    expect(ids).not.toContain('styleStrength');
    expect(PIPELINE_NODE_DEFS['character-sheet-gen'].params.find((p) => p.id === 'artStyle')?.label).toBe('Art style (if no Style DNA)');
    // R15 SH-1: the sources block is now the top of the Sheet's own panel (SheetPanel.tsx, replaceForm), re-exported
    // from StyleDnaPanel.tsx so loading that module still registers it.
    expect(src('components/workshop/nodePanels/SheetPanel.tsx')).toMatch(/<SheetSourcesPanel node=\{node\}/);
    expect(src('components/workshop/nodePanels/SheetPanel.tsx')).toMatch(/registerNodePanel\(CHARACTER_SHEET_TYPE, \{ Panel: SheetPanel, replaceForm: true/);
    expect(src('components/workshop/nodePanels/StyleDnaPanel.tsx')).toMatch(/export \{ SheetSourcesPanel, SheetPanel \} from '\.\/SheetPanel'/);
  });
});

describe('A11Y-03 — Cast dialog focus trap', () => {
  const el = (name: string, hidden = false) => ({ name, hasAttribute: () => false, getClientRects: () => (hidden ? [] : [1]) });
  const items = [el('name1'), el('hidden', true), el('close'), el('create')];
  const root = { querySelectorAll: () => items } as unknown as HTMLElement;
  it('Tab on the last control wraps to the first; Shift+Tab on the first wraps to the last', () => {
    expect((trapTab(root, items[3] as unknown as Element, false) as unknown as { name: string }).name).toBe('name1');
    expect((trapTab(root, items[0] as unknown as Element, true) as unknown as { name: string }).name).toBe('create');
  });
  it('Tab in the middle is left to the browser; focus outside is pulled back in', () => {
    expect(trapTab(root, items[2] as unknown as Element, false)).toBeNull();
    expect((trapTab(root, null, false) as unknown as { name: string }).name).toBe('name1');
  });
  it('closing returns focus to the opener', () => {
    expect(src('components/home/cast/CastDialog.tsx')).toMatch(/if \(opener\?\.isConnected\) opener\.focus\(\)/);
  });
});

describe('A11Y-12/13/14 — names and roles', () => {
  it('A11Y-12: the cast grid has no table rows without cells', () => {
    const tsx = src('components/home/cast/CastDialog.tsx');
    expect(tsx).not.toMatch(/role="(table|row|columnheader)"/);
  });
  it('A11Y-13: each saved bible Load button names the bible', () => {
    expect(src('components/home/cast/SavedBibles.tsx')).toMatch(/aria-label=\{`Load saved bible \$\{row\.name\}`\}/);
  });
  it('A11Y-14: Style DNA compiled block is a labelled section with a heading', () => {
    const tsx = src('components/workshop/nodePanels/StyleDnaPanel.tsx');
    expect(tsx).toMatch(/<section className=\{styles\.style\} data-style-dna-compiled=\{node\.id\} aria-labelledby=\{headingId\}>/);
    expect(tsx).toMatch(/<h4 className=\{styles\.title\} id=\{headingId\}>Sent with every run<\/h4>/);
    expect(tsx).not.toMatch(/<div className=\{styles\.style\}[^>]*aria-label=/);
  });
});

describe('STW-12/13 — studio carriers: own label, never in Saved graphs', () => {
  const rows = ['Mara', 'Tom', 'Ada'].map((name, i) => ({ ...newCastRow(i), name }));
  it('STW-12: cast insert label names the cast', () => {
    expect(studioInsertLabel(castToBlueprint(rows, { now: 1 }))).toBe('Added cast: Mara, Tom, Ada');
    expect(studioInsertLabel({ id: 'bp-cast-lineup-1', name: 'Lineup', nodes: [] })).toBe('Added the lineup picture');
  });
  it('STW-13: the carrier rides in sessionStorage, read once, only for its own id', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const bp = castToBlueprint(rows, { now: 7 });
    expect(isStudioBlueprint(bp)).toBe(true);
    stashStudioBlueprint(storage, bp);
    expect(takeStudioBlueprint(storage, 'bp-cast-other')).toBeNull();
    expect(mem.has(PENDING_STUDIO_BLUEPRINT_KEY)).toBe(false);
    stashStudioBlueprint(storage, bp);
    expect(takeStudioBlueprint(storage, bp.id)?.nodes.length).toBe(bp.nodes.length);
    expect(takeStudioBlueprint(storage, bp.id)).toBeNull();
  });
  it('STW-13: the bridge never adds a studio carrier to the blueprint store; the workshop purges leftovers', () => {
    const bridge = src('components/home/cast/studioBridge.ts');
    expect(bridge).toMatch(/if \(isStudioBlueprint\(bp\)\) stashStudioBlueprint\(sessionStorage, bp\);\s*else useBlueprintStore\.getState\(\)\.addBlueprint\(bp\);/);
    const life = src('components/workshop/flow/useProjectLifecycle.ts');
    expect(life).toMatch(/blueprints\.filter\(isStudioBlueprint\)\) useBlueprintStore\.getState\(\)\.removeBlueprint/);
    expect(life).toMatch(/labelInsert\(studioInsertLabel\(blueprint\)\)/);
  });
});
