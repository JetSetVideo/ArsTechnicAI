# W10 lane `import` — HANDOFF

## Built (BRIEF item 1)
- ONE `import` node: Files… / Folder… on the card AND in the inspector, drop files or folders on the card (walks
  sub-folders), mixed kinds OK. Detection (`lib/import/importKinds.ts`): picture / video / audio / document
  (txt, md, csv, pdf) / 3D (obj glb gltf stl fbx ply usdz 3mf); skipped with a reason: hidden file/folder, empty,
  `.xyz not supported` (a known-unsupported extension never falls back to its mime: .psd was failing at upload),
  too large, upload failed, node full (300).
- A mixed pick = one Import per kind; kinds other than the card's own get new free cards beside it, all grouped in a
  plate named after the folder (else "Imported files"), grid layout when > 2. The whole import is ONE undo step.
- `params.kind` set via `retypeNode` (rename first, so the toast reads "<file> changed what it sends"); 1 picture →
  `picture`, 2+ → `pictures`; removing files steps the kind back (pictures → picture → '' = data).
- Card title = file name or "Import · 40 pictures" (auto titles only; a user rename wins — `params.autoTitle`).
- Card face (registry `Card` slot): kind chip + icon + count, counts per format ("1 CSV · 2 PDF · 1 TXT · 1 MD"),
  px size (ORIGINAL size for pictures), duration/bytes for media, 🔒 "original kept" for pictures, "N not read",
  "skipped N (why)" (hover lists files); video poster, document text excerpt, kind icon for audio/3D.
- `POST /api/import/file`: original bytes copied unchanged to `public/generated/imp-<sha16>-<slug>.<ext>`
  (content-addressed, `wx`), owner sidecar from `x-ars-project`; documents → text (txt/md/csv decoded, csv row
  count; pdf text via `lib/import/pdfText.ts`: Flate + Tj/TJ + ToUnicode CMaps; scanned/garbled → `unread`, no
  text); video/audio → ffprobe duration/size, video poster `…-poster.webp` via ffmpeg (both optional).
- Payloads (also in b-import.md): pictures unchanged; document `variant.text` + `meta.{url,format,textStatus,chars,
  pages,rows}`; video/audio/3d `meta.url` (+ `durationSec,width,height,poster`). No `image` on non-pictures.

## Files
Own: `lib/pipeline/nodes/import.ts` (doc comment, kind note), `lib/import/importKinds.ts`, `lib/import/pdfText.ts`
(new), `pages/api/import/file.ts`, `components/workshop/nodePanels/ImportNodePanel.tsx` (+ `.module.css`, new),
`components/workshop/nodePanels/importFlow.ts` (new). Panel registered `replaceForm` + `ownsRun` (hides the no-op
inspector "Apply"; card still says "Open") + `Card`.
Core-owned, additive (please review): `nodePanels/registry.tsx` `Card?` slot; `PipelineNodeCard.tsx` one line at the
end of `.nodePreview` rendering it (not on folded cards). Lane generate can reuse the slot for "uses 1 of N".
Never touched: ImportPictures.tsx (only imports `uploadPicture` / `addPicturesToNode`), useCanvasInput.ts.

## Gates (fresh, after the last edit)
- vitest full: 91 files / 1510 tests green. Mine: `tests/lib/w10-import-kinds.test.ts` 18, `tests/api/w10-import-
  file.test.ts` 6 (real temp dir via ARS_GENERATED_DIR; real ffmpeg mp4/wav), `tests/lib/w10-import-flow.test.ts` 10
  (real store, fetch mocked) = 34.
- tsc: 421 error TS (baseline 421/423), 0 in my files / the 2 core files I touched.

## Browser walk (Playwright own context, :3010, paid routes → 418, sandbox "W10 import sandbox")
Real files from the scratch dir: 3 PNG, .txt, .md, .csv, cupsfilter PDF (read), sips image-only PDF (unread),
2 s mp4 + wav (ffmpeg), .obj, .DS_Store, .psd. Screenshots `artifacts/w10-generate/import/`, judged with vision:
01 Add node "import" → only Import · 02 empty card drop zone + panel · 03 first walk (psd "upload failed" → fixed)
· 04/05 folder → 5 cards in plate "ShopW50" (grid): Pictures·3 1200×800 original kept skipped 2 (1 hidden file,
1 .psd not supported) / clip.mp4 320×240 0:02 / tone.wav / Import · 5 documents (1 not read) / tetra.obj · 06 docs
inspector, PDF text shown, scan "No text layer could be read" · 07 video plays in inspector (duration 2, 320 px)
· 08 single file → title "SKU101.png"; drop .txt + .xyz on an empty card → "brief.txt", skipped 1 (.xyz), no second
node · 09 wire-typed empty Import gets a .wav → toast "1 link removed", ⌘Z restores wire + kind · 10 reload:
all 8 Import nodes identical. Verdict: PASS.
Cleanup: 14 imported files + sidecars, sandbox draft + held-pictures deleted; context closed.

## Open items
- Canvas drop on EMPTY canvas still creates `image-import` (other agent's useCanvasInput.ts): exact call in
  for-other-agent.md #4 (`addNode('import')` + `importInto(id, files.map(asPicked))`).
- `groupByKey` ({sku} prefix items, ecommerce SHOULD #7) not built; OCR for scanned PDFs (paid) not built — W11.
- Fit-to-view toolbar button was not found by my selector in the walk (I set the viewport via the store instead).
