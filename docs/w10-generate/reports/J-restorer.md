# W10 judge — user `restorer` (Claire, 58, family historian)

**Walk setup:**
- Date: 2026-12-09.
- Server: :3010, W10 build (3564ba6 + other agents' uncommitted edits).
- Browser: Playwright MCP, own fresh context, 1440×900. I used the mouse throughout. The store was read only to collect evidence.
- Sandbox: "W10 judge restorer sandbox" (proj-dc6e0f1c…).

**No spend:**
- The context fulfilled `/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)` locally.
- `/api/nb3/run` returned a fake result, `/generated/nb3-judgerestorer-fake-edit-0.png`: a 312×420 grey copy of the portrait with a red band.
- Any other paid route returned 418.
- So the real save path ran: `/api/pipeline/save-output` wrote real files.
- Paid calls that left the page: 2, both to `/api/nb3/run`, both fulfilled locally. Google received nothing.

Screenshots: `artifacts/w10-generate/J/restorer-01…22-*.png`, each judged with vision.

**Cleanup (done):**
- Removed the sandbox draft and the held-pictures record.
- Removed the 4 files my run wrote in `public/generated`, with their 4 owner sidecars: `Notes_restored_1.webp`, `Notes_restored_1_2.webp`, `imp-406673665afbe22e-Pelletier_scan_1200dpi.webp`, `imp-8e9df291dbdb0b2d-imp-9692…Pelletier.webp`.
- Removed the fake `nb3-judgerestorer-*` file and closed the context.
- No workflows were saved.
- The original portrait's sha1 is unchanged: `9dd397bb…`.

## What I did (Claire's walk)
1. **Finding the starter.** I typed *restore*, *old photo* and *scratch* into Workflows. Each found **Restore an old photo** ("Scratches, dust and fading out; faces and the era kept", "the original file is never changed") (03). *film* found nothing.
2. **Inserting it.** One click built a plate, RESTORE AN OLD PHOTO: Import → Annotate → Generate (Nano Banana 3), already wired (04).
3. **Import.** I clicked *Files…* on the card and picked the portrait. It imported in one step, so the stuck "Import 1 picture" button from the first walk is fixed. The card is titled with the file name and shows `Picture · 1 WEBP · 156 × 210 px · 🔒 original kept` (05).
4. **Annotate.** I opened the large editor by mouse (07–09) and drew three regions:
   - Box 1 on the face: **Keep exactly**, "His face, eyes and expression – do not change anything here."
   - Box 2 on the shoulder: Change, "Remove the white crease and the long scratch…".
   - Brush 3 on the top-left edge: Change, "Dust specks and silvering at the edge."
   - The card lists the 3 notes. The store has 3 mask layers: keep = exclude, change = include (10).
5. **Generate panel (12–14).**
   - It reads my regions back in words, e.g. "Region 1 (19–80% across, 15–66% down): keep exactly as it is, pixel for pixel."
   - It adds "Everything outside the numbered regions stays exactly as it is."
   - Model: "Nano Banana 3 · editing (needs a picture)".
   - The card shows `1 × 1 × 1 = 1 run · ≈ $0.05`. The buttons read `Run first item · ≈ $0.05` and `Run all · 1 run · ≈ $0.05`, and it asks before spending more than $1.
   - *Show exact prompt* shows the full prompt plus the attached picture, with: "Sent to Nano Banana 3 with a hard mask from the change regions (outside stays pixel-identical)."
6. **Run all (15).** I captured what was sent:
   - Base 512×690, plus a PNG mask of the same size, 20.2 % white.
   - Mask samples: face centre = 0 (protected), shoulder box = 255, brush start = 255, an unmarked area = 0.
   - The mask is exactly what I marked.
   - File saved: `public/generated/Notes_restored_1.webp`, with an owner sidecar for my project.
   - Info tab: "Made from Annotate v1"; model `gemini-3-pro-image-preview` (16).
7. **Run first item again.** It saved `Notes_restored_1_2.webp` and did not overwrite the first file.
8. **Explorer (18, 19, 21).** The project folder lists only `Notes_restored_1_2.webp` (and the import). My first restoration is not listed anywhere, even after a reload, although it is on disk, in the held record and in `/api/workspace/canvas-pictures`.
9. **Stabilize with no input (20).** It shows "Plan only — no video processed. Wire an input first — this node only writes a plan." in red, status `error`, 0 versions. That is honest.
10. **A real-size scan (22).** I imported a 3120 × 4200 PNG ("1200 dpi"):
    - The card says `1 PNG · 3120 × 4200 px · original kept`, and the inspector says `PNG · 3120 × 4200 px · 81 KB`.
    - The picture the app holds and sends to Generate is `imp-…-Pelletier_scan_1200dpi.webp` at **1521 × 2048** (the 81 KB is that copy; the PNG was 3.2 MB).
    - Generate's default Size is **1K** and its default format is **WebP** (sharp q92, lossy).

## Top-10 requirements (from users/restorer.md) — verdicts
| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Original never modified; full-res master kept, 🔒 badge, new files with lineage, no silent downscale | **PARTLY** | Source sha1 unchanged; 🔒 "original kept" on the card (05, 22); new files; "Made from" lineage (16). **But** a 3120×4200 scan becomes a 1521×2048 WebP that is the only thing restored. The card shows the ORIGINAL px, so the downscale stays hidden. The output defaults to 1K WebP (22, 13). The only warning is the inspector's grey line "WebP, up to 2048 px". |
| 2 | Price before every paid run, × batch, spend cap | **MET** (photo) | Card `1 × 1 × 1 = 1 run · ≈ $0.05`; both Run buttons priced; "Ask before spending more than ($) 1" (12, 13). Frames/video n/a (W11). |
| 3 | No fake "done"; plan-only nodes say so and refuse with no input | **MET** | Stabilize: "Remove shake · plan only" in Add node and on the card. Apply with no input → red "Plan only — no video processed…", status error, 0 versions (20). |
| 4 | Repair only where I marked: repair/protect regions, protected face, check outside unchanged | **PARTLY** | Change / Keep exactly / Move regions, box/lasso/brush. A hard mask was built and checked from the sent PNG (face 0, marks 255, rest 0). **Missing:** faces are not protected by default (I boxed the face myself), no auto-detected damage, and nothing checks after the run that the outside is pixel-identical. The panel promises it but the app never checks (no paste-back in `lib/nb3/server.ts`, `saveOutput.ts`). |
| 5 | Before/after Compare (slider, 100 %) | **NOT MET** (W11) | No compare anywhere. Worse, the Generate card crops the portrait result to a band across the eyes (17), so I can't even eyeball it. |
| 6 | Real video path | **NOT MET** (W11, honestly labelled) | Motion nodes are "plan only" (20). |
| 7 | Findable in my words; "Restore an old photo" starter | **PARTLY** (mostly met) | Workflows: restore / old photo / scratch → the starter (03). Add node: restore → Annotate, Generate, Upscale, Restyle; old photo, scratch, faded hit too (02). **Misses:** dust, repair, 8 mm, compare and colourise give nothing in Add node; film gives nothing in Workflows. The starter thumbnail is a modern young woman, not an old photo. |
| 8 | Faithful colour restore separate from grading; colourise labelled as interpretation | **NOT MET** (colourise is W11) | No faithful colour node. Fading is only words in the AI instruction ("bring back faded contrast and tone"). |
| 9 | `{original}_restored_v{n}` beside the original, archive formats, provenance, batch total | **PARTLY** | Template `{name}_restored_{n}`, project folder, never overwrite (`_2`), live preview: all good. **But:** the name came out **`Notes_restored_1.webp`** (13, 15); formats are WebP/PNG/JPEG only, default lossy WebP, no TIFF/16-bit; no provenance sidecar (only owner json); the Explorer hides earlier saved versions (21). |
| 10 | Plain language, honest model labels, title = my file name, print size | **PARTLY** | Card title = file name ✓; "Nano Banana 3 · editing" in plain words; region lines readable; exact prompt shown. **But:** "Notes" leaks into the file name and into the prompt ("1) Notes (the picture to change)"); no dpi/print size; the inspector mixes the original's px with the copy's bytes ("3120 × 4200 px · 81 KB"). |

Totals: MET 2 · PARTLY 5 · NOT MET 3 (all 3 are W11 scope by the brief). Against my first walk:
- price and no-fake-done went from fail to pass;
- masked repair, starter search and naming went from fail to partly.

## Defects blocking me (ranked)
1. **The restore runs on a ≤2048 px lossy copy and saves 1K lossy WebP, while the card shows the original's size.**
   - Repro: import a 3120×4200 PNG into Import. The card reads `3120 × 4200 px · original kept`, but `variants[0].image` is a 1521×2048 `.webp` (meta.width 1521). Generate defaults to Size 1K and Format WebP (q92).
   - Fix:
     - `pages/api/import/picture.ts` + `components/workshop/nodePanels/ImportNodePanel.tsx`: keep the original bytes as the master (as `/api/import/file` already does). Show "working copy 1521×2048 · original 3120×4200". Report the bytes of the right file.
     - `lib/pipeline/blueprintBridge.ts` `bp-restore-old-photo`: default `imageSize: '2K'` or `'4K'` and `format: 'png'`.
     - `lib/files/saveOutput.ts`: lossless WebP when the source was lossless.
2. **The output is named after the Annotate node ("Notes"), not my photo.**
   - Repro: run the starter; the preview and the file are `Notes_restored_1.webp`, and the prompt says "1) Notes (the picture to change)".
   - Cause: `components/workshop/nodePanels/AnnotatePanel.tsx:53` adds the variant `label: 'Notes'` without `meta.name`, and `lib/pipeline/generatePlan.ts:263` `pictureName` then uses that label.
   - Fix: copy the source's `meta.name`/label into the Annotate variant's `meta.name`, or let `pictureName` follow `meta.from` back to the Import.
3. **Earlier saved restorations disappear from the project folder.**
   - Repro: Run all, then Run first item. Both files are on disk, in `held-pictures-<id>.json` and in `/api/workspace/canvas-pictures`, but Explorer › Projects › sandbox lists only `Notes_restored_1_2.webp`. This holds even after a reload and with the "restored" filter.
   - Cause: `lib/pipeline/canvasPictures.ts` `canvasPictureFiles` → `groupedCanvasAssets` makes one row per node.
   - Fix: list each saved Generate output (version with `meta.generated`/`outputPath`) as its own file row, or make the node row expandable.
4. **No way to judge the result: no compare, and the cards crop portraits.**
   - Repro: after the run, the Generate card face shows a band across the eyes (17). The Import card crops the same way (05).
   - Fix: in `components/workshop/PipelineNodeCard.tsx`, use `object-fit: contain` on `.nodePreview` for portrait pictures (or give Generate a `Card` slot like Annotate, which draws the whole picture). The W11 Compare node or viewer slider (original ⇄ result) is still the real fix.
5. **"Outside stays pixel-identical" is promised but never checked, and faces are not protected by default.**
   - Repro: the panel and the exact prompt promise pixel-identical output outside the regions, but nothing composites the original outside the mask or measures changes (`lib/nb3/server.ts`, `lib/files/saveOutput.ts`). The starter's Annotate defaults to `defaultKind: 'change'` with no face protection.
   - Fix: in `lib/pipeline/runners/generate.ts` / `save-output`, paste the original back outside the mask (sharp composite with the mask), or compute and store "% changed outside mask" on the version and show it. Also seed the starter with a "Keep exactly · faces" hint, or auto-detect faces into a keep region (`lib/pipeline/blueprintBridge.ts`, `AnnotatePanel.tsx`).

Minor:
- *Fit whole pipeline* leaves the Generate card under the open inspector (12).
- Add node: Stabilize lands over the starter plate (20).
- Add-node search has no synonyms for dust, repair, compare or colourise (`lib/pipeline` search synonyms).
- The starter thumbnail isn't an old photo (`public/workflow-cards/repair-portrait.jpg`).
- The Generate panel showed no "add your Google key" blocker in a context with no key. Not checked further: the paid route was fulfilled locally.
