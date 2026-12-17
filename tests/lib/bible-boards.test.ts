// R14 lane SHEET+STYLE — Bible boards (SPEC §4, CB-08/CB-10): plans, prices, stale marks, the batch quote with ONE
// confirm above $1, and the runner's spend gate + writes (fakes only; no network).
import { describe, expect, it } from 'vitest';
import { approveHero, heroKeyOf, type CharacterBible } from '../../lib/bible';
import {
  BOARD_IDS, boardLabel, boardRunAllowed, boardStatus, planBoard, planBoards, quoteBoards, runBoardPlans, styleNodesFor,
  type BoardPlan,
} from '../../lib/pipeline/bibleBoards';
import { sheetPlan } from '../../lib/pipeline/runners/characterSheet';
import { edge, mara, node, pictures } from './bible-fixtures';
import type { PipelineNode } from '../../types/pipeline';

const REFS = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, url: `/generated/m${i + 1}.webp`, tags: {}, source: 'import' as const, name: `m${i + 1}.png` }));

function char(id: string, b: CharacterBible): PipelineNode {
  return node(id, 'character-profile', [], { params: { bible: b }, title: id });
}
function withHero(b: CharacterBible): CharacterBible {
  return approveHero({ ...b, refs: REFS(3) }, 'r2');
}
const graphOf = (...nodes: PipelineNode[]) => ({ nodes, edges: [] as ReturnType<typeof edge>[] });

describe('board plans (§4)', () => {
  it('hero master: 4 candidates at 4:5 with every reference, priced, never stale', () => {
    const c = char('c', { ...mara(), refs: REFS(3) });
    const p = planBoard('hero', 'c', graphOf(c));
    expect(p.blocker).toBeUndefined();
    expect(p.items).toHaveLength(4);
    expect(p.items[0].aspectRatio).toBe('4:5');
    expect(p.items[0].images).toHaveLength(3);
    expect(p.items[0].prompt).toMatch(/^Reference pictures, in order: Reference 1 — Mara Voss reference \(m1\.png\)/);
    expect(p.items[0].prompt).toContain('20 years old');
    expect(p.items[0].prompt).toContain('Identity lock (never change): freckles across the nose');
    expect(p.usd).toBeGreaterThan(0);
    expect(p.usd).toBeCloseTo(p.items.reduce((s, i) => s + i.usd, 0), 10);
    expect(p.heroKey).toBeUndefined();
  });

  it('boards 2-9 are blocked until a hero master is approved, then send it as Reference 1', () => {
    const noHero = char('c', { ...mara(), refs: REFS(3) });
    for (const id of BOARD_IDS.filter((x) => x !== 'hero')) expect(planBoard(id, 'c', graphOf(noHero)).blocker).toMatch(/hero master/);
    const c = char('c', withHero(mara()));
    const face = planBoard('face', 'c', graphOf(c));
    expect(face.items.map((i) => i.tags.view)).toEqual(['front', 'front-left', 'left', 'front-right', 'right']);
    expect(face.items[0].images[0]).toEqual({ url: '/generated/m2.webp', label: 'Reference 1 — Mara Voss hero master' });
    expect(face.heroKey).toBe(heroKeyOf(withHero(mara())));
  });

  it('turnaround 5 or 8 views, orthographic, one axis', () => {
    const c = char('c', withHero(mara()));
    expect(planBoard('turnaround', 'c', graphOf(c)).items).toHaveLength(5);
    const eight = planBoard('turnaround', 'c', graphOf(c), { turnaroundViews: 8 });
    expect(eight.items.map((i) => i.key)).toEqual(['front', 'front-left', 'left', 'back-left', 'back', 'back-right', 'right', 'front-right']);
    expect(eight.items[2].prompt).toContain('Left profile view (90°), eye level, orthographic');
    expect(eight.items[2].prompt).toContain('orthographic');
    expect(eight.items[2].prompt).toContain('change only the view');
  });

  it('expressions = 3 × 3 with intensity words, tagged by expression', () => {
    const p = planBoard('expressions', 'c', graphOf(char('c', withHero(mara()))), { expressions: ['joy', 'fear', 'smirk'] });
    expect(p.items).toHaveLength(9);
    expect(p.items.map((i) => i.label).slice(0, 3)).toEqual(['subtle joy', 'moderate joy', 'strong joy']);
    expect(p.items[8].tags).toEqual({ view: 'front', expression: 'smirk' });
    expect(p.items[5].prompt).toContain('Strong fear expression, same face');
  });

  it('looks: front + back per look; ages: one per stage; blockers name what is missing', () => {
    const b = withHero(mara({ looks: [{ id: 'look-a', name: 'Natural', wardrobe: 'yellow raincoat' }, { id: 'look-b', name: 'Smoky', makeup: 'smoky eyes' }],
      ageStages: [{ id: 'a1', years: 20 }, { id: 'a2', years: 45, delta: 'grey temples' }, { id: 'a3', years: 70 }] }));
    const c = char('c', b);
    const looks = planBoard('looks', 'c', graphOf(c));
    expect(looks.items.map((i) => i.key)).toEqual(['look-a-front', 'look-a-back', 'look-b-front', 'look-b-back']);
    expect(looks.items[2].prompt).toContain('smoky eyes');
    const ages = planBoard('ages', 'c', graphOf(c));
    expect(ages.items.map((i) => i.tags.age)).toEqual([20, 45, 70]);
    expect(ages.items[1].aspectRatio).toBe('16:9');
    expect(ages.items[1].prompt).toContain('Same person at 45 years old: grey temples');
    const bare = char('d', withHero({ ...mara(), looks: [], ageStages: [] }));
    expect(planBoard('looks', 'd', graphOf(bare)).blocker).toBe('Add a look first.');
    expect(planBoard('ages', 'd', graphOf(bare)).blocker).toMatch(/age stages/);
  });

  it('lighting matrix: 6 set-ups × 3 looks × 2 ages = 36 pictures, quoted before spending (CB-10)', () => {
    const b = withHero(mara({ looks: [{ id: 'l1', name: 'A' }, { id: 'l2', name: 'B' }, { id: 'l3', name: 'C' }] }));
    const p = planBoard('lighting', 'c', graphOf(char('c', b)), { lightLooks: ['l1', 'l2', 'l3'], lightAges: [20, 70] });
    expect(p.items).toHaveLength(36);
    expect(new Set(p.items.map((i) => i.key)).size).toBe(36);
    expect(p.items[0].tags).toEqual({ light: 'flat', view: 'front', look: 'l1', age: 20 });
    const rem = p.items.find((i) => i.key === 'rembrandt-l2-70')!;
    expect(rem.prompt).toContain('Rembrandt lighting');
    const q = quoteBoards([p]);
    expect(q.runs).toBe(36);
    expect(q.needsConfirm).toBe(true);
    expect(q.summary).toMatch(/^1 board · 36 pictures · ≈ \$\d+\.\d\d$/);
  });

  it('lineup: needs a cast with heights; one 21:9 picture with every member labelled and heights to scale', () => {
    const a = char('a', withHero(mara()));
    expect(planBoard('lineup', 'a', graphOf(a)).blocker).toMatch(/another character/);
    const b = char('b', { ...mara(), name: 'Tom', heightCm: undefined, refs: [{ id: 't1', url: '/generated/t1.webp', tags: {}, source: 'import' }] });
    expect(planBoard('lineup', 'a', graphOf(a, b)).blocker).toBe('Set the height of Tom.');
    const b2 = char('b', { ...mara(), name: 'Tom', heightCm: 195, refs: [{ id: 't1', url: '/generated/t1.webp', tags: {}, source: 'import' }] });
    const p = planBoard('lineup', 'a', graphOf(a, b2));
    expect(p.items).toHaveLength(1);
    expect(p.items[0].aspectRatio).toBe('21:9');
    expect(p.items[0].images.map((i) => i.label)).toEqual(['Reference 1 — Mara Voss hero master', 'Reference 2 — Tom reference']);
    expect(p.items[0].prompt).toContain('Mara Voss 172 cm (5′8″), Tom 195 cm (6′5″)');
  });

  it('style board: needs a Style DNA next to the character; sends its pictures + negatives', () => {
    const c = char('c', withHero(mara()));
    expect(planBoard('style', 'c', graphOf(c)).blocker).toMatch(/Style DNA/);
    const style = node('sd', 'style-dna', [], { params: { artStyle: 'watercolor', keywords: ['soft pastel'], avoid: ['photo'] } });
    const sheet = node('sheet', 'character-sheet-gen');
    const imp = pictures('imp', ['s1.png']);
    const g = { nodes: [c, style, sheet, imp], edges: [edge('c', 'sheet', 'character', 'character' as never), edge('sd', 'sheet', 'style', 'style' as never), edge('imp', 'sd', 'refs')] };
    expect(styleNodesFor('c', g.nodes, g.edges).map((n) => n.id)).toEqual(['sd']);
    const p = planBoard('style', 'c', g);
    expect(p.items).toHaveLength(3);
    expect(p.items[0].negative).toBe('photo');
    expect(p.items[0].prompt).toContain('Style: watercolor, soft pastel.');
    expect(p.items[0].images.at(-1)!.label).toBe('Reference 4 — style reference (imp): borrow palette and texture only');
  });
});

describe('stale marks (CB-08)', () => {
  it('approving another hero master marks the board refs stale; hero candidates never are', () => {
    let b = withHero(mara());
    const key = heroKeyOf(b);
    b = { ...b, refs: [...b.refs,
      { id: 'h1', url: '/generated/h1.webp', tags: {}, source: 'board', board: 'hero' },
      { id: 't1', url: '/generated/t1.webp', tags: { view: 'left' }, source: 'board', board: 'turnaround', heroKey: key }] };
    expect(boardStatus(b, 'turnaround')).toEqual({ made: 1, staleCount: 0, stale: false });
    const b2 = approveHero(b, 'h1');
    expect(boardStatus(b2, 'turnaround')).toEqual({ made: 1, staleCount: 1, stale: true });
    expect(boardStatus(b2, 'hero').stale).toBe(false);
    const plan = planBoard('turnaround', 'c', graphOf(char('c', b2)));
    expect(plan.stale).toBe(true);
    expect(plan.heroKey).toBe(heroKeyOf(b2));
  });
});

describe('quote + spend gate', () => {
  it('ONE quote over the batch; blocked boards listed, never priced; gate above $1 needs a covering approval', () => {
    const c = char('c', withHero(mara()));
    const plans = planBoards('c', graphOf(c), {}, ['face', 'turnaround', 'ages']);
    const q = quoteBoards(plans);
    expect(q.boards).toEqual(['face', 'turnaround']);
    expect(q.blocked.map((b) => b.id)).toEqual(['ages']);
    expect(q.runs).toBe(10);
    expect(q.usd).toBeCloseTo(plans[0].usd + plans[1].usd, 10);
    expect(boardRunAllowed({ usd: 0.5, limit: 1 })).toBe(true);
    expect(boardRunAllowed({ usd: 1.4, limit: 1 })).toBe(false);
    expect(boardRunAllowed({ usd: 1.4, limit: 1 }, 1.4)).toBe(true);
    expect(boardRunAllowed({ usd: 2, limit: 1 }, 1.4)).toBe(false);
  });
});

function fakeFetch(log: { url: string; body: any }[], fail?: (n: number) => boolean): typeof fetch {
  let n = 0;
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    log.push({ url, body });
    if (url.endsWith('/generate')) {
      n += 1;
      if (fail?.(n)) return new Response(JSON.stringify({ error: 'quota' }), { status: 429 });
      return new Response(JSON.stringify({ dataUrl: 'data:image/png;base64,AAAA' }), { status: 200 });
    }
    return new Response(JSON.stringify({ url: `/generated/${body.stem}.webp`, fileName: `${body.stem}.webp`, width: 800, height: 1000 }), { status: 200 });
  }) as unknown as typeof fetch;
}

describe('runBoardPlans', () => {
  const c = char('c', withHero(mara()));
  const deps = (log: any[], writes: { refs: any[]; label: string }[], fail?: (n: number) => boolean) => ({
    fetch: fakeFetch(log, fail), toDataUrl: async (u: string) => `data:${u}`, apiKey: 'k', projectId: 'proj-1', name: 'Mara Voss',
    addRefs: (refs: any[], label: string) => { writes.push({ refs, label }); return refs.length; },
  });

  it('one labelled bible write per board, refs tagged + stamped, request bodies exact', async () => {
    const log: any[] = []; const writes: any[] = [];
    const plans = planBoards('c', graphOf(c), {}, ['face']);
    const r = await runBoardPlans(plans, deps(log, writes));
    expect(r).toMatchObject({ added: 5, calls: 5, perBoard: { face: 5 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].label).toBe('Added 5 face sheet pictures to Mara Voss');
    expect(writes[0].refs[2]).toEqual({ url: '/generated/mara-voss-face-left.webp', tags: { view: 'left' }, source: 'board', board: 'face',
      heroKey: heroKeyOf(withHero(mara())), name: 'mara-voss-face-left.webp', width: 800, height: 1000 });
    const gen = log.filter((x) => x.url.endsWith('/generate'));
    expect(gen[0].body).toMatchObject({ kind: 'image', aspectRatio: '1:1', imageSize: '1K', apiKey: 'k' });
    expect(gen[0].body.images[0]).toBe('data:/generated/m2.webp');
    expect(log.filter((x) => x.url.endsWith('/save-output'))[0].body).toMatchObject({ saveTo: 'project', projectId: 'proj-1', format: 'webp' });
  });

  it('refuses above the limit without approval — 0 calls', async () => {
    const b = withHero(mara({ looks: [{ id: 'l1', name: 'A' }, { id: 'l2', name: 'B' }, { id: 'l3', name: 'C' }] }));
    const plans: BoardPlan[] = [planBoard('lighting', 'c', graphOf(char('c', b)), { lightLooks: ['l1', 'l2', 'l3'], lightAges: [20, 70] })];
    const log: any[] = []; const writes: any[] = [];
    const r = await runBoardPlans(plans, deps(log, writes));
    expect(r.refused).toMatch(/above the \$1\.00 limit/);
    expect(log).toHaveLength(0);
    const ok = await runBoardPlans(plans, deps(log, writes), quoteBoards(plans).usd);
    expect(ok.calls).toBe(36);
  });

  it('stops at the first failure and keeps what was made', async () => {
    const log: any[] = []; const writes: any[] = [];
    const plans = planBoards('c', graphOf(c), {}, ['face', 'turnaround']);
    const r = await runBoardPlans(plans, deps(log, writes, (n) => n === 3));
    expect(r.error).toMatch(/Face sheet — left profile view: quota/);
    expect(r.calls).toBe(3);
    expect(boardLabel({ id: 'ages' }, 3, 'Mara Voss')).toBe('Added 3 age stage pictures to Mara Voss');
    expect(writes.map((w) => w.refs.length)).toEqual([2]);
  });
});

describe('Character Sheet polish', () => {
  it('warns when no hero master is approved and when references are capped', () => {
    const sheet = node('sheet', 'character-sheet-gen', [], { params: { layout: 'turnaround', model: 'gemini-2.5-flash-image' } });
    const plan = sheetPlan(sheet, { character: char('c', { ...mara(), refs: REFS(5) }) });
    expect(plan.pictures).toHaveLength(3);
    expect(plan.warnings).toContain('No hero master approved — references are sent in import order. Approve one in the Character bible.');
    expect(plan.warnings).toContain('3 of 5 references sent (this model takes 3) — 2 of your pictures left out.');
    const boardOnly = { ...withHero(mara()), refs: [...withHero(mara()).refs, ...REFS(6).map((r) => ({ ...r, id: `b${r.id}`, url: `/generated/b-${r.url.slice(11)}`, source: 'board' as const, board: 'face' }))] };
    expect(sheetPlan(sheet, { character: char('c', boardOnly) }).warnings).toEqual([]);
    const ok = sheetPlan(sheet, { character: char('c', withHero(mara())) });
    expect(ok.warnings).toEqual([]);
  });
});
