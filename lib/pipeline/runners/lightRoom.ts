// Runner for the Light Room node — OWNER: W7 lane `lightroom`; W9 lane `nodes` added Quick setup; R14 lane CONSUMERS
// added the Character input (CB-03) and light presets + the lighting matrix (CB-10).
// The rig run lives in lib/lightroom/run.ts (dependency-injected, unit-tested). With no light switched
// on and a Quick setup picked (params.setup, Retouch "Lighting" merged in), Relight sends Retouch's
// prompt instead: one Nano Banana 3 edit per version, stamped with lineage like the rig run.
// R14: picked light presets (params.lightPresets) win over both: N set-ups × the picked ages × looks of the wired
// Character Bible = one Relight, priced once in the panel and refused here without that approval (spend guard).
// A wired Character adds its labelled references + bible phrases to EVERY Light Room call (identity kept).
import { registerRunner, type LineageRef, type NodeRunner, type RunContext, type RunInput } from '@/lib/pipeline/runners';
import { runLightRoom, lightRoomSettings, defaultLightRoomDeps, type LightRoomDeps } from '@/lib/lightroom/run';
import { readLights, type ExistingLight } from '@/lib/lightroom/lights';
import { EXISTING_WORDS, buildQuickSetupPrompt, lightRoomUsesQuickSetup, REFERENCE_LABEL, tidy } from '@/lib/lightroom/prompt';
import { estimateRelightUsd } from '@/lib/lightroom/estimate';
import { closestAspectRatio } from '@/lib/nb3/ops';
import { asDataUrl } from '@/lib/pipeline/layers';
import { MODEL_PRICES } from '@/lib/usage/pricing';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { BIBLE_NODE_TYPE, bibleOf, heroKeyOf, lightPhrase, type LightSpec } from '@/lib/bible';
import { EMPTY_CAST, NB3_MAX_REFS, castFrom, castKeepSentence, castLineage, castRefBodies, type Cast } from './nb3';

export const LIGHT_CHARACTER_PORT = 'character';

// ── Light presets (CB-10): colour temperature + key direction + key-to-fill ratio, worded by lib/bible lightPhrase ──

export interface LightPreset { id: string; label: string; light: LightSpec }

export const LIGHT_PRESETS: readonly LightPreset[] = [
  { id: 'day-exterior', label: 'Day exterior', light: { setup: 'high-key', azimuth: 45, elevation: 60, keyFill: 3, kelvin: 5600, time: 'day exterior, midday sun' } },
  { id: 'golden-hour', label: 'Golden hour', light: { setup: 'rim', azimuth: 135, elevation: 10, keyFill: 2, kelvin: 3200, time: 'golden hour, low warm sun' } },
  { id: 'overcast', label: 'Overcast', light: { setup: 'flat', azimuth: 0, elevation: 60, keyFill: 1.5, kelvin: 6500, time: 'overcast daylight' } },
  { id: 'studio-rembrandt', label: 'Studio Rembrandt', light: { setup: 'rembrandt', azimuth: 45, elevation: 40, keyFill: 4, kelvin: 5600, time: 'studio' } },
  { id: 'night-interior', label: 'Night interior', light: { setup: 'low-key', azimuth: 270, elevation: 20, keyFill: 6, kelvin: 2700, time: 'night interior, practical lamps' } },
  { id: 'night-exterior', label: 'Night exterior', light: { setup: 'low-key', azimuth: 90, elevation: 35, keyFill: 8, kelvin: 4100, time: 'night exterior, moonlight and streetlights' } },
];

export const lightPresetOf = (id: string) => LIGHT_PRESETS.find((p) => p.id === id);
/** "Rembrandt lighting, key from front-right at 40°, key-to-fill 4:1, 5600 K, studio." */
export const presetPhrase = (p: LightPreset) => { const t = lightPhrase({ light: p.light }); return t.charAt(0).toUpperCase() + t.slice(1); };

/** One Relight never sends more than this many calls. */
export const MATRIX_MAX_RUNS = 96;
/**
 * Versions a Light Room card keeps (stores/pipelineStore.ts variantCap reads THIS constant): every relight of the
 * biggest matrix stays on the card (R14 FIX STW-11: one source for the number; no "newest N" note can apply).
 */
export const LIGHT_ROOM_VARIANT_CAP = MATRIX_MAX_RUNS;

// ── The matrix plan (pure; the panel's quote and the runner read the same plan) ─────────────────────────

export interface MatrixCell { preset: LightPreset; look?: string; lookName?: string; age?: number; label: string }

export interface LightMatrixPlan {
  /** Presets picked → the matrix replaces the rig / quick setup. */
  active: boolean;
  cells: MatrixCell[];
  versions: number;
  runs: number;
  /** "6 set-ups × 3 ages × 2 looks = 36 relights". */
  formula: string;
  usdPerRun: number;
  usd: number;
  /** Bible references each call sends (after the source picture). */
  refs: number;
  character?: { nodeId: string; name: string };
  blockers: string[];
  /** Said next to the quote, never blocking. None today: the card keeps every relight (LIGHT_ROOM_VARIANT_CAP). */
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);
const numList = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n)) : []);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The first Character Bible wired into the Light Room's Character input. */
export function lightCharacterInput(inputs: RunInput[] | undefined): RunInput | undefined {
  return (inputs ?? []).find((i) => i.port === LIGHT_CHARACTER_PORT && i.source.type === BIBLE_NODE_TYPE);
}

/** Bible references per call: Banana 3 takes 12 after the source; the light plan / light reference take their share. */
export const lightCastBudget = (otherRefs: number) => Math.max(0, NB3_MAX_REFS - otherRefs);

/**
 * N set-ups × picked ages × picked looks (of the wired bible) × versions. Looks/ages the bible no longer has are
 * dropped; none picked = the bible's active look / own age (one column). Priced per Banana 3 edit + the references.
 */
export function lightMatrixPlan(params: Record<string, unknown>, inputs: RunInput[] | undefined, hasImage: boolean): LightMatrixPlan {
  const presets = strList(params.lightPresets).map(lightPresetOf).filter((p): p is LightPreset => !!p);
  const s = lightRoomSettings(params);
  const charInput = lightCharacterInput(inputs);
  const bible = charInput ? bibleOf(charInput.source) : undefined;
  const looks = bible ? strList(params.matrixLooks).filter((id) => bible.looks.some((l) => l.id === id)) : [];
  const ages = bible ? numList(params.matrixAges).filter((a) => a === bible.ageYears || bible.ageStages.some((st) => st.years === a)) : [];
  const reference = (inputs ?? []).some((i) => i.port === 'reference');
  const cast = charInput ? castFrom([charInput], LIGHT_CHARACTER_PORT, { budget: lightCastBudget(reference ? 1 : 0) + (hasImage ? 0 : 1) }) : EMPTY_CAST;
  // No picture wired: the bible's first reference is the picture to relight (Image 1), the rest ride as references.
  const refs = hasImage ? cast.refs.length : Math.max(0, cast.refs.length - 1);
  const blockers: string[] = [];
  if (presets.length && !hasImage && !cast.refs.length) blockers.push('Wire a picture into Image, or a Character with pictures');
  const cells: MatrixCell[] = [];
  const lookAxis: (string | undefined)[] = looks.length ? looks : [undefined];
  const ageAxis: (number | undefined)[] = ages.length ? ages : [undefined];
  for (const preset of presets) {
    for (const age of ageAxis) {
      for (const look of lookAxis) {
        const lookName = look ? bible?.looks.find((l) => l.id === look)?.name || look : undefined;
        const label = [preset.label, typeof age === 'number' ? `age ${age}` : '', lookName ? `look ${lookName}` : ''].filter(Boolean).join(' · ');
        cells.push({ preset, look, lookName, age, label });
      }
    }
  }
  const runs = cells.length * s.versions;
  if (runs > MATRIX_MAX_RUNS) blockers.push(`${runs} relights is over the ${MATRIX_MAX_RUNS}-relight limit of one Relight — pick fewer set-ups, ages or looks.`);
  const p = MODEL_PRICES['gemini-nano-banana-3'];
  const usdPerRun = estimateRelightUsd({ size: s.size, thinking: s.thinking, versions: 1, guide: false, reference })
    + (refs * 1120 * p.input) / 1e6;
  const axes = [plural(presets.length, 'set-up'), ages.length ? plural(ages.length, 'age') : '', looks.length ? plural(looks.length, 'look') : '',
    s.versions > 1 ? plural(s.versions, 'version') : ''].filter(Boolean);
  return {
    active: presets.length > 0, cells, versions: s.versions, runs,
    formula: `${axes.join(' × ')} = ${plural(runs, 'relight')}`,
    usdPerRun, usd: usdPerRun * runs, refs,
    ...(charInput ? { character: { nodeId: charInput.source.id, name: cast.names[0] ?? charInput.source.title } } : {}),
    blockers,
  };
}

// ── Spend guard: a matrix of more than one relight runs only right after the panel's quote was confirmed ──

const APPROVALS = new Map<string, { key: string; at: number }>();
const APPROVAL_TTL_MS = 60_000;
const approvalKey = (plan: LightMatrixPlan) => `${plan.formula}|${plan.cells.map((c) => c.label).join(',')}`;

/** The panel calls this after the user confirmed the quote ("Relight 36 · ≈ $4.20"). */
export function approveLightMatrix(nodeId: string, plan: LightMatrixPlan, now = Date.now()): void {
  APPROVALS.set(nodeId, { key: approvalKey(plan), at: now });
}
/** Consumed once; matches only the exact plan that was quoted. */
function takeApproval(nodeId: string, plan: LightMatrixPlan, now = Date.now()): boolean {
  const a = APPROVALS.get(nodeId);
  APPROVALS.delete(nodeId);
  return !!a && a.key === approvalKey(plan) && now - a.at <= APPROVAL_TTL_MS;
}
export function clearLightMatrixApprovals(): void { APPROVALS.clear(); }

export interface LightRoomRunDeps extends LightRoomDeps {
  /** /generated URLs → data URLs for the bible references (the route takes data URLs only). */
  toDataUrl: (src: string) => Promise<string>;
}
export const defaultLightRoomRunDeps: LightRoomRunDeps = { ...defaultLightRoomDeps, toDataUrl: asDataUrl };

/** One matrix cell's opening: relight wording, the light reference, who is shown, the existing light. */
export function matrixCellLead(cell: MatrixCell, cast: Cast, opts: { existing: ExistingLight; reference: boolean }): string {
  const member = cast.members[0];
  const parts = ['Relight this picture with a new light set-up. Image 1 is the original: keep its composition, framing, pose and camera angle.'];
  if (opts.reference) parts.push('Image 2 is a lighting reference: match its light quality and palette, not its content.');
  if (member) {
    parts.push(cell.look || typeof cell.age === 'number'
      ? `Show ${member.name} as described below (only the look and age may change, never the identity).`
      : `Keep ${member.name} exactly as described below.`);
  }
  parts.push(EXISTING_WORDS[opts.existing] ?? EXISTING_WORDS.reduce);
  return parts.join(' ');
}

async function runMatrix(ctx: RunContext, plan: LightMatrixPlan, deps: LightRoomRunDeps): Promise<void> {
  const { node } = ctx;
  const s = lightRoomSettings(node.params);
  if (plan.blockers.length) throw new Error(plan.blockers[0]);
  if (plan.runs > 1 && !takeApproval(node.id, plan)) {
    throw new Error(`Lighting matrix: ${plan.formula} — run it from the toolbar (Run this card) — it asks first. Nothing was sent.`);
  }
  if (!ctx.apiKey) throw new Error('Add your Google API key in Settings → AI Provider first.');
  const image = ctx.pictures.find((p) => p.port === 'image');
  const reference = ctx.pictures.find((p) => p.port === 'reference');
  const charInput = lightCharacterInput(ctx.inputs);
  const heroKey = charInput ? heroKeyOf(bibleOf(charInput.source)) : '';
  const notes = s.notes.trim() ? (/[.!?]$/.test(s.notes.trim()) ? s.notes.trim() : `${s.notes.trim()}.`) : '';
  ctx.progress(0);
  let done = 0;
  for (const cell of plan.cells) {
    // Per cell: the bible asked for THIS light / look / age (references re-picked for that look and age).
    const cast = charInput ? castFrom([charInput], LIGHT_CHARACTER_PORT, {
      budget: lightCastBudget(reference ? 1 : 0) + (image ? 0 : 1),
      request: { light: cell.preset.light, ...(cell.look ? { look: cell.look } : {}), ...(typeof cell.age === 'number' ? { age: cell.age } : {}) },
    }) : EMPTY_CAST;
    const sourceUrl = image?.src ?? cast.refs[0]?.url;
    if (!sourceUrl) throw new Error('Wire a picture into Image, or a Character with pictures');
    const sent: Cast = image ? cast : { ...cast, refs: cast.refs.slice(1) };
    const refBodies: { src: string; label?: string }[] = [];
    if (reference) refBodies.push({ src: reference.src, label: REFERENCE_LABEL });
    refBodies.push(...await castRefBodies(sent, deps.toDataUrl, NB3_MAX_REFS - refBodies.length));
    const lead = matrixCellLead(cell, cast, { existing: s.existing, reference: !!reference });
    // The bible's phrases carry the light (lightPhrase) in their fixed order; no character → the light phrase alone.
    const body = cast.members.length ? cast.text : presetPhrase(cell.preset);
    const prompt = tidy([lead, body, castKeepSentence(sent), notes].filter(Boolean).join(' '));
    const src = image ? image.src : await deps.toDataUrl(sourceUrl);
    let w = image?.width; let h = image?.height;
    if (!(w && h)) { const m = await deps.measure(src).catch(() => null); if (m) { w = m.w; h = m.h; } }
    const from: LineageRef[] = [];
    if (image) from.push({ nodeId: image.nodeId, variantId: image.variantId, port: 'image' });
    if (reference) from.push({ nodeId: reference.nodeId, variantId: reference.variantId, port: 'reference' });
    if (charInput) from.push(...castLineage(cast));
    for (let v = 0; v < plan.versions; v += 1) {
      if (done > 0 && ctx.stopped()) return;
      const res = await deps.callNb3({
        apiKey: ctx.apiKey,
        op: { kind: 'edit', prompt, size: s.size, thinking: s.thinking, ...(w && h ? { aspectRatio: closestAspectRatio(w, h) } : {}) },
        image: src,
        ...(refBodies.length ? { refs: refBodies } : {}),
      });
      const pic = res.images?.[0];
      if (!pic?.url) throw new Error(`Relight ${done + 1} of ${plan.runs} (${cell.label}): Nano Banana 3 returned no picture`);
      ctx.addVersion({
        label: `Relight · ${cell.label}${plan.versions > 1 ? ` (${v + 1}/${plan.versions})` : ''}`,
        image: pic.url,
        paramsSnapshot: { ...node.params },
        meta: {
          nb3: 'relight', mode: 'matrix', nodeType: 'light-room', preset: cell.preset.id, light: cell.preset.light,
          ...(cell.look ? { look: cell.look } : {}), ...(typeof cell.age === 'number' ? { age: cell.age } : {}),
          ...(charInput ? { board: 'lighting', heroKey, character: charInput.source.id } : {}),
          matrix: plan.formula, model: res.model, prompt, size: s.size, width: pic.width, height: pic.height,
          cost: res.cost, estimated: res.estimated, tokens: res.tokens,
        },
        from,
      });
      done += 1;
      ctx.progress(done / plan.runs);
    }
  }
}

/** Rig / quick-setup calls with a wired Character: its labelled references ride after the plan + reference, its phrases close the prompt. */
function withCast(deps: LightRoomRunDeps, cast: Cast): LightRoomDeps {
  if (!cast.members.length) return deps;
  const sentence = [cast.text, castKeepSentence(cast)].filter(Boolean).join(' ');
  return {
    ...deps,
    callNb3: async (body) => {
      const own = body.refs ?? [];
      const refs = [...own, ...await castRefBodies(cast, deps.toDataUrl, NB3_MAX_REFS - own.length)];
      return deps.callNb3({ ...body, op: { ...body.op, prompt: `${body.op.prompt ?? ''} ${sentence}`.trim() }, ...(refs.length ? { refs } : {}) });
    },
  };
}

export async function runQuickSetup(ctx: RunContext, deps: Pick<LightRoomDeps, 'callNb3' | 'measure'> = defaultLightRoomDeps): Promise<void> {
  const { node } = ctx;
  const s = lightRoomSettings(node.params);
  const source = ctx.pictures.find((p) => p.port === 'image');
  if (!source) throw new Error('Wire a picture into Image');
  const reference = ctx.pictures.find((p) => p.port === 'reference');
  const setup = typeof node.params.setup === 'string' ? node.params.setup : '';
  const built = buildQuickSetupPrompt({ setup, notes: s.notes, reference: !!reference });
  if (!built.ok) throw new Error(built.error);
  let w = source.width; let h = source.height;
  if (!(w && h)) {
    const m = await deps.measure(source.src).catch(() => null);
    if (m) { w = m.w; h = m.h; }
  }
  const from: LineageRef[] = [{ nodeId: source.nodeId, variantId: source.variantId, port: 'image' }];
  if (reference) from.push({ nodeId: reference.nodeId, variantId: reference.variantId, port: 'reference' });

  ctx.progress(0);
  for (let i = 0; i < s.versions; i += 1) {
    if (i > 0 && ctx.stopped()) break;
    const res = await deps.callNb3({
      apiKey: ctx.apiKey,
      op: { kind: 'edit', prompt: built.prompt, size: s.size, thinking: s.thinking, ...(w && h ? { aspectRatio: closestAspectRatio(w, h) } : {}) },
      image: source.src,
      ...(reference ? { refs: [{ src: reference.src, label: REFERENCE_LABEL }] } : {}),
    });
    const pic = res.images?.[0];
    if (!pic?.url) throw new Error('Nano Banana 3 returned no picture');
    ctx.addVersion({
      label: `Relight · ${setup}${s.versions > 1 ? ` (${i + 1}/${s.versions})` : ''}`,
      image: pic.url,
      paramsSnapshot: { ...node.params },
      meta: {
        nb3: 'relight', mode: 'quick-setup', setup, model: res.model, prompt: built.prompt, nodeType: 'light-room',
        size: s.size, width: pic.width, height: pic.height, cost: res.cost, estimated: res.estimated, tokens: res.tokens,
      },
      from,
    });
    ctx.progress((i + 1) / s.versions);
  }
}

export function makeLightRoomRunner(deps: LightRoomDeps | LightRoomRunDeps = defaultLightRoomRunDeps): NodeRunner {
  const full: LightRoomRunDeps = { toDataUrl: asDataUrl, ...deps };
  return (ctx) => {
    const hasImage = ctx.pictures.some((p) => p.port === 'image');
    const plan = lightMatrixPlan(ctx.node.params, ctx.inputs, hasImage);
    if (plan.active) return runMatrix(ctx, plan, full);
    const charInput = lightCharacterInput(ctx.inputs);
    const other = (ctx.pictures.some((p) => p.port === 'reference') ? 1 : 0) + (lightRoomSettings(ctx.node.params).guide ? 1 : 0);
    const cast = charInput ? castFrom([charInput], LIGHT_CHARACTER_PORT, { budget: lightCastBudget(other) }) : EMPTY_CAST;
    const d = withCast(full, cast);
    return lightRoomUsesQuickSetup(readLights(ctx.node.params.lights), ctx.node.params.setup)
      ? runQuickSetup(ctx, d)
      : runLightRoom(ctx, d);
  };
}

/**
 * Run all / Run selection never relight a matrix of more than one call: it is priced and confirmed in the panel only.
 * The quote lists the card as "set up first" with the matrix formula + price, so the toolbar never under-quotes it.
 */
/** The Character + Light reference wires the matrix plan reads, from the graph (quote time: no versions needed). */
function graphInputs(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): RunInput[] {
  const inputs: RunInput[] = [];
  for (const e of edges) {
    if (e.to !== node.id || (e.toPort !== LIGHT_CHARACTER_PORT && e.toPort !== 'reference')) continue;
    const source = nodes.find((n) => n.id === e.from);
    if (source) inputs.push({ edge: e, port: e.toPort, type: e.type, source, variants: [] });
  }
  return inputs;
}

export function lightMatrixBlocker(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string | undefined {
  if (!strList(node.params.lightPresets).length) return undefined;
  const plan = lightMatrixPlan(node.params, graphInputs(node, nodes, edges), edges.some((e) => e.to === node.id && e.toPort === 'image'));
  if (plan.blockers.length) return plan.blockers[0];
  // R19 SPEND (P1): a matrix is priced + confirmed by the toolbar (runAll approves it) — no longer "set up first".
  return undefined;
}

/**
 * R14 FIX (BRK-08): what one Relight really costs, from the runner's own plan — the matrix (cells × versions), else
 * one call per version with the light plan guide (rig only), the light reference and the wired Character's refs.
 */
export function lightRoomEstimate(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): { usd: number; runs: number } {
  const inputs = graphInputs(node, nodes, edges);
  const hasImage = edges.some((e) => e.to === node.id && e.toPort === 'image');
  const plan = lightMatrixPlan(node.params, inputs, hasImage);
  if (plan.active) return { usd: plan.usd, runs: plan.runs };
  const s = lightRoomSettings(node.params);
  const reference = inputs.some((i) => i.port === 'reference');
  const guide = s.guide && !lightRoomUsesQuickSetup(readLights(node.params.lights), node.params.setup);
  const charInput = lightCharacterInput(inputs);
  const refs = charInput ? castFrom([charInput], LIGHT_CHARACTER_PORT, { budget: lightCastBudget((reference ? 1 : 0) + (guide ? 1 : 0)) }).refs.length : 0;
  const perCall = estimateRelightUsd({ size: s.size, thinking: s.thinking, versions: 1, guide, reference })
    + (refs * 1120 * MODEL_PRICES['gemini-nano-banana-3'].input) / 1e6;
  return { usd: perCall * s.versions, runs: s.versions };
}

/**
 * Toolbar blocker (quoteRun): the matrix blockers, then — R19 FIX WORDS P6 — a single relight with no light on and no
 * quick setup is blocked with the reason, never priced (the runner refuses it before any call; the toolbar used to show
 * ≈ $0.09 and a failed run). With nothing wired the generic "wire a picture" comes first (quoteRun's own check).
 */
export function lightRoomBlocker(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): string | undefined {
  if (strList(node.params.lightPresets).length) return lightMatrixBlocker(node, nodes, edges);
  if (!edges.some((e) => e.to === node.id && (e.toPort === 'image' || e.toPort === LIGHT_CHARACTER_PORT))) return undefined;
  const lights = readLights(node.params.lights);
  return lights.some((l) => l.on) || lightRoomUsesQuickSetup(lights, node.params.setup)
    ? undefined : 'add at least one light, or pick a quick setup';
}

registerRunner('light-room', makeLightRoomRunner(), { blocker: lightRoomBlocker, estimate: lightRoomEstimate });
