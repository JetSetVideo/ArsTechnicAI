// Runner for the Resize node ('image-expand') — OWNER: W7 lane `resize` (D1 D2 D3).
// Replaces the store's built-in `execution: 'expand'` branch. Differences from it:
//   • a wired picture's file path (UpstreamPicture.path / import meta.path) travels as `source.originPath`,
//     so "Same folder" / "Sub-folder" save beside it (P-graph-5);
//   • {v} = this node's next version number, {node} = node title;
//   • every version records where it came from (`from` → meta.from, parentVariantId, parentPath).
// It must not import the store; an import node's whole batch is read from the debug handle when present.
import { registerRunner, type RunContext, type UpstreamPicture } from '@/lib/pipeline/runners';
import { savedPictureUrl } from '@/lib/files/saveClient';
import { asDataUrl, pictureForGenerator } from '@/lib/pipeline/layers';
import { expandParamsFrom, listExpandSources, parseSourceLines, runExpandOne, type RunResponse } from '@/lib/expand/client';
import { usableOriginPath } from '@/lib/expand/resize';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

export interface ResizeJob {
  source: { path?: string; dataUrl?: string; name?: string; originPath?: string };
  label: string;
  from?: { nodeId: string; variantId: string; port: string };
}

export interface StoreLike {
  getState: () => { nodes: PipelineNode[]; edges: { from: string; to: string; toPort: string }[] };
}

export { usableOriginPath };

const metaStr = (v: NodeVariant, k: string) => (typeof v.meta?.[k] === 'string' ? (v.meta[k] as string) : undefined);

/** Every picture of an import node wired into `image` (a folder import = a batch), else the first wired picture. */
async function wiredJobs(ctx: RunContext, store: StoreLike | undefined): Promise<ResizeJob[]> {
  const jobs: ResizeJob[] = [];
  // Preferred: the store hands every picture of a wired import node over RunContext.allPictures.
  const batch = (ctx.allPictures ?? []).filter((p) => p.port === 'image');
  if (batch.length) {
    for (const p of batch) {
      const dataUrl = await asDataUrl(p.src).catch(() => undefined);
      if (!dataUrl) continue;
      jobs.push({
        source: { dataUrl, name: p.title, originPath: usableOriginPath(p.path) },
        label: p.title,
        from: { nodeId: p.nodeId, variantId: p.variantId, port: 'image' },
      });
    }
    if (jobs.length) return jobs;
  }
  if (store) {
    const st = store.getState();
    const firstEdge = st.edges.find((e) => e.to === ctx.node.id && e.toPort === 'image');
    const src = firstEdge ? st.nodes.find((n) => n.id === firstEdge.from) : undefined;
    if (src && (src.type === 'image-import' || src.type === 'moodboard-import')) {
      for (const v of src.variants.filter((x) => x.image)) {
        const dataUrl = await pictureForGenerator(v);
        if (!dataUrl) continue;
        const name = metaStr(v, 'name') ?? src.title;
        jobs.push({
          source: { dataUrl, name, originPath: usableOriginPath(metaStr(v, 'path') ?? metaStr(v, 'outputPath')) },
          label: name,
          from: { nodeId: src.id, variantId: v.id, port: 'image' },
        });
      }
      if (jobs.length) return jobs;
    }
  }
  const first: UpstreamPicture | undefined = ctx.pictures.find((p) => p.port === 'image');
  if (first) {
    jobs.push({
      source: { dataUrl: first.src, name: first.title, originPath: usableOriginPath(first.path) },
      label: first.title,
      from: { nodeId: first.nodeId, variantId: first.variantId, port: first.port },
    });
  }
  return jobs;
}

function debugStore(): StoreLike | undefined {
  const w = (typeof window !== 'undefined' ? window : undefined) as unknown as Record<string, unknown> | undefined;
  const s = w?.__arsPipeline as StoreLike | undefined;
  return s && typeof s.getState === 'function' ? s : undefined;
}

export interface ResizeRunDeps {
  run: typeof runExpandOne;
  list: typeof listExpandSources;
  store?: StoreLike;
}

export async function runResize(ctx: RunContext, deps: ResizeRunDeps = { run: runExpandOne, list: listExpandSources, store: debugStore() }): Promise<void> {
  const { node } = ctx;
  const params = expandParamsFrom(node.params, ctx.texts.prompt);
  const lines = parseSourceLines(node.params.sources);
  const jobs: ResizeJob[] = [];
  const problems: string[] = [];
  if (lines.length > 0) {
    const listed = await deps.list(lines, { recursive: node.params.recursive === true, nameTemplate: params.nameTemplate });
    for (const f of listed.files) jobs.push({ source: { path: f.path }, label: f.name });
    for (const e of listed.errors) problems.push(`${e.path}: ${e.error}`);
    if (listed.truncated) problems.push('Listing stopped at 500 pictures.');
  } else {
    jobs.push(...await wiredJobs(ctx, deps.store));
  }
  if (jobs.length === 0) {
    throw new Error(problems[0] ?? 'Nothing to resize. Paste a picture or folder path in Source, or wire a picture into the Image input.');
  }
  const perPicture = Math.max(1, Math.min(4, Number(node.params.variantCount ?? 1)));
  const total = jobs.length * perPicture;
  const seedParam = Number(node.params.seed ?? -1);
  let version = node.variants.length + 1;
  let done = 0;
  let saved = 0;
  outer: for (const job of jobs) {
    for (let i = 0; i < perPicture; i += 1) {
      if (ctx.stopped()) { problems.push(`Stopped after ${done} of ${total}.`); break outer; }
      const seed = seedParam >= 0 ? seedParam + i : undefined;
      try {
        const r: RunResponse = await deps.run({ ...params, node: node.title, source: job.source, seed, n: i + 1, v: version, apiKey: ctx.apiKey });
        ctx.addVersion({
          label: r.fileName,
          image: savedPictureUrl(r) ?? r.thumb, // R15 FIX (ADV-02)
          seed,
          paramsSnapshot: { ...node.params },
          meta: {
            name: r.fileName, outputPath: r.outputPath, folder: r.folder, url: r.url,
            source: r.source.path ?? job.source.originPath ?? job.label,
            parentPath: r.source.path ?? job.source.originPath,
            parentVariantId: job.from?.variantId,
            width: r.canvas.w, height: r.canvas.h, model: r.model, generated: r.generated,
          },
          from: job.from ? [job.from] : undefined,
        });
        saved += 1;
        version += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        problems.push(`${job.label}: ${message}`);
        // A bad key or an exhausted quota fails every picture the same way.
        if (/api key|quota|rate limit|permission/i.test(message)) break outer;
      }
      done += 1;
      ctx.progress(done / total);
    }
  }
  if (saved === 0) throw new Error(problems.join('\n') || 'Nothing was resized');
  if (problems.length) ctx.warn?.(`${saved} saved, ${problems.length} failed: ${problems.join(' · ')}`);
}

registerRunner('image-expand', (ctx) => runResize(ctx));
