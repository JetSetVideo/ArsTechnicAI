// ─────────────────────────────────────────────────────────────────────────────
// Workshop Pipeline — complete stage & node catalog
//
// Client-safe (no Node APIs). Every node lists its full parameter set so the
// inspector, prompt builder, and execution engine are all driven from here.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  PipelineStageDef,
  PipelineNodeDef,
  PipelinePort,
  PipelineStageId,
  ParamDef,
  ParamOption,
} from '@/types/pipeline';
import type { NodeKit } from '@/lib/pipeline/nodes/kit';
import { DEFAULT_IMAGE_SIZE, GEMINI_ASPECT_RATIOS, normalizeAspectRatio } from '@/lib/pipeline/bananaModels';
import { resizeNodeDefs } from '@/lib/pipeline/nodes/resize';
import { nb3NodeDefs } from '@/lib/pipeline/nodes/nb3Nodes';
import { lightRoomNodeDefs } from '@/lib/pipeline/nodes/lightRoom';
import { cameraAngleNodeDefs } from '@/lib/pipeline/nodes/cameraAngle';
import { editNodeDefs, PICTURE_EDIT_FAMILY } from '@/lib/pipeline/nodes/editNodes';
// W10 (lane core registers; lanes import/authoring/generate fill their own files).
import { importNodeDefs } from '@/lib/pipeline/nodes/import';
import { promptNodeDefs } from '@/lib/pipeline/nodes/prompt';
import { sketchNodeDefs } from '@/lib/pipeline/nodes/sketch';
import { annotateNodeDefs } from '@/lib/pipeline/nodes/annotate';
import { generateNodeDefs } from '@/lib/pipeline/nodes/generate';
import { filmNodeDefs } from '@/lib/pipeline/nodes/film';
// R19 P6: the hand Cut node (free, pixel for pixel) — CUT-ENGINE owns the file, CATALOG merges it.
import { cutNodeDefs } from '@/lib/pipeline/nodes/cut';

const opts = (...values: [string, string][]): ParamOption[] =>
  values.map(([value, label]) => ({ value, label }));

// ── Shared option sets ───────────────────────────────────────────────────────

/**
 * W7 D12: exactly the ratios Gemini image models accept (bananaModels.GEMINI_ASPECT_RATIOS).
 * Old saved values ('2.39:1') map to the closest one via `normalizeAspectRatio` / `migrateLegacyParams`.
 */
export const ASPECT_RATIOS = opts(
  ['16:9', '16:9 — YouTube / Cinema TV'],
  ['9:16', '9:16 — TikTok / Reels / Shorts'],
  ['1:1', '1:1 — Instagram square'],
  ['4:5', '4:5 — Instagram portrait'],
  ['5:4', '5:4 — Large format photo'],
  ['3:4', '3:4 — Portrait'],
  ['4:3', '4:3 — Classic TV'],
  ['2:3', '2:3 — Portrait photo / poster'],
  ['3:2', '3:2 — Photo'],
  ['21:9', '21:9 (≈2.39:1 scope) — Ultrawide / anamorphic'],
);
export { GEMINI_ASPECT_RATIOS, normalizeAspectRatio };

/** W7 D13: output quality sent to Gemini as `imageConfig.imageSize`. */
export const IMAGE_SIZES = opts(
  ['1K', '1K — fast, cheapest (≈1024 px)'],
  ['2K', '2K — detail / print (≈2048 px)'],
  ['4K', '4K — maximum (≈4096 px, slowest)'],
);

export const ART_STYLES = opts(
  ['photorealistic', 'Photorealistic'],
  ['cinematic', 'Cinematic film still'],
  ['anime', 'Anime'],
  ['manga', 'Manga (B&W)'],
  ['3d-render', '3D render / CGI'],
  ['pixar', 'Stylized 3D (Pixar-like)'],
  ['watercolor', 'Watercolor'],
  ['oil-painting', 'Oil painting'],
  ['pencil-sketch', 'Pencil sketch'],
  ['ink', 'Ink illustration'],
  ['comic', 'Comic book'],
  ['pixel-art', 'Pixel art'],
  ['low-poly', 'Low poly'],
  ['claymation', 'Claymation'],
  ['noir', 'Film noir'],
  ['cyberpunk', 'Cyberpunk'],
  ['vaporwave', 'Vaporwave'],
  ['documentary', 'Documentary realism'],
);

export const CAMERA_SHOTS = opts(
  ['extreme-wide', 'Extreme wide (EWS)'],
  ['wide', 'Wide (WS)'],
  ['full', 'Full shot (FS)'],
  ['medium-wide', 'Medium wide (MWS)'],
  ['medium', 'Medium (MS)'],
  ['medium-close', 'Medium close-up (MCU)'],
  ['close-up', 'Close-up (CU)'],
  ['extreme-close', 'Extreme close-up (ECU)'],
  ['over-shoulder', 'Over-the-shoulder (OTS)'],
  ['two-shot', 'Two shot'],
  ['insert', 'Insert / detail'],
  ['pov', 'POV'],
  ['aerial', 'Aerial / drone'],
);

export const CAMERA_ANGLES = opts(
  ['eye-level', 'Eye level'],
  ['low', 'Low angle'],
  ['high', 'High angle'],
  ['dutch', 'Dutch tilt'],
  ['birds-eye', "Bird's-eye"],
  ['worms-eye', "Worm's-eye"],
  ['top-down', 'Top-down'],
);

export const CAMERA_MOVES = opts(
  ['static', 'Static / locked-off'],
  ['pan-left', 'Pan left'],
  ['pan-right', 'Pan right'],
  ['tilt-up', 'Tilt up'],
  ['tilt-down', 'Tilt down'],
  ['dolly-in', 'Dolly in'],
  ['dolly-out', 'Dolly out'],
  ['truck-left', 'Truck left'],
  ['truck-right', 'Truck right'],
  ['crane-up', 'Crane up'],
  ['crane-down', 'Crane down'],
  ['zoom-in', 'Zoom in'],
  ['zoom-out', 'Zoom out'],
  ['handheld', 'Handheld'],
  ['steadicam', 'Steadicam follow'],
  ['orbit', 'Orbit / arc'],
  ['whip-pan', 'Whip pan'],
  ['vertigo', 'Dolly zoom (vertigo)'],
);

export const LENSES = opts(
  ['14mm', '14mm ultra-wide'],
  ['24mm', '24mm wide'],
  ['35mm', '35mm street'],
  ['50mm', '50mm standard'],
  ['85mm', '85mm portrait'],
  ['135mm', '135mm tele'],
  ['200mm', '200mm long tele'],
  ['macro', 'Macro'],
  ['fisheye', 'Fisheye'],
  ['anamorphic', 'Anamorphic'],
  ['tilt-shift', 'Tilt-shift'],
);

export const LIGHTING = opts(
  ['natural', 'Natural light'],
  ['golden-hour', 'Golden hour'],
  ['blue-hour', 'Blue hour'],
  ['overcast', 'Overcast soft'],
  ['midday', 'Hard midday sun'],
  ['night', 'Night exterior'],
  ['moonlight', 'Moonlight'],
  ['neon', 'Neon / practical signs'],
  ['candlelight', 'Candlelight'],
  ['firelight', 'Firelight'],
  ['three-point', 'Studio three-point'],
  ['rembrandt', 'Rembrandt'],
  ['rim', 'Rim / back light'],
  ['silhouette', 'Silhouette'],
  ['low-key', 'Low-key dramatic'],
  ['high-key', 'High-key bright'],
  ['volumetric', 'Volumetric god rays'],
  ['underwater', 'Underwater caustics'],
);

export const MOODS = opts(
  ['serene', 'Serene'], ['joyful', 'Joyful'], ['melancholic', 'Melancholic'],
  ['tense', 'Tense'], ['ominous', 'Ominous'], ['mysterious', 'Mysterious'],
  ['romantic', 'Romantic'], ['epic', 'Epic'], ['nostalgic', 'Nostalgic'],
  ['whimsical', 'Whimsical'], ['gritty', 'Gritty'], ['dreamlike', 'Dreamlike'],
  ['claustrophobic', 'Claustrophobic'], ['triumphant', 'Triumphant'],
  ['bittersweet', 'Bittersweet'], ['unsettling', 'Unsettling'],
);

export const GENRES = opts(
  ['drama', 'Drama'], ['comedy', 'Comedy'], ['thriller', 'Thriller'],
  ['horror', 'Horror'], ['scifi', 'Science fiction'], ['fantasy', 'Fantasy'],
  ['romance', 'Romance'], ['action', 'Action'], ['adventure', 'Adventure'],
  ['mystery', 'Mystery'], ['western', 'Western'], ['noir', 'Noir'],
  ['documentary', 'Documentary'], ['musical', 'Musical'],
  ['slice-of-life', 'Slice of life'], ['ad', 'Commercial / Ad'],
  ['music-video', 'Music video'], ['explainer', 'Explainer'],
);

export const TIME_OF_DAY = opts(
  ['dawn', 'Dawn'], ['morning', 'Morning'], ['midday', 'Midday'],
  ['afternoon', 'Afternoon'], ['golden-hour', 'Golden hour'],
  ['dusk', 'Dusk'], ['night', 'Night'], ['midnight', 'Midnight'],
);

export const WEATHER = opts(
  ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['overcast', 'Overcast'],
  ['rain', 'Rain'], ['storm', 'Thunderstorm'], ['snow', 'Snow'],
  ['fog', 'Fog'], ['mist', 'Mist'], ['wind', 'Windy'], ['heatwave', 'Heat haze'],
);

export const TRANSITIONS = opts(
  ['cut', 'Hard cut'], ['dissolve', 'Cross dissolve'], ['fade-black', 'Fade to black'],
  ['fade-white', 'Fade to white'], ['wipe', 'Wipe'], ['iris', 'Iris'],
  ['whip', 'Whip pan'], ['match-cut', 'Match cut'], ['j-cut', 'J-cut (audio leads)'],
  ['l-cut', 'L-cut (audio trails)'], ['smash', 'Smash cut'], ['zoom', 'Zoom transition'],
  ['glitch', 'Glitch'], ['morph', 'AI morph'],
);

export const VOICE_STYLES = opts(
  ['natural', 'Natural conversational'], ['warm', 'Warm narrator'],
  ['deep', 'Deep gravitas'], ['bright', 'Bright energetic'],
  ['soft', 'Soft intimate'], ['authoritative', 'Authoritative'],
  ['playful', 'Playful'], ['elderly', 'Elderly'], ['child', 'Child'],
  ['robotic', 'Robotic / synthetic'], ['whisper', 'Whisper'],
  ['announcer', 'Movie-trailer announcer'],
);

export const MUSIC_GENRES = opts(
  ['orchestral', 'Orchestral score'], ['piano', 'Solo piano'],
  ['ambient', 'Ambient'], ['electronic', 'Electronic'], ['synthwave', 'Synthwave'],
  ['lofi', 'Lo-fi'], ['rock', 'Rock'], ['jazz', 'Jazz'], ['hip-hop', 'Hip-hop'],
  ['folk', 'Folk / acoustic'], ['epic-trailer', 'Epic trailer'],
  ['horror-drone', 'Horror drones'], ['world', 'World / ethnic'],
  ['chiptune', 'Chiptune'], ['none', 'No music'],
);

const LANGUAGES = opts(
  ['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['de', 'Deutsch'],
  ['it', 'Italiano'], ['pt', 'Português'], ['ja', '日本語'], ['ko', '한국어'],
  ['zh', '中文'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['ru', 'Русский'],
);

// ── Shared param fragments ───────────────────────────────────────────────────

// R19 CATALOG (P2, audit M6): no Seed field. The picture route never sends a seed, so the field promised a
// reproducible result it could not give. Cards saved with `params.seed` keep it untouched (their fingerprint and run
// key hash the stored params, never the def), it is still never sent, and new cards simply have no seed.

const imageSizeParam: ParamDef = {
  id: 'imageSize', label: 'Output quality', widget: 'select', section: 'Generation',
  options: IMAGE_SIZES, default: DEFAULT_IMAGE_SIZE,
  help: 'Pixel size of the picture (long edge ≈ 1024 / 2048 / 4096). Higher costs more; older models ignore it.',
};

/** W7 D12: one port that takes every picture (image → image-set coerces): sheets, plates, props, imports, frames. */
const refsInput = {
  id: 'refs', label: 'References', type: 'image-set', optional: true, multi: true,
} as const;

const variantCountParam: ParamDef = {
  id: 'variantCount', label: 'Alternatives per run', widget: 'slider',
  section: 'Generation', default: 1, min: 1, max: 6, step: 1,
  help: 'Each run stacks this many alternatives on the node',
};

const styleParams: ParamDef[] = [
  { id: 'artStyle', label: 'Art style', widget: 'select', section: 'Style', options: ART_STYLES, default: 'cinematic', promptable: true },
  { id: 'styleStrength', label: 'Style strength', widget: 'slider', section: 'Style', default: 0.8, min: 0, max: 1, step: 0.05 },
  { id: 'mood', label: 'Mood', widget: 'select', section: 'Style', options: MOODS, default: 'serene', promptable: true },
  { id: 'colorNotes', label: 'Color notes', widget: 'text', section: 'Style', placeholder: 'teal & orange, desaturated shadows…', promptable: true },
];

const cameraParams: ParamDef[] = [
  { id: 'shotSize', label: 'Shot size', widget: 'select', section: 'Camera', options: CAMERA_SHOTS, default: 'medium', promptable: true },
  { id: 'angle', label: 'Angle', widget: 'select', section: 'Camera', options: CAMERA_ANGLES, default: 'eye-level', promptable: true },
  { id: 'lens', label: 'Lens', widget: 'select', section: 'Camera', options: LENSES, default: '35mm', promptable: true },
  { id: 'depthOfField', label: 'Depth of field', widget: 'select', section: 'Camera', promptable: true, default: 'shallow',
    options: opts(['shallow', 'Shallow (bokeh)'], ['medium', 'Medium'], ['deep', 'Deep focus']) },
  { id: 'lighting', label: 'Lighting', widget: 'select', section: 'Lighting', options: LIGHTING, default: 'natural', promptable: true },
];

// ── Stage definitions ────────────────────────────────────────────────────────

export const STAGES: Record<PipelineStageId, PipelineStageDef> = {
  concept: { id: 'concept', order: 0, title: 'Moodboard', tagline: 'References, palettes & style DNA', color: '#f59e0b', icon: 'palette' },
  script: { id: 'script', order: 1, title: 'Script', tagline: 'Logline, screenplay & dialogue', color: '#6366f1', icon: 'scroll' },
  world: { id: 'world', order: 2, title: 'World', tagline: 'Characters, locations & props', color: '#22c55e', icon: 'users' },
  storyboard: { id: 'storyboard', order: 3, title: 'Storyboard', tagline: 'Shot list, frames & animatic', color: '#0ea5e9', icon: 'layout-grid' },
  visual: { id: 'visual', order: 4, title: 'Visuals', tagline: 'Key images, edits & grading', color: '#a855f7', icon: 'image' },
  motion: { id: 'motion', order: 5, title: 'Motion', tagline: 'Animation, camera moves & video', color: '#ec4899', icon: 'clapperboard' },
  audio: { id: 'audio', order: 6, title: 'Audio', tagline: 'Dialogue, music, SFX & mix', color: '#14b8a6', icon: 'music', },
  assembly: { id: 'assembly', order: 7, title: 'Montage', tagline: 'Cuts, transitions, subtitles & overlays', color: '#f97316', icon: 'film' },
  delivery: { id: 'delivery', order: 8, title: 'Delivery', tagline: 'Formats, transcode & publish', color: '#84cc16', icon: 'send' },
};

export const STAGE_ORDER: PipelineStageId[] = (Object.values(STAGES) as PipelineStageDef[])
  .sort((a, b) => a.order - b.order)
  .map((s) => s.id);

// ── Node catalog ─────────────────────────────────────────────────────────────

export const PIPELINE_NODE_DEFS: Record<string, PipelineNodeDef> = {

  // ═══ STAGE 1 — CONCEPT / MOODBOARD ════════════════════════════════════════

  'moodboard-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'moodboard-import', stage: 'concept',
    title: 'Import References', subtitle: 'Drop inspiration images', icon: 'upload',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'images', label: 'References', type: 'image-set' }],
    params: [
      { id: 'files', label: 'Images', widget: 'file', section: 'Source' },
      { id: 'note', label: 'Why these?', widget: 'textarea', section: 'Source', placeholder: 'What to borrow: light, texture, framing…', promptable: true },
      { id: 'tags', label: 'Tags', widget: 'tags', section: 'Source' },
    ],
  },

  'moodboard-gen': {
    type: 'moodboard-gen', stage: 'concept',
    title: 'Generate Moodboard', subtitle: 'banana2 concept frames', icon: 'sparkles',
    execution: 'banana-image',
    inputs: [{ id: 'refs', label: 'References', type: 'image-set', optional: true, multi: true }],
    outputs: [{ id: 'images', label: 'Moodboard', type: 'image-set' }],
    promptTemplate: 'Moodboard concept frame for a {genre} project. Theme: {theme}. {mood} mood, {artStyle} style. Color world: {colorNotes}. Textures: {textures}. Era: {era}. {extra}',
    params: [
      { id: 'theme', label: 'Theme / subject', widget: 'textarea', section: 'Concept', placeholder: 'A lighthouse keeper who collects storms…', promptable: true },
      { id: 'genre', label: 'Genre', widget: 'select', section: 'Concept', options: GENRES, default: 'drama', promptable: true },
      { id: 'era', label: 'Era / period', widget: 'text', section: 'Concept', placeholder: '1970s, medieval, far future…', promptable: true },
      { id: 'textures', label: 'Textures & materials', widget: 'text', section: 'Concept', placeholder: 'rust, wet asphalt, brushed brass…', promptable: true },
      { id: 'extra', label: 'Extra direction', widget: 'textarea', section: 'Concept', promptable: true },
      ...styleParams,
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'palette-extract': {
    type: 'palette-extract', stage: 'concept',
    title: 'Palette', subtitle: 'Extract or author colors', icon: 'droplet',
    execution: 'local',
    inputs: [{ id: 'image', label: 'Image', type: 'image', optional: true }],
    outputs: [{ id: 'palette', label: 'Palette', type: 'palette' }],
    params: [
      { id: 'count', label: 'Swatch count', widget: 'slider', section: 'Palette', default: 6, min: 3, max: 12, step: 1 },
      { id: 'mode', label: 'Mode', widget: 'select', section: 'Palette', default: 'vibrant',
        options: opts(['vibrant', 'Vibrant'], ['muted', 'Muted'], ['dominant', 'Dominant'], ['manual', 'Manual']) },
      { id: 'c1', label: 'Swatch 1', widget: 'color', section: 'Manual swatches', default: '#1a1a2e' },
      { id: 'c2', label: 'Swatch 2', widget: 'color', section: 'Manual swatches', default: '#16213e' },
      { id: 'c3', label: 'Swatch 3', widget: 'color', section: 'Manual swatches', default: '#0f3460' },
      { id: 'c4', label: 'Swatch 4', widget: 'color', section: 'Manual swatches', default: '#e94560' },
      { id: 'c5', label: 'Swatch 5', widget: 'color', section: 'Manual swatches', default: '#f5f5f5' },
      { id: 'c6', label: 'Swatch 6', widget: 'color', section: 'Manual swatches', default: '#ffd460' },
    ],
  },

  'style-dna': {
    type: 'style-dna', stage: 'concept',
    title: 'Style DNA', subtitle: 'Lock the visual identity', icon: 'fingerprint',
    execution: 'manual',
    inputs: [
      { id: 'refs', label: 'References', type: 'image-set', optional: true },
      { id: 'palette', label: 'Palette', type: 'palette', optional: true },
    ],
    outputs: [{ id: 'style', label: 'Style', type: 'style' }],
    params: [
      { id: 'artStyle', label: 'Art style', widget: 'select', section: 'Identity', options: ART_STYLES, default: 'cinematic', promptable: true },
      { id: 'filmStock', label: 'Film stock / look', widget: 'select', section: 'Identity', promptable: true, default: 'none',
        options: opts(['none', 'None'], ['kodak-portra', 'Kodak Portra 400'], ['fuji-velvia', 'Fuji Velvia 50'], ['kodak-2383', 'Kodak 2383 print'], ['ilford-hp5', 'Ilford HP5 B&W'], ['polaroid', 'Polaroid'], ['vhs', 'VHS'], ['16mm', '16mm grain'], ['imax', 'IMAX 70mm']) },
      { id: 'grain', label: 'Grain amount', widget: 'slider', section: 'Identity', default: 0.2, min: 0, max: 1, step: 0.05 },
      { id: 'contrast', label: 'Contrast', widget: 'slider', section: 'Identity', default: 0.5, min: 0, max: 1, step: 0.05 },
      { id: 'saturation', label: 'Saturation', widget: 'slider', section: 'Identity', default: 0.5, min: 0, max: 1, step: 0.05 },
      { id: 'keywords', label: 'Signature keywords', widget: 'tags', section: 'Identity', help: 'Injected into every downstream generation', promptable: true },
      { id: 'avoid', label: 'Always avoid', widget: 'tags', section: 'Identity', help: 'Negative direction for all stages', promptable: true },
    ],
  },

  // ═══ STAGE 2 — SCRIPT ════════════════════════════════════════════════════

  'script-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'script-import', stage: 'script',
    title: 'Import Script', subtitle: 'Paste or upload screenplay', icon: 'file-text',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'script', label: 'Script', type: 'script' }],
    params: [
      { id: 'text', label: 'Script text', widget: 'textarea', section: 'Source', placeholder: 'Paste screenplay, treatment or beats…' },
      { id: 'format', label: 'Format', widget: 'select', section: 'Source', default: 'fountain',
        options: opts(['fountain', 'Fountain / screenplay'], ['markdown', 'Markdown treatment'], ['beats', 'Beat list'], ['prose', 'Prose']) },
    ],
  },

  'logline-gen': {
    type: 'logline-gen', stage: 'script',
    title: 'Logline & Premise', subtitle: 'One-sentence core', icon: 'quote',
    execution: 'banana-text',
    inputs: [{ id: 'concept', label: 'Concept', type: 'text', optional: true }],
    outputs: [{ id: 'logline', label: 'Logline', type: 'text' }],
    promptTemplate: 'Write {variantCount} distinct loglines for a {genre} {format}. Premise: {premise}. Protagonist: {protagonist}. Stakes: {stakes}. Tone: {tone}. [[Concept: {__input_concept}.]] Each logline: one sentence, max 40 words.',
    params: [
      { id: 'premise', label: 'Premise', widget: 'textarea', section: 'Story', promptable: true },
      { id: 'protagonist', label: 'Protagonist', widget: 'text', section: 'Story', promptable: true },
      { id: 'stakes', label: 'Stakes', widget: 'text', section: 'Story', promptable: true },
      { id: 'genre', label: 'Genre', widget: 'select', section: 'Story', options: GENRES, default: 'drama', promptable: true },
      { id: 'tone', label: 'Tone', widget: 'select', section: 'Story', options: MOODS, default: 'epic', promptable: true },
      { id: 'format', label: 'Format', widget: 'select', section: 'Story', default: 'short-film', promptable: true,
        options: opts(['short-film', 'Short film'], ['feature', 'Feature'], ['ad', 'Ad spot'], ['music-video', 'Music video'], ['social', 'Social short'], ['series-ep', 'Series episode'], ['trailer', 'Trailer']) },
      variantCountParam,
    ],
  },

  // R12 P1: Write Script is the Prompt card's AI writing mode. Old cards are converted on load
  // (lib/pipeline/promptTagsMigration.ts); this def only keeps an unconverted graph readable.
  'script-gen': {
    type: 'script-gen', stage: 'script',
    title: 'Prompt', subtitle: 'Converted to a Prompt card on load', icon: 'pen-line',
    execution: 'banana-text',
    legacy: true,
    inputs: [
      { id: 'scripts', label: 'Prompt', type: 'script', optional: true, multi: true },
      { id: 'logline', label: 'Logline', type: 'text', optional: true },
      { id: 'moodboard', label: 'Moodboard', type: 'image-set', optional: true },
    ],
    outputs: [{ id: 'script', label: 'Script', type: 'script' }],
    promptTemplate: 'Write a {length}-minute {genre} screenplay in {format} format. Logline: {logline} {__input_logline}. Acts: {actStructure}. Audience: {audience}. Language: {language}. Dialogue style: {dialogueStyle}. Setting: {setting}. Include scene headings, action lines, and realistic dialogue. {notes}',
    params: [
      { id: 'model', label: 'Model', widget: 'select', section: 'Generation', default: 'gemini-3.8-flash',
        options: opts(['gemini-3.8-flash', 'Gemini 3.8 Flash'], ['gemini-3.7-flash', 'Gemini 3.7 Flash'], ['gemini-3.6-flash', 'Gemini 3.6 Flash'], ['gemini-3.5-flash', 'Gemini 3.5 Flash']) },
      { id: 'language', label: 'Language', widget: 'select', section: 'Story', options: LANGUAGES, default: 'en', promptable: true },
      { id: 'format', label: 'Format', widget: 'select', section: 'Story', default: 'fountain', promptable: true,
        options: opts(['fountain', 'Fountain'], ['treatment', 'Treatment'], ['beat-sheet', 'Beat sheet'], ['voiceover', 'Voice-over'], ['dialogue-only', 'Dialogue']) },
      { id: 'generationMode', label: 'Mode', widget: 'select', section: 'Generation', default: 'generate',
        options: opts(['generate', 'New draft'], ['merge', 'Weave @tags'], ['continue', 'Continue'], ['refine', 'Refine']) },
      { id: 'length', label: 'Target length (min)', widget: 'slider', section: 'Story', default: 2, min: 1, max: 30, step: 1, promptable: true },
      { id: 'targetWords', label: 'Target words', widget: 'number', section: 'Story', default: 330, min: 50, max: 8000, step: 50, promptable: true },
      { id: 'logline', label: 'Logline (if no input)', widget: 'textarea', section: 'Story', promptable: true },
      { id: 'genre', label: 'Genre', widget: 'select', section: 'Story', options: GENRES, default: 'drama', promptable: true },
      { id: 'tone', label: 'Tone', widget: 'select', section: 'Story', options: MOODS, default: 'tense', promptable: true },
      { id: 'actStructure', label: 'Structure', widget: 'select', section: 'Story', default: 'three-act', promptable: true,
        options: opts(['three-act', 'Three acts'], ['five-act', 'Five acts'], ['heros-journey', "Hero's journey"], ['kishotenketsu', 'Kishōtenketsu'], ['nonlinear', 'Non-linear'], ['vignette', 'Vignette'], ['loop', 'Loop / hook (social)']) },
      { id: 'setting', label: 'Setting', widget: 'text', section: 'Story', promptable: true },
      { id: 'audience', label: 'Audience', widget: 'select', section: 'Story', default: 'general', promptable: true,
        options: opts(['general', 'General'], ['kids', 'Kids'], ['teens', 'Teens'], ['adults', 'Adults'], ['professional', 'Professional / B2B']) },
      { id: 'dialogueStyle', label: 'Dialogue style', widget: 'select', section: 'Dialogue', default: 'naturalistic', promptable: true,
        options: opts(['naturalistic', 'Naturalistic'], ['snappy', 'Snappy / witty'], ['sparse', 'Sparse / minimal'], ['theatrical', 'Theatrical'], ['voiceover', 'Voice-over driven'], ['silent', 'No dialogue']) },
      { id: 'notes', label: 'Director notes', widget: 'textarea', section: 'Story', promptable: true },
      { id: 'temperature', label: 'Creativity', widget: 'slider', section: 'Generation', default: 0.9, min: 0, max: 2, step: 0.1 },
      variantCountParam,
    ],
  },

  'dialogue-polish': {
    type: 'dialogue-polish', stage: 'script',
    title: 'Polish Dialogue', subtitle: 'Make lines realistic', icon: 'message-circle',
    execution: 'banana-text',
    inputs: [{ id: 'script', label: 'Script', type: 'script' }],
    outputs: [{ id: 'script', label: 'Script', type: 'script' }],
    promptTemplate: 'Rewrite ONLY the dialogue of this screenplay to be more {direction}. Keep structure, scene headings, and action lines untouched. Subtext level: {subtext}. Keep each character voice distinct. {notes}\n\nSCRIPT:\n{__input_script}',
    params: [
      { id: 'direction', label: 'Direction', widget: 'select', section: 'Polish', default: 'realistic', promptable: true,
        options: opts(['realistic', 'Realistic & natural'], ['funnier', 'Funnier'], ['tighter', 'Tighter / shorter'], ['darker', 'Darker'], ['warmer', 'Warmer'], ['period', 'Period-accurate']) },
      { id: 'subtext', label: 'Subtext', widget: 'slider', section: 'Polish', default: 0.6, min: 0, max: 1, step: 0.1, help: '0 = on-the-nose, 1 = everything implied', promptable: true },
      { id: 'notes', label: 'Notes', widget: 'textarea', section: 'Polish', promptable: true },
      variantCountParam,
    ],
  },

  'prompt-craft': {
    type: 'prompt-craft', stage: 'script',
    title: 'Prompt Lab (AI)', subtitle: 'The AI writes image prompts from your story', icon: 'flask',
    tags: ['ai', 'prompt', 'write prompts', 'story'],
    execution: 'banana-text',
    inputs: [
      { id: 'script', label: 'Script', type: 'script', optional: true },
      { id: 'moodboard', label: 'Moodboard', type: 'image-set', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
    ],
    outputs: [{ id: 'prompts', label: 'Prompts', type: 'text' }],
    promptTemplate: 'Act as a prompt engineer for an image model. From this story material, craft {count} production-ready image prompts for the {target} moment. Each prompt: subject + action, {detailLevel} detail, camera (shot size, lens, angle), lighting, mood, style keywords, and a negative list. Format each as "PROMPT n:" then the prompt, then "NEGATIVE:" line. Emphasis: {emphasis}. [[Visual style: {__input_style}.]] {notes}\n\nSTORY:\n{__input_script}',
    params: [
      { id: 'target', label: 'Target moment', widget: 'text', section: 'Brief', placeholder: 'opening shot, climax, reveal…', default: 'key scene', promptable: true },
      { id: 'count', label: 'Prompts per run', widget: 'slider', section: 'Brief', default: 3, min: 1, max: 8, step: 1, promptable: true },
      { id: 'detailLevel', label: 'Detail level', widget: 'select', section: 'Brief', default: 'rich', promptable: true,
        options: opts(['minimal', 'Minimal'], ['rich', 'Rich'], ['exhaustive', 'Exhaustive']) },
      { id: 'emphasis', label: 'Emphasis', widget: 'multiselect', section: 'Brief', default: ['composition', 'lighting'], promptable: true,
        options: opts(['composition', 'Composition'], ['lighting', 'Lighting'], ['character', 'Character fidelity'], ['atmosphere', 'Atmosphere'], ['color', 'Color story'], ['texture', 'Texture / materials']) },
      { id: 'notes', label: 'Notes', widget: 'textarea', section: 'Brief', promptable: true },
      variantCountParam,
    ],
  },

  'script-breakdown': {
    type: 'script-breakdown', stage: 'script',
    title: 'Scene Breakdown', subtitle: 'Script → structured scenes', icon: 'list-tree',
    execution: 'banana-text',
    inputs: [{ id: 'script', label: 'Script', type: 'script' }],
    outputs: [{ id: 'scenes', label: 'Scenes', type: 'data' }],
    promptTemplate: 'Break this screenplay into a JSON array of scenes. For each scene: {"slug","location","timeOfDay","characters":[],"props":[],"summary","emotionalBeat","estimatedSeconds"}. Return ONLY JSON.\n\nSCRIPT:\n{__input_script}',
    params: [
      { id: 'granularity', label: 'Granularity', widget: 'select', section: 'Breakdown', default: 'scene',
        options: opts(['scene', 'Per scene'], ['beat', 'Per beat'], ['shot', 'Per implied shot']) },
    ],
  },

  // ═══ STAGE 3 — WORLD (CHARACTERS / LOCATIONS / PROPS) ════════════════════

  'character-profile': {
    type: 'character-profile', stage: 'world',
    collapsePorts: true, // R15 PT-1
    defaultHeight: 240, // R15 CH-1: the bible face shows every count without clipping
    title: 'Character', subtitle: 'Character Bible — look, references, voice', icon: 'user',
    execution: 'manual',
    // W10 fix (lane reuse): reference pictures live in params.refs (panel slot, lib/pipeline/characterRefs.ts);
    // its one version = name + look + first picture (runner lib/pipeline/runners/character.ts).
    // R14 CORE: the Character Bible lives in params.bible (lib/bible, read with bibleOf — legacy params lazily);
    // wired Import pictures → bible refs, wired audio → voice samples (lib/pipeline/bibleSync.ts, same undo step).
    inputs: [
      { id: 'script', label: 'Prompt', type: 'script', optional: true }, // R15.2: glossary says Prompt, never Script
      { id: 'refs', label: 'Pictures', type: 'image-set', optional: true, multi: true },
      { id: 'voice', label: 'Voice samples', type: 'audio', optional: true, multi: true },
    ],
    outputs: [{ id: 'character', label: 'Character', type: 'character' }],
    params: [
      { id: 'name', label: 'Name', widget: 'text', section: 'Identity', promptable: true },
      { id: 'role', label: 'Role', widget: 'select', section: 'Identity', default: 'protagonist', promptable: true,
        options: opts(['protagonist', 'Protagonist'], ['antagonist', 'Antagonist'], ['deuteragonist', 'Deuteragonist'], ['mentor', 'Mentor'], ['sidekick', 'Sidekick'], ['love-interest', 'Love interest'], ['ensemble', 'Ensemble'], ['narrator', 'Narrator'], ['extra', 'Background']) },
      { id: 'age', label: 'Age', widget: 'number', section: 'Identity', default: 30, min: 0, max: 120, promptable: true },
      { id: 'gender', label: 'Gender', widget: 'text', section: 'Identity', promptable: true },
      { id: 'appearance', label: 'Appearance', widget: 'textarea', section: 'Look', placeholder: 'Face, hair, build, distinguishing marks…', promptable: true },
      { id: 'wardrobe', label: 'Wardrobe', widget: 'textarea', section: 'Look', promptable: true },
      { id: 'personality', label: 'Personality', widget: 'textarea', section: 'Inner life', promptable: true },
      { id: 'want', label: 'Want (external goal)', widget: 'text', section: 'Inner life', promptable: true },
      { id: 'need', label: 'Need (internal)', widget: 'text', section: 'Inner life', promptable: true },
      { id: 'arc', label: 'Arc', widget: 'textarea', section: 'Inner life', promptable: true },
      { id: 'voiceStyle', label: 'Voice', widget: 'select', section: 'Voice', options: VOICE_STYLES, default: 'natural', promptable: true },
      { id: 'accent', label: 'Accent / speech quirks', widget: 'text', section: 'Voice', promptable: true },
    ],
  },

  'character-sheet-gen': {
    type: 'character-sheet-gen', stage: 'world',
    collapsePorts: true, // R15 PT-1
    title: 'Character Sheet', subtitle: 'banana2 turnaround & expressions', icon: 'contact',
    execution: 'banana-image',
    inputs: [
      { id: 'character', label: 'Character', type: 'character', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
      { id: 'ref', label: 'Face ref', type: 'image', optional: true },
    ],
    outputs: [{ id: 'sheet', label: 'Sheet', type: 'image' }],
    // R14 CORE: Run goes through lib/pipeline/runners/characterSheet.ts (bible phrases + labelled refs + live Style DNA +
    // negatives). This template is the fallback reading only: every own field is an optional clause (no ", years old",
    // "Wearing .", "Pose: ."), no default "{artStyle} style" that contradicts a wired Style DNA.
    promptTemplate: 'Character reference sheet[[ of {name}]]. [[{appearance}.]] Layout: {layout}. [[Dominant emotion: {emotion} at {emotionIntensity} intensity.]] [[Pose: {pose}.]] Neutral background, consistent identity across poses. [[{__input_character}.]] [[{__input_style}]]',
    params: [
      { id: 'name', label: 'Name (if no input)', widget: 'text', section: 'Character', promptable: true },
      { id: 'appearance', label: 'Appearance (if no input)', widget: 'textarea', section: 'Character', promptable: true },
      { id: 'layout', label: 'Sheet layout', widget: 'select', section: 'Sheet', default: 'turnaround', promptable: true,
        options: opts(['turnaround', 'Front / side / back turnaround'], ['expressions', '9 facial expressions grid'], ['poses', 'Action pose sheet'], ['closeup', 'Portrait close-up'], ['full-outfits', 'Outfit variations']) },
      { id: 'emotion', label: 'Emotion', widget: 'select', section: 'Performance', default: 'neutral', promptable: true,
        help: 'Generate one version per emotion — they stack on the node',
        options: opts(['neutral', 'Neutral'], ['joy', 'Joy'], ['sadness', 'Sadness'], ['anger', 'Anger'], ['fear', 'Fear'], ['surprise', 'Surprise'], ['disgust', 'Disgust'], ['contempt', 'Contempt'], ['determination', 'Determination'], ['tenderness', 'Tenderness'], ['exhaustion', 'Exhaustion'], ['suspicion', 'Suspicion'], ['awe', 'Awe'], ['shame', 'Shame'], ['pride', 'Pride'], ['longing', 'Longing']) },
      { id: 'emotionIntensity', label: 'Emotion intensity', widget: 'select', section: 'Performance', default: 'moderate', promptable: true,
        options: opts(['subtle', 'Subtle'], ['moderate', 'Moderate'], ['strong', 'Strong'], ['extreme', 'Extreme']) },
      { id: 'pose', label: 'Pose / attitude', widget: 'text', section: 'Performance', placeholder: 'arms crossed, mid-stride, slumped…', promptable: true },
      // R14 FIX STUDIO (ADVOCATE-14): the run (runners/characterSheet.ts `sheetStyle`) reads ONLY the art style, and only
      // when no Style DNA / style text is wired — no Mood / Color notes / strength that are never sent.
      { ...styleParams[0], label: 'Art style (if no Style DNA)', help: 'Used only when no Style DNA is wired into Style — the panel above shows the style that is sent.' },
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'location-profile': {
    type: 'location-profile', stage: 'world',
    title: 'Location', subtitle: 'Define a place', icon: 'map-pin',
    execution: 'manual',
    inputs: [{ id: 'script', label: 'Script', type: 'script', optional: true }],
    outputs: [{ id: 'location', label: 'Location', type: 'location' }],
    params: [
      { id: 'name', label: 'Name', widget: 'text', section: 'Place', promptable: true },
      { id: 'interior', label: 'Interior / Exterior', widget: 'select', section: 'Place', default: 'ext',
        options: opts(['int', 'Interior'], ['ext', 'Exterior'], ['both', 'Both']), promptable: true },
      { id: 'description', label: 'Description', widget: 'textarea', section: 'Place', promptable: true },
      { id: 'timeOfDay', label: 'Default time', widget: 'select', section: 'Atmosphere', options: TIME_OF_DAY, default: 'golden-hour', promptable: true },
      { id: 'weather', label: 'Weather', widget: 'select', section: 'Atmosphere', options: WEATHER, default: 'clear', promptable: true },
      { id: 'props', label: 'Key props', widget: 'tags', section: 'Set dressing', promptable: true },
      { id: 'soundscape', label: 'Soundscape', widget: 'text', section: 'Atmosphere', placeholder: 'distant traffic, gulls, hum of neon…', promptable: true },
    ],
  },

  'location-plate-gen': {
    type: 'location-plate-gen', stage: 'world',
    title: 'Location Plates', subtitle: 'banana2 establishing views', icon: 'mountain',
    execution: 'banana-image',
    inputs: [
      { id: 'location', label: 'Location', type: 'location', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
      refsInput,
    ],
    outputs: [{ id: 'plate', label: 'Plate', type: 'image' }],
    promptTemplate: 'Establishing plate of {name}: {description}. [[Place: {__input_location}.]] {timeOfDay}, {weather}. {shotSize} from {angle}, {lens} lens, {lighting} lighting, {artStyle}. [[Look: {__input_style}.]] {extra}',
    params: [
      { id: 'name', label: 'Location (if no input)', widget: 'text', section: 'Place', promptable: true },
      { id: 'description', label: 'Description (if no input)', widget: 'textarea', section: 'Place', promptable: true },
      { id: 'timeOfDay', label: 'Time of day', widget: 'select', section: 'Atmosphere', options: TIME_OF_DAY, default: 'golden-hour', promptable: true },
      { id: 'weather', label: 'Weather', widget: 'select', section: 'Atmosphere', options: WEATHER, default: 'clear', promptable: true },
      ...cameraParams,
      ...styleParams,
      { id: 'extra', label: 'Extra direction', widget: 'textarea', section: 'Place', promptable: true },
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'prop-design': {
    type: 'prop-design', stage: 'world',
    title: 'Prop Design', subtitle: 'banana2 object concepts', icon: 'box',
    execution: 'banana-image',
    inputs: [
      { id: 'style', label: 'Style', type: 'style', optional: true },
      refsInput,
    ],
    outputs: [{ id: 'prop', label: 'Prop', type: 'image' }],
    promptTemplate: 'Prop design sheet: {name}. {description}. Material: {material}. Condition: {condition}. Multiple angles on neutral background, {artStyle}. [[Look: {__input_style}.]] {extra}',
    params: [
      { id: 'name', label: 'Prop name', widget: 'text', section: 'Prop', promptable: true },
      { id: 'description', label: 'Description', widget: 'textarea', section: 'Prop', promptable: true },
      { id: 'material', label: 'Materials', widget: 'text', section: 'Prop', promptable: true },
      { id: 'condition', label: 'Condition', widget: 'select', section: 'Prop', default: 'used', promptable: true,
        options: opts(['pristine', 'Pristine / new'], ['used', 'Used / worn'], ['damaged', 'Damaged'], ['ancient', 'Ancient / relic']) },
      { id: 'extra', label: 'Extra direction', widget: 'textarea', section: 'Prop', promptable: true },
      ...styleParams,
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '1:1' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'model3d-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'model3d-import', stage: 'world',
    title: 'Import 3D Model', subtitle: 'GLB / OBJ real geometry', icon: 'boxes',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'model', label: 'Model', type: '3d' }],
    params: [
      { id: 'file', label: '3D file (.glb .gltf .obj)', widget: 'file', section: 'Source' },
      { id: 'name', label: 'Object name', widget: 'text', section: 'Source', promptable: true },
      { id: 'description', label: 'What it looks like', widget: 'textarea', section: 'Source',
        placeholder: 'weathered bronze astrolabe, 30cm, engraved rings…',
        help: 'Used in prompts so generations match the real object', promptable: true },
      { id: 'materials', label: 'Materials', widget: 'text', section: 'Source', promptable: true },
      { id: 'scaleRef', label: 'Real-world size', widget: 'text', section: 'Source', placeholder: '30 cm tall', promptable: true },
      { id: 'renderNote', label: 'Placement note', widget: 'textarea', section: 'Usage',
        placeholder: 'hero prop, always on the desk, key light from left…', promptable: true },
    ],
  },

  // ═══ STAGE 4 — STORYBOARD ════════════════════════════════════════════════

  'shotlist-gen': {
    type: 'shotlist-gen', stage: 'storyboard',
    title: 'Shot List', subtitle: 'Scenes → numbered shots', icon: 'list-ordered',
    execution: 'banana-text',
    inputs: [
      { id: 'script', label: 'Script', type: 'script', optional: true },
      { id: 'scenes', label: 'Scenes', type: 'data', optional: true },
    ],
    outputs: [{ id: 'shotlist', label: 'Shot list', type: 'shotlist' }],
    promptTemplate: 'Create a shot list as a JSON array from this script. Pacing: {pacing}. Coverage: {coverage}. Max shots: {maxShots}. Each item: {"shot":"1A","sceneSlug","shotSize","angle","move","lens","description","dialogueCue","durationSeconds","transitionOut"}. Return ONLY JSON.\n\nSCRIPT:\n{__input_script} [[\n\nSCENES:\n{__input_scenes}]]',
    params: [
      { id: 'pacing', label: 'Pacing', widget: 'select', section: 'Coverage', default: 'balanced', promptable: true,
        options: opts(['slow', 'Slow / contemplative'], ['balanced', 'Balanced'], ['fast', 'Fast / kinetic'], ['music-video', 'Music-video rapid']) },
      { id: 'coverage', label: 'Coverage style', widget: 'select', section: 'Coverage', default: 'classic', promptable: true,
        options: opts(['classic', 'Classic master + coverage'], ['oners', 'Long oners'], ['handheld-doc', 'Handheld documentary'], ['locked', 'Locked-off tableau'], ['pov-heavy', 'POV heavy']) },
      { id: 'maxShots', label: 'Max shots', widget: 'slider', section: 'Coverage', default: 24, min: 4, max: 120, step: 1, promptable: true },
    ],
  },

  'storyboard-frame': {
    type: 'storyboard-frame', stage: 'storyboard',
    title: 'Storyboard Frames', subtitle: 'banana2 draws each shot', icon: 'layout-grid',
    execution: 'banana-image',
    inputs: [
      { id: 'shotlist', label: 'Shot list', type: 'shotlist', optional: true },
      { id: 'characters', label: 'Characters', type: 'character', optional: true, multi: true },
      { id: 'location', label: 'Location', type: 'location', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
      refsInput,
    ],
    outputs: [{ id: 'frame', label: 'Frame', type: 'image' }],
    promptTemplate: 'Storyboard frame, shot {shotNumber}: {action}. [[Characters: {__input_characters}.]] [[Location: {__input_location}.]] {shotSize} from {angle}, {lens}. {lighting} lighting. Style: {boardStyle}. [[Look: {__input_style}.]] Include {annotations}. {extra} [[Shot list: {__input_shotlist}]]',
    params: [
      { id: 'shotNumber', label: 'Shot #', widget: 'text', section: 'Shot', default: '1A', promptable: true },
      { id: 'action', label: 'Action in frame', widget: 'textarea', section: 'Shot', promptable: true },
      { id: 'boardStyle', label: 'Board style', widget: 'select', section: 'Style', default: 'pencil', promptable: true,
        options: opts(['pencil', 'Pencil sketch'], ['ink', 'Ink linework'], ['toned', 'Toned grayscale'], ['color-rough', 'Color rough'], ['full-color', 'Full color'], ['3d-blockout', '3D blockout']) },
      { id: 'annotations', label: 'Annotations', widget: 'multiselect', section: 'Style', promptable: true,
        options: opts(['arrows', 'Motion arrows'], ['frame-lines', 'Frame lines'], ['shot-number', 'Shot number'], ['lens-notes', 'Lens notes'], ['none', 'None']), default: ['arrows', 'shot-number'] },
      ...cameraParams,
      { id: 'extra', label: 'Extra direction', widget: 'textarea', section: 'Shot', promptable: true },
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'animatic': {
    type: 'animatic', stage: 'storyboard',
    title: 'Animatic', subtitle: 'Timed frame sequence · plan only', icon: 'gallery-horizontal',
    specOnly: 'Plan only — no video processed',
    execution: 'compose',
    inputs: [
      { id: 'frames', label: 'Frames', type: 'image', multi: true },
      { id: 'shotlist', label: 'Shot list', type: 'shotlist', optional: true },
      { id: 'scratch', label: 'Scratch audio', type: 'audio', optional: true },
    ],
    outputs: [{ id: 'animatic', label: 'Animatic', type: 'video' }],
    params: [
      { id: 'defaultShotSeconds', label: 'Default shot length (s)', widget: 'slider', section: 'Timing', default: 2.5, min: 0.5, max: 10, step: 0.25 },
      { id: 'fps', label: 'FPS', widget: 'select', section: 'Timing', default: '24',
        options: opts(['12', '12'], ['24', '24'], ['25', '25'], ['30', '30']) },
      { id: 'kenBurns', label: 'Ken Burns drift', widget: 'toggle', section: 'Motion', default: true },
      { id: 'showShotNumbers', label: 'Burn-in shot numbers', widget: 'toggle', section: 'Overlay', default: true },
    ],
  },

  // ═══ STAGE 5 — VISUALS ═══════════════════════════════════════════════════

  'image-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'image-import', stage: 'visual',
    title: 'Import Image', subtitle: 'Bring your own frame', icon: 'image-plus',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'image', label: 'Image', type: 'image' }],
    params: [{ id: 'file', label: 'Image file', widget: 'file', section: 'Source' }],
  },

  'sketch-gen': {
    type: 'sketch-gen', stage: 'visual',
    title: 'AI rough sketch', subtitle: 'The AI draws a quick composition sketch', icon: 'pencil',
    tags: ['ai', 'rough', 'thumbnail', 'composition', 'generate'],
    execution: 'banana-image',
    inputs: [
      { id: 'prompt', label: 'Prompt', type: 'text', optional: true },
      { id: 'script', label: 'Script', type: 'script', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
    ],
    outputs: [{ id: 'sketch', label: 'Sketch', type: 'image' }],
    promptTemplate: '{__input_prompt} Loose {sketchStyle} sketch exploring composition: {subject}. [[Story: {__input_script|4000}.]] {shotSize} from {angle}. Focus on {focus} — rough, energetic linework, no polish, values only. [[Look: {__input_style}.]] {extra}',
    params: [
      { id: 'subject', label: 'Subject / moment', widget: 'textarea', section: 'Sketch', promptable: true },
      { id: 'sketchStyle', label: 'Sketch style', widget: 'select', section: 'Sketch', default: 'pencil', promptable: true,
        options: opts(['pencil', 'Pencil rough'], ['charcoal', 'Charcoal'], ['ink-thumbnail', 'Ink thumbnail'], ['marker', 'Marker layout'], ['digital-blockin', 'Digital block-in'], ['gesture', 'Gesture lines']) },
      { id: 'focus', label: 'Explore', widget: 'multiselect', section: 'Sketch', default: ['composition'], promptable: true,
        options: opts(['composition', 'Composition'], ['silhouette', 'Silhouettes'], ['values', 'Value masses'], ['perspective', 'Perspective'], ['staging', 'Staging / blocking']) },
      { id: 'shotSize', label: 'Shot size', widget: 'select', section: 'Camera', options: CAMERA_SHOTS, default: 'wide', promptable: true },
      { id: 'angle', label: 'Angle', widget: 'select', section: 'Camera', options: CAMERA_ANGLES, default: 'eye-level', promptable: true },
      { id: 'extra', label: 'Extra direction', widget: 'textarea', section: 'Sketch', promptable: true },
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'keyframe-gen': {
    type: 'keyframe-gen', stage: 'visual',
    title: 'Key Visual', subtitle: 'banana2 hero frame', icon: 'sparkles',
    tags: ['generate', 'hero', 'key art', 'picture', 'render'],
    execution: 'banana-image',
    inputs: [
      { id: 'prompt', label: 'Prompt', type: 'text', optional: true },
      { id: 'sketch', label: 'Sketch', type: 'image', optional: true },
      { id: 'board', label: 'Storyboard frame', type: 'image', optional: true },
      { id: 'characters', label: 'Characters', type: 'character', optional: true, multi: true },
      { id: 'location', label: 'Location', type: 'location', optional: true },
      { id: 'models', label: '3D props', type: '3d', optional: true, multi: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
      { id: 'palette', label: 'Palette', type: 'palette', optional: true },
      refsInput,
    ],
    outputs: [{ id: 'image', label: 'Image', type: 'image' }],
    promptTemplate: '{__input_prompt} {subject}. [[Characters: {__input_characters}.]] [[Location: {__input_location}.]] [[Props present: {__input_models}.]] {shotSize} from {angle}, {lens} lens, {depthOfField} depth of field. Focus on {focusSubject}. {lighting} lighting, {mood} mood, {artStyle}. {colorNotes}. [[Look: {__input_style}.]] [[Palette: {__input_palette}.]] {extra} [[Avoid: {negative}.]]',
    params: [
      { id: 'subject', label: 'Subject / action', widget: 'textarea', section: 'Prompt', promptable: true },
      { id: 'extra', label: 'Details', widget: 'textarea', section: 'Prompt', promptable: true },
      { id: 'negative', label: 'Avoid', widget: 'text', section: 'Prompt', placeholder: 'text, watermark, extra fingers…', promptable: true },
      { id: 'focusSubject', label: 'Focus on', widget: 'text', section: 'Camera', placeholder: 'her eyes, the letter in his hand…', default: 'the main subject', promptable: true },
      ...cameraParams,
      ...styleParams,
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'image-edit': {
    type: 'image-edit', stage: 'visual',
    title: 'AI Edit', subtitle: 'banana2 modifies any part', icon: 'wand',
    execution: 'banana-image-edit',
    inputs: [
      { id: 'image', label: 'Image', type: 'image' },
      { id: 'reference', label: 'Reference', type: 'image', optional: true },
    ],
    outputs: [{ id: 'image', label: 'Image', type: 'image' }],
    promptTemplate: '{operation}: {instruction}. Preserve everything else exactly. Keep original style, lighting and composition. {strengthNote}',
    params: [
      { id: 'operation', label: 'Operation', widget: 'select', section: 'Edit', default: 'modify', promptable: true,
        options: opts(
          ['modify', 'Modify region'], ['add', 'Add element'], ['remove', 'Remove element'],
          ['replace-bg', 'Replace background'], ['restyle', 'Restyle whole image'],
          ['relight', 'Relight'], ['recolor', 'Recolor'], ['outpaint', 'Extend / outpaint'],
          ['face-fix', 'Fix face'], ['hands-fix', 'Fix hands'], ['detail-up', 'Enhance details'],
          ['age', 'Age / de-age subject'], ['weather', 'Change weather'], ['time', 'Change time of day'],
          ['expression', 'Change expression'], ['pose', 'Adjust pose'], ['cleanup', 'Cleanup artifacts'],
        ) },
      { id: 'instruction', label: 'Instruction', widget: 'textarea', section: 'Edit', placeholder: 'Turn the red coat into deep navy…', promptable: true },
      { id: 'strength', label: 'Edit strength', widget: 'slider', section: 'Edit', default: 0.7, min: 0.1, max: 1, step: 0.05 },
      { id: 'preserveIdentity', label: 'Preserve identity', widget: 'toggle', section: 'Edit', default: true },
      variantCountParam,
    ],
  },

  'color-grade': {
    type: 'color-grade', stage: 'visual',
    title: 'Color Grade', subtitle: 'Banana 3 · look, balance and colour direction', icon: 'sliders',
    // W9: Retouch "Color" merged in (direction + mood); runs as a Nano Banana 3 edit (lib/pipeline/runners/editNodes.ts).
    // The template below still builds the look + balance part, so saved projects grade as before.
    execution: 'nb3',
    inputs: [
      { id: 'image', label: 'Image', type: 'image' },
      { id: 'palette', label: 'Palette', type: 'palette', optional: true },
    ],
    outputs: [{ id: 'image', label: 'Image', type: 'image' }],
    promptTemplate: 'Color grade this image: {look} look. Exposure {exposure}, contrast {contrast}, saturation {saturation}, temperature {temperature}, tint {tint}. Shadows toward {shadowColor}, highlights toward {highlightColor}. Film grain {grain}, vignette {vignette}. [[Match this palette: {__input_palette}.]] Keep content identical.',
    params: [
      { id: 'direction', label: 'Color direction', widget: 'textarea', section: 'Look', default: '',
        placeholder: 'teal shadows, amber highlights, muted mids — like a cold coastal morning' },
      { id: 'mood', label: 'Mood', widget: 'select', section: 'Look', default: '', options: [{ value: '', label: 'No mood change' }, ...MOODS] },
      { id: 'look', label: 'Look preset', widget: 'select', section: 'Look', default: 'cinematic-teal-orange', promptable: true,
        options: opts(
          ['cinematic-teal-orange', 'Teal & Orange'], ['bleach-bypass', 'Bleach bypass'],
          ['day-for-night', 'Day for night'], ['pastel', 'Pastel'], ['noir-bw', 'Noir B&W'],
          ['golden', 'Golden warm'], ['cool-thriller', 'Cool thriller'], ['vintage-70s', 'Vintage 70s'],
          ['vhs', 'VHS'], ['cross-process', 'Cross-process'], ['natural', 'Natural / none'],
        ) },
      { id: 'exposure', label: 'Exposure', widget: 'slider', section: 'Balance', default: 0, min: -2, max: 2, step: 0.1, promptable: true },
      { id: 'contrast', label: 'Contrast', widget: 'slider', section: 'Balance', default: 0, min: -1, max: 1, step: 0.05, promptable: true },
      { id: 'saturation', label: 'Saturation', widget: 'slider', section: 'Balance', default: 0, min: -1, max: 1, step: 0.05, promptable: true },
      { id: 'temperature', label: 'Temperature', widget: 'slider', section: 'Balance', default: 0, min: -1, max: 1, step: 0.05, promptable: true },
      { id: 'tint', label: 'Tint', widget: 'slider', section: 'Balance', default: 0, min: -1, max: 1, step: 0.05, promptable: true },
      { id: 'shadowColor', label: 'Shadow tint', widget: 'color', section: 'Split tone', default: '#1e3a5f', promptable: true },
      { id: 'highlightColor', label: 'Highlight tint', widget: 'color', section: 'Split tone', default: '#ffd9a0', promptable: true },
      { id: 'grain', label: 'Grain', widget: 'slider', section: 'Texture', default: 0.15, min: 0, max: 1, step: 0.05, promptable: true },
      { id: 'vignette', label: 'Vignette', widget: 'slider', section: 'Texture', default: 0.2, min: 0, max: 1, step: 0.05, promptable: true },
      { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: opts(['1K', '1K'], ['2K', '2K'], ['4K', '4K']) },
      { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Render', default: 'medium',
        options: opts(['minimal', 'Minimal (fast)'], ['medium', 'Medium'], ['high', 'High (precise)']) },
    ],
    tags: ['color', 'colour', 'grade', 'grading', 'look', 'lut', 'mood', 'retouch', 'banana 3', 'nb3'],
  },

  // ═══ STAGE 6 — MOTION ════════════════════════════════════════════════════

  'video-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'video-import', stage: 'motion',
    title: 'Import Video', subtitle: 'Bring your own footage', icon: 'file-video',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'video', label: 'Video', type: 'video' }],
    params: [
      { id: 'file', label: 'Video file', widget: 'file', section: 'Source' },
      { id: 'trimIn', label: 'Trim in (s)', widget: 'number', section: 'Trim', default: 0, min: 0 },
      { id: 'trimOut', label: 'Trim out (s)', widget: 'number', section: 'Trim', default: 0, min: 0, help: '0 = full length' },
    ],
  },

  'image-to-video': {
    type: 'image-to-video', stage: 'motion',
    // R19 CATALOG (P2): it asks the image model for ONE moved still — never a clip. Port id stays 'video' so saved
    // wires keep their end; its type is now a picture (old wires: lib/pipeline/nodes/honestOutputs.ts).
    title: 'Animate Image (still)', subtitle: 'One still of the next moment — no video', icon: 'play',
    execution: 'banana-image-edit',
    inputs: [
      { id: 'image', label: 'Image', type: 'image' },
      { id: 'endImage', label: 'End frame', type: 'image', optional: true },
    ],
    outputs: [{ id: 'video', label: 'Still', type: 'image' }],
    promptTemplate: 'Animate this frame: {motionPrompt}. Camera: {cameraMove} at {moveSpeed} speed. Subject motion: {subjectMotion}. Ambient motion: {ambient}. Duration {duration}s, {fps} fps. Loop: {loop}.',
    params: [
      { id: 'motionPrompt', label: 'Motion description', widget: 'textarea', section: 'Motion', placeholder: 'Her scarf lifts in the wind as the camera pushes in…', promptable: true },
      { id: 'cameraMove', label: 'Camera move', widget: 'select', section: 'Camera', options: CAMERA_MOVES, default: 'dolly-in', promptable: true },
      { id: 'moveSpeed', label: 'Move speed', widget: 'select', section: 'Camera', default: 'slow', promptable: true,
        options: opts(['very-slow', 'Very slow'], ['slow', 'Slow'], ['medium', 'Medium'], ['fast', 'Fast']) },
      { id: 'subjectMotion', label: 'Subject motion', widget: 'select', section: 'Motion', default: 'subtle', promptable: true,
        options: opts(['frozen', 'Frozen (camera only)'], ['subtle', 'Subtle life'], ['normal', 'Normal action'], ['dynamic', 'Dynamic action']) },
      { id: 'ambient', label: 'Ambient motion', widget: 'multiselect', section: 'Motion', promptable: true, default: ['atmosphere'],
        options: opts(['wind', 'Wind in hair/cloth'], ['water', 'Water movement'], ['fire', 'Fire flicker'], ['atmosphere', 'Dust / particles'], ['crowd', 'Background crowd'], ['rain', 'Rain'], ['snow', 'Snow'], ['none', 'None']) },
      { id: 'duration', label: 'Duration (s)', widget: 'slider', section: 'Timing', default: 5, min: 2, max: 10, step: 1, promptable: true },
      { id: 'fps', label: 'FPS', widget: 'select', section: 'Timing', default: '24', options: opts(['24', '24'], ['25', '25'], ['30', '30'], ['60', '60']), promptable: true },
      { id: 'loop', label: 'Seamless loop', widget: 'toggle', section: 'Timing', default: false, promptable: true },
      variantCountParam,
    ],
  },

  'motion-direction': {
    type: 'motion-direction', stage: 'motion',
    title: 'Motion Direction', subtitle: 'banana2 writes motion specs', icon: 'move',
    execution: 'banana-text',
    inputs: [
      { id: 'shotlist', label: 'Shot list', type: 'shotlist', optional: true },
      { id: 'frame', label: 'Frame', type: 'image', optional: true },
    ],
    outputs: [{ id: 'spec', label: 'Motion spec', type: 'data' }],
    promptTemplate: 'For each shot, write a precise motion-generation prompt (camera move, subject action, ambient motion, speed, easing). Style: {intensity} intensity, {handfeel}. Return JSON array [{"shot","motionPrompt","cameraMove","durationSeconds"}]. Shots:\n{__input_shotlist}',
    params: [
      { id: 'intensity', label: 'Intensity', widget: 'select', section: 'Direction', default: 'medium', promptable: true,
        options: opts(['minimal', 'Minimal'], ['medium', 'Medium'], ['high', 'High energy']) },
      { id: 'handfeel', label: 'Feel', widget: 'select', section: 'Direction', default: 'smooth', promptable: true,
        options: opts(['smooth', 'Smooth gimbal'], ['organic', 'Organic handheld'], ['mechanical', 'Mechanical precise']) },
    ],
  },

  'frame-interpolate': {
    type: 'frame-interpolate', stage: 'motion',
    title: 'Interpolate', subtitle: 'Smooth / slow-mo · plan only', icon: 'gauge',
    specOnly: 'Plan only — no video processed',
    execution: 'local',
    inputs: [{ id: 'video', label: 'Video', type: 'video' }],
    outputs: [{ id: 'video', label: 'Video', type: 'video' }],
    params: [
      { id: 'targetFps', label: 'Target FPS', widget: 'select', section: 'Interpolation', default: '60',
        options: opts(['30', '30'], ['48', '48'], ['60', '60'], ['120', '120']) },
      { id: 'slowmo', label: 'Slow-motion factor', widget: 'select', section: 'Interpolation', default: '1',
        options: opts(['1', '1× (none)'], ['2', '2×'], ['4', '4×'], ['8', '8×']) },
    ],
  },

  'stabilize': {
    type: 'stabilize', stage: 'motion',
    title: 'Stabilize', subtitle: 'Remove shake · plan only', icon: 'anchor',
    specOnly: 'Plan only — no video processed',
    execution: 'local',
    inputs: [{ id: 'video', label: 'Video', type: 'video' }],
    outputs: [{ id: 'video', label: 'Video', type: 'video' }],
    params: [
      { id: 'strength', label: 'Strength', widget: 'slider', section: 'Stabilize', default: 0.5, min: 0, max: 1, step: 0.05 },
      { id: 'cropMode', label: 'Crop mode', widget: 'select', section: 'Stabilize', default: 'auto',
        options: opts(['auto', 'Auto crop'], ['fixed', 'Fixed 5% crop'], ['none', 'No crop (borders)']) },
    ],
  },

  // ═══ STAGE 7 — AUDIO ═════════════════════════════════════════════════════

  'audio-import': {
    legacy: true, // W10: replaced by `import` in Add node / wheel; old projects still load it.
    type: 'audio-import', stage: 'audio',
    title: 'Import Audio', subtitle: 'Music, VO or SFX file', icon: 'file-audio',
    execution: 'import',
    inputs: [],
    outputs: [{ id: 'audio', label: 'Audio', type: 'audio' }],
    params: [
      { id: 'file', label: 'Audio file', widget: 'file', section: 'Source' },
      { id: 'kind', label: 'Kind', widget: 'select', section: 'Source', default: 'music',
        options: opts(['music', 'Music'], ['vo', 'Voice-over'], ['sfx', 'SFX'], ['ambience', 'Ambience']) },
      { id: 'gain', label: 'Gain (dB)', widget: 'slider', section: 'Level', default: 0, min: -24, max: 12, step: 0.5 },
    ],
  },

  'dialogue-tts': {
    type: 'dialogue-tts', stage: 'audio',
    title: 'Dialogue / VO', subtitle: 'Realistic speech synthesis', icon: 'mic',
    execution: 'banana-text',
    inputs: [
      { id: 'script', label: 'Script', type: 'script', optional: true },
      { id: 'character', label: 'Character', type: 'character', optional: true },
    ],
    outputs: [{ id: 'audio', label: 'Speech', type: 'audio' }],
    promptTemplate: 'Prepare a TTS performance script: mark up this dialogue with pacing, pauses (…), emphasis, breaths and emotional cues for a {voiceStyle} voice, {emotion} read, {pace} pace, {language}. [[Speaker: {__input_character}.]] Text: {text} {__input_script}',
    params: [
      { id: 'text', label: 'Line(s) to speak', widget: 'textarea', section: 'Text', promptable: true },
      { id: 'voiceStyle', label: 'Voice style', widget: 'select', section: 'Voice', options: VOICE_STYLES, default: 'natural', promptable: true },
      { id: 'language', label: 'Language', widget: 'select', section: 'Voice', options: LANGUAGES, default: 'en', promptable: true },
      { id: 'emotion', label: 'Emotion', widget: 'select', section: 'Performance', default: 'neutral', promptable: true,
        options: opts(['neutral', 'Neutral'], ['happy', 'Happy'], ['sad', 'Sad'], ['angry', 'Angry'], ['afraid', 'Afraid'], ['tender', 'Tender'], ['excited', 'Excited'], ['sarcastic', 'Sarcastic'], ['weary', 'Weary']) },
      { id: 'pace', label: 'Pace', widget: 'select', section: 'Performance', default: 'natural', promptable: true,
        options: opts(['very-slow', 'Very slow'], ['slow', 'Slow'], ['natural', 'Natural'], ['brisk', 'Brisk'], ['rapid', 'Rapid']) },
      { id: 'pitch', label: 'Pitch shift', widget: 'slider', section: 'Performance', default: 0, min: -12, max: 12, step: 1 },
      // R14 (VOICE P3): one take per Run (runner owns the batch) — no variant count.
    ],
  },

  'music-gen': {
    type: 'music-gen', stage: 'audio',
    // R19 CATALOG (P2): the text model writes a brief — no audio. Port id stays 'audio' (saved wires keep their end).
    title: 'Music brief', subtitle: 'Writes a music brief — no audio', icon: 'music',
    execution: 'banana-text',
    inputs: [{ id: 'script', label: 'Script / mood', type: 'script', optional: true }],
    outputs: [{ id: 'audio', label: 'Music brief', type: 'text' }],
    promptTemplate: 'Write a detailed music generation brief: {genre} at {bpm} BPM in {key}. Mood: {mood}. Instrumentation: {instruments}. Structure: {structure}. Duration {duration}s. Reference feel: {reference}. Describe intro/build/peak/outro with timestamps. [[Story / mood: {__input_script|4000}]]',
    params: [
      { id: 'genre', label: 'Genre', widget: 'select', section: 'Music', options: MUSIC_GENRES, default: 'orchestral', promptable: true },
      { id: 'mood', label: 'Mood', widget: 'select', section: 'Music', options: MOODS, default: 'epic', promptable: true },
      { id: 'bpm', label: 'BPM', widget: 'slider', section: 'Music', default: 100, min: 40, max: 200, step: 1, promptable: true },
      { id: 'key', label: 'Key', widget: 'select', section: 'Music', default: 'D minor', promptable: true,
        options: opts(['C major', 'C major'], ['G major', 'G major'], ['D major', 'D major'], ['A minor', 'A minor'], ['D minor', 'D minor'], ['E minor', 'E minor'], ['F# minor', 'F# minor'], ['Bb major', 'B♭ major']) },
      { id: 'instruments', label: 'Instrumentation', widget: 'tags', section: 'Music', promptable: true },
      { id: 'structure', label: 'Structure', widget: 'select', section: 'Music', default: 'build', promptable: true,
        options: opts(['loop', 'Ambient loop'], ['build', 'Slow build'], ['verse-chorus', 'Verse-chorus'], ['sting', 'Sting / logo'], ['underscore', 'Underscore']) },
      { id: 'duration', label: 'Duration (s)', widget: 'slider', section: 'Music', default: 60, min: 5, max: 300, step: 5, promptable: true },
      { id: 'reference', label: 'Reference feel', widget: 'text', section: 'Music', placeholder: 'like a Sicario-era Jóhannsson pulse…', promptable: true },
      variantCountParam,
    ],
  },

  'sfx-gen': {
    type: 'sfx-gen', stage: 'audio',
    // R19 CATALOG (P2): the text model writes a cue list — no audio. Port id stays 'audio' (saved wires keep their end).
    title: 'SFX & Ambience brief', subtitle: 'Writes a sound cue list — no audio', icon: 'waves',
    execution: 'banana-text',
    inputs: [{ id: 'shotlist', label: 'Shot list', type: 'shotlist', optional: true }],
    outputs: [{ id: 'audio', label: 'Sound cues', type: 'text' }],
    promptTemplate: 'Design a sound-effects cue list for: {description}. Category: {category}. Perspective: {perspective}. Intensity {intensity}. Return JSON [{"cue","description","durationSeconds","layer"}]. [[Shots: {__input_shotlist}]]',
    params: [
      { id: 'description', label: 'What we hear', widget: 'textarea', section: 'SFX', promptable: true },
      { id: 'category', label: 'Category', widget: 'select', section: 'SFX', default: 'ambience', promptable: true,
        options: opts(['ambience', 'Ambience bed'], ['foley', 'Foley'], ['impact', 'Impacts / hits'], ['whoosh', 'Whooshes'], ['ui', 'UI / tech'], ['nature', 'Nature'], ['urban', 'Urban'], ['scifi', 'Sci-fi'], ['horror', 'Horror texture']) },
      { id: 'perspective', label: 'Perspective', widget: 'select', section: 'SFX', default: 'medium', promptable: true,
        options: opts(['close', 'Close / intimate'], ['medium', 'Medium'], ['distant', 'Distant']) },
      { id: 'intensity', label: 'Intensity', widget: 'slider', section: 'SFX', default: 0.5, min: 0, max: 1, step: 0.05, promptable: true },
      variantCountParam,
    ],
  },

  'audio-mix': {
    type: 'audio-mix', stage: 'audio',
    title: 'Mix', subtitle: 'Balance all audio layers', icon: 'sliders-horizontal',
    execution: 'compose',
    inputs: [
      { id: 'dialogue', label: 'Dialogue', type: 'audio', optional: true, multi: true },
      { id: 'music', label: 'Music', type: 'audio', optional: true, multi: true },
      { id: 'sfx', label: 'SFX', type: 'audio', optional: true, multi: true },
    ],
    outputs: [{ id: 'mix', label: 'Mix', type: 'audio' }],
    params: [
      { id: 'dialogueLevel', label: 'Dialogue (dB)', widget: 'slider', section: 'Levels', default: 0, min: -24, max: 6, step: 0.5 },
      { id: 'musicLevel', label: 'Music (dB)', widget: 'slider', section: 'Levels', default: -12, min: -36, max: 6, step: 0.5 },
      { id: 'sfxLevel', label: 'SFX (dB)', widget: 'slider', section: 'Levels', default: -8, min: -36, max: 6, step: 0.5 },
      { id: 'ducking', label: 'Auto-duck music under dialogue', widget: 'toggle', section: 'Dynamics', default: true },
      { id: 'duckAmount', label: 'Duck amount (dB)', widget: 'slider', section: 'Dynamics', default: -9, min: -24, max: 0, step: 1 },
      { id: 'loudnessTarget', label: 'Loudness target', widget: 'select', section: 'Master', default: '-14',
        options: opts(['-14', '-14 LUFS (streaming)'], ['-16', '-16 LUFS (podcast)'], ['-23', '-23 LUFS (broadcast)'], ['-11', '-11 LUFS (loud social)']) },
      { id: 'limiter', label: 'True-peak limiter', widget: 'toggle', section: 'Master', default: true },
    ],
  },

  // ═══ STAGE 8 — ASSEMBLY / MONTAGE ════════════════════════════════════════

  'sequence': {
    type: 'sequence', stage: 'assembly',
    title: 'Sequence', subtitle: 'Order clips into a cut', icon: 'film',
    execution: 'compose',
    // R13: converted into a Film card on load (lib/film/migrate.ts); never offered.
    legacy: true,
    inputs: [
      { id: 'clips', label: 'Clips', type: 'video', multi: true },
      { id: 'mix', label: 'Audio mix', type: 'audio', optional: true },
      { id: 'shotlist', label: 'Shot list', type: 'shotlist', optional: true },
    ],
    outputs: [{ id: 'timeline', label: 'Timeline', type: 'timeline' }],
    params: [
      { id: 'orderMode', label: 'Ordering', widget: 'select', section: 'Cut', default: 'shotlist',
        options: opts(['shotlist', 'Follow shot list'], ['manual', 'Manual order'], ['beat-sync', 'Sync cuts to music beats']) },
      { id: 'defaultTransition', label: 'Default transition', widget: 'select', section: 'Cut', options: TRANSITIONS, default: 'cut' },
      { id: 'transitionDuration', label: 'Transition length (s)', widget: 'slider', section: 'Cut', default: 0.5, min: 0.1, max: 3, step: 0.1 },
      { id: 'pacingCurve', label: 'Pacing curve', widget: 'select', section: 'Rhythm', default: 'accelerate',
        options: opts(['even', 'Even'], ['accelerate', 'Accelerating'], ['decelerate', 'Decelerating'], ['wave', 'Wave (tension-release)']) },
      { id: 'holdFirst', label: 'Hold first shot (s)', widget: 'slider', section: 'Rhythm', default: 3, min: 0, max: 10, step: 0.5 },
      { id: 'holdLast', label: 'Hold last shot (s)', widget: 'slider', section: 'Rhythm', default: 3, min: 0, max: 10, step: 0.5 },
    ],
  },

  'montage-notes': {
    type: 'montage-notes', stage: 'assembly',
    title: 'Edit Notes', subtitle: 'banana2 reviews the cut', icon: 'clipboard-check',
    execution: 'banana-text',
    inputs: [{ id: 'timeline', label: 'Timeline', type: 'timeline' }],
    outputs: [{ id: 'notes', label: 'Notes', type: 'text' }],
    promptTemplate: 'Act as a senior film editor. Review this cut structure and give {depth} notes on rhythm, continuity, emotional flow and where to trim. Focus: {focus}. Timeline: {__input_timeline}',
    params: [
      { id: 'depth', label: 'Depth', widget: 'select', section: 'Review', default: 'detailed', promptable: true,
        options: opts(['quick', 'Quick pass'], ['detailed', 'Detailed'], ['frame-level', 'Frame-level']) },
      { id: 'focus', label: 'Focus', widget: 'multiselect', section: 'Review', promptable: true, default: ['rhythm', 'emotion'],
        options: opts(['rhythm', 'Rhythm'], ['continuity', 'Continuity'], ['emotion', 'Emotional arc'], ['clarity', 'Story clarity'], ['hooks', 'Social hooks / retention']) },
    ],
  },

  'subtitle-gen': {
    type: 'subtitle-gen', stage: 'assembly',
    title: 'Subtitles', subtitle: 'Captions & translations', icon: 'captions',
    execution: 'banana-text',
    inputs: [
      { id: 'script', label: 'Script', type: 'script', optional: true },
      { id: 'timeline', label: 'Timeline', type: 'timeline', optional: true },
    ],
    outputs: [{ id: 'subtitles', label: 'Subtitles', type: 'subtitle' }],
    promptTemplate: 'Create SRT subtitles from this dialogue. Max {maxChars} chars/line, {maxLines} lines per cue, reading speed ≤ {cps} chars/sec. Language: {language}. Style: {styleNote}. Also translate to: {translations}. Script: {__input_script} [[Timeline: {__input_timeline}]]',
    params: [
      { id: 'language', label: 'Primary language', widget: 'select', section: 'Text', options: LANGUAGES, default: 'en', promptable: true },
      { id: 'translations', label: 'Also translate to', widget: 'multiselect', section: 'Text', options: LANGUAGES, default: [], promptable: true },
      { id: 'maxChars', label: 'Max chars / line', widget: 'slider', section: 'Layout', default: 38, min: 20, max: 60, step: 1, promptable: true },
      { id: 'maxLines', label: 'Max lines / cue', widget: 'select', section: 'Layout', default: '2', options: opts(['1', '1'], ['2', '2']), promptable: true },
      { id: 'cps', label: 'Reading speed (cps)', widget: 'slider', section: 'Layout', default: 17, min: 10, max: 25, step: 1, promptable: true },
      { id: 'styleNote', label: 'Style', widget: 'select', section: 'Text', default: 'verbatim', promptable: true,
        options: opts(['verbatim', 'Verbatim'], ['clean', 'Clean (no ums)'], ['sdh', 'SDH (sound cues)'], ['karaoke', 'Word-by-word karaoke']) },
    ],
  },

  'caption-style': {
    type: 'caption-style', stage: 'assembly',
    title: 'Caption Style', subtitle: 'Burn-in look', icon: 'type',
    execution: 'manual',
    inputs: [{ id: 'subtitles', label: 'Subtitles', type: 'subtitle' }],
    outputs: [{ id: 'subtitles', label: 'Styled subs', type: 'subtitle' }],
    params: [
      { id: 'font', label: 'Font', widget: 'select', section: 'Type', default: 'inter',
        options: opts(['inter', 'Inter'], ['montserrat', 'Montserrat'], ['bebas', 'Bebas Neue'], ['roboto-mono', 'Roboto Mono'], ['playfair', 'Playfair Display'], ['comic', 'Comic style']) },
      { id: 'size', label: 'Size', widget: 'slider', section: 'Type', default: 42, min: 18, max: 96, step: 1 },
      { id: 'weight', label: 'Weight', widget: 'select', section: 'Type', default: '700',
        options: opts(['400', 'Regular'], ['600', 'Semibold'], ['700', 'Bold'], ['900', 'Black']) },
      { id: 'fill', label: 'Fill', widget: 'color', section: 'Color', default: '#ffffff' },
      { id: 'outline', label: 'Outline', widget: 'color', section: 'Color', default: '#000000' },
      { id: 'outlineWidth', label: 'Outline width', widget: 'slider', section: 'Color', default: 2, min: 0, max: 8, step: 0.5 },
      { id: 'background', label: 'Background box', widget: 'toggle', section: 'Color', default: false },
      { id: 'position', label: 'Position', widget: 'select', section: 'Layout', default: 'bottom',
        options: opts(['bottom', 'Bottom'], ['center', 'Center'], ['top', 'Top'], ['safe-social', 'Social-safe (above UI)']) },
      { id: 'animation', label: 'Animation', widget: 'select', section: 'Motion', default: 'pop',
        options: opts(['none', 'None'], ['pop', 'Pop-in'], ['fade', 'Fade'], ['slide', 'Slide up'], ['karaoke', 'Karaoke highlight'], ['typewriter', 'Typewriter']) },
    ],
  },

  'overlay-text': {
    type: 'overlay-text', stage: 'assembly',
    title: 'Titles & Overlays', subtitle: 'Title cards, lower thirds', icon: 'heading',
    execution: 'manual',
    inputs: [{ id: 'timeline', label: 'Timeline', type: 'timeline', optional: true }],
    outputs: [{ id: 'overlay', label: 'Overlay', type: 'data' }],
    params: [
      { id: 'kind', label: 'Kind', widget: 'select', section: 'Overlay', default: 'title',
        options: opts(['title', 'Title card'], ['lower-third', 'Lower third'], ['end-card', 'End card / CTA'], ['watermark', 'Watermark'], ['countdown', 'Countdown'], ['location-tag', 'Location tag']) },
      { id: 'text', label: 'Text', widget: 'textarea', section: 'Overlay' },
      { id: 'inTime', label: 'In (s)', widget: 'number', section: 'Timing', default: 0, min: 0 },
      { id: 'duration', label: 'Duration (s)', widget: 'number', section: 'Timing', default: 3, min: 0.5 },
      { id: 'animation', label: 'Animation', widget: 'select', section: 'Motion', default: 'fade',
        options: opts(['none', 'None'], ['fade', 'Fade'], ['slide', 'Slide'], ['scale', 'Scale'], ['blur', 'Blur-in'], ['tracking', 'Letter tracking']) },
    ],
  },

  // ═══ STAGE 9 — DELIVERY ══════════════════════════════════════════════════

  'format-profile': {
    type: 'format-profile', stage: 'delivery',
    title: 'Format Profile', subtitle: 'Per-platform master', icon: 'proportions',
    execution: 'compose',
    inputs: [{ id: 'timeline', label: 'Timeline', type: 'timeline' }],
    outputs: [{ id: 'format', label: 'Format', type: 'format' }],
    params: [
      { id: 'platform', label: 'Platform', widget: 'select', section: 'Target', default: 'youtube',
        options: opts(['youtube', 'YouTube 16:9'], ['youtube-shorts', 'YouTube Shorts 9:16'], ['tiktok', 'TikTok 9:16'], ['instagram-reel', 'Instagram Reels 9:16'], ['instagram-feed', 'Instagram feed 4:5'], ['instagram-square', 'Instagram 1:1'], ['x', 'X / Twitter 16:9'], ['cinema', 'Cinema 2.39:1'], ['broadcast', 'Broadcast 16:9'], ['custom', 'Custom']) },
      { id: 'resolution', label: 'Resolution', widget: 'select', section: 'Video', default: '1080',
        options: opts(['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K UHD']) },
      { id: 'fps', label: 'FPS', widget: 'select', section: 'Video', default: '30',
        options: opts(['24', '24'], ['25', '25'], ['30', '30'], ['50', '50'], ['60', '60']) },
      { id: 'reframeMode', label: 'Reframe mode', widget: 'select', section: 'Video', default: 'smart',
        options: opts(['smart', 'Smart subject tracking'], ['center', 'Center crop'], ['letterbox', 'Letterbox'], ['blur-pad', 'Blurred pad']) },
      { id: 'maxDuration', label: 'Max duration (s)', widget: 'number', section: 'Target', default: 0, min: 0, help: '0 = no limit; TikTok ≤ 600, Shorts ≤ 60' },
      { id: 'burnCaptions', label: 'Burn-in captions', widget: 'toggle', section: 'Captions', default: true },
      { id: 'safeMargins', label: 'Platform-safe margins', widget: 'toggle', section: 'Captions', default: true },
    ],
  },

  'transcode': {
    type: 'transcode', stage: 'delivery',
    title: 'Transcode', subtitle: 'Codec & container · plan only', icon: 'cog',
    specOnly: 'Plan only — no video processed',
    execution: 'local',
    inputs: [{ id: 'format', label: 'Format', type: 'format', multi: true }],
    outputs: [{ id: 'file', label: 'File', type: 'video' }],
    params: [
      { id: 'container', label: 'Container', widget: 'select', section: 'Encode', default: 'mp4',
        options: opts(['mp4', 'MP4'], ['webm', 'WebM'], ['mov', 'MOV']) },
      { id: 'videoCodec', label: 'Video codec', widget: 'select', section: 'Encode', default: 'h264',
        options: opts(['h264', 'H.264'], ['h265', 'H.265 / HEVC'], ['vp9', 'VP9'], ['av1', 'AV1'], ['prores', 'ProRes 422']) },
      { id: 'bitrateMode', label: 'Bitrate mode', widget: 'select', section: 'Encode', default: 'crf',
        options: opts(['crf', 'Quality (CRF)'], ['cbr', 'Constant bitrate'], ['vbr', 'Variable bitrate']) },
      { id: 'crf', label: 'CRF quality', widget: 'slider', section: 'Encode', default: 20, min: 12, max: 32, step: 1 },
      { id: 'bitrateMbps', label: 'Bitrate (Mbps)', widget: 'slider', section: 'Encode', default: 12, min: 1, max: 80, step: 1 },
      { id: 'audioCodec', label: 'Audio codec', widget: 'select', section: 'Audio', default: 'aac',
        options: opts(['aac', 'AAC'], ['opus', 'Opus'], ['mp3', 'MP3'], ['pcm', 'PCM (WAV)']) },
      { id: 'audioKbps', label: 'Audio bitrate (kbps)', widget: 'select', section: 'Audio', default: '192',
        options: opts(['128', '128'], ['192', '192'], ['256', '256'], ['320', '320']) },
    ],
  },

  'thumbnail-gen': {
    type: 'thumbnail-gen', stage: 'delivery',
    title: 'Thumbnail', subtitle: 'banana2 cover image', icon: 'gallery-thumbnails',
    execution: 'banana-image',
    inputs: [
      { id: 'keyframe', label: 'Key frame', type: 'image', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
    ],
    outputs: [{ id: 'thumbnail', label: 'Thumbnail', type: 'image' }],
    promptTemplate: 'High-CTR video thumbnail: {subject}. Headline text: "{headline}" — bold, readable at small size. {composition} composition, {emotion} facial emotion, vivid contrast, {artStyle}. [[Look: {__input_style}.]] {extra}',
    params: [
      { id: 'subject', label: 'Subject', widget: 'textarea', section: 'Content', promptable: true },
      { id: 'headline', label: 'Headline text', widget: 'text', section: 'Content', promptable: true },
      { id: 'composition', label: 'Composition', widget: 'select', section: 'Content', default: 'rule-thirds', promptable: true,
        options: opts(['rule-thirds', 'Rule of thirds'], ['center-face', 'Centered face'], ['split', 'Before/after split'], ['zoom-detail', 'Zoomed detail']) },
      { id: 'emotion', label: 'Emotion', widget: 'select', section: 'Content', default: 'intrigued', promptable: true,
        options: opts(['intrigued', 'Intrigued'], ['shocked', 'Shocked'], ['joyful', 'Joyful'], ['serious', 'Serious'], ['none', 'No face']) },
      ...styleParams,
      { id: 'aspectRatio', label: 'Aspect ratio', widget: 'aspect', section: 'Generation', options: ASPECT_RATIOS, default: '16:9' },
      imageSizeParam,
      variantCountParam,
    ],
  },

  'publish': {
    type: 'publish', stage: 'delivery',
    title: 'Publish', subtitle: 'Metadata & scheduling', icon: 'send',
    execution: 'manual',
    inputs: [
      { id: 'file', label: 'Master file', type: 'video' },
      { id: 'thumbnail', label: 'Thumbnail', type: 'image', optional: true },
      { id: 'subtitles', label: 'Subtitles', type: 'subtitle', optional: true },
    ],
    outputs: [],
    params: [
      { id: 'title', label: 'Title', widget: 'text', section: 'Metadata' },
      { id: 'description', label: 'Description', widget: 'textarea', section: 'Metadata' },
      { id: 'tags', label: 'Tags', widget: 'tags', section: 'Metadata' },
      { id: 'visibility', label: 'Visibility', widget: 'select', section: 'Schedule', default: 'private',
        options: opts(['private', 'Private'], ['unlisted', 'Unlisted'], ['public', 'Public'], ['scheduled', 'Scheduled']) },
      { id: 'scheduleAt', label: 'Schedule (ISO)', widget: 'text', section: 'Schedule', placeholder: '2026-07-20T18:00' },
    ],
  },
};

// ── Node definitions owned outside this file (W7: lib/pipeline/nodes/*) ─────
// Builders get the shared option sets here, after they exist; see nodes/kit.ts.
/** W10 hand-built generation nodes, in Add-node order (top of Visuals). */
export const W10_VISUAL_NODES = ['import', 'prompt', 'sketch', 'annotate', 'generate'] as const;

const NODE_KIT: NodeKit = {
  opts, variantCountParam, ASPECT_RATIOS, ART_STYLES, CAMERA_SHOTS, CAMERA_ANGLES,
  LIGHTING, MOODS, TIME_OF_DAY, WEATHER,
};
{
  // Rebuild in a stable order: the external defs sit where the old inline ones were
  // (Expand/Resize and Upscale after Key Visual), new types at the end of their stage.
  const external = {
    ...resizeNodeDefs(NODE_KIT), ...nb3NodeDefs(NODE_KIT), ...lightRoomNodeDefs(NODE_KIT), ...cameraAngleNodeDefs(NODE_KIT),
    ...editNodeDefs(NODE_KIT),
    ...importNodeDefs(NODE_KIT), ...promptNodeDefs(NODE_KIT), ...sketchNodeDefs(NODE_KIT), ...annotateNodeDefs(NODE_KIT),
    ...generateNodeDefs(NODE_KIT),
    ...filmNodeDefs(NODE_KIT),
    ...cutNodeDefs(NODE_KIT),
  };
  const ordered: Record<string, PipelineNodeDef> = {};
  // W9: the 12 picture-edit nodes sit together, in family order, where Color Grade was
  // (the Add-node menu shows them under one "Edit pictures" heading; the wheel folds them into "Edit ▸").
  const all: Record<string, PipelineNodeDef> = { ...PIPELINE_NODE_DEFS, ...external };
  const family = new Set<string>(PICTURE_EDIT_FAMILY);
  for (const [key, def] of Object.entries(PIPELINE_NODE_DEFS)) {
    // W10: Import + the hand-built generation nodes open Visuals, in job order.
    if (key === 'image-import') {
      for (const k of W10_VISUAL_NODES) if (external[k]) ordered[k] = external[k];
    }
    if (key === 'color-grade') {
      if (external['image-expand']) ordered['image-expand'] = external['image-expand'];
      // R19 P6: Cut sits after Resize (the other free, by-hand picture step), before the 12 AI edit tools.
      if (external.cut) ordered.cut = external.cut;
      for (const k of PICTURE_EDIT_FAMILY) if (all[k]) ordered[k] = all[k];
    }
    // R13: Film opens Assembly, where Sequence (now legacy) was.
    if (key === 'sequence' && external.film) ordered.film = external.film;
    if (family.has(key)) continue;
    ordered[key] = def;
  }
  for (const [key, def] of Object.entries(external)) if (!ordered[key]) ordered[key] = def;
  for (const key of Object.keys(PIPELINE_NODE_DEFS)) delete PIPELINE_NODE_DEFS[key];
  Object.assign(PIPELINE_NODE_DEFS, ordered);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

export function nodesForStage(stage: PipelineStageId): PipelineNodeDef[] {
  return Object.values(PIPELINE_NODE_DEFS).filter((d) => d.stage === stage);
}

export function defaultParams(def: PipelineNodeDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of def.params) if (p.default !== undefined) out[p.id] = p.default;
  return out;
}

/** Port types whose payload is a picture: their wired text (model chatter) never goes into a prompt. */
export const PICTURE_PORT_TYPES: readonly string[] = ['image', 'image-set', 'video'];

/** Longest wired text appended for a port the template does not place itself (whole scripts stay usable). */
const APPENDED_INPUT_MAX = 4000;

function clip(text: string, max: number): string {
  return max > 0 && text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Builds the final prompt for a node from its template + params + upstream text.
 *
 * Template syntax: `{param}`, `{__input_<port>}` (wired text; `{__input_<port>|N}` keeps the first N chars) and
 * optional clauses `[[Label: {__input_x}.]]` that vanish when any placeholder inside is empty — so an unwired
 * port never leaves a dangling "Characters: ." (W7 D12). Wired text on a non-picture port the template does not
 * place is appended as "<Port label>: <text>." so no wire is silently dropped (P-graph-7 / P-director-2).
 */
export function buildPrompt(
  def: PipelineNodeDef,
  params: Record<string, unknown>,
  upstreamText: Record<string, string> = {},
): string {
  const inputValue = (port: string, max = 0): string => {
    const raw = upstreamText[port];
    return typeof raw === 'string' ? clip(raw.trim(), max) : '';
  };
  const paramValue = (key: string): string => {
    const v = params[key];
    if (v === undefined || v === null || v === '') return '';
    return Array.isArray(v) ? v.join(', ') : String(v);
  };
  const template = def.promptTemplate ?? '';
  const placed = new Set<string>();
  for (const m of template.matchAll(/\{__input_(\w+)(?:\|\d+)?\}/g)) placed.add(m[1]);

  let prompt: string;
  if (!template) {
    // Fall back: join every promptable param
    prompt = def.params
      .filter((p) => p.promptable && params[p.id])
      .map((p) => `${p.label}: ${String(params[p.id])}`)
      .join('. ');
  } else {
    // One pass over the template so substituted text is never re-parsed as placeholders.
    const fill = (text: string): { out: string; empty: boolean } => {
      let empty = false;
      const out = text.replace(/\{__input_(\w+)(?:\|(\d+))?\}|\{(\w+)\}/g, (_, port, max, key) => {
        const value = port ? inputValue(port, max ? Number(max) : 0) : paramValue(key);
        if (!value) empty = true;
        return value;
      });
      return { out, empty };
    };
    prompt = template.replace(/\[\[([\s\S]*?)\]\]|\{__input_(\w+)(?:\|(\d+))?\}|\{(\w+)\}/g, (_, clause, port, max, key) => {
      if (clause !== undefined) {
        const { out, empty } = fill(clause);
        return empty ? '' : out;
      }
      return port ? inputValue(port, max ? Number(max) : 0) : paramValue(key);
    });
  }

  const extras: string[] = [];
  for (const input of def.inputs) {
    if (placed.has(input.id) || PICTURE_PORT_TYPES.includes(input.type)) continue;
    const text = inputValue(input.id, APPENDED_INPUT_MAX);
    if (!text) continue;
    extras.push(`${input.label}: ${text}${/[.!?…]$/.test(text) ? '' : '.'}`);
  }
  if (extras.length) prompt = prompt ? `${prompt.trim()}${/[.!?…]$/.test(prompt.trim()) ? '' : '.'} ${extras.join(' ')}` : extras.join(' ');

  return prompt.replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
}

export interface ReferencePicture {
  /** Title of the source node, e.g. "Character Sheet — MARA". */
  title: string;
  /** Label of the input port the wire lands on, e.g. "References". */
  portLabel?: string;
  /** Source node type, used for the role hint. */
  sourceType?: string;
}

const REFERENCE_ROLES: Record<string, string> = {
  'character-sheet-gen': 'character identity — keep the face, hair and costume',
  'location-plate-gen': 'set / location — keep the architecture and light',
  'prop-design': 'prop — keep its shape and materials',
  'storyboard-frame': 'previous frame — keep continuity',
  'keyframe-gen': 'key visual — keep the look',
  'moodboard-gen': 'mood reference — borrow palette and texture only',
  'moodboard-import': 'mood reference — borrow palette and texture only',
  'image-import': 'reference photo',
};

/**
 * W7 D12 (P-director-1): one sentence that tells the model which attached picture is which, in send order:
 * "Reference pictures, in order: 1) Character Sheet — MARA (character identity — …); 2) …". Empty when none.
 */
export function describeReferencePictures(refs: ReferencePicture[]): string {
  const rows = refs
    .filter((r) => r && typeof r.title === 'string' && r.title.trim())
    .map((r, i) => {
      const role = (r.sourceType && REFERENCE_ROLES[r.sourceType]) || (r.portLabel ? r.portLabel.toLowerCase() : '');
      return `${i + 1}) ${r.title.trim()}${role ? ` (${role})` : ''}`;
    });
  return rows.length ? `Reference pictures, in order: ${rows.join('; ')}.` : '';
}

/**
 * Saved params → current catalog values (pure; same object back when nothing changes):
 * an aspect ratio Gemini does not accept ('2.39:1') becomes the closest one it does ('21:9').
 */
export function migrateLegacyParams(type: string, params: Record<string, unknown>): Record<string, unknown> {
  const def = PIPELINE_NODE_DEFS[type];
  if (!def || !params) return params;
  let next = params;
  const aspect = def.params.find((p) => p.id === 'aspectRatio' && p.widget === 'aspect');
  const value = params.aspectRatio;
  if (aspect?.options && typeof value === 'string' && !aspect.options.some((o) => o.value === value)) {
    const mapped = normalizeAspectRatio(value);
    if (mapped && aspect.options.some((o) => o.value === mapped)) next = { ...next, aspectRatio: mapped };
  }
  return next;
}

/** Port compatibility for edge creation. */
export function portsCompatible(from: string, to: string): boolean {
  if (from === to) return true;
  if (from === 'any' || to === 'any') return true;
  if (from === 'image' && to === 'image-set') return true;
  if (from === 'image-set' && to === 'image') return true;
  if (from === 'script' && to === 'text') return true;
  if (from === 'text' && to === 'script') return true;
  // W10 fix (lane reuse): a Character fills text slots (Prompt `{character}`) with its name + look.
  if (from === 'character' && to === 'text') return true;
  // R13: a Film's `media` input takes pictures, picture sets and videos — nothing else (text, shot lists refused).
  if (to === 'media') return from === 'image' || from === 'image-set' || from === 'video';
  return false;
}

export interface LinkCandidate {
  type: string;
  title: string;
  stage: PipelineStageId;
  icon: string;
  /** Port on the new node that the wire will use. */
  portId: string;
}

/**
 * Node types that can accept a wire of `portType`.
 * `seeking: 'input'` means the drag started on an output and the new node needs an input.
 * Same stage first, then the next stage in the drag direction, then the rest.
 */
export function linkCandidates(
  portType: string,
  seeking: 'input' | 'output',
  sourceStage: PipelineStageId,
): LinkCandidate[] {
  const catalog = Object.values(PIPELINE_NODE_DEFS);
  const found: LinkCandidate[] = [];
  for (const def of catalog) {
    if (def.legacy) continue; // W10: old import nodes stay loadable but are never offered
    // Type-level: static port types (= each typeFrom port's default; see lib/pipeline/nodePorts.ts typePorts).
    const ports = seeking === 'input' ? def.inputs : def.outputs;
    // W10: a port whose type follows a param (Import kind, Generate mode) fits when ANY of its types fits;
    // spawnLinkedNode then sets that param (nodePorts.paramsToFit).
    const types = (item: PipelinePort) => [item.type, ...Object.values(item.typeFrom?.map ?? {})];
    const port = ports.find((item) => types(item).some((t) => (
      seeking === 'input' ? portsCompatible(portType, t) : portsCompatible(t, portType)
    )));
    if (!port) continue;
    found.push({ type: def.type, title: def.title, stage: def.stage, icon: def.icon, portId: port.id });
  }
  const sourceIndex = STAGE_ORDER.indexOf(sourceStage);
  const rank = (stage: PipelineStageId) => {
    const delta = STAGE_ORDER.indexOf(stage) - sourceIndex;
    if (delta === 0) return 0;
    const forward = seeking === 'input' ? delta : -delta;
    return forward > 0 ? forward : 100 + Math.abs(forward);
  };
  found.sort((a, b) => {
    const byRank = rank(a.stage) - rank(b.stage);
    if (byRank !== 0) return byRank;
    const byStage = STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage);
    if (byStage !== 0) return byStage;
    return catalog.findIndex((def) => def.type === a.type) - catalog.findIndex((def) => def.type === b.type);
  });
  return found;
}
