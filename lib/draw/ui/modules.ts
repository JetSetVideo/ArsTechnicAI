/**
 * Module access for the Drawing Studio UI (lane `studio`).
 * The brush / doc / text / ai modules are built in parallel by other lanes. Each one is resolved
 * through a webpack context so a missing file never breaks the studio: the UI asks `mods()` and
 * shows a clear disabled state for anything that is not there yet. Types are the real modules' types.
 */
import type * as Curves from '../brush/curves';
import type * as Planner from '../brush/planner';
import type * as Rasterize from '../brush/rasterize';
import type * as BrushPresets from '../brush/presets';
import type * as Swatches from '../brush/swatches';
import type * as Doc from '../doc/doc';
import type * as Surfaces from '../doc/surfaces';
import type * as Composite from '../doc/composite';
import type * as HistoryMod from '../doc/history';
import type * as SelectionMod from '../doc/selection';
import type * as Persist from '../doc/persist';
import type * as Fonts from '../text/fonts';
import type * as Layout from '../text/layout';
import type * as Balloon from '../text/balloon';
import type * as TextRender from '../text/render';
import type * as TextPresets from '../text/presets';
import type * as Adapters from '../ai/adapters';
import type * as Run from '../ai/run';
import type * as Errors from '../ai/errors';

export interface DrawModules {
  curves: typeof Curves | null;
  planner: typeof Planner | null;
  rasterize: typeof Rasterize | null;
  brushPresets: typeof BrushPresets | null;
  swatches: typeof Swatches | null;
  doc: typeof Doc | null;
  surfaces: typeof Surfaces | null;
  composite: typeof Composite | null;
  history: typeof HistoryMod | null;
  selection: typeof SelectionMod | null;
  persist: typeof Persist | null;
  fonts: typeof Fonts | null;
  layout: typeof Layout | null;
  balloon: typeof Balloon | null;
  textRender: typeof TextRender | null;
  textPresets: typeof TextPresets | null;
  adapters: typeof Adapters | null;
  run: typeof Run | null;
  errors: typeof Errors | null;
}

interface WebpackContext { keys(): string[]; (id: string): unknown }
declare global {
  interface NodeRequire { context(dir: string, deep: boolean, filter: RegExp): WebpackContext }
}

const CTX: Record<'brush' | 'doc' | 'text' | 'ai', WebpackContext | null> = (() => {
  try {
    return {
      brush: require.context('../brush', false, /^\.\/(?!selftest)[\w-]+\.ts$/),
      doc: require.context('../doc', false, /^\.\/(?!selftest)[\w-]+\.ts$/),
      text: require.context('../text', false, /^\.\/(?!selftest)[\w-]+\.ts$/),
      ai: require.context('../ai', false, /^\.\/(?!selftest)[\w-]+\.ts$/),
    };
  } catch {
    return { brush: null, doc: null, text: null, ai: null };
  }
})();

const loadErrors: Record<string, string> = {};

function load<T>(area: keyof typeof CTX, file: string): T | null {
  const ctx = CTX[area];
  if (!ctx) return null;
  const key = ctx.keys().find((k) => k === `./${file}.ts` || k.endsWith(`/${file}.ts`));
  if (!key) return null;
  try {
    return ctx(key) as T;
  } catch (e) {
    loadErrors[`${area}/${file}`] = e instanceof Error ? e.message : String(e);
    return null;
  }
}

let cache: DrawModules | null = null;

export function mods(): DrawModules {
  if (cache) return cache;
  cache = {
    curves: load('brush', 'curves'),
    planner: load('brush', 'planner'),
    rasterize: load('brush', 'rasterize'),
    brushPresets: load('brush', 'presets'),
    swatches: load('brush', 'swatches'),
    doc: load('doc', 'doc'),
    surfaces: load('doc', 'surfaces'),
    composite: load('doc', 'composite'),
    history: load('doc', 'history'),
    selection: load('doc', 'selection'),
    persist: load('doc', 'persist'),
    fonts: load('text', 'fonts'),
    layout: load('text', 'layout'),
    balloon: load('text', 'balloon'),
    textRender: load('text', 'render'),
    textPresets: load('text', 'presets'),
    adapters: load('ai', 'adapters'),
    run: load('ai', 'run'),
    errors: load('ai', 'errors'),
  };
  return cache;
}

/** Which modules resolved (for the dev page, the board and `window.__drawStudio`). */
export function moduleStatus(): Record<string, boolean | string> {
  const m = mods();
  const out: Record<string, boolean | string> = {};
  for (const [k, v] of Object.entries(m)) out[k] = v ? true : (loadErrors[k] ?? false);
  for (const [k, v] of Object.entries(loadErrors)) out[`error:${k}`] = v;
  return out;
}

/** Optional exports that are not in the frozen contract (feature-detected). */
export function optionalExport<T>(mod: object | null, name: string): T | null {
  if (!mod) return null;
  const v = (mod as Record<string, unknown>)[name];
  return v === undefined ? null : (v as T);
}
