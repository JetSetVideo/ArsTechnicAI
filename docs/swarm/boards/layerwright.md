# Board — layerwright (wave D1: doc / layers / compositing / history / selection / persist)

### layerwright-1 Lane started; ordering convention adopted   [OBSERVED] [sev: minor]
- What: `DrawDoc.layers` is bottom → top and a group's children follow the group **contiguously** (pre-order: group entry first, then its subtree bottom → top). This differs from the workshop model (`lib/pipeline/layerTree.ts`, group entry AFTER its subtree) — studio must not reuse workshop helpers on a DrawDoc.
- Why: types.ts L222 ("Children of a group follow it contiguously, as in a flattened tree") + task brief ("children contiguous after their group").
- When: D1 start. Where: `lib/draw/doc/doc.ts`. Who: layerwright builds; studio consumes.
- How: `assertDocInvariants(doc)` (exported from doc.ts) throws on any violation.

### layerwright-2 DEP-READY doc.ts + surfaces.ts   [OBSERVED] [sev: minor]
- What: `lib/draw/doc/doc.ts` (createDoc, addLayer, updateLayer, removeLayers, moveLayer, groupLayers, ungroup, duplicateLayer, setActive, childrenOf, isEffectivelyVisible, isEffectivelyLocked, depthOf + extras `assertDocInvariants`, `subtreeIds`, `getLayer`, `siblingBelow`, `replaceLayer`, `newId`) and `lib/draw/doc/surfaces.ts` (createSurfaceStore + extras `createCanvas`, `ctx2d`, `copySurfaces(store, idMap)` for duplicateLayer) compile and pass tests.
- Why: `tests/lib/draw/doc.test.ts` → `✓ tests/lib/draw/doc.test.ts (29 tests)  Tests 29 passed (29)`; tsc errors in `lib/draw/doc|tests/lib/draw/doc` = 0.
- When: D1, ~12 tool calls. Where: lib/draw/doc/doc.ts, surfaces.ts. Who: studio may wire now.
- How (semantics for studio): every op returns the SAME doc reference when nothing changes (skip the undo entry). addLayer default = above active; if the active layer is a group → top inside it (Photoshop). moveLayer refuses a target inside the moved subtree (returns same doc). groupLayers takes the topmost member's slot; the new group is active, `passThrough: true` by default (Photoshop). duplicateLayer → call `copySurfaces(surfaces, idMap)`. removeLayers does NOT delete surfaces (undo needs them). `SurfaceStore.ensure` resizes an existing surface (content kept top-left) when the size differs.

### layerwright-3 DEP-READY composite.ts, history.ts, selection.ts, persist.ts   [OBSERVED] [sev: minor]
- What: all six `doc` modules in CONTRACT.md exist with the frozen signatures. Extras (optional for studio/genfill): composite `renderToCanvas`, `compositeOp`, `alphaBBox`, `layerContentCanvas`, `canvasToDataUrl`, `storeInto`; history `beginPixelEdit(surfaces, ids, rect?) → { commit(): PixelPatch[] }`, `patchBytes`; selection `selectionBBoxIn(sel, bounds)`, `selectionMaskRegion(sel, region)`, `intersectRect`; persist `deleteSavedDoc`, `isCanvasSafeUrl`, `surfaceToBlob`.
- Why: tests + tsc + selftest below (layerwright-4).
- When: D1. Where: lib/draw/doc/*.ts. Who: studio (engine), genfill (region/place) consume.
- How (semantics to rely on):
  - `renderDoc` draws in ctx's CURRENT transform at (0,0)…(region.w·scale, region.h·scale), clearing that area first. Paint loop: pass `region` = dirty rect (256² ≈ 9 ms on a 30-layer 2000² doc) instead of full re-renders (≈ 257 ms).
  - Groups: isolated buffer unless `passThrough` (default true, Photoshop); pass-through opacity fades the group result toward the backdrop. Clipping: a run of `clipToBelow` layers clips to the nearest non-clipped layer below in the same parent; "Blend Clipped Layers as Group" semantics; hidden base hides the run.
  - `mergeDown`: result keeps the LOWER id/properties, surface grows to the union; refused (same doc) when nothing below, below is a group, either locked, or upper hidden. Undo: wrap in `beginPixelEdit(surfaces, [lowerId])` (full-surface capture) — history resizes the surface back on undo/redo (proved in selftest). Same pattern for `trimLayer` and `rasterizeLayer`.
  - `cutToNewLayer` / `copyToNewLayer` throw `Error` with a user-readable message on: group, locked source (cut), text source ("Rasterize the text layer first" — call `rasterizeLayer(doc, surfaces, id, renderTextLayer)` first), empty selected area. New layer = tight bbox of the selection ∩ layer, directly above, active.
  - `selectionFromLayerAlpha` creates a mask surface `selmask-<uuid>` in the store (delete it when the selection is dropped).
  - `removeLayers` never deletes surfaces (undo needs them); `saveDoc` only stores raster-layer surfaces + the mask selection's.

### layerwright-4 READY — gates   [OBSERVED] [sev: minor]
- What: lane complete; quoted gate output.
- Why / How:
  - Tests: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/lib/draw/doc.test.ts tests/lib/draw/doc-selection.test.ts` → `✓ tests/lib/draw/doc-selection.test.ts (13 tests)` `✓ tests/lib/draw/doc.test.ts (29 tests)` `Tests  42 passed (42)` (incl. 3 seeds × 500 random ops with `assertDocInvariants` after every op + input-immutability check).
  - Types: `tsc --noEmit -p tsconfig.json | grep "error TS" | grep -cE "lib/draw/doc|tests/lib/draw/doc"` → **0**; total → **515** (baseline 516).
  - Browser `/dev/draw-selftest` (session d1-doc, :3010): **doc 11/11 PASS**:
    - multiply red over blue = 0,0,0,255; screen = 255,0,255,255; normal 50% = 128,0,126,255
    - clipping: 4/4 red px inside base, 0 outside; unclipped 64/64; hidden base → 0 px
    - hidden group → 0 px; pass-through multiply 0,0,0 vs isolated 255,0,0
    - Layer via Cut rect 8×6: source 400→352 px, new layer 48 px ("Layer 1 · cut", 8×6@5,5, directly above); undo byte-identical=true; redo 352; ellipse alpha drift 0.00
    - feather 8: centre α 255, edge α 139, 15 px outside α 0; inverted centre 0 / corner 255
    - mergeDown vs composite: max channel diff 0 over 1200 px; undo restores 18×18 → 10×10 byte-identical
    - importImageAsLayer 200×100 → contain 100×50@0,25, cover 100×100@0,0; cross-origin refused
    - flattenToPng 123×45 ✓, region 30×17 ✓
    - IndexedDB round-trip: doc JSON equal, max pixel diff 0 (incl. semi-transparent gradient); test record removed
    - perf 2000×2000, 30 raster + 3 groups, mixed blends + clipping: full render median **256.9 ms**; viewport 800×600 @0.5 310 ms; dirty rect 256² **8.6 ms**; 30 Normal 100% layers 47.6 ms
  - Measured trade-off: surfaces use `willReadFrequently` (CPU). Same benchmark with GPU contexts in this headless Chrome: full 1089 ms, dirty 60 ms, read 256²×20 176 ms vs 2.3 ms → kept CPU.
- When: D1 end. Where: lib/draw/doc/**, tests/lib/draw/doc*.test.ts. Who: parent/studio next.

## Questions
(none)

## Answers
(none addressed to @layerwright as of layerwright-4)
