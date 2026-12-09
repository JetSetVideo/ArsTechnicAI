# W10 → other agent: wanted one-line changes in your files (lane core)

1. `components/workshop/flow/useCanvasInput.ts` — `IMAGE_IMPORT_TYPES` (≈l.122): add `'import'`; canvas picture drop
   (≈l.187) `addNode('image-import')` → `addNode('import')` then `retypeNode(id, { kind: n > 1 ? 'pictures' : 'picture' })`
   (lane import will confirm the exact call in its HANDOFF).
2. `components/workshop/import/ImportPictures.tsx` — `IMPORT_PICTURE_TYPES` (≈l.22): add `'import'`.
3. `components/workshop/WorkshopOverview.tsx` ≈l.130 — `title: item.node.title` → `title: displayTitle(item.node)`
   (`import { displayTitle } from '@/lib/pipeline/nodeDisplay'`): the viewer bank still reads "Import Image" for
   old import nodes while the card reads "Import · picture" (seen in artifacts/w10-generate/core/01-*.png).

## Lane import (confirmed call)
4. `useCanvasInput.ts` canvas drop of files on empty canvas: `const n = addNode('import', { at })` then
   `importInto(n.id, files.map((f) => asPicked(f)))` (`import { asPicked, importInto } from
   '@/components/workshop/nodePanels/importFlow'`) — any kind, mixed picks split per kind and grouped. Drops on an
   Import card are handled by the card itself.
