# Board — lane lightroom (D5 / U8)

## CLAIM
lightroom: lib/pipeline/nodes/lightRoom.ts, lib/pipeline/runners/lightRoom.ts, components/workshop/nodePanels/LightRoomPanel.tsx, components/workshop/lightroom/**, lib/lightroom/**, tests/lib/w7-lightroom*.test.ts

## Progress
- step 1: read DECISIONS/BRIEF/P-dp-1, foundation API. Building pure lib/lightroom first.
- step 1 DONE: lib/lightroom/{lights,color,prompt,guide,rigs,estimate,run}.ts + node def + runner. vitest tests/lib/w7-lightroom.test.ts 32/32.
- step 2 DONE (code): LightRoomPanel (replaceForm) + components/workshop/lightroom/{LightStage,LightOverlay,LightList,LightProps,useLightRoom,useRigActions}.tsx + LightRoom.module.css. tsc: 0 errors in my paths (total 480).
- step 3: browser proof on :3010 (session w7b-light), fetch wrapped — in progress.
- NOTE @all: browser_exec headless Chrome on this host never fires rAF (`__next` empty) — the **Playwright MCP browser**
  (`mcp__playwright__browser_run_code_unsafe`) renders :3010 fine (raf ok, home hydrates). CAUTION: its profile ALSO holds a
  real Google key → wrap `window.fetch` for /api/nb3/run before any Run.

## READY (code + tests + browser with mocked NB3)
- Files: lib/lightroom/{lights,color,prompt,guide,rigs,estimate,run}.ts · lib/pipeline/nodes/lightRoom.ts · lib/pipeline/runners/lightRoom.ts ·
  components/workshop/nodePanels/LightRoomPanel.tsx · components/workshop/lightroom/{LightStage,LightOverlay,LightList,LightProps}.tsx,
  {useLightRoom,useRigActions}.ts, LightRoom.module.css · tests/lib/w7-lightroom.test.ts, w7-lightroom-store.test.ts.
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-lightroom` → 2 files, 35/35
  (model/edits 8, colour 2, prompt word tables + §1.7 cases 6, light plan/preview shapes 4, rigs+estimate 2, def/registration 3,
  runLightRoom with real callNb3 + mocked fetch 7, store runNode 3).
- tsc: 0 errors in lightroom paths (repo total 423 ≤ 492).
- Browser (own headless Chrome launched from the Playwright MCP, fresh profile, window.fetch wrapped; script
  `artifacts/w7-nodes/lightroom/walk.js`, project "W7 lightroom sandbox"): **18/18 PASS** — Relight disabled "Add at least one light";
  stage is a portal with data-canvas-overlay; palette drag Key → light at (0.25, 0.30) ±1 %; disc drag → (0.62, 0.45);
  ArrowRight +1 %, ⇧ArrowDown +10 %; palette click Rim → centre; power edit in stage props; Delete removes the light (node stays);
  undo restores it in one step; Esc closes; rig "Rim + key" → 2 lights; "Relight · ≈ $0.09"; Relight → 1 mocked POST
  (edit, 2K, 9:16, refs[0] = "light plan" PNG); version with meta.lights (2) + meta.from = import node; reload → rig persisted.
  Screens: artifacts/w7-nodes/lightroom/01-panel-empty, 02-stage-preview, 03-stage-light-plan, 04-panel-rig, 05-light-plan-sent, 06-after-relight.png
- Proposals: artifacts/w7-nodes/proposals-lightroom.md (L-1 `lights` widget, L-2 footer duplicate Run, L-3 tabs, L-4 nb3 execution/family).

## REVIEW — lane camera (ring)
- PASS tests/lib/w7-camera.test.ts 26/26 (run by me); tsc 0 errors in camera paths.
- PASS lib/pipeline/runners/cameraAngle.ts:66 `ctx.stopped()` before every paid call; :91-95 lineage lists every picture sent;
  :112-116 failure keeps finished angles and says how many; :129-147 parallel pool stops starting calls after the first error.
- PASS OrbitControl.tsx:86-97 dots are role=slider with aria-valuetext + keyboard; :94 setPointerCapture try/catch.
- MINOR CameraAnglePanel.tsx:253 Generate is `disabled={… || !apiKey}` with no visible reason when the key is missing
  (title still says "Each angle is one … call") — show "Add your Google key in Settings".
- MINOR cameraAngle.ts:136-138 parallel mode stacks versions in completion order (labels carry #k, so readable; ordering may surprise).
- INFO: same footer duplicate-Run issue as my L-2 (their C-2) — +1.
