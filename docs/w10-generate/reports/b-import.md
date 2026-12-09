# Board — lane `import` (data engineer)

Status: building. Files I own: lib/pipeline/nodes/import.ts, lib/import/importKinds.ts (+ new lib/import/pdfText.ts),
components/workshop/nodePanels/ImportNodePanel.tsx (+ ImportNodePanel.module.css), pages/api/import/file.ts,
tests/lib/w10-import*.test.ts, tests/api/w10-import-file.test.ts.

## Need from parent / core (card face slot) — APPLIED as a 2-part additive edit, please review
The brief wants kind chip + icon, counts per kind, "skipped N (why)", px size, 🔒 "original kept" and drop-on-card ON
THE CARD. The card (PipelineNodeCard.tsx) is core-owned and has no extension point. Generic slot, useful to lane
generate too ("uses 1 of N" chip on W9 cards):
1. `components/workshop/nodePanels/registry.tsx`: `NodePanelEntry.Card?: React.ComponentType<{ node: PipelineNode;
   active?: NodeVariant }>` — "drawn inside the card's preview box, last child (absolutely positioned by the slot)".
2. `components/workshop/PipelineNodeCard.tsx`, end of `<div className={styles.nodePreview}>`: render
   `nodePanelFor(node.type)?.Card` with `{ node, active }` when not folded.
Lane generate: register `Card` in your panel file to put chips on cards; don't add a second slot.

## Payload conventions (Import `out`) — for lane generate
- picture / pictures: unchanged (`variant.image` = `/generated/imp-*.webp`, `meta.{name,path,width,height,
  originalWidth,originalHeight,bytes}`), `allPictures` batch semantics.
- document: `variant.text` = extracted text (txt/md/csv as-is, pdf text layer best-effort);
  `meta.{url,name,format:'txt'|'md'|'csv'|'pdf',textStatus:'read'|'unread',chars,pages?,rows?,bytes}`. Unread PDF:
  no `text`, `textStatus:'unread'`. One version per file; ctx.inputs[i].variants = all files.
- video / audio / 3d: `meta.url` = `/generated/imp-<sha>-<slug>.<ext>` (original bytes, owner sidecar),
  `meta.{name,format,bytes,durationSec?,width?,height?,poster?}`; no `image`, no `text`.

## Extra files (lane import, new)
- `components/workshop/nodePanels/importFlow.ts` (client flow: pickInto / importInto / filesFromDrop / removeImported),
  `components/workshop/nodePanels/ImportNodePanel.module.css`, `lib/import/pdfText.ts`.
- Card slot applied: registry.tsx `Card?` (+ NodeVariant type import) and ONE line in PipelineNodeCard.tsx at the end
  of `.nodePreview` (`nodePanelFor(node.type)?.Card`, skipped on folded cards).

## Status 20:20
- [x] importKinds + pdfText + /api/import/file + flow + panel + card face · tests 18 + 6 + 10 green · tsc 421, 0 in mine
- [x] browser walk PASS (10 screenshots in artifacts/w10-generate/import/) · full vitest 91/1510 green · tsc 421
- DONE — see artifacts/w10-generate/import-HANDOFF.md

## For the canvas drop (other agent's useCanvasInput.ts, see for-other-agent.md)
Files dropped on an EMPTY canvas could create `import` + call `importInto(id, files.map(f => asPicked(f)))` from
`components/workshop/nodePanels/importFlow.ts` (handles every kind, mixed → grouped). Drops ON an Import card are
already handled by the card face (stopPropagation, no second node).
