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
import { checkExpandTarget, expandParamsFrom, listExpandSources, parseSourceLines, runExpandOne, type RunResponse } from '@/lib/expand/client';
import { resizeQuote } from '@/lib/pipeline/runQuote';
import { clearModelFailure, modelFailureOf } from '@/lib/pipeline/runState';
import { useUserStore } from '@/stores/userStore';
import { usableOriginPath } from '@/lib/expand/resize';
import { resizeIsFree } from '@/lib/expand/plan';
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
  /** R18 N1: save-folder preflight before the first PAID picture (`/api/expand/run {checkOnly}`); absent = none. */
  check?: typeof checkExpandTarget;
  /** R18 N1: the open project (library saves get its owner sidecar). */
  project?: () => { id?: string };
}

const SAVE_IN_LIBRARY = new Set(['library', 'project']);

export async function runResize(ctx: RunContext, deps: ResizeRunDeps = {
  run: runExpandOne, list: listExpandSources, store: debugStore(), check: checkExpandTarget,
  project: () => ({ id: useUserStore.getState().currentProject?.id }),
}): Promise<void> {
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
  // R18 N2: a free mode makes the same pixels every time — one file per picture, whatever "alternatives" says.
  const perPicture = resizeIsFree(node.params) ? 1 : Math.max(1, Math.min(4, Number(node.params.variantCount ?? 1)));
  // R18 N4 (PRICE P-PLAN-1): make only the items the toolbar priced (`send`); keys travel on every version (24-cap safe).
  const graph = ctx.graph;
  const priced = graph && lines.length === 0 ? resizeQuote(graph.nodes.find((n) => n.id === node.id) ?? node, graph.nodes, graph.edges) : null;
  const keyOf = (job: ResizeJob, n: number) => (priced?.perItem && job.from
    ? priced.items.find((it) => it.job === `${job.from!.nodeId}:${job.from!.variantId}` && it.n === n)?.key : undefined);
  const toMake = priced?.perItem ? new Set(priced.send.map((it) => it.key)) : null;
  const doneItems = priced?.perItem ? priced.items.filter((it) => !toMake!.has(it.key)).map((it) => it.key) : [];
  const total = toMake ? Math.max(1, toMake.size) : jobs.length * perPicture;
  const projectId = deps.project?.()?.id || undefined;
  // R18 N1 (SAVE P2): a folder this card cannot save into stops the batch BEFORE the first paid picture (0 calls).
  const paid = !resizeIsFree(node.params);
  const saveTo = typeof params.saveTo === 'string' ? params.saveTo : 'library';
  if (paid && deps.check && !SAVE_IN_LIBRARY.has(saveTo)) {
    const first = jobs.find((job) => { const k = keyOf(job, 1); return !toMake || !k || toMake.has(k); }) ?? jobs[0];
    try {
      await deps.check({ saveTo, folder: params.folder, subfolder: params.subfolder, source: { path: first.source.path, originPath: first.source.originPath }, projectId });
    } catch (err) {
      const why = (err instanceof Error ? err.message : String(err)).trim().replace(/([^.!?])$/, '$1.');
      throw new Error(`Save to: ${why} Nothing was sent to the model.`);
    }
  }
  let version = node.variants.length + 1;
  let done = 0;
  let saved = 0;
  let stoppedNote = '';
  outer: for (const job of jobs) {
    for (let i = 0; i < perPicture; i += 1) {
      if (ctx.stopped()) { stoppedNote = `Stopped after ${done} of ${total}.`; break outer; }
      const itemKey = keyOf(job, i + 1);
      if (toMake && itemKey && !toMake.has(itemKey)) continue; // made and still on the card: 0 calls
      try {
        // R18 N3: no seed, no temperature (expandParamsFrom drops them).
        const r: RunResponse = await deps.run({ ...params, node: node.title, source: job.source, n: i + 1, v: version, apiKey: ctx.apiKey, ...(projectId ? { projectId } : {}) });
        ctx.addVersion({
          label: r.fileName,
          image: savedPictureUrl(r) ?? r.thumb, // R15 FIX (ADV-02)
          paramsSnapshot: { ...node.params },
          meta: {
            name: r.fileName, outputPath: r.outputPath, folder: r.folder, url: r.url,
            source: r.source.path ?? job.source.originPath ?? job.label,
            parentPath: r.source.path ?? job.source.originPath,
            parentVariantId: job.from?.variantId,
            width: r.canvas.w, height: r.canvas.h, model: r.model, generated: r.generated,
            // R18 N3: only a REAL fallback is recorded (the server says so); N4: the item ledger keys.
            ...(r.fellBackFrom ? { fellBackFrom: r.fellBackFrom } : {}),
            ...(itemKey ? { itemKey, doneItems: (doneItems.push(itemKey), [...doneItems]) } : {}),
          },
          from: job.from ? [job.from] : undefined,
        });
        saved += 1;
        version += 1;
        if (r.generated) clearModelFailure(node.id);
      } catch (err) {
        // R18 N3 (SAVE P3): the model is not there for this key → the card says "Fix model"; the batch stops (each
        // failing picture costs the server several tries).
        if (modelFailureOf(err)) throw err;
        const message = err instanceof Error ? err.message : String(err);
        problems.push(`${job.label}: ${message}`);
        // Paid, but no picture came back: stop rather than pay again for the next one.
        if ((err as { code?: unknown }).code === 'no-picture') { problems.push('The model answered without a picture (that call was billed) — stopped.'); break outer; }
        // A bad key or an exhausted quota fails every picture the same way.
        if (/api key|quota|rate limit|permission/i.test(message)) break outer;
      }
      done += 1;
      ctx.progress(done / total);
    }
  }
  if (saved === 0) throw new Error([...problems, stoppedNote].filter(Boolean).join('\n') || 'Nothing was resized');
  // R18 integrate: a Stop is not a failure — "1 saved · Stopped after 1 of 4."
  if (problems.length) ctx.warn?.(`${saved} saved, ${problems.length} failed: ${problems.join(' · ')}${stoppedNote ? ` · ${stoppedNote}` : ''}`);
  else if (stoppedNote) ctx.warn?.(`${saved} saved · ${stoppedNote}`);
}

registerRunner('image-expand', (ctx) => runResize(ctx));
