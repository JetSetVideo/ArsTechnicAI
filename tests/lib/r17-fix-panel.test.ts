// R17 FIX lane PANEL — M6 (Explorer side: middle ellipsis, date + time, missing file, saved · next line), M7 (one meaning
// per word: Library reveal, distinct names for two Generate cards with NO re-pay, the toolbar names the card), M8 (How
// many = stepper), M9 (panel length: first open = What will be sent + Inputs, the rest folded with a summary), M10
// (Check the key lands on the key field, plain failure text, unknown Settings tab → default, menu price off the edge).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PipelineNode } from '@/types/pipeline';
import { LIBRARY_FOLDER, placeText, placeWord, PROJECT_PLACE, revealOrder, splitFileName } from '@/components/layout/explorerReveal';
import { isSettingsTab, settingsRequest } from '@/components/layout/shellEvents';
import {
  GENERATE_SECTIONS, missingText, modelSectionSummary, outputSectionSummary, resultsSectionSummary, savedNextLine, SECTION_OPEN,
} from '@/components/workshop/nodePanels/GeneratePanel';
import { isPanelSectionOpen, usePanelSectionStore } from '@/components/workshop/nodePanels/panelSections';
import { cardLabels, cardSubtitle, distinctCardTitle, failedModelSentence, modelFailureFix } from '@/lib/pipeline/runState';
import { generatePlan } from '@/lib/pipeline/generatePlan';
import { planFromGraph } from '@/lib/pipeline/planCache';
import * as generateRunner from '@/lib/pipeline/runners/generate';
import { itemKey, pendingRun } from '@/lib/pipeline/runners/generate';
import { quoteRun } from '@/lib/pipeline/runQuote';

const src = (f: string) => readFileSync(resolve(__dirname, '../../', f), 'utf8');
const PANEL = src('components/workshop/nodePanels/GeneratePanel.tsx');
// R19 KIT: Section / output line / Results moved into the shared panel kit (Generate renders them, markup unchanged).
const KIT = src('components/workshop/nodePanels/panelKit.tsx');

const gen = (id: string, title: string, params: Record<string, unknown> = {}, extra: Partial<PipelineNode> = {}): PipelineNode =>
  ({ id, type: 'generate', title, stage: 'image', slot: 0, status: 'idle', variants: [], params: { model: 'nb2', instruction: 'a red kite over a beach', variantCount: 2, ...params }, ...extra } as unknown as PipelineNode);

describe('M6 file names keep the part that differs (middle ellipsis) — card strip + Explorer', () => {
  it('a batch of 4 keeps _generate_1…_4 + extension in the uncut tail', () => {
    const names = [1, 2, 3, 4].map((n) => `R17-ADV-sandbox-w1_generate_${n}.png`);
    const tails = names.map((n) => splitFileName(n).tail);
    expect(tails).toEqual(['_generate_1.png', '_generate_2.png', '_generate_3.png', '_generate_4.png']);
    expect(new Set(tails).size).toBe(4);
    for (const n of names) { const { head, tail } = splitFileName(n); expect(head + tail).toBe(n); }
  });
  it('a clash suffix (_1_2) stays visible; short names are never split; a long last word is cut to the limit', () => {
    expect(splitFileName('Paris-shoot_generate_1_2.webp').tail).toBe('_1_2.webp');
    expect(splitFileName('kite.png')).toEqual({ head: '', tail: 'kite.png' });
    const long = splitFileName('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png');
    expect(long.tail.length).toBeLessThanOrEqual(16);
    expect(long.tail.endsWith('.png')).toBe(true);
    // A tail never outgrows a narrow Explorer row: the shorter last part is used when two parts are too long.
    expect(splitFileName('imp-b70c99ad7b-png-flattened.webp').tail).toBe('-flattened.webp');
    expect(splitFileName('Generate_resize_v1_2048x1152.png').tail).toBe('_2048x1152.png');
  });
  it('Explorer rows render head + tail + date/time + a missing state (source)', () => {
    const ex = src('components/layout/ExplorerPanel.tsx');
    expect(ex).toMatch(/splitFileName\(node\.name\)/);
    expect(ex).toMatch(/className=\{styles\.nameTail\}/);
    expect(ex).toMatch(/data-file-when>\{when\}/);
    expect(ex).toMatch(/File missing — /);
    expect(ex).toMatch(/onError=\{\(\) => setMissing\(true\)\}/);
    const css = src('components/layout/ExplorerPanel.module.css');
    expect(css).toMatch(/\.nameTail \{ flex: 0 0 auto; white-space: nowrap; \}/);
    expect(css).toMatch(/\.nameHead \{[^}]*text-overflow: ellipsis/);
  });
  it('a missing file says \"File missing — <name>\" in the panel Results (and Show in Explorer says the same)', () => {
    expect(missingText({ name: 'a_4.png', where: 'Library', library: true })).toBe('File missing — a_4.png (not in the project folder any more)');
    expect(missingText({ name: 'a.png', where: '/Users/me/out', library: false })).toBe('File missing — a.png (not in /Users/me/out any more)');
    expect(KIT).toMatch(/if \(missing\.has\(r\.id\)\) \{ setNote\(\{ id: r\.id, text: missingText\(r\) \}\); return; \}/);
    expect(PANEL).toMatch(/<ResultsList node=\{node\} \/>/);
  });
  it('output line = \"Saved <last file> · next <name>\"', () => {
    expect(savedNextLine('P_Generate_4.png', 'P_Generate_1_2.png', 'Library')).toBe('Saved P_Generate_4.png · next P_Generate_1_2.png · in Library');
    expect(savedNextLine(undefined, 'P_Generate_1.png', 'Library')).toBe('Next P_Generate_1.png · in Library');
    expect(KIT).toMatch(/Saved <b \{\.\.\.hookAttr\(hook, 'out-last'\)\}>\{last\.name\}<\/b>/);
    expect(PANEL).toMatch(/line=\{\{ hook: 'gen', last: lastRow, next: out\.name, where: outWhere/);
  });
});

describe('M7 one meaning per word: "Library" = the shared library only; a project save says "Project folder"', () => {
  it('the place word: Library (saveTo project) → Project folder; real folders unchanged', () => {
    expect(placeWord('Library')).toBe(PROJECT_PLACE);
    expect(placeWord('/Users/me/out')).toBe('/Users/me/out');
    expect(placeText('Next file: a.png in Library — the name the next run writes, checked against the Library; nothing is overwritten.'))
      .toBe('Next file: a.png in the project folder — the name the next run writes, checked against the project folder; nothing is overwritten.');
  });
  it('the panel names the place with placeWord / PROJECT_PLACE (never the bare word Library for a project save)', () => {
    expect(PANEL).toMatch(/o\.value === 'project' \? \{ \.\.\.o, label: PROJECT_PLACE \}/);
    expect(PANEL).toMatch(/const outWhere = placeWord\(out\.where\);/);
    expect(KIT).toMatch(/\{placeWord\(r\.where\)\} · \{r\.name\}/);
    expect(PANEL).not.toMatch(/label: 'Library'/);
  });
  it('Show in Explorer: the project folder row first (where the Explorer lists a project save), the Library folder row next', () => {
    const canvas = ['/projects/p/~canvas/g/v1'];
    const files = ['/projects/p/other.png', `${LIBRARY_FOLDER}/P_Generate_1.png`];
    expect(revealOrder(canvas, files)).toEqual(['/projects/p/~canvas/g/v1', `${LIBRARY_FOLDER}/P_Generate_1.png`, '/projects/p/other.png']);
  });
});

describe('M7 two Generate cards never preview the same file name — and nothing already made is paid again', () => {
  it('a NEW card gets the smallest free number; other types and other titles are not counted', () => {
    const one = [gen('a', 'Generate')];
    expect(distinctCardTitle('Generate', 'generate', [])).toBe('Generate');
    expect(distinctCardTitle('Generate', 'generate', one)).toBe('Generate 2');
    expect(distinctCardTitle('Generate', 'generate', [...one, gen('b', 'Generate 2')])).toBe('Generate 3');
    expect(distinctCardTitle('Generate', 'generate', [gen('b', 'Generate 2')])).toBe('Generate');
    expect(distinctCardTitle('Generate', 'generate', [{ type: 'prompt', title: 'Generate' }])).toBe('Generate');
  });
  it('the two cards preview DIFFERENT default names (the title is the {node} token)', () => {
    const a = gen('a', 'Generate');
    const b = gen('b', distinctCardTitle('Generate', 'generate', [a]));
    const pa = generatePlan(a, [], { project: 'Paris' });
    const pb = generatePlan(b, [], { project: 'Paris' });
    expect(pa.names.first).toBe('Paris_generate_1.png');
    expect(pb.names.first).toBe('Paris_generate-2_1.png');
    expect(new Set([...pa.items, ...pb.items].map((it) => it.name)).size).toBe(pa.items.length + pb.items.length);
  });
  it('names are outside the item keys: the title never changes a key (so a title can never re-pay)', () => {
    const a = gen('a', 'Generate');
    const renamed = { ...a, title: 'Generate 2' } as PipelineNode;
    const pa = generatePlan(a, [], { project: 'Paris' });
    const pr = generatePlan(renamed, [], { project: 'Paris' });
    expect(pa.items.map((it) => it.stem)).not.toEqual(pr.items.map((it) => it.stem));
    expect(pr.items.map((it) => itemKey(pr, it))).toEqual(pa.items.map((it) => itemKey(pa, it)));
  });
  it('adding a second Generate leaves the FIRST card untouched: same saved names, same keys, still up to date (0 runs, 0 $)', () => {
    const plain = gen('a', 'Generate');
    const plan0 = generatePlan(plain, [], { project: 'Paris' });
    const keys0 = plan0.items.map((it) => itemKey(plan0, it));
    const withMade = (generateRunner as unknown as { withMade: (n: PipelineNode, k: string[]) => Record<string, unknown> }).withMade;
    const done = { ...plain, status: 'done', params: withMade(plain, keys0),
      variants: plan0.items.map((it, i) => ({ id: `v${i}`, image: `/generated/${it.name}.png`, createdAt: 1000 + i, meta: { itemKey: keys0[i], name: `${it.name}.png` } })) } as unknown as PipelineNode;
    const before = [done];
    const b = gen('b', distinctCardTitle('Generate', 'generate', before), { instruction: '' });
    const after = [done, b];
    const pBefore = planFromGraph(done, before, [], { project: 'Paris' });
    const pAfter = planFromGraph(done, after, [], { project: 'Paris' });
    expect(pAfter.items.map((it) => it.name)).toEqual(pBefore.items.map((it) => it.name));
    expect(pAfter.items.map((it) => itemKey(pAfter, it))).toEqual(keys0);
    expect(pendingRun(done, pAfter, 'all').upToDate).toBe(true);
    const q = quoteRun(after, [], { project: 'Paris', hasKey: true });
    expect(q.nodes.a?.runs ?? 0).toBe(0);
    expect(q.usd).toBe(0);
    expect(done.title).toBe('Generate');
  });
  const STORE = src('stores/pipelineStore.ts');
  const applied = /distinctCardTitle\(/.test(STORE);
  (applied ? it : it.skip)('store (parent proposal P1): addNode titles the second Generate \"Generate 2\"', async () => {
    const { usePipelineStore } = await import('@/stores/pipelineStore');
    usePipelineStore.setState({ nodes: [], edges: [] } as never);
    const a = usePipelineStore.getState().addNode('generate');
    const b = usePipelineStore.getState().addNode('generate');
    expect(a?.title).toBe('Generate');
    expect(b?.title).toBe('Generate 2');
  });
});

describe('M7 the toolbar always names the blocked card', () => {
  it('two cards with one title read \"<title> #ID\"; a unique title stays plain', () => {
    const nodes = [gen('aaaa1111', 'Generate'), gen('bbbb2222', 'Generate'), gen('cccc3333', 'Upscale')];
    const l = cardLabels(nodes);
    expect(l.get('aaaa1111')).toBe('Generate #AAAA');
    expect(l.get('bbbb2222')).toBe('Generate #BBBB');
    expect(l.get('cccc3333')).toBe('Upscale');
    expect(cardLabels(nodes)).toBe(l); // memoised per nodes array
  });
  it('RunTargetButton names blocked cards through cardLabels, and several blocked still name the first', () => {
    const btn = src('components/workshop/flow/RunTargetButton.tsx');
    expect(btn).toMatch(/const blocked = quote\.blocked\.map\(named\);/);
    expect(btn).toMatch(/nothingCanRun \? `\$\{blockedLine\(blocked\[0\]\)\} · \+\$\{blocked\.length - 1\} more`/);
  });
});

describe('M8 How many = stepper (− n +), never a slider', () => {
  it('the panel draws variantCount with CountStepper in both modes', () => {
    expect(PANEL.match(/<CountStepper node=\{node\} id="variantCount"/g)?.length).toBe(2);
    expect(PANEL).not.toMatch(/<ParamField node=\{node\} id="variantCount"/);
    expect(PANEL).toMatch(/data-gen-step="-1"/);
    expect(PANEL).toMatch(/data-gen-step="1"/);
    expect(PANEL).toMatch(/data-gen-param=\{id\}/);
  });
});

describe('M9 panel length: first open = What will be sent + Inputs; the rest folded with a summary', () => {
  beforeEach(() => usePanelSectionStore.setState({ open: {}, revealed: {} }));
  it('defaults: sent + inputs open, model/output/results folded; the user choice still wins (fold memory unchanged)', () => {
    expect(GENERATE_SECTIONS.filter((x) => SECTION_OPEN[x.key]).map((x) => x.key)).toEqual(['sent', 'inputs']);
    const st = () => usePanelSectionStore.getState();
    expect(isPanelSectionOpen(st(), 'generate', 'model', SECTION_OPEN.model)).toBe(false);
    st().setOpen('generate', 'model', true);
    expect(isPanelSectionOpen(st(), 'generate', 'model', SECTION_OPEN.model)).toBe(true);
    st().reveal('generate', 'output');
    expect(isPanelSectionOpen(st(), 'generate', 'output', SECTION_OPEN.output)).toBe(true);
    expect(PANEL).toMatch(/defaultOpen=\{SECTION_OPEN\[k\]\}/);
    expect(KIT).toMatch(/const open = sections\.isOpen\(key, defaultOpen\);/);
  });
  it('one-line summaries', () => {
    expect(modelSectionSummary({ mode: 'image', model: 'Nano Banana 3', aspect: '1:1', size: '1K', thinking: 'medium', count: 1 }))
      .toBe('Nano Banana 3 · 1:1 · 1K · think medium');
    expect(modelSectionSummary({ mode: 'image', model: 'Nano Banana 3', aspect: 'source', size: '2K', count: 4 }))
      .toBe('Nano Banana 3 · as the source shape · 2K · 4 each');
    expect(outputSectionSummary({ format: 'png', where: 'Library', next: 'P_Generate_1.png' })).toBe('PNG · Library · next P_Generate_1.png');
    expect(outputSectionSummary({ format: 'jpg', where: '/Users/me/out' })).toBe('JPEG · /Users/me/out');
    const now = new Date(2026, 11, 19, 15, 0).getTime();
    expect(resultsSectionSummary([{ at: new Date(2026, 11, 19, 13, 13).getTime() }, { at: 1 }], now)).toBe('2 results · newest today 13:13');
    expect(resultsSectionSummary([])).toBe('none yet');
  });
});

describe('M10 small fixes', () => {
  it('BRK-08: only real tab ids open a tab; anything else opens the default tab', () => {
    expect(isSettingsTab('models')).toBe(true);
    expect(isSettingsTab('<img src=x onerror=alert(1)>')).toBe(false);
    expect(settingsRequest({ tab: '<img src=x>' })).toEqual({});
    expect(settingsRequest(null)).toEqual({});
    expect(settingsRequest({ tab: 'account' })).toEqual({ tab: 'account' });
    const modal = src('components/layout/SettingsModal.tsx');
    expect(modal).toMatch(/const defaultTab: SettingsTab = isSettingsTab\(askedTab\) \? askedTab : 'account';/);
    expect(src('components/layout/AppShell.tsx')).toMatch(/const req = settingsRequest\(\(e as CustomEvent\)\.detail\);/);
  });
  it('ADV-07: \"Check the key\" (Settings on AI Models) lands on the key field — scrolled + focused', () => {
    expect(settingsRequest({ tab: 'models' })).toEqual({ tab: 'models', focus: 'key' });
    expect(settingsRequest({ tab: 'models', focus: 'none' })).toEqual({ tab: 'models' });
    const modal = src('components/layout/SettingsModal.tsx');
    expect(modal).toMatch(/<input ref=\{keyFieldRef\} data-settings-api-key/);
    expect(modal).toMatch(/el\.scrollIntoView\(\{ block: 'center' \}\);\s*el\.focus\(\{ preventScroll: true \}\);/);
  });
  it('ADV-08: a failed card\'s accessible text = the plain sentence + a fix, never the raw API text', () => {
    const raw = 'gemini-nano-banana-3: models/gemini-nano-banana-3 is not found for API version v1beta';
    const sub = cardSubtitle({ base: 'Generate', state: 'failed:model', model: { short: 'Nano Banana 3', provider: { label: 'Google' } } as never, error: raw, pending: true });
    expect(sub.title).not.toContain('v1beta');
    expect(sub.title).not.toMatch(/choose another model in the inspector/);
    expect(sub.title.startsWith(failedModelSentence('Nano Banana 3'))).toBe(true);
    const fix = modelFailureFix({ type: 'generate', params: { model: 'nb3' } }, { served: ['gemini-nano-banana-3'] });
    expect(fix.sentence).toBe(failedModelSentence('Nano Banana 3'));
    expect(cardSubtitle({ base: 'G', state: 'failed:model', model: { short: 'Nano Banana 3', provider: { label: 'Google' } } as never, fixLabel: fix.fix.label }).title)
      .toBe(`${fix.sentence} Fix: ${fix.fix.label}.`);
  });
  it('ADV-09: the model menu price keeps off the edge (head wraps, price never shrinks, scroll bar has its own lane)', () => {
    const css = src('components/workshop/nodePanels/ModelChip.module.css');
    expect(css).toMatch(/\.rowHead \{[^}]*flex-wrap: wrap;[^}]*padding-right: 6px;/);
    expect(css).toMatch(/\.price \{[^}]*flex: 0 0 auto;/);
    expect(css).toMatch(/scrollbar-gutter: stable;/);
  });
});
