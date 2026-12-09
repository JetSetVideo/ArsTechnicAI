# canvas HANDOFF — READY
Done: D7 group drag, D8 wheel geometry/size/placement/families, D9 refusal toast, icons, nb3nodes P1/P2, ring review of nb3nodes (PASS). Board: artifacts/w7-nodes/b-canvas.md (READY table with numbers).
Re-run: NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/wheelSlices.test.ts tests/lib/w7-canvas-groupdrag.test.ts tests/lib/w7-canvas-refusal.test.ts
Browser (Playwright MCP, harness Chrome renders no frames): browser_run_code_unsafe filename=~/.hermes/cache/scratch/w7canvas/open.js, then groupdrag.js / wheel.js / refusal.js; setsize{200,280,420}.js changes Settings › Node wheel size (left at 280).
Open: Add-node family sub-headings (P-ux-8), selection bar anchor candidates (P-ux-7), 420 px wheel band on short canvases.
