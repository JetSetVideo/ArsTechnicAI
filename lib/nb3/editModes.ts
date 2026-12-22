// ─────────────────────────────────────────────────────────────────────────────
// W9 — the 12-node "Edit pictures" family: modes, which fields each mode shows,
// and the instruction each Retouch-derived mode sends to Nano Banana 3.
//
// Pure + client-safe. Wording is Retouch's (lib/pipeline/retouch.ts, tested);
// lib/nb3/nodeOps.ts turns these into Nb3 calls, the panels and the inspector
// Edit tab read the same tables. OWNER: W9 lane `nodes`.
// ─────────────────────────────────────────────────────────────────────────────

import {
  RETOUCH_PRESERVE, buildRetouchInstruction, buildRetouchInstructionLoose, retouchOp, withoutPreserve,
} from '@/lib/pipeline/retouch';
import { PRESET_BY_ID, newShotId, type CameraShot } from '@/lib/camera/shots';
import { PIPELINE_NODE_DEFS, buildPrompt } from '@/lib/pipeline/catalog';

import { PICTURE_EDIT_FAMILY, PICTURE_EDIT_FAMILY_LABEL } from '@/lib/pipeline/nodes/editNodes';

export { PICTURE_EDIT_FAMILY, PICTURE_EDIT_FAMILY_LABEL };
export type PictureEditType = (typeof PICTURE_EDIT_FAMILY)[number];
export const isPictureEditType = (t: string): t is PictureEditType => (PICTURE_EDIT_FAMILY as readonly string[]).includes(t);

/** New W9 node types (Retouch-only tools) — run by the NB3 runner, shown by the NB3 panel. */
export const EDIT_NODE_TYPES = ['edit-time-weather', 'edit-character', 'edit-restyle'] as const;
export type EditNodeType = (typeof EDIT_NODE_TYPES)[number];
export const isEditNodeType = (t: string): t is EditNodeType => (EDIT_NODE_TYPES as readonly string[]).includes(t);

/** Mode param of each multi-mode node; the FIRST value is the default (= the behaviour before W9). */
export const MODE_PARAMS: Record<string, { param: string; values: { value: string; label: string }[] }> = {
  'nb3-edit': { param: 'action', values: [
    { value: 'edit', label: 'Edit' }, { value: 'fix', label: 'Fix flaws' }, { value: 'add', label: 'Add' }, { value: 'remove', label: 'Remove' },
  ] },
  upscale: { param: 'mode', values: [{ value: 'upscale', label: 'Upscale' }, { value: 'enhance', label: 'Enhance detail' }] },
  'nb3-cutout': { param: 'mode', values: [
    { value: 'cutout', label: 'Cut out' }, { value: 'replace-bg', label: 'Replace background' }, { value: 'remove-bg', label: 'Remove background' },
  ] },
  'nb3-depth': { param: 'mode', values: [{ value: 'maps', label: 'Maps' }, { value: 'refocus', label: 'Refocus' }] },
};

/** Current mode of a node (missing / unknown → the default, i.e. today's behaviour). */
export function modeOf(type: string, params: Record<string, unknown>): string {
  const m = MODE_PARAMS[type];
  if (!m) return '';
  const v = params[m.param];
  return m.values.some((x) => x.value === v) ? String(v) : m.values[0].value;
}

export const modeLabel = (type: string, mode: string): string =>
  MODE_PARAMS[type]?.values.find((v) => v.value === mode)?.label ?? mode;

/** Fields that only make sense in one mode. Anything not listed shows in every mode. */
const FIELD_MODES: Record<string, Record<string, string[]>> = {
  'nb3-edit': { prompt: ['edit'], what: ['fix', 'add', 'remove'], where: ['add'], strength: ['fix'] },
  upscale: { target: ['upscale'], strength: ['enhance'] },
  'nb3-cutout': { objects: ['cutout'], placement: ['cutout'], bg: ['replace-bg'] },
  'nb3-depth': { maps: ['maps'], prompt: ['maps'], segmentWhat: ['maps'], subject: ['refocus'], dof: ['refocus'], bokeh: ['refocus'] },
};

export function fieldVisible(type: string, paramId: string, params: Record<string, unknown>): boolean {
  const only = FIELD_MODES[type]?.[paramId];
  return !only || only.includes(modeOf(type, params));
}

/** Per-mode label of a shared field ("What to fix" / "What to add" …). */
export function fieldLabel(type: string, paramId: string, params: Record<string, unknown>, fallback: string): string {
  if (type === 'nb3-edit' && paramId === 'what') {
    const a = modeOf(type, params);
    return a === 'add' ? 'What to add' : a === 'remove' ? 'What to remove' : 'What to fix';
  }
  return fallback;
}

/** Per-mode placeholder of a shared field (Retouch's own examples). */
export function fieldPlaceholder(type: string, paramId: string, params: Record<string, unknown>, fallback?: string): string | undefined {
  if (type === 'nb3-edit' && paramId === 'what') {
    const a = modeOf(type, params);
    return a === 'add' ? 'a brass telescope on the table' : a === 'remove' ? 'the power lines in the sky' : 'blurry hand, banding in the sky, stray hair…';
  }
  return fallback;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim());
const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : fallback);

export type EditInstruction = { ok: true; prompt: string; label: string; background?: 'transparent' } | { ok: false; error: string };

export const REMOVE_BG_PROMPT = 'Remove the background completely. Keep all foreground subjects perfectly intact with clean edges, on a transparent background.';

/**
 * The instruction of a Retouch-derived mode, or null when the node is in a mode that is not
 * Retouch-derived (nb3-edit `edit`, upscale `upscale`, cutout `cutout`, depth `maps`, layers, svg).
 */
export function editInstruction(type: string, params: Record<string, unknown>, ctx: { wiredCharacter?: string } = {}): EditInstruction | null {
  const mode = modeOf(type, params);
  switch (type) {
    case 'nb3-edit': {
      if (mode === 'edit') return null;
      const what = str(params.what);
      if (!what) return { ok: false, error: mode === 'fix' ? 'Say what to fix.' : mode === 'add' ? 'Say what to add.' : 'Say what to remove.' };
      if (mode === 'fix') return { ok: true, label: 'Fix flaws', prompt: buildRetouchInstruction(retouchOp('cleanup'), { what, strength: num(params.strength, 0.6) }) };
      if (mode === 'add') {
        return { ok: true, label: 'Add object', prompt: buildRetouchInstruction(retouchOp('add'), { what, where: str(params.where) || 'the most natural place in the scene' }) };
      }
      return { ok: true, label: 'Remove', prompt: buildRetouchInstruction(retouchOp('remove'), { what }) };
    }
    case 'upscale':
      if (mode !== 'enhance') return null;
      return { ok: true, label: 'Enhance', prompt: buildRetouchInstruction(retouchOp('detail'), { strength: num(params.strength, 0.5) }) };
    case 'nb3-cutout': {
      if (mode === 'remove-bg') return { ok: true, label: 'Background removed', prompt: REMOVE_BG_PROMPT, background: 'transparent' };
      if (mode !== 'replace-bg') return null;
      const bg = str(params.bg);
      if (!bg) return { ok: false, error: 'Describe the new background.' };
      return { ok: true, label: 'New background', prompt: buildRetouchInstruction(retouchOp('background'), { bg }) };
    }
    case 'nb3-depth': {
      if (mode !== 'refocus') return null;
      const subject = str(params.subject);
      if (!subject) return { ok: false, error: 'Say what to focus on.' };
      return { ok: true, label: 'Refocus', prompt: buildRetouchInstruction(retouchOp('focus'), {
        subject, dof: str(params.dof) || 'shallow', bokeh: str(params.bokeh) || 'creamy',
      }) };
    }
    case 'edit-time-weather': {
      const time = str(params.time) || 'keep';
      const weather = str(params.weather) || 'keep';
      const parts: string[] = [];
      if (time !== 'keep') parts.push(withoutPreserve(buildRetouchInstruction(retouchOp('time'), { time })));
      if (weather !== 'keep') parts.push(withoutPreserve(buildRetouchInstruction(retouchOp('weather'), { weather })));
      if (!parts.length) return { ok: false, error: 'Pick a new time of day or a new weather.' };
      const label = [time !== 'keep' ? time : '', weather !== 'keep' ? weather : ''].filter(Boolean).join(' · ');
      return { ok: true, label, prompt: `${parts.join(' ')} ${RETOUCH_PRESERVE}` };
    }
    case 'edit-character': {
      const who = str(params.who) || 'the main character';
      const change = str(params.change);
      const to = str(params.to);
      const wired = str(ctx.wiredCharacter);
      const keepPose = params.keepPose === 'no' ? 'no' : 'yes';
      // A wired Character is the replacement. Clothes, expression and pose stay optional notes on top of that swap.
      if (wired) {
        const parts = [`Replace ${who} with ${wired}.`];
        if (change) parts.push(`Clothes and look: ${change}.`);
        if (to) parts.push(`New expression / pose: ${to}.`);
        parts.push(to || keepPose === 'no' ? 'The pose may adapt to the new character.' : 'Keep the pose exactly.');
        parts.push('Match the scene lighting and perspective.');
        parts.push(RETOUCH_PRESERVE);
        return { ok: true, label: to ? 'Replace character + expression' : 'Replace character', prompt: parts.join(' ') };
      }
      if (!change && !to) return { ok: false, error: 'Wire a Character, or describe the new look, the new expression / pose.' };
      if (change && !to) {
        return { ok: true, label: 'Character', prompt: buildRetouchInstruction(retouchOp('character'), { who, change, keepPose }) };
      }
      if (!change) return { ok: true, label: 'Expression', prompt: buildRetouchInstruction(retouchOp('expression'), { who, to }) };
      const swap = withoutPreserve(buildRetouchInstruction(retouchOp('character'), { who, change, keepPose: 'no' }));
      return { ok: true, label: 'Character + expression', prompt: `${swap} New expression / pose: ${to}. ${RETOUCH_PRESERVE}` };
    }
    case 'edit-restyle':
      return { ok: true, label: `Restyle · ${str(params.style) || 'watercolor'}`, prompt: buildRetouchInstruction(retouchOp('style'), {
        style: str(params.style) || 'watercolor', strength: num(params.strength, 0.8),
      }) };
    default:
      return null;
  }
}

/** Color Grade: Retouch "Color" sentence (direction / mood) in front of the look + balance prompt. */
export function colorGradePrompt(params: Record<string, unknown>, legacy: string): string {
  const direction = str(params.direction);
  const mood = str(params.mood);
  if (!direction && !mood) return legacy;
  const color = direction
    ? withoutPreserve(buildRetouchInstructionLoose(retouchOp('color'), { direction, mood }))
    : `Overall ${mood} mood.`;
  return `${color} ${legacy}`.replace(/\s{2,}/g, ' ').trim();
}

/** Color Grade's look + balance prompt, exactly as its catalog template built it before W9. */
export function legacyColorGradePrompt(params: Record<string, unknown>, texts: Record<string, string> = {}): string {
  const def = PIPELINE_NODE_DEFS['color-grade'];
  const withDefaults: Record<string, unknown> = {};
  for (const p of def.params) if (p.default !== undefined) withDefaults[p.id] = p.default;
  return buildPrompt(def, { ...withDefaults, ...params }, texts);
}

const CAMERA_ANGLE_PRESET: Record<string, string> = {
  'eye-level': 'front', low: 'low', high: 'high', dutch: 'dutch-r', 'birds-eye': 'birds-eye', 'worms-eye': 'worms-eye', 'top-down': 'birds-eye',
};

/**
 * Retouch tool + its form values → the node that does the same job, with its params
 * (the inspector Edit tab's "Make a node"). Field ids are shared, so values carry 1:1.
 */
export function retouchToNode(opId: string, values: Record<string, unknown>, makeId: () => string = newShotId): { type: string; params: Record<string, unknown> } {
  const v = (k: string) => values[k];
  switch (opId) {
    case 'cleanup': return { type: 'nb3-edit', params: { action: 'fix', what: v('what') ?? '', strength: v('strength') ?? 0.6 } };
    case 'add': return { type: 'nb3-edit', params: { action: 'add', what: v('what') ?? '', where: v('where') ?? '' } };
    case 'remove': return { type: 'nb3-edit', params: { action: 'remove', what: v('what') ?? '' } };
    case 'lighting': return { type: 'light-room', params: { setup: v('setup') ?? 'rembrandt', notes: v('notes') ?? '' } };
    case 'color': return { type: 'color-grade', params: { direction: v('direction') ?? '', mood: v('mood') ?? '' } };
    case 'detail': return { type: 'upscale', params: { mode: 'enhance', strength: v('strength') ?? 0.5 } };
    case 'background': return { type: 'nb3-cutout', params: { mode: 'replace-bg', bg: v('bg') ?? '' } };
    case 'focus': return { type: 'nb3-depth', params: { mode: 'refocus', subject: v('subject') ?? '', dof: v('dof') ?? 'shallow', bokeh: v('bokeh') ?? 'creamy' } };
    case 'time': return { type: 'edit-time-weather', params: { time: v('time') ?? 'golden-hour', weather: 'keep' } };
    case 'weather': return { type: 'edit-time-weather', params: { time: 'keep', weather: v('weather') ?? 'fog' } };
    case 'character': return { type: 'edit-character', params: { who: v('who') ?? 'the main character', change: v('change') ?? '', keepPose: v('keepPose') ?? 'yes', to: '' } };
    case 'expression': return { type: 'edit-character', params: { who: v('who') ?? 'the main character', to: v('to') ?? '', change: '' } };
    case 'style': return { type: 'edit-restyle', params: { style: v('style') ?? 'watercolor', strength: v('strength') ?? 0.8 } };
    case 'camera': {
      const preset = PRESET_BY_ID[CAMERA_ANGLE_PRESET[String(v('angle') ?? 'low')] ?? 'low'];
      const base = preset.shots[0];
      const angle: CameraShot = { ...base, id: makeId(), shot: String(v('shot') ?? 'auto') };
      return { type: 'camera-angle', params: { angles: [angle] } };
    }
    default: throw new Error(`Unknown retouch op ${opId}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// R19 lane FACE (SPEC P4 · audit fix 5): the card sentence of the 12 picture-edit tools — "‹Restyle› to ‹watercolor›
// at ‹2K›" — and the facts line under the card title. Pure (no store, no React): SentenceFace draws the words, every word
// opens ONE field in the inspector (`field` = the param id the panel marks with `data-nb3-param`). Defaults print dim
// (S3); an empty slot is a question, never an error (S4). No price, no Run here (P1: the toolbar spends).
// ─────────────────────────────────────────────────────────────────────────────

/** One clause word. `lead` = plain words before the chip ("to", "at"); `dim` = a default / an open question. */
export interface SentenceWord {
  field: string;
  text: string;
  /** Accessible name + tooltip ("Target style: Watercolor — open it in the inspector"). */
  label: string;
  lead?: string;
  dim?: boolean;
  /** The verb chip (first word) — drawn a little stronger. */
  verb?: boolean;
  /** Plain words, not a chip ("depth of field", "onto transparency"). */
  plain?: boolean;
}

export interface EditSentence {
  words: SentenceWord[];
}

/** Graph facts the sentence/facts need (computed by the face from the store as short strings). */
export interface EditSentenceContext {
  /** Pictures wired into Image (0 = none yet). */
  wired?: number;
  /** Pictures one run edits (1, or all of them when the source sends every picture). */
  used?: number;
  /** A mask is wired into Mask (Edit a part). */
  masked?: boolean;
  /** Text wired into the notes / prompt port. */
  wiredText?: boolean;
  /** Name of the Character wired into Character & expression. */
  wiredCharacter?: string;
}

/** Names of the Character cards wired into `characters`, in wire order. */
export function wiredCharacterLabel(
  nodeId: string,
  nodes: readonly { id: string; title: string; params?: Record<string, unknown> }[],
  edges: readonly { from: string; to: string; toPort: string }[],
): string {
  const names: string[] = [];
  for (const e of edges) {
    if (e.to !== nodeId || e.toPort !== 'characters') continue;
    const src = nodes.find((n) => n.id === e.from);
    if (!src) continue;
    const bible = src.params?.bible as { name?: unknown } | undefined;
    const name = str(src.params?.name) || str(bible?.name) || str(src.title);
    if (name && !names.includes(name)) names.push(name);
  }
  return names.join(' and ');
}

const SENTENCE_CLIP = 38;
const clip = (s: string, n = SENTENCE_CLIP) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function paramDef(type: string, id: string) {
  return PIPELINE_NODE_DEFS[type]?.params.find((p) => p.id === id);
}

/** The value a run uses: stored, else the def default (so a default prints, dimmed). */
function valueOf(type: string, params: Record<string, unknown>, id: string): { v: unknown; set: boolean } {
  const raw = params?.[id];
  const set = raw !== undefined && raw !== null && raw !== '';
  return { v: set ? raw : paramDef(type, id)?.default, set };
}

/** Option label in sentence case ("Golden hour" → "golden hour"; "2K", "SVG" stay). */
export function optionWord(type: string, id: string, value: unknown): string {
  const o = paramDef(type, id)?.options?.find((x) => x.value === value);
  const label = (o?.label ?? String(value ?? '')).replace(/\s*\([^)]*\)\s*$/, '');
  // Acronyms ("2K") and names ("Teal & Orange", "Rembrandt") keep their capitals; "Golden hour" → "golden hour".
  if (/^[A-Z0-9]{2}/.test(label) || /\s[A-Z]/.test(label) || PROPER_WORDS.test(label)) return label;
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function fieldName(type: string, id: string, params: Record<string, unknown>): string {
  return fieldLabel(type, id, params, paramDef(type, id)?.label ?? id);
}

function chip(type: string, params: Record<string, unknown>, id: string, text: string, o: { lead?: string; dim?: boolean; verb?: boolean } = {}): SentenceWord {
  const name = fieldName(type, id, params);
  return { field: id, text, lead: o.lead, dim: o.dim, verb: o.verb, label: `${name}: ${text} — open it in the inspector` };
}

/** A chip for a select param: its option label, dim when it is the unset default. */
function selectChip(type: string, params: Record<string, unknown>, id: string, lead?: string): SentenceWord {
  const { v, set } = valueOf(type, params, id);
  return chip(type, params, id, optionWord(type, id, v), { lead, dim: !set });
}

/** A chip for a free-text param: the text (clipped), or the question when empty. */
function textChip(type: string, params: Record<string, unknown>, id: string, question: string, lead?: string, fallback?: string): SentenceWord {
  const raw = str(params?.[id]);
  if (raw) {
    const w = chip(type, params, id, clip(raw.replace(/\s+/g, ' ')), { lead });
    return { ...w, label: `${fieldName(type, id, params)}: ${raw} — open it in the inspector` };
  }
  if (fallback) return chip(type, params, id, fallback, { lead, dim: true });
  return { field: id, text: question, lead, dim: true, label: `${fieldName(type, id, params)} is empty — ${question}` };
}

function sizeChip(type: string, params: Record<string, unknown>, id = 'size'): SentenceWord | null {
  if (!paramDef(type, id)) return null;
  const { v, set } = valueOf(type, params, id);
  return chip(type, params, id, String(v ?? '2K'), { lead: 'at', dim: !set });
}

function verbChip(type: string, params: Record<string, unknown>, field: string, text: string): SentenceWord {
  const m = MODE_PARAMS[type];
  const label = m ? `What it does: ${text} — choose another mode in the inspector` : `${text} — open its settings in the inspector`;
  return { field, text, verb: true, label };
}

const pct = (v: unknown, fallback: number) => `${Math.round(num(v, fallback) * 100)} %`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The card sentence of a picture-edit tool. Pure: same params → same words. Unknown types → null (the card keeps its
 * catalog face).
 */
export function editSentence(type: string, params: Record<string, unknown> = {}, ctx: EditSentenceContext = {}): EditSentence | null {
  if (!isPictureEditType(type)) return null;
  const p = params ?? {};
  const mode = modeOf(type, p);
  const words: SentenceWord[] = [];
  const push = (...w: (SentenceWord | null)[]) => { for (const x of w) if (x) words.push(x); };
  const plain = (text: string): SentenceWord => ({ field: '', text, label: text, plain: true });
  switch (type) {
    case 'nb3-edit': {
      const verb = mode === 'edit' ? 'Edit' : mode === 'fix' ? 'Fix' : mode === 'add' ? 'Add' : 'Remove';
      push(verbChip(type, p, 'action', verb));
      if (mode === 'edit') {
        push(ctx.wiredText && !str(p.prompt)
          ? { field: 'prompt', text: 'the wired words', label: 'What should change: the text wired into Prompt — open it in the inspector' }
          : textChip(type, p, 'prompt', 'what? — say what should change'));
        if (ctx.masked) push(chip(type, p, 'onlyMasked', p.onlyMasked === false ? 'the whole picture' : 'the painted area only', { lead: 'in', dim: p.onlyMasked === undefined }));
      } else {
        push(textChip(type, p, 'what', mode === 'fix' ? 'what? — say what to fix' : mode === 'add' ? 'what? — say what to add' : 'what? — say what to remove'));
        if (mode === 'add') push(textChip(type, p, 'where', '', 'in', 'the most natural place'));
      }
      push(sizeChip(type, p));
      break;
    }
    case 'light-room': {
      const lights = readLightCount(p.lights);
      const matrix = Array.isArray(p.lightPresets) ? p.lightPresets.length : 0;
      push(verbChip(type, p, matrix ? 'lightPresets' : lights ? 'lights' : 'setup', 'Relight'));
      if (matrix) push(chip(type, p, 'lightPresets', `${plural(matrix, 'look')} side by side`, { lead: 'as' }));
      else if (lights) push(chip(type, p, 'lights', plural(lights, 'placed light'), { lead: 'with' }));
      else if (str(p.setup)) push(selectChip(type, p, 'setup', 'with'));
      else push({ field: 'setup', text: 'which light? — place a light or pick a setup', lead: 'with', dim: true, label: 'No light yet — place a light or pick a quick setup in the inspector' });
      push(sizeChip(type, p));
      break;
    }
    case 'camera-angle': {
      const angles = Array.isArray(p.angles) ? p.angles.length : 0;
      push(verbChip(type, p, 'angles', 'Orbit'));
      push(textChip(type, p, 'subject', '', 'around', String(paramDef(type, 'subject')?.default ?? 'the main subject')));
      push(angles
        ? chip(type, p, 'angles', plural(angles, 'angle'), { lead: '·' })
        : { field: 'angles', text: 'which angles? — pick one', lead: '·', dim: true, label: 'No angle yet — pick an angle in the inspector' });
      push(sizeChip(type, p));
      break;
    }
    case 'color-grade': {
      push(verbChip(type, p, 'look', 'Grade'));
      push(selectChip(type, p, 'look', 'to'));
      if (str(p.direction)) push(textChip(type, p, 'direction', '', '·'));
      if (str(p.mood)) push(selectChip(type, p, 'mood', 'feeling'));
      push(sizeChip(type, p));
      break;
    }
    case 'upscale': {
      if (mode === 'enhance') {
        push(verbChip(type, p, 'mode', 'Enhance detail'));
        push(chip(type, p, 'strength', pct(p.strength, 0.5), { lead: 'by', dim: p.strength === undefined }));
        push(plain('at the same size'));
      } else {
        push(verbChip(type, p, 'mode', 'Upscale'));
        push(chip(type, p, 'target', upscaleTargetWord(p), { lead: 'to', dim: p.target === undefined }));
      }
      break;
    }
    case 'nb3-cutout': {
      if (mode === 'replace-bg') {
        push(verbChip(type, p, 'mode', 'Replace the background'));
        push(textChip(type, p, 'bg', 'with what? — describe it', 'with'));
      } else if (mode === 'remove-bg') {
        push(verbChip(type, p, 'mode', 'Remove the background'));
        push(plain('onto transparency'));
      } else {
        push(verbChip(type, p, 'mode', 'Cut out'));
        const objects = String(p.objects ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
        push(objects.length
          ? { ...chip(type, p, 'objects', clip(objects.join(', '))), label: `Objects to cut out: ${objects.join(', ')} — open it in the inspector` }
          : { field: 'objects', text: 'what? — name the objects', dim: true, label: 'Objects to cut out is empty — name the objects (one per line)' });
        push(selectChip(type, p, 'placement', '·'));
      }
      push(sizeChip(type, p));
      break;
    }
    case 'nb3-depth': {
      if (mode === 'refocus') {
        push(verbChip(type, p, 'mode', 'Refocus'));
        push(textChip(type, p, 'subject', 'on what? — say what to focus on', 'on'));
        push(selectChip(type, p, 'dof', 'with a'));
        push(plain('depth of field'));
      } else {
        push(verbChip(type, p, 'mode', 'Make'));
        const maps = Array.isArray(p.maps) && p.maps.length ? (p.maps as unknown[]).map(String) : ['depth'];
        const names = maps.map((m) => optionWord(type, 'maps', m)).join(' + ');
        push(chip(type, p, 'maps', `${names} ${maps.length === 1 ? 'map' : 'maps'}`, { dim: p.maps === undefined }));
      }
      push(sizeChip(type, p));
      break;
    }
    case 'edit-time-weather': {
      push(verbChip(type, p, 'time', 'Move'));
      const time = str(valueOf(type, p, 'time').v) || 'keep';
      const weather = str(valueOf(type, p, 'weather').v) || 'keep';
      if (time === 'keep' && weather === 'keep') {
        push({ field: 'time', text: 'to when? — pick a time or a weather', lead: 'the scene', dim: true, label: 'Nothing to change yet — pick a new time of day or a new weather' });
      } else {
        if (time !== 'keep') push(selectChip(type, p, 'time', 'to'));
        if (weather !== 'keep') push(selectChip(type, p, 'weather', time !== 'keep' ? 'in' : 'into'));
      }
      push(sizeChip(type, p));
      break;
    }
    case 'edit-character': {
      const change = str(p.change);
      const to = str(p.to);
      const wired = str(ctx.wiredCharacter);
      push(verbChip(type, p, 'who', wired || (!change && !to) ? 'Replace' : 'Change'));
      push(textChip(type, p, 'who', '', '', 'the main character'));
      if (wired) {
        push({ field: 'characters', text: wired, lead: 'with', label: `Replace with ${wired} — the Character wired into this card` });
        if (change) push(textChip(type, p, 'change', '', 'in'));
        if (to) push(textChip(type, p, 'to', '', 'with'));
      } else {
        if (!change && !to) push(textChip(type, p, 'change', 'whom? — wire a Character, or describe a look or an expression', 'with'));
        if (change) push(textChip(type, p, 'change', '', 'with'));
        if (to) push(textChip(type, p, 'to', '', change ? 'with' : 'to'));
      }
      push(sizeChip(type, p));
      break;
    }
    case 'edit-restyle': {
      push(verbChip(type, p, 'style', 'Restyle'));
      push(selectChip(type, p, 'style', 'to'));
      push(sizeChip(type, p));
      break;
    }
    case 'nb3-layers': {
      push(verbChip(type, p, 'layerCount', 'Split'));
      const n = Number(valueOf(type, p, 'layerCount').v) || 4;
      push(chip(type, p, 'layerCount', `${n} layers`, { lead: 'into', dim: p.layerCount === undefined }));
      push(sizeChip(type, p));
      break;
    }
    case 'nb3-svg': {
      push(verbChip(type, p, 'prompt', 'Draw a layered SVG'));
      push(ctx.wiredText && !str(p.prompt)
        ? { field: 'prompt', text: 'the wired words', lead: 'of', label: 'Describe the SVG: the text wired into Prompt — open it in the inspector' }
        : textChip(type, p, 'prompt', 'what? — describe it', 'of'));
      push(chip(type, p, 'usePicture', p.usePicture === false ? 'without the picture' : 'from the picture', { dim: p.usePicture === undefined }));
      push(sizeChip(type, p));
      break;
    }
    default:
      return null;
  }
  return { words };
}

const PROPER_WORDS = /^(Rembrandt|Hollywood|Kodak|Fuji|Technicolor|Wes Anderson|Pixar|Ghibli|Noir)\b/;

function readLightCount(v: unknown): number {
  if (!Array.isArray(v)) return 0;
  return v.filter((l) => l && typeof l === 'object' && (l as { on?: unknown }).on !== false).length;
}

function upscaleTargetWord(p: Record<string, unknown>): string {
  const t = str(p.target);
  return t === '4K' || t === '8K' ? t : '2K';
}

/** The sentence as one plain line (tests, tooltips, the panel echo). */
export function editSentenceText(s: EditSentence | null): string {
  if (!s) return '';
  const parts: string[] = [];
  for (const w of s.words) {
    if (w.lead) parts.push(w.lead);
    parts.push(w.text);
  }
  return parts.join(' ').replace(/\s+·/g, ' ·');
}

/**
 * The facts line under the card title (replaces the catalog tagline): what goes in, what comes out, and the settings
 * that are not words of the sentence. Never a price (R17 L1). Pure.
 *   "1 picture in → 1 picture · thinking medium" · "Uses 1 of 4 pictures → 1 picture" · "4 pictures in → 4 pictures (1 each)"
 */
export function editFacts(type: string, params: Record<string, unknown> = {}, ctx: EditSentenceContext = {}): string {
  if (!isPictureEditType(type)) return '';
  const p = params ?? {};
  const wired = ctx.wired ?? 0;
  const used = Math.max(1, ctx.used ?? 1);
  const runs = wired > 0 ? used : 0;
  const perRun = outputsPerRun(type, p);
  const made = perRun.n * Math.max(1, runs);
  const input = wired <= 0 ? 'No picture wired yet' : wired === 1 ? '1 picture in' : used >= wired ? `${wired} pictures in` : `Uses 1 of ${wired} pictures`;
  const output = `${plural(made, perRun.unit)}${runs > 1 && perRun.n > 1 ? ` (${perRun.n} each)` : ''}`;
  const extra: string[] = [];
  const thinking = paramDef(type, 'thinking') ? str(valueOf(type, p, 'thinking').v) : '';
  if (thinking) extra.push(`thinking ${thinking}`);
  if (type === 'edit-restyle') extra.push(`strength ${pct(p.strength, 0.8)}`);
  if (type === 'nb3-edit' && modeOf(type, p) === 'fix') extra.push(`strength ${pct(p.strength, 0.6)}`);
  if (type === 'edit-character') {
    if (str(ctx.wiredCharacter)) extra.push(`with ${str(ctx.wiredCharacter)}`);
    extra.push(p.keepPose === 'no' || str(p.to) ? 'pose may adapt' : 'pose kept');
  }
  return [`${input} → ${output}`, ...extra].join(' · ');
}

/** What one run makes (a picture, a picture with N layers, N maps, N angles, N looks × versions). */
function outputsPerRun(type: string, p: Record<string, unknown>): { n: number; unit: string } {
  switch (type) {
    case 'nb3-layers': return { n: 1, unit: `picture with ${Number(p.layerCount ?? 4) || 4} layers` };
    case 'nb3-depth': return modeOf(type, p) === 'maps' ? { n: Math.max(1, Array.isArray(p.maps) ? p.maps.length : 1), unit: 'map' } : { n: 1, unit: 'picture' };
    case 'camera-angle': return { n: Math.max(1, Array.isArray(p.angles) ? p.angles.length : 1), unit: 'angle' };
    case 'light-room': {
      const looks = Array.isArray(p.lightPresets) && p.lightPresets.length ? p.lightPresets.length : 1;
      return { n: looks * Math.max(1, Math.round(num(p.variantCount, 1))), unit: 'picture' };
    }
    case 'nb3-svg': return { n: 1, unit: 'SVG' };
    default: return { n: 1, unit: 'picture' };
  }
}
