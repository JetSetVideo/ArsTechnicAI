# R14 — Bible expert (character design / model-sheet supervisor / casting)

Role: senior character designer + model-sheet supervisor + casting director. Read-only. Evidence = file:line or the measured
walk `~/.hermes/cache/scratch/r14/bible/walk.js` (own headless Chrome, 1440×900, :3010/home → Asset Creator, all paid
routes faked; **0 model calls made** — Generate was refused by the key gate first). Screens: `artifacts/r14-assets/shots/bible-expert/01…07`.
Opinions are marked *(opinion)*. IDs BX-n.

---
## 1. Vocabulary (what a production character bible contains)

| Term | Meaning in production | What the model needs from it |
|---|---|---|
| **Character bible** | The one versioned package that defines a character for every department: identity, look, scale, variants, performance, voice, rights. | One object downstream nodes can wire in (text block + labelled reference pictures + audio refs). |
| **Identity lock** | The invariants that must never drift: face geometry (eye spacing, nose, jaw, ears), skin tone, eye colour, hairline, scars/moles/tattoos, height, build. | A short ordered list of "always" facts + 1 **hero master** picture sent as the first reference on every call. |
| **Hero master** | The approved, neutral, frontal (or ¾) high-res picture everything else is derived from. Approved = locked; never regenerated silently. | First ref, labelled "IDENTITY — match exactly". |
| **Reference set** | Curated pictures by purpose: identity (face), body, wardrobe, hair, make-up, style, scale. Each tagged with purpose + angle + condition. | Labelled refs (`Nb3Op.refs` pattern) instead of an anonymous array. |
| **Turnaround** | Same pose (A-pose/T-pose or neutral stand), same scale, same baseline, orthographic, flat light. | Fixed panel order + "same height, same baseline, orthographic, no perspective". |
| **Turnaround angles (standard names)** | 8-view: **Front (0°)**, **¾ front L (45°)**, **Profile L (90°)**, **¾ back L (135°)**, **Back (180°)**, **¾ back R (225°)**, **Profile R (270°)**, **¾ front R (315°)**. 5-view sheet = Front, ¾ front, Profile, ¾ back, Back. Plus vertical: **eye level**, **high (+30°)**, **low (−30°)**; head-only: **top / under-chin**. | Yaw in degrees + pitch in degrees, named once. |
| **Expression set** | Face sheet, same angle/light: Neutral, Joy, Sadness, Anger, Fear, Surprise, Disgust, Contempt (Ekman 7 + neutral) → then story-specific (Determined, Weary…). Intensity 1–3. Plus **visemes** (A/E/I/O/U/M-B-P/F-V) for lip-sync. | "Same face, same head angle, same light; only the expression changes." |
| **Height chart / lineup** | All cast side-by-side on ONE baseline, barefoot or in shoe-height noted, grid lines every 10 cm (or 6 in), head-line labels, heights in **cm with ft/in in brackets**; shoe lift stated. | Absolute heights + ratio to tallest + "heads tall" + shared baseline + horizon at camera height. |
| **Build / proportion in heads** | Body length in head units: child 4–5, teen 6–7, realistic adult 7–7.5, heroic 8, fashion 9. Plus build: ectomorph/mesomorph/endomorph or BMI band, shoulder-to-hip ratio. | "7.5 heads tall, broad shoulders (shoulder ≈ 2.2 head-widths)". |
| **Age stages** | Named ages (e.g. 8, 16, 30, 55, 80) with what changes (bone structure growth, skin, hair grey %, posture) and what never changes (eye colour, ear shape, marks). | Per stage: age in years + delta list + identity lock repeated. |
| **Variants: make-up / hair / wardrobe** | Look IDs per scene: **Look A (day)**, **Look B (gala)**, **Injury/dirt pass (0–3)**, hair state (dry/wet/windswept/up). Continuity bible: which look in which scene. | Variant = identity lock + one changed layer ("same person, only wardrobe changes to …"). |
| **Lighting conditions set** | A matrix of fixed set-ups on the hero master: **flat/neutral (reference)**, **key/fill/rim** classic 3-point, **Rembrandt**, **butterfly**, **split**, **high-key**, **low-key**; **times of day** (dawn, noon, golden hour, blue hour, night-moon, night-practical); **practicals** (candle 1900 K, tungsten 3200 K, fluorescent 4000 K, daylight 5600 K, neon). Key:fill ratio (2:1 … 8:1), key azimuth/elevation. | Colour temperature K + key direction + ratio + "skin tone and identity unchanged". |
| **Voice profile** | Casting description: **pitch range** (Hz, e.g. F0 95–180 Hz), **timbre** (breathy, gravelly, nasal, resonant, bright), **accent** (named + strength 0–3), **pace** (words per minute), **energy** (1–5), **age read**, **reference clips** (3–5 clean takes, 10–30 s each, 48 kHz mono), **do/don't** lines. | TTS: voice id or cloned-voice ref + style words + wpm; image models: nothing (keep out of picture prompts). |
| **Consent / rights** | For real people / actors: likeness release, voice-cloning consent (scope, duration, media, revocation), source of each reference (own / licensed / public domain + licence), minors flag. | Gate: no clone/likeness run without a consent record on the bible. |

## 2. Parameter table (units, ranges, defaults, exact prompt phrase)

| Param | Unit / type | Range | Default | Exact phrase injected |
|---|---|---|---|---|
| name | text | 1–60 ch | — | `Character: {name}.` |
| identityLock | ordered list | 3–12 items | — | `Identity lock (never change): {items; joined by "; "}.` |
| heightCm | cm (shown + ft/in) | 40–250 | 175 | `{heightCm} cm ({ft}′{in}″) tall` |
| headsTall | heads | 3.5–9.5, step 0.5 | from age (adult 7.5) | `{headsTall} heads tall` |
| build | enum + slider | slim / average / athletic / heavy / muscular; shoulder:hip 0.8–1.6 | average | `{build} build` |
| ageYears | years | 0–110 | 30 | `{ageYears} years old` |
| ageStages[] | years[] + delta text | 1–8 stages | 3 (young/prime/old) | `Same person at {age} years old: {delta}. Keep {identityLock}.` |
| skinTone | Monk scale 1–10 or hex | 1–10 | — | `skin tone Monk {n}` |
| eyeColour / hair | enum / text | — | — | `{eye} eyes, {hairColour} {hairStyle} hair` |
| makeupLook | look id + text | A–Z | A (none/natural) | `make-up: {text}` |
| wardrobeLook | look id + text | A–Z | A | `wearing {text}` (variant: `same person, only the outfit changes to {text}`) |
| dirtDamage | level | 0–3 | 0 | `{none/light/heavy/extreme} dirt and wear` |
| view (yaw) | degrees | 0–315 step 45 | 0 | `{viewName} view ({yaw}°)` |
| pitch | degrees | −45…+45 | 0 | `{eye level / high angle / low angle}` |
| lens | mm | 24–135 / ortho | ortho for sheets, 85 for portraits | `{mm}mm lens` / `orthographic, no perspective distortion` |
| expression | enum + intensity | 8 core + custom; 1–3 | neutral, 2 | `{intensity word} {expression} expression, same face` |
| lightSetup | enum | flat, 3-point, rembrandt, butterfly, split, high-key, low-key, rim | flat | `{setup} lighting` |
| keyDirection | azimuth°, elevation° | 0–360, 0–90 | 45, 30 | `key light from {front-left…} at {elev}°` |
| keyFillRatio | ratio | 1:1–8:1 | 2:1 | `key-to-fill {r}:1` |
| colourTemp | K | 1900–10000 | 5600 | `{K} K {candle/tungsten/daylight} light` |
| timeOfDay | enum | dawn/noon/golden/blue/night | noon | `{timeOfDay} light` |
| background | enum | neutral grey 18 %, white, green, context | grey 18 % | `plain 18% grey background` |
| aspect / size | ratio + px | per board (§3) | per board | (API params, not prompt text) |
| voice.pitchHz | Hz F0 range | 70–400 | from age/gender | (TTS param) `pitch {low/mid/high}` |
| voice.timbre | tags | breathy, gravelly, nasal, resonant, bright, husky | — | TTS style `{tags} voice` |
| voice.accent | text + strength | 0–3 | 0 | `{strength} {accent} accent` |
| voice.paceWpm | wpm | 90–220 | 150 | `speaks at ~{wpm} words per minute` |
| voice.energy | 1–5 | 1–5 | 3 | `{calm…intense} delivery` |
| voice.refClips[] | audio files | 0–5, 10–30 s, ≥22 kHz | 0 | (clone/ref input) |
| consent | record | likeness/voice, scope, expiry | none | (gate, never prompt) |

Rule *(opinion, industry practice)*: each param produces ONE phrase in ONE fixed order (identity → scale → look → view → expression → light → style → layout); free text never duplicates a structured field.

## 3. Standard deliverable set + production ORDER

| # | Board | Pictures | Aspect | Depends on |
|---|---|---|---|---|
| 1 | **Hero master** (neutral, frontal or ¾, flat light, grey bg) | 1 approved (from 4 candidates) | 4:5 (1024×1280) or 1:1 | refs + identity lock |
| 2 | **Face identity sheet** (front, ¾ L, profile L, ¾ R, close) | 1 board or 5 singles | 16:9 / 1:1 each | #1 |
| 3 | **Full-body turnaround** (5 or 8 views, same baseline, ortho) | 1 board (+8 singles optional) | 16:9 (5-view) or 21:9 (8-view) | #1 (+#2) |
| 4 | **Expression sheet** (8 core ×1 intensity; +visemes) | 1 board 3×3 or 9 singles | 1:1 / 3:2 | #1, #2 |
| 5 | **Height chart / lineup** with other cast | 1 | 21:9 | #3 of every cast member + heights |
| 6 | **Wardrobe / hair / make-up variants** (Look A…N) | 1 per look (front + back) | 4:5 / 3:2 | #3 |
| 7 | **Lighting matrix** (hero master under 6–9 set-ups / times of day) | 6–9 tiles | 1:1 each or 3×3 board 1:1 | #1 (+#6 per look) |
| 8 | **Age stages** (3–5 ages, same pose/light) | 1 board or N singles | 16:9 | #1, #3 |
| 9 | **Style board** (only if the show has several renders) | 1 | 16:9 | #1 |
| 10 | **Voice profile** (text + 3–5 ref clips + 1 test line) | audio | — | independent; consent first |

Order rationale: every later board must receive the **approved hero master** as its first labelled reference (identity),
the turnaround as body/scale reference, and change exactly ONE axis (view, expression, look, light, age). Regenerating the
master invalidates (marks stale) 2–9 — like Run-all freshness keys already do for Generate (skill: `meta.batchKey`).

## 4. Walk of the current Home Asset Creator (sandbox, 0 spend)

Measured (walk.js `controls` inventory + body text):
- Layout: 6 recipes, 5 stage tabs (01 Sources & Restore … 05 Render & Library) — shot 01. Clicking **Turnaround** recipe in Safe mode ADDED "Photorealistic Studio" to the already-selected "Archival Photo HD" → compiled prompt says `Visual style: Archival Photo HD, Photorealistic Studio` (two conflicting styles on a model sheet) — shot 02/04.
- Inputs: one file input, `accept=image/*` (AssetCreatorStudio.tsx:629-630), max "0/5 attached". **No audio input anywhere** (only a text field "Voice & Speech · Saved in Asset Pack", :865-872).
- Identity: free-text "Age & Era", "Build & Proportions (e.g. 168 cm…)", clothes, marks (assetCreatorGraph.ts:148-155). Height exists ONLY in the lineup rows (`heightCm`, :191, defaults 176/164 at :290-291), not on the character.
- Lineup: SVG chart in cm, grid 0–200 cm, label "Companion / Re" truncated (walk text); no ft/in, no heads, no shoe lift, no pictures of the cast on it (ProportionScaleChart.tsx:32-79 draws bars + a head circle).
- Views: 7 chips (Front, 3/4 L, 3/4 R, Side profile, Back, Close-up face, Full body) — no 8-view, no ¾-back, no pitch.
- Expressions: 10 mood chips (Neutral…Alert) — not the Ekman set, no intensity (catalog sheet node has 16 + intensity, catalog.ts:536-540: two vocabularies).
- Lighting: ONE select of 6 (assetCreatorGraph.ts:122-127) — no matrix, no K, no key direction/ratio, no practicals. Lens: 5 options (:131-135).
- Aspect presets: 16:9, 3:2, 1:1, 4:5, 21:9, 9:16 (:34-39) — good match with §3.
- Footer shows `Nanobanana imagen-3.0-generate-002 · 1536×864 · 0 refs`; Generate Board → toast "Add an API key in Settings → Models" (shot 07), network calls = 0. Generate posts to `/api/generate` with an unlabelled `referenceImages` array (:186-197).
- Compiled prompt with name empty still reads as a full model-sheet prompt (no "Subject") — generation is allowed with no identity at all.

Studio → Workshop hand-off (assetCreatorGraph.ts):
- Only `refs[0]` is passed (AssetCreatorStudio.tsx:349-350): references 2–5 are lost.
- Uses legacy `image-import` (catalog.ts:708 `legacy: true`).
- Style DNA gets `artStyle` from a 4-way substring guess on the FIRST style only (:674-690).
- Character: `age: parseInt(age) || 35` (:700) — empty age silently becomes 35 (catalog default is 30, catalog.ts:507); build goes into `gender` (:701); voice into `accent` (:704); no height, no refs, no looks.
- Sheet: `appearance = compiledPrompt` (:714) AND the character wire → identity text twice; template adds `{artStyle}` again (catalog.ts:530); layouts style-board / time-evolution / lineup all map to `turnaround` (:715); lighting, lens, views, aspect not mapped.
- Catalog `character-profile` (catalog.ts:496-516) has no height, heads, build, refs port, looks, age stages, voice sample, consent; `character-sheet-gen` has ONE `ref` port "Face ref" (:527).

## 5. Findings (BX-n)

- **BX-1 (MUST)** No voice import: the only file input accepts `image/*` (AssetCreatorStudio.tsx:629-630); voice is a free-text line. The user's A1 ask (import voices) is unmet in Studio and in `character-profile`.
- **BX-2 (MUST)** No identity lock / hero master: nothing marks one picture as approved master; Generate sends an unlabelled ref array (:186-197) and the Workshop gets only `refs[0]` (:349-350).
- **BX-3 (MUST)** Height is not a character property: only lineup rows carry `heightCm` (assetCreatorGraph.ts:191); character height lives in free text and is dropped in the blueprint (:697-706).
- **BX-4 (MUST)** Silent fabrication: empty age → 35 in the Workshop (:700); build → `gender` field (:701).
- **BX-5 (SHOULD)** Lighting is one choice, not a matrix; no K/direction/ratio (:122-127) — A5 "different conditions" needs N set-ups from one master.
- **BX-6 (SHOULD)** Two expression vocabularies (Studio 10 moods vs catalog 16 + intensity, catalog.ts:536-540); no visemes.
- **BX-7 (SHOULD)** Angles: 7 chips, no standard 8-view naming, no ¾-back, no pitch.
- **BX-8 (SHOULD)** Lineup: cm only, no ft/in, no heads, no shoe lift, bars not pictures, label truncated ("Companion / Re").
- **BX-9 (SHOULD)** Prompt duplication & conflicts: identity text twice (appearance = compiled prompt + character wire), style injected 3× (Studio, Style DNA, `{artStyle}`), recipe adds a second style in Safe mode.
- **BX-10 (MUST)** No ordering / staleness: boards are independent runs; nothing says the turnaround was derived from the approved master or is stale after it changed.
- **BX-11 (MUST)** No consent / rights field for likeness or voice cloning (historical persons — e.g. "Marie Curie (1911)" placeholder — and actors).
- **BX-12 (SHOULD)** No looks (make-up/hair/wardrobe variants with IDs) and no age-stage list on the character (Studio has eras on the board only, :297-300).

## 6. Top-10 requirements with measurable acceptance

| # | Level | Requirement | Acceptance (measurable) |
|---|---|---|---|
| R1 | MUST | Character bible = one object (`character-profile` v2) holding identity lock, heightCm, headsTall, build, ageYears, ageStages[], looks[], refs[] (purpose + angle + condition labels), voice{…, clips[]}, consent{…}. | Save → reload → deep-equal; Studio "Save Asset Pack" and Workshop node read/write the SAME schema (1 type, unit test). |
| R2 | MUST | Import pictures AND audio into the bible (wav/mp3/m4a, ≤5 clips, 10–30 s each shown with duration). | Walk: drop 3 png + 2 wav → bible shows 3 refs + 2 clips with durations ±0.1 s; 0 clips lost on Open in Workshop. |
| R3 | MUST | Hero master: one ref flagged approved; every derived board sends it as ref #1 labelled IDENTITY. | Captured request bodies of boards 2–8: 100 % carry the master first + label. |
| R4 | MUST | Every structured param emits exactly ONE phrase (§2) in fixed order; no duplicate identity/style text. | Compiled prompt: each param phrase count = 1 (regex test over 10 fixtures); 1 style per board unless Multi-Style. |
| R5 | MUST | No fabricated defaults: empty field → omitted (not 35/30). | Blueprint test: empty age → no `{age}` phrase, no "35". |
| R6 | MUST | Production order + staleness: boards 2–9 record `from: masterVersionId`; master change marks them stale. | Change master → N derived boards show "stale" (N = count); Run-all quotes only stale ones. |
| R7 | MUST | Consent gate: voice clone / real-person likeness runs refuse without a consent record. | Fake route: run without consent → 0 calls + reason text; with consent → 1 call. |
| R8 | SHOULD | Height lineup: cm + ft/in, heads, shoe lift, shared baseline, uses each member's turnaround front picture; pulls heights from bibles. | Rendered chart: bar/picture heights proportional ±1 % to heightCm; no truncated labels (scrollWidth ≤ clientWidth). |
| R9 | SHOULD | Lighting matrix: pick N (1–9) set-ups → N tiles from the master, each with K + key direction + ratio phrase. | Choose 6 → quote shows 6 runs and 6 request bodies differ ONLY in the lighting phrase. |
| R10 | SHOULD | Standard names: 8-view yaw + pitch, Ekman-8 expressions × intensity 1–3 (+ visemes), looks A–N, age stages; one vocabulary shared by Studio and Workshop nodes. | Single source module; Studio chips and catalog options generated from it (grep: 0 duplicated option lists). |
