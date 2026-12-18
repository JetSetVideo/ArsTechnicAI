# R16 SPEC + CONTRACT — Generate (binding for the R16 lanes)

Inputs: DRAFT.md (ask), CARTO.md (root causes, file:line, lane split — follow it), NODE-SENTENCE.md (grammar, option table, colour map),
audits in ~/.hermes/cache/scratch/r16/audit/{security,perf-stability,strength,digestion,a11y}.md, before shots
artifacts/r16-generate/shots/before/INDEX.md. Rules, gates and the browser recipe: docs/r15-character-flow/COMMON.md (read FIRST).
Baseline HEAD 6df824f; tsc 417; vitest tests/lib 2297 green.

## Parent decisions (H1–H10)
- **H1 NB3 makes pictures from words** (Google docs; CARTO GN-2). Prompt-only NB3 runs are allowed; NB3 with a picture in ANY picture role
  runs (Subject = edit base; Reference/Sketch = labelled extra pictures, never edited). Proven with fakes only — no live paid check until
  the user says yes.
- **H2 Default model follows the key**: free ListModels probe (`/api/providers/google/models`, cached per key hash, never logs the key);
  successes are remembered as well as failures. New Generate = the cheapest image model the key serves; unknown → today's default, with
  the card saying which model it will use.
- **H3 Card = the runnable sentence** (NODE-SENTENCE): no card "Set up"/Run button on Generate (`cardRun:false`); the subtitle line =
  status · model · price (user's words override R15 D6 for Generate); one merged preview/status block; an output line "→ <file name> in
  <folder>". Every option shown on the face is a word that opens its field.
- **H4 Toolbar runs, panel configures**: the panel's "Run first item / Run all" row is removed; Run selection is the run. The w10-safety
  confirm source gate moves with the confirm to RunTargetButton. A selected Generate with a prompt OR a picture is runnable.
- **H5 Fake options go**: Seed and "Same seed for the whole batch" are removed (stored values ignored, never sent). Every option a model
  really accepts is shown (NB3 thinking, background, 8K, extra shapes…) via one value-free table `MODEL_OPTIONS`.
- **H6 No re-pay for naming** (SEC-01): name template, title, project name, format, Save to never enter the batch/item key; `{date}` is
  resolved at save time only. Same rule as R15 ADV-03.
- **H7 Money and safety P0/P1s are in scope**: STAB-01/STR-01 (>24 versions re-pay: freshness must not depend on kept versions — record
  done item keys in `meta`), STR-02 (deleted card stops its batch, no further calls), SEC-07/STR-03 (save preflight before paying,
  like the Sheet), SEC-02 (one quoted item = at most one billed call; a no-picture answer stops, never tries 9 models), SEC-03 (no silent
  pricier fallback: fallback only to a model at ≤ the quoted price, recorded with its price), SEC-04/05 (real-path resolution, no
  symlinks, magic-byte check, preview serves only files the app saved), STR-07 (any model-not-found stops the batch), STR-09 (selection
  count = what runs).
- **H8 Colour = data family** (NODE-SENTENCE map, ≥ 4.5:1): picture #FBBF24, text #38BDF8, Generate = amber→sky gradient, character
  #FB7185, audio #34D399, video #A78BFA, other #A1A1AA; each family also has a port SHAPE. Card accent = its output family; the stage
  colour stays only in stage/lane labels. Panel chips/tags use the same family colours.
- **H9 Truthful destination**: the library is flat; the panel/card say "Library · <file name>" (project prefix in the name), never
  "<project>/Generated".
- **H10 Tabs**: Layers + Info merge into one tab "Versions" (versions, overlay layers, made from / used by). Old tab ids map to it.

## CONTRACT (freeze; optional fields; code against it)
- WIRE → `lib/pipeline/pictureRoles.ts`: `type PictureRole = 'subject'|'reference'|'sketch'|'notes'`; `pictureRoleOf(edge, node)`;
  `ROLE_PORT: Record<PictureRole, portId>`; `setInputRole(nodeId, edgeId, role)` (store write via `usePipelineStore.setState` +
  `labelLastEdit("Set <source> as <Role> of <card>")`, one undo step). Picture drops default to `subject` (Pictures).
- MODEL → `lib/pipeline/generateModels.ts` `MODEL_OPTIONS: Record<modelId, {label, makesFromWords, editsPictures, maxPictures,
  ratios, sizes, thinking?, background?, …}>`; `GeneratePlan.blockerShort?: string` (one-line fix for toolbar + card);
  `lib/ai/keyModels.ts` `useKeyModels()` / `defaultImageModel(served)`.
- CARD → `lib/files/outputName.ts` `outputLine(plan): { name: string; where: string }`; `components/workshop/nodePanels/
  GenerateCardFace.tsx` props `{ node, active }` registered by PANEL (`registerNodePanel('generate', {..., cardRun:false, Card})`).
- COLOUR → `lib/pipeline/typeFamily.ts` `familyOf(portType)`, `familyColor(f)`, `familyShape(f)`, `cardFamilies(node)`.
- SPEND → `meta.doneItems` (string[] item keys) on Generate versions or node meta for freshness; `checkSaveTarget` reused before paying.

## Lanes (one lane per file; anything else → artifacts/r16-generate/<lane>/proposals.md, exact anchor → replacement)
| Lane | Items | Files |
|---|---|---|
| MODEL | GN-2, GN-9, H1, H2, H5 (plan/UI data side) | lib/nb3/ops.ts · lib/nb3/estimate.ts · lib/pipeline/generatePlan.ts · lib/pipeline/nodes/generate.ts · lib/pipeline/bananaModels.ts · lib/pipeline/runState.ts · lib/pipeline/modelError.ts · pages/api/nb3/run.ts · NEW lib/pipeline/generateModels.ts · NEW lib/ai/keyModels.ts · NEW pages/api/providers/google/models.ts · tests w10-generate, nb3 ops, NEW r16-model.test.ts |
| SPEND | H6, H7 (all money/safety rows), runner side of H1 | lib/pipeline/runners/generate.ts · pages/api/pipeline/generate.ts · lib/files/saveOutput.ts · lib/files/saveFolder.ts · pages/api/pipeline/save-output.ts · lib/expand/api.ts (SEC-06 owner rule: localhost owner only) · NEW tests r16-spend.test.ts |
| WIRE | GN-1, A11Y port hint/roving | components/workshop/PipelineNodeCard.tsx · lib/pipeline/adaptivePorts.ts · lib/pipeline/wireGesture.ts · components/workshop/prompt/addSlot.tsx · NEW lib/pipeline/pictureRoles.ts · tests r12-wire-fix, r15-ports, NEW r16-wire.test.ts |
| RUN | GN-3, H4 (toolbar side), STR-09, A11Y-01 (focus after run), run announcements | lib/pipeline/runQuote.ts · components/workshop/flow/RunTargetButton.tsx · flow/RunPipeline.module.css · tests r12/r15 run, w10-safety (gate move), NEW r16-run.test.ts |
| CARD | GN-4, GN-6 card line, H3 | NEW components/workshop/nodePanels/GenerateCardFace.tsx + .module.css · lib/files/outputName.ts · components/workshop/flow/CardRunButton.tsx + .module.css · NEW r16-card.test.ts |
| PANEL | GN-7, GN-6 panel top, GN-1 role chips on every picture row, Add input chips create+wire, A11Y-02/03 (sticky cover, Space), radio arrows, focus rings | components/workshop/nodePanels/GeneratePanel.tsx + .module.css · components/workshop/prompt/GenerateInputList.tsx · nodePanels/GenerateRunState.tsx + .module.css · NEW r16-panel.test.ts |
| COLOUR | GN-5, H8 | components/workshop/geometry.ts · NEW lib/pipeline/typeFamily.ts · components/workshop/WorkshopFlow.module.css · components/workshop/prompt/PromptText.tsx · prompt/PromptComposition.module.css · NEW r16-colour.test.ts |
| TABS | GN-8, H10 | components/workshop/inspector/tabs.ts · components/workshop/NodeInspector.tsx · components/workshop/LayerSystem.tsx · components/workshop/inspector/LinkedAssetsPanel.tsx · tests w7-inspector, w9-tab |
| PERF | PERF-01..06, STAB-02 UI side | components/workshop/flow/useParentScripts.ts (or its real path) · components/layout/ExplorerPanel.tsx (render scope only) · NEW lib/pipeline/planCache.ts (memo of generatePlan/batchKeyOf keyed by params + upstream version ids; MODEL and SPEND call it via proposals) · NEW r16-perf.test.ts |
| PARENT | hub | stores/pipelineStore.ts (STAB-03: a batch's versions = one undo step; undo never drops a paid picture silently) · types/pipeline.ts · lib/pipeline/catalog.ts · nodePanels/registry.tsx · docs |

## Acceptance (parent walk, mouse-only 1440×900 + 1280×720, user-scene SANDBOX, every paid route faked + counted)
Picture dropped anywhere on Generate → Pictures (Subject); role switch = 1 labelled step; NB3 + prompt only runs (fake); NB3 + picture on
Sketch runs; toolbar with Generate selected says what runs and its price; card: no Run/Set up button, subtitle = status · model · price,
output line = real file name + "Library"; panel order: request summary, inputs (full width), Picture (model/shape/size/how many), Save,
no run row, no Seed; Add input chip creates + wires one card (1 step); family colours on ports/cards/chips ≥ 4.5:1; one "Versions" tab;
30-item batch then Run = 0 calls; delete card mid-run = no further calls; refused folder = 0 paid calls; rename = 0 calls; typing in a
Prompt with 50 Generate cards ≤ 40 ms/key; blind judges after > before.
