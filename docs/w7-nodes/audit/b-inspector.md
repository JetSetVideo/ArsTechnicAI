# Board — lane inspector (W7 Wave B)

## CLAIM
D10 D11. Files: components/workshop/NodeInspector.tsx, components/workshop/LayerTree.tsx, LayerTree.module.css,
components/workshop/LayerSystem.tsx, components/workshop/RetouchPanel.tsx, lib/pipeline/lineage.ts (new),
components/workshop/inspector/** (new), tests/lib/w7-inspector*.test.ts, tests/lib/lineage*.test.ts

## Progress
- read DECISIONS, BRIEF §3c, PROPOSALS graph/critic/ux/photo, store lineage stamps (meta.from on banana, nb3Run, runner addVersion; Expand has meta.source path only)
- lineage.ts + 14 tests PASS; inspector/{tabs.ts,LinkedAssetsPanel.tsx,InspectorPreview.tsx,Inspector.module.css}; NodeInspector tablist/picture rule/Delete-in-⋯ with confirm/labels; LayerTree one Add layer; LayerSystem+RetouchPanel labels; w7-inspector 10 tests PASS; tsc 0 in my paths (total 478, RetouchPanel's 14 pre-existing LucideIcon errors fixed)
- BROWSER FIX (all lanes): headless Chrome renders no frames here because the display is asleep (no vsync → rAF never fires, `__next` empty, screenshots time out). Launch your own: `"…/chromium-1208/…/Google Chrome for Testing" --headless=new --disable-gpu-vsync --disable-frame-rate-limit --remote-debugging-port=<port> --user-data-dir=<scratch>/prof --window-size=1440,900 about:blank` (background) and drive it over CDP (my 40-line Deno driver: ~/.hermes/cache/scratch/w7insp/cdp.ts). /home hydrates in ~2 s with it.

## READY (D10 + D11)
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/lineage.test.ts tests/lib/w7-inspector.test.ts` → 24 pass (14 + 10); layerTree.test.ts still 25/25.
- tsc: 0 errors in my paths; repo total 423 now (RetouchPanel's 14 pre-existing LucideIcon errors fixed by me).
- Browser (own Chrome, sandbox "W7 inspector sandbox", 1440×900, scripts in ~/.hermes/cache/scratch/w7insp):
  - D10 (s4.js): Import Image wired to Resize + AI Edit → parent "Used by (2)" [Resize · into image, AI Edit · into image]; child "Made from (1)" [Import Image · v1 · portrait.png · → image]; wire deleted → child still "Made from (1) … wire removed", parent still "Used by (2)"; clicking the Made-from row selected the parent, clicking the Used-by row selected the child.
  - D11 sweep (sweep_run.js → inspector/sweep-1440.json): 52/52 node types — every tab + ⋯ inside the tablist and panel (Info right ≤ 1381, panel 1122–1434); 21 picture types get Params/Pictures·Retouch·Banana 3·Layers·Info, 31 get Params·Versions·Info; 272 Params controls, 0 without an accessible name.
  - s6.js: Add layer buttons = 1 with 0 layers and 1 with 1 layer (button bottom y=506 of 900); preview 200 px box / 111×198 img (1080×1920 source) on Retouch, Banana 3, Layers; header = [Close inspector] only; ⋯ → "Delete node…" → confirm "Delete “Import Image” and its 1 version? … ⌘Z brings it back" → deleted → undo() restored node + 1 version; roving ←/→/Home/End moves focus + selection, tabindex 0,-1,-1,-1,-1.
  - Screenshots: artifacts/w7-nodes/inspector/01-parent-layers-tab.png, 02-parent-info-used-by-2.png, 03-child-made-from-after-wire-delete.png.
- Click path: sandbox → select Import Image → Layers (or Info) tab → "Used by (2)" → click "AI Edit" row → inspector shows AI Edit, Info → "Made from (1)".
- Open items: Delete is undoable via store undo but the undo label reads "Cleared the workshop" when the last node goes (store `describeEdit`, parent-owned). Custom node panels (`customPanel`) keep their own labels (owners: their lanes).

## REVIEW — lane graph (ring: inspector → graph): PASS
- Their 3 files: 55/55 pass (ran together with mine: 79/79).
- D13: no `key=` left in pages/api/pipeline/generate.ts or lib/pipeline/*.ts; key sent as `x-goog-api-key` (generate.ts diff +23/+35).
- D12 in the browser (my Chrome): Character Sheet `image` → Storyboard Frames `refs` wire ACCEPTED (`image->refs:image`), and my Info tab shows Storyboard Frames "Made from (1)".
- bananaModels.normalizeAspectRatio: log-distance nearest ratio; '2.39:1' → '21:9' covered by their tests.
