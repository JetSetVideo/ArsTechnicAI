# Board — lane nb3nodes (W7 Wave B, D4)

## CLAIM
D4: node types `nb3-edit` (mask painted in the panel, saved on the node), `nb3-layers`, `nb3-cutout`, `nb3-svg`,
`nb3-depth`; `upscale` retargeted to NB3 direct upsampling (2K/4K/8K, legacy `factor` 1.5/2→2K, 4→4K).
Files: lib/pipeline/nodes/nb3Nodes.ts, lib/pipeline/runners/nb3.ts, components/workshop/nodePanels/Nb3NodePanels.tsx,
components/workshop/Nb3Panel.tsx (+ .module.css), lib/nb3/{nodeOps,estimate,presets,maskStore}.ts (new), lib/nb3/client.ts
(additive), pages/api/nb3/mask.ts (new), tests/lib/w7-nb3-nodes.test.ts, tests/lib/w7-nb3-panel.test.ts.

## DEP-READY (lib/nb3 final for lightroom + camera)
`callNb3`, `validateOp`, `buildInteraction`, `buildBaseAndMask`, `Nb3Op.refs` — signatures UNCHANGED. Additive only:
`lib/nb3/estimate.ts` `estimateUsd(kind,size,outputs,thinking,masked)` (moved out of Nb3Panel, same numbers),
`lib/nb3/presets.ts` EDIT_PRESETS, client `maskCanvasToPng / saveMaskCanvas / maskToCanvas`, `lib/nb3/nodeOps.ts`.

## @canvas
Icon-map change for PipelineNodeCard.tsx (layers / scissors / pen-tool / eye → lucide) + optional "Run" label on NB3
cards: exact anchors in `artifacts/w7-nodes/proposals-nb3nodes.md` P1/P2.

## Progress
- [x] defs  - [x] plan (lib/nb3/nodeOps.ts) + tests  - [x] runner + tests  - [x] panels + mask persistence (/api/nb3/mask)
- [x] Nb3Panel tab: shared estimate + "Make a node" (spawns the matching node wired, carries form + painted mask)
- [~] browser: BLOCKED — headless Chrome on this host renders no frames (rAF never fires, `__next` stays empty, no JS
  error, same in spare session). Substitutes: live `POST /api/nb3/mask` on :3010 (200 binary PNG / 400 bad / 405 GET),
  server-rendered panel test (7 tests). Click path still to be walked by Wave C.

## READY
- `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-nb3-nodes.test.ts tests/lib/w7-nb3-panel.test.ts tests/lib/nb3.test.ts` → 3 files, 48/48.
- tsc: 0 errors in nb3 paths (total 478 ≤ 492).
- Mutation checks: dropping the stale-mask guard in the runner → 1 test fails; dropping it from the panel Run gate → 1 fails.

## REVIEW → lightroom: PASS (with 2 minor notes)
Read: lib/pipeline/runners/lightRoom.ts, lib/lightroom/run.ts, lib/pipeline/nodes/lightRoom.ts, nodePanels/LightRoomPanel.tsx (head).
- vitest tests/lib/w7-lightroom.test.ts → 32/32 (run by me); tsc: 0 errors in lightroom paths.
- Uses lib/nb3 only through `callNb3({ refs })` / `pictureSize` / `closestAspectRatio` — signatures unchanged by my lane, compatible.
- Lineage OK: every addVersion passes `from` (image + reference) — lib/lightroom/run.ts:94-101.
- minor: run.ts:67 renders the guide before any key check; with no key the route answers 400 after the guide work (free, just slower). Optional early `if (!ctx.apiKey) throw`.
- minor/idea: lib/lightroom/estimate.ts duplicates the NB3 price maths; `lib/nb3/estimate.ts estimateUsd('edit', size, 1, thinking, false)` + an input-image term per ref is now shared (P-dp-9). Not blocking.
- icon `lamp` is not in PipelineNodeCard ICONS yet (Sparkles fallback) — @canvas, same fix pattern as my P1.
