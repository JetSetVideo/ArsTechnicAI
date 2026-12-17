# R14 persona — "Director with a cast" (Theo)

Goal: 3 characters (Lio 120 cm child, Maya 165 cm woman, Bram 195 cm man) with voices → one height-lineup picture →
the same 3 in two scenes under different light (day exterior, night interior) → a Film. CURRENT app, :3010, 2026-12-16.
Walk scripts: `~/.hermes/cache/scratch/r14/director/walk{1..4}.js` (own headless Chrome per call; paid routes faked with
`ctx.route`: `/api/generate`, `/api/pipeline/generate`, `/api/nb3/run`, tts/voice/expand). Shots: `artifacts/r14-assets/shots/director/01…08`.
Sandbox: project "R14 director sandbox — Asset Graph" (`proj-a4a4a1eb-…`), created BY Asset Creator › Open in Workshop. Cleaned after.

## 1. Step log (what Theo did, measured)

| # | Surface | Steps / actions | Result (measured) |
|---|---|---|---|
| 1 | Home › Asset Creator › recipe **Multi-Asset Proportion Lineup** | 2 clicks | Recipe sets 21:9, proportionsEnabled, Front+Full body, neutral studio, ortho (lib/assets/assetCreatorGraph.ts:362-374). Lineup pre-filled with 2 rows "Primary Figure / Companion" |
| 2 | Lineup rows | +1 "Add Asset" click, 9 typed fields (name, cm, note ×3) | `ProportionScaleChart` SVG: full-figure heights (baseline 118 − head top) = 62.4 / 85.8 / 101.4 px → ratios 0.615 / 0.846 / 1.000 vs. 120/195 = 0.615, 165/195 = 0.846 — **0.0 % error**. Silhouettes only: 0 `<image>` in the SVG (shot 01) |
| 3 | Identity block (one subject only) | 3 typed (Asset Name, Build, Voice & Speech) | Single identity per studio; lineup rows are bare strings (`ProportionCastItem.refAssetId` exists, lib/assets/assetCreatorGraph.ts:193, **no UI or code reads it** — grep) |
| 4 | Upload Photo(s) ×3 + 1 wav | 1 action each | Pictures: "3/5 attached". WAV: input `accept=image/*`, **silently ignored** (no toast, count stays 3) |
| 5 | Generate Board (faked) | 1 | Body to `/api/generate`: lineup text "Lio (character, 120 cm / 62% scale, age 8); Maya …85%…; Bram …100%…", `referenceImages`: 3 **unlabelled** data URLs, model `imagen-3.0-generate-002`, 1792×768. Nothing says which picture is which person |
| 6 | Open in Workshop | 1 | New project with 4 cards: Import (legacy `image-import`, data URL of **1st ref only**; refs 2-3 dropped), Style DNA, **ONE** Character (name = "R14 director sandbox", appearance "195 cm, broad", age 35 default), Character Sheet whose `appearance` = the whole lineup prompt. **The 3 lineup members never become 3 Characters**; heights are not carried (assetCreatorGraph.ts:705-718) |
| 7 | Workshop: +2 Character cards, fill 3 × (Name, Who, Look, Wearing, Age, Voice, Accent) + 1 picture each | 4 + 3×(1 select + 7 typed + 2 pick) = 34 | Character has **no height field** (catalog.ts:495-519): height only survives if typed into "Look". Age / Voice / Accent are under "Bible notes (not sent to Generate)" (CharacterPanel.tsx:151). Voice is free text; WAV into the Character picture input ignored (refs stay 1 png). The Bible `<details>` open state leaks from card to card |
| 8 | Voices: 3 Import cards + wav each | 3 × (2 add + 1 select + 3 pick/import) = 18 | 3 audio Imports OK ("1 WAV 0:03 · 258 KB"). **No port on Character takes audio** (only `script` input); `portsCompatible('audio', …)` has no rule (catalog.ts:1407-1419) → voice is never attached to a person |
| 9 | 2 Generate + 2 Prompt (scene text), wire 3 Characters into each | 4 + 6 + 2×3 wires + 2 typed + 2 runs = 20 | Generate has no prompt field: scene text needs a Prompt card (1st attempt sent NO scene text). Body (both scenes): scene line + "Characters: Lio — boy, 8 years old; 120 cm tall…; Maya …165 cm…; Bram …195 cm…" + 3 images labelled **"1) Character (character) 2) Character (character) 3) Character (character)"** — generatePlan.ts:503 uses `i.source.title`, not the character name. Up to 4 refs/character are sent (generatePlan.ts:493-503) |
| 10 | Light Room ×2 (wire Generate→Light Room, pick quick setup, run) | 2 × (2 add+wire + 1 setup + 1 notes + 1 run) = 10 | Notes alone → error "Add at least one light" (lib/lightroom/prompt.ts:127). With setup: nb3 body = `{op:{kind:'edit', prompt:'Relight the scene with candlelight lighting… Keep … identity …'}, image}` — **no character refs** sent. No "night interior" setup (LIGHTING: night = "Night exterior", catalog.ts:143-161) |
| 11 | Film: send both Light Rooms, wire voices to Audio mix | 3 + 3 drags | Film 2 entries, total 6 s (`__arsFilmClock`). **Audio mix keeps ONE wire**: 3 voice drags → 1 edge (last one, man-voice). `addToFilm(voice)` → null |

**Totals:** ≈ 111 UI actions (18 Asset Creator + ~93 Workshop), 2 surfaces, 16 cards / 16 wires.
**Re-typed character info:** names 12× (3 lineup + 3 Character + 6 in two scene prompts — wires don't name people in the prompt),
heights 6× (lineup + Look), ages 9× (lineup note + "Who" + Bible Age, because Bible Age is not sent), voice described 2× (Asset Creator + Character) and still not linked to the WAV.
→ **~29 duplicate entries for 3 characters.**

## 2. Impossible today
- DR-1 Attach a voice SAMPLE to a character (no audio input on Character, Asset Creator file input image-only, wav silently dropped).
- DR-2 Lineup with the characters' OWN pictures; lineup rows ↔ Character cards link (refAssetId dead).
- DR-3 Carry the lineup (3 people + heights) into the Workshop: Open in Workshop yields 1 Character.
- DR-4 A height parameter (cm) on Character that reaches Generate as a number/ratio; the app can't check the output heights.
- DR-5 Tell the model which ref is which person (labels "Character" ×3; Home board: unlabelled).
- DR-6 Keep identity through relight: Light Room sends no character refs; no night-interior setup.
- DR-7 Three voices into one Film (Audio mix = 1 wire); no per-clip dialogue/voice line.
- DR-8 Export the ProportionScaleChart itself as a picture (no export; only the paid AI board).

## 3. Verdict on DRAFT A1–A6
- **A1 Inputs — CONFIRMED, worse than drafted:** pictures yes (Character refs ≤ 8, Asset Creator ≤ 5); voice samples nowhere (DR-1).
- **A2 Parameters — CONFIRMED:** height exists only in Home lineup rows; Character lacks height/build units; age/voice are "not sent" (CharacterPanel.tsx:151); lighting conditions are per-picture Light Room, not per-character.
- **A3 Lineup — PARTIAL:** chart math exact (0.0 %), but silhouettes, no refs, no export, not linked to characters, not carried to Workshop (DR-2/3/8).
- **A4 nodes "not working" — CONFIRMED for this path:** Asset Creator's blueprint makes 1 Character + a Character Sheet whose "appearance" is a lineup prompt (wrong subject); Character runs fine but drops height/age/voice.
- **A5 Character package — CONFIRMED missing:** Generate gets look + ≤4 refs (good) but unnamed; Light Room / Film get nothing of the character.
- **A6 Home vs Workshop — CONFIRMED disconnect:** two data models (`AssetCreatorData.character` vs `character-profile` params), one-way, lossy (refs 3→1, cast 3→0, heights lost).

## 4. IDEAL path (target ≤ 30 actions vs ≈ 111 today)
1. Add node › **Cast** (or Character ×3 from one "New cast" dialog): per row name, height cm, age, 1-3 pictures, 1 voice file — 3 × 5 = 15
2. Lineup appears on the Cast card from the refs (no AI), "Make lineup picture" = 1 (paid optional) — 1
3. Generate ×2 with the Cast wired once each, scene text in the Generate field — 2 × 3 = 6
4. Light setup on each Generate (or Light Room with "Day ext / Night int" presets that also get the cast refs) — 2
5. Select both → F (Film); voices follow speakers automatically — 2 → **≈ 26 actions, each fact typed once.**

## 5. Top-10 MUST / SHOULD (measurable)
| ID | Pri | Requirement | Acceptance |
|---|---|---|---|
| DR-M1 | MUST | Character gets `heightCm` (+ft display), sent to Generate as "Lio 120 cm (62 % of tallest)" | Request body contains each wired character's cm + % (±1 %); field persists reload |
| DR-M2 | MUST | Character takes voice sample(s) (audio import / drop / `voice` port) | wav/mp3 dropped on Character → `params.voices[0]` = `/generated/imp-*.wav`; 0 silent drops (toast on refused kinds) |
| DR-M3 | MUST | Name every character picture in the request | Body lists "1) Lio (character)…2) Maya…" — 0 generic "Character" labels when a name exists |
| DR-M4 | MUST | Lineup from Character cards with their refs, on one baseline | Rendered figure heights proportional within **2 %** of cm ratios (measured via SVG/DOM); shows each main ref; PNG export ≥ 1792 px wide, free |
| DR-M5 | MUST | Asset Creator ↔ Workshop round-trip keeps the cast | Open in Workshop with N lineup rows → N Character cards, all refs (not 1), heights, ages; re-open on Home shows same values (0 loss) |
| DR-M6 | MUST | Type each fact once | Full persona walk: names typed 3×, heights 3×, ages 3× (today 12/6/9) |
| DR-S1 | SHOULD | Light Room passes wired/lineage character refs as identity refs; add "Night interior / practical lamp" setup | nb3 body `refs[]` includes the characters' main refs when the source Generate had characters |
| DR-S2 | SHOULD | Age/voice/accent no longer "not sent": age in the prompt line, voice used by TTS | Body contains "age 8"; Bible label removed for sent fields |
| DR-S3 | SHOULD | Film Audio mix accepts several voice tracks (or per-clip audio) | 3 voice wires → 3 tracks kept; export has audio ≥ 3 s per clip |
| DR-S4 | SHOULD | Generate has its own scene text field (Prompt card optional) | Scene typed in Generate panel reaches `prompt` with 0 extra cards |

Other notes: DR-9 Bible `<details>` open state leaks between Character cards (opinion: minor). DR-10 Home Generate Board uses
`imagen-3.0` with references (Imagen ignores refs → opinion: wrong model for a lineup of known faces; verify provider docs).
