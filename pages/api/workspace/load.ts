import { isSafeId, resolveInside } from '@/lib/security/safePath';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { readJsonSafe } from '@/lib/storage/readJsonSafe';
import { revFromHead } from '@/lib/pipeline/tabLock';
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), '.ars-data');
const SETTINGS_FILE = path.join(process.cwd(), '.ars-settings.json');

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { projectId } = req.query;
  if (projectId !== undefined && !isSafeId(projectId)) {
    return res.status(400).json({ error: 'Invalid projectId' });
  }

  try {
    const result: Record<string, unknown> = {};

    // R19 FIX SPEND (Q2): the draft's revision only (its first bytes) — a tab that opened from its browser cache asks
    // whether another tab / window saved a newer draft since.
    if (req.query.rev === '1') {
      if (typeof projectId !== 'string' || !projectId) {
        return res.status(400).json({ error: 'projectId is required' });
      }
      let rev = 0;
      try {
        const fh = await fs.open(resolveInside(DATA_DIR, `pipeline-${projectId}-draft.json`), 'r');
        try {
          const buf = Buffer.alloc(48);
          const { bytesRead } = await fh.read(buf, 0, 48, 0);
          rev = revFromHead(buf.subarray(0, bytesRead).toString('utf-8'));
        } finally { await fh.close().catch(() => {}); }
      } catch { rev = 0; }
      return res.status(200).json({ rev });
    }

    // Names only. The draft itself can be many megabytes of picture data, and the
    // home page only needs to know the project exists.
    if (req.query.meta === '1') {
      if (typeof projectId !== 'string' || !projectId) {
        return res.status(400).json({ error: 'projectId is required' });
      }
      const pipeline = await readJsonSafe(resolveInside(DATA_DIR, `pipeline-${projectId}-draft.json`)) as {
        projectName?: string; savedAt?: number;
      } | null;
      const canvas = pipeline ? null : await readJsonSafe(resolveInside(DATA_DIR, `canvas-${projectId}.json`)) as {
        projectName?: string; savedAt?: number;
      } | null;
      const found = pipeline || canvas;
      return res.status(200).json({
        project: found ? {
          id: projectId,
          name: pipeline?.projectName || canvas?.projectName || 'Untitled Project',
          modifiedAt: pipeline?.savedAt || canvas?.savedAt || 0,
        } : null,
      });
    }

    // Load canvas for project
    if (projectId && typeof projectId === 'string') {
      result.canvas = await readJsonSafe(resolveInside(DATA_DIR, `canvas-${projectId}.json`));
      result.fileState = await readJsonSafe(resolveInside(DATA_DIR, `filestate-${projectId}.json`));
      result.pipeline = await readJsonSafe(resolveInside(DATA_DIR, `pipeline-${projectId}-draft.json`));
    }

    // Load projects list
    result.projects = await readJsonSafe(path.join(DATA_DIR, 'projects.json'));

    // Load settings
    result.settings = await readJsonSafe(SETTINGS_FILE);

    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({ error: 'Load failed', detail: String(error) });
  }
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
