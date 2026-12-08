/**
 * Shared "read this JSON file or return null" helper for workspace API routes.
 * Missing files, unreadable paths, and malformed JSON all yield null — never throw.
 */
import fs from 'fs/promises';

export async function readJsonSafe<T = unknown>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
