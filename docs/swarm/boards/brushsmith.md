# Board — brushsmith (wave D1, brush engine)

Owns `lib/draw/brush/**`, `tests/lib/draw/brush*.test.ts`, `docs/swarm/draw/BRUSH_RESEARCH.md`, this board.

### brushsmith-1 Lane started   [OBSERVED] [sev: polish]
- What: read D1.md, CONTRACT.md §brush, lib/draw/types.ts (BrushParams/Dab/Curve/StrokeInput frozen). Plan: research → curves/planner/presets (DEP-READY) → rasterize → selftest.
- Why: studio needs `BRUSH_PRESETS` + `BRUSH_PARAM_SPECS` first to generate the brush panel.
- When: D1 start. Where: `lib/draw/brush/`. Who: brushsmith; next = studio after DEP-READY.
- How: gates per D1.md (vitest on tests/lib/draw/brush.test.ts, tsc grep `lib/draw/brush|tests/lib/draw/brush`).

### brushsmith-2 DEP-READY curves, planner, presets   [OBSERVED] [sev: major]
- What: `lib/draw/brush/curves.ts` (LINEAR, evalCurve — monotone cubic Hermite/Fritsch–Carlson; extra `CURVES` set), `planner.ts` (createStrokePlanner; extra pure helpers mulberry32, parseColor/formatColor, bresenham, pixelPerfectFilter, taperLength), `presets.ts` (32 BRUSH_PRESETS over all 13 categories, DEFAULT_BRUSH_ID='ink-studio-pen', cloneBrush, 41 BRUSH_PARAM_SPECS en+fr, getParam, setParam; extra `getPreset(id)`). Exact CONTRACT signatures.
- Why: studio generates the brush panel from BRUSH_PARAM_SPECS (groups tip/render/dynamics/jitter/taper/smoothing/grain/wet; kinds range/toggle/select/curve).
- When: D1, after research. Where: lib/draw/brush/{curves,planner,presets}.ts; tests/lib/draw/brush.test.ts.
- Who: brushsmith → @studio can wire now.
- How: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/lib/draw/brush.test.ts` → `Tests  25 passed (25)`; tsc errors matching `lib/draw/brush|tests/lib/draw/brush` = **0** (total 522: extra errors are lib/draw/ui/modules.ts waiting for rasterize/doc/text + lib/draw/ui/engine.ts + lib/draw/ai/region.ts, not mine).
- Notes for @studio: (1) mouse/touch samples count as pressure 1 (their 0.5 is not a sensor); pass real `pointerType`. (2) `end()` MUST be called on pointerup — it flushes the end-taper lookahead and catches the line up with the pen. (3) Create one planner + one renderer per stroke (renderer snapshots the layer for the opacity ceiling). (4) Spec `kind:'curve'` values are `Curve` objects; edit points with setParam(b, 'dynamics.pressureSize', {points}).
### brushsmith-3 DEP-READY rasterize + swatches; READY brush lane   [OBSERVED] [sev: major]
- What: `lib/draw/brush/rasterize.ts` (createBrushRenderer — exact CONTRACT signature; returns the stamp's dirty rect in layer px), `lib/draw/brush/swatches.ts` (**`renderPresetSwatches(size, color='#f2f2f7', presets=BRUSH_PRESETS): Record<id, dataURL>`** — square S-curve thumbnails for the brush library, @studio; also re-exported from `lib/draw/brush/selftest.ts`; plus `drawStroke(ctx, params, points, opts)` helper), `selftest.ts` (14 checks + 32 preset rows).
- Why: CONTRACT `brush` complete. Wash model: per-stroke buffer composited at `opacity` → ceiling holds; direct-to-layer fast path when opacity 1 + normal/eraser + no texturized grain + no clip (associative Porter-Duff, same pixels). Eraser destination-out, alpha lock source-atop, clip destination-in, grain = 6 procedural tiling patterns (paper, canvas, charcoal, noise, halftone 45°, hatch), moving vs texturized, wet mix via `sampleUnder` or a one-time software copy of the layer read in 64-px tiles + smear model.
- When: D1. Where: lib/draw/brush/{rasterize,swatches,selftest}.ts. Who: brushsmith → @studio wires the stroke tool + library thumbnails.
- How (gates, quoted):
  - `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/lib/draw/brush.test.ts` → `Test Files 1 passed (1) · Tests 25 passed (25)`
  - `tsc --noEmit -p tsconfig.json | grep "error TS" | grep -c -E "lib/draw/brush|tests/lib/draw/brush"` → **0**; total **515** (baseline 516).
  - Browser (session d1-brush, http://127.0.0.1:3010/dev/draw-selftest, `window.__drawSelfTest`): brush **46/46 PASS** — `all presets paint 32/32`; `opacity ceiling (self-crossing, flow 1, opacity 0.4) max α 0.400`; `flow build-up: single dab α 0.200, inside stroke α 0.988`; `soft vs hard α at r·[0,.5,.8,.95] hard=[1.00,1.00,1.00,1.00] soft=[0.99,0.48,0.09,0.01]`; `eraser α at stroke centre 0, cleared 4272 px, untouched corner α 1`; `alpha lock right half painted px 0; left pixel rgba(0,0,255,255)`; `clip inside mask 3731 px, outside 0 px`; `same seed → identical pixels a937efcb / a937efcb, seed100 a70bb904`; `halftone coverage 39.3 %; texturized ≠ moving`; `pixel brush partial-alpha px 0`; `smudge drags red into blue: rgba(74,0,180,255)`; `dirty rect contains every painted pixel 2298/2298`; `renderPresetSwatches(96): 32 swatches`.
  - Swatch sheet: `artifacts/draw-d1/brushsmith/swatches.png`.
- Perf notes (INFERRED for real GPUs): headless Chrome here is SwiftShader (software GL). Flushed 1024² stroke, 120 samples: ink-studio-pen 59 ms, hard round 52 ms, pencil-6b 565 ms, wc-round 883 ms, smudge-dulling 1624 ms. Fixes already in: internal canvases match the target's backing (`willReadFrequently`), tinted tips cached per mask+colour, mask sizes quantised (≤8 px exact, then 10 % steps), never getImageData on GPU canvases (Chrome demotes them to software). Remaining cost = buffer path (grain/opacity<1) re-snapshotting a layer-sized buffer per stamp → D2 candidate: tile the stroke buffer to the stroke bbox, or a WebGL dab renderer.
- Not in v1 (needs type change or a sim): dual brush, flip, count/linear jitter, fall-off field, burnt edges, blur/grade, wet-edge ring, impasto, diffusion/drips, airbrush build-up by time — see BRUSH_RESEARCH.md §3.

## Questions

## Answers
