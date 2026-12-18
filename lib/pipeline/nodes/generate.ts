// Generate node ('generate') — W10. OWNER: lane `generate` (fills params/help/plan); ports are FINAL (lane core).
// The hub: Mode Image | Text. Output port `out` NEVER changes id; its type follows `params.mode`
// (image → 'image', text → 'text'). Switch the mode with `retypeNode(id, { mode })` (or setParam, which routes there).
// Runner: lib/pipeline/runners/generate.ts, registered with `{ ownsBatch: true }` (it batches sets × lists itself).
// Contract: artifacts/w10-generate/CONTRACT.md §Generate.
import type { NodeDefBuilder } from './kit';
import { BACKGROUND_LABELS, FALLBACK_MODEL, MODEL_OPTIONS, RATIO_HINTS, SIZE_LABELS, THINKING_LABELS } from '@/lib/pipeline/generateModels';

// R16 (GN-9 / H5): option lists come from the value-free MODEL_OPTIONS table. The def lists the UNION (NB3 adds 4
// shapes + 8K); the panel narrows a select to the card's model (`ratioOptionsFor` / `sizeOptionsFor`) and the plan
// moves a value the model refuses to the nearest one it takes (with a warning). Seed is gone: no model takes one.
const NB3 = MODEL_OPTIONS.nb3;
const EXTRA_RATIOS = NB3.ratios.filter((r) => !MODEL_OPTIONS.nb2.ratios.includes(r))
  .map((r) => ({ value: r, label: `${r} — ${RATIO_HINTS[r] ?? r} (Nano Banana 3)` }));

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
      // R16 (H2): the stored default stays today's model; NEW cards get the cheapest model the key serves
      // (lib/ai/keyModels.ts defaultImageModel, applied by the store at add time).
      { id: 'model', label: 'Model', widget: 'select', section: 'Picture', default: FALLBACK_MODEL,
        options: kit.opts(['nb2', MODEL_OPTIONS.nb2.label], ['nb3', NB3.label]),
        visibleWhen: { param: 'mode', in: ['image'] } },
      // 'select', not 'aspect': "Same as the picture" is not a Gemini ratio (the plan sends no ratio for it).
      { id: 'aspectRatio', label: 'Shape', widget: 'select', section: 'Picture', default: 'source',
        options: [{ value: 'source', label: 'Same as the picture' }, ...kit.ASPECT_RATIOS, ...EXTRA_RATIOS],
        help: '"Same as the picture" lets the model keep the shape of the picture it works on (square when there is none).',
        visibleWhen: { param: 'mode', in: ['image'] } },
      { id: 'imageSize', label: 'Size', widget: 'select', section: 'Picture', default: '1K',
        options: NB3.sizes.map((v) => ({ value: v, label: v === '8K' ? `${SIZE_LABELS[v]} (Nano Banana 3)` : SIZE_LABELS[v] ?? v })),
        visibleWhen: { param: 'mode', in: ['image'] } },
      // Nano Banana 3 only (the panel also hides them in Text mode — visibleWhen takes one param).
      { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Picture', default: NB3.thinking![0],
        options: NB3.thinking!.map((v) => ({ value: v, label: THINKING_LABELS[v] })),
        help: 'How long Nano Banana 3 plans before drawing. More thinking helps busy scenes and text, and costs more.',
        visibleWhen: { param: 'model', in: ['nb3'] } },
      { id: 'background', label: 'Background', widget: 'select', section: 'Picture', default: NB3.background![0],
        options: NB3.background!.map((v) => ({ value: v, label: BACKGROUND_LABELS[v] })),
        help: 'Transparent gives a cut-out PNG (save as PNG or WebP to keep it).',
        visibleWhen: { param: 'model', in: ['nb3'] } },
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
        options: kit.opts(['project', 'Project folder (<project>/Generated)'], ['same', 'Same folder as the picture'], ['subfolder', 'Sub-folder beside the picture'], ['folder', 'Another folder… (owner only)']) },
      { id: 'folder', label: 'Folder', widget: 'text', section: 'Save', visibleWhen: { param: 'saveTo', in: ['folder'] } },
      { id: 'subfolder', label: 'Sub-folder', widget: 'text', section: 'Save', placeholder: 'shop/' },
      { id: 'format', label: 'Format', widget: 'select', section: 'Save', default: 'webp',
        options: kit.opts(['webp', 'WebP'], ['png', 'PNG'], ['jpg', 'JPEG']) },
      { id: 'confirmAbove', label: 'Ask before spending more than ($)', widget: 'number', section: 'Save', default: 1, min: 0, step: 0.5 },
    ],
  },
});
