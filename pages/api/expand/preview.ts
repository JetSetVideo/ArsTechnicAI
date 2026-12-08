/**
 * GET /api/expand/preview?path=<abs image path>&max=<px, 64–1024, default 512>
 * → a small JPEG of a local picture (EXIF orientation applied) for the placement editor
 *   and the node card. Image files only, never system folders.
 * Owner over loopback, or a signed-in admin.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import fs from 'fs/promises';
import sharp from 'sharp';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { canUseLocalPaths } from '@/lib/expand/api';
import { assertReadableImagePath, ExpandPathError } from '@/lib/expand/paths';

async function handler(req: NextApiRequest, res: NextApiResponse, principal: Parameters<typeof canUseLocalPaths>[0]) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!canUseLocalPaths(principal)) return res.status(403).json({ error: 'Local folders are available to the machine owner only' });
  const raw = Array.isArray(req.query.path) ? req.query.path[0] : req.query.path;
  const max = Math.max(64, Math.min(1024, Number(req.query.max) || 512));
  if (!raw) return res.status(400).json({ error: 'path is required' });
  let abs: string;
  try {
    abs = assertReadableImagePath(raw);
    const st = await fs.stat(abs);
    if (!st.isFile()) return res.status(404).json({ error: 'Not a file' });
  } catch (err) {
    if (err instanceof ExpandPathError) return res.status(err.status).json({ error: err.message });
    return res.status(404).json({ error: 'Picture not found' });
  }
  try {
    const buf = await sharp(abs).rotate().resize(max, max, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=30');
    return res.status(200).send(buf);
  } catch {
    return res.status(422).json({ error: 'Could not decode the picture' });
  }
}

export default withPrincipal(handler, { allowLocal: true });
