// R17 lane FACE (GX-7 / L7) — PURE: one row per picture (or text) version a card holds, with everything the card's
// version strip and the panel's Results section show: which batch, which picture of that batch, when, which file,
// where it lives (Library or a folder), its size, the model that answered and the exact words sent.
//
// Data (all stored by runners/generate.ts `ctx.addVersion`): `createdAt`, `label` (= file name), `meta.{name, url,
// folder, outputPath, width, height, model, __prompt, run, batchRun, batchTotal}`. `meta.batchRun` is an id
// (`<cardId>-<base36 time>`), NOT an ordinal: batches are numbered by the first `createdAt` of each distinct batchRun
// (oldest = Batch 1). A resumed batch keeps its batchRun, so its pictures stay one batch. Versions without a batchRun
// (imports, R10–R15 saves, layer edits) are their own one-picture batch.
//
// Rows come back NEWEST FIRST (the strip's order). `n` = the version's position counted from the oldest (1 = oldest),
// `of` = how many rows. Generate keeps 24 versions (variantCap): older pictures are no longer on the card — their files
// stay in the Library, so `of` counts what the card still holds.
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

export interface VersionRow {
  id: string;
  /** 1 = oldest version still on the card. */
  n: number;
  /** Versions on the card. */
  of: number;
  /** Batch ordinal (1 = oldest batch on the card). */
  batch: number;
  /** Distinct batches on the card. */
  batchOf: number;
  /** This picture's place in its batch (1-based, by save time). */
  pictureInBatch: number;
  /** Pictures the batch planned (`meta.batchTotal`), else how many of that batch the card holds. */
  batchSize: number;
  /** ms since epoch (`createdAt`). */
  at: number;
  /** File name (no folders). */
  name: string;
  /** 'Library' (public/generated) or the folder's display path. */
  where: string;
  library: boolean;
  /** Picture src the card can draw (`/generated/<file>` or the folder preview). */
  url?: string;
  /** Full path on disk for folder saves (`meta.outputPath`). */
  path?: string;
  w?: number;
  h?: number;
  /** Model id that answered (`meta.model`). */
  model?: string;
  /** Exact words sent (`meta.__prompt`). */
  prompt?: string;
  /** The version is the one the card shows. */
  front: boolean;
  /** Text output instead of a picture. */
  text?: boolean;
  /** R19 FIX Q7: a Cut piece (`meta.cut.piece/of`); `picture` / `pictures` when one run cut several pictures. */
  piece?: { n: number; of: number; picture?: number; pictures?: number };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** Last path segment, without a query string. */
export function baseName(p: string): string {
  const clean = p.split(/[?#]/)[0];
  const parts = clean.split(/[\\/]/);
  try { return decodeURIComponent(parts[parts.length - 1] || clean); } catch { return parts[parts.length - 1] || clean; }
}

function fileNameOf(v: NodeVariant): string {
  const m = v.meta ?? {};
  return str(m.name) ?? (str(m.outputPath) ? baseName(m.outputPath as string) : undefined)
    ?? (str(m.url) ? baseName(m.url as string) : undefined)
    ?? (v.image && !v.image.startsWith('data:') ? baseName(v.image) : undefined)
    ?? v.label ?? `Version ${v.version ?? ''}`.trim();
}

/** Library = saved under public/generated (url `/generated/…`), or no folder recorded. */
function whereOf(v: NodeVariant): { where: string; library: boolean } {
  const m = v.meta ?? {};
  const url = str(m.url) ?? (v.image && !v.image.startsWith('data:') ? v.image : undefined);
  const folder = str(m.folder);
  const outputPath = str(m.outputPath);
  if (folder && !(url ?? '').startsWith('/generated/')) return { where: folder, library: false };
  if (outputPath && !(url ?? '').startsWith('/generated/') && !/[\\/]public[\\/]generated[\\/]/.test(outputPath)) {
    const dir = outputPath.replace(/[\\/][^\\/]*$/, '');
    return { where: dir || outputPath, library: false };
  }
  return { where: 'Project folder', library: true };  // R17 FIX M7: the project's own folder
}

/** Every version the card holds, newest first, with batch / time / file / place. Pure; cheap (O(n log n), n ≤ 24). */
export function versionRows(node: Pick<PipelineNode, 'variants' | 'activeVariantId'> | null | undefined): VersionRow[] {
  const variants = (node?.variants ?? []).filter((v) => v && (v.image || v.text !== undefined));
  if (!variants.length) return [];
  // Oldest first by createdAt; ties keep the reverse of the array order (variants[0] = newest by convention).
  const indexed = variants.map((v, i) => ({ v, i }));
  const oldest = [...indexed].sort((a, b) => (a.v.createdAt ?? 0) - (b.v.createdAt ?? 0) || b.i - a.i);
  const batchKey = (v: NodeVariant, i: number): string => str(v.meta?.batchRun) ?? `solo:${v.id ?? i}`;
  const batchOrder = new Map<string, number>();
  const inBatch = new Map<string, number>();
  const pictureNo = new Map<NodeVariant, number>();
  for (const { v, i } of oldest) {
    const k = batchKey(v, i);
    if (!batchOrder.has(k)) batchOrder.set(k, batchOrder.size + 1);
    const c = (inBatch.get(k) ?? 0) + 1;
    inBatch.set(k, c);
    pictureNo.set(v, c);
  }
  // R19 FIX Q7: Cut pieces — which picture of the run each piece came from (order of first appearance per batch).
  const cutSources = new Map<string, string[]>();
  const cutSourceOf = (v: NodeVariant): string | undefined => {
    const c = (v.meta as Record<string, unknown> | undefined)?.cut as { source?: { nodeId?: string; variantId?: string } } | undefined;
    return c ? `${c.source?.nodeId ?? ''}:${c.source?.variantId ?? ''}` : undefined;
  };
  for (const { v, i } of oldest) {
    const src = cutSourceOf(v);
    if (src === undefined) continue;
    const list = cutSources.get(batchKey(v, i)) ?? [];
    if (!list.includes(src)) list.push(src);
    cutSources.set(batchKey(v, i), list);
  }
  const pieceOf = (v: NodeVariant, k: string): VersionRow['piece'] => {
    const c = (v.meta as Record<string, unknown> | undefined)?.cut as { piece?: unknown; of?: unknown; picture?: unknown; pictures?: unknown } | undefined;
    const n = num(c?.piece); const of = num(c?.of);
    if (!n || !of) return undefined;
    // fix-cut writes meta.cut.picture / pictures; older pieces: derive them from the run's distinct sources.
    if (num(c?.pictures)) return num(c?.pictures)! > 1 ? { n, of, picture: num(c?.picture) ?? 1, pictures: num(c?.pictures) } : { n, of };
    const list = cutSources.get(k) ?? [];
    return list.length > 1 ? { n, of, picture: list.indexOf(cutSourceOf(v)!) + 1, pictures: list.length } : { n, of };
  };
  const front = node?.activeVariantId ?? variants[0]?.id;
  const rows = oldest.map(({ v, i }, idx): VersionRow => {
    const m = v.meta ?? {};
    const k = batchKey(v, i);
    const { where, library } = whereOf(v);
    const url = str(m.url) ?? (v.image && !v.image.startsWith('data:') ? v.image : undefined);
    return {
      id: v.id,
      n: idx + 1,
      of: oldest.length,
      batch: batchOrder.get(k)!,
      batchOf: batchOrder.size,
      pictureInBatch: pictureNo.get(v)!,
      batchSize: Math.max(num(m.batchTotal) ?? 0, inBatch.get(k) ?? 1),
      at: v.createdAt ?? 0,
      name: fileNameOf(v),
      where,
      library,
      url: url ?? v.image,
      path: str(m.outputPath),
      w: num(m.width),
      h: num(m.height),
      model: str(m.model),
      prompt: str(m.__prompt),
      front: v.id === front,
      ...(v.image ? {} : { text: true }),
      ...(pieceOf(v, k) ? { piece: pieceOf(v, k) } : {}),
    };
  });
  return rows.reverse();
}

/** "19 Dec 11:52" — or "today 11:52" / "yesterday 11:52" relative to `now`. */
export function whenText(at: number, now = Date.now()): string {
  if (!at) return '';
  const d = new Date(at);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (t: number) => { const x = new Date(t); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };
  if (day(at) === day(now)) return `today ${hm}`;
  if (day(at) === day(now - 86_400_000)) return `yesterday ${hm}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sameYear = new Date(now).getFullYear() === d.getFullYear();
  return `${d.getDate()} ${months[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`} ${hm}`;
}

/** "Batch 2 of 2" + " · picture 1 of 3" when the batch made several. Cut pieces: "Piece 3 of 9" / "Picture 2 of 3 · piece 3 of 9". */
export function batchText(r: Pick<VersionRow, 'batch' | 'batchOf' | 'pictureInBatch' | 'batchSize'> & Partial<Pick<VersionRow, 'piece'>>): string {
  if (r.piece) return r.piece.pictures && r.piece.pictures > 1 ? `Picture ${r.piece.picture} of ${r.piece.pictures} · piece ${r.piece.n} of ${r.piece.of}` : `Piece ${r.piece.n} of ${r.piece.of}`;
  const b = `Batch ${r.batch} of ${r.batchOf}`;
  return r.batchSize > 1 ? `${b} · picture ${r.pictureInBatch} of ${r.batchSize}` : b;
}

/** R17 FIX M6 (ADV-06): the last file the card saved = its NEWEST picture version (not the shown one). */
export function lastSaved(rows: readonly VersionRow[]): { name: string; where: string } | null {
  const r = rows.find((x) => !x.text);
  return r ? { name: r.name, where: r.where } : null;
}

// ── R17 FIX M6 (BRK-07): a version whose file is gone says so ─────────────────────────────────────────────────
// The browser is the only judge (an <img> error); the card's thumbnail and face picture report here, and every view of
// the same url (strip, face, info line) reads the same answer. A later successful load clears it.
const MISSING = new Set<string>();
const missingListeners = new Set<() => void>();
let missingVersion = 0;

/** An <img> of `url` failed (true) or loaded (false). */
export function noteFileMissing(url: string | undefined, missing: boolean): void {
  if (!url) return;
  if (missing === MISSING.has(url)) return;
  if (missing) MISSING.add(url); else MISSING.delete(url);
  missingVersion += 1;
  missingListeners.forEach((fn) => fn());
}
export const isFileMissing = (url: string | undefined): boolean => !!url && MISSING.has(url);
export function subscribeMissingFiles(fn: () => void): () => void {
  missingListeners.add(fn);
  return () => { missingListeners.delete(fn); };
}
export const missingFilesVersion = (): number => missingVersion;

/** "File missing — <name>" (the card's words for a version whose file is gone). */
export const missingText = (name: string): string => `File missing — ${name}`;

/** One line for the strip / Results row: "2 / 2 · Batch 2 of 2 · today 11:52 · Library · <file>". */
export function versionLine(r: VersionRow, now = Date.now()): string {
  return [`${r.n} / ${r.of}`, batchText(r), whenText(r.at, now), r.where, r.name].filter(Boolean).join(' · ');
}
