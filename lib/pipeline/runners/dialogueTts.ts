// R14 lane VOICE — Dialogue / VO (`dialogue-tts`) produces REAL audio (CB-09, VO-5/26).
//
// One pure plan (`dialoguePlan`) feeds the runner, the quote blocker and the panel: the line(s) = the card's text +
// the wired Script; the voice = the card's own choice, else the wired Character bible's voice profile
// (`bibleFor(node).voice`), else the ONE default (`resolveVoiceEngine`, lib/voice/engine.ts — free local voice). Engines:
//   • 'say'    — free local voice (macOS `say` + ffmpeg) through POST /api/voice/preview (≤ 500 characters);
//   • 'gemini' — metered Gemini TTS through POST /api/voice/tts (decision §8.1 provider; key from Settings). The body
//     carries `approvedUsd` (the price the user accepted); the route refuses a call estimated above it (STW-07).
// The answer becomes an AUDIO version: `meta.kind 'audio'`, `meta.url` (/generated/voice-*.mp3), `format`,
// `durationSec`, `peaks`, `engine`, `voiceId` (+ `model`, `usd` for Gemini). Text is kept as the version text.
//
// Spend guard (same rule as Generate's `approveGenerateRun`): a Gemini run whose estimate is ABOVE the card's limit
// (params.confirmAbove, default $1) only goes ahead after `approveDialogueRun(nodeId, usd)` (the panel's confirm);
// otherwise it stops before any call. Under the limit it runs (Run pipeline has already quoted it).
import { registerRunner, type RunContext } from '@/lib/pipeline/runners';
import { confirmLimit } from '@/lib/pipeline/runners/generate';
import { bibleFor, BIBLE_NODE_TYPE, type VoiceProfile } from '@/lib/bible';
import { apiErrorFrom } from '@/lib/pipeline/runState';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { useUserStore } from '@/stores/userStore';
import { DEFAULT_TTS_MODEL, DEFAULT_TTS_VOICE, TTS_MAX_CHARS, TTS_MODELS, estimateTtsUsd, isTtsVoice, ttsStyle } from '@/lib/voice/gemini';
import { DEFAULT_WPM, PREVIEW_MAX_CHARS } from '@/lib/voice/say';
import { clock } from '@/lib/voice/peaks';
import { formatUsd } from '@/lib/usage/pricing';
import { resolveVoiceEngine, type VoiceEngine, type VoiceEngineSource } from '@/lib/voice/engine';

export const DIALOGUE_TYPE = 'dialogue-tts';
export type { VoiceEngine } from '@/lib/voice/engine';

/** Dialogue "Pace" select → words per minute for the local voice (Gemini gets the word as style). */
export const PACE_WPM: Record<string, number> = { 'very-slow': 110, slow: 140, natural: DEFAULT_WPM, brisk: 200, rapid: 220 };

export interface DialoguePlan {
  text: string;
  engine: VoiceEngine;
  /** Where the engine came from (the card, the wired Character's voice profile, or the default). */
  engineFrom: VoiceEngineSource;
  /** The Character's own voice when it belongs to the OTHER engine (so the UI can say the run uses a stand-in). */
  profileVoiceUnused?: string;
  /** `say` voice name (undefined = the server's default for `language`) or a Gemini voice. */
  voice?: string;
  language: string;
  wpm: number;
  pitchSt: number;
  /** Gemini `speech_metadata.style` ('' = plain read). */
  style: string;
  model: string;
  /** Character name when a bible is wired. */
  speaker?: string;
  characterId?: string;
  /** ≈ USD of the run (0 for the local voice). */
  usd: number;
  /** Spend limit of the card (confirm above). */
  limit: number;
  blocker?: string;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** The card's spend limit ("Ask before spending more than"), default $1 like Generate. */
export function dialogueLimit(params: Record<string, unknown>): number {
  const v = Number(params.confirmAbove);
  return params.confirmAbove !== undefined && Number.isFinite(v) && v >= 0 ? v : 1;
}

/** Pure: what a Dialogue run speaks, with which engine/voice, for how much — or why it cannot run. */
export function dialoguePlan(
  node: Pick<PipelineNode, 'id' | 'params'>,
  wired: { script?: string; character?: Pick<PipelineNode, 'id' | 'type' | 'params' | 'title'> } = {},
  at = Date.now(),
): DialoguePlan {
  const p = node.params ?? {};
  const text = [str(p.text), str(wired.script)].filter(Boolean).join('\n').trim();
  const bible = wired.character?.type === BIBLE_NODE_TYPE ? bibleFor(wired.character) : undefined;
  const profile: Partial<VoiceProfile> = bible?.voice ?? {};
  const { engine, from: engineFrom } = resolveVoiceEngine(p.engine, profile.engine);
  const own = str(p.voiceId);
  const profileEngine = resolveVoiceEngine(profile.engine).engine;
  const fromProfile = profileEngine === engine ? str(profile.voiceId) : undefined;
  const profileVoiceUnused = profileEngine !== engine && !own ? str(profile.voiceId) : undefined;
  const voice = engine === 'gemini'
    ? [own, fromProfile].find((v) => isTtsVoice(v)) ?? DEFAULT_TTS_VOICE
    : own ?? fromProfile;
  const pace = str(p.pace) ?? 'natural';
  const wpm = pace !== 'natural' ? PACE_WPM[pace] ?? DEFAULT_WPM : profile.paceWpm ?? DEFAULT_WPM;
  const pitchParam = Number(p.pitch);
  const pitchSt = Number.isFinite(pitchParam) && pitchParam !== 0 ? pitchParam : profile.pitchSt ?? 0;
  const model = TTS_MODELS.some((m) => m.id === p.ttsModel) ? String(p.ttsModel) : DEFAULT_TTS_MODEL;
  const style = ttsStyle({ ...profile, style: str(p.voiceStyle) ?? profile.style }, { emotion: str(p.emotion), pace });
  const language = str(p.language) ?? profile.language ?? 'en';
  const limit = dialogueLimit(p);
  const usd = engine === 'gemini' && text ? estimateTtsUsd(text, model, at) : 0;
  const max = engine === 'say' ? PREVIEW_MAX_CHARS : TTS_MAX_CHARS;
  const blocker = !text
    ? 'Write the line(s) to speak first (or wire a Script).'
    : text.length > max
      ? `${text.length} characters — the ${engine === 'say' ? 'free local voice' : 'Gemini voice'} speaks up to ${max} per run.`
      : undefined;
  return {
    text, engine, engineFrom, ...(profileVoiceUnused ? { profileVoiceUnused } : {}), ...(voice ? { voice } : {}), language, wpm, pitchSt, style, model, usd, limit,
    ...(bible?.name ? { speaker: bible.name } : {}), ...(wired.character ? { characterId: wired.character.id } : {}),
    ...(blocker ? { blocker } : {}),
  };
}

/** Plan from the canvas (quote, panel): the wired Character node + the wired Script's front text. */
export function dialoguePlanFromGraph(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): DialoguePlan {
  const into = edges.filter((e) => e.to === node.id);
  const source = (port: string) => nodes.find((n) => n.id === into.find((e) => e.toPort === port)?.from);
  const script = source('script');
  const front = script ? script.variants.find((v) => v.id === script.activeVariantId) ?? script.variants[0] : undefined;
  const plan = dialoguePlan(node, { script: front?.text, character: source('character') });
  // R14 FIX (BRK-10): never ask later than the project's own limit (lowest Generate "Ask before spending more than").
  const project = nodes.filter((n) => n.type === 'generate').map((n) => confirmLimit(n.params));
  return project.length ? { ...plan, limit: Math.min(plan.limit, ...project) } : plan;
}

// ── Spend approvals (panel → runner) ────────────────────────────────────────
const APPROVALS = new Map<string, { usd: number; at: number }>();
const APPROVAL_TTL_MS = 60_000;

/** The user pressed Run (and confirmed when above the limit) for ≈ `usd`. */
export function approveDialogueRun(nodeId: string, usd: number, now = Date.now()): void {
  APPROVALS.set(nodeId, { usd, at: now });
}

/** Test hook. */
export function clearDialogueApprovals(): void { APPROVALS.clear(); }

function takeApproval(nodeId: string, now: number) {
  const a = APPROVALS.get(nodeId);
  APPROVALS.delete(nodeId);
  return a && now - a.at <= APPROVAL_TTL_MS ? a : undefined;
}

interface VoiceAnswer { url: string; name: string; durationSec: number; peaks?: number[]; voice?: string; model?: string; usd?: number | null; estimated?: boolean }

/** Runner for `dialogue-tts`. `fetchImpl` is injectable for tests (no paid call). */
export async function runDialogue(ctx: RunContext, fetchImpl: typeof fetch = (...a) => fetch(...a), now = Date.now()): Promise<void> {
  const charInput = (ctx.inputs ?? []).find((i) => i.port === 'character');
  const plan = dialoguePlan(ctx.node, { script: ctx.texts.script, character: charInput?.source }, now);
  if (plan.blocker) throw new Error(plan.blocker);
  const approval = takeApproval(ctx.node.id, now);
  if (plan.engine === 'gemini') {
    if (!ctx.apiKey) throw new Error('Add your Google key in Settings for Gemini TTS — or switch this card to the free local voice.');
    if (plan.usd > plan.limit && !(approval && approval.usd + 1e-9 >= plan.usd)) {
      throw new Error(`≈ ${formatUsd(plan.usd)} is above this card's ${formatUsd(plan.limit)} limit — press Run in the inspector to confirm. Nothing was spent.`);
    }
  }
  const project = useUserStore.getState().currentProject?.id;
  const url = plan.engine === 'gemini' ? '/api/voice/tts' : '/api/voice/preview';
  const label = plan.speaker ?? ctx.node.title;
  const body = plan.engine === 'gemini'
    ? { text: plan.text, voice: plan.voice, model: plan.model, style: plan.style || undefined, pitchSt: plan.pitchSt, label, apiKey: ctx.apiKey, approvedUsd: Math.max(plan.usd, approval?.usd ?? 0) }
    : { text: plan.text, voice: plan.voice, language: plan.language, wpm: plan.wpm, pitchSt: plan.pitchSt, label };
  ctx.progress(0.2);
  let resp: Response;
  try {
    resp = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(project ? { 'x-ars-project': encodeURIComponent(project) } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the voice service — nothing was spoken.');
  }
  const data = (await resp.json().catch(() => ({}))) as Partial<VoiceAnswer> & { error?: string };
  if (!resp.ok) throw apiErrorFrom(url, resp.status, data);
  if (!data.url) throw new Error('The voice service sent back no audio.');
  const durationSec = Number(data.durationSec) || 0;
  const voice = data.voice ?? plan.voice ?? 'default voice';
  ctx.addVersion({
    label: `${plan.speaker ? `${plan.speaker} · ` : ''}${voice} · ${clock(durationSec)}`,
    text: plan.text,
    meta: {
      kind: 'audio', url: data.url, name: data.name, format: 'mp3', durationSec,
      ...(data.peaks ? { peaks: data.peaks } : {}),
      engine: plan.engine, voiceId: voice,
      ...(plan.engine === 'gemini' ? { model: data.model ?? plan.model, usd: data.usd ?? plan.usd, ...(data.estimated ? { estimated: true } : {}) } : {}),
      ...(plan.style ? { style: plan.style } : {}),
      ...(plan.speaker ? { speaker: plan.speaker } : {}),
    },
    ...(charInput?.variant ? { from: [{ nodeId: charInput.source.id, variantId: charInput.variant.id, port: 'character' }] } : {}),
  });
  ctx.progress(1);
}

registerRunner(DIALOGUE_TYPE, (ctx) => runDialogue(ctx), {
  ownsBatch: true,
  blocker: (node, nodes, edges, q) => (q?.upstreamChanges ? undefined : dialoguePlanFromGraph(node, nodes, edges).blocker),
  // R14 parent (VOICE P3): Run all prices the speech itself (TTS), not a text call.
  estimate: (node, nodes, edges) => { const plan = dialoguePlanFromGraph(node, nodes, edges); return { usd: plan.usd, runs: 1 }; },
});
