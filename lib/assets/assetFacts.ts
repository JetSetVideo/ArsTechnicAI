/**
 * What the app really recorded about each home-library asset (round 10, lane ASSETS): which model made it, whether it
 * was modified after it was generated, its real pixel size / byte size, and the raw lineage evidence (wires,
 * `meta.from`, Expand/Resize `meta.source`, file names). Pure: callers pass the drafts and `generations.json` in.
 *
 * Sources, in order of trust:
 *   1. Workshop drafts (`.ars-data/pipeline-<id>-draft.json` via /api/workspace/load): every version keeps
 *      `meta.model`, `meta.from`, `meta.source`, `parentVariantId`, `meta.width/height`, saved file names.
 *   2. `public/generated/generations.json` (the old one-shot generator): `gen_*` files with model + size.
 *   3. File names written by the app: `nb3-<hash>-<op>-N.png` (Nano Banana 3 runner), `_expanded_WxH`, `_resize_`,
 *      `-flattened`, `imp-<sha16>-<source>` (import copy of <source>).
 * Nothing is guessed beyond these: an asset none of them describes has no model and no recorded edits.
 */
import { PICTURE_EDIT_FAMILY } from '@/lib/pipeline/nodes/editNodes';

export const NB3_MODEL_ID = 'gemini-nano-banana-3';

export interface DraftVariantLike {
  id: string;
  image?: string;
  parentVariantId?: string;
  layers?: unknown[];
  createdAt?: number;
  updatedAt?: number;
  meta?: Record<string, unknown>;
}

export interface DraftNodeLike {
  id: string;
  type?: string;
  title?: string;
  params?: Record<string, unknown>;
  variants?: DraftVariantLike[];
}

export interface DraftLike {
  projectId: string;
  nodes: DraftNodeLike[];
  edges?: { from: string; to: string }[];
}

export interface GenerationEntry {
  id?: string;
  model?: string;
  width?: number;
  height?: number;
  filePath?: string;
  parentIds?: string[];
  childIds?: string[];
}

export type EditState = 'edited' | 'original';

/** One version (or saved file) as the facts know it. */
export interface PictureFact {
  projectId?: string;
  nodeId?: string;
  variantId?: string;
  nodeType?: string;
  model?: string;
  /** Why it counts as modified after generation (absent = untouched original). */
  editedBy?: string;
  width?: number;
  height?: number;
  /** Encoded size of the original picture when it is inline (data URL), in bytes. */
  bytes?: number;
  /** The original picture src (data URL or file URL) — the library only holds a preview. */
  src?: string;
  /** Node/version this one was made from (`meta.from`, `parentVariantId` on another node never happens). */
  from: { nodeId: string; variantId?: string }[];
  /** File names this version was made from (`meta.source`, `meta.flattenedFrom`). */
  sourceNames: string[];
}

export interface AssetFacts {
  /** `${projectId}:${nodeId}` → the node's versions, newest first. */
  nodes: Map<string, PictureFact[]>;
  /** Saved file name (basename) → fact. */
  files: Map<string, PictureFact>;
  /** projectId → wires (from node → to node). */
  edges: Map<string, { from: string; to: string }[]>;
  /** generations.json ids → file basename (for parentIds / childIds). */
  generationFiles: Map<string, string>;
  /** basename → generations.json parents/children (as basenames). */
  generationLinks: Map<string, { parents: string[]; children: string[] }>;
}

export const EMPTY_FACTS: AssetFacts = {
  nodes: new Map(), files: new Map(), edges: new Map(), generationFiles: new Map(), generationLinks: new Map(),
};

const EDIT_NODE_TYPES = new Set<string>([
  ...PICTURE_EDIT_FAMILY, 'image-edit', 'image-expand', 'image-resize', 'retouch', 'inpaint', 'outpaint', 'bg-remove',
]);
const SOURCE_MARKERS = new Set(['drawing-studio', 'file', 'url', 'canvas', 'upload']);
const NB3_EDIT_OPS = new Set(['edit', 'cutout', 'layers', 'upscale', 'relight', 'depth', 'svg', 'camera']);

export function baseName(src: string | undefined): string {
  if (!src || src.startsWith('data:')) return '';
  return decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() || '');
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Bytes of a base64 data URL payload (no decoding). */
export function dataUrlBytes(src: string | undefined): number | undefined {
  if (!src?.startsWith('data:')) return undefined;
  const comma = src.indexOf(',');
  if (comma < 0 || !src.slice(0, comma).includes(';base64')) return undefined;
  const b64 = src.length - comma - 1;
  const pad = src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64 * 3) / 4) - pad);
}

function headBytes(src: string, count: number): Uint8Array | null {
  const comma = src.indexOf(',');
  if (comma < 0 || typeof atob !== 'function') return null;
  const chars = Math.ceil(count / 3) * 4;
  try {
    const bin = atob(src.slice(comma + 1, comma + 1 + chars).replace(/[^A-Za-z0-9+/]/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * Pixel size written in an inline picture's header (PNG IHDR, JPEG SOFn, WebP VP8/VP8L/VP8X, GIF) — read from the
 * first bytes only, no decoding. Undefined when the header is not one of those.
 */
export function imageSizeFromDataUrl(src: string | undefined): { width: number; height: number } | undefined {
  if (!src?.startsWith('data:image/')) return undefined;
  const b = headBytes(src, 64);
  if (!b || b.length < 30) return undefined;
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { width: u32be(16), height: u32be(20) };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { width: u16le(6), height: u16le(8) };
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8 ') return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    return undefined;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    // Walk the segment headers only, decoding a few bytes at each offset: Gemini JPEGs carry >100 KB of APP11
    // (C2PA) before the SOF, so a fixed head window misses it.
    const comma = src.indexOf(',');
    const at = (offset: number, count: number): Uint8Array | null => {
      const start = Math.floor(offset / 3) * 4;
      const skip = offset % 3;
      try {
        // 4-char aligned slice of whole quads = valid base64 on its own.
        const bin = atob(src.slice(comma + 1 + start, comma + 1 + start + Math.ceil((count + skip) / 3) * 4));
        const out = new Uint8Array(Math.max(0, Math.min(count, bin.length - skip)));
        for (let k = 0; k < out.length; k += 1) out[k] = bin.charCodeAt(skip + k);
        return out;
      } catch {
        return null;
      }
    };
    let i = 2;
    for (let guard = 0; guard < 256 && i < 4_000_000; guard += 1) {
      const h = at(i, 9);
      if (!h || h.length < 4) return undefined;
      if (h[0] !== 0xff) return undefined;
      const marker = h[1];
      if (marker === 0xff) { i += 1; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (sof && h.length >= 9) return { width: (h[7] << 8) | h[8], height: (h[5] << 8) | h[6] };
      if (marker === 0xda || marker === 0xd9) return undefined;
      i += 2 + ((h[2] << 8) | h[3]);
    }
  }
  return undefined;
}

/** Model named by an app-written file name (only Nano Banana 3 runner outputs carry one). */
export function modelFromFileName(name: string): string | undefined {
  if (/^nb3-[0-9a-f]{8,}-[a-z]+-\d+\.[a-z0-9]+$/i.test(name)) return NB3_MODEL_ID;
  return undefined;
}

/** Edit marker in an app-written file name or a version label (`_expanded_WxH`, `_resize_`, `flattened`, nb3 edit ops). */
export function editFromFileName(name: string): string | undefined {
  if (!name) return undefined;
  if (/_expanded_\d+x\d+/i.test(name)) return 'Expanded';
  if (/_resize(_|\b)/i.test(name)) return 'Resized';
  if (/flattened/i.test(name)) return 'Flattened layers';
  const nb3 = name.match(/^nb3-[0-9a-f]{8,}-([a-z]+)-\d+/i);
  if (nb3 && NB3_EDIT_OPS.has(nb3[1].toLowerCase())) return `Nano Banana 3 ${nb3[1].toLowerCase()}`;
  return undefined;
}

function variantEdit(node: DraftNodeLike, v: DraftVariantLike): string | undefined {
  const m = v.meta ?? {};
  if (node.type && EDIT_NODE_TYPES.has(node.type)) return node.type === 'image-expand' ? 'Expand / Resize' : `Edit (${node.type})`;
  const op = str(m.nb3);
  if (op && NB3_EDIT_OPS.has(op)) return `Nano Banana 3 ${op}`;
  if (m.source === 'drawing-studio') return 'Drawing Studio';
  if (str(m.flattenedFrom) || v.parentVariantId) return 'Flattened / derived version';
  if (Array.isArray(v.layers) && v.layers.length > 0) return 'Layers over the picture';
  if (m.transform) return 'Transformed';
  return editFromFileName(str(m.name) || baseName(v.image));
}

function fromRefs(raw: unknown): { nodeId: string; variantId?: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { nodeId: string; variantId?: string }[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { nodeId, variantId } = r as Record<string, unknown>;
    if (typeof nodeId === 'string' && nodeId) out.push({ nodeId, variantId: typeof variantId === 'string' ? variantId : undefined });
  }
  return out;
}

/** Build the fact index from Workshop drafts + generations.json. */
export function indexFacts(drafts: DraftLike[], generations: GenerationEntry[] = []): AssetFacts {
  const facts: AssetFacts = {
    nodes: new Map(), files: new Map(), edges: new Map(), generationFiles: new Map(), generationLinks: new Map(),
  };
  for (const g of generations) {
    const name = baseName(g.filePath);
    if (!name) continue;
    if (g.id) facts.generationFiles.set(g.id, name);
    facts.files.set(name, {
      model: str(g.model), width: num(g.width), height: num(g.height), from: [], sourceNames: [],
    });
  }
  for (const g of generations) {
    const name = baseName(g.filePath);
    if (!name) continue;
    const ids = (list?: string[]) => (list ?? []).map((id) => facts.generationFiles.get(id)).filter((x): x is string => !!x);
    const parents = ids(g.parentIds);
    const children = ids(g.childIds);
    if (parents.length || children.length) facts.generationLinks.set(name, { parents, children });
  }
  for (const draft of drafts) {
    facts.edges.set(draft.projectId, (draft.edges ?? []).filter((e) => e && typeof e.from === 'string' && typeof e.to === 'string'));
    for (const node of draft.nodes ?? []) {
      const list: PictureFact[] = [];
      const variants = [...(node.variants ?? [])].sort(
        (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0),
      );
      for (const v of variants) {
        const m = v.meta ?? {};
        const saved = [str(m.name), baseName(str(m.url)), baseName(str(m.outputPath)), baseName(str(m.path)), baseName(v.image)]
          .filter((x): x is string => !!x);
        const fact: PictureFact = {
          projectId: draft.projectId,
          nodeId: node.id,
          variantId: v.id,
          nodeType: node.type,
          model: str(m.model) || saved.map(modelFromFileName).find(Boolean),
          editedBy: variantEdit(node, v),
          width: num(m.width),
          height: num(m.height),
          bytes: num(m.bytes) ?? dataUrlBytes(v.image),
          // Inline pictures are kept as their mime prefix only: the index must not hold megabytes of base64.
          src: v.image?.startsWith('data:') ? v.image.slice(0, Math.max(0, v.image.indexOf(',')) + 1) : v.image,
          from: fromRefs(m.from),
          // `meta.source` = the file Expand/Resize read (a path, a name or a bare stem); `drawing-studio` is a marker.
          sourceNames: [str(m.source)].filter((s): s is string => !!s && !SOURCE_MARKERS.has(s))
            .map((s) => baseName(s.includes('/') ? s : `/${s}`)).filter((x) => !!x),
        };
        const ingest = (m.ingest && typeof m.ingest === 'object' ? m.ingest : {}) as Record<string, unknown>;
        fact.width ??= num(ingest.width);
        fact.height ??= num(ingest.height);
        fact.bytes ??= num(ingest.bytes);
        if (!fact.width || !fact.height) {
          const px = imageSizeFromDataUrl(v.image);
          if (px && px.width > 0 && px.height > 0) { fact.width = px.width; fact.height = px.height; }
        }
        list.push(fact);
        for (const name of new Set(saved)) {
          const prev = facts.files.get(name);
          // generations.json knows the model of gen_* files; a draft version that only imported the file does not.
          facts.files.set(name, prev ? { ...fact, model: fact.model || prev.model, width: fact.width || prev.width, height: fact.height || prev.height } : fact);
        }
      }
      if (list.length) facts.nodes.set(`${draft.projectId}:${node.id}`, list);
    }
  }
  return facts;
}

/** The fields of a home-library asset the facts read (PlacedAsset satisfies it). */
export interface FactAsset {
  id: string;
  name: string;
  path?: string;
  thumbnail?: string;
  createdAt?: number;
  modifiedAt?: number;
  size?: number;
  metadata?: { model?: string; width?: number; height?: number; fileSize?: number; source?: string; mimeType?: string };
}

/** `canvas:<projectId>:<nodeId>` and `/unassigned/<projectId>/<nodeId>` → the node key; else null. */
export function nodeKeyOf(asset: FactAsset): string | null {
  const c = asset.id.match(/^canvas:(.+):([^:]+)$/);
  if (c) return `${c[1]}:${c[2]}`;
  const u = (asset.path || '').match(/^\/unassigned\/([^/]+)\/([^/]+)$/);
  if (u) return `${u[1]}:${u[2]}`;
  return null;
}

/** File basenames the asset is known by (its name, its path, its file-URL thumbnail). */
export function fileNamesOf(asset: FactAsset): string[] {
  const names = [baseName(asset.thumbnail), baseName(asset.path && !asset.path.startsWith('canvas://') ? asset.path : ''), asset.name]
    .filter((x): x is string => !!x && /\.[a-z0-9]{2,5}$/i.test(x));
  return [...new Set(names)];
}

/** The version the card shows: the one whose src is the thumbnail, else the newest. */
export function leadFact(asset: FactAsset, facts: AssetFacts): PictureFact | undefined {
  const key = nodeKeyOf(asset);
  const list = key ? facts.nodes.get(key) : undefined;
  if (list?.length) {
    const thumbName = baseName(asset.thumbnail);
    return list.find((f) => f.src === asset.thumbnail || (thumbName && baseName(f.src) === thumbName)) ?? list[0];
  }
  for (const name of fileNamesOf(asset)) {
    const f = facts.files.get(name);
    if (f) return f;
  }
  return undefined;
}

export interface AssetSummary {
  /** Model id that generated the shown picture, when recorded. */
  model?: string;
  editState: EditState;
  /** Human reason for 'edited'. */
  editedBy?: string;
  width?: number;
  height?: number;
  bytes?: number;
  /** Original picture src (for the real file kind / a file URL to measure). */
  originalSrc?: string;
  /** Workshop node type that holds the picture (image-import, image-expand, character-sheet-gen…). */
  nodeType?: string;
}

/** Model, edit state and size of one asset, from the facts plus its own metadata and name. */
export function summarize(asset: FactAsset, facts: AssetFacts): AssetSummary {
  const lead = leadFact(asset, facts);
  const key = nodeKeyOf(asset);
  const versions = key ? facts.nodes.get(key) ?? [] : [];
  const names = fileNamesOf(asset);
  // A canvas import of a file generations.json describes is that same picture: its model is the file's model.
  const fileFacts = names.map((n) => facts.files.get(n)).filter((f): f is PictureFact => !!f);
  const model = lead?.model || asset.metadata?.model
    || versions.map((f) => f.model).find(Boolean)
    || fileFacts.map((f) => f.model).find(Boolean)
    || names.map(modelFromFileName).find(Boolean);
  const editedBy = lead?.editedBy || names.map(editFromFileName).find(Boolean)
    || editFromFileName(asset.name)
    || (asset.metadata?.source === 'modified' ? 'Modified copy' : undefined);
  return {
    model,
    editState: editedBy ? 'edited' : 'original',
    editedBy,
    width: lead?.width || asset.metadata?.width,
    height: lead?.height || asset.metadata?.height,
    bytes: asset.metadata?.fileSize || asset.size || lead?.bytes,
    originalSrc: lead?.src,
    nodeType: lead?.nodeType,
  };
}

/** Facet counts for the filter chips: models (unknown under ''), edit states. */
export function facetCounts(summaries: AssetSummary[]): { models: Map<string, number>; edit: Record<EditState, number> } {
  const models = new Map<string, number>();
  const edit: Record<EditState, number> = { edited: 0, original: 0 };
  for (const s of summaries) {
    models.set(s.model || '', (models.get(s.model || '') ?? 0) + 1);
    edit[s.editState] += 1;
  }
  return { models, edit };
}
