// ─────────────────────────────────────────────────────────────────────────────
// Workshop Pipeline — type system
//
// The workshop is a horizontal × vertical creation engine:
//   • Horizontality — pipeline stages flow left→right (moodboard → … → export)
//   • Verticality   — every node stacks alternatives/variants above one another
// Every stage supports: generate / import / tune manually / regenerate part /
// branch alternatives, so the whole pipeline stays tunable end-to-end.
// ─────────────────────────────────────────────────────────────────────────────

/** Pipeline stages, ordered left → right on the workshop flow. */
export type PipelineStageId =
  | 'concept'      // Moodboard, references, palettes, style DNA
  | 'script'       // Logline, treatment, screenplay, dialogue
  | 'world'        // Characters, locations, props, wardrobe
  | 'storyboard'   // Shot list, storyboard frames, animatic
  | 'visual'       // Key images: generation + AI editing
  | 'motion'       // Image→video, camera moves, interpolation
  | 'audio'        // Dialogue TTS, music, SFX, mix
  | 'assembly'     // Montage, cuts, transitions, subtitles, overlays
  | 'delivery';    // Format profiles, transcode, thumbnail, publish

/** Data types flowing between node ports. */
export type PipelinePortType =
  | 'image' | 'image-set' | 'video' | 'audio' | 'text' | 'script'
  | 'shotlist' | 'storyboard' | 'character' | 'location' | 'palette'
  | 'style' | 'mask' | 'subtitle' | 'timeline' | 'format' | 'data' | 'any'
  /** W10: 3D model files (.glb .gltf .obj …) — Import kind '3d', legacy model3d-import, Key Visual props. */
  | '3d'
  /** R13: Film input — takes 'image', 'image-set' and 'video' wires (portsCompatible), nothing else. */
  | 'media';

/**
 * W10: a port whose TYPE (and optionally label) follows one of the node's params. The port id never changes,
 * so wires survive; `retypeNode` re-checks them. Resolve with `nodePorts(node)` (lib/pipeline/nodePorts.ts).
 */
export interface PortTypeFrom {
  /** Param id read from `node.params` (e.g. 'kind' on Import, 'mode' on Generate). */
  param: string;
  /** Param value → port type. */
  map: Record<string, PipelinePortType>;
  /** Type when the param is unset or not in `map` (an empty Import → 'data'). */
  fallback: PipelinePortType;
  /** Param value → port label (optional; the def label otherwise). */
  labels?: Record<string, string>;
}

export interface PipelinePort {
  id: string;
  label: string;
  /** Static type. When `typeFrom` is set this is the type used before any params exist (type-level menus). */
  type: PipelinePortType;
  /** Inputs may accept several upstream edges (e.g. montage takes N clips). */
  multi?: boolean;
  optional?: boolean;
  /** W10: type resolved from a param — read ports through nodePorts(node), never def.inputs/outputs. */
  typeFrom?: PortTypeFrom;
}

/**
 * W10: extra INPUT ports built from a string-list param (Prompt `{variables}` → one text port each).
 * Each name `n` in `node.params[param]` adds `{ id: idPrefix + n, label: n, type, optional: true }` after the def inputs.
 */
export interface ParamPorts {
  param: string;
  idPrefix: string;
  type: PipelinePortType;
}

/** Widget used by the inspector to edit one parameter. */
export type ParamWidget =
  | 'text' | 'textarea' | 'number' | 'slider' | 'select' | 'multiselect'
  | 'toggle' | 'color' | 'seed' | 'aspect' | 'duration' | 'file' | 'tags'
  /** Expand Image: drag/resize the original inside the output canvas (value: { x, y, scale }). */
  | 'placement'
  /** Expand Image: file/folder paths, one per line, with native pickers (value: string). */
  | 'paths'
  /** Light Room: the rig (LightSource[], lib/lightroom/lights.ts) — edited by LightRoomPanel. */
  | 'lights';

export interface ParamOption {
  value: string;
  label: string;
  /** Options sharing a group render under one heading (<optgroup>). */
  group?: string;
}

export interface ParamDef {
  id: string;
  label: string;
  widget: ParamWidget;
  /** Group heading inside the inspector (e.g. "Camera", "Lighting"). */
  section?: string;
  default?: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: ParamOption[];
  placeholder?: string;
  help?: string;
  /** Included in the generation prompt sent to the model. */
  promptable?: boolean;
  /** Show the field only while another param has one of these values. */
  visibleWhen?: { param: string; in: unknown[] };
}

/** How a node produces its output. */
export type NodeExecution =
  | 'banana-image'      // Google banana2 (Gemini image) generation
  | 'banana-image-edit' // banana2 edit: input image(s) + instruction → image
  | 'banana-text'       // Gemini text generation (script, shot list, dialogue…)
  | 'expand'            // Outpaint local pictures to a new size, saved beside them (lib/expand)
  | 'local'             // Client-side processing (transform, palette extract…)
  | 'import'            // User supplies the data (file / paste / pick)
  | 'compose'           // Aggregates upstream results (montage, mix, export)
  | 'manual'            // Pure authored data (profiles, notes, settings)
  | 'nb3'               // Nano Banana 3 Interactions op, run by a registered runner (W7)
  /** W10: hand-authored by the user in its panel (Prompt, Sketch, Annotate). Run / Run all never touch it:
   *  no version, no runner call, no cost. Its versions come only from the panel (addVariant). */
  | 'author';

export interface PipelineNodeDef {
  type: string;
  stage: PipelineStageId;
  title: string;
  subtitle: string;
  icon: string;               // lucide icon name key (mapped in UI)
  execution: NodeExecution;
  inputs: PipelinePort[];
  outputs: PipelinePort[];
  params: ParamDef[];
  /** Builds the model prompt from params + upstream context. */
  promptTemplate?: string;
  tags?: string[];
  /** W10: kept so old projects load, but hidden from Add node, the wheel and link candidates (old import nodes). */
  legacy?: boolean;
  /** W10: extra text input ports built from a string-list param (see ParamPorts). */
  paramPorts?: ParamPorts;
  /**
   * W10: the node only writes a PLAN (no media is processed). The card shows this note; Run refuses without a
   * wired input and otherwise stores the plan as a text version. e.g. "Plan only — no video processed".
   */
  specOnly?: string;
  /** R13: default card width (scene px) for new cards of this type (Film: wide enough for a band). */
  defaultWidth?: number;
  /** R13: default card height (scene px) for new cards of this type (Film: header + viewer + band). */
  defaultHeight?: number;
  /** R15 (PT-1): optional unwired input ports fold into one '+N' slot that unrolls on card hover / focus. */
  collapsePorts?: boolean;
}

export interface PipelineStageDef {
  id: PipelineStageId;
  title: string;
  tagline: string;
  color: string;              // accent for lane, nodes, edges
  icon: string;
  order: number;
}

// ── Instances ────────────────────────────────────────────────────────────────

export type NodeStatus = 'idle' | 'queued' | 'running' | 'done' | 'error';

// ── Layers (Photoshop-inspired, non-destructive) ─────────────────────────────

export type BlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten'
  | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light'
  | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';

export type LayerKind =
  | 'image'       // collage: imported/pasted picture layer
  | 'shape'       // vector form: rectangle, ellipse, line, arrow
  | 'text'        // typographic layer
  | 'mask'        // AI region directive: include (edit here) / exclude (protect)
  | 'adjustment'  // non-destructive filter (blur, saturation, contrast…)
  | 'draw'        // freehand ink over the picture
  | 'group';      // folder of layers, sent together to the next generator

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  color: string;
  /** Stroke width as a fraction of the picture width. */
  size: number;
  points: DrawPoint[];
}

export type ShapeKind = 'rectangle' | 'ellipse' | 'line' | 'arrow';
export type MaskMode = 'include' | 'exclude';

/**
 * W10 Annotate region metadata, carried by an AssetLayer of kind 'mask' (its `prompt` = the instruction, its
 * x/y/w/h or strokes = the area). `kind`: change here / keep exactly / move-scale into `target`.
 */
export interface AnnotateRegion {
  /** 1-based badge number shown on the picture and in the list ("1 · make him smaller"). */
  n: number;
  kind: 'change' | 'keep' | 'move';
  /** 0..1, how strongly the change applies (default 1). */
  strength?: number;
  /** Shape the user drew the region with. */
  shape?: 'box' | 'lasso' | 'brush';
  /** kind 'move': the target box (0..1 picture coordinates). */
  target?: { x: number; y: number; w: number; h: number };
}

/**
 * A non-destructive layer attached to a generated image variant.
 * Geometry is normalized 0..1 relative to the image so layers survive
 * any resolution change or re-generation.
 */
export interface AssetLayer {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number;            // 0..1
  blendMode: BlendMode;
  x: number;                  // 0..1 (left)
  y: number;                  // 0..1 (top)
  w: number;                  // 0..1 (width)
  h: number;                  // 0..1 (height)
  rotation?: number;          // degrees
  /** Group this layer belongs to. */
  parentId?: string;
  /** Groups only: hide the children in the list. Pixels stay until the group is hidden. */
  collapsed?: boolean;
  /** Freehand ink, in picture coordinates (0..1). */
  strokes?: DrawStroke[];
  // shape
  shape?: ShapeKind;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;       // px at 1024 reference size
  // text
  text?: string;
  fontSize?: number;          // fraction of image height (0..1)
  fontFamily?: string;
  color?: string;
  // image / collage
  image?: string;             // dataURL
  // mask
  maskMode?: MaskMode;
  /** Region instruction sent to banana2 (e.g. "replace the sky with aurora"). */
  prompt?: string;
  /** W10 Annotate: a numbered region (on a `mask` layer). Notes never become pixels. */
  region?: AnnotateRegion;
  // adjustment
  filter?: string;            // CSS/canvas filter, e.g. 'blur(4px) saturate(1.4)'
  createdAt: number;
  updatedAt: number;
}

/** One alternative result of a node — variants stack vertically as a 3D deck. */
export interface NodeVariant {
  id: string;
  label: string;
  createdAt: number;
  updatedAt?: number;
  /** Monotonic version number within the node (v1, v2…). */
  version?: number;
  /** Variant this one was flattened/derived from. */
  parentVariantId?: string;
  /** Prompt/params snapshot that produced this variant. */
  paramsSnapshot?: Record<string, unknown>;
  seed?: number;
  /** Result payload: dataUrl for images/video poster, text for scripts… */
  image?: string;
  text?: string;
  meta?: Record<string, unknown>;
  pinned?: boolean;
  /** Non-destructive layer stack over the image (topmost last). */
  layers?: AssetLayer[];
}

export interface PipelineNode {
  id: string;
  type: string;               // key into the catalog
  stage: PipelineStageId;
  title: string;              // user-renamable
  /**
   * Manual position override. Every node starts in its stage lane (slot
   * below), but once the user drags it, it keeps whatever x/y they dropped
   * it at rather than snapping back into a lane/slot — the same "put it
   * anywhere" freedom the old freeform Canvas gave, now on the same node
   * graph instead of a second, incompatible editor.
   */
  x?: number;
  y?: number;
  /** Custom user-resized dimensions (scene px); omitted uses default card size. */
  width?: number;
  height?: number;
  /** R15.2 SP-2: the free size before 'fit to content' (the header icon toggles back to it). */
  sizeBeforeFit?: { width?: number; height?: number };
  /** R17 GX-4: the card is folded to its header (top-left icon). Distinct from legacy `collapsed` (never used, may be set in old drafts). */
  cardFolded?: boolean;
  /** Order inside its stage lane (vertical slot); irrelevant once `x`/`y` are set. */
  slot: number;
  /**
   * `false` leaves the node on the open canvas. It does not open or join a
   * stage lane until it is dragged into one. Omitted means it belongs to `stage`.
   */
  inLane?: boolean;
  params: Record<string, unknown>;
  status: NodeStatus;
  error?: string;
  progress?: number;
  variants: NodeVariant[];
  activeVariantId?: string;
  /** Collapsed nodes render as compact chips inside their group. */
  collapsed?: boolean;
  /** Deck fanned open showing all variants. */
  deckOpen?: boolean;
  /**
   * What the output port sends: the front version (default) or EVERY pictured version — then a
   * downstream AI node runs once per picture (batch), one new version each.
   */
  outputAll?: boolean;
  /**
   * R19 FIX integrate (P-CUT-1): a Cut card's saved pieces past its 256 kept versions (compact copies, newest first).
   * `carriedVariants` (lib/cut/pieceList.ts) hands them on with the kept versions.
   */
  pieceList?: NodeVariant[];
  /** Workflow plate this node was dropped in. Nodes that share an id draw one colored group. */
  clusterId?: string;
  /** Name painted on that plate, such as "Remove background". */
  clusterTitle?: string;
  /** Lucide name for the mark in that plate's header. */
  clusterIcon?: string;
  /** Shared plate. Resizing the border writes the same frame onto every member. */
  clusterFrame?: { x: number; y: number; w: number; h: number };
  /** Closed workflow plate. The cards fold under the header, the same way a stage group does. */
  clusterCollapsed?: boolean;
  /** How the plate arranges its direct children: free (default), row, column or grid. */
  clusterLayout?: GroupLayout;
  /** Innermost group's border ports expanded (see GroupInfo.portsOpen). */
  clusterPortsOpen?: boolean;
  /**
   * Groups ABOVE `clusterId`, outermost first (subgroups). Every member of a subgroup carries the
   * same copy of its ancestors' plates, so nesting needs no separate group table.
   */
  clusterParents?: GroupInfo[];
}

export type GroupLayout = 'free' | 'row' | 'column' | 'grid';

/** One plate in a node's group chain (the innermost one lives in the cluster* fields). */
export interface GroupInfo {
  id: string;
  title?: string;
  icon?: string;
  frame?: { x: number; y: number; w: number; h: number };
  collapsed?: boolean;
  layout?: GroupLayout;
  /** Border port widgets expanded (one per inner port) or retracted (one bundle per side). */
  portsOpen?: boolean;
}

export interface PipelineEdge {
  id: string;
  from: string;               // node id
  fromPort: string;
  to: string;                 // node id
  toPort: string;
  type: PipelinePortType;
}

/** Auto-formed group: one per stage that has nodes; splits/merges automatically. */
export interface PipelineGroup {
  id: string;
  stage: PipelineStageId;
  nodeIds: string[];
  collapsed?: boolean;
}

export interface PipelineViewport {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Legacy film-strip entry (pre-R13 drafts): migrated into a Film node on load (lib/film/migrate.ts).
 * Was: a picture version placed in the video
 * timeline order, with its screen duration and outgoing transition.
 */
export interface SceneRef {
  id: string;
  nodeId: string;
  variantId: string;
  label: string;
  duration: number;           // seconds on screen
  transition: string;         // transition to the NEXT scene (cut, dissolve…)
  note?: string;              // director's note for this beat
}

/** A saved parameter preset for a node type — reproducible prompt recipes. */
export interface ParamTemplate {
  name: string;
  nodeType: string;
  params: Record<string, unknown>;
  createdAt: number;
}

export interface BananaRequest {
  kind: 'text' | 'image' | 'image-edit';
  prompt: string;
  system?: string;
  images?: string[];          // dataURLs for edit / reference
  aspectRatio?: string;
  /** W7 D13: Gemini output quality '1K' | '2K' | '4K' (imageConfig.imageSize). */
  imageSize?: string;
  model?: string;
  temperature?: number;
  /** R14 CORE: negative channel (Style DNA "Always avoid") — the route appends it as an "Avoid:" part, never mixed into `prompt`. */
  negative?: string;
  apiKey: string;
}

export interface BananaResponse {
  text?: string;
  dataUrl?: string;
  model?: string;
  /** What the route actually sent (absent when the model refused it). */
  imageSize?: string;
  aspectRatio?: string;
  error?: string;
}
