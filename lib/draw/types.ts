/**
 * Drawing Studio — shared contract (FROZEN for swarm wave D1; parent-owned).
 * Spec and ownership: docs/swarm/draw/CONTRACT.md. New fields must be OPTIONAL; never rename.
 *
 * Coordinates: document pixels, origin top-left. Colours: CSS strings ('#rrggbb', 'rgba(...)').
 * Pixels never live in React/zustand state: they live in canvases held by a SurfaceStore,
 * keyed by layer id. The DrawDoc is plain JSON (serialisable, undoable).
 */

// ───────────────────────────── shared ─────────────────────────────

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten'
  | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light'
  | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

/** Monotone response curve on [0,1]×[0,1]; points sorted by x, first x=0, last x=1. */
export interface Curve { points: [number, number][] }

/** One pointer sample (PointerEvent incl. coalesced events). */
export interface StrokeInput {
  x: number; y: number;
  /** 0..1; mouse reports 0.5 while pressed. */
  pressure: number;
  /** degrees, -90..90 (pen only; 0 otherwise). */
  tiltX: number; tiltY: number;
  /** ms, monotonic (event.timeStamp). */
  t: number;
  pointerType: 'mouse' | 'pen' | 'touch';
}

// ───────────────────────────── brushes ─────────────────────────────

export type BrushCategory =
  | 'pencil' | 'ink' | 'marker' | 'paint' | 'watercolor' | 'airbrush' | 'charcoal'
  | 'texture' | 'comic' | 'calligraphy' | 'pixel' | 'smudge' | 'eraser';

export type GrainId = 'none' | 'paper' | 'canvas' | 'charcoal' | 'noise' | 'halftone' | 'hatch';

/**
 * A brush preset. Every number is tunable in the UI; ranges are normative.
 * Parameter families follow the big painting apps (see docs/swarm/draw/BRUSH_RESEARCH.md):
 * Photoshop Brush Settings, Procreate Brush Studio, Krita brush engines, Clip Studio, MyPaint, Rebelle.
 */
export interface BrushParams {
  id: string;
  name: string;
  category: BrushCategory;
  /** Human note: which famous brush this emulates, e.g. "Procreate · 6B Pencil". */
  inspiredBy?: string;

  // Tip & body
  size: number;          // px diameter, 1..1000
  minSize: number;       // 0..1 fraction of size at zero pressure
  opacity: number;       // 0..1 stroke ceiling (Photoshop "Opacity")
  flow: number;          // 0..1 per-dab alpha (Photoshop "Flow")
  hardness: number;      // 0..1 edge falloff (0 = soft airbrush)
  spacing: number;       // 0.01..2 fraction of diameter between dabs
  tip: {
    shape: 'round' | 'square' | 'flat' | 'texture';
    roundness: number;   // 0.05..1 (ellipse ratio)
    angle: number;       // degrees
    followStroke: boolean; // rotate tip with stroke direction (calligraphy)
  };

  // Dynamics
  dynamics: {
    pressureSize: Curve;
    pressureOpacity: Curve;
    pressureFlow: Curve;
    velocitySize: number;  // -1..1 (negative = faster thins the line)
    tiltAngle: boolean;    // pen tilt drives tip angle
  };
  jitter: {
    size: number; opacity: number; angle: number; roundness: number;
    scatter: number;       // 0..2 × diameter, perpendicular to stroke
    count: number;         // 1..16 dabs per step
    hue: number; saturation: number; brightness: number; // 0..1 colour dynamics
  };
  taper: { start: number; end: number; pressureLinked: boolean }; // 0..1 of stroke length (Procreate taper)
  smoothing: {
    streamline: number;    // 0..1 exponential lag (Procreate StreamLine / CSP stabilisation)
    window: number;        // 0..32 samples averaged
    pullString: boolean;   // "lazy mouse": dab only when the string is taut
  };
  grain: { id: GrainId; scale: number; depth: number; mode: 'moving' | 'texturized' };
  wet: {
    mix: number;           // 0..1 pickup of underlying colour (Krita colour smudge, Rebelle)
    dilution: number;      // 0..1 water: lowers pigment, widens soft edge
    persistence: number;   // 0..1 how long the picked colour lasts
  };
  blend: BlendMode;        // paint mode of the dab onto the layer
  eraser: boolean;
  pixelPerfect: boolean;   // 1-px aliasing, no AA, removes L-corners (Aseprite)
  antialias: boolean;
}

/** A single stamp, produced by the pure stroke planner (testable without a canvas). */
export interface Dab {
  x: number; y: number;
  size: number;            // diameter px
  opacity: number;         // 0..1 final alpha of this dab
  angle: number;           // degrees
  roundness: number;       // 0..1
  color: string;           // css colour after colour dynamics
}

// ───────────────────────────── text ─────────────────────────────

export interface TextStyle {
  fontId: string;          // FONT_CATALOG id
  weight: number;          // 100..900
  italic: boolean;
  underline: boolean;
  strike: boolean;
  size: number;            // px in document space
  color: string;
  letterSpacing: number;   // em
  lineHeight: number;      // multiple of size
  align: 'left' | 'center' | 'right' | 'justify';
  transform: 'none' | 'uppercase' | 'lowercase' | 'capitalize' | 'small-caps';
  stroke: { color: string; width: number } | null;   // outline (comic SFX)
  shadow: { color: string; blur: number; dx: number; dy: number } | null;
  glow: { color: string; blur: number } | null;      // neon
  background: { color: string; padding: number; radius: number } | null;
  /** French typography: narrow no-break space before ; : ! ? » and after «. */
  frenchSpacing: boolean;
}

export interface BalloonStyle {
  shape: 'speech' | 'thought' | 'shout' | 'whisper' | 'caption' | 'none';
  /** Tail tip in document px (null = no tail). */
  tail: Point | null;
  fill: string;
  stroke: string;
  strokeWidth: number;
  padding: number;
}

// ───────────────────────────── layers ─────────────────────────────

export type LayerKind = 'raster' | 'text' | 'group';

export interface LayerOrigin {
  by: 'user' | 'ai' | 'import' | 'cut' | 'copy';
  at: number;
  prompt?: string;
  model?: string;          // "provider/model"
  fromLayerId?: string;
}

interface LayerBase {
  id: string;
  name: string;
  kind: LayerKind;
  /** Group id, or null at the root. */
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  alphaLocked: boolean;    // paint only where pixels already exist
  opacity: number;         // 0..1
  blend: BlendMode;
  /** Clipping mask onto the nearest non-clipped layer below (Photoshop ⌥⌘G). */
  clipToBelow: boolean;
  color?: string;          // organisational colour label
  origin?: LayerOrigin;
  createdAt: number;
  updatedAt: number;
}

/** Editable vector overlay kept on a raster layer so rect/ellipse/arrow stay reshapeable. */
export type VectorShapeForm = 'rectangle' | 'ellipse' | 'arrow';
export interface VectorShape {
  form: VectorShapeForm;
  /** Bounding box in document px. For arrow: (x,y) = start, (x+w,y+h) = end. */
  box: Rect;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface RasterLayer extends LayerBase {
  kind: 'raster';
  /** Offset of the layer surface in the document (surfaces may be smaller than the doc). */
  x: number; y: number;
  width: number; height: number;
  /** Optional: live shape that owns this layer's pixels (re-drawn on edit). */
  vector?: VectorShape;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  text: string;
  /** BCP-47 tag, e.g. 'en', 'fr' — drives hyphenation, quotes, spacing and `lang` on export. */
  lang: string;
  box: Rect;               // wrap box in document px
  style: TextStyle;
  balloon?: BalloonStyle;
}

export interface GroupLayer extends LayerBase {
  kind: 'group';
  collapsed: boolean;
  /** true = children blend straight into what is below (Photoshop "Pass Through"). */
  passThrough: boolean;
}

export type Layer = RasterLayer | TextLayer | GroupLayer;

// ───────────────────────────── selection ─────────────────────────────

export interface Selection {
  kind: 'rect' | 'ellipse' | 'lasso' | 'mask';
  /** rect/ellipse: bbox; lasso: polygon in doc px. */
  bbox: Rect;
  polygon?: Point[];
  feather: number;         // px
  inverted: boolean;
  /** kind 'mask' only: id of a surface in the SurfaceStore holding the alpha mask. */
  maskSurfaceId?: string;
}

// ───────────────────────────── document ─────────────────────────────

export interface DrawDoc {
  v: 1;
  id: string;
  name: string;
  width: number; height: number;
  /** Paper colour; null = transparent. */
  background: string | null;
  /** Bottom → top. Children of a group follow it contiguously, as in a flattened tree. */
  layers: Layer[];
  activeLayerId: string | null;
  selection: Selection | null;
  /** Where the doc came from (home board, a workshop node variant, a project asset). */
  source?: { kind: 'home' | 'node-variant' | 'asset' | 'new'; nodeId?: string; variantId?: string; assetId?: string; projectId?: string };
  createdAt: number;
  updatedAt: number;
}

/** Pixel storage. Implemented in lib/draw/doc/surfaces.ts (lane `layerwright`). */
export interface SurfaceStore {
  get(id: string): HTMLCanvasElement | OffscreenCanvas | undefined;
  ensure(id: string, width: number, height: number): HTMLCanvasElement | OffscreenCanvas;
  delete(id: string): void;
  /** Snapshot a rectangle for undo. */
  read(id: string, rect: Rect): ImageData | null;
  write(id: string, rect: Rect, data: ImageData): void;
  ids(): string[];
}

// ───────────────────────────── AI generation ─────────────────────────────

export type GenMedium = 'image';   // text/sound/video adapters come later; keep the union open

export interface ModelRef {
  provider: 'google-gemini' | 'openai' | 'stability' | 'replicate' | 'fal' | 'custom';
  model: string;
  label?: string;
}

export interface GenTarget {
  /** new-layer: result becomes a new layer above the active one (clipped to the selection if any);
   *  replace-layer: re-generate the given layer's pixels (image-to-image on that layer);
   *  selection-fill: generative fill of the selection on a new layer. */
  mode: 'new-layer' | 'replace-layer' | 'selection-fill';
  layerId?: string;
  selection?: Selection | null;
}

export interface GenRequest {
  prompt: string;
  negativePrompt?: string;
  model: ModelRef;
  target: GenTarget;
  /** PNG data URL of the region the model should see (layer or composite crop). */
  sourcePng?: string;
  /** PNG data URL, white = editable, black = keep (same size as sourcePng). */
  maskPng?: string;
  /** Region of the document the result maps back to. */
  region: Rect;
  strength?: number;       // 0..1 how far from the source (img2img)
  seed?: number;
}

export interface GenResult {
  dataUrl: string;
  model: string;
  /** true when the provider could not honour the mask and the client masked the result itself. */
  clientMasked?: boolean;
  meta?: Record<string, unknown>;
}

export interface GenAdapter {
  id: string;
  label: string;
  provider: ModelRef['provider'];
  supports: { textToImage: boolean; edit: boolean; inpaint: boolean };
  /** Reads the user's key from settings; never returns the key itself. */
  keyStatus(): 'set' | 'missing';
  run(req: GenRequest, signal?: AbortSignal): Promise<GenResult>;
}
