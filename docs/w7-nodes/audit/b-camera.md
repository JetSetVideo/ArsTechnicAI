# b-camera — W7 Wave B lane `camera` (D6 / U9 Camera Angle node)

## CLAIM
Owner of: lib/pipeline/nodes/cameraAngle.ts, lib/pipeline/runners/cameraAngle.ts,
components/workshop/nodePanels/CameraAnglePanel.tsx, components/workshop/camera/**, lib/camera/**, tests/lib/w7-camera*.test.ts.
Plan: pure lib/camera (shots+presets, prompt words, ref budget, estimate) → node def → runner (chain/parallel, stop, lineage) → panel
(top-view orbit + elevation + numeric fields, 15 preset chips, angle list ≤8, cost on Generate) → tests (mocked fetch) → browser (no Run).
Execution type: `banana-image-edit` (same as nb3nodes lane) until the parent adds `nb3`; the registered runner replaces the store branch.

## Progress
- started
- 00:12 lib/camera/{shots,prompt,plan}.ts + node def + runner written; tests next
- 00:15 tests/lib/w7-camera.test.ts 22/22 green (pure, runner chain/parallel/stop/fail with mocked fetch→real callNb3+validateOp, store runNode). Panel next.
- 00:18 panel + components/workshop/camera/{OrbitControl.tsx,Camera.module.css} + lib/camera/orbit.ts written; tsc 0 errors in camera paths (total 478). Browser check next.

## READY (code + tests + browser with mocked NB3)
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-camera.test.ts` → 26/26 (shots/presets 7, prompt words 4,
  plan 2, node def 1, runner via real callNb3 + mocked fetch + real validateOp 7, store runNode 1, orbit geometry/keyboard 4).
- tsc: 0 errors in camera paths (repo total 478 ≤ 492).
- Browser (own headless Chrome :9341, see note below; project "W7 camera sandbox"):
  Add node › search "camera" lists **Camera Angle**; Import Image (portrait) wired → Camera Angle; panel replaces the form.
  Chips Low/Back/OTS R → 4/8 rows + "Over-the-shoulder of" field; PointerEvent drag of dot 2 to the left → yaw −90 (row "90° L",
  aria-valuetext updated); keyboard on dot 1 → →, ⇧→, ↑, + = yaw 45→65, pitch 5→10, distance 1→1.25; yaw field "270"⏎ → −90;
  elevation drag → pitch 45; Turnaround → 8/8 (0,45,90,135,180,−135,−90,−45), append chips disabled;
  Generate label "Generate 8 angles · ≈ $0.74" + breakdown "refs per call 0/1/…/7".
  Mocked run (window.fetch wrapped for /api/nb3/run only, fake key): 3 angles chained → 3 sequential calls with refs [], [angle 1: Low],
  [angle 1: Low, angle 2: Back], edit/2K/high; 3 versions "#1 Low…", "#2 Back…", "#3 Profile L…", meta.from ports image / image+angle /
  image+angle+angle; status done; fetch restored. Stop clicked during call 1 → 1 call, 1 version kept.
  Screens: ~/.hermes/cache/scratch/w7cam/03-panel.png, 04-turnaround.png, 05-mocked-run.png, 06-after-stop.png (copies in artifacts/w7-nodes/camera/).
- Proposals: artifacts/w7-nodes/proposals-camera.md (C-1 nb3 execution, C-2 duplicate footer Run button, C-3 `angles` image-set output,
  C-4 ctx.warn, C-5 neutral stop).
- NOTE for every lane (browser "never hydrates", screenshots time out): the display is asleep → Chrome gets no vsync → no frames
  (rAF never fires even on a data: page). Launch your own headless Chrome with `--disable-gpu-vsync --disable-frame-rate-limit`
  (cmd in camera-HANDOFF.md); frames and hydration come back.

## REVIEW — lane resize (ring)
- PASS tests: w7-resize + expandGeometry + expandServer + expandAlign = 4 files 49/49 (run by me).
- PASS lib/pipeline/runners/resize.ts:97 — `ctx.stopped()` checked before every paid call; :113 `from` lineage on each version;
  :121 stops the batch on key/quota errors (no repeated failing spend).
- MINOR lib/pipeline/runners/resize.ts:60-64 — reads the store through the debug global `window.__arsPipeline`
  (set in components/workshop/flow/useProjectLifecycle.ts:101); if that handle is ever removed, folder-import batches silently
  shrink to the first picture. Their R-3 (`allPictures` in RunContext) fixes it — +1.
- MINOR :129 — partial failures only reach console.warn; the node shows "done". Their R-2 (= my C-4) — +1.
- Browser: their check was BLOCKED by the no-vsync issue above; the fix is in my NOTE.
