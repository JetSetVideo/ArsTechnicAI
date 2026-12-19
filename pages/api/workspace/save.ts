import { emptyDraftMayReplace, nodeCount } from '@/lib/pipeline/draftWrite';
import { revFromHead, saveAllowed } from '@/lib/pipeline/tabLock';
import { isSafeId, resolveInside } from '@/lib/security/safePath';
import { withPrincipal } from '@/lib/auth/requestAuth';
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), '.ars-data');
const SETTINGS_FILE = path.join(process.cwd(), '.ars-settings.json');

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
};

/** 0 when the file is missing. null when it is there but cannot be read — leave it alone. */
async function existingNodeCount(filePath: string): Promise<number | null> {
  try {
    return nodeCount(JSON.parse(await fs.readFile(filePath, 'utf-8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    return null;
  }
}

/**
 * R19 FIX SPEND (Q2, BRK-06): the draft's revision = its first bytes (`{"rev":N,…`), so a save never parses a
 * many-MB draft just to compare. Drafts written before R19 FIX have none (= 0).
 */
async function draftRev(filePath: string): Promise<number> {
  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(filePath, 'r');
    const buf = Buffer.alloc(48);
    const { bytesRead } = await fh.read(buf, 0, 48, 0);
    return revFromHead(buf.subarray(0, bytesRead).toString('utf-8'));
  } catch {
    return 0;
  } finally {
    await fh?.close().catch(() => {});
  }
}

/** One draft write at a time per project (two tabs' saves would interleave at the awaits otherwise). */
const DRAFT_QUEUE = new Map<string, Promise<unknown>>();
function serialised<T>(key: string, f: () => Promise<T>): Promise<T> {
  const prev = DRAFT_QUEUE.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(f);
  DRAFT_QUEUE.set(key, next);
  next.then(() => { if (DRAFT_QUEUE.get(key) === next) DRAFT_QUEUE.delete(key); }, () => { if (DRAFT_QUEUE.get(key) === next) DRAFT_QUEUE.delete(key); });
  return next;
}

async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Support sendBeacon (text/plain content type) by parsing string body
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  }

  const { canvas, fileState, settings, projectId, projectName, pipeline } = body ?? {};
  if (projectId !== undefined && !isSafeId(projectId)) {
    return res.status(400).json({ error: 'Invalid projectId' });
  }

  try {
    await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });

    // These three can carry base64 image data (canvas items, pipeline
    // variants, file-tree asset thumbnails) and are machine-written/read
    // only — pretty-printing (`null, 2`) roughly doubles write size and CPU
    // for files nobody hand-edits.
    if (canvas && projectId) {
      const canvasFile = resolveInside(DATA_DIR, `canvas-${projectId}.json`);
      await fs.writeFile(canvasFile, JSON.stringify({
        projectId,
        projectName: projectName || 'Untitled',
        savedAt: Date.now(),
        viewport: canvas.viewport,
        items: canvas.items,
      }), 'utf-8');
    }

    // Save Workshop pipeline draft (per-project — see stores/pipelineStore.ts)
    // R19 FIX SPEND (Q2): a draft based on an OLDER revision than the one on disk is refused (409, nothing written):
    // another tab / window saved versions this one has not seen. That tab then adopts the newer draft.
    let pipelineRev: number | undefined;
    let staleRev: number | undefined;
    if (pipeline && projectId) {
      const pipelineFile = resolveInside(DATA_DIR, `pipeline-${projectId}-draft.json`);
      const outcome = await serialised(pipelineFile, async () => {
        const onDisk = await draftRev(pipelineFile);
        if (!saveAllowed(pipeline.rev, onDisk)) return { stale: true, rev: onDisk };
        const incomingCount = nodeCount(pipeline);
        const existingCount = incomingCount === 0 ? await existingNodeCount(pipelineFile) : 0;
        if (existingCount !== null && emptyDraftMayReplace(existingCount, incomingCount)) {
          const rev = onDisk + 1;
          // `rev` FIRST: draftRev() reads only the head of the file.
          await fs.writeFile(pipelineFile, JSON.stringify({
            rev,
            projectId,
            projectName: projectName || 'Untitled',
            savedAt: Date.now(),
            nodes: pipeline.nodes,
            edges: pipeline.edges,
            viewport: pipeline.viewport,
            collapsedStages: pipeline.collapsedStages,
            scenes: pipeline.scenes,
            paramTemplates: pipeline.paramTemplates,
          }), 'utf-8');
          return { stale: false, rev };
        }
        return { stale: false, rev: onDisk };
      });
      if (outcome.stale) staleRev = outcome.rev; else pipelineRev = outcome.rev;
    }

    // Save file tree state
    if (fileState && projectId) {
      const fileStateFile = resolveInside(DATA_DIR, `filestate-${projectId}.json`);
      await fs.writeFile(fileStateFile, JSON.stringify({
        projectId,
        projectName: projectName || 'Untitled',
        savedAt: Date.now(),
        ...fileState,
      }), 'utf-8');
    }

    // Save projects list
    if (body.projects) {
      const projectsFile = path.join(DATA_DIR, 'projects.json');
      await fs.writeFile(projectsFile, JSON.stringify({
        savedAt: Date.now(),
        projects: body.projects,
      }, null, 2), 'utf-8');
    }

    // Save settings (API keys, preferences) to dedicated file
    if (settings) {
      // Holds provider API keys — owner-only on disk, even when created fresh.
      await fs.writeFile(SETTINGS_FILE, JSON.stringify({
        savedAt: Date.now(),
        settings,
      }, null, 2), { encoding: 'utf-8', mode: 0o600 });
      await fs.chmod(SETTINGS_FILE, 0o600).catch(() => {});
    }

    if (staleRev !== undefined) {
      return res.status(409).json({
        error: 'This project was saved from another tab or window since this one loaded it — the Workshop was not saved here.',
        code: 'stale-draft', rev: staleRev,
      });
    }
    return res.status(200).json({ success: true, ...(pipelineRev !== undefined ? { pipelineRev } : {}) });
  } catch (error) {
    return res.status(500).json({ error: 'Save failed', detail: String(error) });
  }
}

// Owner over trusted loopback, or a signed-in user (lib/auth/requestAuth).
export default withPrincipal(handler, { allowLocal: true });
