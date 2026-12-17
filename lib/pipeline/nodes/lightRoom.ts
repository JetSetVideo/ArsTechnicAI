// Light Room node (U8 / D5) — OWNER: W7 lane `lightroom`; R14 lane CONSUMERS (Character input, light presets).
// Image in → place lights on the picture → Relight via Nano Banana 3 (edit op, light plan sent
// as a labelled reference picture) → new versions. The rig lives in params.lights (saved in the draft).
import type { ParamWidget } from '@/types/pipeline';
import type { NodeDefBuilder } from './kit';

/** The inspector panel (components/workshop/nodePanels/LightRoomPanel.tsx) renders this param;
 *  'lights' is not yet a ParamWidget (proposal in artifacts/w7-nodes/proposals-lightroom.md). */
const LIGHTS_WIDGET: ParamWidget = 'lights';

export const lightRoomNodeDefs: NodeDefBuilder = (kit) => ({
  'light-room': {
    type: 'light-room', stage: 'visual',
    title: 'Light Room', subtitle: 'Place lights, or pick a quick setup · Banana 3 relights', icon: 'lamp',
    // A registered runner (lib/pipeline/runners/lightRoom.ts) replaces the banana branch;
    // 'banana-image-edit' keeps the card/inspector labels ("Generate") honest about spend.
    execution: 'nb3',
    tags: ['relight', 'lighting', 'lights', 'light room', 'lightroom', 'key light', 'rim', 'gaffer', 'banana 3'],
    inputs: [
      { id: 'image', label: 'Image', type: 'image' },
      { id: 'reference', label: 'Light reference', type: 'image', optional: true },
      // R14 (CB-03): a Character Bible — its labelled references + phrases ride on every relight (identity kept).
      { id: 'character', label: 'Character', type: 'character', optional: true },
    ],
    outputs: [{ id: 'image', label: 'Relit', type: 'image' }],
    params: [
      { id: 'lights', label: 'Lights', widget: LIGHTS_WIDGET, section: 'Lights', default: [] },
      // W9: Retouch "Lighting" merged in. With no light switched on, Relight uses this setup (+ notes)
      // with Retouch's wording; once a light is on, the rig wins. '' = no quick setup (pre-W9 behaviour).
      { id: 'setup', label: 'Quick setup (when no light is placed)', widget: 'select', section: 'Lights', default: '',
        options: [{ value: '', label: 'None — place lights' }, ...kit.LIGHTING] },
      // R14 (CB-10): light presets picked → Relight = the lighting matrix (set-ups × picked ages × looks of the
      // wired Character), quoted once in the panel (lib/pipeline/runners/lightRoom.ts lightMatrixPlan).
      { id: 'lightPresets', label: 'Light presets', widget: LIGHTS_WIDGET, section: 'Lights', default: [] },
      { id: 'matrixLooks', label: 'Matrix looks', widget: LIGHTS_WIDGET, section: 'Lights', default: [] },
      { id: 'matrixAges', label: 'Matrix ages', widget: LIGHTS_WIDGET, section: 'Lights', default: [] },
      { id: 'existing', label: 'Existing light', widget: 'select', section: 'Lights', default: 'reduce',
        options: kit.opts(['keep', 'Keep it, add mine'], ['reduce', 'Dim it (−1 stop)'], ['kill', 'Lights out — only mine']) },
      { id: 'notes', label: 'Notes for the gaffer', widget: 'textarea', section: 'Lights',
        placeholder: 'haze in the air, wet street reflections, keep the neon sign as is…' },
      { id: 'guide', label: 'Send the light plan as a guide picture', widget: 'toggle', section: 'Render', default: true },
      { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: kit.opts(['1K', '1K'], ['2K', '2K'], ['4K', '4K']) },
      { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Render', default: 'high',
        options: kit.opts(['medium', 'Medium'], ['high', 'High (precise)']) },
      { ...kit.variantCountParam, section: 'Render', max: 4, label: 'Versions per Relight',
        help: 'Each version is one Banana 3 call.' },
    ],
  },
});
