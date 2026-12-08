# 02 — Function Expander Handoff Report

> **Agent**: 02 (Function Expander)  
> **Scope**: 14 pure/logic modules under `lib/` (zero edits to `components/`, `styles/`, or `pages/`).  
> **Verification**: `vitest run` — **52/52 test files, 844/844 tests passing**; `tsc --noEmit` — **0 TypeScript errors** across all 14 modified modules (including resolving 1 pre-existing TS error in `lib/pipeline/clusterLayout.ts`).

---

## 1. Validation of Agent 01 Findings

| Module | Finding from Agent 01 | Verdict | Notes |
|---|---|---|---|
| `lib/search/fileSuggestions.ts` | `takeUnique` returns unbounded results when `limits.nodes <= 0` / `limits.files <= 0` or `NaN`; `ancestorPaths` emits empty/duplicate prefixes on repeated slashes / backslashes | **Confirmed** | Fixed via `resolveLimit` + `cap <= 0` early return + `unique.length >= cap`, and slash normalization in `ancestorPaths`. |
| `lib/storage/reconcileRules.ts` | `cleanProjectId` allows `'.'`, `'..'`, and `'a..b'`; `parseOwnerRecord` accepts `Infinity` (e.g., `1e400`) / `NaN` for `version` & `createdAt` | **Confirmed** | Rejected `'.'`, `'..'`, and substrings containing `'..'`; guarded `Number.isFinite` for numeric fields in `parseOwnerRecord`, `makeOwnerRecord`, and `projectsToAdopt`. |
| `lib/security/safePath.ts` | `resolveInside('/', ...)` fails because `root + path.sep === '//'`; NUL bytes (`\0`) not explicitly rejected | **Confirmed** | Handled `root.endsWith(path.sep)` cleanly and rejected `\0` across `base`, `parts`, `isSafeId`, and `isSafeAssetKey`. |
| `lib/expand/align.ts` | Infinite loops on `stride <= 0` / non-finite in `fitError` and `channels <= 0` in `channelStats`; `NaN` on empty buffers, `channels < 3`, or non-finite stats in `colourTransfer` | **Confirmed** | Guarded all dimensions, buffer lengths, finite parameters, integer `channels >= 3`, and finite `ChannelStats` entries. |
| `lib/expand/geometry.ts` | `gcd` stack-overflows on floats/`NaN`/`Infinity`; `resolveCanvas`, `boundSize`, `coverage`, `placementFromRect`, `modelFrame`, `snapPlacement` propagate `NaN`/`Infinity` or crash on degenerate sizes; `uniqueName` produces dangling `.` for empty `ext` | **Confirmed** | Replaced recursive `gcd` with iterative integer `gcd`; guarded all geometry functions against `<= 0`/non-finite inputs; hardened `uniqueName` extension sanitization. |
| `lib/expand/paths.ts` | `cleanUserPath` does not reject NUL bytes (`\0`); `isSystemPath` misses `C:/Windows` forward-slash paths and unnormalized `..` traversal | **Confirmed** | Rejected raw and URL-decoded `\0` bytes in `cleanUserPath`; normalized slashes and `..` via `path.posix.normalize` in `isSystemPath`. |
| `lib/canvas/gestures.ts` | `interpolateViewport` produces `NaN`/`-Infinity` on `zoom <= 0` or non-finite `t`; `unionRects` spreads arrays into `Math.min`/`Math.max` (stack overflow risk); non-finite deltas corrupt `wheelZoomFactor`, `wheelDeltaPixels`, `panByScroll`, `isDoubleClick` | **Confirmed** | Guarded `Math.log` inputs and `t` in `interpolateViewport`; replaced spread in `unionRects` with single-pass iterative loop; added finiteness guards across wheel/pan/pinch/fit/double-click helpers. |
| `lib/canvas/serialization.ts` | `serializeCanvasItem` throws on circular/`BigInt` `generationMeta`; `deserializeCanvasItem` throws on `null`/non-object `raw` and blindly casts non-finite numbers / non-arrays | **Confirmed** | Added cycle-safe fallback clone in `serializeCanvasItem` and runtime type/finiteness coercers in `deserializeCanvasItem`. |
| `lib/sync/bundle.ts` | `canonicalJson` returns `undefined` for top-level `symbol`/`function`, stack-overflows on circular refs, throws on `BigInt`; `isStoredState` skips `bundle`/`pushedAt` checks; `assetRefsOf` throws on nullish `bundle` and accepts array `metadata` | **Confirmed (with nuance)** | **Nuance**: `StoredState.pushedAt` is an ISO timestamp `string` (per `lib/sync/bundle.ts:32` and `services/sync/syncService.ts:127`), not a number. `isStoredState` now enforces plain-object `bundle`, `typeof pushedAt === 'string'`, and optional string `device`. `canonicalJson` throws a clear `TypeError('Circular reference in canonicalJson')` on true cycles (while allowing shared DAG refs), serializes `BigInt` deterministically as string, and returns `'null'` for top-level `undefined`/`symbol`/`function`. |
| `lib/pipeline/scriptComposition.ts` | `summarizeScriptSnippet` slices from string end when `maxChars <= 0`; `buildScriptGenerationPrompt` interpolates negative `length` / `Infinity` `targetWords`; `makeScriptTagToken` unvalidated | **Confirmed (with nuance)** | Fixed `summarizeScriptSnippet` (`maxChars <= 0` → `''`, `Infinity` → full text, `NaN` → default 110) and `buildScriptGenerationPrompt` (clamped positive finite `length`, positive finite `targetWords`). **Nuance**: Kept `makeScriptTagToken(nodeId)` returning `` `@{script:${nodeId}}` `` verbatim to preserve its documented contract without throwing on callers. |
| `lib/pipeline/clusterLayout.ts` | `plateAround([])` returns `±Infinity`; `clusterColumns` duplicates repeated IDs and assigns arbitrary depth in cycles; `findClusterOrigin` leaks `dist`/`seen` (and had a pre-existing TS error on `best.seen`); `resizeClusterFrame` unguarded for `NaN` | **Confirmed** | Returned empty padded plate on empty/non-finite `points` (iterative loop); deduplicated `ids`, ignored self-loops, and tracked `processed` nodes for clean cycle termination in `clusterColumns`; returned clean `{ x, y }` from `findClusterOrigin` (fixing TS2339 too); guarded `NaN` deltas/dimensions. |
| `lib/pipeline/nodeSizing.ts` | `computeResizedRect` propagates `NaN` deltas/orig fields; `computeOptimalNodeSize` produces `NaN` on `Infinity` `imageNaturalW`/`imageNaturalH` or negative `textMaxLinePx` | **Confirmed** | Added finite positive guards on `dx`/`dy`/`orig`/`minSize` and `imageNaturalW`/`imageNaturalH`/`textMaxLinePx`/`textScrollHeight`. |
| `lib/pipeline/layerTree.ts` | Checked for boundary/edge-case hazards | **Hardened** | Guarded `descendantIds` against unknown/sentinel IDs (`'\u0000root'`), handled `-Infinity` index clamping to top (`0`) in `moveLayers`, finite `now` fallback in `duplicateLayers`, and `Math.max(0, raw - skipped)` in `rowDropTarget`. |
| `lib/workspace/globalPath.ts` | Checked for boundary/edge-case hazards | **Hardened** | Guarded non-string inputs in `isWindowsPath`, `normalizePathInput`, `isDefaultProjectsRoot`, `joinCanonicalPath`; guarded non-array inputs and non-finite `modifiedAt` (preventing `Infinity - Infinity = NaN` sort corruption) in `groupAssetsByProjectAndPath`. |

---

## 2. Exact Changes Made Per File & Function

### 1. `lib/search/fileSuggestions.ts`
- **`ancestorPaths`**: Guarded non-string/empty input; normalized backslashes and collapsed repeated slashes (`//a//b` → `['/a', '/a/b']`) while preserving relative vs leading-slash behavior.
- **`resolveLimit` (private) & `takeUnique` & `suggestionGroups`**:
  - `limits.nodes <= 0` or `limits.files <= 0` (including `-Infinity`) now returns `[]`.
  - Non-finite `NaN` / `+Infinity` limits fall back safely to defaults (`24` / `8`), and fractional positive limits are floored so `result.length <= limit` always holds.
  - Guarded non-string `query`, non-array `items`, and missing `item.label`.

### 2. `lib/storage/reconcileRules.ts`
- **`cleanProjectId`**: Explicitly rejects `'.'`, `'..'`, and any ID containing `'..'`.
- **`parseOwnerRecord`**: Guarded non-string `raw`, rejected `null`/array/non-object JSON, and enforced `Number.isFinite` on `version` (default `OWNER_SIDECAR_VERSION`) and `createdAt` (default `0`).
- **`makeOwnerRecord` & `projectsToAdopt`**: Enforced `Number.isFinite` on `now` / `modifiedAt`.
- **`pictureOfSidecar` & `ownerOf`**: Guarded non-string `name` in `pictureOfSidecar`; validated `sidecar?.projectId` through `cleanProjectId` in `ownerOf`.

### 3. `lib/security/safePath.ts`
- **`resolveInside`**: Explicitly rejects NUL bytes (`\0`) or non-string values in `base` and all `parts` with `UnsafePathError`; computes `prefix = root.endsWith(path.sep) ? root : root + path.sep` so root base `'/'` (or `'C:\\'`) resolves child paths without producing `'//'`.
- **`isSafeId` & `isSafeAssetKey`**: Added explicit `!id.includes('\0')` checks alongside the allowlist regexes.

### 4. `lib/expand/align.ts`
- **`fitError`**: Returns `Infinity` immediately for `stride <= 0` or non-finite `stride`, non-finite transform/rect parameters, `model.w < 2 || model.h < 2`, `orig.w <= 0 || orig.h <= 0`, or undersized `data` buffers; guards `n === 0` and non-finite MSE results.
- **`findAlignment`**: Clamps/defaults negative or non-finite `opts.maxShift` and `opts.maxScale` (preventing infinite search loops).
- **`alignmentHelps`**: Verifies `scale`, `dx`, and `dy` are finite in addition to `error` and `identityError`.
- **`channelStats`**: Returns `{ mean: [0, 0, 0], std: [0, 0, 0] }` when `!rgb`, `!Number.isInteger(channels)`, `channels < 3`, or `rgb.length < channels`.
- **`colourTransfer`**: Verifies all 3 channels of `model`/`original` `mean` and `std` are finite numbers, returning neutral `{ a: [1, 1, 1], b: [0, 0, 0], needed: false }` otherwise.

### 5. `lib/expand/geometry.ts`
- **`boundSize` & `resolveCanvas`**: Guards non-finite and `<= 0` source dimensions so `{ w, h }` are always finite integers within `[MIN_SIDE, MAX_SIDE]`.
- **`baseScale` & `fitScale`**: Guards `<= 0` or non-finite canvas/source dimensions (returns `1` for degenerate canvas so downstream reciprocals never divide by zero).
- **`placementRect`, `placementFromRect`, `snapPlacement`**: Guards `<= 0`/non-finite canvas/source/rect values and `tol <= 0`/non-finite in `snapPlacement`.
- **`coverage` & `visiblePart`**: Guards `canvas.w <= 0 || canvas.h <= 0` and non-finite coordinates; clamps `newArea` to `[0, 1]`.
- **`modelFrame` & `autoImageSize`**: Sanitizes degenerate canvas dimensions to `1` and guarantees `best` is always populated (`!best || area < bestArea - 0.5`).
- **`gcd` & `ratioLabel`**: Converted `gcd` to an iterative integer algorithm; `ratioLabel` returns `'1x1'` on `<= 0`/non-finite inputs and falls back directly to decimal format for positive non-integer floats.
- **`sanitizeStem`, `uniqueName`, `outputExtension`**: Added non-string guards; stripped path separators/control chars from `ext` in `uniqueName` and omitted trailing dot when `ext` is empty.

### 6. `lib/expand/paths.ts`
- **`cleanUserPath`**: Rejects non-string inputs and embedded NUL bytes (`\0`), including `%00` decoded from `file://` URLs, with `ExpandPathError`.
- **`isSystemPath`**: Rejects empty/non-string paths, normalizes backslashes and `..` via `path.posix.normalize`, and blocks both POSIX and Windows (`C:/Windows`, `C:/Program Files`, `C:/Program Files (x86)`, `C:/System`) paths consistently.
- **`isSourceImage`**: Guards non-string inputs and NUL bytes.

### 7. `lib/canvas/gestures.ts`
- **`interpolateViewport`**: Clamps/defaults non-finite `t` to `0`, guards `from.zoom <= 0` / `to.zoom <= 0` / non-finite zooms with `CANVAS_ZOOM_MIN` before `Math.log`, guards non-finite `x`/`y`, and returns exact endpoints at `k === 0` / `k === 1`.
- **`unionRects`**: Replaced `Math.min(...arr)`/`Math.max(...arr)` spreads with an O(n) single-pass iterative loop that also skips rects with non-finite coordinates.
- **`clampZoom`, `wheelDeltaPixels`, `wheelZoomFactor`, `zoomAround`, `panByScroll`, `pinchViewport`, `centerOnRect`, `fitRect`, `isDoubleClick`**: Added finiteness and positivity guards on deltas, `maxStep >= 1`, zoom, viewport/view dimensions, and timestamps/slop.

### 8. `lib/canvas/serialization.ts`
- **`serializeCanvasItem`**: Wraps `JSON.parse(JSON.stringify(item.generationMeta))` with a cycle-safe, `BigInt`-safe fallback (`cloneJsonSafe`).
- **`deserializeCanvasItem`**: Handles `null`/non-object `raw` safely; validates numeric fields with `Number.isFinite` coercers, plain-object checks for metadata/offsets, boolean checks, and filters `connectionIds` to strings.

### 9. `lib/sync/bundle.ts`
- **`canonicalJson`**: Tracks active ancestor objects in a `WeakSet` to throw a clear `TypeError('Circular reference in canonicalJson')` on circular graphs while still serializing shared non-circular DAG references; serializes top-level `undefined`/`symbol`/`function` as `'null'`, omits object properties with `undefined`/`symbol`/`function` values, and serializes `BigInt` deterministically as a JSON string.
- **`isStoredState`**: Verifies plain object shape, `format === SYNC_FORMAT`, `typeof hash === 'string'`, plain object `bundle`, `typeof pushedAt === 'string'`, and optional `typeof device === 'string'`.
- **`bundleDigestInput` & `assetRefsOf`**: Guards nullish `bundle` and ensures `metadata` is a plain object (not an array).

### 10. `lib/pipeline/scriptComposition.ts`
- **`summarizeScriptSnippet`**: Returns `''` for `maxChars <= 0` (including `-Infinity`), returns full cleaned text for `+Infinity`, falls back to default `110` for `NaN`, and floors fractional limits.
- **`buildScriptGenerationPrompt`**: Clamps positive finite `params.length` to `[0.5, 60]` (fallback `2`) and requires positive finite `params.targetWords` (rounded, otherwise falls back to `estimateTargetWords`); guards nullish `params`/strings/`linkedParents`.
- **`parseScriptSegments` & `countWords`**: Added non-string input guards.

### 11. `lib/pipeline/clusterLayout.ts`
- **`clusterColumns`**: Deduplicates `ids` preserving first-seen order, ignores self-loops, and tracks `processed` nodes so cyclic graphs terminate cleanly with minimal layer depths.
- **`plateAround`**: Iterative loop (no spread stack overflow), skips non-finite points, and returns `{ x: 0, y: 0, w: CLUSTER_PAD_X * 2, h: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM }` when empty.
- **`findClusterOrigin`**: Returns clean `{ x, y }` objects without leaking internal `dist` / `seen` fields, guards non-finite coordinates/dimensions, and resolves the pre-existing TS2339 error on `best.seen`.
- **`minClusterSize`, `placeCluster`, `resizeClusterFrame`, `overlapRatio`**: Replaced `Math.max(...columns.map(...))` with iterative `maxColumnSize`; guarded non-finite deltas, frames, and `min` bounds.

### 12. `lib/pipeline/layerTree.ts`
- **`descendantIds`**: Short-circuits if `!index.byId.has(id)` (prevents sentinel `'\u0000root'` collision).
- **`moveLayers`**: Maps `-Infinity` target index to `0` (top) while keeping `NaN`/`+Infinity` at `display.length`.
- **`duplicateLayers`**: Guards non-finite `now` with `Date.now()`.
- **`rowDropTarget`**: Clamps `raw - skipped` with `Math.max(0, ...)`.

### 13. `lib/pipeline/nodeSizing.ts`
- **`computeResizedRect`**: Guards non-finite `dx`, `dy`, `orig`, and `minSize` fields.
- **`computeOptimalNodeSize`**: Requires `Number.isFinite` and `> 0` for `imageNaturalW`, `imageNaturalH`, `textMaxLinePx`, and `textScrollHeight`, plus nullish guard on `measure`.

### 14. `lib/workspace/globalPath.ts`
- **`isWindowsPath`, `normalizePathInput`, `isDefaultProjectsRoot`, `joinCanonicalPath`**: Added non-string guards.
- **`groupAssetsByProjectAndPath`**: Guarded non-array `assets`/`projects` and enforced `Number.isFinite` on `asset.modifiedAt` so sorting never encounters `Infinity - Infinity = NaN`.

---

## 3. Verification Results

1. **Full Vitest Suite**:
   - Command: `PATH="/opt/homebrew/opt/node@22/bin:$PATH" npx vitest run`
   - Result: **52 passed (52)**, **844 passed (844)**, 0 failed.
2. **TypeScript Type Check (Modified Namespaces)**:
   - Command: `PATH="/opt/homebrew/opt/node@22/bin:$PATH" npx tsc --noEmit 2>&1 | grep -E "^(lib/(search|storage|security|expand|canvas|sync|pipeline|workspace)/)"`
   - Result: **0 errors in all 14 modified files** (only 4 pre-existing errors remain in untouched files: `lib/canvas/migration.ts`, `lib/pipeline/catalog.ts`, `lib/search/vector.ts`; the pre-existing error in `lib/pipeline/clusterLayout.ts` was resolved).
3. **Edge-Case Runtime Smoke Check**:
   - Exercised all newly hardened boundary cases via `tsx` across all 14 modules (zero/negative/non-finite limits, `'.'`/`'..'` IDs, `1e400` JSON infinity, `'/'` root base & `\0` NUL bytes, `stride <= 0`, `channels < 3`, float `gcd`, 200k-rect `unionRects`, circular `canonicalJson`, negative/infinite script prompt params, empty `plateAround`, clean `{ x, y }` from `findClusterOrigin`, etc.) — **all assertions passed**.
4. **UI Invariance**:
   - Zero files touched under `components/`, `styles/`, or `pages/`.
