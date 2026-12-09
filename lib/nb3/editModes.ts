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
export function editInstruction(type: string, params: Record<string, unknown>): EditInstruction | null {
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
      if (!change && !to) return { ok: false, error: 'Describe the new look, the new expression / pose, or both.' };
      if (change && !to) {
        return { ok: true, label: 'Character', prompt: buildRetouchInstruction(retouchOp('character'), { who, change, keepPose: params.keepPose === 'no' ? 'no' : 'yes' }) };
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
