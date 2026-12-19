// R14 FIX lane VOICE — regression tests for the verified voice / TTS / Film-audio findings.
// No paid call anywhere: Gemini is a mocked global fetch; ffmpeg renders are local and free (lavfi fixtures in a tmp dir).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import type { NextApiRequest, NextApiResponse } from 'next';

const order: string[] = [];
vi.mock('@/lib/auth/requestAuth', () => ({
  withPrincipal: (handler: (req: unknown, res: unknown, p: unknown) => unknown) =>
    (req: unknown, res: unknown) => handler(req, res, { kind: 'local' }),
}));
vi.mock('@/lib/usage/ledger', () => ({ recordUsage: vi.fn(async () => { order.push('record'); return null; }) }));

import ttsHandler from '@/pages/api/voice/tts';
import videoHandler from '@/pages/api/video/create';
import { recordUsage } from '@/lib/usage/ledger';
import { DEFAULT_VOICE_ENGINE, resolveVoiceEngine } from '@/lib/voice/engine';
import { answerSeconds, checkTtsApproval, estimateTtsUsd } from '@/lib/voice/gemini';
import { clearDialogueApprovals, dialoguePlan, runDialogue } from '@/lib/pipeline/runners/dialogueTts';
import { FILM_BED_UNDER_DB, buildFilmRender, checkFilmMixes, placeFilmAudio } from '@/lib/media/filmRender';
import { isGeneratedName } from '@/lib/storage/generatedFiles';
import { exportRequest, filmAudioPlan } from '@/components/workshop/film/export/filmExport';
import { deliberateConfirm, CONFIRM_ARM_MS } from '@/components/workshop/voice/confirmGuard';
import { summarize } from '@/lib/usage/summary';
import { emptyBible } from '@/lib/bible';
import type { RunContext } from '@/lib/pipeline/runners';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';

const REPO = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

function hasFfmpeg(): boolean {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
const FF = hasFfmpeg();

function fakeRes() {
  const out: { status: number; payload: any } = { status: 0, payload: undefined };
  const res = {
    setHeader: () => undefined,
    status: (code: number) => { out.status = code; return { json: (b: unknown) => { out.payload = b; } }; },
  } as unknown as NextApiResponse;
  return { res, out };
}
const req = (body: unknown) => ({ method: 'POST', body, headers: {}, socket: {} }) as unknown as NextApiRequest;

/** Mean volume (dB) of `file` between `from` and `to` seconds. */
function meanDb(file: string, from: number, to: number): number {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-ss', String(from), '-t', String(to - from), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(String(r.stderr));
  return m ? (m[1] === '-inf' ? -200 : Number(m[1])) : -200;   // no audio frames in the window = silence
}

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; vi.restoreAllMocks(); order.length = 0; clearDialogueApprovals(); });

// ── STW-01 one engine default ───────────────────────────────────────────────
describe('STW-01 · one voice-engine default for the bible profile and the Dialogue it feeds', () => {
  const character = (voice: Record<string, unknown>) => ({
    id: 'chr', type: 'character-profile', title: 'Ada', params: { bible: { ...emptyBible(), name: 'Ada Quill', voice: { samples: [], ...voice } } }, variants: [],
  }) as unknown as PipelineNode;

  it('a fresh bible (engine unset) speaks with the SAME engine in the profile and in a wired Dialogue — the free one', () => {
    const profileEngine = resolveVoiceEngine(undefined).engine;          // what VoiceProfile shows
    const plan = dialoguePlan({ id: 'd', params: { text: 'Hello there.' } }, { character: character({}) });
    expect(DEFAULT_VOICE_ENGINE).toBe('say');
    expect(plan.engine).toBe(profileEngine);
    expect(plan).toMatchObject({ engine: 'say', engineFrom: 'default', usd: 0 });
  });
  it('the profile engine and the card choice still win, and the source is reported', () => {
    expect(dialoguePlan({ id: 'd', params: { text: 'Hi' } }, { character: character({ engine: 'gemini' }) })).toMatchObject({ engine: 'gemini', engineFrom: 'character' });
    expect(dialoguePlan({ id: 'd', params: { text: 'Hi', engine: 'gemini' } }, { character: character({}) })).toMatchObject({ engine: 'gemini', engineFrom: 'card' });
  });
  it('ADVOCATE-19: a Gemini run for a character whose own voice is a local one names the stand-in', () => {
    const p = dialoguePlan({ id: 'd', params: { text: 'Hi', engine: 'gemini' } }, { character: character({ engine: 'say', voiceId: 'Daniel' }) });
    expect(p).toMatchObject({ voice: 'Kore', profileVoiceUnused: 'Daniel' });
  });
  it('source gate: no surface keeps its own literal engine default', () => {
    expect(read('components/workshop/voice/VoiceProfile.tsx')).not.toMatch(/engine \?\? '(say|gemini)'/);
    expect(read('lib/pipeline/runners/dialogueTts.ts')).not.toMatch(/engine \?\? '(say|gemini)'/);
    expect(read('components/workshop/voice/VoiceProfile.tsx')).toContain('resolveVoiceEngine(');
  });
});

// ── STW-06 / STW-07 TTS route ───────────────────────────────────────────────
describe('/api/voice/tts · spend recorded before disk (STW-06) and checked server-side (STW-07)', () => {
  const pcm = Buffer.alloc(48000 * 2).toString('base64');     // 2 s of 24 kHz 16-bit mono silence
  const gemini = () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return { ok: true, status: 200, json: async () => ({ steps: [{ content: [{ type: 'audio', data: pcm, mime_type: 'audio/L16;rate=24000' }] }] }) } as Response;
    }) as unknown as typeof fetch;
    return () => calls;
  };
  const text = 'The rain stopped an hour ago.';

  it('no approvedUsd / too low → 402 and Google is never called', async () => {
    const calls = gemini();
    const a = fakeRes();
    await ttsHandler(req({ text, apiKey: 'k' }), a.res);
    expect(a.out.status).toBe(402);
    expect(a.out.payload.code).toBe('not-approved');
    const b = fakeRes();
    await ttsHandler(req({ text, apiKey: 'k', approvedUsd: estimateTtsUsd(text) / 2 }), b.res);
    expect(b.out.status).toBe(402);
    expect(calls()).toBe(0);
    expect(checkTtsApproval(1, 0.6)).toMatchObject({ ok: false });            // per-call ceiling
  });
  it('a paid answer is recorded BEFORE mkdir/writeFile, even when the disk write fails', async () => {
    const calls = gemini();
    vi.spyOn(fsp, 'mkdir').mockImplementation(async (p: any) => {
      order.push('mkdir');
      if (String(p).includes('ars-tts-')) throw new Error('ENOSPC: no space left on device');
      return undefined;
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = fakeRes();
    await ttsHandler(req({ text, apiKey: 'k', approvedUsd: estimateTtsUsd(text) }), r.res);
    expect(calls()).toBe(1);
    expect(r.out.status).toBe(500);
    expect(recordUsage).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['record', 'mkdir']);
    expect((recordUsage as any).mock.calls[0][0].tokens.outputAudio).toBe(50);   // 2 s × 25 tok/s from the bytes
  });
  it('answerSeconds reads PCM and WAV lengths without the disk', () => {
    expect(answerSeconds('audio/L16;rate=24000', pcm)).toBeCloseTo(2, 5);
    const wav = Buffer.alloc(44 + 24000 * 2);
    wav.write('RIFF', 0); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt32LE(48000, 28);
    wav.write('data', 36); wav.writeUInt32LE(48000, 40);
    expect(answerSeconds('audio/wav', wav.toString('base64'))).toBeCloseTo(1, 5);
  });
  it('the Dialogue runner sends the approved price with every Gemini call', async () => {
    const calls: any[] = [];
    const impl = (async (_u: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ url: '/generated/voice-tts-x.mp3', durationSec: 1 }), { status: 200 });
    }) as unknown as typeof fetch;
    const ctx = { node: { id: 'dlg', type: 'dialogue-tts', title: 'D', params: { text, engine: 'gemini' }, variants: [] }, apiKey: 'k', pictures: [], texts: {}, inputs: [], progress: () => {}, stopped: () => false, addVersion: () => undefined } as unknown as RunContext;
    await runDialogue(ctx, impl);
    expect(calls[0].approvedUsd).toBeGreaterThanOrEqual(estimateTtsUsd(text));
  });
});

// ── STW-08 spend summary ────────────────────────────────────────────────────
describe('STW-08 · spend summary sums TTS audio tokens', () => {
  it('totalTokens and the model row include outputAudio', () => {
    const at = Date.now();
    const s = summarize([{ at, model: 'gemini-3.8-flash-tts', provider: 'google', feature: 'voice-tts', tokens: { input: 10, outputText: 0, outputImage: 0, thoughts: 0, outputAudio: 75 }, images: 0, cost: 0.001 } as any], null, at + 1);
    expect(s.totalTokens).toBe(85);
    expect(s.byModel[0]).toMatchObject({ outputAudio: 75, totalTokens: 85 });
  });
});

// ── BRK-09 / A11Y-08 confirms ───────────────────────────────────────────────
describe('BRK-09 · a double-click never passes a two-press spend confirm', () => {
  it('2nd click of a double-click and presses inside the arm delay are ignored', () => {
    const at = 1000;
    expect(deliberateConfirm(2, at, at + 5000)).toBe(false);
    expect(deliberateConfirm(1, at, at + 120)).toBe(false);
    expect(deliberateConfirm(1, at, at + CONFIRM_ARM_MS)).toBe(true);
    expect(deliberateConfirm(0, at, at + CONFIRM_ARM_MS)).toBe(true);   // keyboard Enter after the delay
  });
  it('both voice confirms use the guard, put the price in the status line and give focus back on Cancel', () => {
    // R19 SPEND (P1): the Dialogue panel's own Run + confirm are gone ("Run this card" = the toolbar confirm, which has
    // the same deliberate-press guard); only the voice preview in VoiceProfile keeps a panel confirm.
    const dlg = read('components/workshop/voice/DialoguePanel.tsx');
    expect(dlg).not.toMatch(/runNode\(|approveDialogueRun\(/);
    expect(dlg).toMatch(/<RunThisCardButton nodeId=\{node\.id\} apiKey=\{apiKey\} \/>/);
    for (const f of ['components/workshop/voice/VoiceProfile.tsx']) {
      const src = read(f);
      expect(src).toContain('deliberateConfirm(');
      expect(src).toMatch(/Ref\.current\?\.focus\(\)/);
      expect(src).toMatch(/costs ≈ \$\{formatUsd/);
    }
  });
});

// ── A11Y-04 contrast ────────────────────────────────────────────────────────
describe('A11Y-04 · white text on the voice primary buttons ≥ 4.5:1', () => {
  it('both gradient stops pass', () => {
    const css = read('components/workshop/voice/Voice.module.css');
    const stops = /\.primary\s*\{[^}]*linear-gradient\([^,]+,\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(css)!.slice(1);
    const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const h of stops) expect(1.05 / (lum(h) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

// ── BRK-11 / BRK-12 / ADVOCATE-22 / STW-05 Film audio ───────────────────────
const audioV = (id: string, url: string, durationSec: number) => ({ id, label: id, createdAt: 0, layers: [], meta: { kind: 'audio', url, name: `${id}.wav`, durationSec } });
describe('Film audio · lines in order, music under (BRK-11)', () => {
  it('placeFilmAudio: lines one after another (+0.3 s), beds from 0 s / their own start', () => {
    expect(placeFilmAudio([{ role: 'line', durationSec: 1 }, { role: 'bed', durationSec: 9 }, { role: 'line', durationSec: 2 }, { role: 'line', durationSec: 1 }]))
      .toEqual([0, 0, 1.3, 3.6]);
    expect(placeFilmAudio([{ role: 'line', durationSec: 1, startSec: 2 }, { role: 'line', durationSec: 1 }, { role: 'bed', startSec: 4 }])).toEqual([2, 3.3, 4]);
  });
  it('plan: lines get adelay, the bed is lowered under them', () => {
    const p = buildFilmRender({
      clips: [{ src: '/generated/a.png', path: '/a.png', kind: 'image', sec: 5 }], size: { width: 64, height: 64 }, fps: 24, outPath: '/o.mp4',
      audioTracks: [{ path: '/l1.mp3', role: 'line', durationSec: 1 }, { path: '/l2.mp3', role: 'line', durationSec: 1 }, { path: '/m.mp3', role: 'bed' }],
    });
    expect(p.audioStarts).toEqual([0, 1.3, 0]);
    expect(p.filtergraph).toContain('[2:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=1300:all=1[a1]');
    expect(p.filtergraph).toContain(`[3:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${FILM_BED_UNDER_DB}dB[a2]`);
  });
  it('client: Dialogue = line, Import = bed; > 8 tracks → first 8 sent + the rest named (BRK-12)', () => {
    const imp = { id: 'imp', type: 'import', title: 'Takes', params: {}, variants: Array.from({ length: 9 }, (_, i) => audioV(`t${i}`, `/generated/imp-${i}-t.wav`, 1)) };
    const dlg = { id: 'dlg', type: 'dialogue-tts', title: 'Line', params: {}, variants: [audioV('v', '/generated/voice-1.mp3', 2)] };
    const nodes = [dlg, imp] as unknown as PipelineNode[];
    const edges = [
      { id: 'e1', from: 'dlg', fromPort: 'audio', to: 'film', toPort: 'mix', type: 'audio' },
      { id: 'e2', from: 'imp', fromPort: 'out', to: 'film', toPort: 'mix', type: 'audio' },
    ] as PipelineEdge[];
    const plan = filmAudioPlan('film', nodes, edges);
    expect(plan.mixes).toHaveLength(8);
    expect(plan.mixes[0]).toMatchObject({ role: 'line' });
    expect(plan.mixes[1]).toMatchObject({ role: 'bed' });
    expect(plan.dropped).toEqual(['t7.wav', 't8.wav']);
    const layout = { fps: 24, clips: [], blocks: [], totalF: 0, totalSec: 0 } as any;
    expect(checkFilmMixes(exportRequest('T', layout, undefined, plan.mixes).body, isGeneratedName)).toMatchObject({ ok: true });
  });
});

describe('Film export · real local renders through /api/video/create (free ffmpeg)', () => {
  let dir = '';
  beforeAll(() => {
    if (!FF) return;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r14fix-voice-'));
    process.env.ARS_GENERATED_DIR = dir;
    const ff = (...a: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
    ff('-f', 'lavfi', '-i', 'color=c=blue:s=64x64', '-frames:v', '1', path.join(dir, 'still.png'));
    for (const [n, f] of [['l1', 300], ['l2', 500], ['l3', 700]] as const) ff('-f', 'lavfi', '-i', `sine=f=${f}:d=1`, path.join(dir, `${n}.wav`));
    ff('-f', 'lavfi', '-i', 'sine=f=440:d=11.7', path.join(dir, 'long.wav'));
    ff('-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=2', '-af', 'volume=0.05', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(dir, 'clip.mp4'));
  });
  const film = async (body: Record<string, unknown>) => {
    const r = fakeRes();
    await videoHandler(req({ clips: [{ src: '/generated/still.png', kind: 'image', sec: 4 }], fps: 24, size: { width: 64, height: 64 }, name: 'fix voice', ...body }), r.res);
    return r.out;
  };

  it('BRK-11: three 1 s lines no longer talk at once — each plays in its own slot, gaps are silent', async () => {
    if (!FF) return;
    const out = await film({ mixes: ['l1', 'l2', 'l3'].map((n) => ({ src: `/generated/${n}.wav`, role: 'line', label: n })) });
    expect(out.status).toBe(200);
    const f = path.join(dir, out.payload.name);
    expect(out.payload.audioSec).toBeCloseTo(3.6, 1);
    expect(meanDb(f, 1.05, 1.25)).toBeLessThan(-60);     // gap after line 1 (before the fix: 1.5-2.5 s was silent)
    expect(meanDb(f, 1.45, 2.15)).toBeGreaterThan(-40);  // line 2 plays in its own slot
    expect(meanDb(f, 2.75, 3.45)).toBeGreaterThan(-40);  // line 3
  }, 60_000);

  it('ADVOCATE-22: an 11.7 s voice on a 4 s film reports the cut; holdForAudio keeps it whole', async () => {
    if (!FF) return;
    const cut = await film({ mixes: [{ src: '/generated/long.wav', role: 'line' }] });
    expect(cut.status).toBe(200);
    expect(cut.payload.audioCutSec).toBeCloseTo(7.7, 1);
    const held = await film({ mixes: [{ src: '/generated/long.wav', role: 'line' }], holdForAudio: true });
    expect(held.status).toBe(200);
    expect(held.payload.audioCutSec).toBe(0);
    expect(held.payload.probedSec).toBeGreaterThan(11.6);
    expect(held.payload.heldSec).toBeGreaterThan(7.6);
  }, 60_000);

  it('STW-05: the legacy single `mix` keeps R13 — a .mp4 soundtrack is accepted and its level is NOT loudnorm-ed', async () => {
    if (!FF) return;
    const out = await film({ mix: '/generated/clip.mp4' });
    expect(out.status).toBe(200);
    const f = path.join(dir, out.payload.name);
    const src = meanDb(path.join(dir, 'clip.mp4'), 0.2, 1.8);
    expect(Math.abs(meanDb(f, 0.2, 1.8) - src)).toBeLessThan(1.5);   // loudnorm to −16 LUFS would lift it ~10 dB
    expect(out.payload).not.toHaveProperty('audioCutSec');
  }, 60_000);

  it('cleanup', () => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); delete process.env.ARS_GENERATED_DIR; });
});
