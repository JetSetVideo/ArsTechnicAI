# W8 judge `j-critic`: adversarial QA and data-safety review

Commit `1aa7b1f` on :3010. Browser: Playwright MCP, a fresh 1440×900 context for each walk, paid routes answered with 418.
Test pictures: `public/generated/W8CRIT_{1..4}.png`, copies of `gen_detailed-character-portrait-po_*` and UNOWNED (no `x-ars-project`), so the disk scan cannot hide a G2 failure.
Scene: `Outer{ Sub{crit1, crit2}, crit3 }`, `Solo{crit4}`, and an outside `Camera Angle` card wired from crit1, so the wire crosses two borders.
Scripts: `~/.hermes/cache/scratch/w8-critic/walk{1,2,3,4}.js`. I edited no source code.
Gate: `vitest tests/lib/w8-{assets,header,ports}.test.ts` gives 3 files, 55 passed.

## Verdict table

| # | Check | Result | Evidence / exact repro |
|---|-------|--------|------------------------|
| 1 | **G2** Delete the group (toolbar Delete): the cards leave the canvas, and the pictures stay in the project folder | **PASS** | walk2 `g2_variants`. Before and after the delete, the folder rows were `W8 judge critic sandbox, W8CRIT_1..4.png`. The record held `/generated/W8CRIT_1..4.png`. Screenshots: critic-17, critic-11 |
| 2 | **G2** The pictures are still listed after a reload | **PASS** | `projectRowsAfterReload` = W8CRIT_1..4 (critic-18, critic-12). `HEAD /generated/W8CRIT_n.png` returned 200 ×4 |
| 3 | **G2** Files are never deleted by a canvas delete | **PASS** | All 4 files returned 200 after the Sub, Outer, folded-Outer and Solo deletes. `removeNodes` contains no file I/O. Only the Explorer delete of a kept row touches files, and it moves them to Trash: `.ars-data/trash/<id>/W8CRIT_4.png` was intact and restorable |
| 4 | **G2** The confirm text says so | **PASS (partial)** | "Delete Outer from the canvas?\n\nIts pictures stay in this project's folder in the Explorer. Undo brings the cards back." Cancel deleted nothing (5 nodes stayed). **A one-card group (Solo) gets no confirm at all** (`ids.length > 1` gate) |
| 5 | Delete a group that contains a subgroup | **PASS** | Outer was deleted: crit1-3 and the crossing edge were removed, 0 plates for Outer/Sub, 0 port widgets. Undo (⌘Z) restored chains `[Sub,[Outer]]×2, [Outer,[]]` and the edge (walk1 `g2_outer`/`g2_undo_outer`). Deleting only Sub removed crit1-2 and kept Outer with crit3 (critic-10). Deleting a folded Outer removed its hidden members too, and undo brought it back folded |
| 6 | Undo fold | **PASS** | Fold pill: undoDepth 1→2. ⌘Z: 2→1, `collapsed=false` (critic-02) |
| 7 | Undo fit (corner double-click) | **PASS** | SE drag loosened Outer to 819×671. NW corner double-click fitted it to 656×622 in **one** step (depth 2→3). ⌘Z restored 819×671 (walk2 `fit`, critic-14) |
| 8 | Undo port toggle | **PASS** | "Show each port of Outer (1 output)" set portsOpen=true (depth +1) and the label changed to "Bundle the ports of Outer". ⌘Z gave portsOpen=false (critic-04) |
| 9 | **Redo** of fold / fit / ports / delete | **FAIL** | The store has no `redo` (`typeof getState().redo === 'undefined'`). ⇧⌘Z and Ctrl+Y change nothing, and the toolbar has no Redo button. Undo history cannot be stepped forward |
| 10 | Reload keeps fold / ports / layout | **PASS** | Sub folded, Outer portsOpen, Outer layout=row. Waited 4.5 s, reloaded: the full per-node snapshot (positions, frames, flags) was identical, `same:true` (critic-08 / critic-09) |
| 11 | Keyboard path to the group tools | **PASS** | From a blank canvas, 2 Tabs reach the Outer header. Enter puts focus on "Rename Outer". → cycles Free, Row, Column, Grid, Fit, Fold, Select cards, Ungroup, Delete, and wraps. Esc closes the tools and returns focus to the header (2 px solid outline) (critic-05) |
| 12 | Delete **key** on a selected or focused group | **FAIL** | The tooltip reads "Delete the group from the canvas (Delete)", but Delete and Backspace do nothing (nodes 5→5). The canvas has no handler anywhere (`grep "'Delete'" components/workshop` → none outside LayerTree, camera, lightroom) |
| 13 | Zoom 50 % | **PASS** | Tools centred on the header (Δ 0 px), 10 controls, min 26 px, 0 overlaps, no floating SelectionBar (critic-06) |
| 14 | Zoom 200 % | **PASS** | Toolbar 448×37, buttons 30–32 px, 0 overlaps, 0 off-canvas. With the header half off-screen, the tools slide into view at x=272 (critic-07, critic-20). At 25 % they stay at 390×32 screen px |
| 15 | G4 fold button hit area ≥ 28 px | **FAIL** | The pill is 42×20 px at 70 %. Its `::before` hit pad (inset −6 px) never wins hit-testing: `elementFromPoint` at 4 px above, below, left or right returns the canvas or header, never the pill (walk3 `foldPillHit`) |
| 16 | Folded deck and badge | **PASS (cosmetic issue)** | Badge "2" (Sub + crit3), header "3 cards", 2 deck tiles. **The badge (582..597, 173..188) overlaps the Outer out-port widget (595..623, 169..197)** (critic-15) |
| 17 | Explorer delete of a kept row | **PASS with data-safety defects** | Confirm "Move "W8CRIT_4.png" to the Trash? It leaves this project's folder…" → the file went to `.ars-data/trash`, record entry dropped, `HEAD` 404. See defects D1–D3 (critic-19, critic-21) |

## Ranked defects

| Rank | Sev | Defect | Repro | Fix suggestion |
|------|-----|--------|-------|----------------|
| D1 | **High (data safety)** | A kept-row delete in ONE project trashes the **shared global file**. It disappears from the Library, from every other project's folder (`present()` filters missing files) and from any canvas in another project that still uses it. The confirm says only "It leaves this project's folder" | Put the same `/generated/X.png` in projects A and B (here W8CRIT_* was in the records of 3 sandbox projects). Delete the canvas card in A, then Explorer → A → X → Actions → Delete. The file goes to Trash and B's card and folder lose it | Make the project-folder delete **forget only** (drop the record entry, keep the file). Offer "Move file to Trash" as a separate, explicit action, and only when no other draft or record references the file (`canvas-pictures` already scans every draft) |
| D2 | Medium | Restoring from Trash does **not** bring the picture back into the project folder. `forgetHeld` already dropped the record entry, so the file returns to disk/Library only. The toast "restore from History → Trash" implies a full undo | Kept-row delete W8CRIT_4, then `POST /api/trash {action:'restore'}`. The file is back, but `GET canvas-pictures-record?projectId=…` lacks W8CRIT_4, and so does `held` in `/api/workspace/canvas-pictures` | Keep the record entry, or store the projectId/key in the trash `record.json` and re-`recordHeld` on restore. Alternatively, mark the entry `trashed:true` instead of forgetting it |
| D3 | Medium | No redo anywhere (store, keys, toolbar). Undoing a group delete by mistake cannot be reversed except by redoing the work | ⌘Z after any fold/fit/delete, then ⇧⌘Z: nothing happens | Add a redo stack beside `undoStack` (clear on new edits) and bind `mod+shift+z` / `ctrl+y` in useProjectLifecycle. At least do not advertise one |
| D4 | Medium | The Delete key is advertised ("Delete the group from the canvas (Delete)") but is not wired | Select or focus the Outer header and press Delete or Backspace: nothing happens | Add a canvas keydown handler: Delete/Backspace → `sel.deleteSelection()`. Ignore inputs, `[data-layer-tree]` and contentEditable. Keep the confirm. Or remove "(Delete)" from the title |
| D5 | Low-Med | Deleting a one-card group skips the confirm, so the G2 reassurance text is never shown for it | Select `Solo` (1 card) → toolbar Delete: removed with no dialog | Always confirm a group delete (the gate should be "is a group or >1 id"), or show an undo toast carrying the same wording |
| D6 | Low | The fold pill is 42×20 px and its hit pad does not hit-test, which misses the G4 "≥ 28 px hit area" criterion | walk3 `foldPillHit`: all 4 probes 4 px outside the pill miss it | Give the button itself `min-height: 28px` (padding), or set `overflow: visible` on the header/plate around the `::before` pad and lift it with `z-index`. Verify with `elementFromPoint` |
| D7 | Low | The folded badge overlaps the out-port widget on the right border | Fold Outer (one crossing wire) → badge 582..597 / widget 595..623 | Place the badge top-right inside the header or offset it by the widget lane width when the group has out-ports |
| D8 | Low | Stale Library row: after a kept-row trash, `Library/W8CRIT_4.png` is still listed in-session while the file returns 404 | critic-19 | Dispatch the same removal to the disk-scan rows on `TRASH_CHANGED`, or refetch the Library |
| D9 | Low | The kept-row Actions menu offers **Rename**, which has no effect: kept rows are not in the fileStore, so `renameNode` returns false silently | Explorer → project → W8CRIT_n → Actions → Rename | Hide Rename on `KEPT_FILE_SEGMENT` rows (as for canvas rows in `handleStartRename`) |
| D10 | Low (design) | `GET /api/workspace/canvas-pictures` writes to disk: it creates or extends `held-pictures-*.json` for every draft. The record only grows (cap 5000), and the only way out is trashing the file (D1) | Any dashboard load | Move the migration into an explicit POST or a one-time job. Add a "Remove from folder (keep file)" action |
| D11 | Low (pre-existing, seen) | The screen-fixed viewer tiles (crit 1–4) cover the top of the canvas and group headers at some pans. The history badge overlaps Explorer rows. "+N nodes · 1 link" overlaps "+ Add scene" bottom-right | critic-01, critic-07, critic-19 | Backlog |

## Code spot-checks (risky paths in `git show 1aa7b1f`)
- `pages/api/workspace/canvas-pictures-record.ts`: per-project serialised queue, tmp+rename atomic write, `isSafeId` and `resolveInside` on the id, 1 MB body cap, sanitised entries. OK. GET with a bad id returns 400.
- `ExplorerPanel.handleDelete` kept branch: the trash target path is `folder/name`, and the file is resolved from `asset.thumbnail` (`/generated/<file>`), so the right file is trashed. However, no check is made for other projects' references (D1). A multi-select delete filters kept rows out, so it is a silent no-op for them (the assets board already notes this).
- `useCanvasSelection.deleteSelection`: the confirm is gated on `ids.length > 1` (D5). Deleting a group uses `groupMembers` (all nested members), as intended.
- `stores/pipelineStore.ts`: `clusterPortsOpen` was added to `nodeEdited`, which explains why the port toggle is an undo step (verified).

## Cleanup
- Deleted `public/generated/W8CRIT_{1..4}.png`. The W8CRIT_4 trash entry was consumed by the restore test.
- Removed the 3 sandbox drafts and their `held-pictures-proj-{e76147be,81dbba81,4b0a0ef3}*.json` records. Each fresh browser context minted a new "W8 judge critic sandbox", as the skill note on U10 warns.
- `grep -r W8CRIT .ars-data` (excluding logs) finds nothing.
