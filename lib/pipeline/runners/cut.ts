// R19 CUT-ENGINE — runner for the Cut node ('cut'). Free: $0, never a model, never an API key sent.
// POST /api/cut/run per source picture — in requests of at most CUT_CHUNK pieces (R19 FIX Q6, BRK-10: Stop is honoured
// and progress moves INSIDE a big picture); pieces become versions (newest last-made first), each with `meta.cut`
// (CUT-DESIGN §4), `meta.generated` (its own Explorer row, R19 FIX Q7 / ADV-01) and the item ledger keys:
//   itemKey  = cut:<picture identity>:<spec key>:<piece>       (lib/cut/plan.ts cutItemKey)
//   all-key  = cut:<picture identity>:<spec key>:all           (EVERY piece of that picture is saved or empty)
// R19 FIX Q4 (BRK-09): pixel for pixel — an imported picture is cut from its ORIGINAL (`meta.masterUrl`, cutSourceOf),
// never the ≤ 2048-px working WebP; a master the server cannot read falls back to the working copy and SAYS so.
// Freshness (Resize I19): identity = the content actually cut (imp-<sha> / data hash), spec = what decides the pixels —
// never the name, folder or save place. A re-run of an unchanged card sends NOTHING (0 requests, 0 new files) unless a
// kept piece's file is gone: then that piece is made again under its own name (free). The same picture wired twice is
// cut once (BRK-04). After an undo the server finds the identical files and reuses them (no `_2` copies, BRK-07).
// Keys travel in `meta.doneItems` on the LAST version of each request (cumulative) so freshness survives the cap.
// ownsBatch: the store calls this ONCE with every wired picture, never the generic per-picture loop.
import { registerRunner, type RunContext, type RunInput } from '@/lib/pipeline/runners';
import { registerMadeLedger } from '@/lib/pipeline/madeLedger';
import { savedPictureUrl } from '@/lib/files/saveClient';
import { asDataUrl } from '@/lib/pipeline/layers';
import { useUserStore } from '@/stores/userStore';
import { cutItemKey, cutPictureIdentity, cutSourceOf, cutSpecKey, piecesBlocker, specFromParams } from '@/lib/cut/plan';
import type { CutMeta, CutSpec } from '@/lib/cut/types';
import { CUT_TYPE } from '@/lib/cut/types';
import type { CutRunRequest, CutRunResult } from '@/lib/cut/server';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export interface CutSource {
  /** What is cut (the original for an imported picture). */
  src: string;
  name: string;
  originPath?: string;
  from?: { nodeId: string; variantId: string; port: string };
  /** Pixel size of `src` when known (0 = unknown). */
  w?: number;
  h?: number;
  /** `src` is an imported picture's original; `fallback` = its working copy. */
  original?: boolean;
  fallback?: string;
}

/** Most pieces per request (trimmed). In place, fewer on big pictures (each piece is a full-size file). */
export const CUT_CHUNK = 48;
const IN_PLACE_PIXELS = 48_000_000;

const metaStr = (v: NodeVariant | undefined, k: string) => (typeof v?.meta?.[k] === 'string' ? (v!.meta![k] as string) : undefined);
const stemOf = (s: string) => s.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]{2,5}$/i, '');

/** Name of a picture for `{name}`: its file name (Import meta.name / path), else the source card's title. */
export function pictureName(v: NodeVariant | undefined, fallback: string): string {
  const n = metaStr(v, 'name') ?? metaStr(v, 'path') ?? metaStr(v, 'outputPath');
  return n ? stemOf(n) : fallback;
}

/** Every picture wired into `image`, in wire order then version order (an Import of N / an outputAll card = a set). */
export function cutSources(ctx: Pick<RunContext, 'inputs' | 'pictures'>): CutSource[] {
  const out: CutSource[] = [];
  const inputs: RunInput[] = (ctx.inputs ?? []).filter((i) => i.port === 'image');
  for (const input of inputs) {
    for (const v of input.variants) {
      const pic = cutSourceOf(v);
      if (!pic) continue;
      out.push({
        src: pic.src, name: pictureName(v, input.source.title), w: pic.w, h: pic.h,
        ...(pic.original ? { original: true, fallback: pic.fallback } : {}),
        originPath: metaStr(v, 'path') ?? metaStr(v, 'outputPath'),
        from: { nodeId: input.source.id, variantId: v.id, port: 'image' },
      });
    }
  }
  if (out.length) return out;
  for (const p of ctx.pictures.filter((x) => x.port === 'image')) {
    out.push({ src: p.src, name: p.title, originPath: p.path, w: p.width, h: p.height, from: { nodeId: p.nodeId, variantId: p.variantId, port: 'image' } });
  }
  return out;
}

/** Keys of everything this card already saved (kept versions + the cumulative doneItems they carry). */
export function madeCutKeys(node: Pick<PipelineNode, 'variants'>): Set<string> {
  const keys = new Set<string>();
  for (const v of node.variants ?? []) {
    const k = v.meta?.itemKey;
    if (typeof k === 'string') keys.add(k);
    const done = v.meta?.doneItems;
    if (Array.isArray(done)) for (const d of done) if (typeof d === 'string') keys.add(d);
  }
  return keys;
}

/** Pieces count of a picture already cut with this spec (from a kept version's meta.cut.of), else undefined. */
function knownOf(node: PipelineNode, prefix: string): number | undefined {
  for (const v of node.variants ?? []) {
    const k = v.meta?.itemKey; const c = v.meta?.cut as CutMeta | undefined;
    if (typeof k === 'string' && k.startsWith(prefix) && c && Number.isInteger(c.of)) return c.of;
  }
  return undefined;
}

export const cutIdentityOf = (s: Pick<CutSource, 'src' | 'name'>) => cutPictureIdentity(s.src) ?? `src:${s.name}`;

/**
 * What one run would send: per picture, all / only missing pieces / nothing (already made, or the same picture as an
 * earlier one in this run — `repeat`). Pure.
 */
export function cutWork(node: PipelineNode, sources: CutSource[], spec: CutSpec = specFromParams(node.params)) {
  const made = madeCutKeys(node);
  const specKey = cutSpecKey(spec);
  const seen = new Set<string>();
  return sources.map((s) => {
    const identity = cutIdentityOf(s);
    const repeat = seen.has(identity);
    seen.add(identity);
    const prefix = `cut:${identity}:${specKey}:`;
    if (repeat || made.has(`${prefix}all`)) return { source: s, identity, pieces: [] as number[], done: true, repeat };
    const of = knownOf(node, prefix);
    const missing = of ? Array.from({ length: of }, (_, i) => i + 1).filter((n) => !made.has(cutItemKey(identity, spec, n))) : undefined;
    return { source: s, identity, pieces: missing ?? null, done: missing ? missing.length === 0 : false, repeat };
  });
}

export type CutPost = (body: CutRunRequest, headers: Record<string, string>) => Promise<CutRunResult>;

const postCut: CutPost = async (body, headers) => {
  const resp = await fetch('/api/cut/run', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({})) as CutRunResult & { error?: string };
  if (!resp.ok) throw Object.assign(new Error(typeof data?.error === 'string' && data.error ? data.error : `Cut failed (${resp.status})`), { status: resp.status });
  return data;
};

/** Is the file behind a kept piece still there? Errors count as \"there\" (never re-make on a network hiccup). */
const fileThere = async (url: string): Promise<boolean> => {
  if (!url || url.startsWith('data:') || typeof fetch !== 'function' || typeof window === 'undefined') return true;
  try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); return r.status !== 404; } catch { return true; }
};

export interface CutRunDeps {
  post: CutPost;
  project?: () => { id?: string };
  toDataUrl?: (src: string) => Promise<string>;
  /** R19 FIX Q6: does a kept piece's file still exist (default: HEAD in the browser, always true elsewhere). */
  exists?: (url: string) => Promise<boolean>;
}

const SAVE_TO = new Set(['project', 'same', 'subfolder', 'folder']);

/** Kept piece versions whose file is gone, per picture identity (piece number → the file name the version names). */
async function missingFiles(node: PipelineNode, spec: CutSpec, exists: (url: string) => Promise<boolean>) {
  const specKey = cutSpecKey(spec);
  const kept = (node.variants ?? []).filter((v) => typeof v.meta?.itemKey === 'string' && (v.meta.itemKey as string).startsWith('cut:')
    && (v.meta.itemKey as string).split(':').slice(-2, -1)[0] === specKey && typeof v.image === 'string');
  const gone = new Map<string, Map<number, string>>();
  for (let i = 0; i < kept.length; i += 8) {
    const batch = kept.slice(i, i + 8);
    const there = await Promise.all(batch.map((v) => exists(v.image as string)));
    batch.forEach((v, k) => {
      if (there[k]) return;
      const key = v.meta!.itemKey as string;
      const piece = Number(key.split(':').pop());
      const identity = key.slice('cut:'.length, key.length - `:${specKey}:${piece}`.length);
      if (!Number.isInteger(piece)) return;
      if (!gone.has(identity)) gone.set(identity, new Map());
      gone.get(identity)!.set(piece, typeof v.meta?.name === 'string' ? v.meta.name : '');
    });
  }
  return gone;
}

export async function runCutNode(ctx: RunContext, deps: CutRunDeps = {
  post: postCut, project: () => ({ id: useUserStore.getState().currentProject?.id }), toDataUrl: asDataUrl,
}): Promise<void> {
  const { node } = ctx;
  const spec = specFromParams(node.params);
  if (!spec.marks.length) throw new Error('Draw a line or a shape on the picture first (Cuts).');
  const sources = cutSources(ctx);
  if (!sources.length) throw new Error('Wire a picture into Cut first.');
  const work = cutWork(node, sources, spec);
  // R19 FIX Q6 (BRK-07): a done picture whose kept piece file was deleted is made again (free, same name, no new version).
  const gone = await missingFiles(node, spec, deps.exists ?? fileThere);
  type Job = { w: (typeof work)[number]; pieces: number[] | null; repair?: Map<number, string>; index: number };
  const jobs: Job[] = [];
  work.forEach((w, k) => {
    if (w.repeat) return;
    const repair = gone.get(w.identity);
    if (!w.done) jobs.push({ w, pieces: w.pieces, index: k });
    else if (repair?.size) jobs.push({ w, pieces: [...repair.keys()].sort((a, b) => a - b), repair, index: k });
  });
  if (!jobs.length) { ctx.progress(1); return; } // every piece is saved already: 0 requests, 0 new files
  const pictures = work.filter((w) => !w.repeat).length;
  const order = new Map(work.filter((w) => !w.repeat).map((w, i) => [w.identity, i + 1]));
  const projectId = deps.project?.()?.id || undefined;
  const headers: Record<string, string> = projectId ? { 'x-ars-project': encodeURIComponent(projectId) } : {};
  const saveTo = SAVE_TO.has(String(node.params.saveTo)) ? String(node.params.saveTo) as CutRunRequest['saveTo'] : 'project';
  const specKey = cutSpecKey(spec);
  const doneItems = [...madeCutKeys(node)].filter((k) => k.startsWith('cut:'));
  const problems: string[] = [];
  const notes: string[] = [];
  let saved = 0; let reused = 0; let remade = 0; let emptyCount = 0; let stopped = false; let halted = false;
  // Progress: pictures done + the share of the current picture's pieces sent.
  let picturesDone = 0;
  const tick = (share: number) => ctx.progress(Math.min(1, (picturesDone + Math.max(0, Math.min(1, share))) / jobs.length));
  for (const job of jobs) {
    const { w } = job;
    if (ctx.stopped()) { stopped = true; break; }
    let src = w.source.src;
    let identity = w.identity;
    const sourceOf = async (s: string): Promise<CutRunRequest['source']> => ({
      ...(s.startsWith('/generated/') ? { url: s } : { dataUrl: deps.toDataUrl ? await deps.toDataUrl(s) : s }),
      name: w.source.name, ...(w.source.originPath ? { originPath: w.source.originPath } : {}),
    });
    let source: CutRunRequest['source'];
    try { source = await sourceOf(src); } catch (err) {
      problems.push(`${w.source.name}: ${err instanceof Error ? err.message : String(err)}`);
      picturesDone += 1; tick(0); continue;
    }
    const allKey = () => `cut:${identity}:${specKey}:all`;
    const have = new Set<number>(); // pieces of this picture saved / reused / empty in THIS run
    let of: number | undefined;
    let queue: number[] | null = job.pieces ? [...job.pieces] : null;
    const chunk = spec.fit === 'in-place' && w.source.w && w.source.h
      ? Math.max(1, Math.min(CUT_CHUNK, Math.floor(IN_PLACE_PIXELS / (w.source.w * w.source.h)))) : spec.fit === 'in-place' ? 8 : CUT_CHUNK;
    let next = 1; // when the count is not known yet: ask 1…chunk, then go on from what the server said
    let failed = false;
    for (;;) {
      if (ctx.stopped()) { stopped = true; break; }
      let ask: number[];
      if (queue) { ask = queue.splice(0, chunk); if (!ask.length) break; }
      else if (of !== undefined) { if (next > of) break; ask = Array.from({ length: Math.min(chunk, of - next + 1) }, (_, i) => next + i); next += ask.length; }
      else { ask = Array.from({ length: chunk }, (_, i) => i + 1); next = chunk + 1; }
      const names = job.repair ? Object.fromEntries(ask.map((n) => [String(n), job.repair!.get(n) ?? ''])) : undefined;
      let r: CutRunResult;
      try {
        r = await deps.post({
          source, params: node.params, pieces: ask, node: node.title, ...(names ? { names } : {}),
          nameTemplate: typeof node.params.nameTemplate === 'string' ? node.params.nameTemplate : undefined,
          saveTo, folder: node.params.folder as string | undefined, subfolder: node.params.subfolder as string | undefined,
          ...(projectId ? { projectId } : {}),
        }, headers);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Q4: a master sharp cannot read → the working copy, said on the card (never silently).
        if (w.source.original && w.source.fallback && Number((err as { status?: unknown }).status) === 422 && src !== w.source.fallback) {
          src = w.source.fallback; identity = cutPictureIdentity(src) ?? identity;
          try { source = await sourceOf(src); } catch { problems.push(`${w.source.name}: ${message}`); failed = true; break; }
          notes.push(`${w.source.name}: the original could not be read — cut from the 2048-px card copy`);
          queue = job.pieces ? [...job.pieces] : null; of = undefined; next = 1; have.clear();
          continue;
        }
        problems.push(`${w.source.name}: ${message}`);
        failed = true;
        // A folder that refuses saves refuses every picture the same way: stop.
        if (Number((err as { status?: unknown }).status) === 403 || /folder|off limits|permission/i.test(message)) halted = true;
        break;
      }
      of = r.of;
      const finalChunk = queue ? queue.length === 0 : next > of;
      for (const n of r.empty) { have.add(n); doneItems.push(cutItemKey(identity, spec, n)); }
      emptyCount += r.empty.length;
      r.pieces.forEach((p, k) => {
        have.add(p.piece);
        const itemKey = cutItemKey(identity, spec, p.piece);
        doneItems.push(itemKey);
        if (p.reused) reused += 1;
        // A repaired file under the name its version already shows: no new version (the version shows it again).
        if (job.repair && job.repair.get(p.piece) === p.fileName) { remade += 1; return; }
        const last = k === r.pieces.length - 1;
        if (last && finalChunk && !job.repair) {
          // Q5 (BRK-03): `:all` only when EVERY piece of the picture is on the card or empty — never after a cut-off.
          const made = madeCutKeys(node);
          const complete = Array.from({ length: r.of }, (_, i) => i + 1).every((n) => have.has(n) || made.has(cutItemKey(identity, spec, n)));
          if (complete) doneItems.push(allKey());
        }
        const cut: CutMeta = {
          piece: p.piece, of: p.of, source: { nodeId: w.source.from?.nodeId, variantId: w.source.from?.variantId }, box: p.box, shape: p.shape, fit: spec.fit,
          ...(pictures > 1 ? { picture: order.get(w.identity), pictures } : {}),
        };
        ctx.addVersion({
          label: p.fileName,
          image: savedPictureUrl(p),
          paramsSnapshot: { ...node.params },
          meta: {
            name: p.fileName, outputPath: p.outputPath, folder: p.folder, url: p.url, width: p.width, height: p.height,
            source: w.source.originPath ?? w.source.name, parentVariantId: w.source.from?.variantId,
            // Q7 (ADV-01): every piece is its own Explorer row, like a Generate save.
            generated: true, cut, itemKey,
            // The cumulative key list rides on the LAST version of each request only (was: every version → O(n²)).
            ...(last ? { doneItems: [...new Set(doneItems)] } : {}),
          },
          from: w.source.from ? [w.source.from] : undefined,
        });
        saved += 1;
      });
      tick(of ? have.size / Math.max(1, job.pieces?.length ?? of) : 0);
      if (!r.pieces.length && !r.empty.length && !queue) break; // nothing more in this picture
    }
    if (stopped || halted) break;
    picturesDone += 1; // a picture that failed counts as handled (its problem is listed)
    tick(0);
    void failed;
  }
  if (stopped) problems.push(`Stopped after ${saved} piece${saved === 1 ? '' : 's'}.`);
  if (saved === 0 && remade === 0 && problems.length && !stopped) throw new Error(problems.join('\n'));
  const all = [...notes, ...problems];
  if (emptyCount) all.unshift(emptyCount === 1 ? '1 piece was empty — skipped' : `${emptyCount} pieces were empty — skipped`);
  if (remade) all.unshift(`${remade} missing piece file${remade === 1 ? '' : 's'} made again`);
  if (all.length) ctx.warn?.(`${saved} saved${reused ? ` (${reused} already on disk)` : ''} · ${all.join(' · ')}`);
}

/**
 * Toolbar blocker (quoteRun): nothing wired / nothing drawn / too many pieces on one picture (Q5). An upstream that
 * will run first lifts "wire a picture".
 */
export function cutBlockerFor(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], c?: { upstreamChanges?: boolean }): string | undefined {
  const wire = edges.find((e) => e.to === node.id && e.toPort === 'image');
  const src = wire ? nodes.find((n) => n.id === wire.from) : undefined;
  if (!src) return 'wire a picture';
  if (!src.variants.some((v) => v.image) && !c?.upstreamChanges) return 'wire a picture';
  const spec = specFromParams(node.params);
  if (!spec.marks.length) return 'draw a line or a shape';
  const sizes = src.variants.map((v) => cutSourceOf(v)).filter((s) => !!s).map((s) => (s!.w && s!.h ? { w: s!.w, h: s!.h } : { w: 1024, h: 1024 }));
  return piecesBlocker(spec, sizes.length ? sizes : [{ w: 1024, h: 1024 }]);
}

// R19 FIX Q6: Cut joins the made ledger (`params.__made` survives undo/redo; the store's addVariant/carryMade read it).
registerMadeLedger(CUT_TYPE);

registerRunner(CUT_TYPE, (ctx) => runCutNode(ctx), {
  ownsBatch: true,
  // Free: never a model, never priced (toolbar quote shows $0 for Cut).
  estimate: () => ({ usd: 0, runs: 0 }),
  blocker: cutBlockerFor,
});
