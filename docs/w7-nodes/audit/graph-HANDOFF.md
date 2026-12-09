# graph-HANDOFF (lane graph · D12 + D13)

## Done
1. `lib/pipeline/bananaModels.ts`: GEMINI_ASPECT_RATIOS (10), normalizeAspectRatio (2.39:1→21:9, nearest by log ratio),
   GEMINI_IMAGE_SIZES + normalizeImageSize, DEFAULT_IMAGE_SIZE '1K'.
2. `lib/pipeline/catalog.ts` (merge block untouched): ASPECT_RATIOS = Gemini 10 ("21:9 (≈2.39:1 scope)"), IMAGE_SIZES +
   `imageSize` "Output quality" on all 8 banana-image generators (Prop Design also gained aspectRatio, default 1:1); dead
   Key Visual "Detail level" removed; `refs` (image-set, multi, optional) on storyboard-frame / location-plate-gen /
   prop-design / keyframe-gen; templates place every text port via `[[Label: {__input_x}.]]` optional clauses;
   buildPrompt: one-pass fill, `{__input_x|N}` clip, appends any unplaced non-picture wired text as "<Port label>: …";
   new exports PICTURE_PORT_TYPES, describeReferencePictures, migrateLegacyParams.
3. `pages/api/pipeline/generate.ts`: key in `x-goog-api-key` (generateContent + ListModels), no key in URLs;
   imageConfig {aspectRatio normalised, imageSize}; 400 fallback drops imageSize first, then imageConfig; payload reports
   imageSize/aspectRatio actually sent.
4. Tests: tests/lib/w7-graph-catalog.test.ts (44), tests/api/pipeline-generate-w7.test.ts (8), linkCandidates +1 (3).
5. Store/type edits for the parent: appended "Wave B · lane graph" G1–G5 to artifacts/w7-nodes/PROPOSALS-graph.md
   (proposals-graph.md is the same file on this case-insensitive disk). Anchors verified unique.

## Commands
- `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-graph-catalog.test.ts tests/api/pipeline-generate-w7.test.ts tests/lib/linkCandidates.test.ts`
- `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -E "lib/pipeline/(catalog|scriptComposition|bananaModels)|pages/api/pipeline/generate|tests/lib/(linkCandidates|w7-graph)|tests/api/pipeline"`
  → only the 2 pre-existing `'3d'` PipelinePortType errors in catalog.ts (in baseline; total 492).

## Status
- READY + canvas REVIEW (PASS) posted in b-graph.md.
- Browser proof NOT done: :3010 never hydrated and the harness then failed to start Chromium. Successor: retry the
  click path in b-graph.md READY once the browser works; with a `window.fetch` wrapper returning a fixture for
  /api/pipeline/generate, a Storyboard Frames run after G1–G5 should show `imageSize` in the body and
  "Reference pictures, in order: 1) Character Sheet …" at the start of the prompt.
