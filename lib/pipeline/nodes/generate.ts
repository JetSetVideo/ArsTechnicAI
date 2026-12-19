// Generate node ('generate') — W10. OWNER: lane `generate` (fills params/help/plan); ports are FINAL (lane core).
// The hub: Mode Image | Text. Output port `out` NEVER changes id; its type follows `params.mode`
// (image → 'image', text → 'text'). Switch the mode with `retypeNode(id, { mode })` (or setParam, which routes there).
// Runner: lib/pipeline/runners/generate.ts, registered with `{ ownsBatch: true }` (it batches sets × lists itself).
// Contract: artifacts/w10-generate/CONTRACT.md §Generate.
import type { NodeDefBuilder } from './kit';
import {
  BACKGROUND_LABELS, FALLBACK_MODEL, GENERATE_MODEL_IDS, GROUNDING_LABELS, MODEL_OPTIONS, RATIO_HINTS, SAFETY_LABELS, SAFETY_VALUES,
  SIZE_LABELS, SIZE_ORDER, STRIP_RATIOS, THINKING_LABELS, modelsTaking,
} from '@/lib/pipeline/generateModels';

// R16 (GN-9 / H5) + R17 (GX-9, GX-6): option lists come from the value-free MODEL_OPTIONS table (source of truth:
// docs/r17-generate-node/GOOGLE-OPTIONS.md). The def lists the UNION of every model; the panel narrows a field to the
// card's model (`ratioOptionsFor` / `sizeOptionsFor` / `thinkingOptionsFor` / `groundingOptionsFor`) and the plan moves a
// value the model refuses to the nearest one it takes (with a warning). Not offered (GOOGLE-OPTIONS §5.12): seed,
// temperature, max_output_tokens, an image-count field.
// L6 defaults (NEW cards — `defaultParams` stores every default at creation): model NB3, PNG, 1K, thinking `medium`
// (Google's NB3 default [IG]). Existing cards keep what they store; an UNSET value keeps its R16 meaning (plan side).
const NB3 = MODEL_OPTIONS.nb3;
/** The 4 strips: every model but Pro and NB 2.5 [IG tables]. */
const EXTRA_RATIOS = STRIP_RATIOS.map((r) => ({ value: r, label: `${r} — ${RATIO_HINTS[r] ?? r} (not on Pro or Nano Banana 2.5)` }));
const SIZE_WHO: Record<string, string> = { '512': ' (Nano Banana 2 only)', '8K': ' (Nano Banana 3 only)' };

export const GENERATE_MODE_PORT = { image: 'image', text: 'text' } as const;

export const generateNodeDefs: NodeDefBuilder = (kit) => ({
  generate: {
    type: 'generate', stage: 'visual',
    title: 'Generate', subtitle: 'Pictures or text from prompts, pictures and sketches', icon: 'sparkles',
    execution: 'banana-image',
    tags: ['generate', 'create', 'make', 'ai', 'picture', 'image', 'text', 'describe', 'caption', 'alt text',
      'product copy', 'batch', 'restore', 'render', 'nano banana'],
    inputs: [
      { id: 'prompt', label: 'Prompt', type: 'text', optional: true, multi: true },
      { id: 'pictures', label: 'Pictures', type: 'image-set', optional: true, multi: true },
      { id: 'sketch', label: 'Sketch', type: 'image', optional: true, multi: true },
      { id: 'annotated', label: 'Picture + notes', type: 'image', optional: true },
      { id: 'characters', label: 'Characters', type: 'character', optional: true, multi: true },
      { id: 'location', label: 'Location', type: 'location', optional: true },
      { id: 'style', label: 'Style', type: 'style', optional: true },
      { id: 'palette', label: 'Palette', type: 'palette', optional: true },
      { id: 'documents', label: 'Documents', type: 'text', optional: true, multi: true },
    ],
    outputs: [{
      id: 'out', label: 'Picture', type: 'image',
      typeFrom: { param: 'mode', map: { ...GENERATE_MODE_PORT }, fallback: 'image', labels: { image: 'Picture', text: 'Text' } },
    }],
    params: [
      { id: 'mode', label: 'Make', widget: 'select', section: 'Mode', default: 'image',
        options: kit.opts(['image', 'Pictures'], ['text', 'Text']) },
      // Image mode
      // R17 (L6/GX-9): every documented Google image model; NEW cards get NB3 (FALLBACK_MODEL) unless the key does not
      // serve it (lib/ai/keyModels.ts defaultImageModel, applied by the store at add time). A card with NO stored model
      // keeps running LEGACY_MODEL (generateModels.modelIdOf) — the def default only fills new cards.
      { id: 'model', label: 'Model', widget: 'select', section: 'Picture', default: FALLBACK_MODEL,
        options: GENERATE_MODEL_IDS.map((id) => ({ value: id, label: MODEL_OPTIONS[id].label })),
        visibleWhen: { param: 'mode', in: ['image'] } },
      // 'select', not 'aspect': "Same as the picture" is not a Gemini ratio (the plan sends no ratio for it).
      { id: 'aspectRatio', label: 'Shape', widget: 'select', section: 'Picture', default: 'source',
        options: [{ value: 'source', label: 'Same as the picture' }, ...kit.ASPECT_RATIOS, ...EXTRA_RATIOS],
        help: '"Same as the picture" lets the model keep the shape of the picture it works on (square when there is none).',
        visibleWhen: { param: 'mode', in: ['image'] } },
      { id: 'imageSize', label: 'Size', widget: 'select', section: 'Picture', default: '1K',
        options: SIZE_ORDER.map((v) => ({ value: v, label: `${SIZE_LABELS[v] ?? v}${SIZE_WHO[v] ?? ''}` })),
        visibleWhen: { param: 'mode', in: ['image'] } },
      // Models with a thinking setting (NB3 / NB 2.1: minimal·medium·high; NB2 / Lite: minimal·high — Pro thinks always) [IG].
      // L6: new cards store `medium` (Google's NB3 default); a level the model refuses goes out as its own default.
      { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Picture', default: NB3.thinkingDefault,
        options: NB3.thinking!.map((v) => ({ value: v, label: THINKING_LABELS[v] })),
        help: 'How long the model plans before drawing. More thinking helps busy scenes and text, and costs more (thinking is billed).',
        visibleWhen: { param: 'model', in: modelsTaking('thinking') } },
      { id: 'background', label: 'Background', widget: 'select', section: 'Picture', default: NB3.background![0],
        options: NB3.background!.map((v) => ({ value: v, label: BACKGROUND_LABELS[v] })),
        help: 'Transparent gives a cut-out PNG (save as PNG or WebP to keep it).',
        visibleWhen: { param: 'model', in: modelsTaking('background') } },
      // R17 (GX-9): Google Search grounding [IG][REF-IX] — NB3 / NB 2.1 / NB2: web + image search; Pro: web only; Lite and
      // NB 2.5: none. Default off = nothing sent (existing cards keep their item keys).
      { id: 'grounding', label: 'Search Google', widget: 'select', section: 'Picture', default: 'off',
        options: (['off', 'web', 'web-image'] as const).map((v) => ({ value: v, label: GROUNDING_LABELS[v] })),
        help: 'Lets the model look things up before drawing (real places, products, current events). Google bills searches past 5,000 a month (the price is on Run). No real people come from image search.',
        visibleWhen: { param: 'model', in: modelsTaking('grounding') } },
      // R17 (GX-9): one safety threshold for hate, dangerous content, harassment and sexual content [REF-IX][REF-GC].
      { id: 'safety', label: 'Safety filter', widget: 'select', section: 'Picture', default: 'default',
        options: SAFETY_VALUES.map((v) => ({ value: v, label: SAFETY_LABELS[v] })),
        help: 'How strictly Google blocks hateful, dangerous, harassing or sexual results. Google’s own fixed filters (people, children) always stay on.',
        visibleWhen: { param: 'mode', in: ['image'] } },
      { ...kit.variantCountParam, label: 'How many each', section: 'Picture',
        help: 'Results per picture and per list value — multiplies the runs (and the price).' },
      { id: 'sketchStrength', label: 'Follow the sketch', widget: 'slider', section: 'Picture', default: 0.7, min: 0, max: 1, step: 0.05,
        help: 'How closely the picture follows the wired sketch (composition and poses, never its lines as ink).' },
      // Text mode
      // R12 LK4: the text model is a choice too (a key may reach 3.7 but not 3.8) — Fix model switches it.
      { id: 'textModel', label: 'Model', widget: 'select', section: 'Text', default: 'gemini-3.8-flash',
        options: kit.opts(['gemini-3.8-flash', 'Gemini 3.8 Flash · reads pictures and documents'], ['gemini-3.7-flash', 'Gemini 3.7 Flash'],
          ['gemini-3.6-flash', 'Gemini 3.6 Flash'], ['gemini-3.5-flash', 'Gemini 3.5 Flash']),
        visibleWhen: { param: 'mode', in: ['text'] } },
      { id: 'textPreset', label: 'Task', widget: 'select', section: 'Text', default: 'describe',
        options: kit.opts(['describe', 'Describe'], ['label', 'Read the label'], ['defects', 'List defects'], ['alt', 'Alt text (≤125)'],
          ['product', 'Product copy'], ['shot', 'Shot description'], ['dialogue', 'Dialogue variants'], ['free', 'Free instruction']),
        visibleWhen: { param: 'mode', in: ['text'] } },
      { id: 'textFormat', label: 'Output', widget: 'select', section: 'Text', default: 'plain',
        options: kit.opts(['plain', 'Plain text'], ['json', 'JSON fields']), visibleWhen: { param: 'mode', in: ['text'] } },
      { id: 'jsonFields', label: 'JSON fields', widget: 'text', section: 'Text', placeholder: 'title, colour, material',
        visibleWhen: { param: 'textFormat', in: ['json'] } },
      { id: 'instruction', label: 'Instruction', widget: 'textarea', section: 'Prompt', promptable: true,
        placeholder: 'What to make or change — {bg} and other list variables are filled per run' },
      // Per-picture role chips: { [sourceNodeId]: 'subject' | 'reference' | 'style' | 'location' } (panel-owned).
      { id: 'roles', label: 'Picture roles', widget: 'text', section: 'Prompt', default: {} },
      // Save
      { id: 'nameTemplate', label: 'File name', widget: 'text', section: 'Save', default: '{project}_{node}_{n}',
        help: 'Tokens: {project} {node} {name} {n} {var} {date} {sku} and list-variable names such as {bg}. Never overwrites: a taken name gets _2.' },
      { id: 'saveTo', label: 'Save to', widget: 'select', section: 'Save', default: 'project',
        options: kit.opts(['project', 'Project folder'], ['same', 'Same folder as the picture'], ['subfolder', 'Sub-folder beside the picture'], ['folder', 'Another folder… (owner only)']) },
      { id: 'folder', label: 'Folder', widget: 'text', section: 'Save', visibleWhen: { param: 'saveTo', in: ['folder'] } },
      { id: 'subfolder', label: 'Sub-folder', widget: 'text', section: 'Save', placeholder: 'shop/' },
      // R17 (L6/GX-6): PNG by default (not a Google option: the file is written after the call, so changing it never
      // re-pays — `format` is outside the item key). Existing cards keep their stored format.
      { id: 'format', label: 'Format', widget: 'select', section: 'Save', default: 'png',
        options: kit.opts(['png', 'PNG'], ['webp', 'WebP'], ['jpg', 'JPEG']),
        help: 'PNG keeps every pixel. WebP is about 8× smaller. JPEG has no transparency.' },
      { id: 'confirmAbove', label: 'Ask before spending more than ($)', widget: 'number', section: 'Save', default: 1, min: 0, step: 0.5 },
    ],
  },
});
