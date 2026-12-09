// Annotate node ('annotate') — W10. OWNER: lane `authoring` (fills params/help); ports + execution are FINAL (lane core).
// Numbered regions on a picture, each with an instruction. execution 'author': no version from Run / Run all.
// Contract: artifacts/w10-generate/CONTRACT.md §Annotate.
//   • in `image` (image): the picture to annotate.
//   • out `image` (image): the SAME picture (variant.image) + its regions as `variant.layers` — AssetLayer kind
//     'mask' with `prompt` (instruction) and `region: AnnotateRegion { n, kind, strength, shape, target }`.
//     Notes never become pixels: downstream reads layers (layerDirectives / paintMaskLayers), never a flattened copy.
import type { NodeDefBuilder } from './kit';

/** One-paragraph explanation shown at the top of the panel. */
export const ANNOTATE_HELP =
  'Mark numbered regions and say what happens in each: change, keep exactly, or move / scale into a box. '
  + 'Notes go to Generate as words and masks — never drawn into the picture.';

export const annotateNodeDefs: NodeDefBuilder = (kit) => ({
  annotate: {
    type: 'annotate', stage: 'visual',
    title: 'Annotate', subtitle: 'Mark regions with numbered notes', icon: 'message-circle',
    execution: 'author',
    tags: ['annotate', 'notes', 'regions', 'mark', 'circle', 'arrow', 'instruction', 'mask', 'fix', 'restore', 'keep'],
    inputs: [{ id: 'image', label: 'Picture', type: 'image' }],
    outputs: [{ id: 'image', label: 'Picture + notes', type: 'image' }],
    params: [
      { id: 'defaultKind', label: 'New regions', widget: 'select', section: 'Regions', default: 'change',
        options: kit.opts(['change', 'Change here'], ['keep', 'Keep exactly'], ['move', 'Move / scale to a box']) },
      { id: 'defaultStrength', label: 'Strength', widget: 'slider', section: 'Regions', default: 1, min: 0, max: 1, step: 0.05 },
    ],
  },
});
