/**
 * W9 lane `tab` — the inspector's ONE "Edit" tab: 12 picture-edit tools (= the 12 picture-edit node types of
 * docs/w9-edit/BRIEF.md), grouped, each with 1+ modes. A mode is run in place either through the old Retouch path
 * (banana2 instruction, `RetouchPanel`) or the Nano Banana 3 path (`Nb3Panel`), and "Make a node" spawns the
 * tool's node type with the mode param + form values. Pure, no React (tested in tests/lib/w9-tab.test.ts).
 */
import type { Nb3Kind } from '@/lib/nb3/ops';
import { REMOVE_BG_PROMPT, retouchToNode } from '@/lib/nb3/editModes';

export type EditGroupId = 'fix' | 'light' | 'look' | 'layers';

export const EDIT_GROUPS: { id: EditGroupId; label: string }[] = [
  { id: 'fix', label: 'Fix & change' },
  { id: 'light', label: 'Light & camera' },
  { id: 'look', label: 'Look' },
  { id: 'layers', label: 'Layers & export' },
];

/** How a mode runs in place on the active picture (today's behaviour of the old tabs). */
export type EditEngine =
  | { kind: 'retouch'; op: string }
  /** `prompt` / `background` pre-fill the NB3 form (e.g. "Remove background" = NB3 edit, transparent). */
  | { kind: 'nb3'; tool: Nb3Kind; prompt?: string; background?: 'auto' | 'transparent' | 'opaque' };

export interface EditMode {
  id: string;
  label: string;
  hint: string;
  engine: EditEngine;
  /** Param written on the spawned node to select this mode (multi-mode nodes; ids from the brief's table). */
  modeParam?: { id: string; value: string };
}

export interface EditTool {
  /** = the node type id "Make a node" adds. */
  id: string;
  label: string;
  hint: string;
  /** lucide icon key (EditPanel maps it). */
  icon: string;
  group: EditGroupId;
  modes: EditMode[];
}

export const EDIT_TOOLS: EditTool[] = [
  // ── Fix & change ──────────────────────────────────────────────────────────
  {
    id: 'nb3-edit', label: 'Edit a part', hint: 'Change, fix, add or remove one thing — the rest stays identical', icon: 'wand', group: 'fix',
    modes: [
      { id: 'edit', label: 'Edit', hint: 'Paint a mask or just describe it (Banana 3)', engine: { kind: 'nb3', tool: 'edit' }, modeParam: { id: 'action', value: 'edit' } },
      { id: 'fix', label: 'Fix flaws', hint: 'Fix flaws, remove artifacts', engine: { kind: 'retouch', op: 'cleanup' }, modeParam: { id: 'action', value: 'fix' } },
      { id: 'add', label: 'Add', hint: 'Insert an element', engine: { kind: 'retouch', op: 'add' }, modeParam: { id: 'action', value: 'add' } },
      { id: 'remove', label: 'Remove', hint: 'Erase an element', engine: { kind: 'retouch', op: 'remove' }, modeParam: { id: 'action', value: 'remove' } },
    ],
  },
  {
    id: 'nb3-cutout', label: 'Cut out (AI) & background', hint: 'Isolate objects, replace or remove the backdrop', icon: 'scissors', group: 'fix',
    modes: [
      { id: 'cutout', label: 'Cut out', hint: 'Objects on transparent PNGs (Banana 3)', engine: { kind: 'nb3', tool: 'cutout' }, modeParam: { id: 'mode', value: 'cutout' } },
      { id: 'replace', label: 'New background', hint: 'Swap the backdrop', engine: { kind: 'retouch', op: 'background' }, modeParam: { id: 'mode', value: 'replace-bg' } },
      { id: 'remove', label: 'No background', hint: 'Transparent background (Banana 3)', engine: { kind: 'nb3', tool: 'edit', prompt: REMOVE_BG_PROMPT, background: 'transparent' }, modeParam: { id: 'mode', value: 'remove-bg' } },
    ],
  },
  {
    id: 'edit-character', label: 'Character & expression', hint: 'Replace a character, or change clothes, face or pose', icon: 'user', group: 'fix',
    modes: [
      { id: 'character', label: 'Character', hint: 'Swap or restyle a character', engine: { kind: 'retouch', op: 'character' } },
      { id: 'expression', label: 'Expression', hint: 'Change face / pose', engine: { kind: 'retouch', op: 'expression' } },
    ],
  },
  {
    id: 'edit-time-weather', label: 'Time & weather', hint: 'Dawn, dusk, night · rain, fog, snow', icon: 'clock', group: 'fix',
    modes: [
      { id: 'time', label: 'Time of day', hint: 'Dawn, dusk, night…', engine: { kind: 'retouch', op: 'time' } },
      { id: 'weather', label: 'Weather', hint: 'Rain, fog, snow…', engine: { kind: 'retouch', op: 'weather' } },
    ],
  },
  // ── Light & camera ────────────────────────────────────────────────────────
  {
    id: 'light-room', label: 'Light Room', hint: 'Relight the scene — quick setup here, place lights on the node', icon: 'sun', group: 'light',
    modes: [{ id: 'setup', label: 'Quick setup', hint: 'Relight with a lighting setup', engine: { kind: 'retouch', op: 'lighting' } }],
  },
  {
    id: 'camera-angle', label: 'Camera Angle', hint: 'Re-render from another shot size or angle', icon: 'camera', group: 'light',
    modes: [{ id: 'angle', label: 'One angle', hint: 'Re-render from another angle', engine: { kind: 'retouch', op: 'camera' } }],
  },
  {
    id: 'nb3-depth', label: 'Depth & focus', hint: 'Depth / normal maps, or rack focus and bokeh', icon: 'focus', group: 'light',
    modes: [
      { id: 'maps', label: 'Maps', hint: 'Metric depth, surface normals, segmentation (Banana 3)', engine: { kind: 'nb3', tool: 'perceive' }, modeParam: { id: 'mode', value: 'maps' } },
      { id: 'refocus', label: 'Refocus', hint: 'Rack focus / depth of field', engine: { kind: 'retouch', op: 'focus' }, modeParam: { id: 'mode', value: 'refocus' } },
    ],
  },
  // ── Look ──────────────────────────────────────────────────────────────────
  {
    id: 'color-grade', label: 'Color Grade', hint: 'Adapt the color story', icon: 'droplet', group: 'look',
    modes: [{ id: 'grade', label: 'Grade', hint: 'Adapt the color story', engine: { kind: 'retouch', op: 'color' } }],
  },
  {
    id: 'edit-restyle', label: 'Restyle', hint: 'Restyle the whole frame', icon: 'brush', group: 'look',
    modes: [{ id: 'style', label: 'Restyle', hint: 'Restyle the whole frame', engine: { kind: 'retouch', op: 'style' } }],
  },
  {
    id: 'upscale', label: 'Upscale & enhance', hint: 'True 2K / 4K / 8K, or more detail at the same size', icon: 'maximize', group: 'look',
    modes: [
      { id: 'upscale', label: 'Upscale', hint: 'Direct upsampling to 2K, 4K or 8K (Banana 3)', engine: { kind: 'nb3', tool: 'upscale' }, modeParam: { id: 'mode', value: 'upscale' } },
      { id: 'enhance', label: 'Enhance', hint: 'More detail & sharpness, same size', engine: { kind: 'retouch', op: 'detail' }, modeParam: { id: 'mode', value: 'enhance' } },
    ],
  },
  // ── Layers & export ───────────────────────────────────────────────────────
  {
    id: 'nb3-layers', label: 'Split layers', hint: 'Background + 2–5 movable transparent layers', icon: 'layers', group: 'layers',
    modes: [{ id: 'layers', label: 'Split', hint: 'Background + 2–5 movable transparent layers', engine: { kind: 'nb3', tool: 'layers' } }],
  },
  {
    id: 'nb3-svg', label: 'Layered SVG', hint: 'Editable vector file with live text', icon: 'pen-tool', group: 'layers',
    modes: [{ id: 'svg', label: 'SVG', hint: 'Editable vector file with live text', engine: { kind: 'nb3', tool: 'svg' } }],
  },
];

export const EDIT_TOOL_BY_ID: Record<string, EditTool> = Object.fromEntries(EDIT_TOOLS.map((t) => [t.id, t]));

export function toolsInGroup(group: EditGroupId): EditTool[] {
  return EDIT_TOOLS.filter((t) => t.group === group);
}

/** Grid order (group by group) — the roving-focus order of the tool buttons. */
export const EDIT_TOOL_ORDER: EditTool[] = EDIT_GROUPS.flatMap((g) => toolsInGroup(g.id));

// ── Make a node: form values → node params ─────────────────────────────────

/**
 * Node type + params for a retouch-engine mode, from the Retouch form values (defaults filled by the caller).
 * Delegates to the nodes lane's contract `retouchToNode` (lib/nb3/editModes.ts) so ids/values never drift.
 */
export function retouchNodeParams(mode: EditMode, values: Record<string, string | number>): { type: string; params: Record<string, unknown> } {
  if (mode.engine.kind !== 'retouch') throw new Error(`Mode ${mode.id} does not run through Retouch`);
  return retouchToNode(mode.engine.op, values);
}

/** NB3-engine form values → node params (same as the old Nb3Panel "Make a node"). */
export interface Nb3FormValues {
  tool: Nb3Kind;
  prompt: string; size: string; thinking: string; background: string; useMask: boolean;
  layerCount: number; targets: string; placement: string; perceive: string; svgFromPicture: boolean;
  colors: string[]; fontStyle: string;
}

export function nb3NodeParams(f: Nb3FormValues): Record<string, unknown> {
  const values: Record<string, unknown> = { size: f.tool === 'upscale' ? undefined : f.size, thinking: f.tool === 'upscale' ? undefined : f.thinking };
  if (f.tool === 'upscale') values.target = f.size === '1K' ? '2K' : f.size;
  if (f.tool === 'edit') Object.assign(values, { prompt: f.prompt, onlyMasked: f.useMask, background: f.background, brandColors: f.colors.join(' '), fontStyle: f.fontStyle });
  if (f.tool === 'svg') Object.assign(values, { prompt: f.prompt, usePicture: f.svgFromPicture, brandColors: f.colors.join(' '), fontStyle: f.fontStyle });
  if (f.tool === 'layers') Object.assign(values, { layerCount: String(f.layerCount), names: f.targets });
  if (f.tool === 'cutout') Object.assign(values, { objects: f.targets, placement: f.placement });
  if (f.tool === 'perceive') Object.assign(values, f.perceive === 'instances' ? { maps: ['instances'], segmentWhat: f.prompt } : { maps: [f.perceive], prompt: f.prompt });
  for (const k of Object.keys(values)) if (values[k] === undefined) delete values[k];
  return values;
}

/** Full param set for "Make a node": mode param first, then the form's values. */
export function makeNodeParams(tool: EditTool, mode: EditMode, formParams: Record<string, unknown>): Record<string, unknown> {
  return { ...(mode.modeParam ? { [mode.modeParam.id]: mode.modeParam.value } : {}), ...formParams };
}

/**
 * Keep only params the node def declares (plus the hidden mask params of nb3-edit). Select params with an unknown
 * value are dropped too, so a mismatch with the nodes lane never writes a value the form cannot show.
 * Returns the kept params and the dropped keys (surfaced as a warning).
 */
export function filterToDef(
  def: { params: { id: string; widget: string; options?: { value: string }[] }[] } | undefined,
  params: Record<string, unknown>,
  always: string[] = [],
): { kept: Record<string, unknown>; dropped: string[] } {
  const kept: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (always.includes(k)) { kept[k] = v; continue; }
    const p = def?.params.find((d) => d.id === k);
    if (!p) { dropped.push(k); continue; }
    if (p.widget === 'select' && p.options?.length && !p.options.some((o) => o.value === String(v))) { dropped.push(k); continue; }
    kept[k] = v;
  }
  return { kept, dropped };
}

// ── Keyboard: 2-D roving focus over the tool grid ──────────────────────────

export interface Box { x: number; y: number; w: number; h: number }

/**
 * Next tool index for a key in a visually laid-out grid (boxes from getBoundingClientRect). ←/→ step through the
 * reading order (wrap), ↑/↓ go to the nearest button on the row above/below (crossing group headings), Home/End jump.
 */
export function nextToolIndex(key: string, index: number, boxes: Box[]): number | null {
  const n = boxes.length;
  if (n === 0) return null;
  switch (key) {
    case 'ArrowRight': return (index + 1) % n;
    case 'ArrowLeft': return (index - 1 + n) % n;
    case 'Home': return 0;
    case 'End': return n - 1;
    case 'ArrowDown':
    case 'ArrowUp': {
      const cur = boxes[index];
      if (!cur) return null;
      const cx = cur.x + cur.w / 2;
      const down = key === 'ArrowDown';
      const rows = boxes
        .map((b, i) => ({ b, i }))
        .filter(({ b }) => (down ? b.y > cur.y + cur.h / 2 : b.y + b.h < cur.y + cur.h / 2));
      if (!rows.length) return index;
      const rowY = down ? Math.min(...rows.map(({ b }) => b.y)) : Math.max(...rows.map(({ b }) => b.y));
      const row = rows.filter(({ b }) => Math.abs(b.y - rowY) < 4);
      row.sort((a, b) => Math.abs(a.b.x + a.b.w / 2 - cx) - Math.abs(b.b.x + b.b.w / 2 - cx));
      return row[0].i;
    }
    default: return null;
  }
}
