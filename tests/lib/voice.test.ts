// R14 lane VOICE — pure voice modules, TTS price, Dialogue / VO runner (faked fetch: no paid call), Film multi-audio.
// One real local render at the end (ffmpeg lavfi fixtures, free) proves the soundtrack is muxed at the exact length.
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { checkPreviewBody, defaultSayVoice, mp3Args, parseSayVoices, previewFileName, sayArgs, voiceFilter, voiceSlug } from '@/lib/voice/say';
import { clock, displayPeaks, pcmOf, peaksFromPcm } from '@/lib/voice/peaks';
import {
  checkTtsBody, estimateSeconds, estimateTtsUsd, parseTtsResponse, tokensForSeconds, ttsRequestBody, ttsStyle, usdPerMinute,
} from '@/lib/voice/gemini';
import { TTS_PRICE_CHANGE_AT, costOf, priceOf } from '@/lib/usage/pricing';
import { approveDialogueRun, clearDialogueApprovals, dialoguePlan, runDialogue } from '@/lib/pipeline/runners/dialogueTts';
import { buildFilmRender, checkFilmMixes, type FilmRenderClip } from '@/lib/media/filmRender';
import { isGeneratedName } from '@/lib/storage/generatedFiles';
import { exportRequest, filmMixes } from '@/components/workshop/film/export/filmExport';
import { setVoiceEngine, setVoiceParam, voiceLabel } from '@/components/workshop/voice/VoiceProfile';
import { emptyBible } from '@/lib/bible';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import type { RunContext } from '@/lib/pipeline/runners';

const SAY_OUT = [
  'Samantha            en_US    # Hello! My name is Samantha.',
  'Flo (Français (France)) fr_FR    # Bonjour, je m’appelle Flo.',
  'Daniel              en_GB    # Hello! My name is Daniel.',
].join('\n');
const VOICES = parseSayVoices(SAY_OUT);

describe('free local preview (say + ffmpeg)', () => {
  it('parses voice names with spaces/brackets and picks a default per language', () => {
    expect(VOICES.map((v) => v.name)).toEqual(['Samantha', 'Flo (Français (France))', 'Daniel']);
    expect(defaultSayVoice(VOICES, 'fr-FR')).toBe('Flo (Français (France))');
    expect(defaultSayVoice(VOICES, 'en_GB')).toBe('Daniel');
    expect(defaultSayVoice(VOICES, 'ja')).toBe('Samantha');
  });
  it('name guard: only a listed voice reaches say; long text refused, not cut; pace/pitch clamped', () => {
    expect(checkPreviewBody({ text: 'Hi', voice: '-o /etc/x' }, VOICES)).toMatchObject({ ok: false, status: 400 });
    expect(checkPreviewBody({ text: 'x'.repeat(501), voice: 'Samantha' }, VOICES)).toMatchObject({ ok: false, status: 400 });
    expect(checkPreviewBody({ text: '  ' }, VOICES)).toMatchObject({ ok: false });
    const ok = checkPreviewBody({ text: 'Hello  there', voice: 'Samantha', wpm: 999, pitchSt: -40, label: 'Mara Voss' }, VOICES);
    expect(ok).toEqual({ ok: true, req: { text: 'Hello there', voice: 'Samantha', wpm: 220, pitchSt: -12, label: 'Mara Voss' } });
  });
  it('say reads the text from a file; ffmpeg pitch-shifts with tempo kept and normalises to −16 LUFS', () => {
    expect(sayArgs({ voice: 'Samantha', wpm: 160 }, '/t/line.txt', '/t/o.aiff')).toEqual(['-v', 'Samantha', '-r', '160', '-f', '/t/line.txt', '-o', '/t/o.aiff']);
    expect(voiceFilter(0)).toBe('loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100');
    expect(voiceFilter(12, 22050)).toBe('asetrate=44100,aresample=22050,atempo=0.500000,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100');
    expect(mp3Args('a.aiff', 'b.mp3').slice(-6)).toEqual(['-ac', '1', '-c:a', 'libmp3lame', '-b:a', '128k', 'b.mp3'].slice(-6));
  });
  it('file names are stable, slugged and valid /generated names', () => {
    const req = { text: 'Hi', voice: 'Samantha', wpm: 175, pitchSt: 0, label: 'Mära Vöss!' };
    expect(previewFileName(req)).toBe(previewFileName({ ...req }));
    expect(previewFileName(req)).toMatch(/^voice-mara-voss-[a-z0-9]+\.mp3$/);
    expect(isGeneratedName(previewFileName(req))).toBe(true);
    expect(voiceSlug('')).toBe('voice');
  });
});

describe('waveform peaks', () => {
  it('s16le → 64 peaks 0..1; silence stays visible; clock format', () => {
    const pcm = new Int16Array(6400);
    for (let i = 0; i < pcm.length; i++) pcm[i] = i < 3200 ? 16384 : 0;
    const peaks = peaksFromPcm(pcm);
    expect(peaks).toHaveLength(64);
    expect(peaks[0]).toBe(0.5);
    expect(peaks[63]).toBe(0);
    expect(displayPeaks(peaks)[0]).toBe(1);
    expect(displayPeaks(peaks)[63]).toBe(0.04);
    expect(Array.from(pcmOf(new Uint8Array([0x00, 0x80, 0xff, 0x7f])))).toEqual([-32768, 32767]);
    expect(clock(3.2)).toBe('0:03');
    expect(clock(3725)).toBe('1:02:05');
  });
});

describe('Gemini TTS (pure — never called)', () => {
  it('refuses cloning ids and unknown voices; documented Interactions body', () => {
    expect(checkTtsBody({ text: 'Hi', voice: 'voicekey_abc' })).toMatchObject({ ok: false });
    expect(checkTtsBody({ text: 'Hi', voice: 'Nobody' })).toMatchObject({ ok: false });
    const c = checkTtsBody({ text: 'Hi', voice: 'Kore', style: 'warm', pitchSt: 3 });
    expect(c.ok && ttsRequestBody(c.req)).toEqual({
      model: 'gemini-3.8-flash-tts',
      input: [{ type: 'user_input', content: [{ type: 'text', text: 'Hi', annotations: [{ type: 'speech_metadata', style: 'warm' }] }] }],
      response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: 'Kore' }] },
    });
  });
  it('parses the audio block + audio tokens; estimates when usage is missing', () => {
    const a = parseTtsResponse({ steps: [{ content: [{ type: 'audio', data: 'AAA', mime_type: 'audio/wav' }] }], usage: { total_input_tokens: 10, output_tokens_by_modality: [{ modality: 'audio', tokens: 75 }] } });
    expect(a).toMatchObject({ data: 'AAA', mimeType: 'audio/wav', estimated: false, tokens: { input: 10, outputAudio: 75 } });
    expect(parseTtsResponse({ output_audio: { data: 'B' } })).toMatchObject({ estimated: true });
    expect(parseTtsResponse({ steps: [] })).toBeNull();
    expect(tokensForSeconds('abcd', 3)).toMatchObject({ input: 1, outputAudio: 75 });
  });
  it('price: $0.0135 per spoken minute now, doubled from 2027-01-01 (pricing.ts next row)', () => {
    const now = Date.UTC(2026, 11, 17);
    expect(usdPerMinute('gemini-3.8-flash-tts', now)).toBeCloseTo(0.0135, 6);
    expect(usdPerMinute('gemini-3.8-flash-tts', TTS_PRICE_CHANGE_AT)).toBeCloseTo(0.027, 6);
    expect(usdPerMinute('gemini-3.8-flash-lite-tts', now)).toBeCloseTo(0.009, 6);
    expect(priceOf('gemini-3.8-flash-tts', TTS_PRICE_CHANGE_AT)?.next).toBeUndefined();
    expect(costOf('gemini-3.8-flash-tts', { input: 0, outputText: 0, outputImage: 0, thoughts: 0, outputAudio: 1500 }, { at: now })).toBeCloseTo(0.0135, 7);
    const line = 'x'.repeat(150); // 10 s
    expect(estimateSeconds(line)).toBe(10);
    expect(estimateTtsUsd(line, undefined, now)).toBeCloseTo(0.00225 + (38 * 0.5) / 1e6, 7);
  });
  it('style words: neutral values left out', () => {
    expect(ttsStyle({})).toBe('');
    expect(ttsStyle({ energy: 4, accent: 'Irish', accentStrength: 1 }, { emotion: 'tender', pace: 'very-slow' })).toBe('tender, energetic, very slow pace, light Irish accent');
  });
});

// ── Dialogue / VO runner ───────────────────────────────────────────────────
const dialogue = (params: Record<string, unknown>): PipelineNode => ({
  id: 'dlg', type: 'dialogue-tts', title: 'Dialogue / VO', params, variants: [], status: 'idle', stage: 'audio',
} as unknown as PipelineNode);
const character = (): PipelineNode => {
  const bible = { ...emptyBible(), name: 'Mara Voss', voice: { samples: [], engine: 'gemini' as const, voiceId: 'Sulafat', paceWpm: 120, pitchSt: -2 } };
  return { id: 'chr', type: 'character-profile', title: 'Mara', params: { bible }, variants: [], status: 'idle', stage: 'story' } as unknown as PipelineNode;
};

function fakeCtx(node: PipelineNode, apiKey = 'k') {
  const versions: any[] = [];
  const ctx = {
    node, apiKey, pictures: [], texts: {}, inputs: [], progress: () => {}, stopped: () => false,
    addVersion: (v: any) => { versions.push(v); return v; },
  } as unknown as RunContext;
  return { ctx, versions };
}
function fakeFetch(answer: Record<string, unknown>, status = 200) {
  const calls: { url: string; body: any }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(answer), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('Dialogue / VO produces real audio (faked routes)', () => {
  afterEach(() => clearDialogueApprovals());
  it('plan: the wired bible voice is used; card choices win; empty text blocks', () => {
    const p = dialoguePlan(dialogue({ text: 'Hello.' }), { character: character() });
    expect(p).toMatchObject({ engine: 'gemini', voice: 'Sulafat', wpm: 120, pitchSt: -2, speaker: 'Mara Voss' });
    expect(p.style).toBe('slow pace');
    expect(dialoguePlan(dialogue({ text: 'Hi', engine: 'say', voiceId: 'Daniel' }), { character: character() })).toMatchObject({ engine: 'say', voice: 'Daniel', usd: 0 });
    expect(dialoguePlan(dialogue({})).blocker).toMatch(/Write the line/);
    expect(dialoguePlan(dialogue({ text: 'x'.repeat(501), engine: 'say' })).blocker).toMatch(/up to 500/);
  });
  it('free local voice → /api/voice/preview → AUDIO version (meta.kind audio, url, peaks)', async () => {
    const { impl, calls } = fakeFetch({ url: '/generated/voice-x.mp3', name: 'voice-x.mp3', durationSec: 2.5, peaks: [0.1, 0.9], voice: 'Samantha' });
    const { ctx, versions } = fakeCtx(dialogue({ text: 'Hello there.', engine: 'say' }), '');
    await runDialogue(ctx, impl);
    expect(calls.map((c) => c.url)).toEqual(['/api/voice/preview']);
    expect(calls[0].body).not.toHaveProperty('apiKey');
    expect(versions[0]).toMatchObject({ text: 'Hello there.', label: 'Samantha · 0:03', meta: { kind: 'audio', url: '/generated/voice-x.mp3', engine: 'say', durationSec: 2.5, peaks: [0.1, 0.9] } });
  });
  it('spend guard: Gemini above the card limit stops BEFORE any call; approval lets it through and records usd', async () => {
    const node = dialogue({ text: 'x'.repeat(3000), confirmAbove: 0.001, engine: 'gemini' });
    const plan = dialoguePlan(node);
    expect(plan.usd).toBeGreaterThan(0.001);
    const refused = fakeFetch({});
    await expect(runDialogue(fakeCtx(node).ctx, refused.impl)).rejects.toThrow(/Nothing was spent/);
    expect(refused.calls).toHaveLength(0);
    const ok = fakeFetch({ url: '/generated/voice-tts-y.mp3', name: 'voice-tts-y.mp3', durationSec: 200, voice: 'Kore', model: 'gemini-3.8-flash-tts', usd: 0.045 });
    approveDialogueRun(node.id, plan.usd);
    const { ctx, versions } = fakeCtx(node);
    await runDialogue(ctx, ok.impl);
    expect(ok.calls[0].url).toBe('/api/voice/tts');
    expect(ok.calls[0].body).toMatchObject({ voice: 'Kore', model: 'gemini-3.8-flash-tts', apiKey: 'k' });
    expect(versions[0].meta).toMatchObject({ kind: 'audio', engine: 'gemini', usd: 0.045, model: 'gemini-3.8-flash-tts' });
  });
  it('Gemini without a key refuses with no call; a route error surfaces', async () => {
    const f = fakeFetch({});
    await expect(runDialogue(fakeCtx(dialogue({ text: 'Hi', engine: 'gemini' }), '').ctx, f.impl)).rejects.toThrow(/Google key/);
    expect(f.calls).toHaveLength(0);
    const bad = fakeFetch({ error: 'Gemini TTS sent back no audio.' }, 502);
    await expect(runDialogue(fakeCtx(dialogue({ text: 'Hi', engine: 'gemini' })).ctx, bad.impl)).rejects.toThrow(/no audio/);
  });
});

describe('voice profile edits', () => {
  it('same bible back when unchanged; labels say what changed', () => {
    const b = emptyBible();
    expect(setVoiceParam(b, 'paceWpm', undefined)).toBe(b);
    const c = setVoiceParam(b, 'paceWpm', 160);
    expect(c.voice.paceWpm).toBe(160);
    expect(setVoiceParam(c, 'paceWpm', 160)).toBe(c);
    expect(setVoiceParam(c, 'paceWpm', undefined).voice).not.toHaveProperty('paceWpm');
    expect(voiceLabel('Mara Voss', 'pace', '160 wpm')).toBe('Set Mara Voss voice pace to 160 wpm');
    // Engine switch drops a voice of the other engine in the same step (walk found Daniel sent to Gemini).
    const daniel = setVoiceParam(b, 'voiceId', 'Daniel');
    expect(setVoiceEngine(daniel, 'gemini').voice).toMatchObject({ engine: 'gemini' });
    expect(setVoiceEngine(daniel, 'gemini').voice).not.toHaveProperty('voiceId');
    expect(setVoiceEngine(setVoiceParam(b, 'voiceId', 'Kore'), 'gemini').voice.voiceId).toBe('Kore');
    expect(setVoiceEngine(setVoiceParam(b, 'voiceId', 'Kore'), 'say').voice).not.toHaveProperty('voiceId');
  });
});

// ── Film multi-audio ──────────────────────────────────────────────────────
const audioVersion = (id: string, url: string, name: string) => ({ id, label: name, createdAt: 0, layers: [], meta: { kind: 'audio', url, name } });
describe('Film mix input takes several wires and the export mixes them', () => {
  it('the mix port is multi', () => {
    expect(PIPELINE_NODE_DEFS.film.inputs.find((p) => p.id === 'mix')).toMatchObject({ type: 'audio', multi: true });
  });
  it('filmMixes: Import = every audio file, Dialogue = front version, deduped, wire order', () => {
    const imp = { id: 'imp', type: 'import', title: 'Music', params: {}, variants: [audioVersion('a', '/generated/imp-1-a.wav', 'a.wav'), audioVersion('b', '/generated/imp-2-b.mp3', 'b.mp3')] };
    const dlg = { id: 'dlg', type: 'dialogue-tts', title: 'Line 1', params: {}, activeVariantId: 'v2', variants: [audioVersion('v1', '/generated/voice-1.mp3', 'old'), audioVersion('v2', '/generated/voice-2.mp3', 'Kore · 0:02')] };
    const nodes = [imp, dlg] as unknown as PipelineNode[];
    const edges = [
      { id: 'e1', from: 'dlg', fromPort: 'audio', to: 'film', toPort: 'mix', type: 'audio' },
      { id: 'e2', from: 'imp', fromPort: 'out', to: 'film', toPort: 'mix', type: 'audio' },
      { id: 'e3', from: 'imp', fromPort: 'out', to: 'other', toPort: 'mix', type: 'audio' },
    ] as PipelineEdge[];
    expect(filmMixes('film', nodes, edges)).toEqual([
      { src: '/generated/voice-2.mp3', label: 'Line 1 · Kore · 0:02', role: 'line' },
      { src: '/generated/imp-1-a.wav', label: 'a.wav', role: 'bed' },
      { src: '/generated/imp-2-b.mp3', label: 'b.mp3', role: 'bed' },
    ]);
    const layout = { fps: 24, clips: [], blocks: [], totalF: 0, totalSec: 0 } as any;
    expect(exportRequest('T', layout, undefined, []).body).not.toHaveProperty('mixes');
    expect(exportRequest('T', layout, undefined, filmMixes('film', nodes, edges)).body.mixes).toHaveLength(3);
  });
  it('checkFilmMixes: mixes[] or legacy mix; audio files only; ≤ 8; gain range', () => {
    expect(checkFilmMixes({ mixes: [{ src: '/generated/a.wav', gainDb: -6, label: 'A' }] }, isGeneratedName)).toEqual({ ok: true, tracks: [{ name: 'a.wav', gainDb: -6, label: 'A' }] });
    // R14 FIX STW-05: the legacy single `mix` stays the R13 path (route → audioPath), any library file.
    expect(checkFilmMixes({ mix: '/generated/a.mp3' }, isGeneratedName)).toEqual({ ok: true, tracks: [], legacy: 'a.mp3' });
    expect(checkFilmMixes({ mix: '/generated/clip.mp4' }, isGeneratedName)).toEqual({ ok: true, tracks: [], legacy: 'clip.mp4' });
    expect(checkFilmMixes({ mixes: [{ src: '/generated/a.png' }] }, isGeneratedName)).toMatchObject({ ok: false });
    expect(checkFilmMixes({ mixes: [{ src: '/etc/passwd.wav' }] }, isGeneratedName)).toMatchObject({ ok: false });
    expect(checkFilmMixes({ mixes: Array.from({ length: 9 }, () => ({ src: '/generated/a.wav' })) }, isGeneratedName)).toMatchObject({ ok: false });
    expect(checkFilmMixes({ mixes: [{ src: '/generated/a.wav', gainDb: 90 }] }, isGeneratedName)).toMatchObject({ ok: false });
    expect(checkFilmMixes({}, isGeneratedName)).toEqual({ ok: true, tracks: [] });
  });
  it('plan: 2 tracks → amix (no auto-attenuation) + loudnorm −16 + exact length; legacy audioPath unchanged', () => {
    const clip: FilmRenderClip = { src: '/generated/a.png', path: '/abs/a.png', kind: 'image', sec: 2, label: 'a' };
    const p = buildFilmRender({ clips: [clip], size: { width: 64, height: 64 }, fps: 24, outPath: '/o.mp4', audioTracks: [{ path: '/v.mp3' }, { path: '/m.wav', gainDb: -9 }] });
    expect(p.args.filter((_, i) => p.args[i - 1] === '-i')).toEqual(['/abs/a.png', '/v.mp3', '/m.wav']);
    expect(p.filtergraph).toContain('[2:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-9dB[a1]');
    expect(p.filtergraph).toContain('[a0][a1]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0,loudnorm=I=-16');
    expect(p.filtergraph).toMatch(/aresample=48000,apad,atrim=end=2(\.0+)?,asetpts=PTS-STARTPTS\[aout\]$/);
    expect(p.args.join(' ')).toContain('-map [aout] -c:a aac');
    const legacy = buildFilmRender({ clips: [clip], size: { width: 64, height: 64 }, fps: 24, outPath: '/o.mp4', audioPath: '/s.mp3' });
    expect(legacy.filtergraph).toMatch(/\[1:a:0\]apad,atrim=end=[\d.]+,asetpts=PTS-STARTPTS\[aout\]$/);
  });
  it('real local render (ffmpeg, free): 2 s still + 2 sine tracks → one AAC stream of the film length', () => {
    let ffmpeg = 'ffmpeg';
    try { execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' }); } catch { return; }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-mix-'));
    try {
      const png = path.join(dir, 'a.png'); const a = path.join(dir, 'a.wav'); const b = path.join(dir, 'b.wav'); const out = path.join(dir, 'f.mp4');
      execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', png]);
      execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=1', a]);
      execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=660:d=3', b]);
      const plan = buildFilmRender({ clips: [{ src: '/generated/a.png', path: png, kind: 'image', sec: 2 }], size: { width: 64, height: 64 }, fps: 24, outPath: out, audioTracks: [{ path: a }, { path: b, gainDb: -6 }] });
      execFileSync(ffmpeg, ['-v', 'error', ...plan.args]);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', out]).toString());
      const audio = probe.streams.filter((st: any) => st.codec_type === 'audio');
      expect(audio).toHaveLength(1);
      expect(audio[0].codec_name).toBe('aac');
      expect(Math.abs(Number(audio[0].duration) - 2)).toBeLessThan(0.1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
