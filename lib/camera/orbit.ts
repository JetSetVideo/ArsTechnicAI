// ─────────────────────────────────────────────────────────────────────────────
// Camera Angle node — orbit / elevation control geometry + keyboard steps. Pure.
//
// Top view: the subject sits at the centre, the ORIGINAL camera at the bottom
// (yaw 0) looking up at it. Yaw + = camera orbits to camera-right → screen right.
// Radius encodes distance on a log scale (×0.25 … ×4, ×1 on the middle ring).
// Side view (elevation): subject at the centre-left, camera on a half circle to
// its right; pitch + = above (screen up).
// ─────────────────────────────────────────────────────────────────────────────

import { DISTANCE_MAX, DISTANCE_MIN, clampDistance, clampPitch, wrapYaw, type CameraShot } from './shots';

export interface OrbitGeom { cx: number; cy: number; rMin: number; rMax: number }

const log2 = (v: number) => Math.log(v) / Math.LN2;
const LMIN = log2(DISTANCE_MIN); // −2
const LMAX = log2(DISTANCE_MAX); // +2

export function distanceToRadius(distance: number, g: OrbitGeom): number {
  const t = (log2(clampDistance(distance)) - LMIN) / (LMAX - LMIN);
  return g.rMin + t * (g.rMax - g.rMin);
}

export function radiusToDistance(r: number, g: OrbitGeom): number {
  const t = Math.min(1, Math.max(0, (r - g.rMin) / (g.rMax - g.rMin)));
  const d = 2 ** (LMIN + t * (LMAX - LMIN));
  // Snap near ×1 so a yaw drag does not drift the distance.
  return Math.abs(d - 1) < 0.06 ? 1 : clampDistance(d);
}

export function orbitPoint(yaw: number, distance: number, g: OrbitGeom): { x: number; y: number } {
  const r = distanceToRadius(distance, g);
  const a = (wrapYaw(yaw) * Math.PI) / 180;
  return { x: g.cx + r * Math.sin(a), y: g.cy + r * Math.cos(a) };
}

/** Pointer position → yaw (whole degrees, 5° snap unless `fine`) + distance. */
export function pointToOrbit(x: number, y: number, g: OrbitGeom, fine = false): { yaw: number; distance: number } {
  const dx = x - g.cx;
  const dy = y - g.cy;
  let yaw = (Math.atan2(dx, dy) * 180) / Math.PI;
  yaw = fine ? Math.round(yaw) : Math.round(yaw / 5) * 5;
  return { yaw: wrapYaw(yaw), distance: radiusToDistance(Math.hypot(dx, dy), g) };
}

export interface ElevGeom { cx: number; cy: number; r: number }

export function elevationPoint(pitch: number, g: ElevGeom): { x: number; y: number } {
  const a = (clampPitch(pitch) * Math.PI) / 180;
  return { x: g.cx + g.r * Math.cos(a), y: g.cy - g.r * Math.sin(a) };
}

export function pointToPitch(x: number, y: number, g: ElevGeom, fine = false): number {
  const dx = Math.max(0, x - g.cx);
  const p = (Math.atan2(g.cy - y, dx || 0.0001) * 180) / Math.PI;
  return clampPitch(fine ? Math.round(p) : Math.round(p / 5) * 5);
}

/**
 * Keyboard on a focused orbit dot: ←/→ yaw ∓/± 5° (⇧ 15°), ↑/↓ pitch ± 5° (⇧ 15°),
 * +/− distance ×1.25. Returns the patch, or null for keys it does not handle.
 * (← moves the dot left on screen = camera-left = negative yaw.)
 */
export function keyStep(key: string, shift: boolean, s: Pick<CameraShot, 'yaw' | 'pitch' | 'distance'>): Partial<CameraShot> | null {
  const step = shift ? 15 : 5;
  switch (key) {
    case 'ArrowLeft': return { yaw: wrapYaw(s.yaw - step) };
    case 'ArrowRight': return { yaw: wrapYaw(s.yaw + step) };
    case 'ArrowUp': return { pitch: clampPitch(s.pitch + step) };
    case 'ArrowDown': return { pitch: clampPitch(s.pitch - step) };
    case '+': case '=': return { distance: clampDistance(s.distance * 1.25) };
    case '-': case '_': return { distance: clampDistance(s.distance / 1.25) };
    default: return null;
  }
}
