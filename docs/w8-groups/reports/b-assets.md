# Board — lane `assets` (G2)

## CLAIM
G2: deleting a group (or any nodes) removes them from the canvas only. The project folder in the Explorer keeps listing the pictures, also after a reload. Files are never deleted.
Files: lib/pipeline/canvasPictures.ts, hooks/useCanvasPictures.ts, pages/api/workspace/canvas-pictures.ts, new pages/api/workspace/canvas-pictures-record.ts, components/layout/ExplorerPanel.tsx, stores/fileStore.ts (additive: `export` on uploadImportedPicture), new tests/lib/w8-assets.test.ts.

## Root cause
- components/layout/ExplorerPanel.tsx:681 (HEAD): the open project's folder = `picturesFromNodes(liveNodes)`, meaning only what is on the canvas right now.
- lib/pipeline/canvasPictures.ts:328 (HEAD): `live.length > 0 ? live : saved`. The live canvas replaces the saved list, and "saved" is the same thing read from disk.
- pages/api/workspace/canvas-pictures.ts:64 (HEAD): saved = `picturesFromNodes(draft.nodes)`, the draft's current nodes. Nothing remembered a picture once its node was gone: delete a group → the store rewrites the draft → the pictures vanish from the folder, now and after reload.
- Real imports send `x-ars-project`, so the disk scan also lists them under `<project>/Generated`. The pictures that vanished were the ones with no owner sidecar (gen_*/nb3/expanded outputs → Library root) and data-URL pictures.

## @header confirm text: … (applied by header ✔, seen in the walk's dialog)
```ts
const confirmed = window.confirm(`Delete ${deleteTarget.label} from the canvas?\n\nIts pictures stay in this project's folder in the Explorer. Undo brings the cards back.`);
```

## READY
Design: a durable record `.ars-data/held-pictures-<projectId>.json` = `{projectId, pictures:[{key,src,name,nodeId,nodeTitle,heldAt}]}`. It holds file URLs only. Data URLs are first saved as files through POST /api/import/picture, and `key` = an O(1) fingerprint of the data URL.
- Writers: (1) the client recorder `startHeldPictureRecorder` (hooks/useCanvasPictures.ts). It is started at ExplorerPanel module scope, so it also runs while the panel is hidden, and it is HMR-safe. It subscribes to the pipeline store, debounces 500 ms, and POSTs new pictures to /api/workspace/canvas-pictures-record. (2) GET /api/workspace/canvas-pictures merges each draft's current pictures into its record, which migrates existing projects on first load.
- The record only grows. Its one way out is an Explorer delete of a kept row: the file goes to the Trash (restorable into the project folder), then `forget`.
- Explorer: `mergeProjectPictures` adds "kept" rows (`…/~kept/<key>`) for record entries no longer on the canvas. It skips files already listed anywhere in the folder (e.g. Generated). A loaded empty canvas is no longer replaced by stale saved rows. GET hides entries whose /generated file is missing (a trashed file comes back on restore).
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w8-assets.test.ts` → 18/18. Mutation check: dropping kept rows from `mergeProjectPictures` → 3 failures.
- Full suite: 76 files / 1266 pass. tsc: 423 (= baseline); no errors in my paths (the 5 ExplorerPanel TS2678 `case 'subtitle'…` errors are at HEAD).
- Browser walk (Playwright, fresh context, paid routes blocked; script /Users/macmax/.hermes/cache/scratch/w8-assets/walk3.js), artifacts/w8-groups/assets/:
  - 01-before-delete.png: group of 3 unowned pictures + 1 data-URL card; the folder lists them.
  - 02-after-group-delete.png: the group is gone; orange/teal/violet are still listed. Confirm dialog = new wording.
  - 03-after-reload.png: still listed; HEAD on the 3 files = 200.
  - 04-explorer-delete-kept.png: deleting the teal kept row → toast; file 404 in /generated and present in the Trash (folderPath = project folder); record drops it; still gone after reload.
  - Verdict: pass. Rows show thumbnails. Extra rows in 01/02 were left over from my earlier walk's session (in-memory); they are gone after reload.

## Open items
- Multi-select Explorer delete skips kept rows (single-row delete works): display rows are not in the fileStore, so `findNodeByPath` can't resolve them.
- Kept rows look the same as canvas rows (no "not on canvas" hint).
- In-session only: a kept row whose file was trashed elsewhere shows a broken thumbnail until reload (GET filters it).
- GET created `held-pictures-*.json` for the 7 other existing drafts (this is the intended migration). `proj-8b929f85…` is probably the header sandbox: delete its record together with its draft.
- Pre-existing, not mine: the history badge (bottom-left) overlaps Explorer rows; the viewer tiles at the top of the canvas overlap the group header in 01.
