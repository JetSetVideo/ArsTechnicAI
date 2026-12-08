// Camera Angle node (D6 / U9) — OWNER: W7 lane `camera`.
// Image in → N angles of the same scene through Nano Banana 3 (one version per angle).
// The angle list lives in `node.params.angles` (CameraShot[], lib/camera/shots.ts) and is
// edited only by the panel (components/workshop/nodePanels/CameraAnglePanel.tsx), which
// replaces the generic form. Runner: lib/pipeline/runners/cameraAngle.ts.
import type { NodeDefBuilder } from './kit';
import { NB3_ASPECT_RATIOS } from '@/lib/nb3/ops';

export const CAMERA_ANGLE_TYPE = 'camera-angle';

export const cameraAngleNodeDefs: NodeDefBuilder = (kit) => ({
  [CAMERA_ANGLE_TYPE]: {
    type: CAMERA_ANGLE_TYPE, stage: 'visual',
    title: 'Camera Angle', subtitle: 'Orbit the camera · N angles of the same scene (Banana 3)', icon: 'rotate-3d',
    // Until the parent adds an `nb3` execution kind: the registered runner replaces the store branch.
    execution: 'nb3',
    tags: ['angle', 'orbit', 'camera', 'viewpoint', 'turnaround', '360', 'reverse shot', 'over the shoulder', 'dutch',
      'profile', 'three quarter', 'low angle', 'high angle', "bird's eye", "worm's eye", 'banana 3', 'nb3'],
    inputs: [
      { id: 'image', label: 'Image', type: 'image' },
      { id: 'refs', label: 'Subject references', type: 'image', optional: true, multi: true },
      { id: 'character', label: 'Character', type: 'character', optional: true, multi: true },
    ],
    outputs: [{ id: 'image', label: 'Angle', type: 'image' }],
    params: [
      { id: 'subject', label: 'Orbit around', widget: 'text', section: 'Angles', default: 'the main subject', promptable: true },
      { id: 'otsFrom', label: 'Over-the-shoulder of', widget: 'text', section: 'Angles', default: 'a second person facing them' },
      { id: 'reveal', label: 'What the new view may reveal', widget: 'textarea', section: 'Angles', promptable: true,
        placeholder: 'the back of the jacket is plain grey; a door behind the camera…' },
      { id: 'lightLock', label: 'Lights stay fixed in the world', widget: 'toggle', section: 'Render', default: true },
      { id: 'consistency', label: 'Consistency', widget: 'select', section: 'Render', default: 'chain',
        options: kit.opts(['chain', 'Chained — each angle sees the earlier ones (consistent)'],
          ['parallel', 'Parallel — each from the original only (faster)']) },
      { id: 'aspect', label: 'Aspect', widget: 'select', section: 'Render', default: 'same',
        options: [{ value: 'same', label: 'Same as the source' }, ...NB3_ASPECT_RATIOS.map((r) => ({ value: r, label: r }))] },
      { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: kit.opts(['1K', '1K'], ['2K', '2K'], ['4K', '4K']) },
    ],
  },
});
