# R14 — Voice & audio feasibility (role: voice)

Read-only analysis + one free local probe (sandbox `R14 voice sandbox`, id proj-b81f0a77…, cleaned). No paid call
was made (all `/api/(pipeline/generate|nb3|expand|audio|tts|voice)` routes faked; 0 hits). Evidence = file:line or
measured result; **(opinion)** marks proposals. Shots: `artifacts/r14-assets/shots/voice/{cards,inspector}.png`.

## 1. Current state

| ID | Piece | What it really does | Evidence |
|---|---|---|---|
| VO-1 | Import node, kind `audio` | Accepts wav/mp3/m4a/aac/ogg/oga/flac/aif/aiff/opus ≤ 200 MB; uploads via `POST /api/import/file` → `/generated/imp-<sha16>-<slug>.<ext>` + owner sidecar; ffprobe gives `meta.durationSec` (2 dp). | lib/import/importKinds.ts:23,36; pages/api/import/file.ts:125-136,213-216. **Measured**: lavfi sine 3 s wav → `meta {kind:'audio', format:'wav', bytes:264678, durationSec:3}`; `say` 3.2 s wav → `durationSec:3.2`. |
| VO-2 | Import CARD face (audio) | Generic file icon + chip "Audio · 1 WAV · 0:03 · 258 KB". **No waveform, no play button, no `<audio>`** on the card. | Measured: `audioEls:0`, buttons only "Open — sample.wav", "Layers & versions (1)" (shots/voice/cards.png). |
| VO-3 | Import INSPECTOR (audio) | Native `<audio controls preload=metadata>` = the only playback in the workshop. | components/workshop/nodePanels/ImportNodePanel.tsx:251. Measured: 1 `<audio>`, `duration 3.200045`. |
| VO-4 | `audio-import` (legacy) | `legacy: true`, replaced by Import; params file/kind(music/vo/sfx/ambience)/gain dB; no runner. | lib/pipeline/catalog.ts:932-945 |
| VO-5 | `dialogue-tts` "Dialogue / VO" | Output port typed `audio`, but `execution:'banana-text'` → runs a Gemini **text** call and stores a **text** version (a marked-up "TTS performance script"). Never produces audio. Params: text, voiceStyle (12 VOICE_STYLES adjectives), language, emotion (9), pace (5), pitch −12…+12 (unitless, unused by any engine), variantCount. | catalog.ts:947-968; stores/pipelineStore.ts:2373-2374 (`banana-text` → `kind:'text'`); VOICE_STYLES catalog.ts:203-209 |
| VO-6 | `music-gen`, `sfx-gen` | Same: `banana-text` → a text brief / JSON cue list, port typed `audio`. | catalog.ts:970-1008 |
| VO-7 | `audio-mix` | `compose`: builds a text "MIX SHEET" from the FIRST LINE of each upstream text version; no audio rendered (levels dB, duck, LUFS target are words). | pipelineStore.ts:2183-2195; catalog.ts:1010-1029 |
| VO-8 | Film `mix` port | Port exists and `/api/video/create` accepts `mix: '/generated/<audio>'` (ffmpeg muxes aac 160k), but the Film export client never sends `mix` (no match in components/workshop/film/export/*). | lib/pipeline/nodes/film.ts:5,23; pages/api/video/create.ts:200-205; lib/media/filmRender.ts:230-237 |
| VO-9 | Character (`character-profile`) | Voice = `voiceStyle` select + `accent` free text; inputs only `script`. **No audio input, no sample field, no voice id.** Asset Creator's `character.voice` (free text) is copied into `accent`. | catalog.ts:501-516; lib/assets/assetCreatorGraph.ts:152,707 |
| VO-10 | API routes touching audio | Only `POST /api/audio/sfx` (ElevenLabs sound-generation, server env `ELEVENLABS_API_KEY`, ≤22 s, writes `public/exports/sfx-<uuid>.mp3`, **no recordUsage, no owner sidecar**, answers 200 even on error). No TTS / voice route exists. | pages/api/audio/sfx.ts:37-73 |
| VO-11 | Module-registry stubs | `gen.tts` (voices male-deep…robot, speed 0.5-2) returns params only; music/sfx likewise. Not wired to the workshop. | lib/modules/generate/tts.ts:23-27 |
| VO-12 | Keys / providers | Settings `aiProvider.apiKeys` keyed by `AIProviderID` = GOOGLE_IMAGEN, OPENAI_DALLE, STABILITY, FAL, REPLICATE, MIDJOURNEY, CUSTOM — no audio provider id. `.env.local` key NAMES present: OPENAI_API_KEY, REPLICATE_API_TOKEN, ELEVENLABS_API_KEY (values not read). Spend families already include `elevenlabs`; `lyria`/`chirp` map to google. | types/index.ts:317-336; stores/settingsStore.ts:76-84; lib/usage/providers.ts:8,22,30,38 |
| VO-13 | Local tools | ffmpeg 9.0.1 + ffprobe present; lib/media/audio.ts already has `probeAudio`, `generateWaveform` (showwavespic PNG), `transcodeAudio` (loudnorm −14) — unused by the workshop. macOS `say` has 143 voices incl. fr_FR/en_US (Flo, Eddy…). Measured: `say -v "Flo (Français (France))" -o x.aiff` → 3.2 s wav, free, offline. | lib/media/audio.ts:17-73; probe log |

## 2. Gaps (what blocks "import voice samples into a character and preview voice")

- VO-14 No path from an audio Import to a Character: Character has no audio port (VO-9), Dialogue has no audio/voice-ref input (catalog.ts:951-953). A sample can be imported (VO-1) but cannot be attached.
- VO-15 No audio is ever synthesised: every audio-stage node returns text (VO-5/6/7); downstream `audio` ports carry text versions.
- VO-16 No voice identity: VOICE_STYLES are prose adjectives; nothing stores a provider voice id, a reference clip, consent, or language.
- VO-17 No card-level preview (VO-2): no waveform/play; playback only in inspector (VO-3).
- VO-18 No key slot for an audio provider in Settings (VO-12); ElevenLabs only via server env, unmetered (VO-10).
- VO-19 Film never muxes a soundtrack (VO-8) even when an audio file exists.

## 3. Provider options usable from this stack (prices checked 2026-12-16)

| ID | Option | Voices / control | Cloning & consent | Cost / spoken min | Key |
|---|---|---|---|---|---|
| VO-20 | **Gemini 3.8 Flash TTS** (`gemini-3.8-flash-tts`) | 30 prebuilt (Zephyr Bright, Puck Upbeat, Charon Informative, Kore Firm, Fenrir Excitable, Leda Youthful, Orus Firm, Aoede Breezy, Enceladus Breathy, Algenib Gravelly, Gacrux Mature, Sulafat Warm, Achernar Soft, Vindemiatrix Gentle…), Extended Library (`GET /v1beta/voices`, 2000+), **Voice design** from a text description (`POST /v1beta/voices type=prompted` → `voice_…` + sample WAV), `speech_metadata.style` per turn + inline tags `<short pause>`, `<sigh>`; 2-speaker dialogue. Output WAV 24 kHz. | **Voice replication**: 10–30 s `source_audio` + `consent_audio` of the same adult reciting a fixed consent sentence; synthetic/watermarked input rejected; Paid Tier ≥1; stored `voice_…` 200/project, TTL 1 y from last use, or stateless `voicekey_…` 7 d; SynthID watermark on all output. | audio out $9/1M tok × 25 tok/s = **$0.0135/min** (→ $0.027 from 2027-01-01); Flash-Lite **$0.009** (→ $0.018). Text in negligible. Free tier exists for prebuilt voices. | **Existing Google key** (same `x-goog-api-key` as NB3). |
| VO-21 | ElevenLabs API | Large library, v3/v4 | IVC: 10 s min (1–2 min advised) + "right and consent" checkbox; PVC own voice only + spoken verification; no-go list for public figures; Prohibited Use bans cloning a living person without explicit consent and minors. | $0.08/1k chars v3/v4 ≈ **$0.07/min**; Flash $0.04/1k ≈ $0.036/min | ELEVENLABS_API_KEY already in env (server only). |
| VO-22 | OpenAI gpt-4o-mini-tts | 13 voices (marin/cedar best), `instructions` prompt, speed 0.25–4 | Custom voices from samples only via `{id}` (account feature) | ≈ $0.015/min | OPENAI_API_KEY in env — **deprecated, shuts down 2027-01-06**: do not build on it. |
| VO-23 | **Free local preview** | macOS `say -v <voice> -r <wpm>` (143 voices, fr/en) → ffmpeg wav/mp3, + ffmpeg `showwavespic` waveform PNG, `loudnorm`, `asetrate/atempo` for pitch/speed | n/a (no likeness) | **$0** | none |

Sources: ai.google.dev/gemini-api/docs/speech-generation (voice table, style metadata), …/voice-replication (consent,
storage, TTL), …/pricing (§Gemini 3.8 Flash TTS / Flash-Lite TTS); elevenlabs.io/pricing/api + IVC/PVC docs via
forasoft.com & gengrades.com (Nov 2026); developers.openai.com/api/docs/guides/text-to-speech (deprecation).

## 4. Proposed Voice profile (character bible `voice` block) — (opinion)

| Field | Type / unit | Notes |
|---|---|---|
| `samples[]` | `{url:'/generated/imp-…', durationSec, sampleRateHz, channels, lufs, role:'reference'|'consent'|'reel', transcript?}` | from Import kind audio (VO-1); reference 10–30 s, 24 kHz mono 16-bit advised |
| `consent` | `{status:'none'|'self'|'signed'|'provider-verified', holder, scope, expires?, docUrl?, consentClipUrl?}` | gate for any clone; required before `engine.voiceId` of type replicated |
| `engine` | `{provider:'gemini'|'elevenlabs'|'local-say', model, voiceId, voiceKind:'prebuilt'|'library'|'designed'|'replicated', expiresAt?}` | `voice_…` TTL 1 y sliding; `voicekey_…` 7 d |
| `designPrompt` | text | for Gemini voice design (no likeness) |
| `language` / `accent` | BCP-47 (`fr-FR`) / text | replaces free-text `accent` |
| `gender`, `ageApparent` | enum / years | ties to age-evolution stages (voice per stage) |
| `pitchSemitones` | −12…+12 st | real DSP (ffmpeg asetrate) or style hint |
| `rate` | words/min (default 150) or ×0.5–2 | `say -r` = wpm; Gemini via style |
| `timbre`, `defaultStyle` | tags (VOICE_STYLES) / text | → `speech_metadata.style` |
| `emotionRange` | enum[] | per-line override in Dialogue |
| `loudnessTarget` | LUFS (−16 dialog) | loudnorm on output |
| `previewLine` | text ≤ 200 chars | used by free `say` preview + paid audition |

## 5. Proposed nodes / routes — (opinion)

- VO-24 Character gets an `audio` input port `voice` (multi) + a Voice section (fields §4); Import(audio) → Character wires samples in (fixes VO-14).
- VO-25 `POST /api/voice/preview` — LOCAL, free: `say` + ffmpeg → `/generated/vprev-<sha>.wav` + owner sidecar + waveform PNG. Default "▶ Preview" button.
- VO-26 `POST /api/voice/tts` — Gemini TTS through the existing key header; `dryRun` returns `{seconds≈chars/15, usd}`; recordUsage (family google); reuses the `approveGenerateRun` spend gate. `dialogue-tts` gets a runner that writes an AUDIO version (`meta.url`, `durationSec`, `voiceId`) instead of text.
- VO-27 `POST /api/voice/create` (design | replicate) — refuses `replicated` unless `consent.status !== 'none'` AND a consent clip is attached; stores only the `voice_…` id in the project.
- VO-28 Import/Dialogue card face: waveform (generateWaveform PNG or canvas) + play/pause + duration (fixes VO-17).
- VO-29 Mix renders real audio with ffmpeg (amix, levels dB, sidechaincompress duck, loudnorm) and Film export sends `mix` (fixes VO-19). `/api/audio/sfx`: add recordUsage + owner sidecar + `/generated` path.
- VO-30 Settings: add an audio provider slot (Gemini reuses GOOGLE key; ElevenLabs optional new key in `apiKeys`).

## 6. Cost estimates (per finished spoken minute)

| Path | $/min now | from 2027-01-01 | Notes |
|---|---|---|---|
| `say` preview | 0 | 0 | offline |
| Gemini 3.8 Flash-Lite TTS | 0.009 | 0.018 | 1,500 audio tok/min |
| Gemini 3.8 Flash TTS | 0.0135 | 0.027 | 3 takes/line ⇒ ×3 |
| ElevenLabs Flash / v3 | ~0.036 / ~0.07 | — | ~900 chars/min |
| Voice design / replication create | not priced separately on pricing page (unverified) | | |
Example (opinion): 10-min short, 3 takes on Gemini Flash ≈ 10 × 3 × 0.0135 = **$0.41** (≈ $0.81 in 2027).

## 7. Risks

- VO-31 Consent/likeness: cloning a real person needs explicit, written, scoped, revocable consent (forasoft citing
  ElevenLabs Help Center); Gemini enforces a spoken consent clip of the same adult; ElevenLabs bans minors and
  public-figure lookalikes; EU AI Act Art. 50 requires disclosing AI-generated voice (cited by forasoft, unverified
  primary). Store the consent record with the voice; never auto-clone from an imported film clip.
- VO-32 Biometric data: reference/consent clips are personal data (GDPR, user in FR): keep local, owner sidecar,
  delete-on-request; prefer Gemini stateful id over shipping clips each call.
- VO-33 Vendor churn: OpenAI TTS shuts down 2027-01-06; Gemini TTS prices double 2027-01-01; replicated `voicekey_` expires in 7 d.
- VO-34 Spend leaks: `/api/audio/sfx` is unmetered today (VO-10); any new TTS runner must go through quoteRun / confirmAbove.
- VO-35 Watermarks: all Gemini audio carries SynthID; replication rejects watermarked input, so a generated voice cannot be re-cloned.
- VO-36 Misleading UI: audio-typed ports carry text today (VO-15) — users will think Dialogue "made a voice".
