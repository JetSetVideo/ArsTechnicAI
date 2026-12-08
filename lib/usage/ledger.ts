// ─────────────────────────────────────────────────────────────────────────────
// AI spend ledger (server only): one JSON line per billed model call in
// .ars-data/usage/usage-YYYY-MM.jsonl. Recording never throws — a failed
// write must not fail the generation the user already paid for.
// ─────────────────────────────────────────────────────────────────────────────

import { promises as fs } from 'fs';
import path from 'path';
import { makeEntry, type UsageEntry } from './summary';
import type { UsageTokens } from './pricing';

export function usageDir(): string {
  return process.env.ARS_USAGE_DIR || path.join(process.cwd(), '.ars-data', 'usage');
}

const fileFor = (ms: number) => {
  const d = new Date(ms);
  return path.join(usageDir(), `usage-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}.jsonl`);
};

export interface RecordInput {
  model: string;
  provider?: string;
  feature: string;
  tokens: UsageTokens;
  images?: number;
  estimated?: boolean;
  inputImageTokens?: number;
}

export async function recordUsage(input: RecordInput): Promise<UsageEntry | null> {
  // Route tests must never write into the real ledger: under vitest, only an explicit dir records.
  if (process.env.NODE_ENV === 'test' && !process.env.ARS_USAGE_DIR) return null;
  try {
    const entry = makeEntry({
      model: input.model,
      provider: input.provider ?? (input.model.startsWith('gemini') ? 'google' : 'other'),
      feature: input.feature,
      tokens: input.tokens,
      images: input.images ?? 0,
      estimated: input.estimated || undefined,
      inputImageTokens: input.inputImageTokens,
    });
    await fs.mkdir(usageDir(), { recursive: true });
    await fs.appendFile(fileFor(entry.at), `${JSON.stringify(entry)}\n`, 'utf8');
    return entry;
  } catch (err) {
    console.warn('[usage] could not record', err instanceof Error ? err.message : err);
    return null;
  }
}

/** Every entry at or after `since` (null = all files). Bad lines are skipped. */
export async function readUsage(since: number | null): Promise<UsageEntry[]> {
  let names: string[];
  try {
    names = (await fs.readdir(usageDir())).filter((n) => /^usage-\d{4}-\d{2}\.jsonl$/.test(n)).sort();
  } catch {
    return [];
  }
  if (since !== null) {
    const d = new Date(since);
    const first = `usage-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}.jsonl`;
    names = names.filter((n) => n >= first);
  }
  const out: UsageEntry[] = [];
  for (const name of names) {
    const text = await fs.readFile(path.join(usageDir(), name), 'utf8').catch(() => '');
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line) as UsageEntry;
        if (since === null || e.at >= since) out.push(e);
      } catch { /* skip a torn line */ }
    }
  }
  return out;
}
