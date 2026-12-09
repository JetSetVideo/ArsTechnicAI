# HANDOFF — lane `assets` — W8 FIX (j-critic D1, D2, D8, D9, D10) — DONE

Base: HEAD 1aa7b1f. Previous G2 handoff summary: durable record `.ars-data/held-pictures-<id>.json`; kept rows in the project folder.

## Fixes
| # | Defect | Fix | Evidence |
|---|--------|-----|----------|
| D1 | Kept-row delete trashed the shared global file | Kept-row menu = **Rename · Remove from this project's folder** (forget the record entry only; the file stays). **Move the file to the Trash** is a separate button, shown only when `heldPictureUsage` finds no other project record, no canvas (saved drafts + the live canvas, which overrides its own stale draft) and no Explorer/Library row; it is checked again right before the move | walk: W8FIX_1 (also in another record + Library) → menu shows Rename + Remove only (03); Remove → confirm "…The file stays on disk", `HEAD` 200, other record still lists it (05). W8FIX_3 (unused) → Trash button shown (06) → 404, row hidden (07) |
| D2 | Restore did not bring project entries back | Trash no longer forgets entries: `POST /api/trash` marks every record entry for the file `trashedId` (all projects), restore unmarks it (and follows a rename-on-restore), purge drops it. GET flags missing/trashed entries `gone` (hidden) instead of dropping them; the hook refetches on `ars:trash-changed` | walk: after restore W8FIX_3 is back as a kept row, `trashedId` cleared, `HEAD` 200 (08); Library trash of W8FIX_2 hid the kept "Hero shot" row, restore brought it back (10, 11) |
| D8 | Stale Library row after a trash | After an Explorer trash, every other file-store row listing the same `/generated` file is removed (`filesListingPicture`) and kept rows are hidden at once (`markHeldPictureGone`) | walk D8: before `[Library W8FIX_2, Hero shot (kept)]` → after both gone, file 404 (10) |
| D9 | Rename on kept rows did nothing | Rename relabels the record entry (`POST canvas-pictures-record {action:'rename'}`), optimistic in-session | walk: Rename → "Hero shot"; record `name:"Hero shot"`, src unchanged (04) |
| D10 | GET canvas-pictures wrote records | GET is read-only: record + (only for projects without a record yet) the draft's pictures merged in memory. Explicit `POST /api/workspace/canvas-pictures {action:'seed'}` writes. The recorder now collects pictures at every store change, so a picture deleted inside the 500 ms debounce is still recorded | live: GET on :3010 left all 114 `.ars-data` files and every record mtime unchanged; test asserts the dir listing is unchanged and `seed` writes |
| hint | — | Kept rows: `data-kept`, name italic at 0.6 opacity, thumb 0.5, tooltip "<name> — not on the canvas any more; kept in this project's folder", sr-only "(not on the canvas)" | 02, 03, 06 |

## Files
- `lib/pipeline/canvasPictures.ts`: HeldPicture `trashedId?`/`gone?`; `renameHeld`, `generatedFileName`, `markHeldTrashed`, `restoreHeldFromTrash`, `dropHeldTrashed`, `pictureUsage`, `pictureUsageIsFree`, `filesListingPicture`; `keptPictures` skips gone/trashed; `PictureNode` exported.
- `pages/api/workspace/canvas-pictures-record.ts`: `rename` action, `GET ?usage=`, `usageOf`, `updateEveryRecord`, `mark/restore/dropTrashedEverywhere`.
- `pages/api/workspace/canvas-pictures.ts`: read-only GET, `withPresence`, POST `seed`.
- `pages/api/trash/index.ts`: record hooks on trash/restore/purge (failures logged, never fail the trash op). `lib/storage/trash.ts`, `trashClient.ts`, `stores/fileStore.ts`: unchanged.
- `hooks/useCanvasPictures.ts`: `renameHeldPicture`, `markHeldPictureGone`, `heldPictureUsage`, TRASH_CHANGED refetch, refetch-after-in-flight, recorder collects per change.
- `components/layout/ExplorerPanel.tsx`: kept-row menu, hint, rename, guarded trash, D8 cleanup.
- `tests/lib/w8-assets-fix.test.ts` (new, 19 tests).

## Gates
- `vitest tests/lib/{w8-assets-fix,w8-assets,trash}.test.ts`: 42 passed. 5/5 mutations caught (GET write, keptPictures filter, restore hook, own-record exclusion, per-change collect).
- Full suite: 81 files, 1325 passed, 18 skipped. tsc: 423 (baseline).

## Walk
Playwright MCP, fresh 1440×900 context, paid routes 418. Scripts: `artifacts/w8-groups/assets-fix/walk.js`, `walk-d8.js`. Screenshots 01–11 in `artifacts/w8-groups/assets-fix/`. Restores used `POST /api/trash` + `ars:trash-changed` (the History → Trash section was not visible in that layout).
Cleaned: W8FIX_1..3 + sidecar, sandbox draft, `held-pictures-{proj-32e82254…, w8fix-other-project}`; 0 W8FIX trash entries.

## Open / observed (not my files)
- Deleting EVERY node and reloading brings them back: `pages/api/workspace/save.ts` refuses an empty save over a draft with nodes (deliberate guard), so the disk draft stays stale. Kept rows are unaffected (the record is authoritative once it exists), but the canvas returns.
- The History badge overlaps Explorer rows near the bottom (j-critic D11, pre-existing).
- A Trash restore through the API does not re-add the Library row; the UI `restoreFromTrash` does (it re-lists into the original folder).
