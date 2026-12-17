# R14 ARCHITECT — Asset Creator ↔ Workshop character map + Character Bible proposal

Read-only code map. Every claim cites file:line or a measured run. Measured = `deno run -A --sloppy-imports
--import-map {"@/":repo, uuid:npm:uuid@9}` on scratch scripts `~/.hermes/cache/scratch/r14/architect/{inv,bp}.ts`
(catalog inventory; `compileAssetCreatorToBlueprint` → param/port validation → `compileBlueprint` → `buildPrompt`).
Opinions are marked **(opinion)**. No source edits, no browser, no spend.

---

## 1. Inventory by code — nodes with character / style / voice / audio / lighting / angle / age / height params or ports

| type | exec | inputs → outputs | relevant params | file:line |
|---|---|---|---|---|
| `style-dna` "Style DNA · Lock the visual identity" | manual, **no runner, no panel** | refs:image-set, palette → style | artStyle, filmStock, grain, contrast, saturation, keywords, avoid | catalog.ts:344-363 |
| `character-profile` "Character" | manual + runner | script → character | name, role, age (number), gender, appearance, wardrobe, personality, want, need, arc, voiceStyle, accent; `params.refs` (≤8 pics, panel slot) | catalog.ts:495-518; characterRefs.ts:16-32; runners/character.ts:8-15; nodePanels/CharacterPanel.tsx |
| `character-sheet-gen` "Character Sheet · banana2" | banana-image (generic store branch) | character, style, ref:image → sheet:image | name, appearance (both "if no input"), layout (turnaround/expressions/poses/closeup/full-outfits), emotion (16), emotionIntensity, pose, styleParams, aspectRatio, imageSize | catalog.ts:520-545, template :530 |
| `generate` | banana-image runner | prompt, pictures, sketch, annotated, **characters**, location, **style**, palette, documents → out | mode/model/ratio/size… | nodes/generate.ts; generatePlan.ts:493-513, 597-600 |
| `keyframe-gen` / `storyboard-frame` | banana-image generic | characters, style, … | shotSize, angle, lens, dof, **lighting**, artStyle | inventory (inv.json) |
| `camera-angle` | nb3 runner | image, refs (multi), **character** (multi) → image | subject, otsFrom, reveal, lightLock, consistency | nodes/cameraAngle.ts:19-31; runners/cameraAngle.ts:44-55 |
| `light-room` | nb3 runner | image, reference → image (**no character port**) | lights, setup, existing, notes, guide, size | nodes/lightRoom.ts:19-36; runners/lightRoom.ts:14-35 |
| `edit-character` "Character & expression" | nb3 runner | image, prompt, **characters** → image | who, change, to, keepPose | editModes.ts:133-142, 194-195; runners/nb3.ts:85-107 |
| `edit-restyle`, `edit-time-weather`, `color-grade`, `image-edit` (relight/restyle modes) | nb3 / banana-edit | image (+prompt/palette) | artStyle / time / weather / look | inventory |
| `location-plate-gen`, `prop-design`, `thumbnail-gen`, `moodboard-gen` | banana-image | style | artStyle, lighting, angle | inventory |
| `import` (kind picture/pictures/video/**audio**/document/3d) | import | → out (type follows kind) | kind, files | nodes/import.ts:13-44; importKinds.ts:15-23 |
| `audio-import` (legacy) | import | → audio | file, kind music/vo/sfx/ambience, gain | catalog.ts:932-945 |
| `dialogue-tts` "Dialogue / VO" | **banana-text** | script, character → **audio** | text, voiceStyle, language, emotion, pace, pitch | catalog.ts:947-968 |
| `music-gen`, `sfx-gen` | banana-text | → audio | — | inventory |
| `audio-mix` | compose (store branch) | dialogue/music/sfx → mix | levels | pipelineStore.ts:2183-2206 |
| `film` | compose runner | media, mix → timeline | — | R13 |

---

## 2. Home Asset Creator studio — what it is today

- **AR-1 Two separate worlds.** The studio is a Home panel with its own zustand store persisted as localStorage
  `ars-asset-creator-v1` (assetCreatorStore.ts:242-268) and its own data model `AssetCreatorData`
  (assetCreatorGraph.ts:196-233). It is not a Workshop graph; its "nodes" 01-05 are scroll sections
  (AssetCreatorStudio.tsx:603 / 774 / 1053 / 1157 / 1307).
  - 01 Sources & Restore: upload ≤5 images → **data URLs kept in memory only** (Studio:128-151; store.ts:6), library
    asset refs (ids, persisted), restore flags (removeScratches, recoverFace, colorize, lockIdentity, upscaleHD), source notes.
  - 02 Identity: kind (character/object/place/action), name; character = `age` (free text "Age & Era"),
    `genderBuild`, `proportions` ("Build & Proportions"), `clothes`, **`voice` ("Voice & Speech — Saved in Asset Pack", Studio:864-867)**,
    `emotions[]`, `distinguishingMarks` (assetCreatorGraph.ts:147-155), creative prompt (never overwritten).
  - 03 Proportions & Cast: `proportionCast[] {name, kind, heightCm, note, refAssetId?}` (:187-194) drawn by
    `ProportionScaleChart` (SVG bars on one baseline, max(200, tallest) cm; ProportionScaleChart.tsx:27-121; Studio:1077).
  - 04 Boards & Evolution: boardLayout (6 layouts :42-84), selectedAngles (7, :86-94), selectedStyles (9, :109-119),
    evolution stages `{label, eraOrSpace, notes}` (:180-185).
  - 05 Render: aspectPreset (6, :33-40), lighting (6 presets :121-128), camera (5 :130-136), imageCount.
- **AR-2 Recipes** = 6 `WORKFLOW_RECIPES` (:308-403) applied by `applyRecipeNonDestructive` (:418-443): Fill-empty keeps
  text, structural fields (layout/angles/lighting/camera/restore) are always replaced. Recipes never touch
  `character.*`, `proportionCast`, `evolutionStages` contents.
- **AR-3 Prompt compiler** `compileAssetPrompt` (:602-612) = layout lead-in + restore + identity + proportions (only when
  `proportionsEnabled` and ≥2 valid rows, heights → "% scale") + angles/evolution + style/light/camera.
  **`character.voice` is never compiled** (identity bits :498-509 omit it).
- **AR-4 Generate Board** posts to the Home route `/api/generate` (Studio:197), not the Workshop runners; results go to
  `homeStore.generatedImages` (Studio:221).
- **AR-5 Save Asset Pack** (Studio:307-346) writes to `fileStore` `/library/assets/<kind>s/<slug>/`:
  a `type:'prompt'` "spec.json" whose only payload is `metadata.prompt = compiledPrompt` + negativePrompt — **no structured
  data** (no voice, heights, evolution, angles, refs) despite the comment at :317 and the "Saved in Asset Pack" hint;
  plus the first generated board as `ImageAsset{dataUrl, thumbnail: dataUrl}` (:274-296). fileStore drops data URLs
  > 200 KB from persisted assets (fileStore.ts:191-203), so a full-size board most likely loses both its picture and
  thumbnail on reload **(by code, not measured)**.

## 3. "Open in Workshop" — compileAssetCreatorToBlueprint (assetCreatorGraph.ts:623-823)

Flow: Studio:348-374 → `addBlueprint` → new project → `sessionStorage[ars:pending-blueprint]` → useProjectLifecycle.ts:43-48
`applyBlueprint(bp,'replace')` → `compileBlueprint` copies `parameters` onto `defaultParams` with `variants: []`
(blueprintBridge.ts:827-848) → one plate titled `bp.name` = "<Name> — Asset Graph" (the "NEW CHARACTER — ASSET GRAPH" group).

Nodes created for a character: `image-import` (legacy) `{file: refs[0]}` (:636-643) → optional `upscale` (:650-661) →
`style-dna` (:674-691) → `character-profile` (:695-709) → `character-sheet-gen` (:711-724); edges char→sheet, style→sheet,
image→sheet.ref (:726-748). Object/place/action → prop-design / location-plate-gen / keyframe-gen + style.

**Measured (bp.ts, all 7 states):**
- **AR-6** `image-import` is a **legacy** type in every recipe; the picture lives only in `params.file` with no version.
  The store's Run returns early for image-import (pipelineStore.ts:2168-2173) and the generic picture read uses the
  version (`pictureForGenerator(v)`, :2348) → **the reference photo never reaches Character Sheet**. Only `refs[0]` is
  passed at all (Studio:349-350); refs 2-5 are dropped; an inline upload is a raw data URL.
- **AR-7** `upscale.factor/detailBoost/sharpen/denoise/faceRestore` are **not params** of `upscale` (its params are
  `mode, target, strength`) → the restore stage is a default upscale; restore flags lost.
- **AR-8** `character-sheet-gen.emotion` = "determined"/"calm"… lowercased from `EMOTION_OPTIONS` (:96-107) is **not in its
  options** (neutral/joy/…/determination) in 6/7 states → empty select. `extra` is not a declared param (hidden but templated).
- **AR-9** Sheet prompt is malformed (measured `buildPrompt`, 933-1151 chars): `"Mara Voss, years old."` (`{age}` and
  `{wardrobe}` are not sheet params → empty), `"Wearing ."`, `"Pose: ."`, the whole compiled studio prompt pasted into
  `{appearance}`, then the character line repeated as `Bible:` and the style as `Look:` — identity said 3×, and the sheet's
  own `artStyle` default `cinematic` contradicts Style DNA `photorealistic` + "Archival Photo HD".
- **AR-10 Field-by-field loss on Open in Workshop** (studio → workshop):
  | Studio field | Workshop result |
  |---|---|
  | inline refs 1-5, library refs 2-5 | lost (only refs[0], into a legacy `params.file` nobody reads — AR-6) |
  | restore.* | upscale gets 5 invalid params (AR-7); colorize/lockIdentity only as prompt text |
  | character.age "34, 1920s" | `parseInt` → 34 (era lost; default 35 if not numeric) (:703) |
  | genderBuild | → `gender` (build mixed into gender) |
  | proportions + marks + sourceText | concatenated into `appearance` (:705) |
  | clothes | → `wardrobe` ✓ |
  | **voice** | → `accent` (:707); `voiceStyle` stays default `natural` |
  | emotions[1..] | lost (only [0], usually invalid — AR-8) |
  | proportionCast (heights cm, other cast) | lost as data; only prose inside sheet `appearance` when enabled |
  | evolutionStages | lost as data; prose only |
  | selectedAngles | prose only; sheet layout coerced to turnaround/expressions/closeup (:720) |
  | selectedStyles[1..] | `keywords` text; artStyle guessed from styles[0] (:681-687) |
  | lighting, camera, aspectPreset, imageCount | lost as params (prose only); sheet ratio stays 16:9 |
  | negativePrompt | → style-dna `avoid` ✓ |
  | `params.refs` on Character | **never filled** — the one slot downstream nodes read for pictures stays empty |

## 4. Why Style DNA / Character / Character Sheet "don't work" (root causes by code)

- **AR-11 Style DNA has no runner and no panel**: Run falls into the generic manual branch which writes a
  "Style DNA spec" text dump (`Art style: …\nGrain amount: 0.2…`, pipelineStore.ts:2214-2234) and only `params.file` as
  picture → **wired reference pictures (`refs` input) are discarded**; downstream gets labels+numbers as "style" text.
  Generate takes ≤1 style picture from the version (generatePlan.ts:512-513) — Style DNA versions never have one.
- **AR-12 Character works only when built by hand**: its pictures come from `params.refs` filled in CharacterPanel;
  blueprints copy params, never versions, and the Asset Creator never writes `refs` (AR-10). Role/age/voice/personality
  are "bible notes, never sent" (CharacterPanel.tsx:4; characterRefs.ts:52-58 sends name + gender + appearance + wardrobe).
- **AR-13 Character Sheet uses the generic banana branch**: one picture per wire (`pictureForGenerator(v)` :2348) →
  from a Character only `refs[0]` (version image), refs 2-8 ignored (Generate sends 4, generatePlan.ts:493-504);
  template holes (AR-9); emotion options mismatch (AR-8). Output is ONE image; nothing writes it back into the Character.

## 5. Where character data lives today and who reads it (Q2)

- **AR-14 Storage**: `params` of `character-profile` (name…accent) + `params.refs` (≤8 URLs) → one version
  `{text: "Name — look", image: refs[0], meta:{character:true, refs, name}}` (characterRefs.ts:70-82).
- **AR-15 Readers**:
  | consumer | text | pictures |
  |---|---|---|
  | Generate `characters` | `payloadOf(i).text` (generatePlan.ts:597) | version image + `params.refs` up to **4** (:493-504) ✓ |
  | Prompt `{var}` | `characterFill` name (look) (promptVars.ts:197) | — |
  | Character Sheet / Key Visual / Storyboard (generic) | `{__input_character}` = version text | **1** (version image) |
  | Camera Angle `character` | `ctx.texts.character` only (runners/cameraAngle.ts:55) | **none** — character pictures arrive in `ctx.pictures` (port `character`) but only `image`/`refs` ports are sent (:44, :54) |
  | Light Room | — (no character port, nodes/lightRoom.ts:19-23) | — |
  | Edit "Character & expression" `characters` | **ignored** (plan uses `texts.prompt` only, runners/nb3.ts:99) | ignored (lineage only, :107) |
  | Dialogue/VO `character` | `[[Speaker: …]]` text (catalog.ts:956) | — |
  | Film | consumes media wires, not characters | — |
  So: downstream reads **wired text + at most 1-4 pictures, never chosen by angle/expression/lighting** (refs are untyped URLs).

## 6. Audio / voice reality (Q3)

- **AR-16 Import**: unified `import` kind `audio` (wav, mp3, m4a, aac, ogg, oga, flac, aif, aiff, opus; ≤200 MB;
  importKinds.ts:15-36) → `/api/import/file`, version `meta.url/format/bytes/durationSec` (nodes/import.ts:13);
  legacy `audio-import` (file/kind/gain, catalog.ts:932-945). A Character has **no audio slot**.
- **AR-17 `dialogue-tts` produces text, not sound**: execution `banana-text` (catalog.ts:950), template = "Prepare a TTS
  performance script…" (:956) → generic branch `kind:'text'` (pipelineStore.ts:2373-2376) → a text version on an `audio`
  port. `pitch` is never used by the template. `audio-mix` only lists stem text lines (:2183-2206).
- **AR-18 Providers**: settings `AIProviderID` = GOOGLE_IMAGEN, OPENAI_DALLE, STABILITY, FAL, REPLICATE, MIDJOURNEY, CUSTOM
  (types/index.ts:317-324) — **no TTS/voice provider**. The only audio generator is `/api/audio/sfx` (ElevenLabs Sound
  Effects via server env `ELEVENLABS_API_KEY`, null otherwise; pages/api/audio/sfx.ts:1-10). No TTS route exists
  (pages/api/audio has only sfx.ts). Voice cloning/TTS = new provider + route + spend guard (opinion: Gemini TTS fits
  the existing Google key; ElevenLabs needs a settings key, not env).

## 7. Proposed `CharacterBible` (Q4)

Stored in `params.bible` of the Character card (versioned, JSON-safe; pictures/audio = `/generated/imp-*` URLs, never data URLs).

```ts
interface CharacterBible {
  v: 1;
  identity: { name: string; aliases?: string[]; role?: RoleId; gender?: string; ethnicity?: string; notes?: string;
              personality?: string; want?: string; need?: string; arc?: string };
  physical: { heightCm?: number /* 30–260, shown cm + ft/in */; build?: 'slim'|'average'|'athletic'|'heavy'|'stocky'|string;
              headsTall?: number /* 6–9 */; proportions?: string; marks?: string };
  ages: AgeStage[];            // ≥1; one is `default`
  looks: Look[];               // face / hair / make-up / wardrobe variants, each may bind to an age stage
  voice: { refs: VoiceRef[]; style?: VoiceStyle; accent?: string; language?: Lang; pitchSemitones?: number /* -12..12 */;
           pace?: Pace; timbre?: string; providerVoiceId?: string };
  style: { lockNodeId?: string /* wired Style DNA */; artStyle?: ArtStyle; keywords?: string[]; avoid?: string[] };
  refs: RefPicture[];          // approved reference pictures, tagged
  lineup?: { withNodeIds: string[] } // other Characters for the height chart
}
interface AgeStage { id; label; ageYears: number; era?: string; heightCm?: number; notes?: string; default?: boolean }
interface Look { id; label; ageId?: string; face?: string; hair?: string; makeup?: string; wardrobe?: string; props?: string }
interface VoiceRef { id; url: string /* audio import */; label?; durationSec?; ageId?; consent?: boolean }
interface RefPicture { id; url: string; approved: boolean; ageId?; lookId?;
  angle?: 'front'|'3q-left'|'3q-right'|'profile-left'|'profile-right'|'back'|'top'|'low';
  shot?: 'face'|'bust'|'half'|'full'; expression?: Emotion; lighting?: LightPreset; source: 'import'|'generated'; fromNodeId?: string }
```
- **AR-19 Flow rule**: one pure `bibleFor(node, request)` (new lib/character/bible.ts) returns `{line, pictures[≤N]}` for
  a request `{ageId?, lookId?, angle?, expression?, lighting?, budget}` — picks approved refs by best tag match, falls back to
  front/default. Every consumer (Generate, Sheet, Camera Angle, Light Room, Edit character, Key Visual, Storyboard, Film poster)
  calls it instead of reading `version.image`. The version stays the compact line (keeps Prompt `{var}` working).
- **AR-20 Minimal node set (opinion)**:
  - **Keep & extend `character-profile` = Character (bible)**: holds the bible, panel gains Physical / Ages / Looks / Voice /
    References grid (angle×expression×lighting) / Lineup (reuse `ProportionScaleChart` with each character's heightCm).
  - **Keep `character-sheet-gen`** but give it a runner (bible-aware prompt, all relevant refs, emotion options aligned, a
    layout per Asset Creator board incl. `time-evolution`, `proportion-lineup`, `style-board`) and an **"Add to bible"** action
    that writes outputs into `bible.refs` tagged by layout panel. This replaces the Studio's "Generate Board".
  - **Keep `style-dna`**, add a runner: version = compact style line (`artStyle, filmStock, keywords; avoid …`) + first ref
    picture + `meta.refs`; bible `style.lockNodeId` points to it (or Style wire into Character).
  - **Merge the Asset Creator recipes into Character presets** (`WORKFLOW_RECIPES` → sheet/bible presets); the Home studio
    becomes a thin front door that creates the same Character card (no second data model).
  - Add `voice` port (out: audio) on Character only after a real TTS route exists; `dialogue-tts` reads `bible.voice`.
  - Add `character` input to Light Room; make Camera Angle / Edit character send `bibleFor` pictures.

## 8. Migration of existing projects (Q5)

- **AR-21** No load-time writes: `bibleOf(params)` = `params.bible ?? fromLegacy(params)` where `fromLegacy` maps
  name/role/age→ages[0].ageYears/gender/appearance→physical.proportions+looks[0].face/wardrobe→looks[0].wardrobe/
  voiceStyle+accent→voice/refs→refs[] (approved:true, angle unknown). Writing happens on the first edit (one undo step).
  characterVersion keeps the same `text`, so existing Generate/Prompt outputs stay up to date (no runKey churn).
- **AR-22** Asset-graph plates already on disk: in `loadedGraph`, a legacy `image-import` whose `params.file` is a picture and
  has no version gets a version (ingested via existing autosave picture ingest) and, when wired to a sheet in an asset plate,
  its URL is appended to the Character's `refs`. Invalid upscale params are dropped; sheet `emotion` mapped
  (determined→determination, calm→neutral, joyful→joy, …).
- **AR-23** Home: `ars-asset-creator-v1` stays readable; "Open in Workshop" uploads inline refs through `/api/import/picture`
  first and writes a full bible (all fields of AR-10) into `character-profile.params.bible` + `params.refs`. Saved packs
  (prompt-only spec, AR-5) cannot be migrated beyond the prompt text — say so in UI.

## 9. Lane split with disjoint files (Q6)

| lane | owns (exclusive) |
|---|---|
| **BIBLE-CORE** | NEW lib/character/{bible.ts, bibleMigrate.ts, bibleRefs.ts}; lib/pipeline/characterRefs.ts; lib/pipeline/runners/character.ts; NEW lib/pipeline/nodes/character.ts (character-profile + character-sheet-gen defs moved out of catalog); tests/lib/character-bible*.test.ts |
| **BIBLE-PANEL** | components/workshop/nodePanels/CharacterPanel.tsx (+ NEW CharacterBible*.tsx/.module.css); components/home/ProportionScaleChart.tsx (move to components/shared/ + re-export) |
| **SHEET+STYLE** | NEW lib/pipeline/runners/{characterSheet.ts, styleDna.ts}; NEW nodePanels/StyleDnaPanel.tsx |
| **CONSUMERS** | lib/pipeline/generatePlan.ts; runners/cameraAngle.ts; runners/lightRoom.ts + nodes/lightRoom.ts; runners/nb3.ts + lib/nb3/editModes.ts (edit-character) |
| **STUDIO-BRIDGE** | lib/assets/assetCreatorGraph.ts; components/home/AssetCreatorStudio.tsx (+.module.css); components/home/assetCreatorStore.ts; tests/lib/assetCreatorGraph.test.ts |
| **VOICE** (after provider decision) | NEW pages/api/audio/tts.ts, lib/audio/tts.ts, runners/dialogueTts.ts |
| **parent** | lib/pipeline/catalog.ts (merge block), stores/pipelineStore.ts (loadedGraph migration AR-22), lib/pipeline/runners/index.ts, types/index.ts (AIProviderID), stores/settingsStore.ts |

Contract first: BIBLE-CORE publishes `CharacterBible`, `bibleOf`, `bibleFor` types before other lanes start.
