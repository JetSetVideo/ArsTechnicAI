// ─────────────────────────────────────────────────────────────────────────────
// Light Room (W7 D5 / U8) — the light model and pure edit operations.
//
// A rig is `LightSource[]`, saved in `node.params.lights` (so it travels with
// the draft and survives reload). Every edit below is pure: it returns a NEW
// array, or the SAME reference when nothing changed (no store write, no undo
// step). Positions are picture-relative: 0…1 inside the frame, −0.25…1.25 for
// lights standing outside it.
// ─────────────────────────────────────────────────────────────────────────────

export type LightType =
  | 'key' | 'fill' | 'rim' | 'back' | 'softbox' | 'spot' | 'window' | 'sun'
  | 'practical' | 'neon' | 'candle' | 'bounce';

export type LightHeight = 'floor' | 'low' | 'eye' | 'high' | 'overhead';
export type LightPlace = 'front' | 'side' | 'behind';
export type LightSpread = 'narrow' | 'medium' | 'wide';
export type LightColor = { mode: 'kelvin'; k: number } | { mode: 'hex'; hex: string };
export type ExistingLight = 'keep' | 'reduce' | 'kill';

export interface LightSource {
  id: string;
  type: LightType;
  x: number;
  y: number;
  /** Where it points (picture coords). Default: picture centre. */
  aimX: number;
  aimY: number;
  height: LightHeight;
  place: LightPlace;
  color: LightColor;
  /** 1–10 (10 = brightest in the rig). */
  power: number;
  /** 0 hard … 1 very soft. */
  softness: number;
  /** Spot / practical only. */
  spread?: LightSpread;
  /** The fixture itself is in shot (practical / neon / candle default true). */
  visible?: boolean;
  on: boolean;
  label?: string;
}

/** D5: v1 caps the rig at 6 lights (the spec's 8 was voted down). */
export const MAX_LIGHTS = 6;
export const POS_MIN = -0.25;
export const POS_MAX = 1.25;
export const KELVIN_MIN = 1800;
export const KELVIN_MAX = 10000;

export const LIGHT_TYPES: LightType[] = [
  'key', 'fill', 'rim', 'back', 'softbox', 'spot', 'window', 'sun', 'practical', 'neon', 'candle', 'bounce',
];

export const LIGHT_TYPE_LABEL: Record<LightType, string> = {
  key: 'Key', fill: 'Fill', rim: 'Rim', back: 'Back light', softbox: 'Softbox', spot: 'Spot', window: 'Window light',
  sun: 'Sun', practical: 'Practical lamp', neon: 'Neon', candle: 'Candle', bounce: 'Bounce',
};

export const LIGHT_TYPE_GLYPH: Record<LightType, string> = {
  key: '◎', fill: '◌', rim: '◐', back: '◑', softbox: '▭', spot: '▷', window: '▦', sun: '☀',
  practical: '✶', neon: '≋', candle: '🕯', bounce: '▱',
};

export const HEIGHTS: LightHeight[] = ['floor', 'low', 'eye', 'high', 'overhead'];
export const PLACES: LightPlace[] = ['front', 'side', 'behind'];
export const SPREADS: LightSpread[] = ['narrow', 'medium', 'wide'];

type Defaults = Omit<LightSource, 'id' | 'type' | 'x' | 'y' | 'aimX' | 'aimY' | 'on'>;

const k = (v: number): LightColor => ({ mode: 'kelvin', k: v });

/** Defaults per type when dropped from the palette (P-dp-1 §1.1). */
export const LIGHT_DEFAULTS: Record<LightType, Defaults> = {
  key: { color: k(4300), power: 8, softness: 0.5, place: 'front', height: 'high' },
  fill: { color: k(5600), power: 3, softness: 0.9, place: 'front', height: 'eye' },
  rim: { color: k(6500), power: 6, softness: 0.2, place: 'behind', height: 'high' },
  back: { color: k(5600), power: 5, softness: 0.5, place: 'behind', height: 'high' },
  softbox: { color: k(5600), power: 7, softness: 0.85, place: 'front', height: 'high' },
  spot: { color: k(3200), power: 8, softness: 0.1, place: 'front', height: 'high', spread: 'narrow' },
  window: { color: k(6000), power: 7, softness: 0.7, place: 'side', height: 'high' },
  sun: { color: k(5600), power: 10, softness: 0.05, place: 'side', height: 'high' },
  practical: { color: k(2700), power: 4, softness: 0.4, place: 'front', height: 'eye', spread: 'medium', visible: true },
  neon: { color: { mode: 'hex', hex: '#FF2FB3' }, power: 5, softness: 0.6, place: 'side', height: 'eye', visible: true },
  candle: { color: k(1900), power: 3, softness: 0.3, place: 'front', height: 'low', visible: true },
  bounce: { color: k(5000), power: 2, softness: 1, place: 'front', height: 'low' },
};

/** Types whose fixture is usually part of the picture. */
export const VISIBLE_BY_DEFAULT: ReadonlySet<LightType> = new Set(['practical', 'neon', 'candle']);
/** Types with a beam spread control. */
export const HAS_SPREAD: ReadonlySet<LightType> = new Set(['spot', 'practical']);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round4 = (v: number) => Math.round(v * 10000) / 10000;
export const clampPos = (v: number) => round4(clamp(v, POS_MIN, POS_MAX));

let seq = 0;
export function newLightId(): string {
  seq += 1;
  return `lt-${Date.now().toString(36)}-${seq.toString(36)}`;
}

export function createLight(type: LightType, x = 0.5, y = 0.5, id = newLightId()): LightSource {
  const d = LIGHT_DEFAULTS[type];
  return {
    id, type, x: clampPos(x), y: clampPos(y), aimX: 0.5, aimY: 0.5,
    ...d, color: { ...d.color } as LightColor, on: true,
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function isType(v: unknown): v is LightType { return typeof v === 'string' && (LIGHT_TYPES as string[]).includes(v); }
function num(v: unknown, fallback: number): number { return typeof v === 'number' && Number.isFinite(v) ? v : fallback; }

/** Repair one light read from params (old drafts, hand-edited JSON). Null = unusable. */
export function normaliseLight(raw: unknown): LightSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isType(r.type)) return null;
  const d = LIGHT_DEFAULTS[r.type];
  let color: LightColor = { ...d.color } as LightColor;
  const c = r.color as Record<string, unknown> | undefined;
  if (c && c.mode === 'hex' && typeof c.hex === 'string' && HEX.test(c.hex)) color = { mode: 'hex', hex: c.hex.toUpperCase() };
  else if (c && c.mode === 'kelvin' && typeof c.k === 'number') color = { mode: 'kelvin', k: Math.round(clamp(c.k, KELVIN_MIN, KELVIN_MAX)) };
  const out: LightSource = {
    id: typeof r.id === 'string' && r.id ? r.id : newLightId(),
    type: r.type,
    x: clampPos(num(r.x, 0.5)), y: clampPos(num(r.y, 0.5)),
    aimX: clampPos(num(r.aimX, 0.5)), aimY: clampPos(num(r.aimY, 0.5)),
    height: (HEIGHTS as unknown[]).includes(r.height) ? (r.height as LightHeight) : d.height,
    place: (PLACES as unknown[]).includes(r.place) ? (r.place as LightPlace) : d.place,
    color,
    power: Math.round(clamp(num(r.power, d.power), 1, 10)),
    softness: round4(clamp(num(r.softness, d.softness), 0, 1)),
    on: r.on !== false,
  };
  if ((SPREADS as unknown[]).includes(r.spread)) out.spread = r.spread as LightSpread;
  else if (d.spread) out.spread = d.spread;
  if (typeof r.visible === 'boolean') out.visible = r.visible;
  else if (d.visible !== undefined) out.visible = d.visible;
  if (typeof r.label === 'string' && r.label.trim()) out.label = r.label.trim().slice(0, 60);
  return out;
}

/** The rig stored in params, repaired; never more than MAX_LIGHTS. */
export function readLights(value: unknown): LightSource[] {
  if (!Array.isArray(value)) return [];
  const out: LightSource[] = [];
  const ids = new Set<string>();
  for (const raw of value) {
    const l = normaliseLight(raw);
    if (!l) continue;
    if (ids.has(l.id)) l.id = newLightId();
    ids.add(l.id);
    out.push(l);
    if (out.length >= MAX_LIGHTS) break;
  }
  return out;
}

export function canAdd(lights: LightSource[]): boolean {
  return lights.length < MAX_LIGHTS;
}

export function addLight(lights: LightSource[], type: LightType, x = 0.5, y = 0.5, id?: string): LightSource[] {
  if (!canAdd(lights)) return lights;
  return [...lights, createLight(type, x, y, id)];
}

export function updateLight(lights: LightSource[], id: string, patch: Partial<Omit<LightSource, 'id'>>): LightSource[] {
  const i = lights.findIndex((l) => l.id === id);
  if (i < 0) return lights;
  const next = normaliseLight({ ...lights[i], ...patch, id });
  if (!next) return lights;
  if (JSON.stringify(next) === JSON.stringify(lights[i])) return lights;
  const out = lights.slice();
  out[i] = next;
  return out;
}

/** Changing type re-applies that type's defaults but keeps place on the picture, aim and on/off. */
export function changeType(lights: LightSource[], id: string, type: LightType): LightSource[] {
  const cur = lights.find((l) => l.id === id);
  if (!cur || cur.type === type) return lights;
  const fresh = createLight(type, cur.x, cur.y, id);
  return lights.map((l) => (l.id === id ? { ...fresh, aimX: cur.aimX, aimY: cur.aimY, on: cur.on, ...(cur.label ? { label: cur.label } : {}) } : l));
}

export function moveLight(lights: LightSource[], id: string, x: number, y: number): LightSource[] {
  return updateLight(lights, id, { x: clampPos(x), y: clampPos(y) });
}

export function aimLight(lights: LightSource[], id: string, aimX: number, aimY: number): LightSource[] {
  return updateLight(lights, id, { aimX: clampPos(aimX), aimY: clampPos(aimY) });
}

/** Arrow keys: 1 % per press (⇧ 10 %). */
export function nudgeLight(lights: LightSource[], id: string, dx: number, dy: number): LightSource[] {
  const l = lights.find((v) => v.id === id);
  if (!l) return lights;
  return moveLight(lights, id, l.x + dx, l.y + dy);
}

export function removeLight(lights: LightSource[], id: string): LightSource[] {
  const out = lights.filter((l) => l.id !== id);
  return out.length === lights.length ? lights : out;
}

export function duplicateLight(lights: LightSource[], id: string, newId = newLightId()): LightSource[] {
  const i = lights.findIndex((l) => l.id === id);
  if (i < 0 || !canAdd(lights)) return lights;
  const src = lights[i];
  const copy: LightSource = { ...src, id: newId, color: { ...src.color } as LightColor, x: clampPos(src.x + 0.04), y: clampPos(src.y + 0.04) };
  const out = lights.slice();
  out.splice(i + 1, 0, copy);
  return out;
}

export function toggleLight(lights: LightSource[], id: string): LightSource[] {
  const l = lights.find((v) => v.id === id);
  return l ? updateLight(lights, id, { on: !l.on }) : lights;
}

/** Snap to thirds and edges within `tol` (Alt disables it in the UI). */
export function snapPos(v: number, tol = 0.015): number {
  for (const t of [0, 1 / 3, 0.5, 2 / 3, 1]) if (Math.abs(v - t) <= tol) return round4(t);
  return v;
}

export function isOffFrame(l: Pick<LightSource, 'x' | 'y'>): boolean {
  return l.x < 0 || l.x > 1 || l.y < 0 || l.y > 1;
}

/** "off-frame left" / "off-frame upper right" / '' when inside. */
export function offFrameLabel(l: Pick<LightSource, 'x' | 'y'>): string {
  if (!isOffFrame(l)) return '';
  const parts: string[] = [];
  if (l.y < 0) parts.push('top');
  if (l.y > 1) parts.push('bottom');
  if (l.x < 0) parts.push('left');
  if (l.x > 1) parts.push('right');
  return `off-frame ${parts.join(' ')}`;
}
