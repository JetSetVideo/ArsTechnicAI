# R14 — Character Bible: SPEC (APPROVED by the user 2026-12-16 with the defaults of §8 — binding)

Evidence: docs/r14-assets/reports/ (bugs.md BUG-1..12, architect.md AR-1..23, voice.md VO-1..36,
users/bible-expert.md BX-1..12, users/concept-artist.md CA-1..12, users/director.md DR-1..7). All measured on :3010, 0 spend.

## 0. The ask, rewritten
Turn the Asset Creator into the front door of ONE reusable **Character Bible** that lives on the canvas. A user imports
reference pictures AND voice samples, sets structured parameters (height, build, age stages, looks: make-up / hair /
wardrobe, voice, style), and produces a consistent set of boards — hero master, turnaround, expressions, height lineup
with other characters, looks, lighting matrix, age stages — that every downstream node (Generate, Edit, Light Room,
Camera Angle, Film) can consume without retyping. Fix the Style DNA / Character / Character Sheet chain so what the user
sets is what the model receives.

## 1. What is broken today (root causes, measured)
| ID | Symptom the user sees | Root cause |
|---|---|---|
| BUG-1 (P0) | Sheet prompt reads ", years old. Wearing . Pose: ." | Sheet template fills name/age/look/wardrobe from its OWN empty fields, not the wired Character (catalog.ts:530) |
| BUG-2/3 (P0/P1) | Style DNA "does nothing", or sends old values | No runner: style reaches the sheet only after a manual Run of Style DNA, and stays stale after edits (pipelineStore.ts:2175-2233) |
| BUG-4 (P1) | Style DNA text is a raw settings dump; "Always avoid" sent as positive text; sheet adds a contradicting "cinematic style" | No style compiler, no negative channel (types/pipeline.ts:400) |
| BUG-5, AR-14 (P1) | Character with 3 pictures sends 1 | characterRefs.ts:76-79 keeps the first ref only; Camera Angle drops character pictures; Edit "Character & expression" ignores the character input; Light Room has no character input |
| BUG-7, DR-1, VO-9 (P1) | Cannot wire an Import (pictures or voice) into Character | Character's only input is `script` (catalog.ts:501) |
| BUG-8, CA-4 (P0) | Asset Creator → Open in Workshop: no picture reaches the sheet; Upscale says "Wire a picture first" | Graph uses legacy `image-import` with the picture only in a param and no version (assetCreatorGraph.ts:636-643); refs 2-5 dropped |
| BUG-9, AR-6..10, BX-3/4/9 | Workshop graph contradicts the studio | 424-char compiled prompt stuffed into the sheet's appearance; empty age → 35; build written into gender; identity ×3, style ×3; heights, age stages, angles, lighting, aspect, emotions 2..n, voice all lost; invalid emotion ids in 6/7 recipes |
| CA-7 | "Safe" recipe mode still changes lighting/camera/board/styles | merger overwrites non-text controls |
| BUG-10, CA-5 | Save Asset Pack keeps only a prompt | no pictures/voices/params stored; packs > 200 KB pictures dropped (fileStore.ts:191-203, code-read) |
| VO-5..8 | "Dialogue/VO", "Music", "SFX", "Mix" output text on audio ports; Film export never sends a soundtrack | no TTS route; runners are text calls |
| DR-5 | Generate with 3 characters labels every picture "Character (character)" | generatePlan.ts:503 |
| DR-7 | Film audio input keeps one wire | `mix` port not multi |

## 2. Vocabulary (UI = code = docs)
| Term | Definition |
|---|---|
| **Character Bible** | the `character` node's structured record: identity, body, ages, looks, voice, style, consent, approved references. |
| **Identity lock** | 3-12 ordered traits that must never change (e.g. "freckles across the nose; left eyebrow scar"). |
| **Reference** | an imported or generated picture attached to the bible, tagged by `view`, `expression`, `look`, `light`, `age`. |
| **Hero master** | the ONE approved reference every later board receives first. Regenerating it marks boards 2-9 *stale*. |
| **Board** | a deliverable picture set produced from the bible (§4). Changes exactly one axis vs the hero master. |
| **Look** | a named variant of make-up + hair + wardrobe (Look A "Natural", Look B "Smoky"…). |
| **Age stage** | the same person at another age (years + what changes), identity lock kept. |
| **Lineup** | height comparison of several bibles on one baseline, proportional to `heightCm`. |
| **Lighting matrix** | the hero master (or a look) rendered under N light set-ups. |
| **Voice profile** | voice samples + parameters + consent; a test line renders a preview. |
| **Cast** | the set of bibles in a project (Generate/Film read names, refs, voices from it). |
Retired: "Asset Pack" (→ saved bible), "Bible notes (not sent)", separate studio-only data model.

## 3. The Character Bible (data model, units, prompt phrase)
One phrase per parameter, fixed order: identity → scale → look → view → expression → light → style → layout. Free text never repeats a structured field.
| Field | Unit / range | Default | Phrase sent |
|---|---|---|---|
| name | 1-60 chars | — | `Character: {name}.` |
| identityLock[] | 3-12 items | — | `Identity lock (never change): {a; b; c}.` |
| heightCm | 40-250 cm, shown with ft/in | 175 | `{cm} cm ({ft}′{in}″) tall` |
| headsTall | 3.5-9.5 (from age if unset) | adult 7.5 | `{n} heads tall` |
| build | slim/average/athletic/heavy/muscular | average | `{build} build` |
| ageYears + ageStages[] | 0-110 y; 1-8 stages {years, delta} | 30; 3 stages | `Same person at {age} years old: {delta}. Keep the identity lock.` |
| skinTone, eyes, hair | Monk 1-10, enums/text | — | `skin tone Monk {n}, {eye} eyes, {hair} hair` |
| looks[] | {id, name, makeup, hair, wardrobe, dirt 0-3} | Look A natural | `make-up: …; wearing …` |
| view / pitch / lens | yaw 0-315 step 45 (8 named views), pitch −45..45, mm or ortho | front, 0, ortho for sheets / 85 mm portraits | `{view} view ({yaw}°), {eye level…}, {lens}` |
| expression | 8 core + custom, intensity 1-3 (ONE list for studio and workshop) | neutral 2 | `{intensity} {expression} expression, same face` |
| light | setup (flat, 3-point, rembrandt, butterfly, split, high-key, low-key, rim), key azimuth/elev°, key:fill 1:1-8:1, colour temp 1900-10000 K, time of day | flat, 45/30, 2:1, 5600 K, noon | `{setup} lighting, key from {dir} at {elev}°, key-to-fill {r}:1, {K} K` |
| style | style lock from Style DNA (compiled sentence + negatives) | project style | positive sentence + negative channel |
| voice | samples[] (0-5, 10-30 s, ≥22 kHz), engine + voiceId, language, pitch ±12 st, pace 90-220 wpm, energy 1-5, timbre tags, accent + strength 0-3, loudness −16 LUFS, test line | none | TTS params / style instruction (never in image prompts) |
| consent | {subject, scope likeness/voice, expiry, file} — required before voice cloning or a real person's likeness | none | gate only |
| refs[] | pictures with tags {view, expression, look, light, age, approved, stale} | — | sent as LABELLED references: "Reference 1 — {name} hero master", … |

## 4. Deliverables and order (each board = one click on the bible, priced before spending)
1 Hero master (4:5, approve 1 of 4) → 2 Face sheet (5 views) → 3 Turnaround (5 or 8 views, ortho, same baseline; reuse Camera Angle "Turnaround ×8", which already works — CA-12) → 4 Expressions (3×3) → 5 Lineup with the cast (21:9, heights within 2 %) → 6 Looks (front+back per look) → 7 Lighting matrix (N set-ups × selected looks/ages, one quote: e.g. 6×3×2 = 36 quoted before spend) → 8 Age stages (16:9, same pose/light) → 9 Style board (optional) → 10 Voice preview (independent, consent first).
Every board after #1 receives the hero master as reference 1 and changes ONE axis; outputs are added to the bible's refs with tags.

## 5. Flows (click budgets, measured today → target)
- **Concept artist** (3 photos + 2 voices, 172 cm, ages 20/45/70, 2 looks, 8 angles, lighting matrix): today 44 actions + ~30 repairs, matrix impossible → **≤ 14 interactions**: Home → Asset Creator → New character → drop 5 files in one zone (pictures and audio sorted automatically, rejected files named) → name → height → ages "20, 45, 70" → looks → angle preset → light set-ups → **Create character** (bible card in the current project, wired to its boards) → Run boards → confirm price.
- **Director** (3 characters 120/165/195 cm with voices, lineup, 2 scenes day-ext / night-int, Film): today ~111 actions, names typed 12×, voices impossible → **≤ 26 actions, each fact typed once**: Cast dialog (3 rows) → free lineup from the bibles' own pictures (PNG export, heights within 2 %) → 2 Generates with the cast wired once (each reference labelled by character name) → light presets incl. night interior → F to the Film; voices: each bible's test line → Film audio input accepts several wires.
- **Fix-the-chain** (existing users): Style DNA + Character + Character Sheet wired → Run Sheet once → request contains the character's age, wardrobe, identity lock, all refs (≤ model cap) and the compiled style; no empty slots; Style DNA never needs a manual Run.

## 6. Requirements (acceptance = what the judges will measure)
- **CB-01 (MUST)** Sheet/Generate/Edit/Light Room/Camera Angle read the wired bible: request prompt contains "20 years old", the wardrobe text and the identity lock; contains no `, years old`, `Wearing .`, `Pose: .`; identity and style each appear once. (BUG-1, BUG-9, BX-9)
- **CB-02 (MUST)** Style DNA compiles live: editing a keyword changes the next request without running Style DNA; "Always avoid" goes to the negative channel; no "cinematic style" contradiction. (BUG-2/3/4)
- **CB-03 (MUST)** Every bible reference reaches consumers up to the model cap, labelled "Reference n — {name} {tag}"; Camera Angle, Edit Character & expression and Light Room send them (Light Room gains a character input). (BUG-5, AR-14, DR-5/6)
- **CB-04 (MUST)** Character accepts wired Imports: pictures → refs, audio → voice samples; drop on the card works; nothing dropped silently. (BUG-7, DR-1, CA-1/2)
- **CB-05 (MUST)** Typed fields from §3 round-trip through draft save/reload and Saved versions unchanged; old Character cards read lazily (`bible ?? fromLegacy(params)`), never rewritten on load. (AR-21..23)
- **CB-06 (MUST)** Asset Creator → Create character / Open in Workshop carries ALL refs (3/3), heights, ages, looks, angles, light set-ups, aspect + count (3:2 ×4 → 4 versions) into ONE bible card + board nodes; no legacy `image-import`; no "Wire a picture first". Recipes become bible presets; Safe mode changes only fields the user left empty (diff measured). (BUG-8/9, CA-4/6/7)
- **CB-07 (MUST)** Lineup: N bibles → one picture, heights proportional within 2 %, cm + ft/in labels, built from each bible's turnaround (free local compositing, no model call) + optional AI pass. (DR-2/3, BX-8)
- **CB-08 (MUST)** Boards in §4 runnable from the bible with ONE price quote per batch (Run-all quoteRun) and stale marking when the hero master changes.
- **CB-09 (MUST)** Voice: audio Import shows a player + waveform on the card; bible voice profile with samples, parameters and consent; **free preview** with macOS `say` + ffmpeg; a metered TTS route (provider per §8 decision) behind the spend guard; Dialogue/VO produces REAL audio; Film `mix` input accepts several wires and the Film export muxes them. (VO-1..30)
- **CB-10 (SHOULD)** Lighting matrix: pick N set-ups → N Light Room variants per selected look/age in one Run, quoted first. (CA-5, BX-5)
- **CB-11 (SHOULD)** Cast dialog: create 3 bibles in one form; Generate's character input takes the cast; names/heights/ages typed once. (DR ideal path)
- **CB-12 (SHOULD)** Saved bible (old "Asset Pack") stores pictures and voices as files in public/generated (not localStorage), reloadable into any project. (BUG-10, fileStore 200 KB)
- **CB-13 (MUST, gates)** tsc ≤ baseline; all suites green; new pure modules tested (`bibleFor`, prompt compiler order, style compiler, lineup maths, migration); judges walk §5 flows at 1280×720 with faked paid routes and count clicks.

## 7. Scope
In: CB-01..CB-13. Backlog (R15): voice cloning UI beyond consent capture, lip-sync/visemes, 3D turnaround, music/SFX real audio, ElevenLabs SFX spend metering fix (VO-34), Generate Board on Home moved to the Workshop route (BUG-11 unverified).

## 8. Decisions (APPROVED: all defaults)
1. **TTS provider** — default: **Gemini TTS** with the Google key already in Settings (~$0.0135/spoken min, 30 voices + voice design; prices double 1 Jan 2027). Alternative: ElevenLabs (key already in .env.local, ~$0.04-0.07/min, easier cloning). OpenAI TTS is being shut down 6 Jan 2027 → no.
2. **Voice cloning in R14?** — default: **no** (consent record + samples stored; cloning in R15), because Gemini cloning needs a recorded consent sentence by the same adult.
3. **Home studio** — default: keep it as the front door that creates the bible in the current project (no second data model).

## 9. Build plan (after approval)
CORE alone first (bible model + `bibleFor` + prompt/style compilers + migration + CONTRACT), then lanes with disjoint files:
BIBLE-PANEL (Character card + inspector, refs/voices/looks/ages UI), SHEET+STYLE (Sheet runner, Style DNA compiler, boards §4, stale marks),
CONSUMERS (Generate labels, Camera Angle, Edit, Light Room character input, lighting matrix), STUDIO-BRIDGE (Home studio → bible, recipes as presets, Safe mode, saved bibles, Cast dialog, lineup),
VOICE (card player/waveform, voice profile, local preview route, TTS route + spend, Dialogue/VO real audio, Film multi-audio + mux).
Then persona judges (concept artist, director, bible expert, keyboard/a11y, legacy-data steward) → fix unit by theme → lead walk → commit.
