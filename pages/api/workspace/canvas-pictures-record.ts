import { isSafeId, resolveInside } from '@/lib/security/safePath';
import {
  forgetHeld,
  mergeHeld,
  sanitizeHeld,
  type HeldPicture,
} from '@/lib/pipeline/canvasPictures';
import { withPrincipal } from '@/lib/auth/requestAuth';
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import path from 'path';

/**
 * G2 — the durable record of every picture a project's canvas has held.
 *
 * `.ars-data/held-pictures-<projectId>.json` = `{ projectId, pictures: HeldPicture[] }`.
 * Deleting nodes or a group never touches it, so the Explorer keeps listing those pictures in the
 * project folder (also after a reload). The only way out is an Explorer delete (`forget`), which
 * the Explorer does after moving the file to the Trash. Files themselves are never deleted here.
 *
 * POST { action: 'record', projectId, pictures }  → adds (idempotent)
 * POST { action: 'forget', projectId, keys }      → drops entries (by key or src)
 * GET  ?projectId=…                               → { pictures }
 */

export const heldDir = () => path.join(process.cwd(), '.ars-data');
export const heldFileName = (projectId: string) => `held-pictures-${projectId}.json`;

function heldFile(projectId: string, dir = heldDir()): string {
  return resolveInside(dir, heldFileName(projectId));
}

export async function readHeld(projectId: string, dir = heldDir()): Promise<HeldPicture[]> {
  if (!isSafeId(projectId)) return [];
  try {
    const raw = JSON.parse(await fs.readFile(heldFile(projectId, dir), 'utf-8')) as { pictures?: unknown };
    return sanitizeHeld(raw?.pictures);
  } catch {
    return [];
  }
}

async function writeHeld(projectId: string, pictures: HeldPicture[], dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const target = heldFile(projectId, dir);
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ projectId, pictures }), 'utf-8');
  await fs.rename(tmp, target);
}

// One writer per project at a time (read-modify-write must not interleave).
const queues = new Map<string, Promise<unknown>>();
function serial<T>(projectId: string, job: () => Promise<T>): Promise<T> {
  const prev = queues.get(projectId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(job);
  queues.set(projectId, next);
  void next.finally(() => { if (queues.get(projectId) === next) queues.delete(projectId); }).catch(() => undefined);
  return next;
}

/** Adds pictures to the project's record; writes only when something new arrived. */
export function recordHeld(projectId: string, incoming: HeldPicture[], dir = heldDir()): Promise<HeldPicture[]> {
  if (!isSafeId(projectId)) return Promise.resolve([]);
  return serial(projectId, async () => {
    const current = await readHeld(projectId, dir);
    const { pictures, changed } = mergeHeld(current, sanitizeHeld(incoming));
    if (changed) await writeHeld(projectId, pictures, dir);
    return pictures;
  });
}

/** Drops entries (Explorer delete only). */
export function forgetHeldPictures(projectId: string, keys: string[], dir = heldDir()): Promise<HeldPicture[]> {
  if (!isSafeId(projectId)) return Promise.resolve([]);
  return serial(projectId, async () => {
    const current = await readHeld(projectId, dir);
    const next = forgetHeld(current, keys);
    if (next.length !== current.length) await writeHeld(projectId, next, dir);
    return next;
  });
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const projectId = String(req.query.projectId ?? '');
    if (!isSafeId(projectId)) return res.status(400).json({ error: 'Bad projectId' });
    return res.status(200).json({ pictures: await readHeld(projectId) });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const projectId = body.projectId;
  if (!isSafeId(projectId)) return res.status(400).json({ error: 'Bad projectId' });
  try {
    if (body.action === 'forget') {
      const keys = Array.isArray(body.keys) ? body.keys.filter((k): k is string => typeof k === 'string').slice(0, 1000) : [];
      const pictures = await forgetHeldPictures(projectId, keys);
      return res.status(200).json({ count: pictures.length });
    }
    if (body.action === 'record' || body.action === undefined) {
      const pictures = await recordHeld(projectId, sanitizeHeld(body.pictures));
      return res.status(200).json({ count: pictures.length, pictures });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (error) {
    return res.status(500).json({ error: 'Could not update the picture record', detail: String(error) });
  }
}

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

export default withPrincipal(handler, { allowLocal: true });
