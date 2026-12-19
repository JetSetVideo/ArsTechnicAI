// ─────────────────────────────────────────────────────────────────────────────
// R18 lane FACE (N5: RS-2, RS-3, RS-4) — the Resize card face, PURE half (no React, no store): importable in vitest.
//
//   • `resizeMode(params)`      the mode word (Extend · Fit · Zoom · Scale) = PLAN's `resizeMode` (lib/expand/plan.ts).
//   • `resizeSentence(...)`     "‹Fit› to ‹16:9› ‹2K›" / "‹Extend› to ‹16:9› ‹2K› with ‹model›" — the words as data.
//   • `resizeFacts(...)`        the facts line = PLAN `resizePlan().facts` = `planLine()` (SPEC N5) — replaces the catalog subtitle on the card.
//   • `plannedFrame(...)`       what the face draws before a run: the source rect + the target frame in canvas px,
//                               and which area is NEW (Extend, hatched) or CUT (Fit/Zoom, dimmed).
//   • `cantShowReason(...)`     the visible "Can't show it here — <reason>" words for a result picture that fails to load.
// Never a price here (SPEC N5 / R17 L1): prices live on the toolbar Run/confirm and in the model menu.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { parseSourceLines } from '@/lib/expand/client';
import { resizeSettings, type ResizeSettings } from '@/lib/expand/resize';
import { resizeMode as planMode, resizeModel as planModel, resizePlan, type ResizeMode } from '@/lib/expand/plan';

export type { ResizeMode };

const MODE_WORD: Record<ResizeMode, string> = { extend: 'Extend', fit: 'Fit', zoom: 'Zoom', scale: 'Scale' };
const MODE_HELP: Record<ResizeMode, string> = {
  extend: 'Extend — the AI model invents the new area around your picture',
  fit: 'Fit — fit the picture to the format (free, no AI model)',
  zoom: 'Zoom — crop in on the area you choose (free, no AI model)',
  scale: 'Scale — same shape, another size (free, no AI model)',
};

/** The card's mode = PLAN's `resizeMode` (stored `fit`: extend → Extend, crop|fit → Fit, zoom → Zoom, scale → Scale). */
export function resizeMode(params: Record<string, unknown> | undefined): ResizeMode {
  return planMode(params);
}

/** The model API id an Extend card calls (PLAN: stored `model`, missing = Pro, the pre-R18 default); null when free. */
export function resizeModelId(params: Record<string, unknown> | undefined): string | null {
  return planModel(params);
}

export const modeWord = (m: ResizeMode): string => MODE_WORD[m];
export const modeHelp = (m: ResizeMode): string => MODE_HELP[m];
export const modeIsFree = (m: ResizeMode): boolean => m !== 'extend';

/** The inspector field a face word opens (ResizePanel field ids are `resize-<node>-<param>`). */
export type ResizeFaceField = 'mode' | 'fit' | 'ratio' | 'outputSize' | 'model' | 'sources' | 'image' | 'saveTo';

export interface ResizeWord {
  field: ResizeFaceField;
  /** Small connecting word drawn before the chip ("to", "with"). */
  lead?: string;
  text: string;
  /** Accessible name / tooltip — says what the click does. */
  label: string;
  dim?: boolean;
}

export interface ResizeSentence {
  mode: ResizeMode;
  words: ResizeWord[];
  /** Free modes: the plain words that stand where the model chip would be. */
  free?: string;
}

function ratioWord(s: ResizeSettings): string | null {
  if (s.ratio === 'keep') return null;
  if (s.ratio === 'custom') return `${s.customRatio[0]}:${s.customRatio[1]}`;
  return s.ratio;
}

function sizeWord(s: ResizeSettings): string {
  if (s.legacy) return 'its old size';
  if (s.outputSize === 'source') return 'source pixels';
  if (s.outputSize === 'exact') return `${Math.round(s.exact.w)} × ${Math.round(s.exact.h)}`;
  return s.outputSize;
}

/** "‹Fit› ‹4 pictures› to ‹16:9› ‹2K›" / "‹Extend› to ‹16:9› ‹2K› with ‹model›" — the model word is drawn as the ModelChip. */
export function resizeSentence(params: Record<string, unknown> | undefined, ctx: { pictures?: number; modelName?: string } = {}): ResizeSentence {
  const p = params ?? {};
  const mode = resizeMode(p);
  const s = resizeSettings(p);
  const words: ResizeWord[] = [];
  const modeField: ResizeFaceField = 'mode'; // PANEL's Mode chip row (`data-resize-param="mode"`)
  words.push({ field: modeField, text: MODE_WORD[mode], label: `${MODE_HELP[mode]}. Change the mode in the inspector.` });
  const n = Math.max(0, Math.floor(ctx.pictures ?? 0));
  if (n > 1) words.push({ field: 'image', text: `${n} pictures`, label: `${n} pictures will be resized, one result each. See them in the inspector.` });
  const r = ratioWord(s);
  if (r && mode !== 'scale') words.push({ field: 'ratio', lead: 'to', text: r, label: `Format ${r} — change the shape in the inspector.` });
  const size = sizeWord(s);
  words.push({ field: 'outputSize', lead: r && mode !== 'scale' ? undefined : 'to', text: size, label: `Output size ${size} — change it in the inspector.` });
  if (mode === 'extend') {
    const name = ctx.modelName || 'a model';
    words.push({ field: 'model', lead: 'with', text: name, label: `Model ${name} — choose another one` });
    return { mode, words };
  }
  return { mode, words, free: 'free — no AI model' };
}

/** Source picture as the card knows it (sizes from the version meta, else measured once by the face). */
export interface FaceSource {
  w: number;
  h: number;
}

/**
 * SPEC N5: the facts line that replaces the subtitle = PLAN's `resizePlan(...).facts` (= `planLine()`) for the card's
 * real settings and the wired picture's size. No size known yet → what the card still needs, in plain words.
 */
export function resizeFacts(params: Record<string, unknown> | undefined, src: FaceSource | null, ctx: { pictures?: number; listed?: number; counted?: number | null } = {}): string {
  const p = params ?? {};
  const s = resizeSettings(p);
  if (!src || !(src.w > 0 && src.h > 0)) {
    const listed = Math.max(0, ctx.listed ?? 0);
    const shape = ratioWord(s) ?? 'original shape';
    // R18 FIX O1 (MONEY P-UX-3): a listed FOLDER counts its pictures (owner-only count), not its lines.
    if (listed > 0) {
      const counted = ctx.counted;
      if (counted === undefined) return `${listed} picture${listed > 1 ? 's' : ''} listed in Source · ${shape} · ${sizeWord(s)}`;
      if (counted === null) return `Counting the folder… · ${shape} · ${sizeWord(s)}`;
      return `${counted} picture${counted === 1 ? '' : 's'} in Source · ${shape} · ${sizeWord(s)}`;
    }
    return `Wire a picture into Image · ${shape} · ${sizeWord(s)}`;
  }
  const line = resizePlan({ w: src.w, h: src.h }, p).facts;
  const n = ctx.pictures ?? 0;
  return n > 1 ? `${line} · first of ${n} pictures` : line;
}

export interface Box { x: number; y: number; w: number; h: number }

export interface PlannedFrame {
  mode: ResizeMode;
  /** SVG viewBox (canvas px): the union of the frame and the picture, so both are whole on the card. */
  view: Box;
  /** The target frame (= output canvas). */
  frame: Box;
  /** Where the source picture lands (may reach past the frame = the cut part). */
  picture: Box;
  /** Extend: the model invents frame − picture; Fit/Zoom: picture − frame is cut away; Fit with bands: colour bands. */
  area: 'new' | 'cut' | 'bands' | 'none';
  /** Share of the frame the model invents (Extend) or share of the picture cut away (Fit/Zoom), 0..1. */
  share: number;
}

/** The planned frame for the card (no request: `resizeLayout` = what the server renders). */
export function plannedFrame(params: Record<string, unknown> | undefined, src: FaceSource): PlannedFrame | null {
  if (!(src.w > 0 && src.h > 0)) return null;
  const p = params ?? {};
  let plan: ReturnType<typeof resizePlan>;
  try { plan = resizePlan({ w: src.w, h: src.h }, p); } catch { return null; }
  const mode = plan.mode;
  const frame: Box = { x: 0, y: 0, w: plan.canvas.w, h: plan.canvas.h };
  const picture: Box = { ...plan.rect };
  const x0 = Math.min(frame.x, picture.x);
  const y0 = Math.min(frame.y, picture.y);
  const x1 = Math.max(frame.x + frame.w, picture.x + picture.w);
  const y1 = Math.max(frame.y + frame.h, picture.y + picture.h);
  const view: Box = { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  const ix = Math.max(0, Math.min(frame.w, picture.x + picture.w) - Math.max(0, picture.x));
  const iy = Math.max(0, Math.min(frame.h, picture.y + picture.h) - Math.max(0, picture.y));
  const inter = ix * iy;
  const frameArea = Math.max(1, frame.w * frame.h);
  const picArea = Math.max(1, picture.w * picture.h);
  const uncovered = 1 - inter / frameArea;
  const cut = 1 - inter / picArea;
  let area: PlannedFrame['area'] = 'none';
  let share = 0;
  if (uncovered > 0.002) {
    area = mode === 'extend' ? 'new' : 'bands';
    share = uncovered;
  } else if (cut > 0.002) {
    area = 'cut';
    share = cut;
  }
  return { mode, view, frame, picture, area, share };
}

/** "38 % new" / "12 % cut" / "" — read next to the planned frame (never a price). */
export function frameNote(f: PlannedFrame | null): string {
  if (!f || f.area === 'none') return '';
  const pct = Math.max(1, Math.round(f.share * 100));
  if (f.area === 'new') return `${pct} % new, made by the model`;
  if (f.area === 'bands') return `${pct} % bands`;
  return `${pct} % trimmed`;
}

// ── R18 FIX lane UX (O10): crop vs extend at a glance — the caption OUTSIDE the picture, one word per kind ─────────

export interface FrameLegend {
  /** new = made by the model (hatched) · bands = flat colour · cut = dimmed, cut away · none = nothing added or cut. */
  kind: PlannedFrame['area'];
  text: string;
}

function colourWord(c: unknown): string {
  const v = typeof c === 'string' ? c.trim().toLowerCase() : '';
  if (!v || v === '#000' || v === '#000000') return 'black';
  if (v === '#fff' || v === '#ffffff') return 'white';
  return v;
}

/**
 * O10: the caption drawn UNDER the planned frame (never over the area it names). `enlarge` = picture px / source px.
 * Extend with nothing to add says so ("nothing to make — the picture already fills the frame"); a Fit/Zoom that cuts
 * nothing says it only changes the size (ADV-06). Pure.
 */
export function frameLegend(f: PlannedFrame | null, ctx: { src?: FaceSource; params?: Record<string, unknown> } = {}): FrameLegend | null {
  if (!f) return null;
  const pct = Math.max(1, Math.round(f.share * 100));
  if (f.area === 'new') return { kind: 'new', text: `${pct} % new — made by the model` };
  if (f.area === 'bands') return { kind: 'bands', text: `${pct} % ${colourWord(ctx.params?.fitColour)} bands — nothing trimmed` };
  if (f.area === 'cut') return { kind: 'cut', text: `${pct} % trimmed` };
  if (f.mode === 'extend') return { kind: 'none', text: 'Nothing to make — it already fills the frame' };
  const k = ctx.src && ctx.src.w > 0 ? f.picture.w / ctx.src.w : 1;
  const size = k > 1.05 ? `only enlarged ${Math.round(k * 10) / 10}×` : k < 0.95 ? `only shrunk to ${Math.round(k * 100)} %` : 'nothing changes';
  if (f.mode === 'scale') return { kind: 'none', text: `Same shape — ${size}` };
  return { kind: 'none', text: `Same shape — nothing trimmed, ${size}` };
}

/**
 * O10 (ADV-05): the facts line's SHORT card form that fits one line — "2048 × 1152 · 25 % cut" / "2048 × 2048 · 44 %
 * new" / "2048 × 1152 · enlarged 1.5×". The full `resizeFacts` line stays in the tooltip. Pure.
 */
export function resizeFactsShort(params: Record<string, unknown> | undefined, src: FaceSource | null, ctx: { pictures?: number; listed?: number; counted?: number | null } = {}): string {
  const p = params ?? {};
  if (!src || !(src.w > 0 && src.h > 0)) return resizeFacts(p, null, ctx);
  let plan: ReturnType<typeof resizePlan>;
  try { plan = resizePlan({ w: src.w, h: src.h }, p); } catch { return resizeFacts(p, src, ctx); }
  const f = plannedFrame(p, src);
  const size = `${plan.canvas.w} × ${plan.canvas.h}`;
  const k = Math.round(plan.enlarge * 10) / 10;
  let what: string;
  if (f && f.area === 'new') what = `${Math.max(1, Math.round(f.share * 100))} % new`;
  else if (f && f.area === 'cut') what = `${Math.max(1, Math.round(f.share * 100))} % trimmed`;
  else if (f && f.area === 'bands') what = `${Math.max(1, Math.round(f.share * 100))} % bands`;
  else if (plan.mode === 'extend') what = 'nothing to make';
  else what = k > 1.05 ? `enlarged ${k}×` : k < 0.95 ? `shrunk to ${Math.round(plan.enlarge * 100)} %` : 'same size';
  const n = ctx.pictures ?? 0;
  return `${size} · ${what}${n > 1 ? ` · ${n} pictures` : ''}`;
}

/**
 * SPEC N1/N5: words for a result picture that does not load — "Can't show it here — <reason>". `status`/`error` come
 * from a GET on the same URL (the save-output route answers JSON); 0 = no answer (offline, or not an app route).
 */
export function cantShowReason(status: number, error?: string): string {
  const e = (error ?? '').trim();
  if (status === 403) return 'only the computer that saved it can show it';
  if (/system folders are off limits/i.test(e)) return 'the app may not read that folder';
  if (/only pictures this app saved/i.test(e)) return 'it was saved before the app kept track of its files — run it again to show it';
  if (/not a picture|not an image/i.test(e)) return 'the file is not a picture';
  if (/not there any more|no longer there|not found/i.test(e)) return 'the file is no longer in its folder';
  if (status === 404) return 'the file is no longer in its folder';
  if (status === 0) return 'the picture could not be read';
  return e ? e.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase()) : 'the picture could not be read';
}

export const CANT_SHOW = "Can't show it here";
export const cantShowText = (reason: string): string => `${CANT_SHOW} — ${reason}`;

// ── The wired source as a short selector key (perf: compared by value, never a data URL) ──

function pictured(from: PipelineNode): NodeVariant[] {
  if (PIPELINE_NODE_DEFS[from.type]?.execution === 'import') return from.variants.filter((v) => !!v.image);
  const front = from.variants.find((v) => v.id === from.activeVariantId) ?? from.variants[0];
  return front?.image ? [front] : [];
}

const metaNum = (v: NodeVariant | undefined, k: string): number => {
  const n = Number(v?.meta?.[k]);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** R18 FIX O10 / UX P1: a new Resize card Fits to a format DIFFERENT from its picture — square → 16:9, anything else → 1:1. */
export function newCardRatio(w: number, h: number): string {
  const r = w / h;
  return Math.abs(r - 1) < 0.05 ? '16:9' : '1:1';
}

/**
 * R18 FIX O10 / UX P1: the ratio a wire landing on a still-untouched Resize card should set (null = leave it alone).
 * Only `image-expand` ← its `image` port, no versions, ratio still the catalog default '16:9', `__ratioAuto !== false`,
 * and the source's first picture has a known `meta.width/height`. Never changes the catalog default (no re-key).
 */
export function autoRatioOnWire(to: PipelineNode | undefined, toPort: string, from: PipelineNode | undefined): string | null {
  if (!to || !from || to.type !== 'image-expand' || toPort !== 'image') return null;
  if (to.variants.length) return null;
  const p = to.params ?? {};
  if (p.ratio !== '16:9' || p.__ratioAuto === false || parseSourceLines(p.sources).length) return null;
  const first = pictured(from)[0];
  const w = metaNum(first, 'width');
  const h = metaNum(first, 'height');
  if (!(w > 0 && h > 0)) return null;
  const next = newCardRatio(w, h);
  return next === p.ratio ? null : next;
}

/** `W|<from>|<variant>|<w>|<h>|<count>` for a wired picture, `L|<n>` for listed paths, '' for nothing. Pure (tested). */
export function resizeSourceKey(nodeId: string, params: Record<string, unknown> | undefined, nodes: PipelineNode[], edges: PipelineEdge[]): string {
  const lines = parseSourceLines(params?.sources);
  if (lines.length) return `L|${lines.length}`;
  const edge = edges.find((e) => e.to === nodeId && e.toPort === 'image');
  const from = edge && nodes.find((n) => n.id === edge.from);
  if (!from) return '';
  const pics = pictured(from);
  const first = pics[0];
  if (!first) return `E|${from.id}`;
  return `W|${from.id}|${first.id}|${metaNum(first, 'width')}|${metaNum(first, 'height')}|${pics.length}`;
}

