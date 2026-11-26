# Drawing Studio — contract (frozen for wave D1)

Types: `lib/draw/types.ts` (parent-owned, frozen; new fields optional only). Tokens: `styles/glass-neon.css` (names frozen).
Every lane codes against the **exact signatures below**. A lane that needs a signature changed writes the request on its
board under `## Requests @PARENT` and keeps going with the frozen one.

## The user's ask (decoded)
1. Brushes inspired by famous software, with **many more tunable parameters** and a library of presets.
2. A **layer system** in the Drawing widget to organise work (groups, order, visibility, lock, opacity, blend, clipping…).
3. **Text** in different styles, sizes, colours, typefaces… — **many languages, at least English and French** (accents,
   « guillemets », French spacing), and comic lettering (balloons, captions, SFX).
4. **Generate with AI directly onto a layer or part of it** (selection), with any model the user adds.
5. **Cut pieces into independent layers** and **prompt on them to change them**.

Where it lives: one component, `components/draw/DrawingStudio.tsx`, used by (a) the home **Draw** board
(`components/layout/DashboardLayout.tsx` ~L218-275, L880-917) and (b) the workshop **layer editor**
(`components/workshop/LayerEditorModal.tsx`) via an "Open in Drawing Studio" action. The parent wires both after the wave.

## Module signatures

### `brush` — lane `brushsmith`
```ts
// lib/draw/brush/curves.ts
export const LINEAR: Curve;
export function evalCurve(c: Curve, x: number): number;            // monotone cubic, clamps to [0,1]
// lib/draw/brush/planner.ts   (PURE — no DOM)
export interface StrokePlanner { push(p: StrokeInput): Dab[]; end(): Dab[] }
export function createStrokePlanner(params: BrushParams, opts: { seed: number; color: string }): StrokePlanner;
// lib/draw/brush/rasterize.ts (canvas)
export interface BrushRenderer { stamp(dabs: Dab[]): Rect | null /* dirty rect, layer px */ }
export function createBrushRenderer(target: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, params: BrushParams, opts: {
  alphaLock: boolean;
  clip?: CanvasImageSource | null;      // selection mask in LAYER space (white = paint)
  sampleUnder?: (x: number, y: number, radius: number) => [number, number, number, number]; // for wet mix / smudge
}): BrushRenderer;
// lib/draw/brush/presets.ts
export const BRUSH_PRESETS: BrushParams[];                          // ≥ 20, every category covered
export const DEFAULT_BRUSH_ID: string;
export function cloneBrush(b: BrushParams, patch?: Partial<BrushParams>): BrushParams;
export interface BrushParamSpec { path: string /* 'jitter.scatter' */; label: { en: string; fr: string }; group: 'tip' | 'dynamics' | 'jitter' | 'taper' | 'smoothing' | 'grain' | 'wet' | 'render';
  kind: 'range' | 'toggle' | 'select' | 'curve'; min?: number; max?: number; step?: number; options?: { value: string; label: { en: string; fr: string } }[]; help: { en: string; fr: string } }
export const BRUSH_PARAM_SPECS: BrushParamSpec[];                   // the UI generates the brush panel from this
export function getParam(b: BrushParams, path: string): unknown;
export function setParam(b: BrushParams, path: string, value: unknown): BrushParams; // immutable
```

### `doc` — lane `layerwright`
```ts
// lib/draw/doc/doc.ts  (PURE)
export function createDoc(o: { width: number; height: number; name?: string; background?: string | null; source?: DrawDoc['source'] }): DrawDoc; // one empty raster layer, active
export function addLayer<K extends LayerKind>(doc: DrawDoc, kind: K, patch?: Partial<Extract<Layer, { kind: K }>>, at?: { above?: string; into?: string }): { doc: DrawDoc; layer: Extract<Layer, { kind: K }> };
export function updateLayer(doc: DrawDoc, id: string, patch: Partial<Layer>): DrawDoc;
export function removeLayers(doc: DrawDoc, ids: string[]): DrawDoc;            // a group removes its subtree
export function moveLayer(doc: DrawDoc, id: string, to: { above?: string; below?: string; into?: string; toTop?: boolean }): DrawDoc;
export function groupLayers(doc: DrawDoc, ids: string[], name?: string): { doc: DrawDoc; group: GroupLayer };
export function ungroup(doc: DrawDoc, groupId: string): DrawDoc;
export function duplicateLayer(doc: DrawDoc, id: string): { doc: DrawDoc; layer: Layer; idMap: Record<string, string> }; // surfaces copied by caller via idMap
export function setActive(doc: DrawDoc, id: string | null): DrawDoc;
export function childrenOf(doc: DrawDoc, groupId: string | null): Layer[];
export function isEffectivelyVisible(doc: DrawDoc, id: string): boolean;      // hidden ancestor hides
export function isEffectivelyLocked(doc: DrawDoc, id: string): boolean;
export function depthOf(doc: DrawDoc, id: string): number;
// lib/draw/doc/surfaces.ts
export function createSurfaceStore(): SurfaceStore;
// lib/draw/doc/composite.ts
export type TextRenderer = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, layer: TextLayer) => void;
export function renderDoc(doc: DrawDoc, surfaces: SurfaceStore, ctx: CanvasRenderingContext2D, o: { text: TextRenderer; scale?: number; region?: Rect; only?: string[]; exclude?: string[]; background?: boolean }): void;
export function flattenToPng(doc: DrawDoc, surfaces: SurfaceStore, o: { text: TextRenderer; region?: Rect; only?: string[] }): Promise<string>;
export function mergeDown(doc: DrawDoc, surfaces: SurfaceStore, id: string, text: TextRenderer): DrawDoc;
export function rasterizeLayer(doc: DrawDoc, surfaces: SurfaceStore, id: string, text: TextRenderer): DrawDoc; // text → raster
export function layerThumbnail(doc: DrawDoc, surfaces: SurfaceStore, id: string, size: number, text: TextRenderer): string; // data URL
// lib/draw/doc/history.ts
export interface PixelPatch { id: string; rect: Rect; before: ImageData; after: ImageData }
export interface History { push(e: { label: string; before: DrawDoc; after: DrawDoc; pixels?: PixelPatch[] }): void;
  undo(surfaces: SurfaceStore): DrawDoc | null; redo(surfaces: SurfaceStore): DrawDoc | null;
  canUndo(): boolean; canRedo(): boolean; labels(): { undo: string[]; redo: string[] }; bytes(): number }
export function createHistory(o?: { maxBytes?: number /* default 256 MB */; maxSteps?: number /* default 200 */ }): History;
// lib/draw/doc/selection.ts
export function selectionBBox(sel: Selection): Rect;
export function pointInSelection(sel: Selection, p: Point): boolean;   // PURE (polygon even-odd, ellipse, rect, inverted)
export function selectionMask(sel: Selection, width: number, height: number, surfaces?: SurfaceStore): HTMLCanvasElement | OffscreenCanvas; // white = selected, feathered
export function cutToNewLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string, sel: Selection): { doc: DrawDoc; layerId: string; pixels: PixelPatch[] };  // Photoshop "Layer via Cut" ⇧⌘J
export function copyToNewLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string, sel: Selection): { doc: DrawDoc; layerId: string };                       // "Layer via Copy" ⌘J
export function selectionFromLayerAlpha(doc: DrawDoc, surfaces: SurfaceStore, layerId: string): Selection; // ⌘-click thumbnail
export function trimLayer(doc: DrawDoc, surfaces: SurfaceStore, layerId: string): DrawDoc; // shrink surface to content bbox
// lib/draw/doc/persist.ts  (IndexedDB 'ars-draw', store 'docs'; layer pixels as PNG blobs)
export function saveDoc(doc: DrawDoc, surfaces: SurfaceStore): Promise<void>;
export function loadDoc(id: string): Promise<{ doc: DrawDoc; surfaces: SurfaceStore } | null>;
export function listDocs(): Promise<{ id: string; name: string; updatedAt: number; source?: DrawDoc['source'] }[]>;
export function importImageAsLayer(doc: DrawDoc, surfaces: SurfaceStore, src: string, o?: { name?: string; fit?: 'contain' | 'cover' | 'none'; above?: string }): Promise<{ doc: DrawDoc; layerId: string }>;
```

### `text` — lane `typesetter`
```ts
// lib/draw/text/fonts.ts
export interface FontEntry { id: string; label: string; stack: string; category: 'sans' | 'serif' | 'mono' | 'display' | 'script' | 'handwriting' | 'comic';
  weights: number[]; italic: boolean; scripts: ('latin' | 'latin-ext' | 'greek' | 'cyrillic' | 'arabic' | 'hebrew' | 'cjk' | 'devanagari')[] }
export const FONT_CATALOG: FontEntry[];                             // ≥ 16, system fonts only (no network), each with a safe fallback stack
export function fontShorthand(style: TextStyle, scale?: number): string;   // canvas ctx.font
export function isFontAvailable(id: string): boolean;               // document.fonts.check, false on server
// lib/draw/text/layout.ts  (PURE)
export interface LaidLine { text: string; width: number; x: number; y: number }
export function prepareText(text: string, style: TextStyle, lang: string): string;   // transform, French spacing, smart quotes
export function layoutText(text: string, style: TextStyle, maxWidth: number, measure: (s: string) => number, lang: string): { lines: LaidLine[]; width: number; height: number };
export function smartQuotes(text: string, lang: string): string;    // fr: « … » with NNBSP; en: “ … ” ’
// lib/draw/text/balloon.ts (PURE path maths)
export function balloonPath(box: Rect, b: BalloonStyle): string;     // SVG path data, usable by Path2D
// lib/draw/text/render.ts
export const renderTextLayer: TextRenderer;                          // the TextRenderer every other module receives
export function measureTextLayer(layer: TextLayer): Rect;            // box that tightly fits the laid-out text (+ balloon)
// lib/draw/text/presets.ts
export const DEFAULT_TEXT_STYLE: TextStyle;
export const TEXT_PRESETS: { id: string; label: { en: string; fr: string }; style: Partial<TextStyle>; balloon?: BalloonStyle }[]; // dialogue, thought, shout, whisper, caption, SFX, title neon, subtitle, handwritten note
export const SPECIAL_CHARS: Record<'fr' | 'en' | 'punct', string[]>; // é è ê ë à â ç î ï ô û ù ü ÿ œ æ É À Ç Œ « » ’ … — – € etc.
```

### `ai` — lane `genfill`
```ts
// lib/draw/ai/adapters.ts
export function listAdapters(): GenAdapter[];
export function getAdapter(id: string): GenAdapter | undefined;
export interface CustomModelConfig { id: string; label: string; kind: 'openai-compatible-images'; baseUrl: string; model: string; supportsMask: boolean }
export function listCustomModels(): CustomModelConfig[]; export function saveCustomModel(c: CustomModelConfig): void; export function removeCustomModel(id: string): void; // localStorage 'ars-draw-models' (never the key)
// lib/draw/ai/region.ts
export function prepareRegion(doc: DrawDoc, surfaces: SurfaceStore, target: GenTarget, o: { text: TextRenderer; maxSide?: number; padding?: number; context?: 'layer' | 'composite' }): Promise<{ sourcePng: string; maskPng?: string; region: Rect }>;
// lib/draw/ai/place.ts
export function placeResult(doc: DrawDoc, surfaces: SurfaceStore, req: GenRequest, result: GenResult): Promise<{ doc: DrawDoc; layerId: string; pixels?: PixelPatch[] }>;
// lib/draw/ai/run.ts
export function generateOnto(doc: DrawDoc, surfaces: SurfaceStore, o: { prompt: string; negativePrompt?: string; adapterId: string; model?: string; target: GenTarget; strength?: number; context?: 'layer' | 'composite'; text: TextRenderer; signal?: AbortSignal }): Promise<{ doc: DrawDoc; layerId: string; result: GenResult }>;
```
Server routes this lane may add: `pages/api/draw/edit.ts` (forwards an image edit to the chosen provider using the key sent in
the `x-ars-model-key` header; never logs or stores it; 413 over 8 MB; rejects non-local callers without a principal like
`pages/api/telemetry/logs.ts`). The existing `/api/generate` **without a key writes placeholder files into `public/generated`**
(the cause of foreign files in new projects) — do not call it.

### `ui` — lane `studio`
```ts
// components/draw/DrawingStudio.tsx
export interface DrawingStudioProps {
  open: boolean;
  initial?: { docId?: string; backgroundImage?: string; width?: number; height?: number; name?: string; source?: DrawDoc['source'] };
  onClose(): void;
  onApply?(out: { png: string; doc: DrawDoc }): void;   // "Apply" (workshop) / "Add to results" (home)
  applyLabel?: string;
}
export const DrawingStudio: React.FC<DrawingStudioProps>;
// lib/draw/i18n.ts
export type DrawLocale = 'en' | 'fr';
export function detectDrawLocale(): DrawLocale;          // settings → navigator.language → 'en'
export function t(key: string, locale: DrawLocale, vars?: Record<string, string | number>): string;
```
Dev page: `pages/dev/draw.tsx` opens the studio full-screen (`?w=1600&h=1000`, `?locale=fr`, `?bg=<url>`).

## Rules every module follows
- Pure modules import nothing from React, the DOM or stores. Canvas modules accept `HTMLCanvasElement | OffscreenCanvas`.
- Immutability: every `doc` op returns a new `DrawDoc` (structural sharing), never mutates. `updatedAt` bumps.
- Ids: `crypto.randomUUID()` with a fallback.
- Undo: every user-visible change is one history entry with a human label (en) — "Brush stroke", "Layer via Cut", "AI fill: <prompt…>".
- Telemetry (optional but preferred): call `w5h.track` from `lib/telemetry/w5h.ts` for tool changes, AI requests (never the key, never pixels), errors.
- No network except the ai lane's adapters. No paid call in tests or self-tests: mock `fetch`. No provider key exists in `.env.local`.
