# HANDOFF — lane nb3nodes (D4)

## Done
1. lib/nb3/estimate.ts (shared estimateUsd), lib/nb3/nodeOps.ts (planNb3Node, upscaleTarget legacy factor map,
   maskStatus, perceiveMaps, estimatePlanUsd), lib/nb3/maskStore.ts + pages/api/nb3/mask.ts (painted mask → binary PNG file),
   lib/nb3/client.ts additive: maskCanvasToPng, saveMaskCanvas, maskToCanvas (callNb3/validateOp untouched).
2. lib/pipeline/nodes/nb3Nodes.ts: nb3-edit, nb3-layers, nb3-cutout, nb3-svg, nb3-depth + upscale retargeted (param `target`).
3. lib/pipeline/runners/nb3.ts: makeNb3Runner(type, deps) registered for all 6 types; every version gets `from`.
4. tests/lib/w7-nb3-nodes.test.ts — 24 tests green.

5. Nb3NodePanels.tsx (replaceForm panel for all 6 types: source thumb + mask overlay, def-driven fields, Paint/Edit/Clear mask → /api/nb3/mask → params maskUrl/maskSize/maskFor, stale-mask block, estimate from the same plan, Run). Nb3Panel.tsx uses lib/nb3/estimate.ts + presets.ts and gains "Make a node" (spawns the matching node wired, form values + painted mask carried). tsc: 0 errors in my paths (total 478).

6. Tests: tests/lib/w7-nb3-panel.test.ts (server-render, store mocked) 7/7; total 48/48 with nb3.test.ts.
7. proposals-nb3nodes.md (P1 icons, P2 Run label, P3 nb3 execution, P4 blueprint seed). Board: DEP-READY, @canvas, REVIEW lightroom PASS.
8. Live: POST :3010/api/nb3/mask → 200 binary PNG (test file deleted after).

## Next / open
- Browser click path NOT walked: headless Chrome renders no frames on this host (rAF never fires, __next empty).
  Retry with session w7b-nb3 when frames work: home → + New Project "W7 nb3nodes sandbox" → Add node → Import Image +
  "Masked Edit" → wire image→image → select Masked Edit → Paint mask → Use this mask (params.maskUrl set) → wrap
  window.fetch for /api/nb3/run with a fixture → Run → new version with meta.from.

## Commands
NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-nb3-nodes.test.ts tests/lib/w7-nb3-panel.test.ts tests/lib/nb3.test.ts
deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -E "nb3|Nb3"
