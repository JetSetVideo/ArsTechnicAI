// Generate runner — W10 lane `generate`. Registered with `{ ownsBatch: true }`: the store calls it ONCE with every
// input (ctx.inputs) and it runs the whole batch from generatePlan() — the same plan the panel previews and prices.
//
// Spending guard ("Run all can still spend on Generate", CONTRACT §7): the panel's Run buttons first call
// `approveGenerateRun(nodeId, scope, usd)` (after the confirm dialog when over the limit). A run WITHOUT that
// approval (toolbar Run all, a script, the store) only goes ahead when the plan costs no more than the node's
// "Ask before spending more than" limit; otherwise it stops before any call with a message on the card.
// Nothing is sent when the plan has a blocker (wired-but-empty input, missing picture, no key…).
// Contract: artifacts/w10-generate/CONTRACT.md §Generate / §RunContext.
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { generatePlan, ALT_TEXT_MAX, paramOf, type GeneratePlan, type PlanItem, type PlanPicture } from '@/lib/pipeline/generatePlan';
import { pictureForGenerator } from '@/lib/pipeline/layers';
import { formatUsd } from '@/lib/usage/pricing';
import { useUserStore } from '@/stores/userStore';
import type { AssetLayer } from '@/types/pipeline';

export type RunScope = 'first' | 'all';

interface Approval { scope: RunScope; usd: number; at: number }
const APPROVALS = new Map<string, Approval>();
/** An approval is for the click that made it: it expires if the run does not start right away. */
const APPROVAL_TTL_MS = 60_000;

/** Panel → runner: the user pressed Run first item / Run all (and confirmed when asked) for ≈ `usd`. */
export function approveGenerateRun(nodeId: string, scope: RunScope, usd: number, now = Date.now()): void {
  APPROVALS.set(nodeId, { scope, usd, at: now });
}

function takeApproval(nodeId: string, now: number): Approval | undefined {
  const a = APPROVALS.get(nodeId);
  APPROVALS.delete(nodeId);
  return a && now - a.at <= APPROVAL_TTL_MS ? a : undefined;
}

/** Test hook. */
export function clearGenerateApprovals(): void { APPROVALS.clear(); }

export function confirmLimit(params: Record<string, unknown>): number {
  const v = Number(paramOf<number>(params, 'confirmAbove'));
  return Number.isFinite(v) && v >= 0 ? v : 1;
}

/** Items a scope runs: the very first run, or all of them. */
export function itemsFor(plan: GeneratePlan, scope: RunScope): PlanItem[] {
  return scope === 'first' ? plan.items.slice(0, 1) : plan.items;
}

export function scopeUsd(plan: GeneratePlan, scope: RunScope): number {
  return itemsFor(plan, scope).reduce((s, it) => s + it.usd, 0);
}

/** True when a click for `scope` must show the confirm dialog first. */
export function needsConfirm(plan: GeneratePlan, scope: RunScope, params: Record<string, unknown>): boolean {
  return scopeUsd(plan, scope) > confirmLimit(params);
}

// ── Network (injectable for tests) ───────────────────────────────────────────

export interface GenerateDeps {
  fetch: typeof fetch;
  /** Picture source (+ drawing layers to bake) → data URL for the model. */
  toDataUrl: (src: string, layers?: AssetLayer[]) => Promise<string | undefined>;
  /** Base + hard mask from the annotated picture's change regions (browser canvas). Null → send without a mask. */
  buildMask?: (src: string, layers: AssetLayer[]) => Promise<{ base: string; mask: string } | null>;
  project: () => { id?: string; name?: string };
  now?: () => number;
}

async function postJson(f: typeof fetch, url: string, body: unknown, headers: Record<string, string> = {}): Promise<any> {
  const resp = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error || `${url} failed (${resp.status})`);
  return data;
}

/** "```json {…} ```" / prose around JSON → pretty JSON text; null when no JSON object parses. */
export function parseJsonReply(text: string): string | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.stringify(JSON.parse(t.slice(start, end + 1)), null, 2); } catch { return null; }
}

/** Alt text: one line, ≤ 125 characters, cut at a word. */
export function clampAlt(text: string, max = ALT_TEXT_MAX): string {
  const one = text.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '');
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max - 30 ? cut.slice(0, space) : cut).trim()}…`;
}

async function sendPictures(pics: PlanPicture[], deps: GenerateDeps, cache: Map<string, string | undefined>): Promise<{ src: string; label: string }[]> {
  const out: { src: string; label: string }[] = [];
  for (const p of pics) {
    const marks = (p.layers ?? []).filter((l) => l.kind !== 'mask');
    const key = `${p.src}#${marks.map((l) => l.id).join(',')}`;
    if (!cache.has(key)) cache.set(key, await deps.toDataUrl(p.src, marks.length ? marks : undefined).catch(() => undefined));
    const data = cache.get(key);
    if (!data) throw new Error(`Picture “${p.label}” could not be loaded — nothing was sent for this run.`);
    out.push({ src: data, label: p.label });
  }
  return out;
}

export async function runGenerate(ctx: RunContext, deps: GenerateDeps): Promise<void> {
  const { node } = ctx ?? ({} as RunContext);
  if (!node?.id) throw new Error('Generate has no node to run — nothing was sent or spent.');
  const project = deps.project();
  const now = deps.now?.() ?? Date.now();
  const approval = takeApproval(node.id, now);
  const plan = generatePlan(node, ctx.inputs ?? [], { project: project.name, hasKey: !!ctx.apiKey, graph: ctx.graph });
  if (plan.blockers.length) throw new Error(`${plan.blockers[0]}${plan.blockers.length > 1 ? ` (+${plan.blockers.length - 1} more)` : ''}`);
  const scope: RunScope = approval?.scope ?? 'all';
  const usd = scopeUsd(plan, scope);
  const limit = confirmLimit(node.params);
  if (!approval && usd > limit) {
    throw new Error(`Not run: ${plan.formula} ≈ ${formatUsd(usd)} is over your ${formatUsd(limit)} limit. Open Generate and press Run all to confirm — nothing was sent or spent.`);
  }
  // The graph changed between the click and the run (a set grew): never spend past what was confirmed.
  if (approval && usd > limit && usd > approval.usd * 1.05 + 0.005) {
    throw new Error(`Not run: the batch grew to ≈ ${formatUsd(usd)} since you confirmed ≈ ${formatUsd(approval.usd)}. Check it and press Run again — nothing was sent.`);
  }

  const items = itemsFor(plan, scope);
  const cache = new Map<string, string | undefined>();
  const problems: string[] = [];
  let done = 0;
  let saved = 0;
  const params = node.params;
  const saveTo = String(paramOf<string>(params, 'saveTo') ?? 'project');
  const headers: Record<string, string> = project.id ? { 'x-ars-project': encodeURIComponent(project.id) } : {};

  for (const item of items) {
    if (ctx.stopped()) { problems.push(`Stopped after ${done} of ${items.length}.`); break; }
    try {
      let image: string | undefined;
      let fromUrl: string | undefined;
      let text: string | undefined;
      let usedModel = plan.call.model;
      if (plan.call.route === 'nb3') {
        const [base, ...refs] = item.pictures;
        let baseData = (await sendPictures([base], deps, cache))[0].src;
        let mask: string | undefined;
        if (plan.call.masked && deps.buildMask && base.layers?.length) {
          const built = await deps.buildMask(baseData, base.layers);
          if (built) { baseData = built.base; mask = built.mask; }
        }
        const refData = await sendPictures(refs, deps, cache);
        const r = await postJson(deps.fetch, '/api/nb3/run', {
          apiKey: ctx.apiKey,
          op: { kind: 'edit', prompt: item.prompt, size: plan.call.imageSize, thinking: 'minimal', ...(plan.call.aspectRatio ? { aspectRatio: plan.call.aspectRatio } : {}) },
          image: baseData, ...(mask ? { mask } : {}), refs: refData,
        });
        fromUrl = r?.images?.[0]?.url;
        usedModel = r?.model ?? usedModel;
        if (!fromUrl) throw new Error('Nano Banana 3 returned no picture');
      } else {
        const pics = await sendPictures(item.pictures, deps, cache);
        const r = await postJson(deps.fetch, '/api/pipeline/generate', {
          kind: plan.call.kind, prompt: item.prompt, images: pics.map((p) => p.src), model: plan.call.model, apiKey: ctx.apiKey,
          ...(plan.call.aspectRatio ? { aspectRatio: plan.call.aspectRatio } : {}),
          ...(plan.call.imageSize ? { imageSize: plan.call.imageSize } : {}),
          ...(item.seed !== undefined ? { seed: item.seed } : {}),
        });
        usedModel = r?.model ?? usedModel;
        if (plan.mode === 'text') {
          text = String(r?.text ?? '').trim();
          if (!text) throw new Error('The model returned no text');
        } else {
          image = r?.dataUrl;
          if (!image) throw new Error('The model returned no picture');
        }
      }

      // Text: JSON fields, alt-text length.
      let format: string = item.ext;
      if (text !== undefined) {
        if (plan.textFormat === 'json') {
          const json = parseJsonReply(text);
          if (json) text = json;
          else { format = 'txt'; problems.push(`Run ${item.n}: the reply was not valid JSON — saved as text.`); }
        } else if (paramOf<string>(params, 'textPreset') === 'alt') {
          text = clampAlt(text);
        }
      }

      const savedFile = await postJson(deps.fetch, '/api/pipeline/save-output', {
        kind: text !== undefined ? 'text' : 'image',
        ...(image ? { data: image } : {}), ...(fromUrl ? { url: fromUrl } : {}), ...(text !== undefined ? { text } : {}),
        stem: item.stem, format, saveTo,
        folder: params.folder, subfolder: params.subfolder, originPath: item.originPath, projectId: project.id,
      }, headers);
      if (savedFile.fellBack) problems.push(`Run ${item.n}: the picture has no folder — saved to the project folder.`);
      ctx.addVersion({
        label: savedFile.fileName,
        image: text !== undefined ? undefined : savedFile.url ?? savedFile.thumb,
        text,
        seed: item.seed,
        paramsSnapshot: { ...params },
        meta: {
          name: savedFile.fileName, outputPath: savedFile.outputPath, folder: savedFile.folder, url: savedFile.url,
          width: savedFile.width, height: savedFile.height, model: usedModel, __prompt: item.prompt,
          vars: item.vars, item: item.setLabel, run: item.n, generated: true,
        },
        from: item.from,
      });
      saved += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      problems.push(`Run ${item.n}${item.setLabel ? ` (${item.setLabel})` : ''}: ${message}`);
      // A bad key or an exhausted quota fails every run the same way: stop instead of retrying 200 times.
      if (/api key|quota|rate limit|permission/i.test(message)) break;
    }
    done += 1;
    ctx.progress(done / items.length);
  }
  if (saved === 0) throw new Error(problems.join('\n') || 'Nothing was generated');
  if (problems.length) ctx.warn?.(`${saved} of ${items.length} saved · ${problems.join(' · ')}`);
}

export function browserGenerateDeps(): GenerateDeps {
  return {
    fetch: (...a) => fetch(...a),
    toDataUrl: (src, layers) => pictureForGenerator({ id: 'generate-input', label: '', createdAt: 0, image: src, layers }),
    buildMask: async (src, layers) => {
      if (typeof document === 'undefined') return null;
      const { buildBaseAndMask } = await import('@/lib/nb3/client');
      // change regions = editable (white); keep regions = protected (black); move regions stay as words.
      const masks = layers
        .filter((l) => l.kind === 'mask' && l.visible !== false && l.region?.kind !== 'move')
        .map((l) => (l.region?.kind === 'keep' ? { ...l, maskMode: 'exclude' as const } : l.region ? { ...l, maskMode: 'include' as const } : l));
      return buildBaseAndMask(src, null, masks);
    },
    project: () => {
      const p = useUserStore.getState().currentProject;
      return { id: p?.id, name: p?.name };
    },
  };
}

registerRunner('generate', (ctx) => runGenerate(ctx, browserGenerateDeps()), { ownsBatch: true });
