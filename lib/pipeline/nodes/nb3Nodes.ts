// Nano Banana 3 tools as node types + the Upscale node — OWNER: W7 lane `nb3nodes`.
import type { NodeDefBuilder } from './kit';

export const nb3NodeDefs: NodeDefBuilder = (kit) => ({
  'upscale': {
    type: 'upscale', stage: 'visual',
    title: 'Upscale', subtitle: 'Resolution & detail boost', icon: 'maximize',
    execution: 'banana-image-edit',
    inputs: [{ id: 'image', label: 'Image', type: 'image' }],
    outputs: [{ id: 'image', label: 'Image', type: 'image' }],
    promptTemplate: 'Upscale this image to higher resolution. Enhance fine detail ({detailBoost} boost), sharpen ({sharpen}), denoise ({denoise}). Do not change content or composition.',
    params: [
      { id: 'factor', label: 'Scale factor', widget: 'select', section: 'Upscale', default: '2',
        options: kit.opts(['1.5', '1.5×'], ['2', '2×'], ['4', '4×']) },
      { id: 'detailBoost', label: 'Detail boost', widget: 'slider', section: 'Upscale', default: 0.5, min: 0, max: 1, step: 0.05, promptable: true },
      { id: 'sharpen', label: 'Sharpen', widget: 'slider', section: 'Upscale', default: 0.3, min: 0, max: 1, step: 0.05, promptable: true },
      { id: 'denoise', label: 'Denoise', widget: 'slider', section: 'Upscale', default: 0.2, min: 0, max: 1, step: 0.05, promptable: true },
      { id: 'faceRestore', label: 'Face restore', widget: 'toggle', section: 'Upscale', default: true },
    ],
  },

});
