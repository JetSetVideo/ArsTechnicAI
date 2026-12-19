// ─────────────────────────────────────────────────────────────────────────────
// R14 lane SHEET+STYLE — the Character Bible's boards (docs/r14-assets/PROMPT.md §4, CB-08/CB-10).
//
// A board is a deliverable picture set made from ONE bible: 1 Hero master (4:5, approve 1 of 4) → 2 Face sheet
// (5 views) → 3 Turnaround (5 or 8 views, ortho) → 4 Expressions (3×3) → 5 Lineup with the cast (21:9) → 6 Looks
// (front + back per look) → 7 Lighting matrix (set-ups × looks × ages) → 8 Age stages (16:9) → 9 Style board.
// Every board after #1 sends the hero master as Reference 1 and changes exactly ONE axis (view, expression, look,
// light, age, style). Each picture is one /api/pipeline/generate call; its result becomes a bible reference with
// `source:'board'`, `board:<id>`, the tags of its axis and `heroKey` (lib/bible/stale.ts), so approving another hero
// master marks boards 2-9 stale.
//
// Pure: plans (exact request per picture), price (the app's own runUsd), stale state, the batch quote with ONE
// confirm above the limit, and the spend gate the runner checks BEFORE any call (same rule as approveGenerateRun).
// ─────────────────────────────────────────────────────────────────────────────

import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import {
  BIBLE_NODE_TYPE, STYLE_DNA_TYPE, VIEWS,
  bibleFor, bibleLine, bibleOf, formatHeight, heroKeyOf, heroOf, isRefStale, labelRefs, lightSetupOf, negativeText,
  pickRefs, refCap, refsLine, styleFromNode, styleRefsOf, viewOf,
  type BibleRequest, type CharacterBible, type CompiledStyle, type Intensity, type NewRef, type RefTags, type ViewId,
} from '@/lib/bible';
import { runUsd } from '@/lib/pipeline/generatePlan';
import { approvalCovers, projectLimit } from '@/lib/pipeline/runQuote';

export const BOARD_IDS = ['hero', 'face', 'turnaround', 'expressions', 'lineup', 'looks', 'lighting', 'ages', 'style'] as const;
export type BoardId = typeof BOARD_IDS[number];

/** Spend limit of a board batch when the canvas has no Generate: above it the batch asks ONCE (the Generate default `confirmAbove`). */
export const BOARD_CONFIRM_ABOVE = 1;
/**
 * R14 FIX (BRK-10): the user's own limit — the project limit Run all uses (lowest Generate "Ask before spending more
 * than" on the canvas, $1 without one), so a user who asked for $0 is asked before every paid board.
 */
export const boardLimit = (nodes: PipelineNode[]): number => projectLimit(nodes);
export const HERO_CANDIDATES = 4;
export const FACE_VIEWS: ViewId[] = ['front', 'front-left', 'left', 'front-right', 'right'];
export const TURNAROUND_VIEWS: Record<5 | 8, ViewId[]> = {
  5: ['front', 'front-left', 'left', 'back', 'right'],
  8: VIEWS.map((v) => v.id),
};
export const DEFAULT_EXPRESSIONS = ['joy', 'sadness', 'anger'];
export const DEFAULT_LIGHT_SETUPS = ['flat', 'three-point', 'rembrandt', 'butterfly', 'split', 'rim'];
export const STYLE_SHOTS = [
  { key: 'portrait', label: 'portrait', request: { view: 'front', lens: 85 } as BibleRequest, layout: 'head-and-shoulders portrait' },
  { key: 'full-body', label: 'full body', request: { view: 'front-left', lens: 50 } as BibleRequest, layout: 'full-body figure, three-quarter view' },
  { key: 'scene', label: 'in a scene', request: { view: 'front-right', lens: 35 } as BibleRequest, layout: 'the character in a simple setting that shows the style' },
];

export interface BoardOptions {
  turnaroundViews?: 5 | 8;
  /** Expressions board: 3 expressions × 3 intensities (3×3). Custom words allowed. */
  expressions?: string[];
  /** Lighting matrix axes: set-ups × looks × ages (empty looks/ages = the default look, the bible's age). */
  lightSetups?: string[];
  lightLooks?: string[];
  lightAges?: number[];
  imageSize?: '1K' | '2K';
  model?: string;
}

export interface BoardMeta { id: BoardId; n: number; title: string; axis: string; aspectRatio: string }

/** Board titles + the one axis each changes (UI words = SPEC §4). */
export const BOARDS: Record<BoardId, BoardMeta> = {
  hero: { id: 'hero', n: 1, title: 'Hero master', axis: '4 portraits — approve 1 as the hero master', aspectRatio: '4:5' },
  face: { id: 'face', n: 2, title: 'Face sheet', axis: '5 head views', aspectRatio: '1:1' },
  turnaround: { id: 'turnaround', n: 3, title: 'Turnaround', axis: 'full-body views, orthographic, same baseline', aspectRatio: '9:16' },
  expressions: { id: 'expressions', n: 4, title: 'Expressions', axis: '3 expressions × 3 intensities', aspectRatio: '1:1' },
  lineup: { id: 'lineup', n: 5, title: 'Lineup', axis: 'the cast side by side, heights to scale', aspectRatio: '21:9' },
  looks: { id: 'looks', n: 6, title: 'Looks', axis: 'front + back per look', aspectRatio: '9:16' },
  lighting: { id: 'lighting', n: 7, title: 'Lighting matrix', axis: 'light set-ups × looks × ages', aspectRatio: '4:5' },
  ages: { id: 'ages', n: 8, title: 'Age stages', axis: 'one picture per age stage, same pose and light', aspectRatio: '16:9' },
  style: { id: 'style', n: 9, title: 'Style board', axis: 'the character in the locked style (optional)', aspectRatio: '4:5' },
};

export interface BoardPicture { url: string; label: string }
/** One picture of a board = one model call. */
export interface BoardItem {
  board: BoardId;
  /** Unique within the board ("left", "joy-3", "rembrandt-look-a-45"). */
  key: string;
  /** Human words for the picture ("left profile view", "strong joy"). */
  label: string;
  prompt: string;
  negative: string;
  images: BoardPicture[];
  aspectRatio: string;
  imageSize: '1K' | '2K';
  model?: string;
  tags: RefTags;
  usd: number;
}

export interface BoardPlan extends BoardMeta {
  items: BoardItem[];
  usd: number;
  runs: number;
  /** Why the board cannot run yet (nothing is sent), else undefined. */
  blocker?: string;
  /** Pictures this board already added to the bible / how many of them are stale. */
  made: number;
  staleCount: number;
  stale: boolean;
  /** Hero key stamped on the refs it adds (undefined for the hero board: candidates are never stale). */
  heroKey?: string;
}

export interface BoardGraph { nodes: PipelineNode[]; edges: PipelineEdge[] }

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
const INTENSITIES: Intensity[] = [1, 2, 3];
const INTENSITY_LABEL: Record<Intensity, string> = { 1: 'subtle', 2: 'moderate', 3: 'strong' };

/** Style DNA cards that feed a card this character also feeds (the bible's style lock), or one wired straight in. */
export function styleNodesFor(charId: string, nodes: PipelineNode[], edges: PipelineEdge[]): PipelineNode[] {
  const consumers = new Set(edges.filter((e) => e.from === charId).map((e) => e.to));
  const ids = new Set(edges.filter((e) => consumers.has(e.to) || e.to === charId).map((e) => e.from));
  return nodes.filter((n) => n.type === STYLE_DNA_TYPE && ids.has(n.id));
}

/** The other Character cards on the canvas (the cast of a lineup), this one first. */
export function castFor(charId: string, nodes: PipelineNode[]): PipelineNode[] {
  const self = nodes.find((n) => n.id === charId);
  return [...(self ? [self] : []), ...nodes.filter((n) => n.type === BIBLE_NODE_TYPE && n.id !== charId)];
}

/** Board status from the bible alone: pictures it made, how many were made from another hero master. */
export function boardStatus(bible: CharacterBible, id: BoardId): { made: number; staleCount: number; stale: boolean } {
  const refs = bible.refs.filter((r) => r.board === id);
  const staleCount = refs.filter((r) => isRefStale(bible, r)).length;
  return { made: refs.length, staleCount, stale: staleCount > 0 };
}

/** Per-picture price (≈, the Generate estimate: prompt + reference pictures + one output picture). */
export const itemUsd = (prompt: string, pictures: number, imageSize: '1K' | '2K') =>
  runUsd({ route: 'generate', kind: 'image', model: 'nb2', imageSize, masked: false }, prompt.length, pictures);

interface ItemSpec { key: string; label: string; request: BibleRequest; lead: string; tags: RefTags; aspectRatio?: string }

function buildItem(board: BoardId, node: PipelineNode, spec: ItemSpec, style: CompiledStyle, opts: BoardOptions, extraImages: BoardPicture[] = []): BoardItem {
  const imageSize = opts.imageSize ?? '1K';
  const cap = refCap(opts.model);
  const budget = Math.max(1, cap - extraImages.length);
  const out = bibleFor(node, { ...spec.request, model: opts.model, budget }, { style });
  const images: BoardPicture[] = [...out.refs.map((r) => ({ url: r.url, label: r.label })), ...extraImages.map((p, i) => ({ ...p, label: p.label.replace(/^Reference \?/, `Reference ${out.refs.length + i + 1}`) }))];
  const prompt = [refsLine(images), spec.lead, out.prompt].filter(Boolean).join(' ');
  return {
    board, key: spec.key, label: spec.label, prompt, negative: negativeText(out.negatives), images,
    aspectRatio: spec.aspectRatio ?? BOARDS[board].aspectRatio, imageSize, ...(opts.model ? { model: opts.model } : {}),
    tags: spec.tags, usd: itemUsd(prompt, images.length, imageSize),
  };
}

const KEEP = 'Keep everything else exactly as Reference 1 (the hero master): same face, identity, proportions';

/** The exact plan of one board (pure). */
export function planBoard(id: BoardId, charId: string, graph: BoardGraph, opts: BoardOptions = {}): BoardPlan {
  const meta = BOARDS[id];
  const node = graph.nodes.find((n) => n.id === charId);
  const empty = (blocker: string): BoardPlan => ({ ...meta, items: [], usd: 0, runs: 0, blocker, made: 0, staleCount: 0, stale: false });
  if (!node) return empty('Character card not found.');
  const bible = bibleOf(node);
  const status = id === 'hero' ? { made: bible.refs.filter((r) => r.board === 'hero').length, staleCount: 0, stale: false } : boardStatus(bible, id);
  const styleNode = styleNodesFor(charId, graph.nodes, graph.edges)[0];
  const style = styleFromNode(styleNode);
  const hero = heroOf(bible);
  const name = bible.name.trim() || node.title || 'the character';
  const specs: ItemSpec[] = [];
  let blocker: string | undefined;
  let extra: BoardPicture[] = [];
  let shared: Pick<BoardItem, 'prompt' | 'images'> | undefined;

  if (id === 'hero') {
    if (!bible.name.trim() && !bible.refs.length) blocker = 'Name the character or add a picture first.';
    for (let k = 1; k <= HERO_CANDIDATES; k += 1) {
      specs.push({ key: `candidate-${k}`, label: `candidate ${k} of ${HERO_CANDIDATES}`, tags: { view: 'front' },
        request: { view: 'front', lens: 85, layout: 'Layout: hero master portrait, head to mid-thigh, neutral background, even light' },
        lead: `Hero master portrait of ${name} (candidate ${k} of ${HERO_CANDIDATES}): the definitive look every later board copies.` });
    }
  } else if (!hero) {
    blocker = 'Approve a hero master first — run the Hero master board and pick 1 of its 4 pictures.';
  }

  if (!blocker && id === 'face') {
    for (const v of FACE_VIEWS) {
      const label = `${viewOf(v)?.label ?? v} view`;
      specs.push({ key: v, label, tags: { view: v }, request: { view: v, lens: 85, layout: 'Layout: head and shoulders, neutral background' },
        lead: `Face sheet — ${label}. ${KEEP}; change only the head angle.` });
    }
  }
  if (!blocker && id === 'turnaround') {
    for (const v of TURNAROUND_VIEWS[opts.turnaroundViews ?? 5]) {
      const label = `${viewOf(v)?.label ?? v} view`;
      specs.push({ key: v, label, tags: { view: v }, request: { view: v, lens: 'ortho', layout: 'Layout: one full-body figure, feet on the same baseline and same scale as the other turnaround views, neutral background' },
        lead: `Turnaround — ${label}. ${KEEP}; change only the view.` });
    }
  }
  if (!blocker && id === 'expressions') {
    const list = (opts.expressions?.length ? opts.expressions : DEFAULT_EXPRESSIONS).map(str).filter(Boolean).slice(0, 3);
    if (!list.length) blocker = 'Pick up to 3 expressions.';
    for (const e of list) for (const i of INTENSITIES) {
      specs.push({ key: `${slug(e)}-${i}`, label: `${INTENSITY_LABEL[i]} ${e}`, tags: { view: 'front', expression: e },
        request: { view: 'front', lens: 85, expression: { id: e, intensity: i }, layout: 'Layout: head and shoulders, neutral background' },
        lead: `Expression — ${INTENSITY_LABEL[i]} ${e}. ${KEEP}; change only the expression.` });
    }
  }
  if (!blocker && id === 'lineup') {
    const cast = castFor(charId, graph.nodes);
    if (cast.length < 2) blocker = 'Add another character to the canvas to make a lineup.';
    const bibles = cast.map((c) => ({ c, b: bibleOf(c) }));
    const noHeight = bibles.find((x) => !x.b.heightCm);
    if (!blocker && noHeight) blocker = `Set the height of ${noHeight.b.name.trim() || noHeight.c.title}.`;
    if (!blocker) {
      // One picture: each member's best front reference, labelled by name, and the heights to scale (CB-07 AI pass).
      let start = 1;
      const imgs: BoardPicture[] = [];
      for (const { b } of bibles) {
        const pick = labelRefs(b, pickRefs(b, { view: 'front' }, 1), start);
        imgs.push(...pick.map((r) => ({ url: r.url, label: r.label })));
        start += pick.length;
      }
      const heights = bibles.map(({ c, b }) => `${b.name.trim() || c.title} ${formatHeight(b.heightCm!)}`).join(', ');
      const facts = bibles.map(({ c, b }) => (b.name.trim() ? bibleLine(b) : `${c.title} — ${bibleLine(b)}`)).join('. ');
      const tallest = Math.max(...bibles.map((x) => x.b.heightCm!));
      const prompt = [refsLine(imgs), `Height lineup of the cast, side by side on one baseline, full body, front view, orthographic, plain backdrop with height lines.`,
        `Heights exactly to scale: ${heights}; the tallest (${formatHeight(tallest)}) fills 90 % of the frame height.`, `${facts}.`,
        style.positive].filter(Boolean).join(' ');
      shared = { prompt, images: imgs.slice(0, refCap(opts.model)) };
      specs.push({ key: 'cast', label: `${bibles.length} characters`, tags: {}, request: {}, lead: '' });
    }
  }
  if (!blocker && id === 'looks') {
    if (!bible.looks.length) blocker = 'Add a look first.';
    for (const l of bible.looks) for (const v of ['front', 'back'] as ViewId[]) {
      specs.push({ key: `${l.id}-${v}`, label: `${l.name} — ${v}`, tags: { look: l.id, view: v },
        request: { look: l.id, view: v, lens: 'ortho', layout: 'Layout: one full-body figure, neutral background' },
        lead: `Look “${l.name}” — ${v} view. ${KEEP}; change only the make-up, hair and wardrobe.` });
    }
  }
  if (!blocker && id === 'lighting') {
    const setups = (opts.lightSetups?.length ? opts.lightSetups : DEFAULT_LIGHT_SETUPS).filter((s) => lightSetupOf(s));
    const looks = (opts.lightLooks ?? []).filter((l) => bible.looks.some((x) => x.id === l));
    const ages = (opts.lightAges ?? []).filter((a) => Number.isFinite(a));
    if (!setups.length) blocker = 'Pick at least one light set-up.';
    for (const s of setups) for (const l of looks.length ? looks : [undefined]) for (const a of ages.length ? ages : [undefined]) {
      const lookName = l ? bible.looks.find((x) => x.id === l)?.name : undefined;
      const setup = lightSetupOf(s)?.label ?? s;
      const label = [`${setup} light`, lookName ? `look ${lookName}` : '', a !== undefined ? `age ${a}` : ''].filter(Boolean).join(' · ');
      specs.push({ key: [s, l, a].filter((x) => x !== undefined).join('-'), label,
        tags: { light: s, view: 'front', ...(l ? { look: l } : {}), ...(a !== undefined ? { age: a } : {}) },
        request: { view: 'front', lens: 85, light: s, ...(l ? { look: l } : {}), ...(a !== undefined ? { age: a } : {}), layout: 'Layout: head to waist, plain mid-grey backdrop' },
        lead: `Lighting matrix — ${label}. ${KEEP}; change only the lighting.` });
    }
  }
  if (!blocker && id === 'ages') {
    if (!bible.ageStages.length) blocker = 'Add age stages first (e.g. 20, 45, 70).';
    for (const st of bible.ageStages) {
      specs.push({ key: `age-${st.years}`, label: `${st.years} years old`, tags: { age: st.years, view: 'front' },
        request: { age: st.years, view: 'front', lens: 50, layout: 'Layout: full body, same pose and light as Reference 1, neutral background' },
        lead: `Age stage — ${st.years} years old. ${KEEP.replace('same face, identity, proportions', 'same identity lock, pose and light')}; change only the age.` });
    }
  }
  if (!blocker && id === 'style') {
    if (!styleNode) blocker = 'Wire a Style DNA into a card this character feeds first.';
    else {
      const refs = styleRefsOf(styleNode.id, graph.nodes, graph.edges).slice(0, 2);
      extra = refs.map((r) => ({ url: r.url, label: `Reference ? — style reference (${r.title}): borrow palette and texture only` }));
      for (const s of STYLE_SHOTS) {
        specs.push({ key: s.key, label: s.label, tags: { view: s.request.view as ViewId }, request: { ...s.request, layout: `Layout: ${s.layout}` },
          lead: `Style board — ${s.label}. ${KEEP}; render in the locked style.` });
      }
    }
  }

  const items: BoardItem[] = blocker ? [] : specs.map((sp) => {
    if (shared) {
      const imageSize = opts.imageSize ?? '1K';
      return { board: id, key: sp.key, label: sp.label, prompt: shared.prompt, negative: negativeText(style.negatives), images: shared.images,
        aspectRatio: meta.aspectRatio, imageSize, ...(opts.model ? { model: opts.model } : {}), tags: sp.tags, usd: itemUsd(shared.prompt, shared.images.length, imageSize) };
    }
    return buildItem(id, node, sp, style, opts, extra);
  });
  const usd = items.reduce((s, it) => s + it.usd, 0);
  return { ...meta, items, usd, runs: items.length, blocker, ...status, ...(id === 'hero' ? {} : { heroKey: heroKeyOf(bible) }) };
}

export function planBoards(charId: string, graph: BoardGraph, opts: BoardOptions = {}, ids: readonly BoardId[] = BOARD_IDS): BoardPlan[] {
  return ids.map((id) => planBoard(id, charId, graph, opts));
}

export interface BoardQuote {
  boards: BoardId[];
  /** Boards asked for but blocked (never sent). */
  blocked: { id: BoardId; why: string }[];
  usd: number;
  runs: number;
  limit: number;
  /**
   * R19 FIX SPEND (Q1, BRK-01): boards already made (pictures in the bible) — running them again makes new pictures
   * and pays again, so a priced batch with any of them ALWAYS asks (the toolbar's Run-again rule), under the limit too.
   */
  again: BoardId[];
  againUsd: number;
  needsConfirm: boolean;
  summary: string;
}

export function formatBoardUsd(usd: number): string {
  return usd > 0 && usd < 0.01 ? '< $0.01' : `$${usd.toFixed(2)}`;
}

/** ONE quote for a batch of boards (blocked ones listed, never priced in). */
export function quoteBoards(plans: BoardPlan[], limit = BOARD_CONFIRM_ABOVE): BoardQuote {
  const run = plans.filter((p) => !p.blocker && p.items.length);
  const usd = run.reduce((s, p) => s + p.usd, 0);
  const runs = run.reduce((s, p) => s + p.runs, 0);
  const summary = `${run.length} board${run.length === 1 ? '' : 's'} · ${runs} picture${runs === 1 ? '' : 's'} · ≈ ${formatBoardUsd(usd)}`;
  const made = run.filter((p) => p.made > 0);
  const againUsd = made.reduce((s, p) => s + p.usd, 0);
  return {
    boards: run.map((p) => p.id), blocked: plans.filter((p) => p.blocker).map((p) => ({ id: p.id, why: p.blocker! })),
    usd, runs, limit, again: made.map((p) => p.id), againUsd, needsConfirm: usd > limit || againUsd > 0, summary,
  };
}

/**
 * Spend gate, checked by the runner BEFORE any call: above the limit — or (R19 FIX SPEND Q1) a re-run of a board
 * already made — only with a covering approval (the confirmed price).
 */
export function boardRunAllowed(quote: Pick<BoardQuote, 'usd' | 'limit'> & { againUsd?: number }, approvedUsd?: number): boolean {
  const asks = quote.usd > quote.limit || (quote.againUsd ?? 0) > 0;
  return !asks || approvalCovers(approvedUsd, quote.usd);
}

/** Output file stem: "mara-voss-turnaround-left". */
export const boardStem = (name: string, item: Pick<BoardItem, 'board' | 'key'>) => `${slug(name || 'character')}-${item.board}-${slug(item.key)}`;

/** A finished picture → the ref the bible gets (tags of its axis, `board`, hero key stamp). */
export function boardRef(plan: Pick<BoardPlan, 'id' | 'heroKey'>, item: Pick<BoardItem, 'tags' | 'label'>, saved: { url: string; fileName?: string; width?: number; height?: number }): NewRef {
  return {
    url: saved.url, tags: { ...item.tags }, source: 'board', board: plan.id,
    ...(plan.heroKey !== undefined ? { heroKey: plan.heroKey } : {}),
    ...(saved.fileName ? { name: saved.fileName } : {}), ...(saved.width ? { width: saved.width } : {}), ...(saved.height ? { height: saved.height } : {}),
  };
}

/** History label of one board's pictures: "Added 5 turnaround pictures to Mara Voss". */
const BOARD_NOUN: Record<BoardId, string> = {
  hero: 'hero master', face: 'face sheet', turnaround: 'turnaround', expressions: 'expression', lineup: 'lineup',
  looks: 'look', lighting: 'lighting matrix', ages: 'age stage', style: 'style board',
};
export function boardLabel(plan: Pick<BoardPlan, 'id'>, count: number, name: string): string {
  return `Added ${count} ${BOARD_NOUN[plan.id]} picture${count === 1 ? '' : 's'} to ${name || 'character'}`;
}

// ── Running a batch (deps injected: the UI passes fetch/store, tests pass fakes) ──

export interface BoardRunDeps {
  fetch: typeof fetch;
  /** `/generated/…` → data URL for the model (pictureForGenerator / asDataUrl in the browser). */
  toDataUrl: (url: string) => Promise<string | undefined>;
  /** ONE store write per board (= one undo step): `addRefsToBible(nodeId, refs, label)`. */
  addRefs: (refs: NewRef[], label: string) => number;
  apiKey: string;
  projectId?: string;
  name: string;
  stopped?: () => boolean;
  /** R14 FIX (BRK-15): true once the Character card is gone — the batch stops before the next paid call. */
  gone?: () => boolean;
  /** Spend limit the batch was quoted against (boardLimit of the canvas); default BOARD_CONFIRM_ABOVE. */
  limit?: number;
  onProgress?: (done: number, total: number, item: BoardItem) => void;
}

export interface BoardRunResult { added: number; calls: number; perBoard: Partial<Record<BoardId, number>>; error?: string; stopped?: boolean; refused?: string }

/**
 * Run the quoted boards in order. Refuses BEFORE any call when the batch is above the limit without a covering
 * approval. Stops at the first failed call or save (the next ones would fail the same way and cost money); the
 * pictures already made are kept (each board's finished pictures = one labelled bible write).
 */
export async function runBoardPlans(plans: BoardPlan[], deps: BoardRunDeps, approvedUsd?: number): Promise<BoardRunResult> {
  const quote = quoteBoards(plans, deps.limit ?? BOARD_CONFIRM_ABOVE);
  const result: BoardRunResult = { added: 0, calls: 0, perBoard: {} };
  if (!boardRunAllowed(quote, approvedUsd)) {
    return { ...result, refused: quote.usd > quote.limit
      ? `${quote.summary} is above the ${formatBoardUsd(quote.limit)} limit — confirm the price first.`
      : `${quote.summary}: already made — running it again pays again. Confirm it first (Run this board asks).` };
  }
  if (!deps.apiKey) return { ...result, refused: 'Add a Google API key in Settings first.' };
  const run = plans.filter((p) => quote.boards.includes(p.id));
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(deps.projectId ? { 'x-ars-project': encodeURIComponent(deps.projectId) } : {}) };
  let done = 0;
  for (const plan of run) {
    const refs: NewRef[] = [];
    try {
      for (const item of plan.items) {
        if (deps.gone?.()) { result.error = `${deps.name || 'The character'}: the Character card was deleted — the batch stopped, nothing more is sent.`; break; }
        if (deps.stopped?.()) { result.stopped = true; break; }
        const images: string[] = [];
        for (const pic of item.images) {
          const data = pic.url.startsWith('data:') ? pic.url : await deps.toDataUrl(pic.url);
          if (data) images.push(data);
        }
        result.calls += 1;
        const resp = await deps.fetch('/api/pipeline/generate', {
          method: 'POST', headers,
          body: JSON.stringify({
            kind: 'image', prompt: item.prompt, ...(item.negative ? { negative: item.negative } : {}), images,
            ...(item.model ? { model: item.model } : {}), aspectRatio: item.aspectRatio, imageSize: item.imageSize, apiKey: deps.apiKey,
          }),
        });
        const data = await resp.json().catch(() => ({})) as { dataUrl?: string; error?: string };
        if (!resp.ok || !data.dataUrl) throw new Error(`${plan.title} — ${item.label}: ${data.error || `no picture (${resp.status})`}`);
        const save = await deps.fetch('/api/pipeline/save-output', {
          method: 'POST', headers,
          body: JSON.stringify({ kind: 'image', data: data.dataUrl, stem: boardStem(deps.name, item), format: 'webp', saveTo: 'project', projectId: deps.projectId }),
        });
        const saved = await save.json().catch(() => ({})) as { url?: string; fileName?: string; width?: number; height?: number; error?: string };
        if (!save.ok || !saved.url) throw new Error(`${plan.title} — ${item.label}: not saved (${saved.error || save.status})`);
        refs.push(boardRef(plan, item, { url: saved.url, fileName: saved.fileName, width: saved.width, height: saved.height }));
        done += 1;
        deps.onProgress?.(done, quote.runs, item);
      }
    } catch (err) {
      result.error = err instanceof Error ? err.message : String(err);
    }
    if (refs.length && !deps.gone?.()) {
      const n = deps.addRefs(refs, boardLabel(plan, refs.length, deps.name));
      result.added += n;
      result.perBoard[plan.id] = n;
    }
    if (result.error || result.stopped) break;
  }
  return result;
}
