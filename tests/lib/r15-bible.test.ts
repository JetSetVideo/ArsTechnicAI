// R15 lane BIBLE — CH-4 one Character panel, CH-2 sections, CH-3 full prompt (same function as the Sheet), CH-5 avatar
// → wired Import in ONE undo step, judges' asks (example placeholders, actionable "Hero not approved"). No paid call.
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { bibleOf, compileBible, withBible, fromLegacy } from '../../lib/bible';
import { CHARACTER_SHEET_TYPE, sheetPlan, sheetWiresFromGraph } from '../../lib/pipeline/runners/characterSheet';
import { PIPELINE_NODE_DEFS, defaultParams } from '../../lib/pipeline/catalog';
import { characterPromptView, drivenSheet } from '../../components/workshop/bible/promptView';
import { BIBLE_SECTIONS, isSectionOpen, useBibleSections } from '../../components/workshop/bible/bibleSections';
import { addPicturesThroughImport, spawnRefsImport, wiredRefsImport } from '../../components/workshop/bible/bibleWrites';
import type { PipelineEdge, PipelineNode } from '../../types/pipeline';
import { node } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(tsx?|jsx?)$/.test(f)) out.push(p);
  }
  return out;
}

function mara(id = 'c'): PipelineNode {
  return withBible(node(id, 'character-profile', []), {
    ...fromLegacy({ name: 'Mara Voss', appearance: 'freckles, green eyes', wardrobe: 'yellow raincoat' }),
    heightCm: 172, identityLock: ['freckles across the nose', 'left eyebrow scar', 'green eyes'],
  }) as PipelineNode;
}
function sheet(id: string, params: Record<string, unknown> = {}): PipelineNode {
  const def = PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE];
  return { ...node(id, CHARACTER_SHEET_TYPE, []), title: 'Character Sheet', params: { ...defaultParams(def), ...params } } as PipelineNode;
}
const edge = (from: string, fromPort: string, to: string, toPort: string, type = 'character'): PipelineEdge =>
  ({ id: `${from}>${to}:${toPort}`, from, fromPort, to, toPort, type } as PipelineEdge);

describe('R15 CH-4 · ONE module registers the Character panel', () => {
  it('exactly one registerNodePanel(CHARACTER_TYPE …) under components/, with cardRun:false + owner', () => {
    const hits = walk(resolve(repo, 'components')).filter((f) => /registerNodePanel\(\s*(CHARACTER_TYPE|'character-profile')/.test(readFileSync(f, 'utf8')));
    expect(hits.map((f) => f.replace(`${repo}/`, ''))).toEqual(['components/workshop/nodePanels/CharacterBiblePanel.tsx']);
    const reg = src('components/workshop/nodePanels/CharacterBiblePanel.tsx');
    expect(reg).toMatch(/cardRun: false/);
    expect(reg).toMatch(/registerNodePanel\(CHARACTER_TYPE, \{[^}]*\}, 'nodePanels\/CharacterBiblePanel'\)/);
  });
  it('the W10 UI is gone; helpers live in a UI-free module; no side-effect import from PromptPanel', () => {
    // R15 parent: the W10 file is deleted outright (no shim left to re-register on HMR).
    expect(existsSync(`${repo}/components/workshop/nodePanels/CharacterPanel.tsx`)).toBe(false);
    const legacy = src('lib/pipeline/characterLegacy.ts');
    expect(legacy).not.toMatch(/registerNodePanel|from 'react'|components\//);
    expect(src('components/workshop/nodePanels/PromptPanel.tsx')).not.toMatch(/import '\.\/CharacterPanel'/);
    expect(src('components/workshop/bible/BibleCardFace.tsx')).toMatch(/from '@\/lib\/pipeline\/characterLegacy'/);
  });
});

describe('R15 CH-2 · sections', () => {
  it('9 bible sections + Full prompt; defaults; open state per card; reveal opens', () => {
    expect(BIBLE_SECTIONS.map((s) => s.title)).toEqual(['Full prompt', 'Identity', 'Body and scale', 'Age', 'States over time', 'Looks', 'References', 'Voice', 'Style lock', 'Boards', 'Relations', 'Story notes']);
    const st = useBibleSections.getState();
    expect(isSectionOpen(st, 'a', 'boards')).toBe(false);
    st.setOpen('a', 'identity', false);
    expect(isSectionOpen(useBibleSections.getState(), 'a', 'identity')).toBe(false);
    expect(isSectionOpen(useBibleSections.getState(), 'b', 'identity')).toBe(true);
    st.revealSection('a', 'boards');
    expect(isSectionOpen(useBibleSections.getState(), 'a', 'boards')).toBe(true);
    expect(useBibleSections.getState().reveal).toMatchObject({ nodeId: 'a', key: 'boards' });
  });
  it('every section title is a button with aria-expanded; folded bodies stay mounted (hidden)', () => {
    const s = src('components/workshop/bible/BiblePanel.tsx');
    expect(s).toMatch(/<button type="button" id=\{`\$\{dom\}-h`\} className=\{styles\.sectionToggle\} aria-expanded=\{open\}/);
    expect(s).toMatch(/hidden=\{!open\}/);
    expect(s).not.toMatch(/<details/);
    for (const k of ['identity', 'body', 'age', 'states', 'looks', 'refs', 'voice', 'style', 'boards', 'relations', 'notes', 'prompt']) expect(s).toMatch(new RegExp(`k="${k}"`));
  });
});

describe('R15 CH-3 · Full prompt = the Sheet request, one chip per part', () => {
  it('no Sheet wired: a default Sheet\'s exact prompt, split into parts that join back exactly', () => {
    const c = mara();
    const v = characterPromptView(c, [c], []);
    const def = PIPELINE_NODE_DEFS[CHARACTER_SHEET_TYPE];
    const want = sheetPlan({ params: defaultParams(def) }, { character: c, graph: { nodes: [c], edges: [] } }).prompt;
    expect(v.source).toBe('preview');
    expect(v.prompt).toBe(want);
    expect(v.split).toBe(true);
    expect(v.parts.map((p) => p.text).join(' ')).toBe(want);
    expect(v.parts.map((p) => p.key)).toEqual(expect.arrayContaining(['sheet', 'identity', 'scale', 'look', 'layout']));
  });
  it.each([
    [{ layout: 'turnaround' }], [{ layout: 'expressions', emotion: 'joy', emotionIntensity: 'strong' }],
    [{ layout: 'poses', pose: 'running' }], [{ layout: 'closeup', emotion: 'neutral' }], [{ layout: 'full-outfits', artStyle: 'anime' }],
  ])('wired Sheet %o: same text as sheetPlan(sheet, sheetWiresFromGraph(...))', (params) => {
    const c = mara();
    const s = sheet('s', params);
    const nodes = [c, s];
    const edges = [edge('c', 'character', 's', 'character')];
    const v = characterPromptView(c, nodes, edges);
    expect(drivenSheet('c', nodes, edges)?.id).toBe('s');
    expect(v.source).toBe('sheet');
    expect(v.prompt).toBe(sheetPlan(s, sheetWiresFromGraph(s, nodes, edges)).prompt);
    expect(v.split).toBe(true);
    expect(v.parts.map((p) => p.text).join(' ')).toBe(v.prompt);
    // the bible phrases are compileBible's, one chip each
    const phraseKeys = v.parts.filter((p) => !['refs', 'sheet'].includes(p.key)).map((p) => p.key);
    expect(phraseKeys.length).toBeGreaterThanOrEqual(compileBible(bibleOf(c)).phrases.length - 0);
  });
  it('a Sheet driven by ANOTHER character first is not this character\'s prompt', () => {
    const a = mara('a'); const b = mara('b'); const s = sheet('s');
    const edges = [edge('a', 'character', 's', 'character'), edge('b', 'character', 's', 'character')];
    expect(drivenSheet('b', [a, b, s], edges)).toBeUndefined();
    expect(characterPromptView(b, [a, b, s], edges).source).toBe('preview');
  });
});

describe('R15 CH-5 · avatar → new Import wired into References, ONE undo step', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  const pic = (n: number) => ({ url: `/generated/imp-r15b-${n}.webp`, name: `p${n}.png`, width: 64, height: 64, bytes: 10 });

  it('2 pictures → Import (kind picture) + out>refs wire + 2 wired refs; one undo removes all; Character stays selected', async () => {
    usePipelineStore.setState({ nodes: [mara()], edges: [], selectedId: 'c' });
    settle();
    const depth = S().undoDepth;
    const files = [new File(['a'], 'p1.png', { type: 'image/png' }), new File(['b'], 'p2.png', { type: 'image/png' })];
    let i = 0;
    const out = await addPicturesThroughImport('c', files, async () => pic(++i) as never);
    settle();
    expect(out.added).toBe(2);
    const imp = S().nodes.find((n) => n.type === 'import')!;
    expect(imp.params.kind).toBe('pictures');
    expect(imp.variants).toHaveLength(2);
    expect(S().edges.map((e) => `${e.from === imp.id ? 'imp' : e.from}.${e.fromPort}>${e.to}.${e.toPort}`)).toEqual(['imp.out>c.refs']);
    expect(bibleOf(S().nodes.find((n) => n.id === 'c')!).refs.filter((r) => r.source === 'wired').map((r) => r.url))
      .toEqual(['/generated/imp-r15b-1.webp', '/generated/imp-r15b-2.webp']);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().selectedId).toBe('c');
    expect(wiredRefsImport('c')).toBe(imp.id);
    S().undo();
    settle();
    expect(S().nodes.map((n) => n.type)).toEqual(['character-profile']);
    expect(S().edges).toHaveLength(0);
    expect(bibleOf(S().nodes[0]).refs.filter((r) => r.source === 'wired')).toHaveLength(0);
  });

  it('nothing uploaded (cancel / all failed) → no card, no wire, no undo step', async () => {
    usePipelineStore.setState({ nodes: [mara()], edges: [] });
    settle();
    const depth = S().undoDepth;
    expect(spawnRefsImport('c', [])).toBeNull();
    const out = await addPicturesThroughImport('c', [new File(['a'], 'p1.png', { type: 'image/png' })], async () => { throw new Error('x'); });
    settle();
    expect(out.importId).toBeNull();
    expect(S().nodes).toHaveLength(1);
    expect(S().undoDepth).toBe(depth);
  });
});

describe('R15 judges · placeholders and the hero chip', () => {
  it('every example placeholder in the bible panel says "e.g." (or is an instruction) and is italic + dimmer', () => {
    const s = src('components/workshop/bible/BiblePanel.tsx');
    const ph = [...s.matchAll(/placeholder(?:=\{?|: )['"`{]+([^'"`}]*)/g)].map((m) => m[1]).filter((t) => t && t !== 'f.placeholder');
    expect(ph.length).toBeGreaterThan(10);
    for (const t of ph) expect(t).toMatch(/^(e\.g\. |Empty = |Anything )/);
    expect(src('components/workshop/bible/Bible.module.css')).toMatch(/\.input::placeholder \{ font-style: italic;/);
  });
  it('"Hero not approved" says what to do and opens References', () => {
    const s = src('components/workshop/bible/BibleCardFace.tsx');
    expect(s).toMatch(/HERO_PENDING_HELP = 'Hero not approved — pick ★ in References'/);
    expect(s).toMatch(/revealSection\(node\.id, 'refs'\)/);
    expect(s).not.toMatch(/'Not approved'/);
  });
});
