# W7 — Decisions after the Wave A vote (binding for Wave B)

Votes: every lane scored every other lane's top 5 (boards in `docs/w7-nodes/audit/`). All U-items scored 4–5 from
all five voters; proposals scoring ≤3 on average (Character-carries-a-face implicit lookup, Board-all-shots,
Animatic player) are **deferred** to the backlog (§5).

Foundation already landed (commit `a88ed47`, use it, do not redo):
- `lib/pipeline/nodes/kit.ts` + per-lane node-def builders merged by catalog.ts (`resize.ts`, `nb3Nodes.ts`,
  `lightRoom.ts`, `cameraAngle.ts`). Builders import only TYPES from catalog; shared option sets come via `kit`.
- `lib/pipeline/runners.ts`: `registerRunner(type, runner)`; a registered runner REPLACES the store's built-in
  branch for that type. `RunContext` = `{ node, apiKey, pictures: UpstreamPicture[] (src,nodeId,variantId,port,title,
  path?,width?,height?), texts, addVersion({..., from}), progress, stopped }`. Lane files: `lib/pipeline/runners/<lane>.ts`.
- `components/workshop/nodePanels/registry.tsx`: `registerNodePanel(type, { Panel, replaceForm? })` → shown at the top
  of the Params tab. Lane files: `components/workshop/nodePanels/<X>Panel.tsx`.
- `Nb3Op.refs` (labelled extra pictures; `callNb3({ ..., refs: [{ src: dataUrl, label }] })`); `/api/nb3/run` takes them.
- Store: `moveNodes(positions)` (one write = one undo step); `meta.from: [{nodeId, variantId, port}]` stamped on
  banana + NB3-tab versions; 6 reference pictures per banana generation.

## 1. Decisions
| D | Decision | From |
|---|----------|------|
| D1 | **Resize** = the `image-expand` type (id kept). Shape (ratio + anchor + fit Extend/Crop/Fit) is separate from **Output size** (Source / 1K / 2K / 4K / 8K long edge). The original is scaled UP into the canvas, never shrunk to make room. Acceptance: 156×210 portrait, 3:4, 2K → **1536×2048**. | P-photo-1, critic |
| D2 | Default fill mode **"Extend the subject"** + framing (bust/half/¾/full) + optional wardrobe field; old `continue` maps to it. Wording in PROPOSALS-photo P-photo-2. Background-only modes stay. | P-photo-2 (U6) |
| D3 | Resize output block: Save to (Library / Same folder / Sub-folder / Choose folder…), name template with `{v}`, live file-name preview under the field, format + quality. "Same folder" works for wired pictures (path travels: `UpstreamPicture.path`). | P-photo-3, P-graph-5 |
| D4 | **NB3 tools are node types**: `nb3-edit` (mask painted in the panel, saved on the node), `nb3-layers`, `nb3-cutout`, `nb3-svg`, `nb3-depth`, and the existing `upscale` type is **retargeted** to NB3 direct upsampling (2K/4K/8K; old `factor` maps 2→2K, 4→4K). AI Edit (`image-edit`) unchanged. The Banana 3 inspector tab stays as the quick path. | P-dp-3, P-dp-5 (U4) |
| D5 | **Light Room** `light-room` node per PROPOSALS-dp P-dp-1, v1 ≤ 6 lights, keyboard nudge for the selected light, light-plan picture sent as a labelled ref. | U8 |
| D6 | **Camera Angle** `camera-angle` node per P-dp-2, ≤ 8 angles per run, numeric yaw/pitch fields kept beside the orbit control, earlier angles sent as refs in chained mode. | U9 |
| D7 | Group drag: pressing any selected card moves ALL selected cards by the same delta via `moveNodes` (one undo). | P-ux-1 ≡ P-critic-1 (U7) |
| D8 | Wheel submenus anchored on their own slice (P-ux-2 geometry), geometry scales with the wheel-size setting (P-ux-3), wheel kept off the Film strip and above the selection bar (P-critic-5). The new node types appear in the Add-node menu and the wheel. | U5, U4 |
| D9 | A refused wire explains itself (toast: "Storyboard Frames has no picture input — …"). | P-critic-4b |
| D10 | Linked assets both ways: pure `lib/pipeline/lineage.ts` → "Made from" / "Used by" lists from wires **and** `meta.from` / `parentVariantId`, every row clickable. | P-graph-1/2 ≡ P-critic-3 (U3) |
| D11 | One "Add layer"; inspector preview capped at 200 px; picture tabs (Retouch / Banana 3 / Layers) only on nodes with a picture output ("Versions" otherwise); tab row = real `role=tablist`, Info and ⋯ never clipped; field labels linked to inputs; Delete node separated from Close and confirmable/undoable. | P-photo-4, P-ux-4/5, P-graph-6, P-critic-2 (U2) |
| D12 | `refs` (`image-set`, multi, optional) input on Storyboard Frames, Location Plates, Prop Design, Key Visual; wired text from every input reaches the prompt (templates use `{__input_<port>}`); aspect-ratio list = Gemini's real ratios (2.39:1 → "21:9 (≈2.39:1 scope)"; old saved value maps). | P-director-1/2 ≡ P-graph-3/7 ≡ P-critic-4 (U10) |
| D13 | Image generators send `imageSize` (output quality param, default 1K); the Google key goes in the `x-goog-api-key` header, never the URL. | P-photo-5, critic security |

## 2. Wave B lanes — DISJOINT write ownership
Never edit a file you do not own. Need a change elsewhere → write it as an exact anchor → replacement in
`artifacts/w7-nodes/proposals-<yourlane>.md` (the parent applies it). `stores/pipelineStore.ts`,
`lib/pipeline/runners.ts`, `runners/index.ts`, `nodePanels/registry.tsx|index.ts`, `nodes/kit.ts`, `types/pipeline.ts`
are PARENT-owned (proposals only).

| Lane | Builds | YOU OWN (create/edit) |
|------|--------|-----------------------|
| resize | D1 D2 D3 | `lib/pipeline/nodes/resize.ts`, `lib/expand/**`, `pages/api/expand/**`, `components/workshop/expand/**`, `components/workshop/nodePanels/ResizePanel.tsx`, `lib/pipeline/runners/resize.ts` (optional: move the expand run here), `tests/lib/expand*.test.ts`, `tests/lib/w7-resize*.test.ts` |
| nb3nodes | D4 | `lib/pipeline/nodes/nb3Nodes.ts`, `lib/pipeline/runners/nb3.ts`, `components/workshop/nodePanels/Nb3NodePanels.tsx`, `components/workshop/Nb3Panel.tsx`, `Nb3Panel.module.css`, `Nb3MaskPainter.tsx`, `lib/nb3/**`, `pages/api/nb3/**`, `tests/lib/nb3*.test.ts`, `tests/lib/w7-nb3*.test.ts` |
| lightroom | D5 | `lib/pipeline/nodes/lightRoom.ts`, `lib/pipeline/runners/lightRoom.ts`, `components/workshop/nodePanels/LightRoomPanel.tsx`, new `components/workshop/lightroom/**`, new `lib/lightroom/**`, `tests/lib/w7-lightroom*.test.ts` |
| camera | D6 | `lib/pipeline/nodes/cameraAngle.ts`, `lib/pipeline/runners/cameraAngle.ts`, `components/workshop/nodePanels/CameraAnglePanel.tsx`, new `components/workshop/camera/**`, new `lib/camera/**`, `tests/lib/w7-camera*.test.ts` |
| canvas | D7 D8 D9 | `components/workshop/ChoiceWheel.tsx`, `lib/pipeline/wheelSlices.ts`, `components/workshop/flow/**`, `components/workshop/PipelineNodeCard.tsx`, `components/workshop/WorkshopFlow.tsx`, `components/workshop/WorkshopFlow.module.css` (canvas/wheel/card rules only — inspector rules belong to `inspector`, add yours at the END under a `/* W7 canvas */` header), `components/workshop/SelectionBar.tsx`, `components/workshop/dragPreview.ts`, `components/workshop/geometry.ts`, `tests/lib/wheelSlices.test.ts`, `tests/lib/w7-canvas*.test.ts` |
| inspector | D10 D11 | `components/workshop/NodeInspector.tsx`, `components/workshop/LayerTree.tsx`, `LayerTree.module.css`, `components/workshop/LayerSystem.tsx`, `components/workshop/RetouchPanel.tsx`, new `lib/pipeline/lineage.ts`, new `components/workshop/inspector/**` (put inspector CSS in a new `inspector/Inspector.module.css`), `tests/lib/w7-inspector*.test.ts`, `tests/lib/lineage*.test.ts` |
| graph | D12 D13 | `lib/pipeline/catalog.ts` (except the merge block at the end), `lib/pipeline/scriptComposition.ts`, `pages/api/pipeline/generate.ts`, `lib/pipeline/bananaModels.ts`, `tests/lib/linkCandidates.test.ts`, `tests/lib/w7-graph*.test.ts`, `tests/api/**pipeline*` |

Ring review (read the diff of the files they own, post PASS/FAIL with file:line on your board):
resize → inspector → graph → canvas → nb3nodes → lightroom → camera → resize.

## 3. Rules (Wave B)
- Read `docs/w7-nodes/BRIEF.md` §3c (browser rules) and the skill `~/.hermes/skills/software-development/arstechnicai/SKILL.md`.
- **No paid calls.** Prove AI paths with mocked `fetch` (vitest) and, in the browser, by wrapping `window.fetch` so
  `/api/nb3/run` / `/api/pipeline/generate` / `/api/expand/run` return a fixture. `dryRun: true` on expand is free.
  The parent runs the real paid checks after the wave.
- All lanes share ONE dev server (:3010) that hot-reloads every lane's edits; a page reload mid-probe is normal —
  re-open your sandbox project (home → project card) and retry. A `Syntax Error` in the dev log may be another lane's
  half-written file: check the path before reacting. Never run `next build`, a second `next dev`, `npm install`.
- Gates per lane before READY: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run <your tests> 2>&1 | tail -8`
  (macOS: no `timeout`); `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -E "<your paths>"`
  must print nothing new (repo baseline 492 total; never raise it).
- Board: `artifacts/w7-nodes/b-<lane>.md` (CLAIM, progress, READY with reproduce commands + numbers + screenshot
  paths, REVIEW of your ring target, answers). Re-read all `b-*.md` after ~20, ~45, ~70 tool calls.
- Write `artifacts/w7-nodes/<lane>-HANDOFF.md` after EVERY finished step (done / next / exact commands) — lanes can be
  cut off at ~18 min of wall time; your successor continues from it.
- Never `git commit/stash/checkout/reset/add`. Never print or copy API keys.

## 4. Wave C (after integration)
critic + a fresh photo/ux pair walk every U-item in the browser with screenshots and vote PASS/FAIL per item;
parent runs the paid live checks (Resize on the user's portrait, one NB3 node, Light Room, Camera Angle).

## 5. Deferred (backlog)
P-director-3 (implicit face from Character), P-director-4 (board all shots), P-director-5 (Animatic player),
P-graph-8 (finishing-chain node types), audio nodes producing real audio, Sequence reading wired clips,
Color Grade running locally, keyboard path to node cards.
