// W9 "Edit pictures" family — the three node types that only Retouch had: Time & weather,
// Character & expression, Restyle. OWNER: W9 lane `nodes`.
//
// Engine: one Nano Banana 3 `edit` call per run, with Retouch's tested wording
// (lib/nb3/editModes.ts → lib/nb3/nodeOps.ts planNb3Node). Runner: lib/pipeline/runners/editNodes.ts;
// panel: components/workshop/nodePanels/EditNodePanels.tsx (the NB3 node panel). Param ids are
// Retouch's field ids so the inspector Edit tab carries its form values 1:1.
import type { ParamDef } from '@/types/pipeline';
import type { NodeDefBuilder } from './kit';

/** The 12 picture-edit node types in menu / wheel order (docs/w9-edit/BRIEF.md). Value-free module: catalog.ts reads it. */
export const PICTURE_EDIT_FAMILY = [
  'nb3-edit', 'light-room', 'camera-angle', 'color-grade', 'upscale', 'nb3-cutout', 'nb3-depth',
  'edit-time-weather', 'edit-character', 'edit-restyle', 'nb3-layers', 'nb3-svg',
] as const;
export const PICTURE_EDIT_FAMILY_LABEL = 'Edit pictures';

export const editNodeDefs: NodeDefBuilder = (kit) => {
  const image = { id: 'image', label: 'Image', type: 'image' as const };
  const notes = { id: 'prompt', label: 'Extra notes', type: 'text' as const, optional: true };
  const render: ParamDef[] = [
    { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: kit.opts(['1K', '1K'], ['2K', '2K'], ['4K', '4K']) },
    { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Render', default: 'medium',
      options: kit.opts(['minimal', 'Minimal (fast)'], ['medium', 'Medium'], ['high', 'High (precise)']) },
  ];
  const keep = { value: 'keep', label: 'Keep as is' };
  const out = [{ id: 'image', label: 'Image', type: 'image' as const }];

  return {
    'edit-time-weather': {
      type: 'edit-time-weather', stage: 'visual',
      title: 'Time & weather', subtitle: 'Banana 3 · move the scene to another hour or weather', icon: 'cloud-sun',
      execution: 'nb3',
      inputs: [image, notes], outputs: out,
      params: [
        { id: 'time', label: 'New time of day', widget: 'select', section: 'Change', default: 'golden-hour', options: [keep, ...kit.TIME_OF_DAY] },
        { id: 'weather', label: 'New weather', widget: 'select', section: 'Change', default: 'keep', options: [keep, ...kit.WEATHER] },
        ...render,
      ],
      tags: ['edit', 'retouch', 'time of day', 'dawn', 'dusk', 'night', 'weather', 'rain', 'fog', 'snow', 'banana 3', 'nb3'],
    },
    'edit-character': {
      type: 'edit-character', stage: 'visual',
      title: 'Character & expression', subtitle: 'Banana 3 · replace a character, or change clothes, face or pose', icon: 'user',
      execution: 'nb3',
      // W10 fix (lane reuse): a wired Character (name, look, model sheet) says who to keep / change.
      inputs: [image, notes, { id: 'characters', label: 'Character', type: 'character' as const, optional: true, multi: true }], outputs: out,
      params: [
        { id: 'who', label: 'Who in the picture', widget: 'text', section: 'Change', default: 'the main character', placeholder: 'the woman in the red coat' },
        { id: 'change', label: 'Clothes or look (optional)', widget: 'textarea', section: 'Change', default: '',
          placeholder: 'a worn miner shirt, or an older sailor with a grey beard…' },
        { id: 'to', label: 'Expression or pose (optional)', widget: 'textarea', section: 'Change', default: '',
          placeholder: 'a weary half-smile, eyes toward the horizon' },
        { id: 'keepPose', label: 'Pose', widget: 'select', section: 'Change', default: 'yes',
          options: kit.opts(['yes', 'Keep exact pose'], ['no', 'Pose may adapt']) },
        ...render,
      ],
      tags: ['edit', 'retouch', 'character', 'swap', 'expression', 'pose', 'face', 'banana 3', 'nb3'],
    },
    'edit-restyle': {
      type: 'edit-restyle', stage: 'visual',
      title: 'Restyle', subtitle: 'Banana 3 · redraw the whole frame in another style', icon: 'brush',
      execution: 'nb3',
      inputs: [image, notes], outputs: out,
      params: [
        { id: 'style', label: 'Target style', widget: 'select', section: 'Change', default: 'watercolor', options: kit.ART_STYLES },
        { id: 'strength', label: 'Strength', widget: 'slider', section: 'Change', default: 0.8, min: 0.2, max: 1, step: 0.1 },
        ...render,
      ],
      tags: ['edit', 'retouch', 'style', 'restyle', 'style transfer', 'painting', 'banana 3', 'nb3'],
    },
  };
};
