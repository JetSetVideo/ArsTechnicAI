// Resize node (formerly "Expand Image") — OWNER: W7 lane `resize` (D1 D2 D3).
// Type id stays 'image-expand' so saved projects keep opening; tags keep `expand outpaint uncrop`.
// Old projects have no `outputSize` param → lib/expand/resize.ts runs the legacy `size` + placement geometry
// (their `size` / `resolution` / `keepOriginal` params stay in the saved draft and are still honoured).
// The inspector form is components/workshop/nodePanels/ResizePanel.tsx (replaceForm); these params are
// the source of truth for defaults, labels and option lists.
import type { NodeDefBuilder } from './kit';
import { DEFAULT_PLACEMENT, RESIZE_NAME_TEMPLATE } from '@/lib/expand/geometry';
import { DEFAULT_EXPAND_MODEL, DEFAULT_FILL_MODE, EXPAND_FILL_MODES, EXPAND_MODELS, FRAMINGS } from '@/lib/expand/prompt';
import { ANCHORS, FIT_MODES, ORIGINAL_PIXELS, OUTPUT_SIZES, SHAPE_RATIOS } from '@/lib/expand/resize';

const pick = <T extends { value: string; label: string }>(list: readonly T[]) => list.map((o) => ({ value: o.value, label: o.label }));

export const resizeNodeDefs: NodeDefBuilder = (kit) => ({
  'image-expand': {
    type: 'image-expand', stage: 'visual',
    title: 'Resize', subtitle: 'Crop to a format, reframe, extend or set the size · one picture each', icon: 'proportions',
    execution: 'expand',
    tags: ['expand', 'outpaint', 'extend', 'uncrop', 'resize', 'reframe', 'upscale', 'crop', 'batch', 'folder'],
    inputs: [
      { id: 'image', label: 'Image', type: 'image', optional: true },
      { id: 'prompt', label: 'Prompt', type: 'text', optional: true },
    ],
    outputs: [{ id: 'image', label: 'Resized', type: 'image' }],
    params: [
      // 1. Source
      { id: 'sources', label: 'Pictures or folders', widget: 'paths', section: 'Source',
        placeholder: '~/Pictures/Trip\n/Volumes/EVERDRIVE/covers/hero.jpg',
        help: 'Choose folders or pictures, or paste paths — one per line (⌥⌘C in Finder copies a path). Leave empty to resize the picture wired into the Image input.' },
      { id: 'recursive', label: 'Include sub-folders', widget: 'toggle', section: 'Source', default: false },
      // 2. Shape
      { id: 'ratio', label: 'Shape', widget: 'select', section: 'Shape', default: '16:9', options: pick(SHAPE_RATIOS) },
      { id: 'customRatioW', label: 'Ratio width', widget: 'number', section: 'Shape', default: 3, min: 1, max: 100, step: 0.01,
        visibleWhen: { param: 'ratio', in: ['custom'] } },
      { id: 'customRatioH', label: 'Ratio height', widget: 'number', section: 'Shape', default: 4, min: 1, max: 100, step: 0.01,
        visibleWhen: { param: 'ratio', in: ['custom'] } },
      // R18 N2: the mode is chosen explicitly; new cards start on Fit (free). Old cards keep their stored value.
      { id: 'fit', label: 'Mode', widget: 'select', section: 'Shape', default: 'crop', options: pick(FIT_MODES),
        help: 'Only Extend calls a model. Fit, Zoom and Scale are free and run on this computer.' },
      { id: 'zoom', label: 'Zoom', widget: 'number', section: 'Shape', default: 2, min: 1, max: 16, step: 0.1,
        visibleWhen: { param: 'fit', in: ['zoom'] }, help: '×1 = the largest crop of the shape; ×2 keeps half the width.' },
      { id: 'focusX', label: 'Focus across (0–1)', widget: 'number', section: 'Shape', default: 0.5, min: 0, max: 1, step: 0.01,
        visibleWhen: { param: 'fit', in: ['zoom'] } },
      { id: 'focusY', label: 'Focus down (0–1)', widget: 'number', section: 'Shape', default: 0.5, min: 0, max: 1, step: 0.01,
        visibleWhen: { param: 'fit', in: ['zoom'] } },
      { id: 'scalePct', label: 'Scale (%)', widget: 'number', section: 'Output size', default: 100, min: 1, max: 800, step: 1,
        visibleWhen: { param: 'fit', in: ['scale'] }, help: 'Used with Source pixels: 50 % halves each side.' },
      { id: 'anchor', label: 'Original sits at', widget: 'select', section: 'Shape', default: 'auto', options: pick(ANCHORS),
        help: 'Auto = top centre for a portrait with new space below (head → body), centre otherwise.' },
      { id: 'extendTop', label: 'Add above (%)', widget: 'number', section: 'Shape', default: 0, min: 0, max: 400, step: 5, visibleWhen: { param: 'ratio', in: ['keep'] } },
      { id: 'extendRight', label: 'Add right (%)', widget: 'number', section: 'Shape', default: 0, min: 0, max: 400, step: 5, visibleWhen: { param: 'ratio', in: ['keep'] } },
      { id: 'extendBottom', label: 'Add below (%)', widget: 'number', section: 'Shape', default: 0, min: 0, max: 400, step: 5, visibleWhen: { param: 'ratio', in: ['keep'] } },
      { id: 'extendLeft', label: 'Add left (%)', widget: 'number', section: 'Shape', default: 0, min: 0, max: 400, step: 5, visibleWhen: { param: 'ratio', in: ['keep'] } },
      { id: 'fitColour', label: 'Letterbox colour', widget: 'color', section: 'Shape', default: '#000000', visibleWhen: { param: 'fit', in: ['fit'] } },
      { id: 'placement', label: 'Original — position and size', widget: 'placement', section: 'Shape', default: { ...DEFAULT_PLACEMENT },
        help: 'Drag to move (sets “Original sits at” to Free), drag a corner to resize; arrows nudge, ⇧ ×10.' },
      // 3. Output size
      { id: 'outputSize', label: 'Output size', widget: 'select', section: 'Output size', default: '2K', options: pick(OUTPUT_SIZES),
        help: 'Long edge of the result. Extend can also shrink your picture inside the frame (drag a corner).' },
      { id: 'exactWidth', label: 'Width (px)', widget: 'number', section: 'Output size', default: 2048, min: 64, max: 8192, step: 1,
        visibleWhen: { param: 'outputSize', in: ['exact'] } },
      { id: 'exactHeight', label: 'Height (px)', widget: 'number', section: 'Output size', default: 2048, min: 64, max: 8192, step: 1,
        visibleWhen: { param: 'outputSize', in: ['exact'] } },
      { id: 'originalPixels', label: 'Original pixels', widget: 'select', section: 'Output size', default: 'auto', options: pick(ORIGINAL_PIXELS) },
      // 4. Content
      { id: 'fillMode', label: 'New area', widget: 'select', section: 'Content', default: DEFAULT_FILL_MODE, promptable: true,
        options: pick(EXPAND_FILL_MODES) },
      { id: 'framing', label: 'Framing', widget: 'select', section: 'Content', default: 'auto', promptable: true,
        options: pick(FRAMINGS), visibleWhen: { param: 'fillMode', in: ['subject', 'continue'] } },
      { id: 'subjectNote', label: 'What the subject is wearing / doing', widget: 'text', section: 'Content', promptable: true,
        placeholder: 'man in a dark wool suit, white shirt, purple tie', visibleWhen: { param: 'fillMode', in: ['subject', 'continue'] },
        help: 'Naming the clothes is the biggest help for continuing a cropped person.' },
      { id: 'prompt', label: 'Prompt', widget: 'textarea', section: 'Content', promptable: true,
        placeholder: 'What the new space should show. Empty = continue what is there.' },
      { id: 'lighting', label: 'Lighting', widget: 'select', section: 'Content', default: 'match', promptable: true,
        options: [{ value: 'match', label: 'Match the original' }, ...kit.LIGHTING] },
      { id: 'artStyle', label: 'Style', widget: 'select', section: 'Content', default: 'match', promptable: true,
        options: [{ value: 'match', label: 'Match the original' }, ...kit.ART_STYLES] },
      { id: 'negative', label: 'Avoid', widget: 'text', section: 'Content', placeholder: 'text, frames, extra limbs…', promptable: true },
      // 5. Model
      { id: 'model', label: 'Model', widget: 'select', section: 'Model', default: DEFAULT_EXPAND_MODEL,
        options: EXPAND_MODELS.map((m) => ({ value: m.value, label: m.label })), visibleWhen: { param: 'fit', in: ['extend'] } },
      // R18 N3: Creativity (temperature) and Seed are no longer offered or sent (do-not-add list). Old cards keep the
      // stored values untouched; run keys ignore them (lib/expand/plan.ts RESIZE_UNSENT_PARAMS).
      { ...kit.variantCountParam, section: 'Model', label: 'Alternatives per picture', max: 4,
        help: 'Each alternative is saved as its own file ({n} in the name).' },
      { id: 'feather', label: 'Seam blend (px)', widget: 'slider', section: 'Model', default: 24, min: 0, max: 128, step: 4 },
      // 6. Save
      { id: 'saveTo', label: 'Save to', widget: 'select', section: 'Save', default: 'library',
        options: kit.opts(['library', 'Project library'], ['same', 'Same folder as the original'], ['subfolder', 'Sub-folder beside the original'], ['folder', 'Choose folder…']) },
      { id: 'subfolder', label: 'Sub-folder name', widget: 'text', section: 'Save', default: 'resized',
        visibleWhen: { param: 'saveTo', in: ['subfolder'] } },
      { id: 'folder', label: 'Folder', widget: 'text', section: 'Save', placeholder: '~/Pictures/Resized',
        visibleWhen: { param: 'saveTo', in: ['folder'] } },
      { id: 'nameTemplate', label: 'File name', widget: 'text', section: 'Save', default: RESIZE_NAME_TEMPLATE,
        help: 'Tokens: {name} {node} {v} {w} {h} {ratio} {q} {date} {time} {model} {n}. Never overwrites — adds _2, _3…' },
      { id: 'format', label: 'Format', widget: 'select', section: 'Save', default: 'same',
        options: kit.opts(['same', 'Same as the original'], ['png', 'PNG (lossless)'], ['jpg', 'JPEG'], ['webp', 'WebP'], ['tif', 'TIFF']) },
      { id: 'quality', label: 'Quality', widget: 'slider', section: 'Save', default: 92, min: 60, max: 100, step: 1,
        visibleWhen: { param: 'format', in: ['jpg', 'webp', 'same'] } },
    ],
  },

});
