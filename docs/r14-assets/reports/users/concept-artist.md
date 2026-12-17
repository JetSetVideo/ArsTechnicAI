# R14 persona walk — "Concept artist" Ana

Goal: ONE character from 3 reference photos + 2 voice samples, height 172 cm, age stages 20/45/70, two make-up looks,
turnaround angles and a lighting matrix, using the CURRENT app (Home → Asset Creator → Workshop).
Date 2026-12-16 · server :3010 · own headless Chrome per step (Playwright MCP), storageState carried between steps.
Scripts: `~/.hermes/cache/scratch/r14/concept-artist/s1-s5.js`. Shots: `artifacts/r14-assets/shots/concept-artist/NN-*.png`.
NO SPEND: `/api/generate`, `/api/pipeline/generate`, `/api/nb3/run`, `/api/expand/run`, tts/voice routes fulfilled by `ctx.route`
(success AND a 500 `{error}` shape); save-output faked; a FAKE key (`AIzaFAKE…`) seeded in localStorage only.
Fixtures (ffmpeg lavfi): `ana-ref-{0,120,240}.png` (testsrc 768×1024, hue 0/120/240), `ana-voice-low.wav` (sine 220 Hz 3 s),
`ana-voice-high.mp3` (sine 330 Hz 3 s).

## 1. Walk log

| # | Step | Clicks | Result (measured) | Shot |
|---|------|--------|-------------------|------|
| 1 | Home → left panel "Asset Creator" | 1 | Studio opens: 5-stage ribbon, recipes, Safe/Replace/Reset | 02 |
| 2 | Recipe "Turnaround Character Multi-Angle Sheet", Safe mode, empty fields | 1 | text fields stay empty; lighting=neutral-studio, camera=ortho-sheet | – |
| 3 | Type name/age/build/clothes/voice/marks | 6 fields | values kept | – |
| 4 | Recipe "Restore Historical Photo" in **Safe** mode | 1 | text kept, BUT lighting→overcast-archival, camera→85mm, board→HD Clean Hero, Restore ON, style "Archival Photo HD" merged in (CA-7) | 04 |
| 5 | Replace + Turnaround recipe, then "Undo previous change" | 3 | Replace left all character text intact (recipe supplies none); Undo restored the pre-Replace state | 03 |
| 6 | Upload 3 PNG + (separately) wav + mp3 via "Upload Photo(s)" | 2+2 | 3 thumbnails; voices **silently dropped**, toast only "3 reference photos attached" (CA-1) | 04 |
| 7 | Proportions "Bypassed"→ON, row 1 = Ana 172 | 3 | `input[type=number]` cm only, min 5 max 2000, no ft/in (CA-3) | 05 |
| 8 | Board Turnaround + angles 3/4 L, Side, Back (Front pre-pressed) | 4 | angles are multi-select chips (Front, 3/4 L/R, Side, Back, Close-up, Full body) | 05 |
| 9 | Timeline ON; stages "Age 20/45/70" with notes (make-up A/B written in notes) | 1+9 | free-text label/era/notes only | 05 |
| 10 | Lighting select → Rembrandt | 1 | **single** `<select>` (6 options, not multiple) — no matrix (CA-5) | 05 |
| 11 | 3:2, ×4 boards, Generate Board (fake 200) | 3 | 4 × `POST /api/generate`, toast "4 reference boards ready" | 06-generated-x4 |
| 12 | ×1, Generate Board (fake 500) | 2 | toast "Generation failed FAKE model failure (r14)" + Settings action | 07 |
| 13 | Save Asset Pack | 1 | `/library/assets/characters/r14-concept-artist-sandbox/{…-spec.json, …-turnaround-1.png}` in localStorage file tree; spec = compiled prompt + negative only (CA-6) | 08 |
| 14 | Open in Workshop | 1 | NEW project "R14 concept-artist sandbox — Asset Graph" (proj-f6ad2009…) with 5 cards / 4 links | 09, 10 |
| 15 | Workshop: Character inspector → pick 3 PNG; then the wav | 2+2 | refs 0→3 (`/generated/imp-*-ana-ref-*.webp`); wav ignored, refs stay 3, no message | 13 |
| 16 | Run Style DNA / Character / Import / Upscale / Character Sheet | 5 | Style DNA done (text spec); Character done (text+main image); Import idle, 0 versions; Upscale **error "Wire a picture into the Image input first."**; Sheet done, 1 call | 16 |
| 17 | Add Import (kind audio) + 2 voice files | ~4 | 2 versions "Audio · 2 (1 MP3 · 1 WAV)"; wire audio→Character refused (0 edges) (CA-2) | 17, 20 |
| 18 | Add Light Room, wire Sheet→Image, Character→Light reference | ~4 | sheet wire OK; character→`reference` refused (type image) | 18 |
| 19 | Light Room setup "rembrandt", Run | 2 | 1 × nb3 edit, 1 version (one setup per run) | 18 |
| 20 | Add Camera Angle, wire Sheet + Character; preset "Turnaround ×8"; Run | ~5 | 8 × `/api/nb3/run`, 8 versions, chain refs 0→1 (works) | 19, 21 |

Asset Creator → Open in Workshop = **44 counted actions** (s2 counter); Workshop completion ≈ 30 more; lighting
matrix (6 setups × 3 ages × 2 looks) would need 36 Light Room runs by hand.

## 2. Parameters Ana could not express (and the workaround)

| Need | Where it went | Survives to the Workshop? |
|------|---------------|---------------------------|
| Height 172 cm | free text "Build & Proportions" + lineup number (cm only) | text only, inside `appearance`; Character has no height param (catalog.ts:495-512) |
| Age stages 20/45/70 | "Age & Era" free text + Timeline stage rows | `age: parseInt → 20` (assetCreatorGraph.ts:703); stages only as prose inside Sheet `appearance`; no per-stage card |
| Make-up A/B | "Distinguishing Marks" + stage notes | prose only; no look/variant axis anywhere |
| Voice samples | voice text field ("Saved in Asset Pack", AssetCreatorStudio.tsx:866) | files dropped (L131 `type.startsWith('image/')`, L630 `accept="image/*"`); text → `accent` (L707); NOT in compiled prompt nor spec.json |
| Lighting matrix | one `<select>` (6 options) | not passed to any Light Room card; only as prompt words "Rembrandt chiaroscuro" |
| Turnaround | angle chips → one board prompt | Sheet `layout: turnaround`; real per-angle renders only via Camera Angle "Turnaround ×8" added by hand |

## 3. What the faked generation requests contained

- Home Generate Board (`POST /api/generate`, AssetCreatorStudio.tsx:184-201): 1 call per board (×4 → 4 identical bodies),
  `width 1536 height 1024` (3:2), `model imagen-3.0-generate-002`, `provider GOOGLE_IMAGEN`, `referenceImages` = 3 data URLs
  (10.0-10.3 k chars each; cap 5, L162), prompt 1419 chars incl. "172 cm", lineup "Ana 172 cm / 100 % … 164 cm / 95 %",
  "Time/space context: Age 20 — 2026 …; Age 45 …; Age 70 …", "Rembrandt chiaroscuro, 85mm portrait lens" AND a
  "Restoration & enhancement: strictly preserve historical facial likeness … museum-grade" block that Ana never asked for
  (left by step 4). Voice text absent. Seed not sent.
- Workshop Character Sheet (`POST /api/pipeline/generate`): prompt 2156 chars = "Character reference sheet: R14 …, **years old**"
  (empty `{age}`), "**Wearing .**", "**Pose: .**", "**cinematic style**" (sheet default) followed by "Look: Art style: photorealistic\n
  Film stock… Grain amount: 0.2 …" (raw Style DNA dump) and "Bible: … 172 cm …"; `images: 1` (Character main ref only,
  3 refs held), `aspectRatio 16:9` (Ana chose 3:2), `imageSize 1K`, `variantCount 1` (Ana chose ×4).
- Light Room (`/api/nb3/run`): `op.kind edit`, prompt "Relight the scene with rembrandt lighting. …", `aspectRatio 1:1`,
  size 2K, thinking high, 1 image, no identity text.
- Camera Angle: prompt carries the Character text ("Character: R14 … 172 cm … Make-up A …"), 8 calls for ×8, refs chained
  (0 then 1 per call); Character's 3 pictures are not sent as subject references.

## 4. Findings (CA-n)

- **CA-1 Voice import is impossible in the Asset Creator.** Only input is `accept="image/*"` (AssetCreatorStudio.tsx:630),
  non-images filtered silently (L131); measured: after wav+mp3, refs list unchanged, no warning toast.
- **CA-2 Voices never reach a character.** Workshop Import(audio) works (2 versions), but Character inputs = `script` only
  (catalog.ts:500); audio→Character wire refused (0 edges). Character Panel file input is `accept="image/*"` (CharacterPanel.tsx:146), wav ignored silently.
- **CA-3 Height has no unit model.** Two disconnected places (free text + lineup number cm, min 5/max 2000, no ft/in); no
  height param on `character-profile`; the lineup only exists as prose in the prompt (no ProportionScaleChart output in the Workshop).
- **CA-4 Open in Workshop loses the references.** Blueprint puts `refs[0]` only into a LEGACY `image-import` with `params.file`
  = data URL (assetCreatorGraph.ts:635-643, AssetCreatorStudio.tsx:349-350); the card renders empty "Click to choose pictures",
  0 versions → Upscale fails "Wire a picture into the Image input first." Character arrives with `refs: []` (L701-708).
- **CA-5 No lighting / look / age matrix.** Lighting is a single select; Light Room = one setup per run, no character input
  (`reference` is `image`, Character wire refused). 6×3×2 = 36 manual runs.
- **CA-6 Save Asset Pack is not a character bible.** spec.json holds `prompt` + `negativePrompt` only (L318-331): no height,
  stages, looks, voice text or files, refs; first board saved at the wrong layout name if board changed.
- **CA-7 "Safe" recipe changes structure silently.** Restore recipe in Safe mode switched lighting, camera, board, Restore ON,
  and merged "Archival Photo HD" (by design, assetCreatorGraph.ts:412-444) — the banner says only "keeps your text".
  Result: historical-restoration language in a modern character's prompt and Style DNA keywords "Archival Photo HD".
- **CA-8 Character Sheet ignores its wired Character for template slots.** `{age}`, `{wardrobe}`, `{pose}` read sheet params
  (catalog.ts:526) → "years old", "Wearing ." while the Character holds age 20 + wardrobe; aspect 3:2 and ×4 not carried
  (assetCreatorGraph.ts:717-723); `artStyle cinematic` contradicts Style DNA `photorealistic` in the same prompt.
- **CA-9 Style DNA "works" but is a text spec.** Card face "Author in inspector"; run = text version; its References/Palette
  inputs unwired by the blueprint; injected as a raw multi-line key:value dump.
- **CA-10 Only 1 of 3 character pictures reaches models.** Sheet `images: 1`; Camera Angle refs 0 on first call.
- **CA-11 Open in Workshop always creates a new project** (AssetCreatorStudio.tsx:356) — no "add to current project".
- **CA-12 Works well (keep):** Camera Angle "Turnaround ×8" (8 calls, chained refs, 8 versions); Generate Board failure
  toast with Settings action; Undo after Replace; Character panel refs upload (3 webp + owner sidecars).

## 5. Verdict on DRAFT A1-A6

- **A1 Inputs — CONFIRMED, worse than stated**: pictures yes (Home + Character panel), voices: no path into a character (CA-1, CA-2).
- **A2 Parameters — CONFIRMED**: height/age stages/make-up/voice/lighting exist only as prose; no typed fields with units (§2).
- **A3 Height lineup — PARTIAL**: lineup exists on Home (cm only), dies at Open in Workshop (CA-3).
- **A4 "Not working" — REFINED**: Style DNA and Character run (done, 1 version each); the breakage is the HANDOFF: empty legacy
  Import, Character without refs, Upscale error, Sheet empty slots, 1/3 refs (CA-4, CA-8, CA-9, CA-10).
- **A5 Character package — CONFIRMED missing**: no bundle consumed by Light Room/Camera/Film; Light Room refuses Character (CA-5, CA-6).
- **A6 Home vs Workshop — CONFIRMED disconnect**: Home holds 20+ settings; blueprint carries ~8 (name, age int, appearance, wardrobe,
  accent, layout, 1 emotion, style keywords) + 1 ref (CA-4, CA-11).

## 6. IDEAL path (target) — 14 interactions

Home → Asset Creator (1) → "New character" (1) → drop 3 photos + 2 voices in ONE zone (1 drag) → name (1) → height 172 + cm/ft
toggle (1) → age stages chips 20/45/70 (1 field "20, 45, 70") → looks "Natural", "Smoky" (1 list field) → angles preset
"Turnaround 8" (1) → lighting matrix pick 3 setups (3) → **Create character** (1) = Character Bible card in the CURRENT project
with refs, voices, stages, looks, wired to Sheet + Camera Angle + Light Room matrix → Run all (1) + confirm price (1).
Today: 44 actions to reach the Workshop + ~30 to repair/extend, and the matrix is not expressible.

## 7. Top-10 MUST / SHOULD (measurable acceptance)

1. **MUST** Asset Creator accepts audio (wav/mp3/m4a): dropping 3 PNG + 2 audio → 3 picture refs + 2 voice refs listed; any rejected file named in a toast (0 silent drops).
2. **MUST** Open in Workshop carries ALL refs: Character `params.refs.length === 3`, no legacy `image-import`; Upscale/Sheet never error "Wire a picture" when refs were given.
3. **MUST** `character-profile` gets typed fields: `heightCm` (number, cm/ft-in toggle, 50-250), `ageStages[]`, `looks[]` (name + notes), `voices[]` (audio file refs); round-trips through draft save/reload unchanged.
4. **MUST** Character Sheet fills `{age}`, `{wardrobe}`, `{pose}` from the wired Character: request prompt contains "20 years old" and "Charcoal trench coat"; contains no "Wearing ." / "years old" with empty slot.
5. **MUST** Sheet/Camera/Light Room send every Character ref (≤ model cap): request `images`/`refs` length = 3 for Ana.
6. **MUST** Asset Creator aspect + count carry to Sheet: 3:2 ×4 → `aspectRatio "3:2"`, 4 versions after one Run.
7. **SHOULD** Lighting matrix: pick N setups → N Light Room variants per selected stage/look in one Run, with one price confirm (6×3×2 quoted as 36 before spend).
8. **SHOULD** Light Room and Camera Angle accept a `character` input (wire succeeds, prompt carries identity + refs).
9. **SHOULD** Safe recipe mode changes NO control the user touched (lighting/camera/board/styles); measured diff before/after = recipe-only fields; banner lists what changed.
10. **SHOULD** Save Asset Pack writes a character bible JSON (height, stages, looks, voices, refs, style) and Workshop can insert it into the CURRENT project (no new project unless asked).

## 8. Cleanup

Sandbox project proj-f6ad2009-da68-40a9-b9d6-13dc1b34986b: draft + held-pictures JSON deleted; `public/generated` files owned by it
(3 × imp-*-ana-ref-*.webp, imp-*-ana-voice-low.wav, imp-*-ana-voice-high.mp3 + sidecars, -original/-model copies) and the fake
`r14ca-fake-out.png` deleted. The Asset Library entries + "Asset Graph" project lived only in the throw-away browser contexts.
