# camera-HANDOFF (lane camera, D6/U9) — status: READY

## Done
- lib/camera/shots.ts — CameraShot model, 15 presets (Turnaround replaces, ≤8), clamp/wrap, readShots, labels "#k …"
- lib/camera/prompt.ts — yaw/pitch/roll/distance/lens/shot words, buildReanglePrompt (chain + subject-ref numbering, OTS)
- lib/camera/plan.ts — refBudget (≤12 refs: wired first, then most recent angles), cost estimate, generate label
- lib/camera/orbit.ts — top-view / elevation geometry, keyboard steps
- lib/pipeline/nodes/cameraAngle.ts — `camera-angle` def (image + refs + character in, image out; execution banana-image-edit until C-1)
- lib/pipeline/runners/cameraAngle.ts — runCameraAngle(ctx, deps): chain (sequential, labelled earlier angles) / parallel (2 in flight),
  stop before every paid call, failure keeps finished angles, meta.camera/cameraRun/from
- components/workshop/camera/{OrbitControl.tsx, Camera.module.css}; components/workshop/nodePanels/CameraAnglePanel.tsx (replaceForm)
- tests/lib/w7-camera.test.ts 26/26; tsc 0 in camera paths (total 423)
- Browser proofs + screenshots: see b-camera.md READY; artifacts/w7-nodes/camera/*.png
- Ring review of resize posted (b-camera.md)

## Open
- proposals-camera.md C-1…C-5 (parent): nb3 execution, duplicate footer Run button, `angles` image-set output, ctx.warn, neutral stop.
- Paid live check (parent, Wave C): 3 angles chained on the sandbox portrait ≈ $0.26 at 2K.

## Commands
NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-camera.test.ts 2>&1 | tail -8
deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -iE "camera"
# Browser that renders while the display sleeps (own profile, port 9341):
"/Users/macmax/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" --headless=new --disable-gpu --disable-gpu-vsync --disable-frame-rate-limit --remote-debugging-port=9341 --user-data-dir=$HOME/.hermes/cache/scratch/w7cam/prof --no-first-run --window-size=1440,900 about:blank
deno run -A ~/.hermes/cache/scratch/w7cam/cdp.ts <probe.js> [url]   # SHOT=<png> for a screenshot; probes p1…p8.js beside it
