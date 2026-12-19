// W10 lane `generate` — output file names (PURE: no fs, no store). Shared by the Generate preview (panel), the
// plan (lib/pipeline/generatePlan.ts) and the server save (lib/files/saveOutput.ts), so the name the user sees is the
// name that is written (only a clash adds `_2`, `_3`… on the server — never an overwrite).
//
// Tokens: {project} {node} {name} {n} {v} {var} {date} {time} {sku} + every list-variable name ({bg}, {angle}…).
// {project}/{name}/{sku}/{var}/list names are substituted HERE first; the rest ({node} {n} {date} {time} {model})
// goes through Resize's `renderName` (lib/expand/geometry.ts) so both nodes behave the same.
//
// `{v}` (W10 fix lane fidelity) = the next free VERSION for that file name: it continues from the highest number
// already on disk for the same name (per item: SKU101_white_v3 exists → the next SKU101_white run writes _v4, while
// SKU102_white starts at _v1). `{n}` stays the run number across the batch. The stem keeps the literal `{v}` up to
// the server (lib/files/saveOutput.ts resolves it against the folder listing at write time); the plan predicts the
// number for the preview from the versions the node already holds (`nextVersion`).
import { renderName, sanitizeStem } from '@/lib/expand/geometry';
import { latinName } from './translit';

export const GENERATE_NAME_TEMPLATE = '{project}_{node}_{n}';

export const NAME_TOKENS = ['project', 'node', 'name', 'n', 'v', 'var', 'date', 'sku'] as const;

/** Literal version token kept inside a stem until the file is written. */
export const VERSION_TOKEN = '{v}';
const V_MARK = '%%V%%';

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
    v: V_MARK,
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
  return sanitizeStem(stem.replace(/([_-]){2,}/g, '$1').replace(/^[_-]+|[_-]+$/g, '')).split(V_MARK).join(VERSION_TOKEN);
}

/** Apply `fn` to the text around each `{v}` and keep the token (so cleaning never eats it). */
function aroundVersion(stem: string, fn: (part: string) => string): string {
  if (!stem.includes(VERSION_TOKEN)) return fn(stem);
  return stem.split(VERSION_TOKEN).map((part) => (part ? fn(part) : '')).join(VERSION_TOKEN);
}

export const hasVersionToken = (stem: string): boolean => String(stem ?? '').includes(VERSION_TOKEN);

/** Regex for "<before><digits><after>" (+ an optional `_2` clash suffix) with any extension. */
export function versionPattern(stem: string): RegExp {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const [before, ...rest] = String(stem ?? '').split(VERSION_TOKEN);
  // A second `{v}` in one name gets the same number: match it as digits too.
  const after = rest.map(esc).join('\\d+');
  return new RegExp(`^${esc(before)}(\\d+)${after}(?:_\\d+)?(?:\\.[A-Za-z0-9]{1,5})?$`, 'i');
}

/** Highest existing number + 1 for a stem with `{v}` among `names` (file names or stems). 1 when none. */
export function nextVersion(stem: string, names: Iterable<string>): number {
  if (!hasVersionToken(stem)) return 1;
  const re = versionPattern(stem);
  let max = 0;
  for (const name of names) {
    const m = re.exec(String(name ?? ''));
    if (m) max = Math.max(max, Number(m[1]) || 0);
  }
  return max + 1;
}

/** Stem with `{v}` filled. */
export function withVersion(stem: string, v: number): string {
  return String(stem ?? '').split(VERSION_TOKEN).join(String(Math.max(1, Math.floor(v) || 1)));
}

/**
 * public/generated only accepts plain ASCII names (sync + static serving) — lib/expand/server.ts's rule, accents
 * dropped (é → e). R15 FIX BRK-07: other scripts are spelled in Latin first (`latinName`: "Мара" → "Mara",
 * "김민준" → "gimminjun"; letters with no table keep a unique code), so a non-Latin name never vanishes.
 */
export function libraryStem(stem: string): string {
  const clean = (x: string) => latinName(x).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-');
  const raw = String(stem ?? '');
  // `{v}` survives (resolved when the file is written); everything around it follows the library rule.
  const s = aroundVersion(raw, clean).replace(/^[^A-Za-z0-9{]+/, '').slice(0, 150);
  return s && s !== VERSION_TOKEN ? s : s === VERSION_TOKEN ? `generated_${VERSION_TOKEN}` : 'generated';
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
  return aroundVersion(stem, (x) => x.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')) || 'image';
}


// ── R16 CARD (GN-6 / H9): the one "where and under which name" line, shared by the card face and the panel top ──

/** The slice of a Generate plan the output line reads (structural, so this file stays free of plan imports). */
export interface OutputLinePlan {
  names: { first: string; last: string; repeats?: number };
  folderLabel?: string;
  items?: { name?: string; stem?: string; ext?: string; originPath?: string }[];
}

/**
 * R16 FIX K5 (ADV-01/11): the names the next run REALLY writes, as the server resolved them against the library
 * (GET /api/pipeline/next-names → lib/files/saveOutput.ts `nextFreeNames`). `first`/`last` of the batch.
 */
export interface CheckedNames { first: string; last: string }

/** Most stems one next-names request carries (a GET query): longer batches ask for the first + last only. */
export const NEXT_NAMES_MAX = 60;

/**
 * The stems (with extension, `{v}` kept) to ask the server about for this plan, or null when the line does not name
 * the library (other folders are resolved at save time only). Batches longer than NEXT_NAMES_MAX send the first and
 * the last stem (with distinct stems they do not affect each other; a repeating name keeps the plan's guess).
 */
export function nextNamesQuery(plan: OutputLinePlan, params: Record<string, unknown> = {}): { stems: string[]; lastAt: number } | null {
  const items = plan.items ?? [];
  if (!items.length || !outputLine(plan, params).library) return null;
  const stems = items.map((it) => `${it.stem ?? it.name ?? ''}.${it.ext ?? 'webp'}`);
  if (stems.some((x) => x.startsWith('.'))) return null;
  if (stems.length <= NEXT_NAMES_MAX) return { stems, lastAt: stems.length - 1 };
  if ((plan.names?.repeats ?? 0) > 0) return { stems: [stems[0]], lastAt: -1 };
  return { stems: [stems[0], stems[stems.length - 1]], lastAt: 1 };
}

/** Answer of the server (names in request order) → first / last of the batch. Null when it does not fit the query. */
export function checkedNamesFrom(query: { stems: string[]; lastAt: number }, names: unknown): CheckedNames | null {
  if (!Array.isArray(names) || names.length !== query.stems.length || !names.every((n) => typeof n === 'string' && n)) return null;
  return { first: names[0] as string, last: query.lastAt >= 0 ? (names[query.lastAt] as string) : '' };
}

// ── R17 FIX FACE (M6 / ADV-03): file names are never cut before the part that differs ─────────────────────────

/**
 * Split a file name for a MIDDLE ellipsis: `tail` = the part that tells sibling files apart (the run / clash numbers
 * + extension, e.g. "_4.png", "_1_2.webp"; else the last 8 characters) and is always drawn; `head` = the rest, which
 * the UI may cut with "…". `head + tail === name`. Pure.
 */
export function nameParts(name: string): { head: string; tail: string } {
  const s = String(name ?? '');
  const m = /(?:[_-]\d+)+(?:\.[A-Za-z0-9]{1,5})?$/.exec(s) ?? /\.[A-Za-z0-9]{1,5}$/.exec(s);
  let at = m ? m.index : s.length;
  // Keep at least 8 characters in the tail (an extension alone does not tell files apart).
  at = Math.max(0, Math.min(at, s.length - 8));
  return { head: s.slice(0, at), tail: s.slice(at) };
}

/** Plain-text middle ellipsis (titles, narrow rows): keeps `nameParts().tail`, cuts the head to fit `max` chars. */
export function middleEllipsis(name: string, max = 28): string {
  const s = String(name ?? '');
  if (s.length <= max) return s;
  const { head, tail } = nameParts(s);
  const room = Math.max(1, max - tail.length - 1);
  return `${head.slice(0, room)}…${tail}`;
}

/** R17 FIX M6: the last file a card saved (its newest picture version), for "Saved <last file> · next <name>". */
export interface SavedFile { name: string; where?: string }

export interface OutputLine {
  /** Next file name (first of the batch), e.g. "Paris_Generate_1.webp". '' when nothing will be saved. */
  name: string;
  /** R17 FIX M6: next file (first of the batch) alone, and how many more the batch writes after it. */
  next?: string;
  more?: number;
  /** R17 FIX M6: the last file this card saved (newest version), when known. */
  saved?: string;
  /** Where it goes: "Library" (flat project library, H9) or the real folder. */
  where: string;
  /** Visible line: "Library · Paris_Generate_1.webp" / "Library · Paris_1.webp … Paris_6.webp". */
  text: string;
  /** Hover / screen-reader sentence (says the name is a preview and nothing is overwritten). */
  title: string;
  /** Files this batch writes. */
  files: number;
  /** True when the line names the library (project folder). */
  library: boolean;
}

/**
 * GN-6 / H9: `outputLine(plan, params)` — one truth for the card face and the panel header. The library is flat (a
 * sub-folder becomes a name prefix), so the place reads "Library", never "<project>/Generated". `params.saveTo` picks
 * the place; Same folder / Sub-folder with pictures that have no folder on this machine (imports) also land in the
 * library — exactly what the plan's stems already say.
 */
export function outputLine(plan: OutputLinePlan, params: Record<string, unknown> = {}, checked?: CheckedNames | null, saved?: SavedFile | null): OutputLine {
  const line = outputLineNext(plan, params, checked);
  if (!saved?.name) return line;
  // R17 FIX M6 (ADV-06): the LAST saved file first, then the next name — the next names are never read as saved files.
  const savedWhere = saved.where && saved.where !== line.where ? ` in ${saved.where}` : '';
  const text = line.name ? `Saved ${saved.name} · next ${line.next}${line.more ? ` +${line.more} more` : ''}` : `Saved ${saved.name}`;
  return { ...line, saved: saved.name, text, title: `Last saved: ${saved.name}${savedWhere}. ${line.title}` };
}

function outputLineNext(plan: OutputLinePlan, params: Record<string, unknown> = {}, checked?: CheckedNames | null): OutputLine {
  const items = plan.items ?? [];
  const files = items.length;
  const guessFirst = plan.names?.first ?? '';
  const saveTo = typeof params.saveTo === 'string' && params.saveTo ? params.saveTo : 'project';
  const folder = typeof params.folder === 'string' ? params.folder.trim() : '';
  const sub = cleanSubfolderText(params.subfolder);
  const noOrigin = items.length > 0 && items.every((it) => !it.originPath);
  const library = saveTo === 'project' || ((saveTo === 'same' || saveTo === 'subfolder') && noOrigin);
  // R16 FIX K5: the server's answer wins (a taken `_1` → `_1_2`); the plan's guess only until it arrives.
  const useChecked = !!(checked?.first && guessFirst && library);
  const first = useChecked ? checked!.first : guessFirst;
  const last = useChecked && checked!.last ? checked!.last : (plan.names?.last ?? '');
  // R17 FIX M7 (panel P3): a project save is listed under Projects › <project> — the "Project folder" ("Library" = the
  // Explorer's shared folder only).
  const where = library ? 'Project folder'
    : saveTo === 'folder' ? (folder || 'the folder you choose')
    : saveTo === 'same' ? 'the picture’s folder'
    : `sub-folder “${sub || 'generated'}” beside the picture`;
  if (!first) {
    return { name: '', where, text: `${where} · no file yet`, title: `Saves to ${where} — nothing to save until the card can run.`, files: 0, library };
  }
  const name = files > 1 && last && last !== first ? `${first} … ${last}` : first;
  const repeats = plan.names?.repeats ?? 0;
  const title = `Next file${files > 1 ? `s (${files})` : ''}: ${files > 1 && last !== first ? `${first} to ${last}` : first} in ${where}`
    + (useChecked
      ? ` — the name${files > 1 ? 's' : ''} the next run writes, checked against the project folder`
        + (first !== guessFirst ? ` (${guessFirst} is taken)` : '') + '; nothing is overwritten.'
      : ' — a preview of the next free name; a taken name gets _2, nothing is overwritten.')
    + (repeats > 0 ? ` ${repeats} name${repeats > 1 ? 's repeat' : ' repeats'} in this batch.` : '');
  return { name, where, text: `${where} · ${name}`, title, files, library, next: first, more: Math.max(0, files - 1) };
}
