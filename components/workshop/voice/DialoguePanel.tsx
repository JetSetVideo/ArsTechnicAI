// R14 lane VOICE — Dialogue / VO (`dialogue-tts`) inspector + card face (CB-09, VO-5/26/28).
// Panel (above the card's own form: line(s), style, language, emotion, pace, pitch): engine (free local voice or
// Gemini TTS), voice, what the run will speak + its price, and the Run button. A Gemini run above the card's limit
// asks once ("Confirm — spend ≈ $x"), then `approveDialogueRun` lets the runner spend (lib/pipeline/runners/dialogueTts.ts).
// R14 FIX: the engine select says where the engine comes from (card / Character voice profile / default — STW-01), the
// confirm ignores the 2nd click of a double-click (BRK-09), Cancel returns focus to Run and the price is in the status
// line (A11Y-08), and a Gemini stand-in for a Character's local voice is named as such (ADVOCATE-19).
// Card face: the front version's line + an audio player with waveform. Walk hooks: [data-dialogue-panel]
// (data-engine, data-usd), [data-dialogue-run] (data-state), [data-dialogue-face], [data-voice-player].
import React, { useRef, useState } from 'react';
import { Loader2, Mic } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { approveDialogueRun, dialoguePlanFromGraph } from '@/lib/pipeline/runners/dialogueTts';
import { GEMINI_TTS_VOICES, DEFAULT_TTS_VOICE, usdPerMinute } from '@/lib/voice/gemini';
import { formatUsd } from '@/lib/usage/pricing';
import { VOICE_ENGINE_LABEL } from '@/lib/voice/engine';
import { registerNodePanel, type NodePanelProps } from '../nodePanels/registry';
import { AudioPlayer } from './AudioPlayer';
import { deliberateConfirm } from './confirmGuard';
import s from './Voice.module.css';

const numOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

export function DialoguePanel({ node, apiKey }: NodePanelProps) {
  const nodes = usePipelineStore((st) => st.nodes);
  const edges = usePipelineStore((st) => st.edges);
  const running = node.status === 'running';
  const [confirmAt, setConfirmAt] = useState<number | null>(null);
  const runRef = useRef<HTMLButtonElement>(null);

  const plan = dialoguePlanFromGraph(node, nodes, edges);
  const confirming = confirmAt !== null;
  const ownEngine = node.params.engine === 'say' || node.params.engine === 'gemini' ? String(node.params.engine) : '';
  const inherited = plan.engineFrom === 'character' ? `Same as ${plan.speaker ?? 'the character'} · ${VOICE_ENGINE_LABEL[plan.engine]}`
    : `Default · ${VOICE_ENGINE_LABEL[plan.engine]}`;
  const standIn = plan.engine === 'gemini' && plan.profileVoiceUnused && plan.speaker
    ? `${plan.voice ?? DEFAULT_TTS_VOICE} (stand-in: ${plan.speaker}'s own voice ${plan.profileVoiceUnused} is a free local voice)` : undefined;
  const above = plan.engine === 'gemini' && plan.usd > plan.limit;
  const noKey = plan.engine === 'gemini' && !apiKey;
  const blocked = plan.blocker ?? (noKey ? 'Add your Google key in Settings for Gemini TTS — or use the free local voice.' : undefined);
  const priceText = plan.engine === 'say' ? 'free (this Mac)' : `≈ ${formatUsd(plan.usd)}`;
  const runText = running ? 'Speaking…' : confirming ? `Confirm — spend ${priceText}` : `Run · ${priceText}`;
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  const fm = (front?.meta ?? {}) as Record<string, unknown>;

  const setParam = (key: string, value: unknown) => {
    usePipelineStore.getState().setParam(node.id, key, value);
    setConfirmAt(null);
  };
  const run = (detail: number) => {
    if (running || blocked) return;
    if (above && confirmAt === null) { if (detail <= 1) setConfirmAt(Date.now()); return; }
    if (above && confirmAt !== null && !deliberateConfirm(detail, confirmAt)) return;
    approveDialogueRun(node.id, plan.usd);
    setConfirmAt(null);
    void usePipelineStore.getState().runNode(node.id, apiKey);
  };

  return (
    <section className={s.profile} data-dialogue-panel={node.id} data-engine={plan.engine} data-usd={plan.usd.toFixed(4)} aria-label="Dialogue voice">
      <div className={s.rowInline}>
        <label className={s.row}>
          <span className={s.label}>Engine</span>
          <select className={s.field} value={ownEngine} data-dialogue-param="engine" data-engine-from={plan.engineFrom}
            onChange={(e) => setParam('engine', e.target.value || undefined)}>
            <option value="">{inherited}</option>
            <option value="say">Free local voice (macOS)</option>
            <option value="gemini">Gemini TTS · {formatUsd(usdPerMinute(plan.model))}/min</option>
          </select>
        </label>
        <label className={s.row}>
          <span className={s.label}>Voice</span>
          {plan.engine === 'gemini' ? (
            <select className={s.field} value={typeof node.params.voiceId === 'string' ? node.params.voiceId : ''} data-dialogue-param="voiceId"
              onChange={(e) => setParam('voiceId', e.target.value || undefined)}>
              <option value="">{standIn ?? (plan.speaker ? `${plan.speaker}'s voice (${plan.voice ?? DEFAULT_TTS_VOICE})` : `Default (${DEFAULT_TTS_VOICE})`)}</option>
              {GEMINI_TTS_VOICES.map((g) => <option key={g.id} value={g.id}>{g.id} — {g.trait}</option>)}
            </select>
          ) : (
            <input className={s.field} value={typeof node.params.voiceId === 'string' ? node.params.voiceId : ''} data-dialogue-param="voiceId"
              placeholder={plan.voice ?? 'Default for the language'} aria-label="Local voice name (e.g. Samantha)"
              onChange={(e) => setParam('voiceId', e.target.value || undefined)} onKeyDown={(e) => e.stopPropagation()} />
          )}
        </label>
      </div>
      <p className={s.note}>
        <span data-dialogue-engine-note>{plan.engine === 'say' ? 'Free local voice · $0' : `Gemini TTS · ≈ ${formatUsd(plan.usd)}`}</span> ·{' '}
        {plan.speaker ? `${plan.speaker} · ` : ''}{plan.text ? `${plan.text.length} characters` : 'No line yet'} · {plan.wpm} wpm
        {plan.pitchSt ? ` · ${plan.pitchSt > 0 ? '+' : ''}${plan.pitchSt} st` : ''}{plan.style ? ` · ${plan.style}` : ''}
        {plan.engine === 'gemini' ? ` · limit ${formatUsd(plan.limit)}` : ''}
      </p>
      <div className={s.actions}>
        <button ref={runRef} type="button" className={`${s.btn} ${s.primary}`} data-dialogue-run data-state={running ? 'running' : confirming ? 'confirm' : 'idle'}
          aria-disabled={running || !!blocked || undefined} title={blocked ?? (above ? `Above this card's ${formatUsd(plan.limit)} limit — the first press shows the price` : 'Speak the line(s) and add an audio version')}
          onClick={(e) => run(e.detail)}>
          {running ? <Loader2 size={13} className={s.spin} aria-hidden /> : <Mic size={13} aria-hidden />}
          {runText}
        </button>
        {confirming && <button type="button" className={s.btn} data-dialogue-cancel onClick={() => { setConfirmAt(null); runRef.current?.focus(); }}>Cancel</button>}
      </div>
      <span role="status" aria-live="polite" className={blocked || node.error ? s.error : s.note}>{blocked ?? node.error ?? (confirming ? `Gemini TTS costs ≈ ${formatUsd(plan.usd)}, above this card's ${formatUsd(plan.limit)} limit — press again to speak, or Cancel.` : '')}</span>
      {fm.kind === 'audio' && typeof fm.url === 'string' && (
        <AudioPlayer src={fm.url} label={front?.label ?? 'speech'} peaks={Array.isArray(fm.peaks) ? (fm.peaks as number[]) : undefined} durationSec={numOf(fm.durationSec)} />
      )}
    </section>
  );
}

export function DialogueCardFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const front = active ?? node.variants[0];
  const m = (front?.meta ?? {}) as Record<string, unknown>;
  if (m.kind !== 'audio' || typeof m.url !== 'string') return null;
  return (
    <div className={s.face} data-dialogue-face={node.id}>
      {front?.text && <div className={s.faceLine}>{front.text.slice(0, 280)}</div>}
      <span className={s.faceMeta}>{front?.label}{m.engine === 'say' ? ' · free local voice' : typeof m.usd === 'number' ? ` · ${formatUsd(m.usd)}` : ''}</span>
      <AudioPlayer src={m.url} label={front?.label ?? 'speech'} compact peaks={Array.isArray(m.peaks) ? (m.peaks as number[]) : undefined} durationSec={numOf(m.durationSec)} />
    </div>
  );
}

registerNodePanel('dialogue-tts', { Panel: DialoguePanel, replaceForm: false, ownsRun: true, Card: DialogueCardFace });
