// R14 FIX lane BIBLE — regression tests for the verified Character Bible findings (fail before / pass after).
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { findPort } from '@/lib/pipeline/nodePorts';
import { consistentBibleNodes } from '@/lib/pipeline/bibleSync';
import {
  addRefs, bibleOf, emptyBible, normalizeBible, parseAgesText, parseHeightText, pickRefs, reconcileWired, wiredBibleInputs, withBible,
  type CharacterBible,
} from '@/lib/bible';
import { removeRef, removeVoice } from '@/components/workshop/bible/bibleModel';
import { lineupPictureOf } from '@/components/workshop/lineup/lineupModel';
import { composeLineup } from '@/pages/api/bibles/lineup';
import { audio, edge, mara, node, pictures } from './bible-fixtures';

const repo = resolve(__dirname, '../..');
const src = (p: string) => readFileSync(resolve(repo, p), 'utf8');
let seq = 0;
const ids = (p: string) => `${p}-${++seq}`;

describe('ADVOCATE-07 · bible fields commit to the card they were opened for', () => {
  it('the inspector keys the custom panel by node id (no field instance is reused for another card)', () => {
    expect(src('components/workshop/NodeInspector.tsx')).toMatch(/<customPanel\.Panel key=\{node\.id\} node=\{node\}/);
  });
  it('CommitText commits a dirty draft on unmount and never re-targets through a value change', () => {
    const s = src('components/workshop/bible/BibleFields.tsx');
    expect(s).toMatch(/useEffect\(\(\) => \(\) => \{[\s\S]{0,160}l\.onCommit\(l\.draft\)/);
  });
  it('A11Y-11: Esc on a clean field stops propagation too', () => {
    const s = src('components/workshop/bible/BibleFields.tsx');
    expect(s).toMatch(/e\.key === 'Escape'\) \{\s*\/\/[^\n]*\n\s*e\.preventDefault\(\); e\.stopPropagation\(\);/);
  });
});

describe('ADVOCATE-15 · Style DNA keywords keep what the user types', () => {
  it('tags widget binds the raw text (not the trimmed list)', () => {
    const s = src('components/workshop/NodeInspector.tsx');
    expect(s).toMatch(/case 'tags':\s*return <TagsInput/);
    expect(s).toMatch(/value=\{text\}/);
  });
});

describe('ADVOCATE-09/16 · rejected hero candidates never sent; user pictures not pushed out', () => {
  const bible = (): CharacterBible => {
    let b = addRefs(mara(), [
      ...[1, 2, 3, 4].map((k) => ({ url: `/generated/hero-${k}.webp`, source: 'board' as const, board: 'hero', tags: { view: 'front' as const } })),
      ...['front', 'side', 'back', 'extra', 'detail'].map((n) => ({ url: `/generated/own-${n}.webp`, source: 'import' as const, name: `${n}.png` })),
    ], ids);
    b = { ...b, heroRefId: b.refs[1].id, refs: b.refs.map((r, i) => (i === 1 ? { ...r, approved: true } : r)) };
    const key = `${b.heroRefId}|${b.refs[1].url}`;
    return addRefs(b, ['front', 'left', 'back'].map((v) => ({ url: `/generated/turn-${v}.webp`, source: 'board' as const, board: 'turnaround', heroKey: key, tags: { view: v as 'front' } })), ids);
  };
  it('6-picture cap: hero master + ≥ 3 own pictures, 0 rejected candidates', () => {
    const picked = pickRefs(bible(), { view: 'front' }, 6).map((r) => r.url.split('/').pop());
    expect(picked[0]).toBe('hero-2.webp');
    expect(picked.filter((u) => /^hero-[134]/.test(u!))).toEqual([]);
    expect(picked.filter((u) => u!.startsWith('own-')).length).toBeGreaterThanOrEqual(3);
    expect(picked).toHaveLength(6);
  });
  it('no hero approved yet: candidates are not references at all', () => {
    const b = { ...bible(), heroRefId: undefined };
    expect(pickRefs(b, {}, 14).some((r) => r.board === 'hero')).toBe(false);
  });
});

describe('BRK-14 · lineup uses a full-body figure and measures it', () => {
  it('turnaround front wins over hero candidates and face heads', () => {
    let b = addRefs(mara(), [
      { url: '/generated/h1.webp', source: 'board', board: 'hero', tags: { view: 'front' } },
      { url: '/generated/h2.webp', source: 'board', board: 'hero', tags: { view: 'front' } },
      { url: '/generated/f.webp', source: 'board', board: 'face', tags: { view: 'front' } },
    ], ids);
    b = { ...b, heroRefId: b.refs[1].id };
    const key = `${b.heroRefId}|/generated/h2.webp`;
    b = addRefs(b, [{ url: '/generated/t-front.webp', source: 'board', board: 'turnaround', heroKey: key, tags: { view: 'front' } }], ids);
    expect(lineupPictureOf(b)).toBe('/generated/t-front.webp');
    const noTurn = { ...b, refs: b.refs.filter((r) => r.board !== 'turnaround') };
    expect(lineupPictureOf(noTurn)).toBe('/generated/h2.webp');
  });
  it('ratioError is measured on the composed picture; portraits are flagged as not full-body', async () => {
    const sharp = (await import('sharp')).default;
    const fig = (w: number, h: number) => sharp({ create: { width: w + 20, height: h + 20, channels: 3, background: '#ffffff' } })
      .composite([{ input: { create: { width: w, height: h, channels: 3, background: '#203040' } }, top: 10, left: 10 }]).png().toBuffer();
    const out = await composeLineup([
      { name: 'Tall', heightCm: 180, picture: await fig(60, 240) },
      { name: 'Portrait', heightCm: 150, picture: await fig(200, 250) },
    ]);
    expect(out.measured.map((m) => m.heightPx)).toEqual(out.items.map((i) => i.heightPx));
    expect(out.notFullBody).toEqual(['Portrait']);
  });
});

describe('STW-02 · Remove on a wired reference really removes it (store + sync)', () => {
  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  const card = () => S().nodes.find((n) => n.id === 'c')!;
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('stays removed while the wire stays; others keep id/tags/hero; one labelled step; voices too; unwire+rewire restores', () => {
    usePipelineStore.setState({ nodes: [node('c', 'character-profile', [], { params: { name: 'Mara' } }), pictures('imp', ['a.png', 'b.png']), audio('au', ['take.wav'])], edges: [] });
    settle();
    const wire = (from: string, port: string) => {
      S().startEdge(from, 'out', findPort(S().nodes.find((n) => n.id === from)!, 'out', 'out')!.type, 'out');
      S().completeEdge('c', port, findPort(card(), port, 'in')!.type, 'in'); settle();
    };
    wire('imp', 'refs'); wire('au', 'voice');
    const [a, bRef] = bibleOf(card()).refs;
    S().bibleEdit('c', 'Tagged b.png as front view', (x) => ({ ...x, refs: x.refs.map((r) => (r.id === bRef.id ? { ...r, tags: { view: 'front' } } : r)) })); settle();
    S().approveHeroMaster('c', bRef.id); settle();
    const d0 = S().undoDepth;
    S().bibleEdit('c', 'Removed a.png from Mara', (x) => removeRef(x, a.id)); settle();
    let b = bibleOf(card());
    expect(b.refs.map((r) => r.id)).toEqual([bRef.id]);
    expect(b.refs[0].tags).toEqual({ view: 'front' });
    expect(b.heroRefId).toBe(bRef.id);
    expect(S().undoDepth - d0).toBe(1);
    expect(S().undoLabel).toBe('Removed a.png from Mara');
    // An unrelated edit (sync runs again) does not bring it back.
    S().bibleEdit('c', 'Set Mara eyes to green', (x) => ({ ...x, eyes: 'green' })); settle();
    expect(bibleOf(card()).refs).toHaveLength(1);
    // Voice sample from a wire.
    const v = bibleOf(card()).voice.samples[0];
    S().bibleEdit('c', 'Removed voice sample take.wav from Mara', (x) => removeVoice(x, v.id)); settle();
    expect(bibleOf(card()).voice.samples).toHaveLength(0);
    // Undo brings the voice back (one step).
    S().undo(); settle();
    expect(bibleOf(card()).voice.samples).toHaveLength(1);
    // Unwire the pictures and wire them again: both come back (the exclusion is forgotten).
    usePipelineStore.setState({ edges: S().edges.filter((e) => e.toPort !== 'refs') }); settle();
    b = bibleOf(card());
    expect(b.refs.filter((r) => r.source === 'wired')).toHaveLength(0);
    expect(b.excluded ?? []).toEqual([]);
    wire('imp', 'refs');
    expect(bibleOf(card()).refs).toHaveLength(2);
  });
});

describe('STW-03 / BRK-04 / STW-09 · wired sync stores library files only, follows the version, never silent', () => {
  const charWith = (b: CharacterBible) => withBible(node('c', 'character-profile'), b);
  // R15.2 CH-9c changed this pin: a data-URL PICTURE is not stored and not "refused" any more — it is WAITING (named)
  // while the workshop moves it into the library (promotePicture.ts); blob URLs are still refused (r152-ingest.test.ts).
  it('a data-URL version is not stored (named as waiting, no refusal toast); once ingested the ref appears with the library URL', () => {
    const sheet = node('sheet', 'character-sheet-gen', [{ id: 's1', label: 'v1', createdAt: 1, image: 'data:image/png;base64,AAAAAAAA' }]);
    const edges = [edge('sheet', 'c', 'refs', 'image')];
    const refused = new Map();
    const waiting = new Map<string, string[]>();
    const nodes = consistentBibleNodes([charWith(mara()), sheet], edges, () => 'v', refused, waiting);
    expect(bibleOf(nodes[0]).refs).toHaveLength(0);
    expect(refused.size).toBe(0);
    expect(waiting.get('c')).toEqual(['v1']);
    const ingested = { ...sheet, variants: [{ ...sheet.variants[0], image: '/generated/imp-aaa-v1.webp' }] };
    const after = consistentBibleNodes([nodes[0], ingested], edges, () => 'v');
    expect(bibleOf(after[0]).refs.map((r) => r.url)).toEqual(['/generated/imp-aaa-v1.webp']);
  });
  it('a kept wired ref follows its version URL and keeps id + tags', () => {
    const imp = pictures('imp', ['a.png']);
    const edges = [edge('imp', 'c', 'refs')];
    let b = reconcileWired(mara(), wiredBibleInputs('c', [charWith(mara()), imp], edges), ids);
    b = { ...b, refs: [{ ...b.refs[0], tags: { view: 'front' } }] };
    const moved = { ...imp, variants: [{ ...imp.variants[0], image: '/generated/imp-new.webp' }] };
    const next = reconcileWired(b, wiredBibleInputs('c', [charWith(b), moved], edges), ids);
    expect(next.refs).toEqual([{ ...b.refs[0], url: '/generated/imp-new.webp' }]);
  });
  it('wired voices over the 5-sample limit are reported (toast), not dropped silently', () => {
    const au = audio('au', ['1.wav', '2.wav', '3.wav', '4.wav', '5.wav', '6.wav', '7.wav']);
    const refused = new Map();
    const nodes = consistentBibleNodes([charWith(mara()), au], [edge('au', 'c', 'voice', 'audio')], () => 'v', refused);
    expect(bibleOf(nodes[0]).voice.samples).toHaveLength(5);
    expect(refused.get('c')?.refused).toEqual(['6.wav (over the 5-sample limit)', '7.wav (over the 5-sample limit)']);
  });
  it('installBibleSync shows the refusal once as a toast', () => {
    vi.useFakeTimers();
    const S = usePipelineStore.getState;
    S().clearAll(); vi.advanceTimersByTime(1000);
    const before = useToastStore.getState().toasts.length;
    usePipelineStore.setState({ nodes: [charWith(mara()), audio('au', ['1.wav', '2.wav', '3.wav', '4.wav', '5.wav', '6.wav'])], edges: [] });
    usePipelineStore.setState({ edges: [edge('au', 'c', 'voice', 'audio')] });
    usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === 'au' ? { ...n, title: 'renamed' } : n)) });
    const toasts = useToastStore.getState().toasts.slice(before);
    expect(toasts.filter((t) => /not added to Mara Voss/.test(t.title ?? ''))).toHaveLength(1);
    S().clearAll(); vi.advanceTimersByTime(1000); vi.useRealTimers();
  });
});

describe('STW-04 / BRK-01 / BRK-02 · one height parser, ages never wiped by a typo', () => {
  const cm = (t: string) => { const r = parseHeightText(t); return 'cm' in r ? r.cm : r.error; };
  it.each([
    ['172', 172], ['172 cm', 172], ['1.72', 172], ['1,72', 172], ['1.72 m', 172], ['1.7', 170],
    ["5'8", 172.7], ['5′8″', 172.7], ['5’8”', 172.7], ["5'8''", 172.7], ['5 ft 8 in', 172.7], ['5 feet 8', 172.7], ['5 8', 172.7],
    ['5.8', 172.7], ["5'8.5\"", 174], ["6'", 182.9],
  ])('%s → %s cm', (t, want) => { expect(cm(t)).toBeCloseTo(want as number, 1); });
  it.each(['0', '300', '9 9', 'tall', "5'14"])('%s is refused with a reason (never clamped)', (t) => {
    expect(typeof cm(t)).toBe('string');
  });
  it('ages: strict, reasoned', () => {
    expect(parseAgesText('20, 45, 70')).toEqual({ years: [20, 45, 70] });
    expect(parseAgesText('')).toEqual({ years: [] });
    for (const t of ['twenty', '-5, 200', '1e3', '20, 4.5']) expect('error' in parseAgesText(t)).toBe(true);
  });
  it('the panel uses the strict parsers (a refusal returns the reason)', () => {
    const s = src('components/workshop/bible/BiblePanel.tsx');
    expect(s).toMatch(/parseAgesText\(v\)/);
    expect(s).toMatch(/parseHeightText\(raw\)/);
  });
});

describe('BRK-03 · normalizeBible enforces the contract', () => {
  it('clamps voice numbers, drops unknown keys, dedupes ids/urls/years, refuses script URLs', () => {
    const b = normalizeBible({
      voice: { pitchSt: 99, paceWpm: 9999, energy: -4, evil: '<x>', samples: [] },
      refs: [{ id: 'dup', url: '/generated/a.webp' }, { id: 'dup', url: '/generated/b.webp' }, { id: 'x', url: '/generated/a.webp' }, { id: 'j', url: 'javascript:alert(1)' }],
      ageStages: [{ years: 200 }, { years: 110 }],
      evil: 1,
    });
    expect(b.voice).toEqual({ samples: [], pitchSt: 12, paceWpm: 220, energy: 1 });
    expect(b.refs.map((r) => [r.id, r.url])).toEqual([['dup', '/generated/a.webp'], ['dup-2', '/generated/b.webp']]);
    expect(b.ageStages.map((s) => s.years)).toEqual([110]);
    expect((b as unknown as Record<string, unknown>).evil).toBeUndefined();
    expect(normalizeBible(emptyBible())).toEqual(emptyBible());
  });
});
