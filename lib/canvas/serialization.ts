import type {
  CanvasAnchor,
  CanvasConnection,
  CanvasGroup,
  CanvasItem,
} from '@/types';

/** Wire/persistence shape of one canvas item (uppercase `type`, `dataUrl`, `nodeData`). */
export interface SerializedCanvasItem {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scale: number;
  zIndex: number;
  visible: boolean;
  locked: boolean;
  name: string;
  dataUrl: string | null;
  prompt: string | null;
  assetId: string | null;
  promptId: string | null;
  lineageId: string | null;
  parentAssetId: string | null;
  parentItemId: string | null;
  layerRole: CanvasItem['layerRole'] | null;
  layerOffset: CanvasItem['layerOffset'] | null;
  etiquettePosition: CanvasItem['etiquettePosition'] | null;
  connectionIds: string[];
  timelineRole: CanvasItem['timelineRole'] | null;
  sceneId: string | null;
  stackOrder: number | null;
  overlayKind: CanvasItem['overlayKind'] | null;
  groupId: string | null;
  groupOrbit: boolean | null;
  version: string | null;
  nodeData: unknown;
  mediaMeta: CanvasItem['mediaMeta'] | null;
  createdAt: number;
  updatedAt: number | null;
}

/** Groups / connections / anchors blob saved beside items. */
export interface SerializedCanvasGraph {
  groups: CanvasGroup[];
  connections: CanvasConnection[];
  anchors: CanvasAnchor[];
}

/** Result of defensive deserialize — identity fields optional until the store assigns them. */
export type DeserializedCanvasItem = Omit<CanvasItem, 'id' | 'createdAt' | 'zIndex'> & {
  id?: string;
  createdAt?: number;
  zIndex?: number;
};

function cloneJsonSafe(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry) => {
        const cloned = cloneJsonSafe(entry, seen);
        return cloned === undefined ? null : cloned;
      });
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cloned = cloneJsonSafe(v, seen);
      if (cloned !== undefined) out[k] = cloned;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function finiteNum(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function optFiniteNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function optStr(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

const CANVAS_ITEM_TYPES = [
  'image',
  'generated',
  'placeholder',
  'video',
  'audio',
  'text',
  'template',
  'shape',
  'drawing',
] as const;

function normalizeItemType(value: unknown): CanvasItem['type'] {
  const typeRaw = String(value ?? 'image').toLowerCase();
  return CANVAS_ITEM_TYPES.includes(typeRaw as (typeof CANVAS_ITEM_TYPES)[number])
    ? (typeRaw as CanvasItem['type'])
    : 'image';
}

function extractGenerationMeta(src: Record<string, unknown>): CanvasItem['generationMeta'] {
  const restoredMeta = isPlainObject(src.generationMeta)
    ? src.generationMeta
    : isPlainObject(src.nodeData)
      ? src.nodeData
      : undefined;
  return restoredMeta as CanvasItem['generationMeta'];
}

function stringIdArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

function optPlainObjectAs<T>(value: unknown): T | undefined {
  return isPlainObject(value) ? (value as unknown as T) : undefined;
}

function optStrAs<T extends string>(value: unknown): T | undefined {
  return (optStr(value) as T | undefined) ?? undefined;
}

/** Persist a runtime canvas item; `generationMeta` becomes JSON-safe `nodeData`. */
export function serializeCanvasItem(item: CanvasItem): SerializedCanvasItem {
  let nodeData: unknown = null;
  if (item.generationMeta) {
    try {
      nodeData = JSON.parse(JSON.stringify(item.generationMeta));
    } catch {
      nodeData = cloneJsonSafe(item.generationMeta) ?? null;
    }
  }
  return {
    id: item.id,
    type: item.type.toUpperCase(),
    x: item.x,
    y: item.y,
    width: item.width,
    height: item.height,
    rotation: item.rotation,
    scale: item.scale,
    zIndex: item.zIndex,
    visible: item.visible,
    locked: item.locked,
    name: item.name,
    dataUrl: item.src ?? null,
    prompt: item.prompt ?? null,
    assetId: item.assetId ?? null,
    promptId: item.promptId ?? null,
    lineageId: item.lineageId ?? null,
    parentAssetId: item.parentAssetId ?? null,
    parentItemId: item.parentItemId ?? null,
    layerRole: item.layerRole ?? null,
    layerOffset: item.layerOffset ?? null,
    etiquettePosition: item.etiquettePosition ?? null,
    connectionIds: item.connectionIds ?? [],
    timelineRole: item.timelineRole ?? null,
    sceneId: item.sceneId ?? null,
    stackOrder: item.stackOrder ?? null,
    overlayKind: item.overlayKind ?? null,
    groupId: item.groupId ?? null,
    groupOrbit: item.groupOrbit ?? null,
    version: item.version ?? null,
    nodeData,
    mediaMeta: item.mediaMeta ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt ?? null,
  };
}

/**
 * Coerce unknown persisted JSON into a canvas item patch.
 * Non-objects become an empty record; invalid `type` falls back to `'image'`.
 */
export function deserializeCanvasItem(raw: unknown): DeserializedCanvasItem {
  const src = isPlainObject(raw) ? raw : {};

  return {
    id: optStr(src.id),
    assetId: optStr(src.assetId),
    type: normalizeItemType(src.type),
    x: finiteNum(src.x, 0),
    y: finiteNum(src.y, 0),
    width: finiteNum(src.width, 512),
    height: finiteNum(src.height, 512),
    rotation: finiteNum(src.rotation, 0),
    scale: optFiniteNum(src.scale) ?? optFiniteNum(src.scaleX) ?? 1,
    zIndex: optFiniteNum(src.zIndex),
    locked: optBool(src.locked) ?? false,
    visible: optBool(src.visible) ?? true,
    src: optStr(src.dataUrl) ?? optStr(src.src) ?? '',
    name: optStr(src.name) ?? 'Untitled',
    prompt: optStr(src.prompt),
    promptId: optStr(src.promptId),
    lineageId: optStr(src.lineageId),
    version: optStr(src.version),
    parentAssetId: optStr(src.parentAssetId),
    parentItemId: optStr(src.parentItemId),
    layerRole: optStrAs<NonNullable<CanvasItem['layerRole']>>(src.layerRole),
    layerOffset: optPlainObjectAs<CanvasItem['layerOffset']>(src.layerOffset),
    etiquettePosition: optPlainObjectAs<CanvasItem['etiquettePosition']>(src.etiquettePosition),
    connectionIds: stringIdArray(src.connectionIds),
    timelineRole: optStrAs<NonNullable<CanvasItem['timelineRole']>>(src.timelineRole),
    sceneId: optStr(src.sceneId),
    stackOrder: optFiniteNum(src.stackOrder),
    overlayKind: optStrAs<NonNullable<CanvasItem['overlayKind']>>(src.overlayKind),
    groupId: optStr(src.groupId),
    groupOrbit: optBool(src.groupOrbit),
    createdAt: optFiniteNum(src.createdAt),
    updatedAt: optFiniteNum(src.updatedAt),
    generationMeta: extractGenerationMeta(src),
    mediaMeta: optPlainObjectAs<CanvasItem['mediaMeta']>(src.mediaMeta),
  };
}

/** Persist graph registries alongside serialized items. */
export function serializeCanvasGraph(
  groups: CanvasGroup[],
  connections: CanvasConnection[],
  anchors: CanvasAnchor[],
): SerializedCanvasGraph {
  return { groups, connections, anchors };
}
