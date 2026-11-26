# MD digest — every Markdown file in the repo (scribe, swarm W1, 2026-11-26)

Scope: 57 `.md` files, 893 366 bytes (`find . -name '*.md'` excluding node_modules, .next, .next-agents, .git; sizes from `wc -c`).
Status words: **live** (describes the code as it is) · **stale** (partly untrue now) · **superseded by X** · **attic** (frozen copy) · **process** (rules for agents, not product claims).
"Check" = the code file that may contradict a claim. Claims are the doc's, not verified by scribe unless marked OBSERVED.

Cross-cutting OBSERVED facts used below (`ls`, `git log`, this session):
- The "donor" Deno studio is **no longer at `../ArsTechnicAI`**: `~/Desktop` holds only `ArsTechnicAI/`; the Deno studio lives inside this repo at `lib/studio/` (core/, bridge/, ui/, server.ts, deno.json).
- `components/layout/` holds ActionLog, AppShell, DashboardLayout, ExplorerPanel, NavigationBar, SettingsModal, TopBar, index — **no** Canvas.tsx, InspectorPanel, Timeline, NodeGraph, NodeComponents.
- `lib/modules/` has category dirs assembly, edit, generate, ingest, intelligence, publish, spatial + registry.ts, graph-executor.ts, workflow-graph.ts.
- HEAD = `8124169 Swarm W1 foundation…`.

---

## A. Agent definitions — `.claude/agents/*.md` (17 files, 1.3–2.8 KB each) — status: **process, partly stale**

Common frame: each file is a Claude Code sub-agent (frontmatter name/description/tools + rules). Roster mirrors `docs/merge/PROGRAM.md` §"The seventeen agents".

| File | Bytes | Purpose | Key claims | Drift / check |
|---|---|---|---|---|
| accessibilist.md | 1948 | WCAG 2.2 AA battery (keyboard walk, focus visible, names/roles, contrast, 200 % zoom, reduced motion, canvas keyboard equivalents) | zoom buttons unlabelled until 2026-10-28; "run it in the browser, never pass from code" | Cites `Design.md` §3/§7/§7.3 — check those section numbers still exist |
| advocate.md | 1983 | User's voice: acceptance criteria at intake, met/not met + click paths at close | user = filmmaker/game creator, MacBook trackpad, Safari, mouse-only testing; standing prefs go to LEDGER | live |
| breaker.md | 1470 | Adversarial battery: Nothing/Wrong/Too much/Interrupted/Twice/Sideways | severity: loses work > blocks user > looks wrong > cosmetic | live |
| conductor.md | 2834 | Plans merge rounds, routes to 16 others, three standing rules | "Deno studio at `../ArsTechnicAI` is the donor; this repository is the destination" ("ArsTechnicAI-app") | **stale**: donor now at `lib/studio/`; repo is not called ArsTechnicAI-app |
| ergonomist.md | 2687 | Gesture/shortcut contract, one gesture table for every canvas | pinch zooms canvas never page; native `{passive:false}`; DPR-faithful deltas; size table of 7 viewports; `data-canvas-overlay` | Check `lib/canvas/gestures.ts`, `hooks/useCanvasGestures.ts`, `lib/shortcuts.ts`, SettingsModal shortcut list |
| evidence.md | 1568 | Runs/photographs/compares | `tools/shot.ts` + `tools/shot_targets.json` → `shots/<ts>_<tag>/` PNG + JSON sidecar; `--compare` exits non-zero on regression | gate cmd `./node_modules/.bin/tsc` / `npx next build` conflicts with Deno-only run rule (skill + BRIEF use `deno run -A node_modules/typescript/bin/tsc`) |
| graph-engineer.md | 1733 | Node/port contracts, loops, execution | "115 module definitions and no loop"; port the donor's Z-stack `flow.stack`/`flow.collect` with range/stride/carry | Check `lib/modules/graph-executor.ts` for a loop node (backlog G1); module count |
| guardian.md | 2066 | Security + never lose work | read BACKLOG §Security S1–S4, A5, A7, A8; keys server-side, last-4 only; atomic saves | Check `tests/lib/security.test.ts`, `lib/auth/requestAuth.ts` exist |
| interface-smith.md | 1659 | Home, canvas, four panels, top bar | owns `components/layout/` (AppShell, **Canvas, ExplorerPanel, InspectorPanel, Timeline**, TopBar, **NodeGraph, NodeComponents**) | **stale**: Canvas/InspectorPanel/Timeline/NodeGraph/NodeComponents are not in `components/layout/` (canvas = `components/workshop/WorkshopFlow.tsx`) |
| optimiser.md | 1275 | Measure → locate → change one → re-measure → prove equivalence | donor video import was encode-bound, fix ×6.2 | live |
| porter.md | 1832 | Translate donor features into Next idiom | donor = `../ArsTechnicAI`; new node = `ModuleDef` in `lib/modules/<category>/` + registry | stale donor path; check registry pattern vs `lib/pipeline/catalog.ts` — the live workshop's node kinds come from `lib/pipeline`, which **no root doc describes** (ARCHITECTURE.md never mentions workshop/lib/pipeline; grep = 0) |
| provider-broker.md | 1794 | Providers, catalogue, keys, cost | **"Nanobanana" sends `imagen-3.0-generate-002`** (known defect); no paid call without estimate | Check `lib/ai/providers/*`; PROJECT_INTERFACE.md says image gen now calls `gemini-3.1-flash-image` → defect may be fixed for the workshop path only |
| scribe.md | 1648 | Docs true to code; built/declared/planned | "over 300 KB of Markdown" (now 893 KB); Structure.md still lists retired `components/layout/Canvas.tsx` | figure stale |
| shipwright.md | 1948 | Git, build, run, PM2/nginx, rollback | Deno run command; :3002 user / :3010 programme; never push without a yes | Check `ecosystem.config.cjs`, `nginx-arstechnicai.conf` |
| steward.md | 1951 | Diff review + type-error ratchet | B4: 516 errors on 2026-10-28; stash/compare method | baseline still 516 per BRIEF (OBSERVED by parent) |
| surgeon.md | 1402 | Removals only, one file, user's yes | order: leave → stop importing → `attic/` → delete | live |
| surveyor.md | 1611 | Inventory both codebases; works/declared/absent | destination: 115 modules; donor `../ArsTechnicAI` (Deno 2, **31 node types**, core/bridge/ui) | stale donor path; "absent" vs scribe's "planned" — two 3-state vocabularies (see GLOSSARY "built/declared/planned") |

## B. Studio agent definitions — `lib/studio/.claude/agents/*.md` (7 files, 1.0–1.4 KB) — status: **process, scoped to the Deno studio; dormant**
| File | Bytes | Purpose | Key claims | Check |
|---|---|---|---|---|
| core-engineer-agent.md | 1284 | Engine: core/graph.ts, hybrid.ts (asset DAG), columnar.ts, bridge/lineage_store.ts, diagnostics | no update/delete API on lineage; `createNew:true` versioned writes | `lib/studio/core/*` |
| director-agent.md | 1421 | Orchestrator of the six studio agents | writes to `workspace/<id>/assets/v{N}/`; every run passes the pre-run gate | `lib/studio/core/diagnostics.ts` |
| interface-agent.md | 1218 | Studio UI (ui/app.ts, render.ts, console.ts), 4 display **profiles** mobile/tablet/desktop/lab | font `clamp(8px, …, 32px)`; `consoleUi.confirmBeforeRun` | `lib/studio/core/profiles.ts`, `ui/public/profiles.css` |
| pipeline-agent.md | 1141 | Generation/restoration blueprints | `google:gemini-2.5-flash-image` = Nano Banana; `anthropic:claude-opus-5`; loops are Z stacks never feedback edges | `lib/studio/core/providers.ts`, `core/gen_nodes.ts` |
| qa-agent.md | 1077 | `deno task check/test/codegen --check/runtime/capture` | invariants: param change never alters a record; 409 on history-dropping save | `lib/studio/tests/` |
| telemetry-agent.md | 995 | preRunReport, prices, VRAM | gate confirmation bound to report digest, 15-min TTL; Opus 5 $5/$25 per M tokens | `core/diagnostics.ts`, `core/providers.ts` |
| vlm-inspector-agent.md | 1090 | `tools/capture.ts` per profile + sidecar review | `captures/<ts>/<profile>.png+.json` | `lib/studio/tools/capture.ts` |

Note: two agent rosters coexist (17 Next-side + 7 studio-side) with overlapping roles (studio `telemetry-agent` ≈ `optimiser`+`provider-broker`; `vlm-inspector-agent` ≈ `evidence`; `director-agent` ≈ `conductor`). The swarm adds a third (BRIEF §5 lanes). Name clash: swarm lane `director` (film director juror) ≠ studio `director-agent` (orchestrator).

## C. Programme / swarm docs

### docs/merge/PROGRAM.md · 7467 · **live (protocol) / stale (topology)**
- Purpose: the merge programme protocol: 3 standing rules, 17 agents, ledger form, round steps, gates, ports.
- Claims: (1) `../ArsTechnicAI` is a Deno studio "built on the Desktop by mistake", this repo is the real one (Next 14, Prisma, 115 modules). (2) Product = no-code AI media manager around an infinite canvas (ComfyUI/Figma Weave), top bar / left / bottom / right panels. (3) Ledger entry form What/Why/When/Where/Who/How/Result. (4) Gates `./node_modules/.bin/tsc --noEmit`, `npx next build`, `npx next dev -p 3010`, `tools/shot.ts`. (5) Donor servers :8090/:8000 user's; sandbox :8091/:8012 ours.
- Drift: donor now at `lib/studio/`; gate commands use node/npx although the run rule is Deno (skill/BRIEF use `deno run -A …`). Check `tools/shot.ts`, `deno.json` (`nodeModulesDir`).

### docs/merge/ROUND5_PROMPT.md · 3956 · **live (historical round record)**
- Purpose: dispatch for Round 5 (blueprint into workshop, shared wordmark).
- Claims: no `pages/blueprint` route — the workshop is `/project/[id]`; `lib/pipeline/blueprintBridge` compiles blueprints into nodes/edges, unknown ids/unfit ports are warnings; built-in blueprints Key visual, Spoken scene, Storyboard; one wordmark `components/ui/Wordmark.tsx`; `stores/canvasStore.ts` kept (generation + sync import it).
- Check: `stores/canvasStore.ts` still imported?; `tests/lib/blueprintBridge.test.ts`; built-in blueprint count (STEPS S08 shows **22 library graphs** in the workflow picker → "three built-in" is stale or refers to a different list).

### docs/swarm/BRIEF.md · 11073 · **live (binding, parent-owned)**
- Purpose: W1 swarm brief: user's 13 asks U1–U13, interpretations, verified facts, lanes.
- Claims: Format/Frame single-select today (S05 OBSERVED); `formats[]`/`aspectRatios[]` exist on `DashboardProject`; no provider key set; telemetry `pages/api/telemetry/events.ts` writes Prisma only → every event dropped; new project shows 5 older `gen_*.png`.
- Check: `types/dashboard.ts`, `components/dashboard/ProjectsGrid.tsx:112-158, 559-590, 1059-1280`.

### docs/swarm/W2_PLAN.md · 2086 · **live (draft plan)**
- Purpose: W2 lanes: designer, analyst, writer, illustrator, director (W2), optimiser, breaker; W3 re-jury + doc upgrade.
- Claims: designer owns `styles/glass-neon.css`, `docs/swarm/DESIGN_CODES.md`; comic imported as sources and ordered in **Film order** with captions/subtitles.

### artifacts/swarm-w1/STEPS.md · 2322 · **live (technical jurors only)**
- Purpose: 18 journey steps S01–S18 captured at 1440×900 on :3010.
- Claims: home auto-creates one "Untitled Project"; workflow picker shows **22 library graphs**; inspector tabs Layers / Retouch / Info; Film order "+ Add scene"; top-bar **Publish**; not yet captured: import, sources, subtitles, layer drawing, Settings, search, Asset Creator, Blueprints, Draw/Generate/Export.

## D. Interface round notes

### docs/HOME_INTERFACE.md · 4183 · **live-ish, partly stale**
- Purpose: round notes for `/home` (2026-09-25 → 2026-10-03).
- Claims: (1) wordmark: "Ars" and "Technic" white, only "AI" cycles 7 OKLCH colours (28 s → 84 s → **56 s**). (2) One **New Project** control, in the filter bar only. (3) Left panel: Generate, Draw, Export at top with icons; Files (Refresh, New folder); Asset Creator opens the prompt hero; New Template opens templates. (4) Blueprints listed in left panel (three built-in + saved); Open in Workshop creates a project. (5) Free plan = orange button "No commercial plan available…".
- Drift: URL `localhost:3002/home` is the user's port (agents use :3010). Check `components/layout/DashboardLayout.tsx` (BRIEF: New Project at :734 — still filter bar?), `components/dashboard/HomeLeftPanel.tsx`, `components/ui/Wordmark.tsx` cycle duration.

### docs/PROJECT_INTERFACE.md · 7402 · **live-ish, partly stale**
- Purpose: round notes for the workshop `/project/[id]` (2026-09-29 → 2026-10-03).
- Claims: (1) project name + save icon are one control (Rename/Save/Save as/Export JSON). (2) Search: one field, scopes Files/Google/suggestions in `localStorage` `ars:search:*`, ≤3 matches. (3) Explorer collapses to a 36 px rail; Fit/Precise one button (85 %). (4) Node **viewers** bank (≤8, default 4, 168 px) replaced the full-canvas backdrop; pipeline **map** 148×78 @ 42 % (bottom-right). (5) Image gen calls `gemini-3.1-flash-image` (Nano Banana 2) → Pro → Lite → Nano Banana; text `gemini-3.8-flash`…; one History (undo + log) exposed at `window.__arsHistory`; blueprint via `sessionStorage ars:pending-blueprint`.
- Self-contradiction: two sections dated 2026-09-30 describe the canvas backdrop; 2026-10-02 "node viewers instead of one backdrop" supersedes the "output behind the graph" section, but the "backdrop switch" section (Settings → Appearance → Workshop result, "on by default") is still written in the present tense.
- "Not built yet" list (6): live cook while dragging, fixed delivery viewer, multiplayer, shared comments/components/versions, scrubbing timeline, realtime parameters → **planned**.
- Check: `components/workshop/WorkshopFlow.tsx`, `components/layout/SettingsModal.tsx` (Appearance), `lib/ai/providers/google*`.

### PROJECT_SYSTEM_EXPANSION.md · 8922 · **stale (plan v2.0, "June 2026"); superseded in part**
- Purpose: 6-phase expansion plan (Create → Pre-production → Production → Post → Distribution → Filters).
- Claims: Project Type, Audience, Aspect Ratio, Logline, Genre, Character Database, Location Manager, Lore, Mood Board, Script editor, Shot list, Timeline (ffmpeg.wasm), Transitions, Captions (whisper.cpp), Publishing stubs (TikTok/Instagram/YouTube/X/LinkedIn), faceted filters.
- Its "Current" column (e.g. Project Type ❌, Aspect Ratio ❌, Node graph "✅ 7 types", image gen "✅ Google Imagen") is outdated: the Create New Project modal now has Format, Frame, Platform, Setting/Genre/Style/Mood/Length chips (STEPS S05) and the workshop has 20+ node kinds.
- Check: `components/dashboard/ProjectsGrid.tsx:112-158` (options), `types/dashboard.ts`.

### docs/merge/BACKLOG.md · 12184 · **live (ordered backlog), several rows stale**
- Purpose: ordered merge backlog; states open / in round n / done / accepted gap; Evidence column must name a run.
- Claims: B1–B3, B6, A1, A4, S2 done; B4 type errors open (498 then; steward/BRIEF say 516 now); U1–U14 interface rows; G1 loop node, G2 cost gate, G3 typed ports at connect, G4 versioned outputs — all open; M1 Nanobanana→imagen-3 and M2 `gen.image.execute` returns a `{note}` stub — open; L1–L4 donor library (characters & places, 160 reference cards, 63 cinema rules, fast frame extraction, workflow library) open; S1 ~20 missing Prisma models, S3 `public/generated/` public, S4 "Delete All Data" only logs.
- Drift: U4/U5/U6 targets `components/layout/InspectorPanel.tsx`, `Timeline.tsx`, `Canvas` — files no longer exist (inspector/film order now live in `components/workshop/*`); U7 "in round 5", U9 "in round 6" — check LEDGER for closure; B4 count 498 vs 516; L4 says "eight donor workflows" while the picker shows 22 graphs (STEPS S08); G2 "no gate found" vs PROJECT_INTERFACE/WORKSHOP_CRITIQUE "cost/latency estimate ❌" consistent.
- Check: `lib/modules/generate/image.ts` (M2), `lib/ai/providers/*` (M1), `components/layout/SettingsModal.tsx` (S4), `prisma/schema.prisma` (S1).

### docs/OFFLINE_SYNC.md · 7772 · **live (architecture of device sync)**
- Purpose: how Mac (offline) ↔ Ubuntu home server (Postgres, blobs) ↔ OneDrive mirror sync works and how to run it.
- Claims: (1) projects in `.ars-data/*-<projectId>*.json`, files in `public/generated/`, keys in `.ars-settings.json` (never synced). (2) `lib/sync/syncEngine.ts` runs 5 s after load, every 2 min, on online/visible, and Settings → Data → **Sync now**; both-changed ⇒ conflict copy "Name (conflict copy · Mac · date)", never deletes. (3) `lib/auth/requestAuth.ts`: user (JWT) or loopback **local owner**; `ARS_TRUST_LOOPBACK`. (4) push cap 100 MB; file cap `ARS_MAX_ASSET_BYTES` 2 GiB; nginx 500 MB. (5) Settings → Data → Data integrity checks for real (contradicts nothing: BACKLOG S2 done).
- Drift: says "open `http://localhost:3002`" and `deno task dev` — fine for the user, but agents must use :3010. "Each fresh device creates an empty Untitled Project" — matches STEPS S01 and BACKLOG U10.
- Check: `lib/sync/syncEngine.ts`, `pages/api/files/generated/[name].ts`, `deno.json` tasks `install/dev/build`.

### TEST_RESULTS.md · 7400 · **stale (v2.0, "June 2026")**
- Purpose: test-suite results + planned benchmarks + E2E plan.
- Claims: 9 files / 217 tests / 1.35 s; store coverage 91.89 %; components 0 %; "Service layer does not yet exist"; benchmarks and Playwright E2E are **planned**.
- Superseded by: BACKLOG B2/B6 (R2.6: 288 passed; R4.1: 371/371) and LEDGER. `canvasStore` coverage row describes a store whose UI was retired (BACKLOG U8).
- Check: `tests/` file count; `services/` exists (provider-broker cites `services/generation.ts`) → "no service layer" is stale.

### docs/HEALTH_ERROR_SYSTEM_PLAN.md · 10986 · **stale / partly contradicted**
- Purpose: health monitoring, client signature, telemetry pipeline, error codes.
- Claims: client signature `v1.0.0-xxxxxx`; startup GATHER→DIGEST→STORE→SYNC; stores and their persistence keys (`ars-technicai-*`); endpoints `/api/telemetry/snapshot`, `/api/telemetry/events`, `/api/health`; 12 error codes; status table says API endpoints ✅ Complete, Prisma models ⬜ planned.
- Contradiction (OBSERVED by parent, BRIEF §1): `pages/api/telemetry/events.ts` writes to Prisma only and no DATABASE_URL ⇒ **every event is dropped**; "✅ Complete" ≠ built in degraded mode. Swarm chronicler/archivist lanes add `lib/telemetry/w5h.ts` + JSONL store — a new telemetry canon will supersede §2/§5.
- Check: `stores/telemetryStore.ts`, `stores/errorStore.ts`, `pages/api/telemetry/*`, `prisma/schema.prisma` for TelemetrySnapshot/ErrorEvent; Settings → Usage → Telemetry toggle exists?

### docs/WORKSHOP_CRITIQUE_AND_ROADMAP.md · 11121 · **stale (2026-07-16 audit), some ❌ now built**
- Purpose: designer audit of the workshop with synthesis trees (✅/⚠️/❌/🆕).
- Claims: (1) horizontality = **stage lanes** (moodboard → delivery), verticality = **variant decks**. (2) Node **deck** tabs Layers / Versions / Info; Inspector tabs Params / Layers / Info. (3) Layer model: 5 kinds (shape/text/image/mask/adjustment), 16 blend modes, 10 filter presets, normalized geometry; `flattenVariant` → new version with `parentVariantId`. (4) Include/Exclude masks become text directives in **banana2** edit prompts. (5) Priority queue: undo, IndexedDB blobs, stale detection, freehand masks, A/B compare, parallel branches, minimap/marquee, .arsflow.
- Drift: "❌ Undo/redo" and "❌ Minimap" are now built per PROJECT_INTERFACE (one History; pipeline map) and the skill (⌘G groups = **plates**); inspector tabs today are **Layers / Retouch / Info** (STEPS S10–S12), not Params/Layers/Info. "Stage lanes (auto-groups)" vs the newer user-made **node groups/plates** (`lib/pipeline/nodeGroups.ts`) — two kinds of "group".
- Check: `components/workshop/WorkshopFlow.tsx`, `NodeDeck`, `LayerEditorModal.tsx`, `lib/pipeline/layers.ts`, `lib/pipeline/layerTree.ts`, `types/pipeline.ts`.

### docs/DIRECTOR_ANALYSIS.md · 11293 · **live-ish (2026-07-17), the best user-process model in the repo**
- Purpose: the creation system read from the director's chair: 7 passes (Intention, Words, Faces, Frames, Motion, Sound, The cut) mapped onto workshop **lanes** (Moodboard, Script, World, Storyboard+Visuals, Motion, Audio, Montage/Delivery) + **Film strip**.
- Claims: (1) Insertion principle: any node addable any time into its lane; Detailing principle: every node opens into **Params / Retouch / Layers / Info**. (2) 13 asset classes (inspiration image, palette, Style DNA, script, prompt, character, location, 3D model, sketch, picture, video clip, audio, **scene**). (3) Five verbs on a picture: GENERATE, CORRECT (Retouch 14 ops), ADD, SUBTRACT, PROTECT/AIM (masks). (4) Versions pin seed/model/prompt/lineage; Film strip pins a specific `variantId`. (5) Film strip: reorder, per-scene seconds, 14 transitions, "Strip → Sequence execution" ⚠️ not wired; prompt templates (`paramTemplates`) per browser.
- Drift: "Film strip" here = "Film order" in the live UI (STEPS S13 "+ Add scene (Film order, bottom)"); inspector shows Layers/Retouch/Info (Params folded?). Missing list (#2 Undo) since built (PROJECT_INTERFACE "one history").
- Check: `components/workshop/*FilmStrip*` / film order component, `stores/pipelineStore.ts` (`paramTemplates`, scenes), transition list length.

### docs/DATA_ARCHITECTURE_AND_NODE_CATALOG.md · 28637 · **stale (v2.0 "June 2026"), mostly planned**
- Purpose: data ontology: 5 persistence tiers, entity catalog, port/asset types, relations, `.arsproj` bundle, lifecycle, soft delete, AssetRelation, analytics, event store.
- Claims: (1) tiers localStorage → IndexedDB (PLANNED) → filesystem `/storage/projects/{id}/…` → Postgres+pgvector → Redis. (2) CanvasItem types image/generated/placeholder/video/audio/text/template; NodeType "current" = 7 (prompt, negative, generator, image-in, transform, blend, output) + ~80 planned. (3) PortType 13 kinds (image, video, audio, text, data, 3d, splat, mask, palette, prompt, parameter, trigger, any). (4) AssetType incl. **`scene` = location + time-of-day + atmosphere** and AssetOrigin 6 values with colour tokens. (5) `.arsproj` bundle (manifest/canvas/timeline/graph/project.json, pre-production/, inspiration/, assets/, versions/), lifecycle DRAFT→IN_PROGRESS→READY→PUBLISHED→ARCHIVED, soft delete with 30-day purge, 10 RelationTypes, DomainEvent catalogue.
- Drift: describes the **retired freeform canvas** (`CanvasItem`, `canvasStore`) and the `lib/modules` NodeType world; the live workshop uses `lib/pipeline` node kinds (Key Visual, Prompt Lab, Style DNA…). Persistence today = `.ars-data/*.json` + `public/generated/` (OFFLINE_SYNC), not `/storage/projects/{id}`. "Scene" collides with the Film-order scene (glossary). Hard purge SQL contradicts guardian/surgeon "never delete".
- Check: `types/index.ts` (`AssetType`, `AssetOrigin`), `types/pipeline.ts`, `lib/project/bundle.ts`, `constants/workspace.ts`, `prisma/schema.prisma` (deletedAt? AssetRelation?).

### services/auth/ARCHITECTURE.md · 12110 · **live (auth), partly self-contradicting**
- Purpose: authentication/authorisation: NextAuth v4 + custom JWT session the UI really uses.
- Claims: (1) UI signs in via custom JWT routes `pages/api/auth/{login,register,me,google}.ts` → `services/auth/authService.ts`; session in `stores/authStore.ts` (`ars-auth`). (2) NextAuth pages remain but do not populate `ars-auth` (= BACKLOG A3). (3) `lib/auth/requestAuth.ts` principals user(jwt)/user(nextauth)/local; HS256, issuer `arstechnicai`, audience `arstechnicai-app`. (4) Roles SUPERADMIN/ADMIN/CREATOR/USER/VIEWER. (5) Planned: CSRF, login rate limit, 2FA, revocation, audit log.
- Self-contradiction: "Rate limiting on login — 🔴 planned" vs OFFLINE_SYNC "Sign-in is rate limited per IP and per account" (built?). Header "NextAuth.js v4 (App Router compatible)" — this is a Pages-router app. Device geo via ip-api.com (third-party call; privacy claim "no PII" — check).
- Check: `lib/auth/requestAuth.ts`, `lib/auth/device.ts`, `pages/api/auth/login.ts` (rate limit).

### lib/studio/CLAUDE.md · 4835 · **live for the Deno studio (lib/studio)**
- Purpose: working rules for the zero-dependency Deno studio ("Master System Instruction v2.0").
- Claims: (1) `./start.sh` = engine :8000 + host :8090; `deno task verify`; sandbox :8091/:8012. (2) Never overwrite: versioned `workspace/<project>/assets/v{N}/`, `lineage/lineage.v{N}.json`, `createNew:true`; `core/hybrid.ts`/`columnar.ts` have no update/delete. (3) Every run awaits the pre-run gate `confirmBeforeRun` → `core/diagnostics.ts`. (4) `gen.*`/`llm.ask` compile to a `generate` step; reference chain resolves in `core/style_eval.ts`; shipped workflows generated by `tools/make_workflows.ts`; entities `character|place|prop.<slug>`. (5) Known gaps: no provider HTTP call yet; `writeFlow` overwrites an existing flow id; Linux untested.
- Drift: Grade layout lives in `../ArchiveRestorer/…` (external repo, may be absent). Relationship to the Next app (is lib/studio served? ported?) is not stated here — only PROGRAM.md (stale path) explains it.
- Check: `lib/studio/server.ts` (`writeFlow`), `lib/studio/deno.json` tasks.

## E. Root specification docs (the "June 2026 v2.0" set)

OBSERVED code anchors used below (`ls`, this session): `stores/` = auth, blueprint, canvas, dashboard, error, file, generation, index, log, **pipeline**, production, project, **projects**, settings, sync, telemetry, toast, user — there is **no** nodeStore, modulesStore, techniquesStore, profileStore, agentsStore, socialStore. `components/workshop/` = BlueprintShelf, ChoiceWheel, LayerEditorModal, LayerSystem, LayerTree, NodeDeck, NodeInspector, PipelineNodeCard, RetouchPanel, **SceneStrip** (renders "Film order"), SelectionBar, WorkflowMenu, WorkflowPicker, WorkshopFlow, WorkshopOverview. `lib/pipeline/` = bananaModels, blueprintBridge, canvasPictures, catalog, clusterLayout, ingest, lanes, layerTree, layers, nodeGroups, retouch, wheelSlices. Public pages: home, aide, communaute, forum, informations, magasin.

### README.md · 47992 · **stale — describes the retired freeform-canvas product; must be rewritten in W3**
- Purpose: product front door: pitch, 7 "professional verdicts", feature taxonomy, media/platform matrix, 3 modes, quick start, store topology, homepage/workshop/module/timeline/settings specs, roadmap.
- Key claims: (1) Tagline "Prompt → media in any format → assembled short → auto-posted to social networks". (2) Core panels Explorer ✅, **Canvas ✅ (infinite 2D, drag/resize/rotate)**, Inspector ✅, **Node Graph ✅ (Rework mode)**, Timeline ⚠️ UI only, Floating Toolbar ✅. (3) Asset `source` values imported/generated/remixed/duplicated/manual/external; status draft→in_progress→ready→published→archived. (4) 16-store topology incl. nodeStore, modulesStore, techniquesStore, profileStore, agentsStore, socialStore. (5) Module catalog of 37 rows (7 live); parametric knobs density/roundness/glow/contrast/speed; platform format profiles (TikTok…LinkedIn, Custom); Roadmap phases 0–1.5 ✅, 2–8 pending.
- Drift (scribe): Workshop is now `/project/[id]` = `components/workshop/WorkshopFlow.tsx` (stage lanes, typed links, decks, layers, Film order, blueprints, workflow picker) — **none of that is in the README**; "Canvas ✅ / Node Graph ✅ / FloatingToolbar ✅" are retired UIs (BACKLOG U8: canvas UI retired); 6 listed stores do not exist; image gen "Google Imagen" vs Gemini/Nano Banana (PROJECT_INTERFACE); "Provider calls direct from browser (with user API keys)" contradicts provider-broker/guardian "keys server-side only"; Quick start offers `npm install` — forbidden (PROGRAM.md: Deno only). Verdict quotes are invented personas (marketing voice — scribe rule: no marketing voice).
- Check: `stores/`, `components/layout/`, `lib/ai/`, `deno.json` tasks, `lib/formats/profiles.ts`.

### Structure.md · 27353 · **stale (v2.0 "June 2026")**
- Purpose: file layout + product-module descriptions + module status audit + doc map.
- Key claims: (1) `pages/index.tsx` dynamic-imports AppShell; `pages/project/[id].tsx` loads AppShell. (2) AppShell modes create/rework/composite/timeline; panel error boundaries for Explorer, Canvas, Inspector, Timeline, NodeGraph. (3) Canvas.tsx, NodeGraph.tsx (7 node types), InspectorPanel.tsx, FloatingToolbar.tsx, Timeline.tsx under `components/layout/`. (4) Homepage: compact prompt strip, pipeline visualizer `Script → Mood Board → Prompts → Generate → Storyboard → Timeline → Publish`, faceted filters, character creator, 6 prompt templates. (5) Settings 8 tabs: Account, API Keys, Appearance, Shortcuts, Publishing, Usage, Help, About; ~60 module rows with phases/targets (Q3 2026 … Q4 2027).
- Drift: Canvas/NodeGraph/InspectorPanel/FloatingToolbar/Timeline files do not exist in `components/layout/` (OBSERVED); `components/ui/ConnectionStatus.tsx` vs HOME_INTERFACE's `ConnectionBanner.tsx`; doc map omits docs/merge, docs/swarm, docs/*_INTERFACE.md, lib/studio. `.claude/agents/scribe.md` already flags "still lists components/layout/Canvas.tsx, retired".
- Check: `components/layout/AppShell.tsx` (modes?), `components/layout/SettingsModal.tsx` (tab list), `components/ui/`.

### Prompt.md · 36548 · **stale PRD (v2.0 "June 2026"); vision still valid, status tables wrong**
- Purpose: PRD — vision, 8 personas, operating model, modes, asset taxonomy, canvas/timeline/prompt/character/script/publish specs, providers, NFRs, status.
- Key claims: (1) Vision: author/version prompts; generate/edit/remix image/video/audio/3D via many providers; blueprint pipeline on infinite canvas; sequence into video/comic/audio timeline; multi-platform export; direct publish; full provenance. (2) Personas: Solo Filmmaker, **Comics Artist**, Content Producer, Motion Designer, Game Developer, Social Media Manager, AI Researcher, Educator. (3) Modes (top bar): Image Creation, Image Rework, Video, Comic, 3D Scene. (4) Asset categories incl. **Scene = Location + Time-of-Day + Props + Atmosphere**; origins inspiration/manual/imported/generated/remixed/assembled with colour tokens; 9 timeline track types; prompt construction layers; vocab libraries; character-consistency vocabulary (Identity Anchor, IP-Adapter, LoRA, Face Lock…); screenplay vocabulary (Slugline, Beat, Coverage…); post lifecycle vocabulary (Draft, Scheduled, Submitted, Posted…). (5) Status: Infinite Canvas ✅, Node Graph (Rework) ✅ 7 types, Timeline ⚠️ UI only, Google Imagen ✅, Module Registry "✅ **81 stubs**", Offline queue ✅, Telemetry pipeline ✅.
- Drift: section numbers 10–12 appear twice (duplicate §10 Script Editor / §10 NFR, §11, §12); "81 stubs" vs PROGRAM/BACKLOG "115 module definitions"; the live product's **workshop lanes, Film order, blueprints, layers/retouch** are absent; Modes "Top Bar" do not exist in the live TopBar (check). NFR "API key storage: server-side only" is the right canon; README contradicts it.
- Check: `lib/modules/registry.ts` (count), `components/layout/TopBar.tsx` (modes), `lib/ai/`.

### HERMES_SUPERPROMPT.md · 23553 · **stale — competes with docs/merge/PROGRAM.md as "source of truth"**
- Purpose: standing directive for AI coding agents: mission, Author's Vision Pipeline, inspiration vocabulary, phase checklist, workshop/homepage specs, 20 improvement elements, key rules, pitfalls.
- Key claims: (1) Prime directive "Script + Inspiration Assets → Prompt Authoring → Generated Media → Storyboard → Timeline Assembly → Auto-posted". (2) Port 3002 via `deno task dev` **or `npm run dev`**; `NEXTAUTH_URL=http://localhost:3002`. (3) Phases 0–1.5 complete; 2–8 targeted Q3 2026–Q4 2027. (4) Vocabulary table: Inspiration Asset, Reference Board, Mood Board, Style Reference, Character Sheet, **Plate = static background render**, Animatic, Shot Beat, Logline, Treatment, Look Development, Color Script. (5) Key rules: offline-first, DB optional (503 gracefully), all AI via `lib/ai/`, no raw hex in CSS, ffmpeg via `lib/media/ffmpegPath.ts`; "This document is the source of truth for implementation order".
- Drift: `npm run dev` is forbidden (PROGRAM.md, skill: breaks Deno symlink tree; fails three ways); agents must not use :3002 (PROGRAM.md). "Plate" collides with the code's **plate = user node group** (`lib/pipeline/nodeGroups.ts`, skill). Workshop spec (connection dots, FloatingToolbar, Layers panel) describes the retired canvas. Pitfall about "inline JS in index.html" and "Notion API" belong to other projects.
- Check: `lib/media/ffmpegPath.ts`, `deno.json` tasks `type-check`/`test`.

### ARCHITECTURE.md · 53143 · **stale (v2.0 "June 2026"); critique of the pre-workshop app**
- Purpose: multi-perspective critical review (engineer, front-end, back-end, designer, producer, ontologist, architect), patterns vocabulary, data/security/performance/testing strategies.
- Key claims: (1) Score 7.5/10; client-side API keys "the critical vulnerability". (2) No service layer; store coupling high; AppShell imports many stores; "No React error boundaries" (while Structure.md says panel error boundaries are implemented). (3) Perf budget table with "current" FCP ~0.5 s, canvas 55–60 fps @100 items, 8–12 fps @1000 — numbers without a run reference. (4) Patterns vocabulary: Circuit Breaker, Bulkhead, Retry+backoff (`ars:offline-*` queue), Idempotency Key, DLQ, Optimistic Locking, CQRS, Event Sourcing, Saga, Repository, Domain Event; proposed typed event bus `lib/events/bus.ts`, `lib/services/GenerationService.ts`. (5) Conflict resolution "last-write-wins by updatedAt" for canvas items.
- Drift: **never mentions the workshop, `lib/pipeline`, `pipelineStore`, blueprints, Film order** (grep "workshop|lib/pipeline|pipelineStore" = 0 hits); InspectorPanel/Canvas component sizes refer to retired files; conflict resolution "last-write-wins" contradicts OFFLINE_SYNC "both kept, conflict copy, never delete"; perf "current" figures are unmeasured (optimiser rule: numbers from a run). Its §1.8 vocabulary is useful canon for the chronicler/archivist lanes.
- Check: `lib/sync/syncEngine.ts` (conflict policy), existence of `lib/events/`, `lib/services/`, `components/ui/PanelErrorBoundary.tsx`.

### Design.md · 72058 · **stale spec; token canon partly live** — the designer's main source for W2
- Purpose: design system: philosophy, div hierarchy, colour tokens, 5 parametric knobs, typography, spacing, motion/states, homepage, workshop, explorer, canvas, timeline, settings, filters, primitives, a11y, perf, naming, skeletons, empty states, colour script, onboarding, error boundaries, status audit.
- Key claims: (1) Tokens: `--bg-0…5`, `--fg-0…3`, `--b-0…2`, accents `--a-primary #00d4aa` (teal), `--a-secondary #7c3aed` (violet), `--a-tertiary #f59e0b` (amber), `--a-gradient`; status `--c-*`; **media-type colours** `--t-image` pink, `--t-video` purple, `--t-audio` green, `--t-text` blue, `--t-3d`/`--t-folder` amber, `--t-prompt` lavender, `--t-data` slate; **origin colours** `--e-original` blue, `--e-user-added` red, `--e-hidden` grey, `--e-imported` green; glass `--glass-bg rgba(18,18,21,.88)`, `--glass-blur 12px`; radii `--r-xs 2 … --r-xl 20, --r-pill`; fonts Instrument Serif (display), Inter (UI), Geist Mono. (2) Five knobs density/roundness/glow/contrast/speed (0–2) cascade via `calc()`; Settings → Appearance. (3) Universal interaction states: default/hover/pressed/focus-visible (2 px `--focus-ring`)/disabled .45/**selected = `--selection-bg` teal 20 %**/dragging/drop target. (4) Typographic roles (Display serif italic, Section header xs uppercase +0.06em, …); naming `<component><goal><location><state>`. (5) §9 Workshop = connection dots, marquee, group contour stripes, Layers panel via FloatingToolbar; §13 Settings 8 tabs; §20 empty-state catalogue; §22 3-step onboarding (`ars:onboarding-complete`).
- Drift: TOC lists 19 sections, body has **24** (§19 in TOC "Implementation Status Audit" is §24 in body, whose sub-heads still say 19.x). §9 Workshop/§11 Canvas describe the **retired freeform canvas**, yet `.claude/agents/scribe.md` names "Design.md §9 Workshop" as the spec for canvas behaviour — the live canvas (stage lanes, typed links, decks, plates, Film order, pinch contract) is undocumented here. `globals.css` derives radii from `--r-base` (`--r-md: calc(var(--r-base) * 1.75)`) — Design.md's fixed px radii are not the live values. §16 a11y "Keyboard navigation ✅ / focus trapping ✅" — accessibilist/frontend boards show the Create modal is a div without dialog semantics (frontend-4) → contradicted. Top bar "mode segmented control Create | Rework | Comic | Video | 3D" — check TopBar.
- Check: `styles/globals.css` (101 "glass" matches; `--r-base`), `components/layout/TopBar.tsx`, `components/layout/SettingsModal.tsx`, `components/ui/EmptyState.tsx`, `components/ui/Skeleton.tsx`, `components/ui/PanelErrorBoundary.tsx`.
