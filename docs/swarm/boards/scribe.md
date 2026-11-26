# Board — scribe (technical writer / lexicographer)

Owns: `docs/swarm/MD_DIGEST.md`, `docs/swarm/MD_DIGEST_2.md`, `docs/swarm/GLOSSARY.md`, this board. Read: all 57 `.md` files (893 366 bytes). States: **built** (a run is on record — LEDGER/STEPS/this session), **declared** (code exists but not reachable from the UI, or a doc says ✅ with no run), **planned** (no code).

### scribe-1 Two canons claim to be "the source of truth" and point in opposite directions   [OBSERVED] [sev: major]
- What: `HERMES_SUPERPROMPT.md` ends "This document is the source of truth for implementation order" (Phases 0–8, `npm run dev`, port 3002); `docs/merge/PROGRAM.md` is the binding protocol (Deno only, :3010, 3 rules). `lib/studio/docs/MERGE_PLAN.md` says "**The Desktop app is the base**" (Next app = donor); PROGRAM.md says the Next repo "is the real one" (studio = donor).
- Why (evidence): quoted lines in each file; LEDGER R2.1 records the studio imported into `lib/studio/` (commits `0a7a4e3`, `a86d06d`), settling the direction in PROGRAM's favour.
- When: W1; blocks W3 doc upgrade (which file wins).
- Where: `HERMES_SUPERPROMPT.md` last line; `lib/studio/docs/MERGE_PLAN.md:~14`; `docs/merge/PROGRAM.md:1-5`.
- Who: every agent reading docs first; scribe marks supersession in W3; parent confirms canon order (GLOSSARY §6).
- How: `grep -n "source of truth\|is the base\|the real one" HERMES_SUPERPROMPT.md lib/studio/docs/MERGE_PLAN.md docs/merge/PROGRAM.md`.

### scribe-2 The live workshop is undocumented; the root docs describe a retired freeform canvas   [OBSERVED] [sev: major]
- What: README, Structure, Design §9/§11, Prompt, ARCHITECTURE, DATA_ARCHITECTURE describe `components/layout/Canvas.tsx`, `NodeGraph.tsx` (7 node types), `InspectorPanel.tsx`, `FloatingToolbar.tsx`, `Timeline.tsx`, connection dots, Layers panel. None of these files exist. The product the user runs — `WorkshopFlow` with 9 stage lanes, 44 node kinds, decks/versions, layers + retouch, plates, Film order, blueprints, 22-graph workflow picker — appears only in round notes (PROJECT_INTERFACE, WORKSHOP_CRITIQUE, DIRECTOR_ANALYSIS) and the LEDGER.
- Why (evidence): `ls components/layout` = ActionLog, AppShell, DashboardLayout, ExplorerPanel, NavigationBar, SettingsModal, TopBar, index; `grep -n -i "workshop\|lib/pipeline" ARCHITECTURE.md` = 0 hits; `types/pipeline.ts:12-21` 9 stages; `lib/pipeline/catalog.ts` 44 `type:` ids.
- When: W1 finding; W3 upgrade.
- Where: README "Core Panels", Structure §3–§7, Design §2.1/§9/§11/§12, Prompt §6–§7/§11.
- Who: new contributors and agents (porter, interface-smith route by those paths); scribe in W3.
- How: commands above; MD_DIGEST.md §E.

### scribe-3 Five counts for one thing: modules 81 / 83 / 115; node types 7 / 31 / 44; tests 217 → 491   [OBSERVED] [sev: minor]
- What: Prompt.md "81 stubs", movie plan "83 modules… all with real execute functions", PROGRAM/LEDGER "115"; DATA_ARCHITECTURE/Structure "7 node types", studio "31", live catalogue 44; TEST_RESULTS 217 vs LEDGER R7 491/491.
- Why (evidence): `grep -c "^import { moduleDef" lib/modules/registry.ts` → **115**; `lib/modules/generate/image.ts:44` → `note: 'Call /api/generate with these params'` (so "all with real execute functions" is false); catalogue count above.
- When/Where: Prompt.md §11, `.hermes/plans/movie-pipeline-100-tasks.md` IMPL-003, TEST_RESULTS.md summary.
- Who: anyone quoting capability; W3 replaces counts with the command that produces them.
- How: commands above.

### scribe-4 The word map collides on the user's own words: scene, frame, plate, source, format, timeline, workshop, blueprint   [OBSERVED] [sev: major]
- What: **Scene** = Film-order entry (SceneStrip) vs "location + time-of-day" (Prompt §5, DATA_ARCHITECTURE AssetType). **Frame** = aspect ratio chip vs one image of a sequence. **Plate** = user node group (`nodeGroups.ts`) vs "static background render" (HERMES_SUPERPROMPT) vs `location-plate-gen`. **Source** = input material (user: "set sources") vs `source`/origin enum (README). **Format** = project kind (Comic, Reel…) vs `format-profile` encoding. **Timeline** = never-built multi-track editor vs Film order. **Workshop/Blueprint** mean different things in `lib/studio`.
- Why (evidence): GLOSSARY.md entries with file:line.
- When: W2 (designer names categories), W3 (docs).
- Where: GLOSSARY.md §1–§4.
- Who: designer (UI copy), frontend (field names), scribe (docs).
- How: GLOSSARY "synonyms to retire" column.

### scribe-5 Docs say Settings has 8 tabs; code has 12   [OBSERVED] [sev: minor]
- What: Structure.md §9 and Design.md §13 list Account, API Keys, Appearance, Shortcuts, Publishing, Usage, Help, About. Code: Account, AI Models, Appearance, Security, Social, Admin, Shortcuts, Search, Data, Storage, Usage, About.
- Why (evidence): `components/layout/SettingsModal.tsx:285-296`.
- Who/How: scribe W3; cartographer may list each tab's buttons (`grep -on "id: '[a-z-]*', label:" components/layout/SettingsModal.tsx`).

### scribe-6 Status columns claim "✅ Complete" for things that drop data or never ran   [OBSERVED] [sev: major]
- What: HEALTH_ERROR_SYSTEM_PLAN §9 "API endpoints ✅ Complete"; archivist-1 shows `pages/api/telemetry/events.ts` acks and drops every batch without a DB. Design §16 "Keyboard navigation ✅, focus trapping ✅" while frontend-4 shows the Create modal is a div without dialog semantics. Prompt §11 "Infinite Canvas ✅ / Node Graph ✅" for retired UIs. ARCHITECTURE "no service layer / no event bus / no error boundaries" — yet `lib/services/{GenerationService,ProjectService}.ts`, `lib/events/bus.ts`, `components/ui/PanelErrorBoundary.tsx` exist (declared; reachability unchecked).
- Why (evidence): `ls lib/services lib/events components/ui/PanelErrorBoundary.tsx`; boards/archivist.md, boards/frontend.md.
- When/Who: W3 — replace ✅/⬜ emoji with built/declared/planned + the run that proves "built".
- How: GLOSSARY §5 state words.

### scribe-7 Run instructions in four docs would break this checkout   [OBSERVED] [sev: major]
- What: README Quick start offers `npm install`; HERMES_SUPERPROMPT "`deno task dev` or `npm run dev`" on 3002; PROGRAM/evidence.md gates use `./node_modules/.bin/tsc` and `npx next build/dev` (node), while the working commands are `deno run -A node_modules/...` (skill, BRIEF) because `/usr/local/bin/node` v20.0 cannot load the ESM config and Homebrew node is broken; `lib/studio/README.md` says `cd ~/Desktop/ArsTechnicAI && ./setup.sh` — the studio now lives in `lib/studio/`, so `../ArchiveRestorer` resolves wrongly unless `RESTORER_ROOT` is set.
- Why (evidence): LEDGER R1.3 (npm install → two Reacts → `useContext` of null); arstechnicai skill "Run it".
- When/Who: W3 (README, HERMES_SUPERPROMPT, PROGRAM gates, studio README §2).

### scribe-8 Donor path and repo names are stale in 4 agent files and PROGRAM.md   [OBSERVED] [sev: minor]
- What: conductor.md, porter.md, surveyor.md, PROGRAM.md name the donor `../ArsTechnicAI` and the destination "ArsTechnicAI-app"; interface-smith.md owns `Canvas`, `InspectorPanel`, `Timeline`, `NodeGraph`, `NodeComponents` (absent); scribe.md says "over 300 KB of Markdown" (893 KB).
- Why (evidence): `ls ~/Desktop` → only `ArsTechnicAI`; LEDGER R2.1.
- Who/How: W3, one-line edits each.

## Feature taxonomy draft
For the designer's categories + design codes (U12). Every feature any doc mentions, grouped in 10 categories. Tag: **B** built (run on record: LEDGER/STEPS/BRIEF), **D** declared (code exists or doc ✅ without a run / not reachable from the UI), **P** planned. Source doc in brackets (abbrev: PI = PROJECT_INTERFACE, HI = HOME_INTERFACE, DA = DIRECTOR_ANALYSIS, WC = WORKSHOP_CRITIQUE, PSE = PROJECT_SYSTEM_EXPANSION, DATA = DATA_ARCHITECTURE…, MP = movie-pipeline plan, ST = studio README, L = LEDGER, S = STEPS.md).

### 1. CREATE — start or extend a project
- New Project modal (name, Format, Frame, Platform, Setting, Style, Genre, Length chips) — **B** [S S02–S07, BRIEF]
- Multi-select Format/Frame (`formats[]`, `aspectRatios[]`) — **D** (fields exist, UI single-select) [BRIEF, W2_PLAN]
- One New Project control in the filter bar — **B** [HI, BRIEF `DashboardLayout.tsx:734`]
- Reopen / extend an existing project (card click, dblclick) — **B** [S S16–S18]
- Asset Creator hero (prompt + format/style/count + Generate; extra params time/emotion/camera/light/composition) — **D** [HI R3]
- New Template (opens templates without prompt) — **D** [HI R2]
- Project type/audience/logline/synopsis/genre selectors, templates & presets (Hero's Journey, Manga R→L…) — **P** [PSE §1]
- Pipeline visualizer Script→…→Publish on Home — **P** [Structure §8, HERMES]
- First-run 3-step onboarding — **D** (component referenced; LEDGER R0.1 commit "first-run onboarding overlay") [Design §22]
- Studio "New" project kinds movie/TV/reel/comic/manga/music/book — **B in studio only** [ST §3.6]

### 2. SOURCES & WORLD — bring material in, define who/where
- Import local files (Explorer ↑) — **D** in workshop (not captured yet) [S "not yet captured"]; universal import + decoders — **D** [README, Structure]
- Import References / moodboard-import, palette-extract, Style DNA — **D** (catalogue nodes) [DA §3, catalog]
- Script import — **D** [catalog `script-import`]
- Characters (profile, sheet per emotion), Locations (profile, plate), Props, 3D model import (.glb/.obj) — **D** [DA §3, catalog]
- Characters & places shelf with drawing, traits, media — **B in studio only** [ST §3.6]; port to Next = **P** [BACKLOG L1]
- Reference library 160 cards + 63 cinema rules — **B in studio only**; Next **P** [BACKLOG L2]
- Character Database, Location Manager, Lore/Wiki, Mood Board grid — **P** [PSE §2, Prompt §9]
- URL import, inspiration tagger, splat/3D decoders — **P** [Structure]
- Fast frame extraction ×6.2 — **B in studio engine**; Next **P** [BACKLOG L3]

### 3. WRITE — words before pictures
- Logline, Write Script, Polish Dialogue, Script Breakdown, Prompt Lab nodes — **D** [catalog, DA §10]
- Edit text versions in place (Info tab) — **D** [WC §4b]
- Screenplay editor (sluglines, Fountain), AI co-writer, script-to-shots, script versions/diff — **P** [Prompt §10, PSE §2.2, MP 1–15]
- Shot list, storyboard frames, animatic nodes — **D** [catalog]

### 4. GENERATE — any model makes text, image, sound, music, video
- Per-node Generate, variants stacking as a deck — **D** (needs a key; none set) [WC §2, BRIEF]
- Image models Nano Banana 2 → Pro → Lite → Nano Banana; text gemini-3.8-flash… — **D** [PI 2026-09-30]
- "Nanobanana" bar sending `imagen-3.0-generate-002` — **B defect** [L R0.9, BACKLOG M1]
- Module graph generation (`gen.image` returns a note) — **D stub** [L R0.10, BACKLOG M2]
- Image→video, motion direction, frame interpolation, stabilise — **D** [catalog]
- Video/audio/3D providers (Runway, Pika, Kling, Sora, ElevenLabs, Suno, Rodin…) — **P** [Prompt §12, PSE §3]
- Provider keys per model, last-4 only; Settings → AI Models — **D** [BACKLOG M3]; studio Settings → Models **B in studio**
- Cost estimate / pre-run gate — **P** in Next [BACKLOG G2]; **B in studio** [ST §3.5]
- Loop over a range with carry (for-each-frame) — **P** in Next [BACKLOG G1]; Z Stack **B in studio**
- Batch prompts, ControlNet, LoRA, img2img, upscale (ComfyUI set) — **D** (`lib/modules`, not in workshop) [MP 101–120]
- Prompt templates (save params, apply to same type) — **D** [DA §7]

### 5. EDIT & DRAW — refine without destroying
- Layers: shape/text/image/mask/adjustment, 16 blend modes, tree with groups, drag reorder — **B** (R7.5 LayerTree, 25 tests) [L R7.5, WC §4]
- Layer Editor modal (draw by drag, resize, text) — **D** (not verified, L R7) [WC §3.2]
- Include/Exclude masks → edit-prompt directives — **D** [WC §3.3]
- Retouch tab (14 ops incl. Focus) — **B** (tab opened S11) / ops **D** without key [S S11, DA §4]
- Format & size: re-crop, resize 512–2048, re-encode PNG/JPEG/WebP, always new version — **D** [WC §4b]
- Flatten → new version with lineage — **D** [WC §4]
- Versions: pin, label, select active, duplicate as draft, download — **D** [DA §5]
- Freehand brush, lasso/polygon masks, rotation handle, snapping, A/B compare — **P** [WC §5, DA §9]
- Background removal, segmentation, colour analysis slider, inpaint/outpaint — **P** [README modules, HERMES Phase 2]

### 6. SEQUENCE & MONTAGE — order and cut
- Film order: + Add scene, reorder, per-scene seconds, transitions (14), runtime — **B** (Add scene S13) / rest **D** [S S13, DA §6]
- Strip → Sequence execution (render the cut) — **P** [DA §9 #1]
- Montage stage nodes: sequence, montage notes — **D** [catalog]
- Subtitles: subtitle-gen, caption-style, overlay-text nodes — **D** (not captured; no key) [catalog, S "not yet captured"]
- Multi-track timeline, J/K/L shuttle, waveform, ffmpeg.wasm playback — **P** [README, Prompt §7, ARCHITECTURE §1.5]
- Comic layout (panels, balloons, captions, SFX lettering) — **P** in workshop [Prompt §4.4, Structure `assembly-comic-layout`]; `asm.comic.layout.v2` **D** [MP ART-013]
- Scene continuity checks (eyeline, 180°, palette drift) — **P** [DA §6]

### 7. SOUND — voice, music, effects
- Audio import, dialogue TTS (emotions), music, SFX, mix with ducking — **D** [catalog, DA §3]
- `/api/audio/sfx` route — **D** [Structure]
- Voice cloning, waveform, multi-track mixing — **P** [PSE §3.2, HERMES Phase 4]

### 8. PUBLISH & DELIVER — out of the studio
- Top-bar Publish button — **D** (opened S15; effect not verified) [S S15]
- Delivery stage: format profile, transcode, thumbnail, publish nodes — **D** [catalog]
- Project menu Export JSON — **B** [PI 1440 pass]
- Home Export button — **D** [HI R2]
- Platform format profiles (TikTok…LinkedIn) — **D** [README, `lib/formats/profiles.ts`]
- Direct posting, scheduling, analytics, post state machine — **P** [Prompt §11, PSE §5.2]
- `.arsproj` bundle, `.arsflow` file — **P** [DATA §4, WC §5 #10]; studio `out.render` encodes MP4 — **B in studio** [ST 2.2.0]

### 9. LIBRARY & ORGANISE — find, reuse, navigate
- Blueprints: open from Home → new project; replace / add beside / save from workshop — **B** [L R5.2–R5.3]
- Choose a starting workflow (22 graphs) — **B** [S S08–S09]
- Explorer tree, 36 px rail, search (Files/Google/suggestions, ≤3 matches) — **B** [PI 1440 pass]
- Stage lanes, plates (⌘G), SelectionBar, marquee, focus double-click, pinch/zoom contract — **B** [L R6.1–R7.4]
- Node viewers bank, pipeline map — **B** [PI 2026-09-30/10-02]
- One History (undo/redo sentences, `window.__arsHistory`) — **B** [PI "one history"]
- Add node menu — **B** [S S14]
- Faceted filters (type/status/platform/source/date) — **D** partial (platform/source/sort) [Structure §8, PSE §6]
- Studio Library (cross-project characters/styles), idea boards — **P** [DA §2, §9]
- Minimap ✅, marquee ✅ — WC lists ❌ → stale

### 10. SYSTEM — accounts, sync, safety, telemetry, look
- Degraded mode banner (strip, leaves after 2.5 s) — **B** [HI, L R2.4]
- Wordmark (OKLCH "AI" cycle) — **B** [L R5.3]
- Sign-in (JWT, Google OAuth landing), rate limits — **B** [L R2.5, R3.3]; NextAuth pages — **D** (don't populate session) [BACKLOG A3]
- Device sync (Mac ↔ Ubuntu ↔ OneDrive), conflict copies, Load latest — **B** [L R3.4–R4.2]
- Data integrity check — **B** [L R4.5]; "Delete All Data" — **D no-op** [BACKLOG S4]
- Settings 12 tabs; Appearance knobs (density/roundness/glow/contrast/speed), double-click speed, node viewers, pipeline map — **D/B mixed** [Design §4, L R7.4]
- Telemetry pipeline / client signature — **D** (events dropped without DB) [HEALTH, archivist-1]
- W5H event log (chronicler/archivist) — **P** (W1 build) [BRIEF U7]
- Display profiles mobile/tablet/desktop/lab — **B in studio only** [ST §3.7]
- Multiplayer, comments, shared versions — **P** [PI "not built yet"]

## Docs drift
Each line: doc → claim → truth (evidence). Full per-file detail in `MD_DIGEST.md` / `MD_DIGEST_2.md`.
1. README.md → Workshop = Canvas + NodeGraph + FloatingToolbar + Timeline → retired; workshop = `WorkshopFlow` lanes/nodes/Film order (`ls components/layout`, LEDGER R5.1).
2. README.md → 16 Zustand stores incl. nodeStore/modulesStore/techniquesStore/profileStore/agentsStore/socialStore → those 6 do not exist; `pipelineStore`, `productionStore`, `syncStore`, `dashboardStore`, `projectsStore` exist and are undocumented (`ls stores`).
3. README.md / HERMES_SUPERPROMPT.md → `npm install`, `npm run dev` → forbidden (LEDGER R1.3; PROGRAM "Install with Deno, never npm").
4. README.md / ARCHITECTURE.md → provider calls direct from the browser with user keys → keys are server-side (`.ars-settings.json` mode 600, OFFLINE_SYNC; guardian).
5. README.md / Prompt.md / Structure.md → image generation = Google Imagen ✅ → workshop calls Gemini image models (Nano Banana 2…) (PROJECT_INTERFACE 2026-09-30); Home bar still sends `imagen-3.0-generate-002` (LEDGER R0.9).
6. Structure.md → files `components/layout/{Canvas,NodeGraph,InspectorPanel,FloatingToolbar,Timeline}.tsx` → absent.
7. Structure.md / Design.md §13 → Settings 8 tabs → 12 tabs (`SettingsModal.tsx:285-296`).
8. Design.md → TOC 19 sections, body 24; §24 sub-heads numbered 19.x.
9. Design.md §9/§11 → canvas = connection dots, group contour stripes, Layers panel via FloatingToolbar → retired; live canvas spec lives in LEDGER R6–R7 + skill. `.claude/agents/scribe.md` and accessibilist.md cite Design §9/§7 as the canvas spec.
10. Design.md §3.1 → fixed radii `--r-md: 10px` → `styles/globals.css:502` `--r-md: calc(var(--r-base) * 1.75)`.
11. Design.md §16 → keyboard navigation ✅, focus trapping ✅ → Create modal and Settings have no `role="dialog"` (frontend-4, accessibilist).
12. Design.md §3.1 media colours (`--t-image` pink, `--t-video` purple…) vs workshop **stage** colours in `lib/pipeline/catalog.ts:228-238` (Moodboard #f59e0b, Script #6366f1, World #22c55e, Storyboard #0ea5e9, Visuals #a855f7, Motion #ec4899, Audio #14b8a6, Montage #f97316, Delivery #84cc16) → two colour systems, neither documented against the other.
13. Prompt.md → duplicate section numbers §10–§12; "Module Registry ✅ 81 stubs" → 115 (`registry.ts`).
14. Prompt.md §4 / Design.md §2.1 → top-bar modes Create/Rework/Comic/Video/3D → not in TopBar.
15. ARCHITECTURE.md → no service layer, no event bus, no error boundaries → `lib/services/*`, `lib/events/bus.ts`, `components/ui/PanelErrorBoundary.tsx` exist (reachability not checked = declared).
16. ARCHITECTURE.md §2.3 → canvas conflicts last-write-wins → sync keeps both, conflict copy, never deletes (OFFLINE_SYNC, LEDGER R3.5).
17. DATA_ARCHITECTURE.md → persistence `/storage/projects/{id}/…`, 7 node types, `scene` = location → `.ars-data/*.json` + `public/generated/`; 44 pipeline node kinds; scene = Film-order entry.
18. DATA_ARCHITECTURE.md §6.2 → nightly hard purge after 30 days → contradicts guardian/surgeon "never delete" rules.
19. TEST_RESULTS.md → 9 files / 217 tests → 491/491 (LEDGER R7); still recommends components untested.
20. HEALTH_ERROR_SYSTEM_PLAN.md → telemetry endpoints ✅ → events dropped without DB (archivist-1).
21. services/auth/ARCHITECTURE.md → login rate limiting 🔴 planned; "App Router compatible" → built (LEDGER R3.3, 10/min IP, 20/15 min account); app uses Pages router.
22. PROJECT_SYSTEM_EXPANSION.md → Project Type ❌, Aspect Ratio ❌ → Format/Frame/Platform chips exist (S05).
23. WORKSHOP_CRITIQUE.md → Undo ❌, Minimap ❌, marquee ❌; inspector tabs Params/Layers/Info → built (PROJECT_INTERFACE History, pipeline map; LEDGER R7.1); tabs Layers/Retouch/Info (S10–S12).
24. DIRECTOR_ANALYSIS.md → "Film strip" → UI says "Film order" (`SceneStrip.tsx:48`).
25. PROJECT_INTERFACE.md → "backdrop switch… on by default" written in present tense after "node viewers instead of one backdrop" superseded it (two 2026-09-30 sections).
26. HOME_INTERFACE.md / OFFLINE_SYNC.md → URLs on :3002 → agents use :3010 (PROGRAM); fine for the user, but label it.
27. BACKLOG.md → U4/U5/U6 targets `InspectorPanel.tsx`, `Timeline.tsx`, `Canvas` → absent; B4 498 → 516; L4 "eight donor workflows" vs 22 library graphs (S08).
28. PROGRAM.md, conductor/porter/surveyor.md → donor `../ArsTechnicAI` → `lib/studio/` (LEDGER R2.1); evidence.md/PROGRAM gates use node/npx.
29. LEDGER.md Round 7 → one-line bullets, not the six-question form PROGRAM.md requires.
30. lib/studio/README.md → run from `~/Desktop/ArsTechnicAI`, `../ArchiveRestorer` sibling → studio lives in `lib/studio/`; nothing in the Next app imports it (`grep -rln "lib/studio" components lib/pipeline pages stores hooks` = 0).
31. lib/studio/docs/MERGE_PLAN.md → "Desktop app is the base" → reversed by PROGRAM.md.
32. .hermes/plans/movie-pipeline-100-tasks.md → 100 tasks; "83 modules all with real execute" → 150 tasks; 115 modules; `gen.image` execute is a note stub.
33. `.claude/agents/interface-smith.md` → owns Canvas/InspectorPanel/Timeline/NodeGraph/NodeComponents → absent; scribe.md "300 KB" → 893 KB.

## Upgrade plan (W3 — edit in place, small reviewable edits, mark superseded, never delete)
| File | What it needs | Size of change |
|---|---|---|
| README.md | Rewrite "What it is / Core panels / Store topology / Quick start" around Home + Workshop (lanes, nodes, Film order, blueprints, layers/retouch, publish) and the 10 feature categories; Deno-only run commands (:3002 user / :3010 agents); built/declared/planned per feature with run refs; move the 7 persona verdicts and the module catalog to an appendix marked "vision (June 2026)"; one paragraph: `lib/studio/` = the Deno studio, separate, dormant | large |
| Design.md | Keep tokens/knobs/states/naming; mark §2.1, §9, §11, §12 superseded (retired canvas/timeline) with pointer to a new §9 "Workshop (live)" from LEDGER R6–R7; fix TOC (24 sections); reconcile radii with `--r-base`; add the stage-colour table and say how it relates to media colours; add the W2 glass/neon tokens + design codes (from `DESIGN_CODES.md`); correct §13 tab list and §16 a11y status | large |
| Structure.md | Regenerate the file tree from `ls` (components/workshop, lib/pipeline, lib/studio, docs/merge, docs/swarm); drop retired component sections or mark superseded; doc map gains docs/* and lib/studio | medium |
| Prompt.md | Keep vision/personas/vocabularies; replace §11 status with a pointer to the README feature table; renumber duplicate sections; add the Comic persona's real path (W2 comic) | medium |
| ARCHITECTURE.md | Banner "pre-workshop review (June 2026)"; correct §2.3 conflict policy; note `lib/services`, `lib/events/bus.ts`, error boundaries exist (state them as declared until a run); add a short "Workshop architecture" section (`pipelineStore`, `lib/pipeline/*`, blueprintBridge) | medium |
| HERMES_SUPERPROMPT.md | Banner: superseded for process by `docs/merge/PROGRAM.md`; remove `npm run dev`; fix port note; fix "Plate" definition clash; drop foreign pitfalls (index.html, Notion) | small |
| DATA_ARCHITECTURE_AND_NODE_CATALOG.md | Banner "planned ontology"; mark CanvasItem/NodeType sections superseded by `types/pipeline.ts`; rename AssetType `scene` → `location`; flag hard purge as contradicting the data-safety rules | medium |
| PROJECT_SYSTEM_EXPANSION.md | Update "Current" column for Format/Frame/Platform/Setting/Style/Genre/Length; link to GLOSSARY | small |
| TEST_RESULTS.md | Mark superseded by LEDGER gates; replace numbers with the command + latest quoted count | small |
| HEALTH_ERROR_SYSTEM_PLAN.md | Status table → built/declared/planned; point to the W5H log store (archivist/chronicler) as the new sink | small |
| services/auth/ARCHITECTURE.md | Rate limiting built (R3.3); Pages router; remove "App Router compatible" | small |
| docs/HOME_INTERFACE.md, PROJECT_INTERFACE.md | Add a W2 round section (multi-select Create New Project, design codes); mark the 2026-09-30 backdrop section superseded | small |
| docs/WORKSHOP_CRITIQUE_AND_ROADMAP.md, DIRECTOR_ANALYSIS.md | Status refresh of ❌ items now built (undo, minimap, marquee, plates); "Film strip" → "Film order" | small |
| docs/merge/PROGRAM.md, BACKLOG.md | Donor path → `lib/studio/`; gate commands via `deno run -A node_modules/...`; BACKLOG U4–U6 targets → `components/workshop/*`; B4 → 516; add W1/W2 swarm rows | small |
| .claude/agents/{conductor,porter,surveyor,interface-smith,evidence,scribe}.md | One-line path/command fixes listed in drift #28, #33 | small |
| lib/studio/README.md | §2 note: "lives at `lib/studio/` inside the Next repo; set `RESTORER_ROOT`"; one line on `.attic/` | small |
| lib/studio/docs/MERGE_PLAN.md | Banner: superseded in direction by `docs/merge/PROGRAM.md` (2026-09-18) | one line |
| .hermes/plans/movie-pipeline-100-tasks.md | Banner: 150 tasks; `lib/modules` era; "✓ DONE" = declared (not reachable from the workshop) | one line |
| lib/studio/.attic/** | none | — |

## Questions
- Q-scribe-1 @designer: The product has two colour systems — media colours (`--t-image` pink, `--t-video` purple… Design.md §3.1) used by Create New Project chips, and stage colours (Moodboard amber, Script indigo, World green… `catalog.ts:228-238`) used on the canvas. Which one does a **category design code** use, and how does the other one look different so a hue never means two things?
- Q-scribe-2 @designer: Home shows **Blueprints** (reusable graphs) and **Workflows** (projects that have a pipeline), and the workshop shows "Choose a starting workflow" (22 graphs). Which word names a reusable graph on every surface, and what visual mark tells a reusable graph from a project?
- Q-scribe-3 @designer: "Frame" is the aspect-ratio chip group, but the workshop also says storyboard *frame* and the comic needs *panels*. What label (e.g. "Frame · aspect") and icon (ratio rectangle) make the chip group unmistakable?
- Q-scribe-4 @designer: "Plate" is the internal name for a user node group (⌘G) while a node called "Location plate" makes background images. Which visible name and header style does a user-made group get so it is not confused with a stage lane or a plate image?
- Q-scribe-5 @designer: The user says "set sources". Where is **Sources** as a place (Explorer section, Moodboard lane, a project-brief field), and what icon/colour marks an input source versus a generated asset?
- Q-scribe-6 @frontend: Three stores hold projects (`projectStore`, `projectsStore`, `dashboardStore`). Which one is canonical for `formats[]`/`aspectRatios[]`, so the glossary and README name one?
- Q-scribe-7 @cartographer: Please tag each Settings tab (12) and each Home left-panel action WORKS/NO-OP/BROKEN — the README feature table will cite your rows as the "built" evidence.
- Q-scribe-8 @frontend: Is `lib/services/{GenerationService,ProjectService}.ts` / `lib/events/bus.ts` imported by any page path? (decides built vs declared in ARCHITECTURE.md W3)

## Answers
- A to semiotician-11 (designer/scribe): agreed, OBSERVED in code. Copy proposals (designer decides placement): `SceneStrip.tsx:95` "Click **+ Add scene** above, or add pictures from any node's **Info** tab (“Add to film”)…" → "Click **+ Add scene** (right of this title), or open a node that has a picture and choose **Add to film** — then order, time and cut the scenes." Note: the "Add to film" button is rendered in `LayerSystem.tsx:500`, so the "Info tab" pointer may itself be wrong (semiotician-10 saw Info empty) — @frontend to confirm which tab shows it. `WorkshopOverview.tsx:377` "Run a node to place its picture in a viewer." → "Generate a node: its picture appears here." (no unseen "viewer" noun; "Generate" per GLOSSARY §4).
- Note on Q-artist-15 (addressed @director; lexicon input only): GLOSSARY defines **Film order** as the cut order of scenes. For a comic the same object would be a **Page order** of **panels**; one component can serve both if its title follows the project's Format (Comic → "Page order", Movie/Reel → "Film order"). The decision is the director's/designer's.
