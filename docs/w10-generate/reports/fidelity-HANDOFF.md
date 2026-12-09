# W10 FIX lane `fidelity` — HANDOFF

Gates (after last edit): vitest full 95 files / 1567 green; tsc 421 (0 in my files). No paid call (tests: recording
fake fetch; walk: `/api/pipeline/generate` + `/api/nb3/run` fulfilled locally, rest 418). Lane tests:
`tests/lib/w10-fidelity.test.ts` (18). Screens: `artifacts/w10-generate/fidelity/01…10-*.png`.

| # | Fix | Evidence |
|---|---|---|
| 1 | `payloadOf`/negatives/lists read `promptPayload` (params fallback); empty Character card = warning, filled-not-applied Character read from params | tests "Shop pack…", "Fix a character…" (compiled starters, plan ok + runner calls); walk: Shop pack runs out of the box |
| 2 | Regions go to batch items of the annotated picture's size (layers + mask per item, `PlanItem.masked/regions`); `plan.cardNotes` "Same regions for all N" / "Regions only on item 1" / "Regions on k of N"; "pixel for pixel"/"stays exactly" only when masked | 4 tests (runner: mask on item 1 only); walk card "4 × 3 × 1 = 12 runs · ≈ $0.65 · Same regions for all 4" |
| 3 | Docs pair by file-name prefix (all Import document versions); unpaired → every run + warning + card note | test; walk prompts: SKU101↔SKU101_spec, SKU103/104 only notes.txt; card "1 document attached to all 4 runs (not matched by name)" |
| 4 | `{v}` token: stem keeps `{v}`, save-output resolves next free number on disk (wx, race → next number); plan predicts per item from the node's versions (`item.name`); starters use `_v{v}` | tests (v1→v2→v8 after a v7); walk Run all + Run first = `Pelletier_scan_restored_v1/v2.png`, preview then v3 |
| 5 | Decision: NOT real folders. `isGeneratedName` forbids `/`; `/api/workspace/scan` readdirs top level; sync/trash/`/generated/[name]` are single-segment (none mine). Prefix kept; preview says `…/Generated · saved as shop-… (folders: W11)`; Same/Sub-folder without a disk folder names like the project folder + warning | test; walk names/folder line |
| 6 | Names follow `meta.from` lineage past generic labels (Notes/vN); Annotate versions carry source name + master fields (`annotateCarry`) | test; walk Annotate version label `Pelletier_scan.png`, prompt "1) Pelletier_scan.png (the picture to change…" |
| 7 | `/api/import/picture` + `x-ars-master: 1` (Import node only): original bytes kept `imp-<sha>-<slug>-original.<ext>`, `modelUrl` = master when ≤4096 px/12 MB/upright PNG-JPEG-WebP else `-model.png|jpg` at 4096; Generate sends `modelUrl` (`modelSrc`); card "original 1560 × 2100 px · card copy 1521 × 2048", formats from master; restore starter 2K + PNG; `lossless` → lossless WebP | tests (sha equal, 3043×4096 model copy, pixel-identical lossless WebP); walk sha1 master = source `0f4152bb…`, save body `lossless: true` |
| 8 | `canvasPictureFiles`: one row per generated version (`meta.generated`) | test; walk Explorer lists v1 + v2 (also after reload) |
| 9 | Import/Generate card `<img>` objectFit contain (`WHOLE_PICTURE_TYPES`) | walk screen 05 (portrait whole) |

Files: lib/pipeline/generatePlan.ts, lib/files/outputName.ts, lib/files/saveOutput.ts ({v}, lossless — safety owns the
folder rules), pages/api/import/picture.ts, components/workshop/nodePanels/{importFlow.ts, ImportNodePanel.tsx,
AnnotatePanel.tsx}, lib/pipeline/canvasPictures.ts, components/workshop/PipelineNodeCard.tsx, lib/pipeline/blueprintBridge.ts,
tests/lib/w10-fidelity.test.ts. Requests to lane safety (done by them): cardNotes on the card, `lossless` in the save body.

Open: text outputs (.txt/.json) are not Explorer rows (canvas rows are pictures only); real sub-folders = W11; the
shot starter's `roles: { ref: 'reference' }` is keyed by blueprint key (ids change on compile → ref defaults to
subject); masters of non-PNG/JPEG/WebP formats are kept as bytes but the browser cannot show TIFF/HEIC.
