// R19 CUT-ENGINE — the Cut node (CUT-DESIGN §1, §4; SPEC P6). Cut a picture by hand into exact pieces — free, no AI,
// pixel for pixel. Run logic: lib/pipeline/runners/cut.ts (server: pages/api/cut/run.ts → lib/cut/server.ts).
// Geometry/plan: lib/cut/** (units, the combine rule). Panel/editor/card face: components/workshop/cut/** (CUT-UI).
// Builders import only TYPES from catalog (kit.ts). Merge line in catalog.ts = CATALOG lane (proposal).
import type { NodeDefBuilder } from './kit';
import { CUT_NAME_TEMPLATE } from '@/lib/cut/types';

export const cutNodeDefs: NodeDefBuilder = (kit) => ({
  cut: {
    type: 'cut', stage: 'visual',
    title: 'Cut', subtitle: 'Cut a picture into pieces · lines, shapes or freehand · free', icon: 'scissors-line-dashed',
    // 'local' = runs on this computer (sharp on the server), never a model, $0. The registered runner owns the run.
    execution: 'local',
    tags: ['cut', 'slice', 'split', 'grid', 'tile', 'pieces', 'crop', 'lasso', 'freehand', 'circle', 'rectangle', 'puzzle',
      'carousel', 'transparent', 'hole'],
    inputs: [{ id: 'image', label: 'Picture', type: 'image' }],
    // One port passing the set: pieces are versions, `outputAll` on by default (runner/store), next card runs per piece.
    outputs: [{ id: 'out', label: 'Pieces', type: 'image' }],
    params: [
      // `cuts` (CutMark[]) and `skip` (piece numbers) are structured params written by the Cut editor
      // (components/workshop/cut/**) — no generic widget; absent = [] (lib/cut/plan.ts specFromParams).
      // Output (Cut's own rows, then the shared Output block rows)
      { id: 'combine', label: 'One picture (all kept parts together)', widget: 'toggle', section: 'Output', default: false,
        help: 'Off = one picture per piece.' },
      { id: 'fit', label: 'Size', widget: 'select', section: 'Output', default: 'trim',
        options: kit.opts(['trim', 'Trimmed to the piece'], ['in-place', 'In place (full picture size)']) },
      { id: 'background', label: 'Background', widget: 'text', section: 'Output', default: 'transparent',
        help: 'transparent, or a colour like #ffffff. JPG has no transparency: filled with white.' },
      { id: 'rest', label: 'Also the rest', widget: 'toggle', section: 'Output', default: false,
        help: 'The part outside every keep shape, as more pieces.' },
      { id: 'saveTo', label: 'Save to', widget: 'select', section: 'Output', default: 'project',
        options: kit.opts(['project', 'Project folder'], ['same', 'Same folder as the original'], ['subfolder', 'Sub-folder beside the original'], ['folder', 'Choose folder…']) },
      { id: 'subfolder', label: 'Sub-folder name', widget: 'text', section: 'Output', default: 'pieces', visibleWhen: { param: 'saveTo', in: ['subfolder'] } },
      { id: 'folder', label: 'Folder', widget: 'text', section: 'Output', placeholder: '~/Pictures/Pieces', visibleWhen: { param: 'saveTo', in: ['folder'] } },
      { id: 'nameTemplate', label: 'File name', widget: 'text', section: 'Output', default: CUT_NAME_TEMPLATE,
        help: 'Tokens: {name} (the picture) {piece} {of} {node}. Never overwrites — adds _2, _3…' },
      { id: 'format', label: 'Format', widget: 'select', section: 'Output', default: 'png',
        options: kit.opts(['png', 'PNG (transparent)'], ['webp', 'WebP (transparent)'], ['jpg', 'JPEG (no transparency)']) },
      { id: 'quality', label: 'Quality', widget: 'slider', section: 'Output', default: 92, min: 60, max: 100, step: 1,
        visibleWhen: { param: 'format', in: ['jpg'] } },
    ],
  },
});
