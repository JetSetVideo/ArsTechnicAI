# inspector lane — HANDOFF

## Done (all verified)
1. `lib/pipeline/lineage.ts` (pure `linkedAssets`, `metaFromOf`, `versionLabel`, `viaText`) + `tests/lib/lineage.test.ts` (14).
2. `components/workshop/inspector/`: `tabs.ts` (pure tab rule / roving / field ids), `LinkedAssetsPanel.tsx` (Made from / Used by /
   In this node; rows = buttons → select + selectVariant + pan into usable rect), `InspectorPreview.tsx` (≤200 px), `Inspector.module.css`.
3. NodeInspector: role=tablist (roving ←/→/Home/End, aria-controls ↔ tabpanel), picture tabs only on image/image-set outputs,
   ⋯ pinned outside the scrolling tablist, "Open full layer editor" moved into ⋯, Delete node moved from the header into ⋯ with an
   inline confirm (⌘Z undoes — store undo), every Params label has htmlFor/id (groups use aria-labelledby, help = aria-describedby),
   Linked assets in Layers/Versions tab AND Info tab.
4. LayerTree: empty state has no button (one Add layer). LayerSystem/RetouchPanel: controls labelled; "Derived from" is a link;
   RetouchPanel's 14 pre-existing tsc errors fixed (LucideIcon type).
5. `tests/lib/w7-inspector.test.ts` (10). Browser proofs (own Chrome, see below): artifacts/w7-nodes/inspector/*.png, sweep-1440.json.

## Next (if any)
- Ring review of `graph` (board). Optional: 1280 px sweep.

## Commands
- Tests: `cd ~/Desktop/ArsTechnicAI && NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/lineage.test.ts tests/lib/w7-inspector.test.ts`
- Browser: the harness Chrome renders no frames here (display asleep → no vsync). Start
  `"/Users/macmax/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" --headless=new --disable-gpu-vsync --disable-frame-rate-limit --remote-debugging-port=9333 --user-data-dir=/Users/macmax/.hermes/cache/scratch/w7insp/prof --no-first-run --window-size=1440,900 about:blank`
  (background), then `cd ~/.hermes/cache/scratch/w7insp && deno run -A cdp.ts <script.js> [url]` (SHOT=<png> for a screenshot).
  Scripts: s3.js (create sandbox), s4.js (D10 acceptance), sweep_run.js (52 types), s6.js (Add layer / preview / delete+undo / roving).
- Sandbox project: "W7 inspector sandbox" (proj-a5d37068-…).
