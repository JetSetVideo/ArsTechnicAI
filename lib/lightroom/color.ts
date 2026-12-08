// Light Room colour helpers (pure): Kelvin → RGB, display colour, colour words.
import type { LightColor } from './lights';

export type Rgb = [number, number, number];

const clamp255 = (v: number) => Math.round(Math.min(255, Math.max(0, v)));

/** Black-body approximation (Tanner Helland), good to ~1 % for 1000–40000 K. */
export function kelvinToRgb(kelvin: number): Rgb {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r: number; let g: number; let b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  return [clamp255(r), clamp255(g), clamp255(b)];
}

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function lightRgb(color: LightColor): Rgb {
  return color.mode === 'hex' ? hexToRgb(color.hex) : kelvinToRgb(color.k);
}

/** Colour to draw the light's disc / gradient with (#RRGGBB). */
export function displayHex(color: LightColor): string {
  return rgbToHex(lightRgb(color));
}

export function kelvinWords(kelvin: number): string {
  if (kelvin <= 2200) return 'deep orange candle-flame';
  if (kelvin <= 3400) return 'warm tungsten';
  if (kelvin <= 4500) return 'warm-neutral';
  if (kelvin <= 6000) return 'neutral daylight';
  if (kelvin <= 7500) return 'cool shade';
  return 'deep blue';
}

const NAMED: [string, Rgb][] = [
  ['white', [255, 255, 255]], ['warm white', [255, 214, 170]], ['amber', [255, 176, 0]], ['orange', [255, 128, 0]],
  ['red', [230, 30, 30]], ['magenta-pink', [255, 47, 179]], ['pink', [255, 150, 200]], ['purple', [140, 60, 220]],
  ['violet', [110, 80, 255]], ['blue', [40, 90, 255]], ['sky blue', [120, 180, 255]], ['cyan', [47, 230, 255]],
  ['teal', [0, 160, 150]], ['green', [40, 200, 70]], ['lime', [180, 255, 60]], ['yellow', [255, 230, 40]],
];

/** Nearest plain colour name for a hex value (so the model reads more than a code). */
export function hexColorName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = NAMED[0][0]; let bestD = Infinity;
  for (const [name, [nr, ng, nb]] of NAMED) {
    const d = (r - nr) ** 2 * 0.3 + (g - ng) ** 2 * 0.59 + (b - nb) ** 2 * 0.11;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

/** Short label for lists: "3200 K" / "#7FB2FF". */
export function colorShort(color: LightColor): string {
  return color.mode === 'hex' ? color.hex.toUpperCase() : `${Math.round(color.k)} K`;
}
