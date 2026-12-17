// R14 lane VOICE — the Character Bible's voice PARAMETERS + test line + preview (CB-09). Mounted by BIBLE-PANEL inside
// the bible's Voice section, under its sample list + consent (no second sample list here).
//   • Engine: free local voice (macOS `say`, POST /api/voice/preview, $0) or Gemini TTS (POST /api/voice/tts, metered).
//   • Gemini preview is a two-step press: the first shows the price, a SEPARATE deliberate second press spends
//     (`deliberateConfirm`: a double-click never spends, BRK-09); the route re-checks the approved price. The free
//     preview never asks. Unset engine = the one default (`resolveVoiceEngine`, lib/voice/engine.ts) that a wired
//     Dialogue also uses (STW-01).
// Every parameter change is one labelled undo step through the store's `bibleEdit` ("Set <name> voice pace to 160 wpm").
// The rendered preview stays in this panel (a listening aid, not a version). Walk hooks: [data-voice-profile],
// [data-voice-param=<field>], [data-voice-preview] (data-engine, data-state), [data-voice-player], [data-voice-waveform].
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Volume2 } from 'lucide-react';
import { BIBLE_LIMITS, bibleOf, type CharacterBible, type VoiceProfile as VoiceParams } from '@/lib/bible';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { DEFAULT_TTS_MODEL, DEFAULT_TTS_VOICE, GEMINI_TTS_VOICES, estimateTtsUsd, isTtsVoice, ttsStyle, usdPerMinute } from '@/lib/voice/gemini';
import { DEFAULT_WPM, PREVIEW_MAX_CHARS } from '@/lib/voice/say';
import { formatUsd } from '@/lib/usage/pricing';
import { VOICE_ENGINE_LABEL, resolveVoiceEngine, type VoiceEngine } from '@/lib/voice/engine';
import { AudioPlayer } from './AudioPlayer';
import { deliberateConfirm } from './confirmGuard';
import s from './Voice.module.css';

export interface VoiceProfileProps { nodeId: string }

interface SayVoiceRow { name: string; locale: string }
interface Preview { url: string; durationSec: number; peaks?: number[]; voice?: string; engine: 'say' | 'gemini'; usd?: number }
type PreviewState = { kind: 'idle' } | { kind: 'confirm'; usd: number; at: number } | { kind: 'busy' } | { kind: 'error'; message: string };

const DEFAULT_LINE = 'The rain stopped an hour ago, but the city still sounds wet.';
const LANGUAGES = ['en-US', 'en-GB', 'fr-FR', 'de-DE', 'es-ES', 'it-IT', 'pt-BR', 'ja-JP'];
let SAY_VOICES: Promise<SayVoiceRow[]> | null = null;
function loadSayVoices(): Promise<SayVoiceRow[]> {
  SAY_VOICES ??= fetch('/api/voice/preview').then((r) => (r.ok ? r.json() : { voices: [] })).then((d) => d.voices ?? []).catch(() => { SAY_VOICES = null; return []; });
  return SAY_VOICES;
}

/** Pure: one voice field set on a bible (same bible back when unchanged → no undo step). */
export function setVoiceParam<K extends keyof VoiceParams>(bible: CharacterBible, key: K, value: VoiceParams[K] | undefined): CharacterBible {
  if (bible.voice[key] === value) return bible;
  if (value === undefined && !(key in bible.voice)) return bible;
  const voice = { ...bible.voice };
  if (value === undefined) delete voice[key];
  else voice[key] = value;
  return { ...bible, voice };
}

/** Pure: switch engine; a voice of the other engine (Gemini name ↔ macOS name) is dropped in the same step. */
export function setVoiceEngine(bible: CharacterBible, engine: 'say' | 'gemini'): CharacterBible {
  const next = setVoiceParam(bible, 'engine', engine);
  const id = next.voice.voiceId;
  return id && isTtsVoice(id) !== (engine === 'gemini') ? setVoiceParam(next, 'voiceId', undefined) : next;
}

/** History label of a voice change ("Set Mara Voss voice pace to 160 wpm"). */
export function voiceLabel(name: string, field: string, value: string): string {
  return `Set ${name || 'character'} voice ${field}${value ? ` to ${value}` : ''}`;
}

export function VoiceProfile({ nodeId }: VoiceProfileProps) {
  const node = usePipelineStore((st) => st.nodes.find((n) => n.id === nodeId));
  const projectId = usePipelineStore((st) => st.currentProjectId);
  const apiKey = useSettingsStore((st) => st.settings.aiProvider.apiKeys?.GOOGLE_IMAGEN || st.settings.aiProvider.apiKey || '');
  const [sayVoices, setSayVoices] = useState<SayVoiceRow[]>([]);
  const [line, setLine] = useState<string | null>(null);
  const [state, setState] = useState<PreviewState>({ kind: 'idle' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const previewRef = useRef<HTMLButtonElement>(null);

  const bible = node ? bibleOf(node) : null;
  const v = bible?.voice;
  const name = bible?.name || node?.title || 'Character';
  const { engine, from: engineFrom } = resolveVoiceEngine(v?.engine);
  const savedLine = v?.testLine ?? DEFAULT_LINE;
  const testLine = line ?? savedLine;
  const pitch = v?.pitchSt ?? 0;
  const pace = v?.paceWpm ?? DEFAULT_WPM;
  const energy = v?.energy ?? 3;
  const usd = engine === 'gemini' ? estimateTtsUsd(testLine) : 0;
  const tooLong = engine === 'say' && testLine.length > PREVIEW_MAX_CHARS;
  const busy = state.kind === 'busy';
  const lang = (v?.language ?? '').slice(0, 2).toLowerCase();
  const sayList = lang ? sayVoices.filter((x) => x.locale.toLowerCase().startsWith(lang)) : sayVoices;
  const knownVoice = !v?.voiceId || (engine === 'gemini' ? GEMINI_TTS_VOICES.some((g) => g.id === v.voiceId) : sayList.some((x) => x.name === v.voiceId));
  const previewText = busy ? 'Rendering…'
    : engine === 'say' ? 'Preview (free, this Mac)'
      : state.kind === 'confirm' ? `Confirm — spend ≈ ${formatUsd(state.usd)}` : `Preview with Gemini · ≈ ${formatUsd(usd)}`;
  const status = state.kind === 'error' ? state.message
    : state.kind === 'confirm' ? `Gemini TTS costs ≈ ${formatUsd(state.usd)} for this line — press again to speak, or Cancel.`
    : tooLong ? `The free preview speaks up to ${PREVIEW_MAX_CHARS} characters.`
      : preview ? `${preview.engine === 'say' ? 'Free preview' : `Gemini · ${formatUsd(preview.usd ?? 0)}`} · ${preview.voice ?? 'default voice'}` : '';

  const edit = <K extends keyof VoiceParams>(key: K, field: string, value: VoiceParams[K] | undefined, shown: string) => {
    usePipelineStore.getState().bibleEdit(nodeId, voiceLabel(name, field, shown), (b) => setVoiceParam(b, key, value));
    setState({ kind: 'idle' });
  };
  const commitLine = () => {
    if (line !== null && line !== savedLine) edit('testLine', 'test line', line.trim() || undefined, '');
    setLine(null);
  };
  const render = async (detail: number) => {
    if (!v || busy || tooLong || !testLine.trim()) return;
    if (engine === 'gemini' && !apiKey) { setState({ kind: 'error', message: 'Add your Google key in Settings for Gemini voices — or use the free local voice.' }); return; }
    if (engine === 'gemini' && state.kind !== 'confirm') { if (detail <= 1) setState({ kind: 'confirm', usd, at: Date.now() }); return; }
    if (engine === 'gemini' && state.kind === 'confirm' && !deliberateConfirm(detail, state.at)) return;
    setState({ kind: 'busy' });
    const headers = { 'Content-Type': 'application/json', ...(projectId ? { 'x-ars-project': encodeURIComponent(projectId) } : {}) };
    const body = engine === 'gemini'
      ? { text: testLine, voice: isTtsVoice(v.voiceId) ? v.voiceId : DEFAULT_TTS_VOICE, model: DEFAULT_TTS_MODEL, style: ttsStyle(v) || undefined, pitchSt: pitch, label: name, apiKey, approvedUsd: state.kind === 'confirm' ? state.usd : usd }
      : { text: testLine, voice: v.voiceId || undefined, language: v.language, wpm: pace, pitchSt: pitch, label: name };
    try {
      const resp = await fetch(engine === 'gemini' ? '/api/voice/tts' : '/api/voice/preview', { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.url) throw new Error(data.error || `Preview failed (${resp.status}).`);
      setPreview({ url: data.url, durationSec: Number(data.durationSec) || 0, peaks: data.peaks, voice: data.voice, engine, ...(typeof data.usd === 'number' ? { usd: data.usd } : {}) });
      setState({ kind: 'idle' });
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message });
    }
  };
  const onLineKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape' && line !== null) { e.preventDefault(); setLine(null); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitLine(); }
  };

  useEffect(() => {
    let live = true;
    void loadSayVoices().then((list) => { if (live) setSayVoices(list); });
    return () => { live = false; };
  }, []);

  if (!node || !v) return null;
  return (
    <section className={s.profile} data-voice-profile={nodeId} aria-label={`${name} voice profile`}>
      <div className={s.rowInline}>
        <label className={s.row}>
          <span className={s.label}>Engine</span>
          <select className={s.field} value={engine} data-voice-param="engine" data-engine-from={engineFrom}
            title={engineFrom === 'default' ? `Not chosen yet: the ${VOICE_ENGINE_LABEL[engine]} is used here and by every Dialogue wired to this character` : undefined}
            onChange={(e) => {
              const next = e.target.value as VoiceEngine;
              usePipelineStore.getState().bibleEdit(nodeId, voiceLabel(name, 'engine', next === 'say' ? 'free local voice' : 'Gemini TTS'), (b) => setVoiceEngine(b, next));
              setState({ kind: 'idle' });
            }}>
            <option value="say">Free local voice (macOS){engineFrom === 'default' ? ' · default' : ''}</option>
            <option value="gemini">Gemini TTS · {formatUsd(usdPerMinute())}/min</option>
          </select>
        </label>
        <label className={s.row}>
          <span className={s.label}>Voice</span>
          <select className={s.field} value={v.voiceId ?? ''} data-voice-param="voiceId"
            onChange={(e) => edit('voiceId', 'voice', e.target.value || undefined, e.target.value || 'default')}>
            <option value="">{engine === 'gemini' ? `Default (${DEFAULT_TTS_VOICE})` : 'Default for the language'}</option>
            {engine === 'gemini'
              ? GEMINI_TTS_VOICES.map((g) => <option key={g.id} value={g.id}>{g.id} — {g.trait}</option>)
              : sayList.map((x) => <option key={x.name} value={x.name}>{x.name} · {x.locale}</option>)}
            {!knownVoice && <option value={v.voiceId}>{v.voiceId}</option>}
          </select>
        </label>
      </div>
      <div className={s.rowInline}>
        <label className={s.row}>
          <span className={s.label}>Language</span>
          <select className={s.field} value={v.language ?? ''} data-voice-param="language"
            onChange={(e) => edit('language', 'language', e.target.value || undefined, e.target.value)}>
            <option value="">Not set (English)</option>
            {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className={s.row}>
          <span className={s.label}>Energy <span className={s.value}>{energy} / 5</span></span>
          <input type="range" className={s.range} min={BIBLE_LIMITS.energy.min} max={BIBLE_LIMITS.energy.max} step={1} value={energy}
            data-voice-param="energy" aria-valuetext={`${energy} of 5`}
            onChange={(e) => edit('energy', 'energy', Number(e.target.value), `${e.target.value} of 5`)} />
        </label>
      </div>
      <div className={s.rowInline}>
        <label className={s.row}>
          <span className={s.label}>Pitch <span className={s.value}>{pitch > 0 ? '+' : ''}{pitch} st</span></span>
          <input type="range" className={s.range} min={BIBLE_LIMITS.voicePitchSt.min} max={BIBLE_LIMITS.voicePitchSt.max} step={1} value={pitch}
            data-voice-param="pitchSt" aria-valuetext={`${pitch} semitones`}
            onChange={(e) => edit('pitchSt', 'pitch', Number(e.target.value) || undefined, `${e.target.value} semitones`)} />
        </label>
        <label className={s.row}>
          <span className={s.label}>Pace <span className={s.value}>{pace} wpm</span></span>
          <input type="range" className={s.range} min={BIBLE_LIMITS.paceWpm.min} max={BIBLE_LIMITS.paceWpm.max} step={5} value={pace}
            data-voice-param="paceWpm" aria-valuetext={`${pace} words per minute`}
            onChange={(e) => edit('paceWpm', 'pace', Number(e.target.value), `${e.target.value} wpm`)} />
        </label>
      </div>
      <label className={s.row}>
        <span className={s.label}>Test line</span>
        <textarea className={s.field} rows={2} value={testLine} data-voice-param="testLine" maxLength={engine === 'say' ? PREVIEW_MAX_CHARS : 4000}
          onChange={(e) => setLine(e.target.value)} onBlur={commitLine} onKeyDown={onLineKey} />
      </label>
      <div className={s.actions}>
        <button ref={previewRef} type="button" className={`${s.btn} ${s.primary}`} data-voice-preview data-engine={engine} data-state={state.kind}
          aria-disabled={busy || tooLong || !testLine.trim() || undefined}
          title={engine === 'say' ? 'Speak the test line with this Mac\'s voice — free, nothing leaves the computer' : 'Gemini TTS is paid: the first press shows the price, the second speaks'}
          onClick={(e) => void render(e.detail)}>
          {busy ? <Loader2 size={13} className={s.spin} aria-hidden /> : <Volume2 size={13} aria-hidden />}
          {previewText}
        </button>
        {state.kind === 'confirm' && (
          <button type="button" className={s.btn} data-voice-preview-cancel
            onClick={() => { setState({ kind: 'idle' }); previewRef.current?.focus(); }}>Cancel</button>
        )}
      </div>
      <span role="status" aria-live="polite" className={state.kind === 'error' ? s.error : s.note}>{status}</span>
      {preview && <AudioPlayer src={preview.url} label={`${name} test line`} peaks={preview.peaks} durationSec={preview.durationSec} />}
    </section>
  );
}

export default VoiceProfile;
