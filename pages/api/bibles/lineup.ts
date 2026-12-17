/**
 * R14 lane STUDIO-BRIDGE — free lineup picture (CB-07): N bibles on ONE baseline, heights proportional, from each
 * bible's own front / turnaround picture. Local compositing with sharp — no model call, no spend.
 * POST /api/bibles/lineup { members: [{ id?, name, heightCm, url }], title? }   (2-12 members, url = /generated/<file>)
 * → { url, width, height, pxPerCm, baselineY, items: [{ id, name, heightCm, x, w, top, heightPx, label }], ratioError, notFullBody? }
 *   ratioError is MEASURED on the composed PNG (ink rows per figure), not the planned boxes (BRK-14).
 * Each picture is trimmed to the figure (uniform border removed), then scaled so the figure is heightCm × pxPerCm
 * tall, feet on the baseline; labels say cm and ft/in; 10-cm ruler lines behind. PNG written once (`wx`,
 * content-addressed `lineup-<slug>-<sha16>.png`) + the owner sidecar of `x-ars-project`.
 */
import { createHash } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { generatedDir, isGeneratedName } from '@/lib/storage/generatedFiles';
import { cleanProjectId, makeOwnerRecord, ownerSidecarName } from '@/lib/storage/reconcileRules';
import { cmToFtIn, lineupRatioError } from '@/lib/bible';
import { bibleSlug } from '@/lib/assets/bibleFiles';

export const LINEUP_HEIGHT = 900;
const TOP_PAD = 40;
const LABEL_PAD = 96;
const RULER_W = 64;
const GAP = 48;
const MIN_SLOT = 200;

export interface LineupInput { id?: string; name: string; heightCm: number; picture: Buffer }
export interface ComposedItem { id?: string; name: string; heightCm: number; x: number; w: number; top: number; heightPx: number; label: string }
export interface ComposedLineup {
  png: Buffer; width: number; height: number; pxPerCm: number; baselineY: number; items: ComposedItem[];
  /** Figure heights MEASURED on the composed picture (ink rows in each slot above the baseline), BRK-14. */
  measured: { heightCm: number; heightPx: number }[];
  /** Members whose trimmed picture is too wide for a standing full-body figure (height < 1.6 × width). */
  notFullBody: string[];
}

/** A standing full-body figure is at least this many times taller than wide (portraits / heads are not). */
export const FULL_BODY_MIN_ASPECT = 1.6;
/** "Ink" = any channel darker than the ruler greys (#c9ccd2 = 201). */
const INK_MAX = 196;

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Compose the lineup (pure apart from sharp; exported for tests). Heights are exact to the pixel. */
export async function composeLineup(members: LineupInput[], height = LINEUP_HEIGHT): Promise<ComposedLineup> {
  const baselineY = height - LABEL_PAD;
  const maxCm = Math.max(...members.map((m) => m.heightCm));
  const pxPerCm = (baselineY - TOP_PAD) / maxCm;
  const figures = [];
  for (const m of members) {
    const trimmed = await sharp(m.picture).rotate().trim({ threshold: 24 }).png().toBuffer({ resolveWithObject: true });
    const heightPx = Math.max(1, Math.round(m.heightCm * pxPerCm));
    const w = Math.max(1, Math.round((trimmed.info.width / trimmed.info.height) * heightPx));
    const data = await sharp(trimmed.data).resize(w, heightPx, { fit: 'fill' }).png().toBuffer();
    figures.push({ m, heightPx, w, data, aspect: trimmed.info.height / Math.max(1, trimmed.info.width) });
  }
  let x = RULER_W + GAP / 2;
  const items: ComposedItem[] = figures.map(({ m, heightPx, w }) => {
    const slot = Math.max(MIN_SLOT, w + GAP);
    const item = {
      ...(m.id ? { id: m.id } : {}), name: m.name, heightCm: m.heightCm, x: Math.round(x + (slot - w) / 2), w,
      top: baselineY - heightPx, heightPx, label: `${Math.round(m.heightCm)} cm (${cmToFtIn(m.heightCm).text})`,
    };
    x += slot;
    return item;
  });
  const width = Math.round(x + GAP / 2);
  const marks: string[] = [];
  for (let cm = 0; cm <= maxCm; cm += 10) {
    const y = Math.round(baselineY - cm * pxPerCm) + 0.5;
    marks.push(`<line x1="${RULER_W}" y1="${y}" x2="${width}" y2="${y}" stroke="${cm % 50 === 0 ? '#c9ccd2' : '#e6e7ea'}" stroke-width="1"/>`);
    if (cm % 50 === 0) marks.push(`<text x="${RULER_W - 8}" y="${y + 5}" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#6b7078" text-anchor="end">${cm}</text>`);
  }
  const labels = items.map((it) => {
    const cx = it.x + it.w / 2;
    return `<text x="${cx}" y="${baselineY + 36}" font-family="Helvetica, Arial, sans-serif" font-size="24" font-weight="700" fill="#1d1f24" text-anchor="middle">${esc(it.name)}</text>`
      + `<text x="${cx}" y="${baselineY + 68}" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="#3d424b" text-anchor="middle">${esc(it.label)}</text>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${marks.join('')}`
    + `<line x1="${RULER_W}" y1="${baselineY + 0.5}" x2="${width}" y2="${baselineY + 0.5}" stroke="#1d1f24" stroke-width="2"/>`
    + `<text x="${RULER_W - 8}" y="${TOP_PAD - 14}" font-family="Helvetica, Arial, sans-serif" font-size="14" fill="#6b7078" text-anchor="end">cm</text>${labels}</svg>`;
  const png = await sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .composite([
      { input: Buffer.from(svg), top: 0, left: 0 },
      ...figures.map((f, i) => ({ input: f.data, top: items[i].top, left: items[i].x })),
    ])
    .png()
    .toBuffer();
  const measured = await measureFigures(png, items, baselineY);
  const notFullBody = figures.filter((f) => f.aspect < FULL_BODY_MIN_ASPECT).map((f) => f.m.name);
  return { png, width, height, pxPerCm, baselineY, items, measured, notFullBody };
}

/** Drawn figure height per slot: rows above the baseline holding ink inside the figure's columns (not the boxes). */
export async function measureFigures(png: Buffer, items: ComposedItem[], baselineY: number): Promise<{ heightCm: number; heightPx: number }[]> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const ink = (x: number, y: number) => {
    const i = (y * info.width + x) * info.channels;
    return Math.min(data[i], data[i + 1], data[i + 2]) < INK_MAX;
  };
  return items.map((it) => {
    let top = baselineY;
    for (let y = 0; y < baselineY && top === baselineY; y += 1) {
      for (let x = it.x; x < Math.min(info.width, it.x + it.w); x += 1) if (ink(x, y)) { top = y; break; }
    }
    return { heightCm: it.heightCm, heightPx: baselineY - top };
  });
}

/** `/generated/<file>` → the file name, or null. */
function libraryName(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const m = /^\/generated\/([^/?#]+)$/.exec(url);
  return m && isGeneratedName(m[1]) ? m[1] : null;
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { members?: unknown; title?: unknown };
  const raw = Array.isArray(body.members) ? body.members as Record<string, unknown>[] : [];
  if (raw.length < 2 || raw.length > 12) return res.status(400).json({ error: 'A lineup needs 2 to 12 characters' });
  const members: LineupInput[] = [];
  const missing: string[] = [];
  for (const m of raw) {
    const name = typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 60) : 'Character';
    const heightCm = Number(m.heightCm);
    const file = libraryName(m.url);
    if (!Number.isFinite(heightCm) || heightCm < 40 || heightCm > 250) { missing.push(`${name} (height)`); continue; }
    if (!file) { missing.push(`${name} (picture)`); continue; }
    const picture = await fs.readFile(path.join(generatedDir(), file)).catch(() => null);
    if (!picture) { missing.push(`${name} (picture)`); continue; }
    members.push({ ...(typeof m.id === 'string' ? { id: m.id } : {}), name, heightCm, picture });
  }
  if (missing.length) return res.status(422).json({ error: `Missing: ${missing.join(', ')}`, missing });
  let composed: ComposedLineup;
  try {
    composed = await composeLineup(members);
  } catch {
    return res.status(422).json({ error: 'A picture could not be read' });
  }
  const slug = bibleSlug(typeof body.title === 'string' && body.title.trim() ? body.title : members.map((m) => m.name).join(' '));
  const name = `lineup-${slug.slice(0, 40)}-${createHash('sha256').update(composed.png).digest('hex').slice(0, 16)}.png`;
  const dir = generatedDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), composed.png, { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'EEXIST') throw err;
  });
  const project = cleanProjectId(req.headers['x-ars-project']);
  if (project) await fs.writeFile(path.join(dir, ownerSidecarName(name)), JSON.stringify(makeOwnerRecord(project)), { flag: 'wx' }).catch(() => {});
  return res.status(200).json({
    url: `/generated/${name}`, width: composed.width, height: composed.height, pxPerCm: composed.pxPerCm,
    baselineY: composed.baselineY, items: composed.items, ratioError: lineupRatioError(composed.measured),
    ...(composed.notFullBody.length ? { notFullBody: composed.notFullBody } : {}),
  });
}

export default withPrincipal(handler, { allowLocal: true });
