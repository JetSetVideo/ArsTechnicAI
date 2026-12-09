# resize lane — HANDOFF
## Done (tests 49/49, tsc 0 in my paths; repo total 478 ≤ 492)
- lib/expand/resize.ts (NEW, pure): resizeSettings (legacy = no outputSize), resizeCanvas, resizeLayout, extendScale, autoAnchor, planLine, newSpaceLine, wantsRedetail, usableOriginPath.
- lib/expand/prompt.ts: fill modes subject(default)/background/…; normalizeFillMode ('continue'→'subject'); FRAMINGS; prompt with anchor/redetail/subjectNote.
- lib/expand/geometry.ts: tokens {node} {v} {q}, RESIZE_NAME_TEMPLATE, nodeSlug, tif, makeOutputMatcher(template, nodeTitle).
- lib/expand/server.ts: planExpand → resizeLayout; crop/fit no model; originPath → Same folder for wires; saveTo 'folder'; quality.
- pages/api/expand/run.ts: owner gate for originPath/folder. lib/expand/client.ts: new params.
- lib/pipeline/nodes/resize.ts: title Resize + params. lib/pipeline/runners/resize.ts: registered runner.
- components/workshop/nodePanels/ResizePanel.tsx (replaceForm), expand/ExpandFields.tsx (layout-driven editor), useExpandSources.ts (wired path).
- tests/lib/w7-resize.test.ts (14 tests).
- proposals: artifacts/w7-nodes/proposals-resize.md
## Next
- browser check on :3010 BLOCKED (page never hydrated, see board); retry when the server is idle. Ring review of inspector DONE (board).
## Commands
NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-resize.test.ts tests/lib/expandGeometry.test.ts tests/lib/expandServer.test.ts tests/lib/expandAlign.test.ts
deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -E "lib/expand|api/expand|workshop/expand|ResizePanel|nodes/resize|runners/resize|w7-resize"
