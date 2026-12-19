// ─────────────────────────────────────────────────────────────────────────────
// Nano Banana 3 (gemini-nano-banana-3) — interactive-editing operations.
//
// Pure + client-safe: validates an op, builds the Interactions API body
// (POST v1beta/interactions) and parses the reply. The server route
// (pages/api/nb3/run.ts) sends it; the workshop panel (Nb3Panel) builds ops.
// Source: https://ai.google.dev/gemini-api/docs/image-generation (Dec 2026).
//
//   edit      prompt edit, optional hard mask (white = editable), alpha control; without `image` = a picture
//             made from words (+ labelled refs) — R16 H1
//   layers    split into 3–6 full-canvas PNG layers (0 = inpainted background)
//   cutout    isolate 1+ objects onto transparent RGBA PNGs
//   upscale   direct upsampling to 2K / 4K / 8K (image only, no prompt)
//   svg       layered, editable SVG + flattened PNG preview
//   perceive  depth / surface normals / instance segmentation maps
// ─────────────────────────────────────────────────────────────────────────────

export const NB3_MODEL = 'gemini-nano-banana-3';
export const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export type Nb3Size = '1K' | '2K' | '4K' | '8K';
export type Nb3Thinking = 'minimal' | 'medium' | 'high';
export type Nb3Background = 'auto' | 'transparent' | 'opaque';
export type Nb3Kind = 'edit' | 'layers' | 'cutout' | 'upscale' | 'svg' | 'perceive';
export type PerceiveMode = 'depth' | 'normals' | 'instances';
/** R17 (GX-9): Google Search grounding [IG][REF-IX] — `edit` only ("no tools" with upscale / svg_layering [IG]). */
export type Nb3Grounding = 'web' | 'web-image';
/** R17 (GX-9): one threshold for the four harm categories (lib/pipeline/generateModels SAFETY_*). */
export type Nb3Safety = 'low' | 'medium' | 'high' | 'off';

/** Interactions `safety_settings[].threshold` values [REF-IX] (same table as generateModels.SAFETY_THRESHOLDS). */
const NB3_SAFETY_THRESHOLD: Record<Nb3Safety, string> = {
  low: 'block_low_and_above', medium: 'block_medium_and_above', high: 'block_only_high', off: 'off',
};
const NB3_SAFETY_TYPES = ['hate_speech', 'dangerous_content', 'harassment', 'sexually_explicit'] as const;

export const NB3_ASPECT_RATIOS = [
  '1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9',
] as const;

export interface Nb3Image { mime: string; data: string }

export interface Nb3Op {
  kind: Nb3Kind;
  /** Source picture (base64, no data: prefix). Optional for `svg` and for `edit` (from words, no mask). */
  image?: Nb3Image;
  /** Binary PNG mask, same pixel size as `image`; white (>127) = editable. `edit` only. */
  mask?: Nb3Image;
  prompt?: string;
  size?: Nb3Size;
  thinking?: Nb3Thinking;
  background?: Nb3Background;
  aspectRatio?: string;
  /** `layers`: how many layers (3–6). */
  layerCount?: number;
  /** `layers`: what to put on each foreground layer; `cutout`: objects to extract. */
  targets?: string[];
  /** `cutout`: keep position on the full canvas, or centre each object. */
  placement?: 'in-place' | 'centered';
  perceive?: PerceiveMode;
  /** Brand palette (#RRGGBB) to hold the result to. */
  brandColors?: string[];
  /** Font direction for any text in the picture. */
  fontStyle?: string;
  /**
   * Extra reference pictures sent AFTER the source (and mask), in order — e.g. a light-plan
   * picture (Light Room) or earlier angles (Camera Angle). `label` is spelled out to the
   * model as "Image N (label)". Max 12 (API: 14 images per request).
   */
  refs?: (Nb3Image & { label?: string })[];
  /** R17: search Google before drawing (`tools: [{type:'google_search', search_types}]` [REF-IX]). `edit` only. */
  grounding?: Nb3Grounding;
  /** R17: `safety_settings` threshold for the four harm categories [REF-IX]; absent = Google's default. */
  safety?: Nb3Safety;
}

export interface Nb3Output {
  images: { mime: string; data: string }[];
  /** Layered SVG source when kind = svg. */
  svg?: string;
  text?: string;
  interactionId?: string;
  usage?: unknown;
  /** R17: rendered Google search suggestions (HTML) when grounding ran — must be shown with image-search results [IG]. */
  searchSuggestions?: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** The supported ratio closest to w:h (log distance). */
export function closestAspectRatio(w: number, h: number): string {
  if (!(w > 0 && h > 0)) return '1:1';
  const target = Math.log(w / h);
  let best = '1:1';
  let bestD = Infinity;
  for (const r of NB3_ASPECT_RATIOS) {
    const [a, b] = r.split(':').map(Number);
    const d = Math.abs(Math.log(a / b) - target);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best;
}

export function validateOp(op: unknown): { ok: true; op: Nb3Op } | { ok: false; error: string } {
  if (!op || typeof op !== 'object') return { ok: false, error: 'op must be an object' };
  const o = op as Nb3Op;
  const kinds: Nb3Kind[] = ['edit', 'layers', 'cutout', 'upscale', 'svg', 'perceive'];
  if (!kinds.includes(o.kind)) return { ok: false, error: `kind must be one of ${kinds.join(', ')}` };
  const okImage = (img: unknown) =>
    !!img && typeof (img as Nb3Image).data === 'string' && (img as Nb3Image).data.length > 0
    && /^image\/(png|jpeg|webp)$/.test(String((img as Nb3Image).mime));
  // R16 (H1): `edit` without an image = a picture made from words (+ labelled refs) — Google documents text-to-image
  // for gemini-nano-banana-3. A mask still needs its base picture (checked below).
  if (o.kind !== 'svg' && o.kind !== 'edit' && !okImage(o.image)) return { ok: false, error: 'image (png/jpeg/webp base64) is required' };
  if (o.image && !okImage(o.image)) return { ok: false, error: 'image must be png/jpeg/webp base64' };
  if (o.mask !== undefined) {
    if (o.kind !== 'edit') return { ok: false, error: 'mask is only for edit' };
    if (!okImage(o.mask) || o.mask.mime !== 'image/png') return { ok: false, error: 'mask must be a PNG' };
    if (!o.image) return { ok: false, error: 'a mask needs the picture it was drawn on' };
  }
  if (o.prompt !== undefined && (typeof o.prompt !== 'string' || o.prompt.length > 20000)) return { ok: false, error: 'prompt must be text (max 20000 chars)' };
  if ((o.kind === 'edit' || o.kind === 'svg') && !o.prompt?.trim()) return { ok: false, error: 'prompt is required' };
  if (o.size !== undefined && !['1K', '2K', '4K', '8K'].includes(o.size)) return { ok: false, error: 'size must be 1K, 2K, 4K or 8K' };
  if (o.kind === 'upscale' && o.size === '1K') return { ok: false, error: 'upscale targets 2K, 4K or 8K' };
  if (o.thinking !== undefined && !['minimal', 'medium', 'high'].includes(o.thinking)) return { ok: false, error: 'thinking must be minimal, medium or high' };
  if (o.background !== undefined && !['auto', 'transparent', 'opaque'].includes(o.background)) return { ok: false, error: 'background must be auto, transparent or opaque' };
  if (o.aspectRatio !== undefined && !(NB3_ASPECT_RATIOS as readonly string[]).includes(o.aspectRatio)) return { ok: false, error: 'unsupported aspect ratio' };
  if (o.layerCount !== undefined && !(Number.isInteger(o.layerCount) && o.layerCount >= 3 && o.layerCount <= 6)) return { ok: false, error: 'layerCount must be 3–6' };
  if (o.targets !== undefined && (!Array.isArray(o.targets) || o.targets.length > 8 || o.targets.some((t) => typeof t !== 'string' || t.length > 300))) return { ok: false, error: 'targets: up to 8 short descriptions' };
  if (o.kind === 'cutout' && !(o.targets ?? []).some((t) => t.trim())) return { ok: false, error: 'name at least one object to cut out' };
  if (o.perceive !== undefined && !['depth', 'normals', 'instances'].includes(o.perceive)) return { ok: false, error: 'perceive must be depth, normals or instances' };
  if (o.brandColors !== undefined && (!Array.isArray(o.brandColors) || o.brandColors.length > 8 || o.brandColors.some((c) => !HEX.test(c)))) return { ok: false, error: 'brandColors: up to 8 #RRGGBB values' };
  if (o.fontStyle !== undefined && (typeof o.fontStyle !== 'string' || o.fontStyle.length > 200)) return { ok: false, error: 'fontStyle too long' };
  if (o.grounding !== undefined) {
    if (!['web', 'web-image'].includes(o.grounding)) return { ok: false, error: 'grounding must be web or web-image' };
    if (o.kind !== 'edit') return { ok: false, error: 'search grounding is only for edit' };
  }
  if (o.safety !== undefined && !['low', 'medium', 'high', 'off'].includes(o.safety)) return { ok: false, error: 'safety must be low, medium, high or off' };
  if (o.refs !== undefined) {
    if (!Array.isArray(o.refs) || o.refs.length > 12) return { ok: false, error: 'refs: up to 12 pictures' };
    if (o.refs.some((r) => !okImage(r) || (r.label !== undefined && (typeof r.label !== 'string' || r.label.length > 120)))) return { ok: false, error: 'refs must be png/jpeg/webp base64 with short labels' };
    if (o.kind === 'upscale') return { ok: false, error: 'upscale takes no reference pictures' };
  }
  return { ok: true, op: o };
}

function brandClause(op: Nb3Op): string {
  const parts: string[] = [];
  if (op.brandColors?.length) parts.push(`Use exactly this brand palette: ${op.brandColors.map((c) => c.toUpperCase()).join(', ')}.`);
  if (op.fontStyle?.trim()) parts.push(`Typography: ${op.fontStyle.trim()}.`);
  return parts.join(' ');
}

const clean = (list?: string[]) => (list ?? []).map((t) => t.trim()).filter(Boolean);

const DEPTH_PROMPT =
  'Produce a metric depth map of this image using a continuous rainbow gradient: black at 0m, dark red at 0.38m, red at 0.80m, '
  + 'orange at 1.28m, yellow at 1.83m, yellow-green at 2.47m, green at 3.23m, aquamarine at 4.14m, cyan at 5.28m, sky blue at 6.73m, '
  + 'blue at 8.71m, violet at 11.6m, magenta at 16.5m, pink at 27.4m, pale pink at 50m, and white at infinity. Blend depth smoothly '
  + 'without original colors, textures, or shadows. For transparent surfaces like glass, ignore them and predict the depth of the scene behind them.';

const NORMALS_PROMPT =
  'Generate a camera-space 3D surface normal map aligned 1:1 with every pixel of this image (+x right, +y up, +z toward viewer; '
  + 'R = (1 - nx)/2 * 255, G = (1 + ny)/2 * 255, B = (1 + nz)/2 * 255): camera-facing (+Z) is light blue (128, 128, 255), left-facing (-X) '
  + 'is pinkish red (255, 128, 128), right-facing (+X) is teal (0, 128, 128), upward-facing (+Y) is light green (128, 255, 128), '
  + 'downward-facing (-Y) is purple (128, 0, 128), blending smoothly across curves while stripping away all lighting, shadows, and textures.';

/** The text instruction sent with the op (empty for upscale — text is rejected there). */
export function buildInstruction(op: Nb3Op): string {
  const extra = op.prompt?.trim() ?? '';
  const brand = brandClause(op);
  switch (op.kind) {
    case 'edit':
      return [extra, brand].filter(Boolean).join(' ');
    case 'layers': {
      const n = op.layerCount ?? 4;
      const named = clean(op.targets);
      const fg = named.length
        ? named.slice(0, n - 1).map((t, i) => `(${i + 2}) ${t} isolated at its exact original position and size on a transparent background`).join(', ')
        : `${n - 1} layers with the main foreground subjects, props and any text, each isolated at its exact original position and size on a transparent background`;
      // Named layers: only those leave the background — unnamed text and captions must stay
      // (a live run with named targets dropped the frame captions from every layer).
      const bg = named.length
        ? `(1) the background with ONLY the elements of the other layers removed and inpainted; every other element, including any text, captions or frames, stays exactly where it is in this layer`
        : `(1) the clean, fully inpainted background with all foreground subjects and text removed`;
      return `Decompose this image into ${n} separate full-canvas registered layers, keeping every element at its EXACT original pixel `
        + `coordinates and scale (do not re-center, enlarge, or crop any layer): ${bg}, ${fg}.${extra ? ` ${extra}` : ''}`;
    }
    case 'cutout': {
      const targets = clean(op.targets);
      const where = op.placement === 'centered'
        ? 'Center each isolated object on the canvas with even transparent margins and preserve all fine details.'
        : 'Keep each object at its original canvas position, scale, lighting, and edge detail.';
      if (targets.length === 1) {
        return `Segment and extract only ${targets[0]} onto a transparent background. ${where} Remove all other objects, shadows and background.${extra ? ` ${extra}` : ''}`;
      }
      return `Extract ${targets.length} separate full-canvas transparent cutouts from this image, returning one image per object in order: `
        + `${targets.map((t, i) => `(${i + 1}) ${t}`).join(', ')}. ${where}${extra ? ` ${extra}` : ''}`;
    }
    case 'upscale':
      return '';
    case 'svg':
      return [extra, brand].filter(Boolean).join(' ');
    case 'perceive':
      if (op.perceive === 'normals') return `${NORMALS_PROMPT}${extra ? ` ${extra}` : ''}`;
      if (op.perceive === 'instances') {
        const what = extra || 'each distinct object';
        return `Segment ${what} in a distinct solid color, the other pixels will be solid black. No gradients, no borders, just solid colors.`;
      }
      return `${DEPTH_PROMPT}${extra ? ` ${extra}` : ''}`;
  }
}

/** Interactions API request body for one op. */
export function buildInteraction(op: Nb3Op): Record<string, unknown> {
  const input: Record<string, unknown>[] = [];
  if (op.image) {
    input.push({
      type: 'image', mime_type: op.image.mime, data: op.image.data,
      ...(op.mask ? { annotations: [{ type: 'image_metadata', reference_type: 'base_image' }] } : {}),
    });
  }
  if (op.mask) {
    input.push({ type: 'image', mime_type: 'image/png', data: op.mask.data, annotations: [{ type: 'image_metadata', reference_type: 'mask' }] });
  }
  for (const r of op.refs ?? []) input.push({ type: 'image', mime_type: r.mime, data: r.data });
  let text = buildInstruction(op);
  if (text && op.refs?.length) {
    const first = (op.image ? 1 : 0) + (op.mask ? 1 : 0) + 1;
    const names = op.refs.map((r, i) => `Image ${first + i}${r.label ? ` (${r.label})` : ''}`).join(', ');
    text = `${op.image ? 'Image 1 is the source picture to edit. ' : ''}Reference pictures: ${names}. ${text}`;
  }
  if (text) input.push({ type: 'text', text });

  const responseFormat: Record<string, unknown> = { type: 'image' };
  const generation: Record<string, unknown> = {};
  const size = op.size ?? '2K';
  let modalities: string[] | undefined;

  switch (op.kind) {
    case 'upscale':
      generation.image_config = { task: 'upscale' };
      responseFormat.image_size = size;
      responseFormat.mime_type = 'image/png';
      break; // no aspect_ratio, no thinking, no text
    case 'svg':
      generation.image_config = { task: 'svg_layering' };
      generation.thinking_level = op.thinking ?? 'medium';
      responseFormat.image_size = size;
      if (op.aspectRatio) responseFormat.aspect_ratio = op.aspectRatio;
      modalities = ['text', 'image'];
      break;
    case 'layers':
      generation.thinking_level = op.thinking ?? 'high';
      responseFormat.image_size = size;
      responseFormat.mime_type = 'image/png'; // layer 0 as PNG too; never force transparent here
      if (op.aspectRatio) responseFormat.aspect_ratio = op.aspectRatio;
      break;
    case 'cutout':
      generation.thinking_level = op.thinking ?? ((op.targets?.length ?? 0) > 1 ? 'high' : 'medium');
      responseFormat.image_size = size;
      responseFormat.background = 'transparent';
      responseFormat.mime_type = 'image/png';
      if (op.aspectRatio) responseFormat.aspect_ratio = op.aspectRatio;
      break;
    case 'perceive':
      generation.thinking_level = op.thinking ?? 'high';
      responseFormat.image_size = size;
      responseFormat.mime_type = 'image/png';
      if (op.aspectRatio) responseFormat.aspect_ratio = op.aspectRatio;
      break;
    case 'edit': {
      generation.thinking_level = op.thinking ?? 'medium';
      // Hard masks: 4K/8K are asked as 2K. OBSERVED in a live run, not documented — Google only limits the BASE picture
      // to the 2K patch budget [IG][REF-IX] (GOOGLE-OPTIONS §4.5). The Generate plan warns "Masked edits run at 2K".
      responseFormat.image_size = op.mask && size !== '1K' ? '2K' : size;
      const bg = op.background ?? 'auto';
      if (bg !== 'auto') responseFormat.background = bg;
      responseFormat.mime_type = 'image/png';
      if (op.aspectRatio && !op.mask) responseFormat.aspect_ratio = op.aspectRatio;
      if (op.mask) modalities = ['text', 'image'];
      break;
    }
  }

  // R17 (GX-9): grounding [IG][REF-IX] (web search, + image search; Google forbids real people from image search and
  // requires showing `search_suggestions` with image results) and safety thresholds [REF-IX] — only when asked.
  const tools = op.kind === 'edit' && op.grounding
    ? [{ type: 'google_search', search_types: op.grounding === 'web-image' ? ['web_search', 'image_search'] : ['web_search'] }]
    : undefined;
  const safety = op.safety
    ? NB3_SAFETY_TYPES.map((type) => ({ type, threshold: NB3_SAFETY_THRESHOLD[op.safety!] }))
    : undefined;
  return {
    model: NB3_MODEL,
    input,
    ...(Object.keys(generation).length ? { generation_config: generation } : {}),
    response_format: responseFormat,
    ...(modalities ? { response_modalities: modalities } : {}),
    ...(tools ? { tools } : {}),
    ...(safety ? { safety_settings: safety } : {}),
  };
}

/** Collect every image / svg / text block from `steps[].content[]` (falls back to `outputs[]`). */
export function parseInteraction(json: any): Nb3Output {
  const out: Nb3Output = { images: [], interactionId: typeof json?.id === 'string' ? json.id : undefined, usage: json?.usage };
  const suggestions: string[] = [];
  const blocks: any[] = [];
  for (const step of Array.isArray(json?.steps) ? json.steps : []) {
    if (step?.type && step.type !== 'model_output') continue;
    for (const c of Array.isArray(step?.content) ? step.content : []) blocks.push(c);
  }
  if (!blocks.length && Array.isArray(json?.outputs)) blocks.push(...json.outputs);
  const texts: string[] = [];
  for (const b of blocks) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'text' && typeof b.text === 'string') { texts.push(b.text); continue; }
    // R17: grounding results — Google requires showing `search_suggestions` with image-search results [IG].
    if (b.type === 'google_search_result') {
      const sug = b.search_suggestions ?? b.result?.search_suggestions;
      if (typeof sug === 'string' && sug) suggestions.push(sug);
      continue;
    }
    if (b.type === 'image' && typeof b.data === 'string' && b.data) {
      const mime = String(b.mime_type ?? b.mimeType ?? 'image/png');
      if (/svg/.test(mime)) {
        out.svg = typeof Buffer !== 'undefined'
          ? Buffer.from(b.data, 'base64').toString('utf8')
          : new TextDecoder().decode(Uint8Array.from(atob(b.data), (ch) => ch.charCodeAt(0)));
      } else {
        out.images.push({ mime, data: b.data });
      }
    }
  }
  if (texts.length) out.text = texts.join('\n');
  if (suggestions.length) out.searchSuggestions = suggestions.join('\n');
  return out;
}

/** Remove anything executable from a model-written SVG before we serve it. */
export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href\s*=\s*["'])\s*javascript:[^"']*(["'])/gi, '$1#$2');
}

export const NB3_KIND_LABEL: Record<Nb3Kind, string> = {
  edit: 'Edit', layers: 'Split layers', cutout: 'Cut out', upscale: 'Upscale', svg: 'Layered SVG', perceive: 'Perception map',
};
