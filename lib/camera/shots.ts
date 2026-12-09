// ─────────────────────────────────────────────────────────────────────────────
// Camera Angle node (D6 / U9) — shot model, presets, clamping. Pure, no DOM.
//
// A CameraShot is one camera position relative to the ORIGINAL shot (Image 1):
//   yaw      −180…180°  + = camera orbits to camera-right (we see more of a
//                       front-facing subject's left side)
//   pitch    −90…90°    + = camera above looking down, − = below looking up
//   roll     −45…45°    Dutch tilt, + = clockwise
//   distance 0.25…4     × the original camera distance
//   lens     LENS_IDS or 'same'
//   shot     CAMERA_SHOTS id or 'auto'
// The angle list is saved on the node as `node.params.angles` (CameraShot[]).
// ─────────────────────────────────────────────────────────────────────────────

export interface CameraShot {
  id: string;
  label: string;
  yaw: number;
  pitch: number;
  roll: number;
  distance: number;
  lens: string;
  shot: string;
  /** Preset this shot came from (drives the OTS sentence). */
  preset?: string;
}

export const MAX_ANGLES = 8;
export const YAW_LIMIT = 180;
export const PITCH_LIMIT = 90;
export const ROLL_LIMIT = 45;
export const DISTANCE_MIN = 0.25;
export const DISTANCE_MAX = 4;

/** Lens ids (same ids as catalog LENSES) plus 'same'. */
export const LENS_OPTIONS: { value: string; label: string }[] = [
  { value: 'same', label: 'Same as the source' },
  { value: '14mm', label: '14mm ultra-wide' },
  { value: '24mm', label: '24mm wide' },
  { value: '35mm', label: '35mm street' },
  { value: '50mm', label: '50mm standard' },
  { value: '85mm', label: '85mm portrait' },
  { value: '135mm', label: '135mm tele' },
  { value: '200mm', label: '200mm long tele' },
  { value: 'macro', label: 'Macro' },
  { value: 'fisheye', label: 'Fisheye' },
  { value: 'anamorphic', label: 'Anamorphic' },
  { value: 'tilt-shift', label: 'Tilt-shift' },
];

/** Shot sizes (same ids as catalog CAMERA_SHOTS) plus 'auto'. */
export const SHOT_SIZE_OPTIONS: { value: string; label: string }[] = [
  { value: 'auto', label: 'Auto (keep the framing)' },
  { value: 'extreme-wide', label: 'Extreme wide (EWS)' },
  { value: 'wide', label: 'Wide (WS)' },
  { value: 'full', label: 'Full shot (FS)' },
  { value: 'medium-wide', label: 'Medium wide (MWS)' },
  { value: 'medium', label: 'Medium (MS)' },
  { value: 'medium-close', label: 'Medium close-up (MCU)' },
  { value: 'close-up', label: 'Close-up (CU)' },
  { value: 'extreme-close', label: 'Extreme close-up (ECU)' },
  { value: 'over-shoulder', label: 'Over-the-shoulder (OTS)' },
  { value: 'two-shot', label: 'Two shot' },
  { value: 'insert', label: 'Insert / detail' },
  { value: 'pov', label: 'POV' },
  { value: 'aerial', label: 'Aerial / drone' },
];

const LENS_IDS = new Set(LENS_OPTIONS.map((o) => o.value));
const SHOT_IDS = new Set(SHOT_SIZE_OPTIONS.map((o) => o.value));

export interface CameraPreset {
  id: string;
  /** Chip text. */
  chip: string;
  /** Label given to the shot (short, used in version names). */
  label: string;
  /** Tooltip / screen-reader description. */
  title: string;
  shots: Omit<CameraShot, 'id'>[];
  /** Turnaround: replaces the whole list instead of appending. */
  replaces?: boolean;
}

const shot = (label: string, yaw: number, pitch: number, roll: number, distance: number, lens: string, preset: string, extra: Partial<CameraShot> = {}): Omit<CameraShot, 'id'> =>
  ({ label, yaw, pitch, roll, distance, lens, shot: 'auto', preset, ...extra });

const TURNAROUND: [number, string][] = [
  [0, 'Front'], [45, 'Front ¾ R'], [90, 'Profile R'], [135, 'Back ¾ R'],
  [180, 'Back'], [225, 'Back ¾ L'], [270, 'Profile L'], [315, 'Front ¾ L'],
];

/** 15 preset chips (PROPOSALS-dp §2.1). Each click appends; Turnaround replaces the list. */
export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'front', chip: 'Front', label: 'Front', title: 'Same side as the original, straight on', shots: [shot('Front', 0, 0, 0, 1, 'same', 'front')] },
  { id: 'low', chip: 'Low', label: 'Low', title: 'Low angle: camera below, looking up 30°', shots: [shot('Low', 0, -30, 0, 1, '24mm', 'low')] },
  { id: 'high', chip: 'High', label: 'High', title: 'High angle: camera above, looking down 35°', shots: [shot('High', 0, 35, 0, 1, '35mm', 'high')] },
  { id: 'birds-eye', chip: "Bird's-eye", label: "Bird's-eye", title: 'Straight down from above', shots: [shot("Bird's-eye", 0, 90, 0, 1.6, '24mm', 'birds-eye')] },
  { id: 'worms-eye', chip: "Worm's-eye", label: "Worm's-eye", title: 'From the ground, looking steeply up', shots: [shot("Worm's-eye", 0, -70, 0, 0.7, '14mm', 'worms-eye')] },
  { id: 'profile-l', chip: 'Profile L', label: 'Profile L', title: 'Orbit 90° left: a profile view', shots: [shot('Profile L', -90, 0, 0, 1, '85mm', 'profile-l')] },
  { id: 'profile-r', chip: 'Profile R', label: 'Profile R', title: 'Orbit 90° right: a profile view', shots: [shot('Profile R', 90, 0, 0, 1, '85mm', 'profile-r')] },
  { id: 'three-quarter-l', chip: '¾ L', label: '¾ L', title: 'Orbit 45° left: three-quarter view', shots: [shot('¾ L', -45, 5, 0, 1, '50mm', 'three-quarter-l')] },
  { id: 'three-quarter-r', chip: '¾ R', label: '¾ R', title: 'Orbit 45° right: three-quarter view', shots: [shot('¾ R', 45, 5, 0, 1, '50mm', 'three-quarter-r')] },
  { id: 'back', chip: 'Back', label: 'Back', title: 'Directly behind the subject (reverse angle)', shots: [shot('Back', 180, 5, 0, 1, '50mm', 'back')] },
  { id: 'ots-l', chip: 'OTS L', label: 'OTS L', title: 'Over-the-shoulder from the left', shots: [shot('OTS L', -25, 5, 0, 1.2, '50mm', 'ots-l', { shot: 'over-shoulder' })] },
  { id: 'ots-r', chip: 'OTS R', label: 'OTS R', title: 'Over-the-shoulder from the right', shots: [shot('OTS R', 25, 5, 0, 1.2, '50mm', 'ots-r', { shot: 'over-shoulder' })] },
  { id: 'dutch-l', chip: 'Dutch L', label: 'Dutch L', title: 'Camera tilted 20° counter-clockwise', shots: [shot('Dutch L', 0, 0, -20, 1, '35mm', 'dutch-l')] },
  { id: 'dutch-r', chip: 'Dutch R', label: 'Dutch R', title: 'Camera tilted 20° clockwise', shots: [shot('Dutch R', 0, 0, 20, 1, '35mm', 'dutch-r')] },
  {
    id: 'turnaround', chip: 'Turnaround ×8', label: 'Turnaround', title: '8 angles 45° apart (replaces the list)', replaces: true,
    shots: TURNAROUND.map(([y, name]) => shot(name, wrapYaw(y), 0, 0, 1, '50mm', 'turnaround')),
  },
];

export const PRESET_BY_ID: Record<string, CameraPreset> = Object.fromEntries(CAMERA_PRESETS.map((p) => [p.id, p]));

export function wrapYaw(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let y = ((deg % 360) + 360) % 360; // 0…360
  if (y > 180) y -= 360;              // −180…180 (180 stays 180)
  return Math.round(y * 10) / 10;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);

export const clampPitch = (v: number) => Math.round(clamp(num(v, 0), -PITCH_LIMIT, PITCH_LIMIT) * 10) / 10;
export const clampRoll = (v: number) => Math.round(clamp(num(v, 0), -ROLL_LIMIT, ROLL_LIMIT) * 10) / 10;
export const clampDistance = (v: number) => Math.round(clamp(num(v, 1), DISTANCE_MIN, DISTANCE_MAX) * 100) / 100;

let seq = 0;
export function newShotId(): string {
  seq += 1;
  return `cam-${Date.now().toString(36)}-${seq.toString(36)}`;
}

/** Any loose object → a valid CameraShot (saved projects, pasted JSON, hand-edited params). */
export function normalizeShot(raw: unknown, idFallback?: string): CameraShot {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CameraShot, unknown>>;
  const lens = typeof o.lens === 'string' && LENS_IDS.has(o.lens) ? o.lens : 'same';
  const size = typeof o.shot === 'string' && SHOT_IDS.has(o.shot) ? o.shot : 'auto';
  const label = typeof o.label === 'string' && o.label.trim() ? o.label.trim().slice(0, 40) : 'Custom';
  return {
    id: typeof o.id === 'string' && o.id ? o.id : idFallback ?? newShotId(),
    label,
    yaw: wrapYaw(num(o.yaw, 0)),
    pitch: clampPitch(num(o.pitch, 0)),
    roll: clampRoll(num(o.roll, 0)),
    distance: clampDistance(num(o.distance, 1)),
    lens,
    shot: size,
    ...(typeof o.preset === 'string' && PRESET_BY_ID[o.preset] ? { preset: o.preset } : {}),
  };
}

/** Default list for a new node: one ¾ right angle. */
export function defaultShots(): CameraShot[] {
  return [normalizeShot({ ...PRESET_BY_ID['three-quarter-r'].shots[0] }, 'cam-default-1')];
}

/** `node.params.angles` → CameraShot[] (≤ MAX_ANGLES, ids unique). Missing → default list. */
export function readShots(value: unknown): CameraShot[] {
  if (value === undefined || value === null) return defaultShots();
  let list: unknown = value;
  if (typeof value === 'string') {
    try { list = JSON.parse(value); } catch { return defaultShots(); }
  }
  if (!Array.isArray(list)) return defaultShots();
  const seen = new Set<string>();
  const out: CameraShot[] = [];
  for (const raw of list.slice(0, MAX_ANGLES)) {
    let s = normalizeShot(raw, `cam-${out.length + 1}`);
    if (seen.has(s.id)) s = { ...s, id: `${s.id}-${out.length + 1}` };
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

export interface AddResult {
  shots: CameraShot[];
  /** Set when the list was full: nothing was added. */
  refused?: string;
}

/** Click on a preset chip. Appends (≤ 8) or, for Turnaround, replaces the list. */
export function applyPreset(shots: CameraShot[], presetId: string, makeId: () => string = newShotId): AddResult {
  const p = PRESET_BY_ID[presetId];
  if (!p) return { shots, refused: `Unknown preset ${presetId}` };
  const fresh = p.shots.map((s) => normalizeShot({ ...s, id: makeId() }));
  if (p.replaces) return { shots: fresh.slice(0, MAX_ANGLES) };
  if (shots.length + fresh.length > MAX_ANGLES) {
    return { shots, refused: `Up to ${MAX_ANGLES} angles per run — remove one first.` };
  }
  return { shots: [...shots, ...fresh] };
}

export function updateShot(shots: CameraShot[], id: string, patch: Partial<CameraShot>): CameraShot[] {
  let changed = false;
  const next = shots.map((s) => {
    if (s.id !== id) return s;
    let merged = normalizeShot({ ...s, ...patch, id: s.id });
    if (JSON.stringify(merged) === JSON.stringify(s)) return s;
    // A preset shot whose camera numbers were hand-edited is no longer that preset: its name would
    // contradict the numbers in the version label and the prompt ("Profile R · 85° L").
    const moved = (['yaw', 'pitch', 'roll', 'distance'] as const).some((k) => merged[k] !== s[k]);
    if (moved && s.preset && patch.label === undefined) {
      const { preset: _preset, ...rest } = merged;
      merged = { ...rest, label: 'Custom' };
    }
    changed = true;
    return merged;
  });
  return changed ? next : shots;
}

export function removeShot(shots: CameraShot[], id: string): CameraShot[] {
  return shots.filter((s) => s.id !== id);
}

export function moveShot(shots: CameraShot[], id: string, delta: number): CameraShot[] {
  const i = shots.findIndex((s) => s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= shots.length) return shots;
  const next = shots.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export const isOts = (s: CameraShot) => s.shot === 'over-shoulder' || s.preset === 'ots-l' || s.preset === 'ots-r';

/** Angle number shown in rows and version names ("#2"). Circled digits (①) render as an unreadable dot in the UI font. */
export const circled = (i: number) => `#${i + 1}`;

export function lensShort(lens: string): string {
  return lens === 'same' ? 'same lens' : lens;
}

/** "45° R" / "90° L" / "0°" / "180°". */
export function yawShort(yaw: number): string {
  const y = wrapYaw(yaw);
  if (y === 0) return '0°';
  if (Math.abs(y) === 180) return '180°';
  return `${Math.abs(y)}° ${y > 0 ? 'R' : 'L'}`;
}

/** Row / version label: "#2 ¾ R · 45° R · 50mm". */
export function shotLabel(s: CameraShot, index: number): string {
  const bits = [yawShort(s.yaw)];
  if (s.pitch) bits.push(`pitch ${s.pitch > 0 ? '+' : ''}${s.pitch}°`);
  if (s.roll) bits.push(`roll ${s.roll > 0 ? '+' : ''}${s.roll}°`);
  if (s.distance !== 1) bits.push(`×${s.distance}`);
  bits.push(lensShort(s.lens));
  return `${circled(index)} ${s.label} · ${bits.join(' · ')}`;
}

/** Screen-reader value text for an orbit dot. */
export function shotValueText(s: CameraShot, index: number): string {
  const y = wrapYaw(s.yaw);
  const yawTxt = y === 0 ? 'straight on' : Math.abs(y) === 180 ? 'from behind' : `${Math.abs(y)} degrees ${y > 0 ? 'right' : 'left'}`;
  return `Angle ${index + 1}, ${s.label}, ${yawTxt}, pitch ${s.pitch}, distance ${s.distance} times`;
}
