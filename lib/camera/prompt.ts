// ─────────────────────────────────────────────────────────────────────────────
// Camera Angle node — prompt words (PROPOSALS-dp §2.4). Pure.
//
// One NB3 `edit` call per angle (no mask, thinking high). Pictures in the
// request, in order: Image 1 = the original, then earlier angles of this run
// (chained mode), then wired subject references. lib/nb3/ops.ts names the refs
// ("Reference pictures: Image 2 (angle 1: ¾ R), …") before this text.
// ─────────────────────────────────────────────────────────────────────────────

import { isOts, wrapYaw, type CameraShot } from './shots';

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export function yawWords(yaw: number, subject: string): string {
  const y = wrapYaw(yaw);
  if (y === 0) return '';
  const a = Math.abs(y);
  const side = y > 0 ? 'right' : 'left';
  // Camera-right orbit reveals the subject's own left side (front-facing subject).
  const reveal = a < 180 ? `; we now see more of their ${y > 0 ? 'left' : 'right'} side` : '';
  if (a <= 20) return `move the camera slightly ${side} (about ${fmt(a)}°)${reveal}`;
  if (a <= 60) return `orbit ${fmt(a)}° to the ${side} around ${subject} (a three-quarter view)${reveal}`;
  if (a <= 120) return `orbit ${fmt(a)}° to the ${side}: a profile view of ${subject}${reveal}`;
  if (a <= 160) return `orbit ${fmt(a)}° to the ${side}, mostly behind ${subject}${reveal}`;
  return `orbit to directly behind ${subject} (reverse angle, 180°)`;
}

export function pitchWords(pitch: number): string {
  const p = Math.round(pitch * 10) / 10;
  if (p === 0) return '';
  const a = Math.abs(p);
  if (p > 0) {
    if (a <= 25) return 'raise the camera slightly, looking a little down';
    if (a <= 60) return `high angle: the camera looks down at ${fmt(a)}°`;
    return "bird's-eye view: the camera looks straight down from above";
  }
  if (a <= 25) return 'lower the camera slightly, looking a little up';
  if (a <= 60) return `low angle: the camera looks up at ${fmt(a)}°, the subject looms`;
  return "worm's-eye view from the ground, looking steeply up";
}

export function rollWords(roll: number): string {
  const r = Math.round(roll * 10) / 10;
  if (r === 0) return '';
  return `tilt the camera ${fmt(Math.abs(r))}° ${r > 0 ? 'clockwise' : 'counter-clockwise'} (Dutch angle) — the horizon is slanted`;
}

export function distanceWords(distance: number): string {
  const d = Math.round(distance * 100) / 100;
  if (d === 1 || !(d > 0)) return '';
  if (d < 1) return `move the camera ${fmt(1 / d)}× closer`;
  return `pull the camera back to ${fmt(d)}× the distance, revealing more of the surroundings`;
}

export const LENS_WORDS: Record<string, string> = {
  same: 'same focal length as Image 1',
  '14mm': '14 mm ultra-wide: strong perspective distortion, lots of background',
  '24mm': '24 mm wide',
  '35mm': '35 mm',
  '50mm': '50 mm normal perspective',
  '85mm': '85 mm portrait: compressed background, shallow depth of field',
  '135mm': '135 mm long telephoto: flattened perspective, background compressed and blurred',
  '200mm': '200 mm long telephoto: flattened perspective, background compressed and blurred',
  macro: 'macro close detail',
  fisheye: 'fisheye: strongly curved lines',
  anamorphic: 'anamorphic: oval bokeh, horizontal flares',
  'tilt-shift': 'tilt-shift: miniature-like selective focus',
};

export const lensWords = (lens: string) => LENS_WORDS[lens] ?? LENS_WORDS.same;

const SHOT_WORDS: Record<string, string> = {
  'extreme-wide': 'extreme wide shot', wide: 'wide shot', full: 'full shot (head to toe)', 'medium-wide': 'medium wide shot',
  medium: 'medium shot (waist up)', 'medium-close': 'medium close-up (chest up)', 'close-up': 'close-up on the face',
  'extreme-close': 'extreme close-up', 'over-shoulder': 'over-the-shoulder shot', 'two-shot': 'two shot',
  insert: 'insert / detail shot', pov: 'point-of-view shot', aerial: 'aerial drone shot',
};

export interface ReangleInput {
  shot: CameraShot;
  /** 1-based index of this angle in the run. */
  k: number;
  /** How many earlier angles are attached as refs (Images 2…). 0 in parallel mode or for k = 1. */
  chainedRefs: number;
  /** Wired subject references attached after the chained angles. */
  subjectRefs: number;
  subject?: string;
  otsFrom?: string;
  reveal?: string;
  lightLock?: boolean;
  /** Wired Character text (name + look). */
  character?: string;
}

const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const cap = t[0].toUpperCase() + t.slice(1);
  return /[.!?…]$/.test(cap) ? cap : `${cap}.`;
};

const range = (a: number, b: number) => (a === b ? `Image ${a} is` : `Images ${a}–${b} are`);

/** Full instruction for one angle. Never contains "undefined" or empty sentences. */
export function buildReanglePrompt(input: ReangleInput): string {
  const subject = input.subject?.trim() || 'the main subject';
  const { shot } = input;
  const parts: string[] = [];
  parts.push('Re-photograph the exact same scene from a new camera position. Image 1 is the original shot.');

  if (input.chainedRefs > 0) {
    parts.push(`${range(2, 1 + input.chainedRefs)} this same scene already re-photographed from other angles: stay consistent with ${input.chainedRefs === 1 ? 'it' : 'them'} (same people, clothes, props, set and light).`);
  }
  if (input.subjectRefs > 0) {
    const first = 2 + input.chainedRefs;
    const who = input.character?.trim() ? input.character.trim().split('\n')[0].slice(0, 160) : subject;
    parts.push(`${range(first, first + input.subjectRefs - 1)} ${input.subjectRefs === 1 ? 'a reference' : 'references'} of ${who}: keep their identity and look.`);
  } else if (input.character?.trim()) {
    parts.push(sentence(`Character: ${input.character.trim().slice(0, 600)}`));
  }

  const moves = [yawWords(shot.yaw, subject), pitchWords(shot.pitch), rollWords(shot.roll), distanceWords(shot.distance)].filter(Boolean);
  parts.push(moves.length ? sentence(`Camera move, relative to Image 1: ${moves.join('; ')}`) : 'Camera position: the same as Image 1.');
  parts.push(sentence(`Lens: ${lensWords(shot.lens)}`));
  if (shot.shot && shot.shot !== 'auto' && SHOT_WORDS[shot.shot] && !isOts(shot)) parts.push(sentence(`Framing: ${SHOT_WORDS[shot.shot]}`));
  if (isOts(shot)) {
    const from = input.otsFrom?.trim() || 'a second person facing them';
    const edge = shot.yaw < 0 ? 'right' : 'left';
    parts.push(`Over-the-shoulder: the camera is behind ${from}, whose shoulder and the back of whose head frame the ${edge} edge of the shot, out of focus; ${subject} faces the camera.`);
  }
  parts.push(`Keep the same moment: the same ${subject}, identity, face, hair, wardrobe, props, pose and expression; the same location, time of day, weather and colour grade.`);
  parts.push(input.lightLock === false
    ? 'Light the new view naturally in the same style.'
    : 'The lights stay fixed in the world, so the shading on the subject changes naturally as the camera moves around it.');
  parts.push('Where the new viewpoint reveals what Image 1 does not show, continue it plausibly and consistently with what is visible.');
  if (input.reveal?.trim()) parts.push(sentence(input.reveal));
  parts.push('Correct perspective, parallax, horizon line and foreshortening for this viewpoint. One single photograph — no split screen, no collage, no text, no borders.');
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}
