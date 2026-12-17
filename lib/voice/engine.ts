// R14 FIX (lane VOICE, STW-01) — the ONE voice-engine default. Pure, client-safe.
// Every surface that speaks (bible Voice profile, Dialogue / VO plan + runner, quotes) resolves its engine here, so the
// engine a Character shows is the engine a wired Dialogue spends with. Default = the FREE local voice: a paid Gemini
// call only ever happens after someone picked Gemini (decision §8.1 names Gemini as the metered provider, CB-09 makes
// the free preview the default press).

export type VoiceEngine = 'say' | 'gemini';

export const DEFAULT_VOICE_ENGINE: VoiceEngine = 'say';

export const VOICE_ENGINE_LABEL: Record<VoiceEngine, string> = { say: 'free local voice', gemini: 'Gemini TTS' };

export const isVoiceEngine = (v: unknown): v is VoiceEngine => v === 'say' || v === 'gemini';

/** Where the engine came from: the card's own choice, the wired Character's voice profile, or the default. */
export type VoiceEngineSource = 'card' | 'character' | 'default';

/** First set engine of (card, character profile), else the default. */
export function resolveVoiceEngine(card?: unknown, profile?: unknown): { engine: VoiceEngine; from: VoiceEngineSource } {
  if (isVoiceEngine(card)) return { engine: card, from: 'card' };
  if (isVoiceEngine(profile)) return { engine: profile, from: 'character' };
  return { engine: DEFAULT_VOICE_ENGINE, from: 'default' };
}
