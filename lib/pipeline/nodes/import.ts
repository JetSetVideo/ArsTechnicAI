// Import node ('import') — W10. OWNER: lane `import` (fills params/help/detection); ports + type are FINAL (lane core).
// ONE node for every file kind; replaces the 6 old import nodes in Add node + the link wheel (they stay loadable,
// `legacy: true`, shown "Import · <kind>" by lib/pipeline/nodeDisplay.ts).
// Contract: artifacts/w10-generate/CONTRACT.md §Import. Output port id `out` NEVER changes; its type follows
// `params.kind` (nodePorts). Change the kind with `usePipelineStore.getState().retypeNode(id, { kind })`
// (or setParam(id, 'kind', …), which routes there): wires that no longer fit are dropped with a toast.
//
// Lane import (W10): files arrive through the panel / card face (components/workshop/nodePanels/importFlow.ts);
// detection rules live in lib/import/importKinds.ts. Version payloads per kind:
//   picture(s)  variant.image = /generated/imp-*.webp copy (meta name/path/width/height/originalWidth/Height)
//   document    variant.text = extracted text (txt/md/csv as-is, pdf text layer best-effort, else meta.textStatus
//               'unread' and no text); meta.url = original file copy, meta.format/chars/pages/rows
//   video/audio/3d  meta.url = original file copy (/api/import/file), meta.format/bytes/durationSec/width/height/poster
// Params set by the panel (not form fields): `skipped` [{name, reason}], `pick` {kind: count} for a mixed pick,
// `autoTitle` (the title it gave itself; a user rename wins).
import type { PipelinePortType } from '@/types/pipeline';
import type { NodeDefBuilder } from './kit';
import type { ImportKind } from '@/lib/pipeline/nodeDisplay';

/** Import kind → output port type (FINAL). 'pictures' keeps the folder-batch semantics (RunContext.allPictures). */
export const IMPORT_KIND_PORT: Readonly<Record<ImportKind, PipelinePortType>> = {
  picture: 'image',
  pictures: 'image-set',
  video: 'video',
  audio: 'audio',
  document: 'text',
  '3d': '3d',
};

export const importNodeDefs: NodeDefBuilder = (kit) => ({
  import: {
    type: 'import', stage: 'visual',
    title: 'Import', subtitle: 'Pictures, video, audio, documents or 3D — files or a folder', icon: 'upload',
    execution: 'import',
    tags: ['import', 'file', 'files', 'folder', 'upload', 'drop', 'picture', 'photo', 'image', 'video', 'audio',
      'document', 'text', 'pdf', 'csv', 'markdown', '3d', 'model', 'batch'],
    inputs: [],
    outputs: [{
      id: 'out', label: 'File', type: 'data',
      typeFrom: {
        param: 'kind',
        map: { ...IMPORT_KIND_PORT },
        fallback: 'data',
        labels: { picture: 'Picture', pictures: 'Pictures', video: 'Video', audio: 'Audio', document: 'Text', '3d': '3D model' },
      },
    }],
    params: [
      // Set by the panel from what was imported; drives the output type. Empty = nothing imported yet ('data').
      // The panel replaces the generic form (replaceForm): kind is never typed by hand, it follows the files.
      { id: 'kind', label: 'Kind', widget: 'select', section: 'Source',
        options: kit.opts(['picture', 'Picture'], ['pictures', 'Pictures (set)'], ['video', 'Video'], ['audio', 'Audio'],
          ['document', 'Document'], ['3d', '3D model']) },
      { id: 'note', label: 'Why these?', widget: 'textarea', section: 'Source', promptable: true,
        placeholder: 'What to borrow: light, texture, framing…' },
    ],
  },
});
