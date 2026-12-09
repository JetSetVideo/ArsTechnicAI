# lightroom HANDOFF (D5 / U8) — READY

## Done
- step 1 pure core lib/lightroom/{lights,color,prompt,guide,rigs,estimate,run}.ts; node def + runner (runLightRoom, DI deps).
- step 2 UI: LightRoomPanel (replaceForm; thumb with draggable discs, rigs, +light, list, selected-light fields, existing, notes,
  render, prompt preview, Relight · ≈ $ / Stop) + stage portal (palette drag-create, disc drag/aim, arrows/Del/⌘D/Esc, Preview/Light plan/Original).
- step 3 tests 35/35; tsc 0 in my paths; browser walk 18/18 (artifacts/w7-nodes/lightroom/walk.js via Playwright MCP).
- step 4 board READY + ring review of camera written.

## Open
- Parent proposals L-1..L-4 (artifacts/w7-nodes/proposals-lightroom.md).
- Paid live check (parent): Relight on a real portrait with the Rembrandt rig, compare to the light plan.
- Not built (v1 scope): ⌘D duplicate in the panel thumb only works when focus is inside the panel; aim snapping (⇧) only via pointer.

## Commands
- `cd ~/Desktop/ArsTechnicAI && NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-lightroom 2>&1 | tail -8`
- `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -iE "lightroom|lightRoom"`
- Browser: `mcp__playwright__browser_run_code_unsafe { filename: "/Users/macmax/Desktop/ArsTechnicAI/artifacts/w7-nodes/lightroom/walk.js" }`
  (launches its own headless Chrome; browser_exec's Chrome gets no frames on this host).
