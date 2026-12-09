# b-graph — lane `graph` (D12 + D13)

## CLAIM
Files: lib/pipeline/catalog.ts (not the W7 merge block), lib/pipeline/scriptComposition.ts, pages/api/pipeline/generate.ts,
lib/pipeline/bananaModels.ts, tests/lib/linkCandidates.test.ts, tests/lib/w7-graph*.test.ts, tests/api/**pipeline*.
Store changes → artifacts/w7-nodes/proposals-graph.md (parent applies).

## Plan
1. bananaModels: Gemini ratio list + `normalizeAspectRatio` (2.39:1 → 21:9, other legacy → nearest), `normalizeImageSize`.
2. catalog: ASPECT_RATIOS = Gemini's 10; `imageSize` param on every banana-image generator (default 1K); `refs` image-set multi
   optional on storyboard-frame / location-plate-gen / prop-design / keyframe-gen; templates use `{__input_<port>}` for every
   text port; buildPrompt drops empty "Label: {__input_x}" clauses and appends any wired text port the template forgot.
3. generate.ts: key in `x-goog-api-key` header (generateContent + ListModels), imageConfig {aspectRatio (normalised), imageSize}.
4. Tests (vitest, mocked fetch, no paid calls).

## Progress
- bananaModels / catalog / generate.ts / tests done (see READY).
- Store + types edits written as G1–G5 in `artifacts/w7-nodes/PROPOSALS-graph.md` (section "Wave B · lane graph";
  `proposals-graph.md` is the same file on this case-insensitive disk — appended, Wave A content kept). Anchors verified unique.

## READY
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-graph-catalog.test.ts tests/api/pipeline-generate-w7.test.ts tests/lib/linkCandidates.test.ts`
  → 3 files, 55 tests pass (44 + 8 + 3). Full suite at the time: 1125 pass, 2 fail in tests/lib/wheelSlices.test.ts (canvas
  mid-edit; 20/20 pass on re-run later).
- tsc (repo total 423 now, was 492): my paths show only the 2 pre-existing `'3d'` PipelinePortType errors in catalog.ts
  (also at HEAD; fix belongs in parent-owned types/pipeline.ts: add '3d' to PipelinePortType).
- Browser: NOT observed. :3010/home never hydrated in w7b-graph / -b / -c (`__next` empty, screenshot timeout, then
  "local browser could not be started"). Click path for the parent: open sandbox project → Add node Character Sheet and
  Storyboard Frames → drag from Sheet's `Sheet` output onto Storyboard Frames' new **References** input (5th port) →
  wire accepted (portsCompatible('image','image-set') — unit-tested; store `completeEdge` uses the same gate).

## REVIEW — lane canvas (ring: graph → canvas)
PASS (code + tests; browser not observed).
- tests/lib/wheelSlices.test.ts 20/20, w7-canvas-refusal 9/9, w7-canvas-groupdrag 7/7 (36 pass).
- tsc: 0 errors in canvas paths (their LucideIcon change also removed the old ICONS type errors at PipelineNodeCard.tsx:36-38).
- components/workshop/PipelineNodeCard.tsx explainRefusedWire: uses `portsCompatible` + `linkCandidates` from catalog —
  consistent with my D12 change (an image into Storyboard Frames is now ACCEPTED via `refs`, so the D9 example toast
  "Storyboard Frames has no picture input" no longer fires there; their real-catalog test uses audio, still valid).
- Note: dragPreview group offsets render via `s.group.ids.includes(node.id)` per card — O(cards × picked) per move;
  fine at workshop sizes, flag only if marquee picks reach hundreds.
