// R19 CUT-ENGINE — runner for the Cut node ('cut'). Free: $0, never a model, never an API key sent.
// One POST /api/cut/run per source picture (the server cuts + saves every piece of it); pieces become versions
// (newest last-made first), each with `meta.cut` (CUT-DESIGN §4) and the item ledger keys:
//   itemKey  = cut:<picture identity>:<spec key>:<piece>       (lib/cut/plan.ts cutItemKey)
//   all-key  = cut:<picture identity>:<spec key>:all           (every piece of that picture is saved)
// Freshness (Resize I19): identity = the picture's content (imp-<sha> / data hash), spec = what decides the pixels —
// never the name, folder or save place. A re-run of an unchanged card sends NOTHING (0 requests, 0 new files);
// a picture with some pieces made sends only the missing piece numbers. Keys travel in `meta.doneItems` (cumulative)
// so freshness survives the versions cap.
// ownsBatch: the store calls this ONCE with every wired picture (an Import of N = N requests here), never the generic
// per-picture loop, and never the generic "<title> spec" text version.
import { registerRunner, type RunContext, type RunInput } from '@/lib/pipeline/runners';
import { savedPictureUrl } from '@/lib/files/saveClient';
import { asDataUrl } from '@/lib/pipeline/layers';
import { useUserStore } from '@/stores/userStore';
import { cutItemKey, cutPictureIdentity, cutSpecKey, specFromParams } from '@/lib/cut/plan';
import type { CutMeta, CutSpec } from '@/lib/cut/types';
import { CUT_TYPE } from '@/lib/cut/types';
import type { CutRunRequest, CutRunResult } from '@/lib/cut/server';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';

export interface CutSource {
  src: string;
  name: string;
  originPath?: string;
  from?: { nodeId: string; variantId: string; port: string };
}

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
    for (const v of input.variants.filter((x) => typeof x.image === 'string' && x.image)) {
      out.push({
        src: v.image as string, name: pictureName(v, input.source.title),
        originPath: metaStr(v, 'path') ?? metaStr(v, 'outputPath'),
        from: { nodeId: input.source.id, variantId: v.id, port: 'image' },
      });
    }
  }
  if (out.length) return out;
  for (const p of ctx.pictures.filter((x) => x.port === 'image')) {
    out.push({ src: p.src, name: p.title, originPath: p.path, from: { nodeId: p.nodeId, variantId: p.variantId, port: 'image' } });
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

/** What one run would send: per picture, all / only missing pieces / nothing (already made). Pure. */
export function cutWork(node: PipelineNode, sources: CutSource[], spec: CutSpec = specFromParams(node.params)) {
  const made = madeCutKeys(node);
  const specKey = cutSpecKey(spec);
  return sources.map((s) => {
    const identity = cutPictureIdentity(s.src) ?? `src:${s.name}`;
    const prefix = `cut:${identity}:${specKey}:`;
    if (made.has(`${prefix}all`)) return { source: s, identity, pieces: [] as number[], done: true };
    const of = knownOf(node, prefix);
    const missing = of ? Array.from({ length: of }, (_, i) => i + 1).filter((n) => !made.has(cutItemKey(identity, spec, n))) : undefined;
    return { source: s, identity, pieces: missing ?? null, done: missing ? missing.length === 0 : false };
  });
}

export type CutPost = (body: CutRunRequest, headers: Record<string, string>) => Promise<CutRunResult>;

const postCut: CutPost = async (body, headers) => {
  const resp = await fetch('/api/cut/run', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({})) as CutRunResult & { error?: string };
  if (!resp.ok) throw Object.assign(new Error(typeof data?.error === 'string' && data.error ? data.error : `Cut failed (${resp.status})`), { status: resp.status });
  return data;
};

export interface CutRunDeps { post: CutPost; project?: () => { id?: string }; toDataUrl?: (src: string) => Promise<string> }

const SAVE_TO = new Set(['project', 'same', 'subfolder', 'folder']);

export async function runCutNode(ctx: RunContext, deps: CutRunDeps = {
  post: postCut, project: () => ({ id: useUserStore.getState().currentProject?.id }), toDataUrl: asDataUrl,
}): Promise<void> {
  const { node } = ctx;
  const spec = specFromParams(node.params);
  if (!spec.marks.length) throw new Error('Draw a line or a shape on the picture first (Cuts).');
  const sources = cutSources(ctx);
  if (!sources.length) throw new Error('Wire a picture into Cut first.');
  const work = cutWork(node, sources, spec);
  const todo = work.filter((w) => !w.done);
  if (!todo.length) { ctx.progress(1); return; } // every piece is saved already: 0 requests, 0 new files
  const projectId = deps.project?.()?.id || undefined;
  const headers: Record<string, string> = projectId ? { 'x-ars-project': encodeURIComponent(projectId) } : {};
  const saveTo = SAVE_TO.has(String(node.params.saveTo)) ? String(node.params.saveTo) as CutRunRequest['saveTo'] : 'project';
  const doneItems = [...madeCutKeys(node)].filter((k) => k.startsWith('cut:'));
  const problems: string[] = [];
  let saved = 0; let emptyCount = 0; let i = 0;
  for (const w of todo) {
    if (ctx.stopped()) { problems.push(`Stopped after ${i} of ${todo.length} pictures.`); break; }
    const src = w.source.src;
    const source: CutRunRequest['source'] = {
      ...(src.startsWith('/generated/') ? { url: src } : { dataUrl: deps.toDataUrl ? await deps.toDataUrl(src) : src }),
      name: w.source.name, ...(w.source.originPath ? { originPath: w.source.originPath } : {}),
    };
    let r: CutRunResult;
    try {
      r = await deps.post({
        source, params: node.params, ...(w.pieces ? { pieces: w.pieces } : {}), node: node.title,
        nameTemplate: typeof node.params.nameTemplate === 'string' ? node.params.nameTemplate : undefined,
        saveTo, folder: node.params.folder as string | undefined, subfolder: node.params.subfolder as string | undefined,
        ...(projectId ? { projectId } : {}),
      }, headers);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      problems.push(`${w.source.name}: ${message}`);
      // A folder that refuses saves refuses every picture the same way: stop.
      if (Number((err as { status?: unknown }).status) === 403 || /folder|off limits|permission/i.test(message)) break;
      i += 1; ctx.progress(i / todo.length);
      continue;
    }
    const allKey = `cut:${w.identity}:${cutSpecKey(spec)}:all`;
    emptyCount += r.empty.length;
    r.pieces.forEach((p, k) => {
      const itemKey = cutItemKey(w.identity, spec, p.piece);
      doneItems.push(itemKey);
      if (k === r.pieces.length - 1) doneItems.push(allKey);
      const cut: CutMeta = { piece: p.piece, of: p.of, source: { nodeId: w.source.from?.nodeId, variantId: w.source.from?.variantId }, box: p.box, shape: p.shape, fit: spec.fit };
      ctx.addVersion({
        label: p.fileName,
        image: savedPictureUrl(p),
        paramsSnapshot: { ...node.params },
        meta: {
          name: p.fileName, outputPath: p.outputPath, folder: p.folder, url: p.url, width: p.width, height: p.height,
          source: w.source.originPath ?? w.source.name, parentVariantId: w.source.from?.variantId,
          cut, itemKey, doneItems: [...doneItems],
        },
        from: w.source.from ? [w.source.from] : undefined,
      });
      saved += 1;
    });
    i += 1;
    ctx.progress(i / todo.length);
  }
  if (saved === 0 && problems.length) throw new Error(problems.join('\n'));
  const notes = [...problems];
  if (emptyCount) notes.unshift(emptyCount === 1 ? '1 piece was empty — skipped' : `${emptyCount} pieces were empty — skipped`);
  if (notes.length) ctx.warn?.(`${saved} saved · ${notes.join(' · ')}`);
}

/** Toolbar blocker (quoteRun): nothing wired / nothing drawn. An upstream that will run first lifts "wire a picture". */
export function cutBlockerFor(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[], c?: { upstreamChanges?: boolean }): string | undefined {
  const wire = edges.find((e) => e.to === node.id && e.toPort === 'image');
  const src = wire ? nodes.find((n) => n.id === wire.from) : undefined;
  if (!src) return 'wire a picture';
  if (!src.variants.some((v) => v.image) && !c?.upstreamChanges) return 'wire a picture';
  if (!specFromParams(node.params).marks.length) return 'draw a line or a shape';
  return undefined;
}

registerRunner(CUT_TYPE, (ctx) => runCutNode(ctx), {
  ownsBatch: true,
  // Free: never a model, never priced (toolbar quote shows $0 for Cut).
  estimate: () => ({ usd: 0, runs: 0 }),
  blocker: cutBlockerFor,
});
