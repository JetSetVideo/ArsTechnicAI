# ArsTechnicAI glossary — the product's vocabulary (scribe, swarm W1, 2026-11-26)

Purpose: one term → one thing. Each entry: **term** · definition (the concrete thing it names) · where defined (code first, then docs) · synonyms in use → **retire** (or *keep, scoped*). Code facts are OBSERVED this session by `grep`/`sed`; doc citations point to `MD_DIGEST*.md`.

Two products share the repo and much of the vocabulary: the **Next app** (`pages/`, `components/`, `lib/pipeline/`, `stores/`) — the product the user runs on :3002/:3010 — and the **studio** (`lib/studio/`, Deno, :8090; dormant). Unless marked *(studio)*, a term below means the Next app.

## 1. Places (surfaces)

| Term | Definition | Where defined | Synonyms in use → retire |
|---|---|---|---|
| **Home** | The dashboard at `/home`: wordmark, search, left panel (Generate · Draw · Export · Files · Blueprints · Workflows), project grid, Asset Creator hero | `pages/home.tsx`, `components/layout/DashboardLayout.tsx`, `components/dashboard/*`; docs/HOME_INTERFACE.md | "Homepage", "Dashboard", "mission control" (README/Design) → retire "mission control"; keep "Home" in UI, "dashboard" only for the code dir |
| **Workshop** | The project editor at `/project/[id]`: `AppShell → WorkshopFlow` — infinite canvas of stage lanes, explorer left, inspector right, Film order bottom | `components/workshop/WorkshopFlow.tsx`; LEDGER R5.1 | "Editor", "Canvas" (README/Structure, the retired freeform canvas), "Rework mode", "Node Graph", "Blueprint canvas" → retire all; *(studio)* "Workshop" = `/blueprint/` page — scope it as "studio workshop" |
| **Canvas** | The pannable/zoomable plane inside the Workshop (`WorkshopFlow_canvas`) | `WorkshopFlow.tsx`, `lib/canvas/gestures.ts` | Means the **retired freeform canvas** (`components/layout/Canvas.tsx`, `canvasStore`) in README/Structure/Design §9/§11/DATA_ARCHITECTURE → mark those sections superseded; "infinite canvas" ok as description |
| **Explorer** | Left panel of the Workshop: project file tree (Imports, Generated, Exports…), import button, search | `components/layout/ExplorerPanel.tsx` | "left bar", "left panel" (ambiguous with Home's left panel) → say "Explorer" in the Workshop, "Home left panel" on Home |
| **Inspector** | Right panel for the selected node: tabs **Layers / Retouch / Info** (+ params) | `components/workshop/NodeInspector.tsx`, `NodeDeck.tsx` | "right panel", "Params / Layers / Info" (WORKSHOP_CRITIQUE), "Params / Retouch / Layers / Info" (DIRECTOR_ANALYSIS), `InspectorPanel.tsx` (retired) → one tab list, taken from code |
| **Film order** | Bottom strip of the Workshop listing **scenes** in cut order; "+ Add scene" | `components/workshop/SceneStrip.tsx` (renders "Film order") | "Film strip" (DIRECTOR_ANALYSIS, PROJECT_INTERFACE), "scene strip" (code/skill), "Timeline" (README/Design/Prompt: a multi-track editor that was never built), "bottom panel" → UI word **Film order**; code name SceneStrip; retire "Film strip" and do not call it "Timeline" |
| **Top bar** | Workshop header: wordmark, project name/save menu, search, Publish, settings | `components/layout/TopBar.tsx` | "TopBar mode switcher Create/Rework/Comic/Video/3D" (Design §2.1, Prompt §4) — not built → retire "modes" |
| **Settings** | Modal with **12** tabs: Account · AI Models · Appearance · Security · Social · Admin · Shortcuts · Search · Data · Storage · Usage · About (OBSERVED `SettingsModal.tsx:285-296`) | `components/layout/SettingsModal.tsx` | 8-tab list (Account, API Keys, Appearance, Shortcuts, Publishing, Usage, Help, About) in Structure/Design §13 → stale; "API Keys" = **AI Models**, "Publishing" = **Social** |
| **Public pages** | Informations, Communauté, Forum, Magasin, Aide | `pages/{informations,communaute,forum,magasin,aide}.tsx` | — |

## 2. Things you make

| Term | Definition | Where defined | Synonyms → retire |
|---|---|---|---|
| **Project** | One body of work: name, formats, frames, platforms, tags, setting/style/genre/length, pipeline graph, file tree. Persisted in `.ars-data/*-<projectId>*.json` | `types/dashboard.ts` (`DashboardProject`), `stores/projectsStore.ts`; OFFLINE_SYNC | "studio project" *(studio, movie/TV/reel/comic/manga/music/book)*. Three stores carry projects: `projectStore`, `projectsStore`, `dashboardStore` → name one canonical store (Q to frontend) |
| **Format** | *What* the project is: Still, Reel, Movie, Video, Script, Comic, Storyboard, Audio (8 chips). Stored `formats[]` (multi-select field exists; UI single-select today) + legacy `type` | `ProjectsGrid.tsx` `FORMAT_OPTIONS` (lines ~116-125); `types/dashboard.ts:40` | "Project Type" (PROJECT_SYSTEM_EXPANSION, Prompt), "media type", "type badge" → UI **Format**; note `format-profile` node and "Format & size" panel mean *export encoding*, see **Format profile** |
| **Frame** | The picture shape: aspect ratio 16:9, 9:16, 1:1, 2.35:1, 4:3. Stored `aspectRatios[]` + legacy `aspectRatio` | `ProjectsGrid.tsx` `ASPECT_OPTIONS`; `types/dashboard.ts:38-42` | "Aspect ratio", "aspect" → UI **Frame**, code `aspectRatio`. ⚠ "frame" also = one image of a sequence (studio `source.frame`, storyboard frame) — in UI copy write "Frame (aspect)" once per surface |
| **Platform** | Where the cut is aimed: Instagram, TikTok, YouTube, X, Facebook, LinkedIn | `ProjectsGrid.tsx` `PLATFORM_OPTIONS`; `types/dashboard.ts:46` | "target platform", "social network", "channel" → **Platform** |
| **Setting / Style / Genre / Length** | Optional chip groups on Create New Project: Setting (Studio…Home), Style (Noir…Minimal), Genre (Sci-Fi…Romance), Length (15 s…90 min) | `ProjectsGrid.tsx` `LOCATION_OPTIONS`, `STYLE_OPTIONS`, `GENRE_OPTIONS`, `LENGTH_OPTIONS` | code says LOCATION, UI says Setting → align (Q to designer) |
| **Scene** | One entry of the Film order: a pinned node + version, duration, outgoing transition, note | `SceneStrip.tsx`, `stores/pipelineStore.ts`; DIRECTOR_ANALYSIS §6 | ⚠ DATA_ARCHITECTURE/Prompt use `scene` = "location + time-of-day + atmosphere" → retire that sense, call it **Location**; screenplay "scene" (slugline block) = **Script scene** |
| **Shot** | A planned camera setup (size, angle, lens, action, dialogue cue) inside a shot list | `shotlist-gen`, `storyboard-frame` nodes (`lib/pipeline/catalog.ts`); *(studio)* `ref.shot` | "Shot beat", "panel" (comic) — keep "panel" only for comics |
| **Montage** | Assembling scenes into a cut: the `assembly` stage, titled "Montage" (cuts, transitions, subtitles, overlays) | `STAGES.assembly.title = 'Montage'` (`catalog.ts:237`) | "Assembly", "Timeline assembly", "Post-production", "the cut" → UI **Montage**, code `assembly` |
| **Subtitle** | Timed text over the cut, made by the `subtitle-gen` node (+ `caption-style`, `overlay-text`) | `lib/pipeline/catalog.ts` (assembly stage); port type `subtitle` | "Captions" (README/Prompt track), "caption", "SRT/VTT" → **Subtitles** for timed dialogue text; **Caption** only for comic caption boxes |
| **Publish** | Sending a deliverable to a platform: `publish` node (delivery stage) + top-bar **Publish** button | `catalog.ts`; `TopBar.tsx`; `pages/api/publish/*` | "auto-post", "plushing" (user's dictation), "social publish", "Distribution" → **Publish**; state today: declared (no platform API call verified) |
| **Deliverable / Delivery** | Final encoded output; `delivery` stage = format profile, transcode, thumbnail, publish | `STAGES.delivery` | "Export" (overlaps Home's Export button and project-menu Export JSON) → keep **Export** for files you download, **Delivery** for the stage |
| **Format profile** | Encoding preset for a platform (resolution, codec, duration cap) | `format-profile` node; `lib/formats/profiles.ts` | "Platform preset", "Export preset", "Format Presets" → **Format profile** (distinct from project **Format**) |

## 3. Things you work with

| Term | Definition | Where defined | Synonyms → retire |
|---|---|---|---|
| **Node** | A card on the canvas: one typed step (44 kinds in 9 stages, e.g. `keyframe-gen`, `script-gen`, `subtitle-gen`), with ports, params, variants | `lib/pipeline/catalog.ts`, `types/pipeline.ts`, `PipelineNodeCard.tsx` | "module" (`lib/modules` ModuleDef — 115 defs, not used by the workshop), "block", "step" → **Node** in code/docs; "Module" only for `lib/modules`. **R12 (2026-12-11):** the UI word is **Card** — see §7 |
| **Stage** | One of 9 ordered phases a node belongs to: concept(Moodboard) · script · world · storyboard · visual(Visuals) · motion · audio · assembly(Montage) · delivery | `types/pipeline.ts:12-21` `PipelineStageId`; `catalog.ts` `STAGES` | "phase", "pipeline step", "pass" (DIRECTOR_ANALYSIS's 7 passes) → **Stage** |
| **Lane** | The horizontal band on the canvas that holds a stage's nodes (auto-grouped, foldable) | `lib/pipeline/lanes.ts` | "stage lane", "auto-group", "column" → **Lane** |
| **Plate** | A user-made group of nodes (⌘G) drawn as a frame with a header | `lib/pipeline/nodeGroups.ts` (`clusterId`); skill; LEDGER R7 | ⚠ HERMES_SUPERPROMPT: "Plate = static background render"; `location-plate-gen` node = background image → rename UI to **Group** (keep `plate` internal) or rename the node; one sense per word |
| **Port / Link** | Typed socket on a node (`image`, `text`, `script`, `subtitle`, `timeline`, `format`… 19 types) and the wire between two ports | `types/pipeline.ts` `PipelinePortType` | "connection", "connection dot" (retired canvas) → retire. **R12 (2026-12-11) supersedes "UI Link":** **Port** = the socket, **Wire** = the connection (`PipelineEdge`, code "edge") — see §7 |
| **Pipeline** | The project's whole node graph | `stores/pipelineStore.ts` | "graph", "workflow graph", "flow", "blueprint pipeline" → **Pipeline** for *this project's* graph |
| **Blueprint** | A reusable pipeline saved as data; can replace, add beside, or seed a new project ("Open in Workshop") | `stores/blueprintStore.ts`, `lib/pipeline/blueprintBridge.ts`, `components/workshop/BlueprintShelf.tsx` | "template", "starter", "workflow" (WorkflowPicker shows 22 library graphs), *(studio)* "flow" / `/blueprint/` page → decide **Blueprint vs Workflow** (Q to designer): today Home has both "Blueprints" (reusable graphs) and "Workflows" (projects that have a pipeline) |
| **Workflow** | A library graph offered by **✨ Choose a starting workflow** (22 graphs) | `components/workshop/WorkflowPicker.tsx`, `WorkflowMenu.tsx` | see Blueprint — candidate to merge |
| **Variant / Version / Deck** | A node holds several results (**variants**, stacked as a **deck**); each has a version number, seed, model, prompt, parent | `types/pipeline.ts`, `NodeDeck.tsx`; WORKSHOP_CRITIQUE §4 | "take", "alternative", "result" → **Version** in UI, `variant` in code |
| **Layer** | A non-destructive overlay on a version: shape, text, image, mask (include/exclude), adjustment; tree with groups | `lib/pipeline/layers.ts`, `layerTree.ts`, `LayerTree.tsx`, `LayerEditorModal.tsx` | "element list" (README/Design), "annotation layer" → **Layer** |
| **Mask (include / exclude)** | A layer that aims (include) or protects (exclude) an AI edit; injected as text directives into image-edit prompts | `lib/pipeline/layers.ts`; WORKSHOP_CRITIQUE §3.3 | "region directive", "protect/aim" → **Mask** |
| **Retouch** | Inspector tab of one-click AI corrections (cleanup, faces, focus, colour, light, time, weather, angle, add/remove object) | `components/workshop/RetouchPanel.tsx`, `lib/pipeline/retouch.ts` | "Correct", "AI edit" → **Retouch** |
| **Source** | Anything brought in as input: imported file, reference, drawing, script text, URL | `lib/pipeline/ingest.ts`; `*-import` nodes; Home filter "Source" | ⚠ README `source` = origin field (imported/generated/remixed…), Home filter "Source" = origin; the user means *inputs* ("set sources") → **Source** = input material; **Origin** = how an asset came to be |
| **Asset** | A file the project owns (image, video, audio, text…) in the Explorer tree; generated ones under `Generated/` | `stores/fileStore.ts`; `types/index.ts` | "file", "media", "item" → **Asset** in UI lists, "file" for disk |
| **Origin** | How an asset came to be: inspiration · manual · imported · generated · remixed · assembled | Prompt.md §5, DATA_ARCHITECTURE §2.5 (with colour tokens) | `source` (README §C: imported/generated/remixed/duplicated/manual/external) → one enum, one name (check `types/index.ts`) |
| **Reference** | An input image/card that steers style, not a deliverable | `moodboard-import`; *(studio)* `ref.card` (160 cards) | "inspiration asset", "mood board image", "style reference" → **Reference** |
| **Character / Location / Prop** | World entities (profile nodes in the World stage; studio "Subjects" with traits) | `character-profile`, `location-profile`, `prop-design`; *(studio)* `ref.entity` | "Characters & places", "Subject", "entity", "Character Database" → **Character / Location / Prop**; "Subject" studio-only |
| **Style DNA** | Node holding signature keywords + avoid-list injected into every image node via the style port | `style-dna` node | "style lock", "look", "Style Guide" → **Style DNA** |
| **Prompt** | Text sent to a model; crafted by `prompt-craft` (Prompt Lab) or templates. **R12:** also the **Prompt card** (type `prompt`) — see §7 | `catalog.ts`; `paramTemplates`; `lib/pipeline/nodes/prompt.ts` | "Prompt Lab" (node title) ok; "prompt template" vs "param template" → **Template** = saved parameter set |

## 4. Making things run

| Term | Definition | Where defined | Synonyms → retire |
|---|---|---|---|
| **Generate** | Run a node that calls a model and adds a version | node **Generate** button; `pages/api/generate.ts`; Home left-panel Generate | "cook" (PROJECT_INTERFACE, TouchDesigner), "run", "render" → **Generate** for one node, **Run pipeline** for all |
| **Provider** | A company/API that hosts models (Google, OpenAI, Anthropic, fal, Replicate, Stability, local ComfyUI/Ollama) | `lib/ai/registry.ts`, `lib/ai/providers/*`; *(studio)* `core/providers.ts` | "AI provider", "service", "API" → **Provider** |
| **Model** | One named model of a provider (`gemini-3.1-flash-image` = Nano Banana 2; `imagen-3.0-generate-002`) | `lib/ai/catalog.ts`, `lib/pipeline/bananaModels.ts` | "banana2", "Nanobanana", "generator" → UI shows the **model's real name**; "generator" = any node of a generate kind (code `generator` NodeType is legacy) |
| **Generator** | Legacy/loose: the image-generation node or the Home hero | DATA_ARCHITECTURE NodeType `generator`; HOME_INTERFACE "pipeline is a branch under the generator" | → retire; say "image node" or **Asset Creator** (Home hero) |
| **API key** | Credential for a provider; server-side only, last 4 shown | `.env.local`, `.ars-settings.json`; guardian/provider-broker | "token", "key" → **API key** |
| **Pre-run gate / cost estimate** | Confirmation showing calls × unit price before a paid run | *(studio)* `core/diagnostics.ts` built; Next app: absent (BACKLOG G2) | "cost gate", "consent" → **Cost check** (Q to designer) |
| **Loop** | Iterate a body over a range (frames/scenes) with carry | *(studio)* `flow.stack` Z Stack + `flow.collect`; Next app: planned (BACKLOG G1) | "Z stack", "for-each", "batch" → **Loop** in UI; "Z Stack" studio-only |
| **History** | One list of workshop edits as sentences; Undo/Redo walk it | `window.__arsHistory`; PROJECT_INTERFACE "one history" | "action log", "corner log", "undo stack" → **History** |
| **Degraded mode** | App running without `DATABASE_URL`: local disk only, `/api/health` 503 | PROGRAM, BRIEF | "offline mode", "Mode 1" (README) → **Offline (local only)** in UI |
| **Sync** | Mac ↔ home server ↔ OneDrive reconciliation; conflict copies, never deletes | `lib/sync/syncEngine.ts`; OFFLINE_SYNC | — |

## 5. Process vocabulary (agents and docs)

| Term | Definition | Where | Synonyms → retire |
|---|---|---|---|
| **built / declared / planned** | built = ran it (with date); declared = code exists, not reachable from the UI; planned = no code | `.claude/agents/scribe.md` | surveyor's "works / declared / absent"; emoji ✅/⚠️/❌/⬜/🆕; "Live/Stub" → use the three words |
| **Canon** | The doc that wins when two disagree | this glossary §6 | "source of truth" claimed by HERMES_SUPERPROMPT *and* PROGRAM.md → see §6 |
| **Drift** | A doc claim the code no longer supports | boards/scribe.md "Docs drift" | — |
| **Supersession** | A section kept but marked superseded with a pointer to the truth | `.claude/agents/scribe.md` | deletion → never |
| **Donor / destination** | Merge programme roles: donor = Deno studio (now `lib/studio/`), destination = the Next app | PROGRAM.md, LEDGER R2.1 | `../ArsTechnicAI`, "ArsTechnicAI-app", "the Desktop app is the base" (MERGE_PLAN) → stale |

## 6. Canon order (proposal, for W3)
1. Code (`types/*.ts`, `lib/pipeline/catalog.ts`, `ProjectsGrid.tsx` options) for names and counts.
2. `docs/merge/LEDGER.md` for what ran (append-only, quoted output).
3. `docs/merge/PROGRAM.md` + `BACKLOG.md` for process and open work (after fixing the donor path).
4. `docs/HOME_INTERFACE.md`, `docs/PROJECT_INTERFACE.md`, `docs/DIRECTOR_ANALYSIS.md` for surface behaviour.
5. Everything stamped "v2.0 · June 2026" (README, Design, ARCHITECTURE, Prompt, Structure, HERMES_SUPERPROMPT, DATA_ARCHITECTURE, PROJECT_SYSTEM_EXPANSION, TEST_RESULTS, HEALTH_ERROR_SYSTEM_PLAN) = vision/aspiration until upgraded; their status columns are not evidence.
6. `lib/studio/**` docs: canon for the studio only.

## 7. Workshop prompts, runs and wires (R12, built 2026-12-11)

Source of truth: `docs/r12/SPEC.md` §0; status per requirement in `docs/r12/RESULTS.md`. These entries win over older rows above where they overlap (Node → Card in the UI, Port / Link → Port + Wire).

| Term | Definition | Where defined | Synonyms → retire |
|---|---|---|---|
| **Card** | A node as drawn on the Workshop canvas. User-facing word; code keeps `PipelineNode` | `components/workshop/PipelineNodeCard.tsx` | "node" in UI copy, "block" → **Card** in UI, `node` in code |
| **Port** | A typed socket on a card edge: **input port** (left) receives, **output port** (right) emits; type (`text`, `image`, `image-set`, `character`, …) and colour. Read only through `nodePorts.ts` | `types/pipeline.ts` `PipelinePort`; `lib/pipeline/nodePorts.ts` | "connection dot", "socket" → **Port** |
| **Add slot** | The single `+ input` row on an adaptive card; a wire dropped on it goes to the first compatible free port, or a chooser opens when several fit | `lib/pipeline/adaptivePorts.ts` (`ADD_SLOT_PORT_ID = '+input'`), `components/workshop/prompt/addSlot.tsx` | "plus port", "any port" → **Add slot** (it is not an `any` port) |
| **Adaptive ports** | A card with ≥ 4 optional inputs (`ADAPTIVE_MIN_OPTIONAL`, e.g. Generate) shows required + wired inputs and one add slot; unused typed ports stay valid targets and appear while a compatible wire is pending; card height follows the visible rows | `lib/pipeline/adaptivePorts.ts` (`inputRows`, `routeWire`, `setAdaptiveEdgeSource`) | "hidden ports", "port declutter" → **Adaptive ports** |
| **Wire** | A connection from an output port to an input port | `PipelineEdge` (`types/pipeline.ts`) | "link" (UI), "edge" (code only), "connection" → **Wire** in UI, `edge` in code |
| **Pending wire** | A wire being made: one end on a port, the free end following the pointer (`store.pendingEdge`); started by dragging a port (drag mode), clicking it (click-to-connect) or Enter on a focused port (keyboard) | `stores/pipelineStore.ts`, `lib/pipeline/wireGesture.ts`, `flow/useWireDrag.ts` | "dangling wire", "stuck wire" → **Pending wire** |
| **Link wheel** | The radial chooser of card types that can take the pending wire; picking one spawns a linked card at the free end. Opens on drop, on left/right click on empty canvas, or Enter / Shift+F10 on the canvas | `components/workshop/ChoiceWheel.tsx`, `flow/LinkWheelOverlay`, `spawnLinkedNode` | "wire wheel", "radial menu" → **Link wheel** |
| **Delete wire** | The link wheel's centre control: cancels the pending wire (same as Esc) | `wireGesture.ts` `DELETE_WIRE_LABEL`, `[data-wheel-centre]` | "cancel slice" → **Delete wire** |
| **@tag** | Inline token `@{script:<cardId>}` (storage name kept) that stands for the whole text of another wired Prompt card; shown as a chip `@Title` in the source card's colour. Wired ⇔ tagged on the Prompt `context` port | `lib/pipeline/promptTags.ts`, `promptTagsSync.ts`, `scriptComposition.ts` | "script tag", "prompt reference", raw `@{script:…}` in UI → **@tag** |
| **Missing-card chip** | Red chip for an @tag whose card no longer exists; kept in the text (undo restores the card), skipped by expansion, removable with × / Delete | `[data-tag-missing]`, `missingTagIds` (promptTags.ts) | "ghost tag", "broken tag" → **Missing-card chip** |
| **Unroll** | The fully expanded text of a prompt with each inserted part attributed to its source card; depth shown as `›› N` (screen readers: "Level N:"); a cycle stops with `↻ cycle stopped` | `expandTagsTree`, `tagTreeText` (scriptComposition.ts); `components/workshop/prompt/PromptText.tsx` | "expand", "flatten" → **Unroll** |
| **AI writing mode** | Prompt card param `generationMode`: Hand-written (default, never runs) · New draft · Weave @tags · Continue · Refine. Any mode other than Hand-written makes the Prompt a paid runnable card (Gemini text model) | `lib/pipeline/nodes/prompt.ts`, `SCRIPT_MODES` (scriptComposition.ts), `isAiWritingPrompt` (runQuote.ts), `runners/prompt.ts` | **Write Script** (card) → **retired**: "Prompt in an AI writing mode" |
| **Run target** | What the toolbar Run runs: the selection (+ unmet upstream) or, with nothing selected, the whole pipeline | `components/workshop/flow/RunTargetButton.tsx`, `runTarget` / `quoteRun({ only })` (runQuote.ts) | "Run all" for the toolbar button → **Run pipeline** / **Run selection**; *keep, scoped:* the Generate inspector's "Run all" = every run of that one card |
| **Run state** | Per card: `idle` · `needs-setup` · `ready` · `running` · `done` · `failed:model` · `failed:other`; drives label, colour and tooltip of every Run surface | `deriveRunState`, `runButtonView` (lib/pipeline/runState.ts) | "status" (store field, narrower) → **Run state** in docs |
| **Provider** | The company/API a model belongs to (Google, OpenAI, Anthropic, …); colour dot on run buttons | `lib/usage/providers.ts`, `cardModel` (runState.ts) | see §4 **Provider** — same term |
| **Model readiness** | Whether the configured key can call the card's model: `ready` · `unchecked` · `unavailable` (last run failed with *Model unavailable*) · `no-key` | `modelReadiness` (runState.ts) | "key status" → **Model readiness** |
| **Fix model** | Run-state button label for `failed:model`: opens the inspector on the Model field with the error, the models tried and the alternatives (models this key already failed on are marked) | `CardRunButton.tsx`, `GenerateRunState.tsx`, `modelAlternatives` / `untriedAlternatives` (runState.ts) | "Retry" on a model failure → **Fix model** |
| **Model-unavailable error** | 502 body `{ error, code: 'model-unavailable', tried, suggestion }` from `/api/pipeline/generate` and `/api/nb3/run` | `lib/pipeline/modelError.ts`, `lib/nb3/errorShape.ts` | parsing "Model unavailable" text → retire (use `code`) |

**Retired by R12:** **Write Script** (card / `script-gen`, now legacy and converted to a Prompt card in an AI writing mode) · **Scripts input** and **Prompts input** (port labels; both now **Prompt**: Prompt card input `context`, Generate input `prompt`) · "Set up" as the only card button state (now one run-state button).
