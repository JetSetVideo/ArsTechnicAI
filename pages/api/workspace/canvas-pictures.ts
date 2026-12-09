import { isSafeId } from '@/lib/security/safePath';
import { heldFromPictures, mergeHeld, picturesFromNodes, type CanvasPicture, type HeldPicture } from '@/lib/pipeline/canvasPictures';
import { generatedNameFromUrl } from '@/lib/storage/trash';
import { heldFileName, readHeld, recordHeld } from './canvas-pictures-record';
import { withPrincipal } from '@/lib/auth/requestAuth';
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';

const DATA_DIR = path.join(process.cwd(), '.ars-data');

interface DraftNode {
  id: string;
  title?: string;
  params?: Record<string, unknown>;
  variants?: Array<{ id: string; label?: string; image?: string; updatedAt?: number; createdAt?: number }>;
}

/** A card-sized preview. The canvas keeps the original; the library only needs to show it. */
async function previewSrc(src: string): Promise<string> {
  if (!src.startsWith('data:image/')) return src;
  const comma = src.indexOf(',');
  if (comma < 0) return src;
  try {
    const jpeg = await sharp(Buffer.from(src.slice(comma + 1), 'base64'))
      .rotate()
      .resize(480, 480, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 68 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return src;
  }
}

async function withPreviews(pictures: CanvasPicture[]): Promise<CanvasPicture[]> {
  return Promise.all(pictures.map(async (picture) => ({ ...picture, src: await previewSrc(picture.src) })));
}

/**
 * Flags entries whose file is missing or in the Trash (`gone`) instead of dropping them, so the
 * client's session copy cannot bring a trashed picture back and a restore shows it again (D2).
 */
async function withPresence(held: HeldPicture[]): Promise<HeldPicture[]> {
  const generated = path.join(process.cwd(), 'public', 'generated');
  return Promise.all(held.map(async (entry) => {
    if (entry.trashedId) return { ...entry, gone: true };
    const name = generatedNameFromUrl(entry.src);
    if (!name) return entry;
    const present = await fs.access(path.join(generated, name)).then(() => true, () => false);
    return present ? entry : { ...entry, gone: true };
  }));
}

interface DraftFile { projectId: string; projectName?: string; savedAt?: number; nodes?: DraftNode[] }

async function readDrafts(): Promise<DraftFile[]> {
  const files = await fs.readdir(DATA_DIR).catch(() => [] as string[]);
  const drafts: DraftFile[] = [];
  for (const file of files) {
    const match = file.match(/^pipeline-(.+)-draft\.json$/);
    if (!match || !isSafeId(match[1])) continue;
    try {
      const raw = await fs.readFile(path.join(DATA_DIR, file), 'utf-8').catch(() => '');
      if (raw) drafts.push({ projectId: match[1], ...(JSON.parse(raw) as Omit<DraftFile, 'projectId'>) });
    } catch {
      // One unreadable draft must not hide every other project's pictures.
    }
  }
  return drafts;
}

/**
 * GET: pictures sitting on each saved canvas, plus (`held`, G2) every picture that canvas has held.
 * Read-only (D10): the draft's current pictures are merged into the record IN MEMORY; the record
 * file is written by the canvas recorder (POST canvas-pictures-record) or an explicit
 * `POST { action: 'seed' }` here, never by a listing.
 */
async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST') {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (body.action !== 'seed') return res.status(400).json({ error: 'Unknown action' });
    // One-time migration: copy every saved canvas's pictures into its project's record.
    let seeded = 0;
    for (const draft of await readDrafts()) {
      if (typeof body.projectId === 'string' && body.projectId !== draft.projectId) continue;
      await recordHeld(draft.projectId, heldFromPictures(picturesFromNodes(draft.nodes || []), draft.savedAt || Date.now()))
        .then(() => { seeded += 1; }, () => undefined);
    }
    return res.status(200).json({ seeded });
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const projects = [];
    for (const draft of await readDrafts()) {
      try {
        const onCanvas = picturesFromNodes(draft.nodes || []);
        // A project without a record yet (never opened since G2): show its draft's pictures as held,
        // in memory. Once a record exists it is the truth, so a "Remove from this folder" is not
        // undone by a draft that still lists the picture.
        const hasRecord = await fs.access(path.join(DATA_DIR, heldFileName(draft.projectId))).then(() => true, () => false);
        const record = await readHeld(draft.projectId);
        const held = hasRecord ? record : mergeHeld(record, heldFromPictures(onCanvas, draft.savedAt || 0)).pictures;
        projects.push({
          projectId: draft.projectId,
          projectName: draft.projectName || 'Untitled',
          updatedAt: draft.savedAt || 0,
          pictures: await withPreviews(onCanvas),
          held: await withPresence(held),
        });
      } catch {
        // One unreadable draft must not hide every other project's pictures.
      }
    }
    projects.sort((a, b) => b.updatedAt - a.updatedAt);
    return res.status(200).json({ projects });
  } catch (error) {
    return res.status(500).json({ error: 'Could not read canvas pictures', detail: String(error) });
  }
}

export default withPrincipal(handler, { allowLocal: true });
