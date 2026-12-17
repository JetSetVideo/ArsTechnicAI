// R14 lane CORE — pure height maths: units (cm ↔ ft/in), heads-tall from age, and the lineup layout (N bibles on
// one baseline, proportional to heightCm — CB-07 asks heights within 2 %). No DOM, no model calls.

export interface FtIn { ft: number; inch: number; text: string }

/** 172 → { ft: 5, inch: 8, text: "5′8″" } (rounded to the nearest inch; 12″ carries). */
export function cmToFtIn(cm: number): FtIn {
  let total = Math.round(cm / 2.54);
  if (!Number.isFinite(total) || total < 0) total = 0;
  const ft = Math.floor(total / 12);
  const inch = total - ft * 12;
  return { ft, inch, text: `${ft}′${inch}″` };
}

/** 5′8″ → 172.7 cm. */
export const ftInToCm = (ft: number, inch: number) => Math.round((ft * 12 + inch) * 2.54 * 10) / 10;

export type HeightParse = { cm: number } | { error: string };
const H_MIN = 40;
const H_MAX = 250;

/**
 * THE height parser (panel, Cast dialog, studio — STW-04/BRK-01). Same text → same cm everywhere; out of range or
 * unreadable → a reason (never clamped, never silently dropped). Accepts:
 * "172", "172 cm", "172cm" → cm · "1.72", "1,72", "1.72 m" → metres · "5'8", "5′8″", "5’8”", "5'8''", "5 ft 8 in",
 * "5 feet 8", "5 8", "5'8.5\"" → feet + inches · "5.8" / "5,8" (3-8 with one decimal) → 5 ft 8 in · "6'" / "6 ft" → feet.
 */
export function parseHeightText(text: string): HeightParse {
  const t = text.trim().toLowerCase()
    .replace(/[’‘′`´]/g, "'").replace(/[”“″]|''/g, '"').replace(/\s+/g, ' ');
  if (!t) return { error: 'Type a height, e.g. 172 cm or 5\'8".' };
  const inRange = (cm: number): HeightParse => (cm >= H_MIN && cm <= H_MAX
    ? { cm: Math.round(cm * 10) / 10 }
    : { error: `${formatHeight(cm)} is outside ${H_MIN}-${H_MAX} cm.` });
  const ftIn = /^(\d{1,2})\s*(?:'|ft|feet|foot)\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|in|inch|inches)?)?$/.exec(t)
    ?? /^(\d)\s(\d{1,2}(?:[.,]\d+)?)$/.exec(t);
  if (ftIn) {
    const inch = Number((ftIn[2] ?? '0').replace(',', '.'));
    if (inch >= 12) return { error: `${ftIn[2]} inches is 1 foot or more — write ${Number(ftIn[1]) + Math.floor(inch / 12)}'${Math.round(inch % 12)}".` };
    return inRange(ftInToCm(Number(ftIn[1]), inch));
  }
  const metres = /^(\d(?:[.,]\d{1,3})?)\s*m$/.exec(t) ?? /^([0-2][.,]\d{1,3})$/.exec(t);
  if (metres) return inRange(Number(metres[1].replace(',', '.')) * 100);
  const dotted = /^([3-8])[.,](\d{1,2})$/.exec(t);
  if (dotted) {
    const inch = Number(dotted[2]);
    return inch < 12 ? inRange(ftInToCm(Number(dotted[1]), inch)) : { error: `"${text.trim()}" — write feet and inches as ${dotted[1]}'${dotted[2]}" or the height in cm.` };
  }
  const cm = /^(\d{1,3}(?:[.,]\d+)?)\s*(?:cm)?$/.exec(t);
  if (cm) return inRange(Number(cm[1].replace(',', '.')));
  return { error: `"${text.trim()}" is not a height — type e.g. 172, 172 cm, 1.72 m or 5'8".` };
}

export type AgesParse = { years: number[] } | { error: string };

/**
 * Age stages typed as "20, 45, 70" (commas, spaces or semicolons). Every item must be a whole number 0-110 and at
 * most 8 stages: anything else is refused with a reason, so a typo never wipes the stages (BRK-02). Empty → [].
 */
export function parseAgesText(text: string, limits = { min: 0, max: 110, stages: 8 }): AgesParse {
  const items = text.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const bad = items.filter((s) => !/^\d{1,3}$/.test(s) || Number(s) < limits.min || Number(s) > limits.max);
  if (bad.length) return { error: `Not an age (${limits.min}-${limits.max} years): ${bad.join(', ')}.` };
  const years = [...new Set(items.map(Number))].sort((a, b) => a - b);
  if (years.length > limits.stages) return { error: `At most ${limits.stages} age stages.` };
  return { years };
}

/** "172 cm (5′8″)". */
export function formatHeight(cm: number): string {
  return `${Math.round(cm)} cm (${cmToFtIn(cm).text})`;
}

// ── R15.2 CH-11: sizes of any kind (animals, objects, vehicles). Storage is always cm; `sizeUnit` is display only. ──

export type SizeUnitId = 'cm' | 'm' | 'in' | 'ft';
const SIZE_MIN = 1;
const SIZE_MAX = 10000;
const round = (n: number, d: number) => { const k = 10 ** d; return Math.round(n * k) / k; };

/** Prompt/UI size: "45 cm" under 1 m, else "4.5 m" (≤ 2 decimals, no trailing zeros). */
export function formatSizeCm(cm: number): string {
  return cm < 100 ? `${round(cm, 1)} cm` : `${round(cm / 100, 2)} m`;
}

/** A size in the user's unit ("14.8 ft", "177 in", "4.5 m", "450 cm"). */
export function formatSizeIn(cm: number, unit: SizeUnitId = 'cm'): string {
  if (unit === 'm') return `${round(cm / 100, 2)} m`;
  if (unit === 'in') return `${round(cm / 2.54, 1)} in`;
  if (unit === 'ft') return `${round(cm / 30.48, 2)} ft`;
  return `${round(cm, 1)} cm`;
}

export type SizeParse = { cm: number } | { error: string };

/**
 * THE size parser for non-person dimensions (length / width / height of animals, objects, vehicles). Same text →
 * same cm everywhere; out of range (1 cm … 100 m) or unreadable → a reason. Accepts a number with an optional unit
 * ("4.5 m", "450cm", "18 in", "14.8 ft", "5'8\""); a bare number uses `unit` (default cm). Comma decimals ok.
 */
export function parseSizeText(text: string, unit: SizeUnitId = 'cm'): SizeParse {
  const t = text.trim().toLowerCase().replace(/[’‘′`´]/g, "'").replace(/[”“″]|''/g, '"').replace(/\s+/g, ' ');
  if (!t) return { error: 'Type a size, e.g. 45 cm, 4.5 m or 18 in.' };
  const inRange = (cm: number): SizeParse => (cm >= SIZE_MIN && cm <= SIZE_MAX
    ? { cm: round(cm, 1) }
    : { error: `${formatSizeCm(cm)} is outside 1 cm-100 m.` });
  const ftIn = /^(\d{1,3})\s*(?:'|ft|feet|foot)\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:"|in|inch|inches)?$/.exec(t);
  if (ftIn) {
    const inch = Number(ftIn[2].replace(',', '.'));
    if (inch >= 12) return { error: `${ftIn[2]} inches is 1 foot or more.` };
    return inRange((Number(ftIn[1]) * 12 + inch) * 2.54);
  }
  const m = /^(\d+(?:[.,]\d+)?)\s*(cm|m|mm|in|inch|inches|"|ft|feet|foot|')?$/.exec(t);
  if (!m) return { error: `"${text.trim()}" is not a size — type e.g. 45 cm, 4.5 m or 18 in.` };
  const n = Number(m[1].replace(',', '.'));
  const u = m[2] ?? unit;
  const cm = u === 'mm' ? n / 10 : u === 'm' ? n * 100 : u === 'in' || u === 'inch' || u === 'inches' || u === '"' ? n * 2.54
    : u === 'ft' || u === 'feet' || u === 'foot' || u === "'" ? n * 30.48 : n;
  return inRange(cm);
}

/** The lineup size of any bible = its largest dimension (person: height). undefined when nothing is set. */
export function largestDimensionCm(b: { heightCm?: number; lengthCm?: number; widthCm?: number }): number | undefined {
  const dims = [b.heightCm, b.lengthCm, b.widthCm].filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  return dims.length ? Math.max(...dims) : undefined;
}

/** Heads-tall by age (figure-drawing canon): baby 4 → child 5-6 → teen 7 → adult 7.5 → elderly 7. Linear between. */
const HEADS_BY_AGE: [number, number][] = [[0, 4], [1, 4], [3, 5], [6, 5.5], [9, 6], [12, 6.5], [15, 7], [18, 7.5], [60, 7.5], [80, 7]];

export function headsTallForAge(age: number): number {
  if (!Number.isFinite(age)) return 7.5;
  if (age <= HEADS_BY_AGE[0][0]) return HEADS_BY_AGE[0][1];
  for (let i = 1; i < HEADS_BY_AGE.length; i += 1) {
    const [a1, h1] = HEADS_BY_AGE[i];
    const [a0, h0] = HEADS_BY_AGE[i - 1];
    if (age <= a1) return Math.round((h0 + ((age - a0) / (a1 - a0)) * (h1 - h0)) * 2) / 2;
  }
  return HEADS_BY_AGE[HEADS_BY_AGE.length - 1][1];
}

export interface LineupMember { id: string; name: string; heightCm: number }
export interface LineupItem extends LineupMember {
  /** Figure height in px (baseline at `baselineY`). */
  heightPx: number;
  /** Left edge of the slot, px. */
  x: number;
  slotW: number;
  /** "Mara · 172 cm (5′8″)". */
  label: string;
}
export interface LineupLayout {
  items: LineupItem[];
  /** Tallest member (or the floor `minScaleCm`), cm — the top of the scale. */
  maxCm: number;
  pxPerCm: number;
  baselineY: number;
  /** Ruler marks every 10 cm (y px from the top). */
  marks: { cm: number; y: number; label: string }[];
}

/**
 * Lay N members out on one baseline: height px = cm × pxPerCm (exactly proportional), equal slots left → right in
 * the given order. `heightPx` = drawable figure height (canvas height minus `topPad` for labels).
 */
export function lineupLayout(members: LineupMember[], opts: { widthPx: number; heightPx: number; topPad?: number; minScaleCm?: number }): LineupLayout {
  const topPad = opts.topPad ?? 32;
  const valid = members.filter((m) => Number.isFinite(m.heightCm) && m.heightCm > 0);
  const maxCm = Math.max(opts.minScaleCm ?? 0, ...valid.map((m) => m.heightCm), 1);
  const drawable = Math.max(1, opts.heightPx - topPad);
  const pxPerCm = drawable / maxCm;
  const slotW = valid.length ? opts.widthPx / valid.length : opts.widthPx;
  const items = valid.map((m, i) => ({
    ...m, heightPx: m.heightCm * pxPerCm, x: i * slotW, slotW, label: `${m.name} · ${formatHeight(m.heightCm)}`,
  }));
  const marks: LineupLayout['marks'] = [];
  for (let cm = 0; cm <= maxCm; cm += 10) marks.push({ cm, y: opts.heightPx - cm * pxPerCm, label: `${cm}` });
  return { items, maxCm, pxPerCm, baselineY: opts.heightPx, marks };
}

/** Largest relative error (0.01 = 1 %) between drawn ratios and height ratios — CB-07 gate ≤ 0.02. */
export function lineupRatioError(items: { heightCm: number; heightPx: number }[]): number {
  if (items.length < 2) return 0;
  const ref = items[0];
  let worst = 0;
  for (const it of items.slice(1)) {
    const want = it.heightCm / ref.heightCm;
    const got = it.heightPx / ref.heightPx;
    worst = Math.max(worst, Math.abs(got - want) / want);
  }
  return worst;
}
