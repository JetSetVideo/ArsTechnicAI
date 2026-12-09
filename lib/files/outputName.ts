// W10 lane `generate` — output file names (PURE: no fs, no store). Shared by the Generate preview (panel), the
// plan (lib/pipeline/generatePlan.ts) and the server save (lib/files/saveOutput.ts), so the name the user sees is the
// name that is written (only a clash adds `_2`, `_3`… on the server — never an overwrite).
//
// Tokens: {project} {node} {name} {n} {var} {date} {time} {sku} + every list-variable name ({bg}, {angle}…).
// {project}/{name}/{sku}/{var}/list names are substituted HERE first; the rest ({node} {n} {date} {time} {model} {v})
// goes through Resize's `renderName` (lib/expand/geometry.ts) so both nodes behave the same.
import { renderName, sanitizeStem } from '@/lib/expand/geometry';

export const GENERATE_NAME_TEMPLATE = '{project}_{node}_{n}';

export const NAME_TOKENS = ['project', 'node', 'name', 'n', 'var', 'date', 'sku'] as const;

export interface OutputNameTokens {
  project?: string;
  node?: string;
  /** Picture / item name (file stem of the batch item, else the node title). */
  name?: string;
  /** 1-based run number across the whole batch. */
  n: number;
  /** List-variable values of this run, e.g. { bg: 'white' }. */
  vars?: Record<string, string>;
  model?: string;
  now?: Date;
}

/** "SKU101_back.png" → "SKU101_back"; URLs and paths → last segment. */
export function fileStem(name: string): string {
  const last = String(name ?? '').split(/[\\/]/).pop() ?? '';
  return last.replace(/\.[A-Za-z0-9]{1,5}$/, '');
}

/** `{sku}` = the file-name prefix before the first `_` (SKU101_back → SKU101), else the whole stem. */
export function skuOf(name: string): string {
  const stem = fileStem(name);
  const i = stem.indexOf('_');
  return i > 0 ? stem.slice(0, i) : stem;
}

/** Value text safe inside a file name: "white marble" → "white-marble". */
export function tokenText(v: unknown): string {
  return String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

/** Render a Generate file stem (no extension). Unknown tokens stay literal, like Resize. */
export function renderOutputStem(template: unknown, t: OutputNameTokens): string {
  const tpl = typeof template === 'string' && template.trim() ? template.trim() : GENERATE_NAME_TEMPLATE;
  const vars = t.vars ?? {};
  const pre: Record<string, string> = {
    project: tokenText(t.project) || 'project',
    name: tokenText(fileStem(t.name ?? '')) || tokenText(t.node) || 'picture',
    sku: tokenText(skuOf(t.name ?? '')) || 'item',
    var: Object.values(vars).map(tokenText).filter(Boolean).join('-'),
  };
  for (const [k, v] of Object.entries(vars)) if (/^\w+$/.test(k) && !(k in pre)) pre[k] = tokenText(v);
  // One pass so substituted values are never re-read as tokens. `{name}` is resolved here (renderName's {name}
  // would keep the raw value); {node}/{n}/{date}/{time}/{model} are left for renderName.
  const first = tpl.replace(/\{(\w+)\}/g, (m, key: string) => (key in pre ? pre[key] : m));
  const stem = renderName(first, { name: pre.name, w: 0, h: 0, n: t.n, node: t.node ?? 'generate', model: t.model, now: t.now });
  // An empty {var} can leave "a__b" or a trailing "_": tidy separators.
  return sanitizeStem(stem.replace(/([_-]){2,}/g, '$1').replace(/^[_-]+|[_-]+$/g, ''));
}

/** public/generated only accepts plain ASCII names (sync + static serving) — lib/expand/server.ts's rule, accents dropped (é → e). */
export function libraryStem(stem: string): string {
  const s = String(stem ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 150);
  return s || 'generated';
}

/** A typed sub-folder ("shop/", "ep04") → one clean segment, '' when empty. No traversal. */
export function cleanSubfolderText(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/^[/\\]+|[/\\]+$/g, '') : '';
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 80);
}

export type OutputFormat = 'webp' | 'png' | 'jpg';
export const outputFormat = (v: unknown): OutputFormat => (v === 'png' || v === 'jpg' ? v : 'webp');

/**
 * The file name the project library gets: the sub-folder becomes a name prefix there ("shop-SKU101_white"),
 * because library files are flat names (device sync). Real folders keep the sub-folder as a folder.
 */
export function finalStem(stem: string, saveTo: string, subfolder: unknown): string {
  const sub = cleanSubfolderText(subfolder);
  if (saveTo === 'project') return libraryStem(sub ? `${sub}-${stem}` : stem);
  return sanitizeStem(stem);
}
