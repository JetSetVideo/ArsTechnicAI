// Resize node (formerly "Expand Image") — OWNER: W7 lane `resize`.
// Type id stays 'image-expand' so saved projects keep opening.
import type { NodeDefBuilder } from './kit';
import { DEFAULT_NAME_TEMPLATE, DEFAULT_PLACEMENT, DEFAULT_SIZE_ID, SIZE_GROUP_LABELS, SIZE_PRESETS } from '@/lib/expand/geometry';
import { DEFAULT_EXPAND_MODEL, EXPAND_FILL_MODES, EXPAND_MODELS } from '@/lib/expand/prompt';

export const resizeNodeDefs: NodeDefBuilder = (kit) => ({
  'image-expand': {
    type: 'image-expand', stage: 'visual',
    title: 'Expand Image', subtitle: 'Outpaint to a new size · saved beside the original', icon: 'proportions',
    execution: 'expand',
    tags: ['outpaint', 'extend', 'uncrop', 'resize', 'reframe', 'batch', 'folder'],
    inputs: [
      { id: 'image', label: 'Image', type: 'image', optional: true },
      { id: 'prompt', label: 'Prompt', type: 'text', optional: true },
    ],
    outputs: [{ id: 'image', label: 'Expanded', type: 'image' }],
    params: [
      { id: 'sources', label: 'Pictures or folders', widget: 'paths', section: 'Source',
        placeholder: '~/Pictures/Trip\n/Volumes/EVERDRIVE/covers/hero.jpg',
        help: 'Choose folders or pictures, or paste paths — one per line (⌥⌘C in Finder copies a path). Leave empty to expand the picture wired into the Image input.' },
      { id: 'recursive', label: 'Include sub-folders', widget: 'toggle', section: 'Source', default: false },
      { id: 'size', label: 'Output size', widget: 'select', section: 'Size', default: DEFAULT_SIZE_ID,
        options: SIZE_PRESETS.map((p) => ({ value: p.id, label: p.label, group: SIZE_GROUP_LABELS[p.group] })) },
      { id: 'customWidth', label: 'Width (px)', widget: 'number', section: 'Size', default: 1920, min: 64, max: 8192, step: 1,
        visibleWhen: { param: 'size', in: ['custom'] } },
      { id: 'customHeight', label: 'Height (px)', widget: 'number', section: 'Size', default: 1080, min: 64, max: 8192, step: 1,
        visibleWhen: { param: 'size', in: ['custom'] } },
      { id: 'placement', label: 'Original — position and size', widget: 'placement', section: 'Size', default: { ...DEFAULT_PLACEMENT },
        help: 'Centered by default. Drag the picture to move it, drag a corner to resize (Alt turns snapping off); arrows nudge, ⇧ ×10.' },
      { id: 'prompt', label: 'Prompt', widget: 'textarea', section: 'Prompt', promptable: true,
        placeholder: 'What the new space should show. Empty = continue the scene.' },
      { id: 'fillMode', label: 'New area', widget: 'select', section: 'Prompt', default: 'continue', promptable: true,
        options: EXPAND_FILL_MODES.map((m) => ({ value: m.value, label: m.label })) },
      { id: 'lighting', label: 'Lighting', widget: 'select', section: 'Prompt', default: 'match', promptable: true,
        options: [{ value: 'match', label: 'Match the original' }, ...kit.LIGHTING] },
      { id: 'artStyle', label: 'Style', widget: 'select', section: 'Prompt', default: 'match', promptable: true,
        options: [{ value: 'match', label: 'Match the original' }, ...kit.ART_STYLES] },
      { id: 'negative', label: 'Avoid', widget: 'text', section: 'Prompt', placeholder: 'people, text, frames, extra limbs…', promptable: true },
      { id: 'model', label: 'Model', widget: 'select', section: 'Model', default: DEFAULT_EXPAND_MODEL,
        options: EXPAND_MODELS.map((m) => ({ value: m.value, label: m.label })),
        help: 'Falls back to the next model if your key cannot use this one.' },
      { id: 'resolution', label: 'Model resolution', widget: 'select', section: 'Model', default: 'auto',
        options: kit.opts(['auto', 'Auto — matches the output size'], ['1K', '1K — quick drafts'], ['2K', '2K'], ['4K', '4K — finest detail (Pro / Flash)']) },
      { id: 'temperature', label: 'Creativity', widget: 'slider', section: 'Model', default: 1, min: 0, max: 2, step: 0.1,
        help: 'Lower stays closer to what the edges suggest.' },
      { ...kit.seedParam, section: 'Model' },
      { ...kit.variantCountParam, section: 'Model', label: 'Alternatives per picture', max: 4,
        help: 'Each alternative is saved as its own file ({n} in the name).' },
      { id: 'saveTo', label: 'Save to', widget: 'select', section: 'Output', default: 'same',
        options: kit.opts(['same', 'Same folder as the original'], ['subfolder', 'A sub-folder beside the original'], ['library', 'ArsTechnicAI library (public/generated)']) },
      { id: 'subfolder', label: 'Sub-folder name', widget: 'text', section: 'Output', default: 'expanded',
        visibleWhen: { param: 'saveTo', in: ['subfolder'] } },
      { id: 'nameTemplate', label: 'File name', widget: 'text', section: 'Output', default: DEFAULT_NAME_TEMPLATE,
        help: 'Tokens: {name} {w} {h} {ratio} {preset} {date} {time} {model} {n}. Never overwrites — adds _2, _3…' },
      { id: 'format', label: 'Format', widget: 'select', section: 'Output', default: 'same',
        options: kit.opts(['same', 'Same as the original'], ['png', 'PNG (lossless)'], ['jpg', 'JPEG (quality 95)'], ['webp', 'WebP (quality 95)']) },
      { id: 'keepOriginal', label: 'Keep the original pixels exactly', widget: 'toggle', section: 'Output', default: true,
        help: 'Off = keep the model\u2019s redraw of the original area too.' },
      { id: 'feather', label: 'Seam blend (px)', widget: 'slider', section: 'Output', default: 24, min: 0, max: 128, step: 4 },
    ],
  },

});
