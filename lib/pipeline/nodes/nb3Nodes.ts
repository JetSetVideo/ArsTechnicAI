// Nano Banana 3 tools as node types + the Upscale node — OWNER: W7 lane `nb3nodes` (D4, P-dp-3/5/7).
//
// Execution is `banana-image-edit` (the NodeExecution union has no `nb3` yet): a registered runner
// (lib/pipeline/runners/nb3.ts) replaces the store's banana branch for every type below, and the
// inspector panel (components/workshop/nodePanels/Nb3NodePanels.tsx) renders these params itself.
// The painted mask of `nb3-edit` lives in node params `maskUrl` / `maskSize` / `maskFor` (not
// declared here so the generic form never shows them).
import type { ParamDef } from '@/types/pipeline';
import type { NodeDefBuilder } from './kit';

export const nb3NodeDefs: NodeDefBuilder = (kit) => {
  const size = (def: string): ParamDef => ({
    id: 'size', label: 'Size', widget: 'select', section: 'Render', default: def,
    options: kit.opts(['1K', '1K'], ['2K', '2K'], ['4K', '4K'], ['8K', '8K']),
  });
  const thinking = (def: string): ParamDef => ({
    id: 'thinking', label: 'Thinking', widget: 'select', section: 'Render', default: def,
    options: kit.opts(['minimal', 'Minimal (fast)'], ['medium', 'Medium'], ['high', 'High (precise)']),
  });
  const brand: ParamDef[] = [
    { id: 'brandColors', label: 'Brand colours', widget: 'text', section: 'Brand', default: '', placeholder: '#ff6b00 #1d1d22', help: 'Up to 8 hex colours the result must use.' },
    { id: 'fontStyle', label: 'Font style', widget: 'text', section: 'Brand', default: '', placeholder: 'geometric sans, bold, all caps…' },
  ];
  const image = { id: 'image', label: 'Image', type: 'image' as const };

  return {
    'nb3-edit': {
      type: 'nb3-edit', stage: 'visual',
      title: 'Masked Edit', subtitle: 'Banana 3 · paint what changes, the rest stays pixel-exact', icon: 'wand',
      execution: 'nb3',
      inputs: [image, { id: 'mask', label: 'Mask', type: 'mask', optional: true }, { id: 'prompt', label: 'Prompt', type: 'text', optional: true }],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'prompt', label: 'What should change', widget: 'textarea', section: 'Edit', default: '', placeholder: 'Replace the mug with a matte terracotta one…' },
        { id: 'onlyMasked', label: 'Only the painted area', widget: 'toggle', section: 'Edit', default: true },
        { id: 'background', label: 'Background', widget: 'select', section: 'Edit', default: 'auto',
          options: kit.opts(['auto', 'Auto'], ['transparent', 'Transparent PNG'], ['opaque', 'Opaque']) },
        ...brand,
        size('2K'), thinking('medium'),
      ],
      tags: ['nb3', 'banana3', 'edit', 'mask', 'inpaint'],
    },
    'nb3-layers': {
      type: 'nb3-layers', stage: 'visual',
      title: 'Split Layers', subtitle: 'Banana 3 · background + 2–5 movable layers', icon: 'layers',
      execution: 'nb3',
      inputs: [image],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'layerCount', label: 'Layers (background included)', widget: 'select', section: 'Layers', default: '4',
          options: kit.opts(['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']) },
        { id: 'names', label: 'Name each foreground layer (one per line, optional)', widget: 'textarea', section: 'Layers', default: '',
          placeholder: 'the red torii gate\nthe cat and the lantern\nthe title lettering' },
        size('2K'), thinking('high'),
      ],
      tags: ['nb3', 'banana3', 'layers', 'split'],
    },
    'nb3-cutout': {
      type: 'nb3-cutout', stage: 'visual',
      title: 'Cut Out', subtitle: 'Banana 3 · objects on transparent PNGs', icon: 'scissors',
      execution: 'nb3',
      inputs: [image],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'objects', label: 'Objects to cut out (one per line)', widget: 'textarea', section: 'Cut out', default: '',
          placeholder: 'the red espresso machine\nthe potted plant' },
        { id: 'placement', label: 'Placement', widget: 'select', section: 'Cut out', default: 'in-place',
          options: kit.opts(['in-place', 'Keep original position'], ['centered', 'Centred sticker / catalogue']) },
        size('2K'),
      ],
      tags: ['nb3', 'banana3', 'cutout', 'transparent'],
    },
    'nb3-svg': {
      type: 'nb3-svg', stage: 'visual',
      title: 'Layered SVG', subtitle: 'Banana 3 · editable vector with live text', icon: 'pen-tool',
      execution: 'nb3',
      inputs: [{ ...image, optional: true }, { id: 'prompt', label: 'Prompt', type: 'text', optional: true }],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'prompt', label: 'Describe the SVG', widget: 'textarea', section: 'SVG', default: '', placeholder: 'A minimalist poster of this scene, bold title "ARS TECHNICA"…' },
        { id: 'usePicture', label: 'Use the wired picture as the reference', widget: 'toggle', section: 'SVG', default: true },
        ...brand,
        size('2K'), thinking('medium'),
      ],
      tags: ['nb3', 'banana3', 'svg', 'vector'],
    },
    'nb3-depth': {
      type: 'nb3-depth', stage: 'visual',
      title: 'Depth & Maps', subtitle: 'Banana 3 · depth, normals, segmentation', icon: 'eye',
      execution: 'nb3',
      inputs: [image],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'maps', label: 'Maps (one version each)', widget: 'multiselect', section: 'Maps', default: ['depth'],
          options: kit.opts(['depth', 'Metric depth'], ['normals', 'Surface normals'], ['instances', 'Segmentation']) },
        { id: 'prompt', label: 'Extra guidance (depth / normals)', widget: 'text', section: 'Maps', default: '', placeholder: 'treat the window glass as opaque' },
        { id: 'segmentWhat', label: 'What to segment', widget: 'text', section: 'Maps', default: '', placeholder: 'each person and each car' },
        size('2K'), thinking('high'),
      ],
      tags: ['nb3', 'banana3', 'depth', 'normals', 'segmentation'],
    },
    // Retargeted (P-dp-5): was a banana2 prompt "upscale"; now Nano Banana 3 direct upsampling.
    // Saved projects keep `factor` (1.5/2 → 2K, 4 → 4K: lib/nb3/nodeOps.ts upscaleTarget); the old
    // detailBoost/sharpen/denoise/faceRestore params are ignored.
    'upscale': {
      type: 'upscale', stage: 'visual',
      title: 'Upscale', subtitle: 'Banana 3 · true 2K / 4K / 8K', icon: 'maximize',
      execution: 'nb3',
      inputs: [image],
      outputs: [{ id: 'image', label: 'Image', type: 'image' }],
      params: [
        { id: 'target', label: 'Target resolution', widget: 'select', section: 'Upscale', default: '2K',
          options: kit.opts(['2K', '2K'], ['4K', '4K'], ['8K', '8K (needs a ≥2K source)']) },
      ],
      tags: ['nb3', 'banana3', 'upscale', 'resolution'],
    },
  };
};
