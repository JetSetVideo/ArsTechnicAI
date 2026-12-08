// Light Room rigs (P-dp-10): one click fills the node's `lights` (and `existing` for night rigs).
import { createLight, type ExistingLight, type LightSource, type LightType } from './lights';

export interface RigLight extends Partial<Omit<LightSource, 'id' | 'type'>> { type: LightType; x: number; y: number }
export interface Rig { id: string; label: string; existing?: ExistingLight; lights: RigLight[] }

const kel = (k: number) => ({ mode: 'kelvin' as const, k });
const hex = (h: string) => ({ mode: 'hex' as const, hex: h });

export const RIGS: Rig[] = [
  { id: 'rembrandt', label: 'Rembrandt', lights: [
    { type: 'key', x: 0.12, y: 0.15, height: 'high', place: 'front', softness: 0.5, color: kel(4300), power: 8 },
    { type: 'fill', x: 0.6, y: 0.5, place: 'front', color: kel(5600), power: 2 },
  ] },
  { id: 'butterfly', label: 'Butterfly', lights: [
    { type: 'key', x: 0.5, y: 0.05, height: 'overhead', place: 'front', softness: 0.6, power: 8 },
    { type: 'bounce', x: 0.5, y: 0.95, height: 'low', place: 'front', power: 3 },
  ] },
  { id: 'split', label: 'Split', lights: [
    { type: 'key', x: 0.02, y: 0.4, height: 'eye', place: 'side', softness: 0.3, power: 8 },
  ] },
  { id: 'loop', label: 'Loop', lights: [
    { type: 'key', x: 0.25, y: 0.15, height: 'high', place: 'front', softness: 0.55, power: 8 },
    { type: 'fill', x: 0.75, y: 0.5, place: 'front', power: 3 },
  ] },
  { id: 'clamshell', label: 'Clamshell', lights: [
    { type: 'softbox', x: 0.5, y: 0.08, height: 'high', place: 'front', softness: 0.85, power: 8 },
    { type: 'bounce', x: 0.5, y: 0.9, height: 'low', place: 'front', power: 4 },
  ] },
  { id: 'rim-key', label: 'Rim + key', lights: [
    { type: 'key', x: 0.2, y: 0.3, height: 'high', place: 'front', power: 7 },
    { type: 'rim', x: 0.92, y: 0.2, height: 'high', place: 'behind', color: kel(6500), power: 6, softness: 0.2 },
  ] },
  { id: 'window', label: 'Window', lights: [
    { type: 'window', x: 1.1, y: 0.35, height: 'high', place: 'side', color: kel(6000), power: 8, softness: 0.75 },
  ] },
  { id: 'neon-night', label: 'Neon night', existing: 'kill', lights: [
    { type: 'neon', x: 0.02, y: 0.4, place: 'side', color: hex('#FF2FB3'), power: 6, visible: false },
    { type: 'neon', x: 0.98, y: 0.4, place: 'side', color: hex('#2FE6FF'), power: 6, visible: false },
  ] },
  { id: 'candle', label: 'Candle', existing: 'kill', lights: [
    { type: 'candle', x: 0.5, y: 0.85, height: 'low', place: 'front', color: kel(1900), power: 4 },
  ] },
  { id: 'noir-slash', label: 'Noir slash', existing: 'kill', lights: [
    { type: 'spot', x: 0.85, y: 0.1, height: 'high', place: 'front', spread: 'narrow', color: kel(4300), power: 9, softness: 0.05 },
  ] },
];

/** Fresh LightSource[] for a rig (new ids every time, so applying twice never collides). */
export function rigLights(rig: Rig): LightSource[] {
  return rig.lights.map(({ type, x, y, ...rest }) => {
    const base = createLight(type, x, y);
    return { ...base, ...rest, color: rest.color ? { ...rest.color } : base.color };
  });
}

export function rigById(id: string): Rig | undefined {
  return RIGS.find((r) => r.id === id);
}
