/**
 * Local folder import for the Explorer.
 *
 * GET  ?projectId=&path=&recursive=1  — browse this machine, plus the folder remembered for the project
 * GET  ?projectId=&meta=1             — quick roots, host platform, and remembered folder for the project
 * GET  ?preview=1&path=               — small JPEG thumbnail of a local picture
 * PUT  { projectId, path }            — remember this folder for this project on this machine
 * DELETE { projectId }                — forget the remembered folder
 * POST { action: 'pick', projectId?, defaultPath? } — open native macOS Finder / Linux folder chooser
 * POST { projectId, path, files[] }   — copy chosen pictures into the project library
 *
 * Owner over loopback only. The remembered path is stored in gitignored `.ars-data`, never in git.
 */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal, type Principal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { ExpandPathError } from '@/lib/expand/paths';
import { isSafeId } from '@/lib/security/safePath';
import {
  assertReadableFolder,
  assertReadablePicture,
  browseFolder,
  forgetFolder,
  isInsideFolder,
  pickNativeFolderOnHost,
  quickRoots,
  rememberFolder,
  rememberedFolder,
} from '@/lib/import/localFolder';
import { ImportPictureError, storeImportedPicture } from './picture';

export const config = { api: { bodyParser: { sizeLimit: '1mb' } } };

function queryValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function statusOf(err: unknown): number {
  if (err instanceof ExpandPathError) return err.status;
  if (err instanceof ImportPictureError) return err.status;
  return 500;
}

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Principal) {
  res.setHeader('Cache-Control', 'no-store');
  if (!canUseLocalPaths(principal)) {
    return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  }

  try {
    if (req.method === 'GET') {
      if (queryValue(req.query.preview) === '1') {
        const abs = await assertReadablePicture(queryValue(req.query.path));
        const max = Math.max(64, Math.min(512, Number(queryValue(req.query.max)) || 160));
        try {
          const buf = await sharp(abs)
            .rotate()
            .resize(max, max, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 78 })
            .toBuffer();
          res.setHeader('Content-Type', 'image/jpeg');
          res.setHeader('Cache-Control', 'private, max-age=30');
          return res.status(200).send(buf);
        } catch {
          return res.status(422).json({ error: 'Preview unavailable for this image format' });
        }
      }

      const projectId = queryValue(req.query.projectId);
      if (projectId && !isSafeId(projectId)) return res.status(400).json({ error: 'Invalid project' });
      const remembered = projectId ? await rememberedFolder(projectId) : null;
      if (queryValue(req.query.meta) === '1') {
        let rememberedExists = false;
        if (remembered?.path) {
          try {
            await assertReadableFolder(remembered.path);
            rememberedExists = true;
          } catch { /* folder moved */ }
        }
        return res.status(200).json({
          hostPlatform: process.platform,
          hostHome: os.homedir(),
          quickRoots: await quickRoots(),
          remembered: remembered ? { path: remembered.path, savedAt: remembered.savedAt, exists: rememberedExists, name: path.basename(remembered.path) } : null,
        });
      }
      const requested = queryValue(req.query.path) || remembered?.path || os.homedir();
      const recursive = queryValue(req.query.recursive) === '1';
      const browse = await browseFolder(requested, { recursive });
      let rememberedExists = false;
      if (remembered?.path) {
        try {
          await assertReadableFolder(remembered.path);
          rememberedExists = true;
        } catch { /* folder moved or unplugged */ }
      }
      return res.status(200).json({
        ...browse,
        remembered: remembered ? { path: remembered.path, savedAt: remembered.savedAt, exists: rememberedExists, name: path.basename(remembered.path) } : null,
      });
    }

    if (req.method === 'PUT') {
      const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
      const folderPath = typeof req.body?.path === 'string' ? req.body.path : '';
      if (!isSafeId(projectId)) return res.status(400).json({ error: 'Invalid project' });
      const saved = await rememberFolder(projectId, folderPath);
      return res.status(200).json({ remembered: { ...saved, name: path.basename(saved.path), exists: true } });
    }

    if (req.method === 'DELETE') {
      const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : queryValue(req.query.projectId);
      if (!isSafeId(projectId)) return res.status(400).json({ error: 'Invalid project' });
      await forgetFolder(projectId);
      return res.status(200).json({ remembered: null });
    }

    if (req.method === 'POST') {
      if (req.body?.action === 'pick') {
        const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
        if (projectId && !isSafeId(projectId)) return res.status(400).json({ error: 'Invalid project' });
        const defaultPath = typeof req.body?.defaultPath === 'string' ? req.body.defaultPath : undefined;
        const picked = await pickNativeFolderOnHost(defaultPath);
        if ('unavailable' in picked) return res.status(501).json({ error: picked.unavailable });
        if ('cancelled' in picked) return res.status(200).json({ cancelled: true });
        const abs = await assertReadableFolder(picked.path);
        const saved = projectId ? await rememberFolder(projectId, abs) : null;
        return res.status(200).json({
          path: abs,
          remembered: saved ? { ...saved, name: path.basename(saved.path), exists: true } : null,
        });
      }

      const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
      const folderPath = typeof req.body?.path === 'string' ? req.body.path : '';
      const files = Array.isArray(req.body?.files) ? req.body.files.filter((f: unknown): f is string => typeof f === 'string') : [];
      if (!isSafeId(projectId)) return res.status(400).json({ error: 'Invalid project' });
      if (!folderPath) return res.status(400).json({ error: 'Choose a folder first' });
      if (files.length === 0) return res.status(400).json({ error: 'No pictures selected' });
      if (files.length > 200) return res.status(400).json({ error: 'Too many pictures (max 200)' });

      const folder = await assertReadableFolder(folderPath);
      await rememberFolder(projectId, folder);

      const imported: Array<Record<string, unknown>> = [];
      const errors: { path: string; error: string }[] = [];
      for (const raw of files) {
        try {
          const abs = await assertReadablePicture(raw, folder);
          if (!isInsideFolder(abs, folder) && path.dirname(abs) !== folder) {
            throw new ExpandPathError('Picture is outside the chosen folder');
          }
          const bytes = await fs.readFile(abs);
          const stored = await storeImportedPicture(bytes, path.basename(abs), projectId, false);
          imported.push({ ...stored, sourceName: path.basename(abs) });
        } catch (err) {
          errors.push({ path: raw, error: err instanceof Error ? err.message : 'Import failed' });
        }
      }
      return res.status(200).json({ imported, errors, folder });
    }

    res.setHeader('Allow', 'GET, PUT, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not use that folder';
    return res.status(statusOf(err)).json({ error: message });
  }
}

export default withPrincipal(handler, { allowLocal: true });
