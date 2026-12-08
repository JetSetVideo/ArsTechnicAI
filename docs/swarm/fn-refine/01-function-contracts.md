# 01 — Public Function Contracts (Blind-Test Specification)

> **Audience**: Agents 02–06 (refinement targets) and Agents 07–08 (blind test authors).
> **Strict Rule**: This document specifies ONLY public TypeScript signatures, exported types/constants, and observable behavioral contracts (preconditions, postconditions, invariants, edge cases, and error behavior). No implementation code or internal symbols appear here.

## Target Modules Covered (14 Active Modules · 122 Exported Functions)

1. `lib/expand/geometry.ts` (20)
2. `lib/expand/paths.ts` (6)
3. `lib/expand/align.ts` (5)
4. `lib/canvas/gestures.ts` (15)
5. `lib/canvas/serialization.ts` (3)
6. `lib/pipeline/scriptComposition.ts` (13)
7. `lib/pipeline/clusterLayout.ts` (7)
8. `lib/pipeline/layerTree.ts` (11)
9. `lib/pipeline/nodeSizing.ts` (4)
10. `lib/workspace/globalPath.ts` (18)
11. `lib/search/fileSuggestions.ts` (2)
12. `lib/security/safePath.ts` (4)
13. `lib/storage/reconcileRules.ts` (10)
14. `lib/sync/bundle.ts` (4)

---

## 1. `lib/expand/geometry.ts`

### Exported Public Types & Constants
- `interface Size { w: number; h: number }`
- `interface Rect { x: number; y: number; w: number; h: number }`
- `interface Placement { x: number; y: number; scale: number }`
- `type SizeGroup = 'ratio' | 'pixels' | 'scale' | 'custom'`
- `interface SizePreset { id: string; label: string; group: SizeGroup; ratio?: [number, number]; px?: [number, number]; factor?: number }`
- `interface Coverage { pads: { top: number; right: number; bottom: number; left: number }; newArea: number; covered: boolean }`
- `interface ModelFrame { ratio: string; frame: Size; offset: { x: number; y: number } }`
- `type ImageSizeTier = '1K' | '2K' | '4K'`
- `interface NameTokens { name: string; w: number; h: number; preset?: string; model?: string; n?: number; now?: Date }`
- `type OutputFormat = 'same' | 'png' | 'jpg' | 'webp'`
- Constants: `DEFAULT_PLACEMENT = { x: 0.5, y: 0.5, scale: 1 }`, `MIN_SIDE = 64`, `MAX_SIDE = 8192`, `MIN_SCALE = 0.05`, `MAX_SCALE = 16`, `DEFAULT_SIZE_ID = 'ratio-16-9'`, `SIZE_PRESETS`, `MODEL_RATIOS`, `DEFAULT_NAME_TEMPLATE = '{name}_expanded_{w}x{h}'`, `NAME_TOKENS`, `OUTPUT_FORMATS`.

### Exported Functions

#### `sizePreset`
- **Signature**: `export function sizePreset(id: unknown): SizePreset`
- **Contract**: Returns the `SizePreset` whose `id` strictly equals the argument. If `id` is unknown, non-string, nullish, or not found in `SIZE_PRESETS`, returns the preset for `DEFAULT_SIZE_ID` (`'ratio-16-9'`). Never throws.

#### `resolveCanvas`
- **Signature**: `export function resolveCanvas(src: Size, sizeId: unknown, custom?: Partial<Size>): Size`
- **Preconditions**: `src` is a source image size (positive dimensions; degenerate/non-finite dimensions should be guarded rather than producing `NaN`).
- **Postconditions**:
  - Output `w` and `h` are integers bounded within `[MIN_SIDE, MAX_SIDE]`.
  - `'ratio'` presets expand the shorter dimension to match the target aspect ratio without cropping the original, then proportionally bound inside `[MIN_SIDE, MAX_SIDE]`.
  - `'pixels'` presets return the preset's exact dimensions bounded within `[MIN_SIDE, MAX_SIDE]`.
  - `'scale'` presets multiply both source dimensions by `preset.factor`, bounded within `[MIN_SIDE, MAX_SIDE]`.
  - `'custom'` uses `custom.w` (default `1920`) and `custom.h` (default `1080`) when finite numbers, each rounded and clamped independently to `[MIN_SIDE, MAX_SIDE]`.

#### `baseScale`
- **Signature**: `export function baseScale(canvas: Size, src: Size): number`
- **Contract**: Returns the base scale factor for placing `src` into `canvas`: `1` when `src` fits within `canvas`, otherwise the uniform shrink factor `min(canvas.w / max(1, src.w), canvas.h / max(1, src.h))`. Never exceeds `1`.

#### `fitScale`
- **Signature**: `export function fitScale(canvas: Size, src: Size): number`
- **Contract**: Returns the uniform scale factor at which `src` touches at least two opposing sides of `canvas` (`min(canvas.w / max(1, src.w), canvas.h / max(1, src.h))`). May be `> 1` when `canvas` is larger than `src`.

#### `normalizePlacement`
- **Signature**: `export function normalizePlacement(raw: unknown): Placement`
- **Contract**: Safely coerces any unknown value into a valid `Placement`:
  - `x` and `y` fall back to `0.5` if missing/non-finite, then clamp to `[0, 1]`.
  - `scale` falls back to `1` if missing/non-finite, then clamps to `[MIN_SCALE, MAX_SCALE]`.
  - Never throws on `null`, `undefined`, primitives, or malformed objects.

#### `placementRect`
- **Signature**: `export function placementRect(canvas: Size, src: Size, placement: Placement): Rect`
- **Contract**: Computes the integer pixel rectangle `{ x, y, w, h }` of the placed source image in canvas coordinates. `w` and `h` are at least `1`. The rectangle's center corresponds to `(placement.x * canvas.w, placement.y * canvas.h)`. May overhang canvas bounds (`x < 0`, `x + w > canvas.w`, etc.).

#### `placementFromRect`
- **Signature**: `export function placementFromRect(canvas: Size, src: Size, rect: Rect): Placement`
- **Contract**: Inverse of `placementRect` (up to integer rounding): converts a canvas-pixel `Rect` back into a normalized `Placement` (`x, y ∈ [0, 1]`, `scale ∈ [MIN_SCALE, MAX_SCALE]`). Must handle zero/non-finite canvas or source dimensions without returning `NaN`.

#### `fitPlacement`
- **Signature**: `export function fitPlacement(canvas: Size, src: Size): Placement`
- **Contract**: Returns a centered (`x = 0.5, y = 0.5`) normalized `Placement` scaled so the source fits inside the canvas touching two opposite edges.

#### `nativePlacement`
- **Signature**: `export function nativePlacement(canvas: Size, src: Size): Placement`
- **Contract**: Returns a centered (`x = 0.5, y = 0.5`) normalized `Placement` scaled so the source renders at 1:1 native pixel size (subject to `[MIN_SCALE, MAX_SCALE]` clamping).

#### `snapPlacement`
- **Signature**: `export function snapPlacement(canvas: Size, src: Size, placement: Placement, tol: number): Placement`
- **Contract**: Snaps the placed rectangle's horizontal center to canvas center or left/right edges when within `tol` canvas pixels, and independently snaps vertical center to canvas center or top/bottom edges within `tol` canvas pixels. Preserves `scale` (clamped). When `tol <= 0` or no target is within tolerance, placement remains effectively unchanged.

#### `coverage`
- **Signature**: `export function coverage(canvas: Size, rect: Rect): Coverage`
- **Contract**:
  - `pads`: `{ top: rect.y, left: rect.x, right: canvas.w - (rect.x + rect.w), bottom: canvas.h - (rect.y + rect.h) }` (negative pad means the source extends past that edge).
  - `newArea`: fraction in `[0, 1]` of the canvas area NOT covered by `rect` (`0` when fully covered, `1` when completely outside).
  - `covered`: `true` iff `rect` completely covers `[0, canvas.w] × [0, canvas.h]`.

#### `visiblePart`
- **Signature**: `export function visiblePart(canvas: Size, rect: Rect): Rect | null`
- **Contract**: Returns the intersection of `rect` with `[0, canvas.w] × [0, canvas.h]`, or `null` when intersection has zero or negative width/height.

#### `modelFrame`
- **Signature**: `export function modelFrame(canvas: Size): ModelFrame`
- **Contract**: Selects the supported `MODEL_RATIOS` aspect ratio (`"a:b"`) whose minimal enclosing integer frame `{ w, h }` (containing `canvas` without shrinking or stretching) has the smallest total pixel area. `offset` centers `canvas` inside `frame` (`floor((frame.w - canvas.w) / 2)`, `floor((frame.h - canvas.h) / 2)`). Invariant: `frame.w >= canvas.w` and `frame.h >= canvas.h`, and `offset.x >= 0`, `offset.y >= 0`.

#### `autoImageSize`
- **Signature**: `export function autoImageSize(frame: Size): ImageSizeTier`
- **Contract**: Maps `max(frame.w, frame.h)` to `'1K'` (`<= 1100`), `'2K'` (`<= 2200`), or `'4K'` (`> 2200`).

#### `ratioLabel`
- **Signature**: `export function ratioLabel(size: Size): string`
- **Contract**: Formats `size` as a filename-safe ratio label using `'x'` (never `':'`). For clean reduced integer ratios where both terms are `<= 32` (e.g., `1920×1080` → `'16x9'`), returns `"{a}x{b}"`; otherwise returns decimal ratio `"{r.toFixed(2)}x1"` (when `w >= h`) or `"1x{(h/w).toFixed(2)}"`. Must terminate safely without throwing or looping on non-integer, zero, negative, or non-finite inputs.

#### `sanitizeStem`
- **Signature**: `export function sanitizeStem(stem: string): string`
- **Contract**: Replaces OS-illegal/control characters (`\/:*?"<>|` and `U+0000–U+001F`) with `'_'`, strips leading dots, collapses whitespace runs to single spaces, trims, and truncates to at most 180 characters. Returns `'image'` if empty after sanitization.

#### `renderName`
- **Signature**: `export function renderName(template: unknown, t: NameTokens): string`
- **Contract**: Expands `{name}`, `{w}`, `{h}`, `{ratio}`, `{preset}` (stripping leading `ratio-`/`px-`/`scale-`), `{date}` (`YYYYMMDD`), `{time}` (`HHMMSS`), `{model}` (stripping leading `models/`), and `{n}` (default `1`) in `template` (falling back to `DEFAULT_NAME_TEMPLATE` if blank/non-string). Unknown `{token}` placeholders remain literal. Output is passed through `sanitizeStem`.

#### `uniqueName`
- **Signature**: `export function uniqueName(stem: string, ext: string, exists: (fileName: string) => boolean): string`
- **Contract**: Strips any leading `'.'` from `ext`. Returns `"{stem}.{ext}"` if `exists` returns `false`; otherwise tries `"{stem}_2.{ext}"`, `"{stem}_3.{ext}"`, … up to `_9999`, falling back to `"{stem}_{timestamp}.{ext}"`.

#### `makeOutputMatcher`
- **Signature**: `export function makeOutputMatcher(template: unknown): (stem: string) => boolean`
- **Contract**: Builds a predicate matching file stems previously generated from `template` (including optional `_<digits>` uniqueness suffix). Returns a constant-`false` predicate if `template` omits `{name}` or has fewer than 3 non-separator literal characters outside tokens (preventing overly broad matches).

#### `outputExtension`
- **Signature**: `export function outputExtension(format: unknown, sourceExt: string): 'png' | 'jpg' | 'webp' | 'tif'`
- **Contract**: Returns `'png'`, `'jpg'`, or `'webp'` when explicitly requested via `format`. For `'same'` or unrecognized formats, preserves `'jpg'` (for `.jpg`/`.jpeg`), `'webp'` (for `.webp`), `'tif'` (for `.tif`/`.tiff`) case-insensitively, and defaults all other extensions to `'png'`.

---

## 2. `lib/expand/paths.ts`

### Exported Public Types & Constants
- `export const SOURCE_EXTS: Set<string>` (`'.png'`, `'.jpg'`, `'.jpeg'`, `'.webp'`, `'.tif'`, `'.tiff'`, `'.avif'`, `'.gif'`).

### Exported Classes & Functions

#### `ExpandPathError`
- **Signature**: `export class ExpandPathError extends Error { constructor(message: string, readonly status?: number) }`
- **Contract**: Custom `Error` subclass carrying an HTTP-compatible `status` code (default `400`).

#### `cleanUserPath`
- **Signature**: `export function cleanUserPath(raw: string): string`
- **Contract**: Trims whitespace, strips matching single or double outer quotes, decodes `file://` URLs to paths, expands `'~'` and `'~/'` to the current user's home directory, unescapes POSIX terminal backslash-escapes (e.g., `My\ Photos` → `My Photos` on non-Windows), and normalizes the path.
- **Error Behavior**: Throws `ExpandPathError` (status `400`) if the resulting path is not absolute (or contains disallowed NUL bytes).

#### `isSystemPath`
- **Signature**: `export function isSystemPath(abs: string): boolean`
- **Contract**: Returns `true` if `abs` is filesystem root `'/'` or lies inside blocked OS system directories (`/etc`, `/var`, `/usr`, `/bin`, `/sbin`, `/sys`, `/proc`, `/dev`, `/boot`, `/root`, `/System`, `/private/etc`, `/private/var`, `/Library`, `/Applications`, `C:\Windows`, `C:\Program Files`, `C:\System`), case-insensitively. Returns `false` for user workspace directories (e.g., `/Users/alice/Photos`, `/home/alice/art`).

#### `isSourceImage`
- **Signature**: `export function isSourceImage(abs: string): boolean`
- **Contract**: Returns `true` iff the file extension of `abs` (case-insensitive) belongs to `SOURCE_EXTS`.

#### `assertReadableImagePath`
- **Signature**: `export function assertReadableImagePath(raw: string): string`
- **Contract**: Composes `cleanUserPath`, `isSystemPath`, and `isSourceImage`. Returns the normalized absolute path when valid.
- **Error Behavior**: Throws `ExpandPathError` if the path is not absolute, points into a system folder, or does not have a supported source image extension.

#### `cleanSubfolder`
- **Signature**: `export function cleanSubfolder(raw: unknown): string`
- **Contract**: Sanitizes a user-typed subfolder name into a single traversal-free path segment: trims, replaces illegal/control/separator characters with `'_'`, strips leading dots, truncates to 80 chars, and defaults to `'expanded'` if empty or non-string.

---

## 3. `lib/expand/align.ts`

### Exported Public Types
- `interface Gray { data: Float32Array | Uint8Array; w: number; h: number }`
- `interface SmallRect { x: number; y: number; w: number; h: number }`
- `interface Alignment { scale: number; dx: number; dy: number; error: number; identityError: number }`
- `interface ChannelStats { mean: number[]; std: number[] }`

### Exported Functions

#### `fitError`
- **Signature**: `export function fitError(model: Gray, orig: Gray, rect: SmallRect, s: number, dx: number, dy: number, stride?: number): number`
- **Preconditions**: `model` and `orig` are row-major greyscale images; `stride` is a positive integer (default `1`).
- **Postconditions**: Computes mean-removed MSE between `orig` and bilinearly sampled `model` at transform `(s, dx, dy)` centered on `rect`. Returns `0` (within floating-point tolerance) for an exact match (even with uniform brightness offset). Returns `Infinity` if fewer than half of the sampled pixels fall inside `model` bounds, or if inputs are degenerate/invalid (`stride <= 0`, empty images).

#### `findAlignment`
- **Signature**: `export function findAlignment(model: Gray, orig: Gray, rect: SmallRect, opts?: { maxShift?: number; maxScale?: number }): Alignment`
- **Contract**: Performs a coarse-to-fine search over scale (`1 ± maxScale`, default `0.05`) and translation (`±maxShift`, default `max(2, round(min(rect.w, rect.h) * 0.04))`) minimizing `fitError`.
- **Invariants**: `result.error <= result.identityError` (when finite); `result.scale` is rounded to 4 decimal places. On an identical unshifted image, returns `scale ≈ 1, dx ≈ 0, dy ≈ 0` with `error ≈ 0`.

#### `alignmentHelps`
- **Signature**: `export function alignmentHelps(a: Alignment): boolean`
- **Contract**: Returns `true` iff both `a.error` and `a.identityError` are finite, the shift/scale differs meaningfully from identity (`|scale - 1| > 0.002 || |dx| >= 0.5 || |dy| >= 0.5`), AND `a.error < a.identityError * 0.9`.

#### `channelStats`
- **Signature**: `export function channelStats(rgb: Uint8Array | Buffer, channels: number): ChannelStats`
- **Preconditions**: `channels >= 3` (e.g., 3 for RGB, 4 for RGBA).
- **Postconditions**: Returns per-channel `{ mean: [r, g, b], std: [r, g, b] }` across all complete pixels (`floor(rgb.length / channels)`). For empty buffers (or invalid `channels <= 0`), returns zero means and zero stds without infinite loops or `NaN`.

#### `colourTransfer`
- **Signature**: `export function colourTransfer(model: ChannelStats, original: ChannelStats): { a: number[]; b: number[]; needed: boolean }`
- **Contract**: Computes per-channel linear transfer `out = a[c] * in + b[c]` mapping `model` stats toward `original` stats:
  - Gains `a[c]` are clamped to `[0.8, 1.25]` (default `1` when `model.std[c] <= 1`).
  - Offsets `b[c]` are clamped to `[-40, 40]`.
  - `needed` is `true` iff every channel mean differs by `<= 48` (trustworthy match) AND at least one channel changes meaningfully (`|a[c] - 1| > 0.02` or shifted mean differs by `> 1.5`).

---

## 4. `lib/canvas/gestures.ts`

### Exported Public Types & Constants
- `interface CanvasViewport { x: number; y: number; zoom: number }`
- `type WheelIntent = 'canvas-zoom' | 'canvas-pan' | 'block' | 'native'`
- `interface SceneRect { x: number; y: number; w: number; h: number }`
- `interface ClickStamp { key: string; at: number; x: number; y: number }`
- Constants: `CANVAS_ZOOM_MIN = 0.15`, `CANVAS_ZOOM_MAX = 2.5`, `FIT_ZOOM_MAX = 1.4`, `WHEEL_ZOOM_STEP_MAX = 1.25`, `BUTTON_ZOOM_STEP = 1.2`, `KEY_PAN_STEP = 60`, `DOUBLE_CLICK_MS_DEFAULT = 400`, `DOUBLE_CLICK_MS_MIN = 150`, `DOUBLE_CLICK_MS_MAX = 900`, `DOUBLE_CLICK_SLOP_PX = 6`, `FOCUS_PADDING_PX = 48`.

### Exported Functions

#### `wheelIntent`
- **Signature**: `export function wheelIntent(input: { ctrlKey: boolean; metaKey: boolean; deltaY: number; overOverlay: boolean; innerScrollable: boolean; gestureActive: boolean; enabled: boolean; pageZoomed: boolean }): WheelIntent`
- **Contract**:
  - When `ctrlKey || metaKey`: returns `'native'` if `pageZoomed && deltaY > 0` (allows zooming back out of browser zoom); returns `'block'` if `overOverlay || gestureActive || !enabled`; otherwise `'canvas-zoom'`.
  - When neither modifier is set: returns `'native'` if `overOverlay || innerScrollable`; `'block'` if `!enabled`; otherwise `'canvas-pan'`.

#### `isPinchWheel`
- **Signature**: `export function isPinchWheel(event: { ctrlKey: boolean; metaKey: boolean }): boolean`
- **Contract**: Returns `true` iff `ctrlKey` is true and `metaKey` is false.

#### `clampZoom`
- **Signature**: `export function clampZoom(zoom: number, min?: number, max?: number): number`
- **Contract**: Clamps `zoom` to `[min, max]` (defaults `[CANVAS_ZOOM_MIN, CANVAS_ZOOM_MAX]`). Non-finite `zoom` returns `min`.

#### `wheelDeltaPixels`
- **Signature**: `export function wheelDeltaPixels(event: { deltaX: number; deltaY: number; deltaMode?: number }, pagePx?: number): { dx: number; dy: number }`
- **Contract**: Converts wheel deltas to pixels using unit `1` (pixel mode / default), `16` (`deltaMode === 1`, line mode), or `pagePx` (default `800`, `deltaMode === 2`, page mode).

#### `wheelZoomFactor`
- **Signature**: `export function wheelZoomFactor(deltaYPx: number, maxStep?: number): number`
- **Contract**: Returns `exp(-deltaYPx / 100)` clamped to `[1 / maxStep, maxStep]` (default `maxStep = WHEEL_ZOOM_STEP_MAX`). Returns `1` for `0` or non-finite `deltaYPx`. Negative `deltaYPx` zooms in (`> 1`); positive zooms out (`< 1`).

#### `zoomDeltaScale`
- **Signature**: `export function zoomDeltaScale(userAgent: string, devicePixelRatio: number): number`
- **Contract**: Returns `devicePixelRatio` for Chromium-family UAs (`Chrome/`, `Chromium/`, `CriOS/`, `Edg/`) when `devicePixelRatio` is finite and `> 0`; otherwise returns `1`.

#### `zoomAround`
- **Signature**: `export function zoomAround(viewport: CanvasViewport, nextZoom: number, anchorX: number, anchorY: number, min?: number, max?: number): CanvasViewport`
- **Contract**: Updates zoom to `clampZoom(nextZoom, min, max)` while keeping the scene point under `(anchorX, anchorY)` fixed on screen: `(anchorX - next.x) / next.zoom === (anchorX - viewport.x) / viewport.zoom`. When `viewport.zoom` is `0`/falsy or unchanged after clamping, preserves `(viewport.x, viewport.y)`.

#### `panByScroll`
- **Signature**: `export function panByScroll(viewport: CanvasViewport, dx: number, dy: number): CanvasViewport`
- **Contract**: Translates viewport opposite to scroll delta: `{ zoom: viewport.zoom, x: viewport.x - dx, y: viewport.y - dy }`. Does not mutate input.

#### `pinchViewport`
- **Signature**: `export function pinchViewport(start: CanvasViewport, startDistance: number, startMid: { x: number; y: number }, distance: number, mid: { x: number; y: number }, min?: number, max?: number): CanvasViewport`
- **Contract**: Scales zoom from `start.zoom` by `distance / startDistance` (clamped to `[min, max]`) such that the world point originally under `startMid` lands under `mid`. Returns `start` unchanged if `!(startDistance > 0)` or `!start.zoom`.

#### `unionRects`
- **Signature**: `export function unionRects(rects: readonly SceneRect[]): SceneRect | null`
- **Contract**: Returns the tightest axis-aligned bounding `SceneRect` enclosing all `rects`, or `null` when `rects` is empty. Must handle large arrays safely without call-stack overflow.

#### `centerOnRect`
- **Signature**: `export function centerOnRect(viewport: CanvasViewport, rect: SceneRect, view: { w: number; h: number }): CanvasViewport`
- **Contract**: Preserves `viewport.zoom` (defaulting to `1` if `0`/falsy) and sets `(x, y)` so `rect`'s center projects to `(view.w / 2, view.h / 2)`.

#### `fitRect`
- **Signature**: `export function fitRect(rect: SceneRect, view: { w: number; h: number }, padding?: number, min?: number, max?: number): CanvasViewport`
- **Contract**: Computes the largest clamped zoom (`[min, max]`, default `[CANVAS_ZOOM_MIN, CANVAS_ZOOM_MAX]`) that fits `rect` inside `(view.w - 2*padding) × (view.h - 2*padding)` (default `padding = FOCUS_PADDING_PX`, usable size floored at `1`), then centers `rect` in `view`.

#### `isDoubleClick`
- **Signature**: `export function isDoubleClick(previous: ClickStamp | null, next: ClickStamp, windowMs: number, slopPx?: number): boolean`
- **Contract**: Returns `true` iff `previous` is non-null, `previous.key === next.key`, `0 <= next.at - previous.at <= windowMs`, and Euclidean distance between `(previous.x, previous.y)` and `(next.x, next.y)` is `<= slopPx` (default `DOUBLE_CLICK_SLOP_PX = 6`).

#### `clampDoubleClickMs`
- **Signature**: `export function clampDoubleClickMs(ms: unknown): number`
- **Contract**: Rounds finite numbers and clamps to `[DOUBLE_CLICK_MS_MIN, DOUBLE_CLICK_MS_MAX]` (`[150, 900]`). Non-number or non-finite input returns `DOUBLE_CLICK_MS_DEFAULT` (`400`).

#### `interpolateViewport`
- **Signature**: `export function interpolateViewport(from: CanvasViewport, to: CanvasViewport, t: number): CanvasViewport`
- **Contract**: Clamps `t` to `[0, 1]`, linearly interpolates `x` and `y`, and log-linearly interpolates `zoom` (`exp(lerp(log(from.zoom), log(to.zoom), k))`). At `t <= 0` equals `from`; at `t >= 1` equals `to`. Must guard non-positive/non-finite zoom or `NaN` `t` without returning `NaN`.

---

## 5. `lib/canvas/serialization.ts`

### Exported Functions

#### `serializeCanvasItem`
- **Signature**: `export function serializeCanvasItem(item: CanvasItem): Record<string, unknown>` *(refinement target: explicit `SerializedCanvasItem` return type)*
- **Contract**: Converts a `CanvasItem` to its persistence wire shape:
  - Uppercases `type` (e.g., `'image'` → `'IMAGE'`).
  - Maps `src` to `dataUrl` (`null` when absent) and deep-clones `generationMeta` into `nodeData` (`null` when absent).
  - Maps absent optional fields to `null` (and absent `connectionIds` to `[]`).
  - Preserves numeric geometry (`x`, `y`, `width`, `height`, `rotation`, `scale`, `zIndex`) and flags (`visible`, `locked`).

#### `deserializeCanvasItem`
- **Signature**: `export function deserializeCanvasItem(raw: Record<string, unknown>): Omit<CanvasItem, 'id' | 'createdAt' | 'zIndex'> & { id?: string; createdAt?: number; zIndex?: number }`
- **Contract**: Reconstructs a `CanvasItem`-compatible object from persisted/untrusted wire data:
  - Normalizes `type` case-insensitively against the valid set (`'image' | 'generated' | 'placeholder' | 'video' | 'audio' | 'text' | 'template' | 'shape' | 'drawing'`), falling back to `'image'` for unknown/missing values.
  - Defaults geometry/state: `x = 0`, `y = 0`, `width = 512`, `height = 512`, `rotation = 0`, `scale = raw.scale ?? raw.scaleX ?? 1`, `locked = false`, `visible = true`, `src = raw.dataUrl ?? raw.src ?? ''`, `name = 'Untitled'`, `connectionIds = []`.
  - Restores `generationMeta` from `raw.generationMeta` (object) or falls back to `raw.nodeData` (object), else `undefined`.
  - Round-trip invariant: `deserializeCanvasItem(serializeCanvasItem(item))` preserves all core fields of `item`.

#### `serializeCanvasGraph`
- **Signature**: `export function serializeCanvasGraph(groups: CanvasGroup[], connections: CanvasConnection[], anchors: CanvasAnchor[]): { groups: CanvasGroup[]; connections: CanvasConnection[]; anchors: CanvasAnchor[] }`
- **Contract**: Packages `groups`, `connections`, and `anchors` into a single serializable object with keys `{ groups, connections, anchors }`.

---

## 6. `lib/pipeline/scriptComposition.ts`

### Exported Public Types & Constants
- `export const SCRIPT_REF_REGEX: RegExp` (matches `@{script:<id>}` where `<id>` is `[a-zA-Z0-9_-]+`)
- `type ScriptSegment = { kind: 'text'; value: string } | { kind: 'ref'; nodeId: string }`
- `interface ScriptMetrics { directWords: number; expandedWords: number; scenes: number; estimatedMinutes: number; estimatedPages: number }`
- `type ScriptFormatId = 'fountain' | 'treatment' | 'beat-sheet' | 'voiceover' | 'dialogue-only'`
- `type ScriptGenModeId = 'merge' | 'generate' | 'continue' | 'refine'`
- Constants: `SCRIPT_FORMATS`, `SCRIPT_MODES`, `SCRIPT_LANGUAGE_NAMES`, `SCRIPT_TEXT_MODEL_OPTIONS`.

### Exported Functions

#### `makeScriptTagToken`
- **Signature**: `export function makeScriptTagToken(nodeId: string): string`
- **Contract**: Returns the canonical tag string `@{script:${nodeId}}`.

#### `parseScriptSegments`
- **Signature**: `export function parseScriptSegments(raw: string): ScriptSegment[]`
- **Contract**: Splits `raw` into ordered alternating `{ kind: 'text', value }` and `{ kind: 'ref', nodeId }` segments for every `@{script:<id>}` token. Returns `[]` for empty `raw`. Must be stateless across repeated calls (no stale regex state).

#### `serializeScriptSegments`
- **Signature**: `export function serializeScriptSegments(segments: ScriptSegment[]): string`
- **Contract**: Concatenates segments back into raw script text, encoding `'ref'` segments via `makeScriptTagToken`.
- **Invariant**: `serializeScriptSegments(parseScriptSegments(s)) === s` for any string `s`.

#### `syncScriptTagsWithParents`
- **Signature**: `export function syncScriptTagsWithParents(raw: string, parentIds: string[]): string`
- **Contract**:
  - Preserves existing `@{script:<id>}` tokens in their exact positions when `<id>` is in `parentIds` (deduplicating repeated tags for the same parent).
  - Removes tags whose ID is no longer in `parentIds`.
  - Appends tokens for any `parentIds` not yet present, each on a new line at the end (no leading newline when `raw` has no non-whitespace text).
  - Collapses runs of 3+ consecutive newlines to `\n\n`.

#### `removeScriptTag`
- **Signature**: `export function removeScriptTag(raw: string, parentNodeId: string): string`
- **Contract**: Removes all `@{script:<parentNodeId>}` tokens from `raw`, cleans trailing spaces before newlines, collapses 3+ newlines to `\n\n`, and trims surrounding whitespace.

#### `extractReferencedScriptIds`
- **Signature**: `export function extractReferencedScriptIds(raw: string): string[]`
- **Contract**: Returns unique referenced `nodeId`s in order of first appearance in `raw`.

#### `countWords`
- **Signature**: `export function countWords(text: string): number`
- **Contract**: Strips `@{script:<id>}` tokens, splits remaining text on whitespace, and returns the word count (`0` for empty or tag-only strings).

#### `summarizeScriptSnippet`
- **Signature**: `export function summarizeScriptSnippet(text: string, maxChars?: number): string`
- **Contract**: Strips `@{script:<id>}` tokens, normalizes whitespace to single spaces, and trims. Returns `'Empty script draft'` when nothing remains. If length exceeds `maxChars` (default `110`), truncates to `maxChars - 1` characters plus `'…'` (for `maxChars <= 0`, must not slice from end of string).

#### `expandScriptReferences`
- **Signature**: `export function expandScriptReferences(raw: string, resolveParent: (nodeId: string) => { title: string; text: string } | undefined, visited?: Set<string>): string`
- **Contract**: Recursively replaces `@{script:<id>}` tokens with the resolved parent's expanded text (or `"[<parent.title>]"` if parent text expands to empty; `""` if parent is unresolved or already in `visited` to prevent cycles). Collapses 3+ newlines to `\n\n` and trims. Does not mutate the caller's `visited` set across sibling branches (DAG diamond references expand in both branches; true cycles terminate cleanly).

#### `countScriptMetrics`
- **Signature**: `export function countScriptMetrics(raw: string, expanded: string, format?: ScriptFormatId): ScriptMetrics`
- **Contract**:
  - `directWords = countWords(raw)`, `expandedWords = countWords(expanded)`.
  - `scenes`: count of lines in `expanded` starting (ignoring leading spaces, case-insensitively) with `INT.`, `EXT.`, `INT/EXT.`, `I/E.`, or `SCENE <digits>`.
  - `estimatedMinutes`: `0` when `expandedWords === 0`, else `max(0.1, round((expandedWords / wpm) * 10) / 10)` using `format`'s `wordsPerMin` (default `'fountain'` = `165`).
  - `estimatedPages`: `0` when `expandedWords === 0`, else `max(0.2, round((expandedWords / 165) * 10) / 10)`.

#### `estimateTargetWords`
- **Signature**: `export function estimateTargetWords(lengthMin: number, format?: ScriptFormatId): { words: number; pages: number; minutes: number }`
- **Contract**: Clamps `lengthMin` to `[0.5, 60]` (non-finite defaults to `2`), computes `words = round((clampedMin * wpm) / 10) * 10`, `pages = max(0.5, round(clampedMin * 10) / 10)`, and returns `{ words, pages, minutes: clampedMin }`.

#### `isTextOnlyNode`
- **Signature**: `export function isTextOnlyNode(def?: PipelineNodeDef): boolean`
- **Contract**: Returns `false` if `def` is undefined. Returns `true` if `def.execution === 'banana-text'` or `def.type === 'script-import'`. Otherwise returns `false` if any output port has a visual type (`'image' | 'image-set' | 'video' | 'storyboard'`), and `true` iff at least one output port has a text/data type (`'text' | 'script' | 'shotlist' | 'subtitle' | 'data'`).

#### `buildScriptGenerationPrompt`
- **Signature**: `export function buildScriptGenerationPrompt(opts: { params: Record<string, unknown>; currentRawText: string; expandedCurrentText: string; upstreamLogline?: string; linkedParents: { title: string; text: string }[] }): string`
- **Contract**: Builds a deterministic LLM prompt string incorporating format, target word count & duration, language name (mapped via `SCRIPT_LANGUAGE_NAMES` or raw code), mode (`'merge'` default when `linkedParents` is non-empty, else `'generate'`; `'continue'` and `'refine'` require non-empty `expandedCurrentText`, otherwise fall back to `'generate'`), genre/tone/structure/dialogueStyle/audience, optional setting/logline/notes, source draft or linked parents block, and the no-meta-commentary closing instruction.

---

## 7. `lib/pipeline/clusterLayout.ts`

### Exported Public Types & Constants
- `interface ClusterRect { x: number; y: number; w: number; h: number }`
- `type ClusterEdgeName = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'`
- `interface PackedCluster { positions: Map<string, { x: number; y: number }>; width: number; height: number }`
- Constants: `CLUSTER_GAP_X = 72`, `CLUSTER_GAP_Y = 46`, `CLUSTER_GAP_MIN_X = 28`, `CLUSTER_GAP_MIN_Y = 20`, `CLUSTER_PAD_X = 16`, `CLUSTER_PAD_BOTTOM = 14`, `CLUSTER_HEADER = 36`, `CLUSTER_PAD_TOP = 54`.

### Exported Functions

#### `clusterColumns`
- **Signature**: `export function clusterColumns(ids: string[], edges: readonly { from: string; to: string }[]): string[][]`
- **Contract**: Partitions `ids` into left-to-right topological columns based on `edges` (ignoring edges referencing IDs outside `ids`). Unlinked or zero-indegree nodes appear in column 0; downstream targets appear strictly to the right of all acyclic upstream predecessors. Returns `[]` for empty `ids`. Must terminate cleanly on cyclic graphs and place every unique ID in exactly one column.

#### `packCluster`
- **Signature**: `export function packCluster(ids: string[], edges: readonly { from: string; to: string }[]): PackedCluster`
- **Contract**: Assigns local `{ x, y }` coordinates to every ID using `clusterColumns`, `NODE_W`/`NODE_H`, `CLUSTER_GAP_X`/`CLUSTER_GAP_Y`, and plate padding (`CLUSTER_PAD_X`, `CLUSTER_PAD_TOP`, `CLUSTER_PAD_BOTTOM`). For empty `ids`, returns an empty map with `{ width: CLUSTER_PAD_X * 2, height: CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM }`.

#### `minClusterSize`
- **Signature**: `export function minClusterSize(ids: string[], edges: readonly { from: string; to: string }[]): { w: number; h: number }`
- **Contract**: Returns the smallest plate `{ w, h }` that fits at least 1×1 columns/rows at `CLUSTER_GAP_MIN_X` and `CLUSTER_GAP_MIN_Y` plus padding.

#### `placeCluster`
- **Signature**: `export function placeCluster(ids: string[], edges: readonly { from: string; to: string }[], frame: ClusterRect): Map<string, { x: number; y: number }>`
- **Contract**: Places each node in world coordinates inside `frame`. Distributes extra horizontal/vertical space evenly across inter-column/inter-row gaps, never dropping below `CLUSTER_GAP_MIN_X` / `CLUSTER_GAP_MIN_Y`. Returns empty map for empty `ids`.

#### `resizeClusterFrame`
- **Signature**: `export function resizeClusterFrame(start: ClusterRect, edge: ClusterEdgeName, dx: number, dy: number, min: { w: number; h: number }): ClusterRect`
- **Contract**: Resizes `start` along the dragged edge/corner `edge` by `(dx, dy)` while enforcing `w >= min.w` and `h >= min.h`. Dragging `'w'` keeps the right edge (`start.x + start.w`) anchored; dragging `'n'` keeps the bottom edge (`start.y + start.h`) anchored.

#### `plateAround`
- **Signature**: `export function plateAround(points: readonly { x: number; y: number }[]): ClusterRect`
- **Contract**: Computes the bounding cluster plate wrapping existing node origins `points` (each `NODE_W × NODE_H`) expanded by `CLUSTER_PAD_X`, `CLUSTER_PAD_TOP`, and `CLUSTER_PAD_BOTTOM`. Must handle empty `points` gracefully without returning `Infinity`/`-Infinity`.

#### `findClusterOrigin`
- **Signature**: `export function findClusterOrigin(center: { x: number; y: number }, width: number, height: number, obstacles: readonly ClusterRect[], view?: ClusterRect): { x: number; y: number }`
- **Contract**: Returns `{ x, y }` for the top-left of a `width × height` cluster, preferring `(center.x - width/2, center.y - height/2)` if it does not overlap any `obstacles`. Otherwise spirals outward across concentric rings, preferring clear candidates with `>= 60%` overlap with `view` (if provided) and minimal squared grid distance.

---

## 8. `lib/pipeline/layerTree.ts`

### Exported Public Types
- `interface LayerTreeNode { layer: AssetLayer; depth: number; children: LayerTreeNode[] }`
- `interface LayerRow { layer: AssetLayer; depth: number; parentId: string | undefined; indexInParent: number; siblingCount: number; hasChildren: boolean }`
- `interface MoveTarget { parentId: string | undefined; index: number }`
- `interface DropTarget extends MoveTarget { zone: 'before' | 'into' | 'after'; depth: number }`

### Normalization Invariant
- Flat `layers` arrays are ordered **bottom → top** (index 0 is bottommost); a group entry sits immediately **after** (above) its entire subtree. Display trees/rows reverse this order (**top → bottom**).
- Orphans (missing `parentId`, non-group parent, or self-parent) are treated as root items; parent cycles in corrupt input are broken deterministically so all functions always terminate.
- All mutation functions are **pure** (never mutate input arrays or layer objects) and return the **exact same array reference** on no-op or refused edits.

### Exported Functions

#### `buildLayerTree`
- **Signature**: `export function buildLayerTree(layers: AssetLayer[]): LayerTreeNode[]`
- **Contract**: Converts a flat layer array into a top-first hierarchical tree with 0-based `depth`. Non-group layers always have `children: []`. Duplicate IDs in `layers` are deduplicated (first wins).

#### `flattenVisibleRows`
- **Signature**: `export function flattenVisibleRows(tree: LayerTreeNode[], collapsedOverride?: Partial<Record<string, boolean>>): LayerRow[]`
- **Contract**: Depth-first top-to-bottom flattening of `tree` for list rendering. Skips descendants of any group whose effective collapsed state (`collapsedOverride?.[id] ?? layer.collapsed ?? false`) is `true`. Populates `depth`, `parentId`, `indexInParent`, `siblingCount`, and `hasChildren`.

#### `descendantIds`
- **Signature**: `export function descendantIds(layers: AssetLayer[], id: string): Set<string>`
- **Contract**: Returns the set of all layer IDs nested at any depth under `id`, strictly excluding `id` itself. Returns an empty set for unknown or non-group IDs.

#### `moveLayers`
- **Signature**: `export function moveLayers(layers: AssetLayer[], ids: string[], target: MoveTarget): AssetLayer[]`
- **Contract**: Moves the top-level selected `ids` (bringing their subtrees) under `target.parentId` at display index `target.index` (clamped to `[0, siblingCountAfterRemoval]`), preserving relative draw order among moved siblings.
- **Refusal / No-op**: Returns the identical `layers` reference if `target.parentId` is unknown or not a group, if no valid IDs are given, if `target.parentId` is one of the moved layers or their descendants, or if the move produces no order or parent change.

#### `duplicateLayers`
- **Signature**: `export function duplicateLayers(layers: AssetLayer[], ids: string[], makeId: () => string, now: number): { layers: AssetLayer[]; newIds: string[] }`
- **Contract**: Deep-copies each top-level selected layer (and its subtree with remapped `parentId`s and fresh IDs from `makeId`), placing each copy immediately above its original in the same parent. Only top-level copied layers receive the `" copy"` name suffix; nested descendants keep their original names. `createdAt` and `updatedAt` are set to `now`. `newIds` lists the top-level copies in top-first display order. Returns `{ layers, newIds: [] }` if no valid IDs match.

#### `removeLayers`
- **Signature**: `export function removeLayers(layers: AssetLayer[], ids: string[]): AssetLayer[]`
- **Contract**: Removes all matching `ids` and all of their descendants. Returns the original `layers` reference if no ID matches.

#### `groupLayers`
- **Signature**: `export function groupLayers(layers: AssetLayer[], ids: string[], group: AssetLayer): AssetLayer[]`
- **Contract**: Wraps the top-level selected `ids` inside `group`, placing `group` at the parent and draw position of the topmost selected layer. Returns the original `layers` reference if `group.kind !== 'group'`, `group.id` already exists, or no valid IDs are selected.

#### `ungroup`
- **Signature**: `export function ungroup(layers: AssetLayer[], groupId: string): AssetLayer[]`
- **Contract**: Removes the group `groupId` and promotes its direct children in-place into `groupId`'s parent at `groupId`'s draw position. Returns the original `layers` reference if `groupId` does not exist or is not a group.

#### `rowDropTarget`
- **Signature**: `export function rowDropTarget(row: LayerRow, pointerFraction: number, rows: LayerRow[], movingIds?: string[]): DropTarget | null`
- **Contract**: Maps a vertical pointer fraction (`0` = top, `1` = bottom, clamped; non-finite defaults to `0.5`) over `row` to a `DropTarget`:
  - Returns `null` if `row` or any of its ancestors is in `movingIds`.
  - For groups: `[0, 0.25)` → `'before'`; `[0.25, 0.75]` → `'into'` (index `0`, `depth + 1`); `(0.75, 1]` → `'after'` (if group is open with visible children, targets `parentId: row.layer.id, index: 0, zone: 'after', depth: row.depth + 1`; otherwise sibling after group).
  - For non-groups: `< 0.5` → `'before'`, `>= 0.5` → `'after'`.
  - Adjusts sibling `index` by subtracting count of `movingIds` that precede the insertion slot in the same parent.

#### `nudgeTarget`
- **Signature**: `export function nudgeTarget(layers: AssetLayer[], ids: string[], direction: 'up' | 'down'): MoveTarget | null`
- **Contract**: Computes the one-step keyboard reorder target within the parent of the topmost (for `'up'`) or bottommost (for `'down'`) selected layer. Returns `null` when selection is empty or already at the boundary.

#### `outdentTarget`
- **Signature**: `export function outdentTarget(layers: AssetLayer[], ids: string[]): MoveTarget | null`
- **Contract**: Computes the `MoveTarget` that lifts the selection directly above its enclosing group inside that group's parent. Returns `null` if selection is empty or its topmost item is already at root.

---

## 9. `lib/pipeline/nodeSizing.ts`

### Exported Public Types & Constants
- `type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'`
- `interface NodeRect { x: number; y: number; w: number; h: number }`
- `interface NodeSize { w: number; h: number }`
- `interface OptimalMeasure { textMaxLinePx?: number; textScrollHeight?: number; imageNaturalW?: number; imageNaturalH?: number; hasContent?: boolean }`
- Constants: `DEFAULT_NODE_W = 292`, `DEFAULT_NODE_H = 200`, `DEFAULT_FREE_SCRIPT_H = 256`, `MAX_NODE_W = 860`, `MAX_NODE_H = 820`.

### Exported Functions

#### `nodeSize`
- **Signature**: `export function nodeSize(node: Pick<PipelineNode, 'type' | 'inLane' | 'width' | 'height'>): NodeSize`
- **Contract**: Returns `{ w, h }` using rounded finite positive `node.width`/`node.height` when present, otherwise falling back to `DEFAULT_NODE_W` (`292`) and `DEFAULT_FREE_SCRIPT_H` (`256` when `type === 'script-gen' && inLane === false`) or `DEFAULT_NODE_H` (`200`).

#### `minNodeSize`
- **Signature**: `export function minNodeSize(node: Pick<PipelineNode, 'type' | 'title'>): NodeSize`
- **Contract**: Computes minimum readable integer `{ w, h }` so header icon, title (clamped 4–20 chars), controls, minimal body, and all input/output ports fit without clipping. Invariants: `204 <= w <= DEFAULT_NODE_W` and `h > 0`.

#### `computeResizedRect`
- **Signature**: `export function computeResizedRect(orig: NodeRect, handle: ResizeHandle, dx: number, dy: number, minSize: NodeSize, lockAspect?: boolean): NodeRect`
- **Contract**: Solves an 8-handle resize drag from `orig` by `(dx, dy)`:
  - Output `w` is rounded and clamped to `[minSize.w, MAX_NODE_W]`; output `h` is rounded and clamped to `[minSize.h, MAX_NODE_H]`.
  - Anchors the opposite edge/corner: `'w'` preserves `orig.x + orig.w`; `'n'` preserves `orig.y + orig.h`; `'e'`/`'s'` preserve `orig.x`/`orig.y`.
  - When `lockAspect === true` on a corner handle (`ne`, `nw`, `se`, `sw`) and `orig.w > 0 && orig.h > 0`, preserves `orig.w / orig.h` as closely as min/max bounds permit.

#### `computeOptimalNodeSize`
- **Signature**: `export function computeOptimalNodeSize(node: Pick<PipelineNode, 'type' | 'title' | 'inLane'>, measure: OptimalMeasure): NodeSize`
- **Contract**:
  - When `!measure.hasContent`: returns default size (`DEFAULT_NODE_W` × `DEFAULT_FREE_SCRIPT_H` for free `script-gen`, else `DEFAULT_NODE_W × DEFAULT_NODE_H`).
  - When positive finite `imageNaturalW` & `imageNaturalH` are provided: fits the preview frame preserving natural aspect ratio, bounded by `[min.w, MAX_NODE_W]` × `[min.h, MAX_NODE_H]`.
  - For script/text-only nodes: computes comfortable reading width (`<= 540`) and height (`<= 620`) bounded below by `minNodeSize(node)`.
  - Otherwise falls back to `{ w: DEFAULT_NODE_W, h: DEFAULT_NODE_H }`.

---

## 10. `lib/workspace/globalPath.ts`

### Exported Public Types
- `type ClientPlatform = 'windows' | 'mac' | 'linux' | 'ios' | 'android' | 'unknown'`
- `interface PathSegment { label: string; path: string }`
- `interface PathProjectRef { id: string; name: string; folderPath?: string; globalPath?: string }`
- `interface AssetSubpathGroup { path: string; displayPath: string; label: string; assets: PlacedAsset[] }`
- `interface AssetProjectGroup { id: string; kind: 'project' | 'workspace' | 'unassigned'; title: string; projectId?: string; canonicalPath: string; displayPath: string; subpaths: AssetSubpathGroup[]; assets: PlacedAsset[] }`

### Exported Functions

#### `detectClientPlatform`
- **Signature**: `export function detectClientPlatform(userAgent?: string, platform?: string, maxTouchPoints?: number): ClientPlatform`
- **Contract**: Identifies OS in priority order: `'android'` → `'ios'` (including iPadOS reporting Mac + `maxTouchPoints > 1`) → `'windows'` → `'mac'` → `'linux'` → `'unknown'`. Works in SSR without `navigator`.

#### `isMobilePlatform`
- **Signature**: `export function isMobilePlatform(os: ClientPlatform): boolean`
- **Contract**: Returns `true` iff `os === 'ios' || os === 'android'`.

#### `preferredSeparator`
- **Signature**: `export function preferredSeparator(os: ClientPlatform): '\\' | '/'`
- **Contract**: Returns `'\\'` for `'windows'`, `'/'` for all other platforms.

#### `isWindowsPath`
- **Signature**: `export function isWindowsPath(rawPath: string): boolean`
- **Contract**: Returns `true` for drive paths (`C:\...`, `C:/...`, `C:`) or UNC paths (`\\server\share...`, `//server/share...`), tolerating surrounding whitespace and quotes.

#### `normalizePathInput`
- **Signature**: `export function normalizePathInput(raw: string): string`
- **Contract**: Canonicalizes any OS/virtual path to forward-slash form with no trailing slash (except `'/'` and `'X:/'`):
  - Strips whitespace and surrounding quotes; empty input returns `'/projects'`.
  - UNC `\\server\share\a\` → `'//server/share/a'`.
  - Drive `c:\foo\bar\` → `'C:/foo/bar'`; `c:` → `'C:/'`.
  - `local://Folder\Sub/` → `'local://Folder/Sub'` (`local://` alone → `'/projects'`).
  - Home `~`, `~/a\b/` → `'~'`, `'~/a/b'`.
  - POSIX / relative `projects/my-film/` → `'/projects/my-film'`; `'/'` → `'/'`.
- **Invariant**: Idempotent — `normalizePathInput(normalizePathInput(x)) === normalizePathInput(x)`.

#### `isGlobalOsPath`
- **Signature**: `export function isGlobalOsPath(canonicalPath: string): boolean`
- **Contract**: Returns `false` for virtual workspace roots/subpaths (`/projects`, `/imports`, `/library`, `/prompts`, `/generated`, `/unassigned`); returns `true` for `local://`, Windows drive/UNC, `~`/`~/...`, `'/'`, and host filesystem paths (e.g., `/Users/alice/Art`).

#### `isDefaultProjectsRoot`
- **Signature**: `export function isDefaultProjectsRoot(canonicalPath: string, workspaceProjectsRoot?: string): boolean`
- **Contract**: Returns `true` if `canonicalPath` is blank, normalizes to `'/projects'`, or equals `workspaceProjectsRoot` or `joinCanonicalPath(workspaceProjectsRoot, 'projects')`.

#### `pathsEqual`
- **Signature**: `export function pathsEqual(a: string, b: string): boolean`
- **Contract**: Compares normalized forms of `a` and `b`; case-insensitive when either path is a Windows path, case-sensitive otherwise.

#### `pathStartsWith`
- **Signature**: `export function pathStartsWith(candidate: string, prefix: string): boolean`
- **Contract**: Segment-boundary prefix test on normalized paths (case-insensitive for Windows paths). `pathStartsWith('/projects/ab', '/projects/a')` is `false`; `pathStartsWith('/projects/a/b', '/projects/a')` and `pathStartsWith('/projects/a', '/projects/a')` are `true`.

#### `joinCanonicalPath`
- **Signature**: `export function joinCanonicalPath(base: string, ...parts: string[]): string`
- **Contract**: Joins normalized `base` with slash/backslash-split non-empty segments from `parts` without creating double slashes (handles `'/'` and `'C:/'` roots cleanly).

#### `formatDisplayPath`
- **Signature**: `export function formatDisplayPath(canonicalPath: string, os?: ClientPlatform, trailingSlash?: boolean): string`
- **Contract**: Formats a canonical path for UI display (`trailingSlash` default `true`). Windows drive/UNC always render with `'\'`; `local://` strips the scheme and uses `preferredSeparator(os)`; `~` uses `preferredSeparator(os)`; `'/'` always returns `'/'`.

#### `parseBreadcrumbs`
- **Signature**: `export function parseBreadcrumbs(canonicalPath: string): PathSegment[]`
- **Contract**: Splits any canonical path (`local://`, UNC, drive, `~`, `'/'`, host POSIX, virtual) into cumulative `{ label, path }` breadcrumb segments whose final segment's `path` equals `normalizePathInput(canonicalPath)`.

#### `parentPathOf`
- **Signature**: `export function parentPathOf(canonicalPath: string): string | null`
- **Contract**: Returns the canonical parent directory or `null` at roots (`'/'`, `'~'`, `'/projects'`, `'X:/'`, UNC `'//server/share'`). For `local://<root>`, returns `'/projects'`.

#### `virtualProjectPath`
- **Signature**: `export function virtualProjectPath(project: Pick<PathProjectRef, 'name' | 'folderPath'>): string`
- **Contract**: Returns `normalizePathInput(project.folderPath)` when non-empty; otherwise `'/projects/<slug>'` (falling back to `'/projects/untitled-project'`).

#### `resolveProjectDisplayPath`
- **Signature**: `export function resolveProjectDisplayPath(project: Pick<PathProjectRef, 'name' | 'folderPath' | 'globalPath'>, activeGlobalRoot?: string, os?: ClientPlatform): string`
- **Contract**: Priority order: (1) `project.globalPath` if it is a global OS path, (2) `joinCanonicalPath(activeGlobalRoot, slug)` if `activeGlobalRoot` is a global OS path, (3) `virtualProjectPath(project)`. Formatted via `formatDisplayPath(..., os, true)`.

#### `projectMatchesPath`
- **Signature**: `export function projectMatchesPath(project: PathProjectRef, activePath: string, options?: { workspaceRoot?: string; discoveredIds?: ReadonlySet<string> }): boolean`
- **Contract**:
  - At default projects root: matches projects with no `globalPath`, or `globalPath` inside `workspaceRoot` or `/projects`.
  - Under `/projects/<...>`: matches by `virtualProjectPath` equality/prefix, or tail matching `project.id`, slug, or `project.name` (case-insensitively).
  - Under a global OS / `local://` path: matches if `discoveredIds?.has(project.id)` or `project.globalPath` equals/starts with `activePath`.

#### `pathPlaceholderForPlatform`
- **Signature**: `export function pathPlaceholderForPlatform(os: ClientPlatform): string`
- **Contract**: Returns a non-empty platform-appropriate input placeholder string for each `ClientPlatform`.

#### `groupAssetsByProjectAndPath`
- **Signature**: `export function groupAssetsByProjectAndPath(assets: PlacedAsset[], projects: PathProjectRef[], options?: { activeGlobalRoot?: string; os?: ClientPlatform }): AssetProjectGroup[]`
- **Contract**: Groups `assets` into `'project'`, `'workspace'`, and `'unassigned'` buckets, resolving project ownership via `canvas://<projectId>/...`, `/projects/<slug>/...`, or `metadata.projectIds`.
- **Ordering Invariants**:
  - Group kinds ordered strictly: `'project'` → `'workspace'` → `'unassigned'`.
  - Within each kind: most recently modified (`max(asset.modifiedAt)`) first, tie-broken alphabetically by `title`.
  - Within each group: `subpaths` sorted alphabetically by `path`; total asset count across all groups equals `assets.length`.

---

## 11. `lib/search/fileSuggestions.ts`

### Exported Public Types
- `interface FileSearchInput { id: string; label: string; kind: string; thumbnail?: string; path?: string; text?: string; nodeType?: string; count?: number }`
- `interface SuggestionGroups { nodes: FileSearchInput[]; folders: FileSearchInput[]; files: FileSearchInput[] }`

### Exported Functions

#### `ancestorPaths`
- **Signature**: `export function ancestorPaths(path: string): string[]`
- **Contract**: Returns all strict folder prefixes of a slash-separated path in top-down order (e.g., `'/a/b/c.png'` → `['/a', '/a/b']`). Returns `[]` for top-level paths (`'/a'`, `'a'`, `''`).

#### `suggestionGroups`
- **Signature**: `export function suggestionGroups(items: FileSearchInput[], query: string, limits?: { nodes?: number; files?: number }): SuggestionGroups`
- **Contract**:
  - Trims and lowercases `query`; returns `{ nodes: [], folders: [], files: [] }` when empty/whitespace.
  - Partitioning & matching:
    - `nodes` (`kind === 'node'`): match case-insensitive substring on `label` only; prefix matches outrank mid-string matches.
    - `files` (not `'node'` and not `'folder'`): match on `label` (ranked higher) or fallback to `text`; also includes files inside folders whose `label` matches `query` (ranked after direct matches). For short queries (`q.length <= 2`), items with a truthy `thumbnail` rank before items without one.
    - `folders` (`kind === 'folder'` with `path`): match if `label` contains `query` OR any matched file lives under `${folder.path}/`.
  - Deduplicates each group by `id` and enforces caps: `nodes <= limits.nodes` (default `24`), `folders <= 6`, `files <= limits.files` (default `8`). When a limit is `<= 0`, that group MUST return `[]`.

---

## 12. `lib/security/safePath.ts`

### Exported Classes & Functions

#### `isSafeId`
- **Signature**: `export function isSafeId(id: unknown): id is string`
- **Contract**: Type guard returning `true` iff `id` is a string of length `1..128` starting with `[A-Za-z0-9]` and containing only `[A-Za-z0-9_-]` (no dots, slashes, spaces, or control chars). Returns `false` for non-strings, empty strings, `..`, paths, or strings `> 128` chars.

#### `UnsafePathError`
- **Signature**: `export class UnsafePathError extends Error { constructor(message?: string) }`
- **Contract**: Custom `Error` with `this.name === 'UnsafePathError'` and default message `'Path escapes its base directory'`.

#### `resolveInside`
- **Signature**: `export function resolveInside(base: string, ...parts: string[]): string`
- **Contract**: Resolves `parts` relative to `path.resolve(base)` and returns the resulting absolute path iff it equals `root` or lies strictly within `root`.
- **Error Behavior**: Throws `UnsafePathError` on any directory traversal (`..`), absolute segment in `parts` escaping `base`, prefix-collision sibling (e.g., `/base-evil` when base is `/base`), or NUL-byte injection. Must handle `base === '/'` without falsely rejecting paths under `'/'`.

#### `isSafeAssetKey`
- **Signature**: `export function isSafeAssetKey(id: unknown): id is string`
- **Contract**: Type guard returning `true` iff `id` is a string of length `1..201` starting with `[A-Za-z0-9]`, containing only `[A-Za-z0-9._-]`, and NOT containing `'..'`. Rejects slashes, backslashes, leading dots, `'..'`, spaces, and non-strings.

---

## 13. `lib/storage/reconcileRules.ts`

### Exported Public Types & Constants
- `export const OWNER_SIDECAR_VERSION = 1`
- `interface ListedProject { id: string; name: string; modifiedAt: number }`
- `interface OwnerRecord { version: number; projectId: string; createdAt: number }`
- `interface ScannedPicture { filename: string; ownerProjectId?: string | null }`
- `interface AdoptionContext { projectId: string | null; projectGeneratedPath: string; libraryPath: string; listedNames: ReadonlySet<string> }`
- `type AdoptionDecision = { action: 'skip'; reason: 'already-listed' | 'other-project' } | { action: 'adopt'; folder: string } | { action: 'library'; folder: string }`

### Exported Functions

#### `projectsToAdopt`
- **Signature**: `export function projectsToAdopt(knownIds: Iterable<string>, dismissedIds: Iterable<string>, incoming: ListedProject[]): ListedProject[]`
- **Contract**: Filters `incoming` to projects whose trimmed `id` is non-empty and absent from `knownIds`, `dismissedIds`, and earlier `incoming` items (deduplicated). Defaults blank `name` to `'Untitled Project'` and falsy `modifiedAt` to `0`. Preserves incoming order.

#### `ownerSidecarName`
- **Signature**: `export function ownerSidecarName(filename: string): string`
- **Contract**: Returns `.${filename}.owner.json`.

#### `pictureOfSidecar`
- **Signature**: `export function pictureOfSidecar(name: string): string | null`
- **Contract**: Inverse of `ownerSidecarName`: extracts `<filename>` from `.<filename>.owner.json` (requiring at least 1 character for `<filename>`), or returns `null` if `name` does not match.

#### `cleanProjectId`
- **Signature**: `export function cleanProjectId(value: unknown): string | null`
- **Contract**: Trims string values and returns the ID iff it is non-empty, `<= 200` chars, matches `[A-Za-z0-9._:-]+`, and contains no path traversal (`..`). Returns `null` for non-strings or invalid IDs.

#### `makeOwnerRecord`
- **Signature**: `export function makeOwnerRecord(projectId: string, now?: number): OwnerRecord`
- **Contract**: Returns `{ version: OWNER_SIDECAR_VERSION, projectId, createdAt: now }` (`now` defaults to `Date.now()`).

#### `parseOwnerRecord`
- **Signature**: `export function parseOwnerRecord(raw: string): OwnerRecord | null`
- **Contract**: Parses JSON text into a validated `OwnerRecord` with a valid `cleanProjectId(projectId)`. Defaults missing/invalid `version` to `OWNER_SIDECAR_VERSION` and missing/invalid `createdAt` to `0`. Returns `null` on malformed JSON, non-object JSON, or invalid/missing `projectId`. Never throws.

#### `ownerOf`
- **Signature**: `export function ownerOf(sidecar: OwnerRecord | null | undefined, indexRecord: { projectId?: unknown } | null | undefined): string | null`
- **Contract**: Returns `sidecar.projectId` if `sidecar` is present, otherwise `cleanProjectId(indexRecord?.projectId)`, otherwise `null`.

#### `decideAdoption`
- **Signature**: `export function decideAdoption(pic: ScannedPicture, ctx: AdoptionContext): AdoptionDecision`
- **Contract**: Deterministic 4-step precedence:
  1. `ctx.listedNames.has(pic.filename)` → `{ action: 'skip', reason: 'already-listed' }`
  2. `pic.ownerProjectId == null` (legacy) → `{ action: 'library', folder: ctx.libraryPath }`
  3. `ctx.projectId !== null && pic.ownerProjectId === ctx.projectId` → `{ action: 'adopt', folder: ctx.projectGeneratedPath }`
  4. Otherwise → `{ action: 'skip', reason: 'other-project' }`.

#### `planAdoption`
- **Signature**: `export function planAdoption(pics: readonly ScannedPicture[], ctx: AdoptionContext): Array<{ filename: string; decision: AdoptionDecision }>`
- **Contract**: Runs `decideAdoption` in sequence over `pics`, adding each non-skipped `filename` to a working listed set so duplicate filenames later in `pics` are skipped as `'already-listed'`. Does not mutate `ctx.listedNames`.

#### `createSessionGuard`
- **Signature**: `export function createSessionGuard(storage: Pick<Storage, 'getItem' | 'setItem'> | null, prefix: string): { done(key: string): boolean; claim(key: string): boolean }`
- **Contract**:
  - `done(key)`: returns `true` if `key` has already been claimed in memory or is present under `${prefix}:${key}` in `storage`, without claiming it.
  - `claim(key)`: returns `true` on the first call for `key` (marking it in memory and attempting `storage.setItem`), and `false` on all subsequent calls.
  - Resilient to `storage === null` or `storage.getItem`/`setItem` throwing (e.g., quota/security errors): falls back cleanly to the in-memory set and never throws.

---

## 14. `lib/sync/bundle.ts`

### Exported Public Types & Constants
- `export const SYNC_FORMAT = 'ars-sync-1' as const`
- `interface SyncBundle { canvas?: unknown; pipeline?: unknown; fileState?: unknown }`
- `interface StoredState { format: typeof SYNC_FORMAT; hash: string; bundle: SyncBundle; device?: string; pushedAt: string }`
- `interface BundleAssetRef { assetId: string; name: string; urlPath: string; mimeType?: string; metadata?: Record<string, unknown> }`

### Exported Functions

#### `canonicalJson`
- **Signature**: `export function canonicalJson(value: unknown): string`
- **Contract**: Produces deterministic JSON:
  - Object keys are lexicographically sorted at every nesting depth; properties with `undefined` values are omitted.
  - Arrays preserve element order; `undefined` array elements serialize as `null`.
  - Top-level `undefined` serializes as `'null'`.
  - Invariant: Two objects with identical deep content but different key insertion order produce byte-identical strings.

#### `bundleDigestInput`
- **Signature**: `export function bundleDigestInput(bundle: SyncBundle): string`
- **Contract**: Produces canonical JSON of `{ canvas, pipeline, fileState }` keeping only content-significant fields:
  - `canvas`: only `viewport`, `items` (omitting `null`/`undefined` keys); `null` if `bundle.canvas` is falsy.
  - `pipeline`: only `nodes`, `edges`, `viewport`, `collapsedStages`, `scenes`, `paramTemplates`; `null` if `bundle.pipeline` is falsy.
  - `fileState`: all non-null properties except volatile stamps (`savedAt`, `projectId`, `projectName`); `null` if `bundle.fileState` is falsy.
- **Invariant**: Changing `savedAt`, `projectId`, or `projectName` on any section does NOT change the output of `bundleDigestInput`.

#### `isStoredState`
- **Signature**: `export function isStoredState(v: unknown): v is StoredState`
- **Contract**: Type guard returning `true` iff `v` is a non-null object with `format === SYNC_FORMAT` and `typeof hash === 'string'` (and valid `StoredState` envelope). Returns `false` for primitives, `null`, arrays, or wrong format/types.

#### `assetRefsOf`
- **Signature**: `export function assetRefsOf(bundle: SyncBundle): BundleAssetRef[]`
- **Contract**: Extracts deduplicated (by `assetId`) generated-file references from `bundle.fileState.projectAssets` (supporting both `[key, asset]` tuple entries and plain asset objects):
  - Considers only assets with a string `id` and a `thumbnail` or `path` starting with `'/generated/'`.
  - Strips query/hash suffixes and validates the filename directly under `/generated/` (no traversal `..`, no sub-paths, matches safe asset key pattern).
  - Sets `urlPath` to `'/generated/' + filename`, `name` to non-empty `asset.name` or `filename`, and preserves plain-object `metadata` when present.
  - Returns `[]` when `fileState` or `projectAssets` is missing or invalid.
