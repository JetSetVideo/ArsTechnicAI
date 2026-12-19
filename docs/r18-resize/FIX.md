# R18 FIX wave (findings: ~/.hermes/cache/scratch/r18/review/{advocate,breaker}.md, shots/after/INDEX.md "Problems that remain")
Baseline 5fee2e5 (local); tsc 417; tests/lib 163 files / 2856 green. COMMON.md + SPEC.md (N1–N10) binding. Every fix: a test that fails
before (reviewers' repros in ~/.hermes/cache/scratch/r18/breaker/, review/adv/), mouse proof 1440×900 + 1280×720, ALL paid routes faked
+ counted, fake HOME for filesystem attacks, sandbox cleanup, never the user's drafts or files, NO git writes. Other lanes' files →
artifacts/r18-resize/fix-<lane>/proposals.md.

## Parent decisions
- **O1 A folder is priced by its files** (BRK-01, P0): the quote counts the pictures in each Source folder (owner-only read-only listing,
  cached by folder mtime) and prices N; if the count is unknown the card is blocked "Counting the folder…" — never priced low. The runner
  never pays for more items than the approved quote (same guard as Generate's approval).
- **O2 Price what is sent, claim only what is true** (BRK-02, P0): NB3 Extend at ≤ 2K sends the hard mask (pixel-exact), priced as a masked
  2K edit; above 2K it sends a plain edit at the chosen size, priced at that size, and the chip/face say "repaints the original" instead of
  "pixel-exact". Prove price = server request size for every model × size.
- **O3 Keys per mode** (BRK-03, BRK-08): Extend item keys ignore Fit/Zoom/Scale-only params; picture identity = content hash, not version id
  (re-import of the same picture = 0 calls). Old cards keep their keys (fixture test stays green).
- **O4 A failed save stops the batch** (BRK-04): after a paid picture whose save fails, keep it in the Library, stop the batch, say so
  (as Generate). A Google 5xx stops the batch after the first failure (ADV P2).
- **O5 Registration is explicit** (BRK-05): no automatic registration from drafts. A pre-R18 Resize file shows "Can't show it here —
  saved before this version · Show it here" — the owner's click registers THAT one file (name must match the version, allowed folder,
  picture bytes, not a link, link count 1). Records drop when no draft references them.
- **O6 Folder checks normalise names** (BRK-06): NFKC + case fold before every dot-folder / K7 / system check. **O7** draft index cached
  by mtime (BRK-07).
- **O8 The card says why** (ADV-01, ADV-02): the card's failure line is the plain reason (missing model → "Nano Banana 3 isn't available —
  use Nano Banana Pro", refused folder → "Can't save to <folder>: <reason>", server error → "Google had a server error — try again"); the
  toolbar never blames the key when another served model exists; a refused folder blocks the card in the toolbar quote and is flagged in
  Output as soon as it is chosen (check-only call). Panel failure text = the same plain sentence; raw text under Details.
- **O9 Findable** (ADV-03): Show in Explorer finds Resize results (in the project folder or the outside folder row); pinned viewer never
  shows a broken image; the reason a Save-to choice is unavailable is written under it, not only in a tooltip.
- **O10 Crop vs extend at a glance**: Extend's new area hatched + "made by the model", bands shown as flat colour + "bands", cut area dimmed
  + "cut away"; captions outside the area they describe. The facts line fits (short form on the card, full on hover). New cards: Fit to a
  format different from the source's (16:9 source → 1:1), so the default does something visible; Extend at 1K that needs no new pixels says
  "nothing to make — the picture already fills the frame". The Stop result is drawn on the card. Versions tab hides the old generic
  "Format & size" cropper on Resize cards. Free modes show the model chip greyed with its reason. Sentence words ≥ 24 px tall targets;
  the versions badge never splits the sentence. Panel after a failure ≤ 2 screens.

## Lanes
| Lane | Items | Files |
|---|---|---|
| MONEY | O1, O2, O3, O4 | lib/pipeline/runQuote.ts · lib/pipeline/runners/resize.ts · lib/expand/{server,client,plan,resize}.ts · pages/api/expand/run.ts · NEW pages/api/expand/count.ts · NEW r18-fix-money.test.ts |
| SAFE | O5, O6, O7 | lib/files/{saveOutput,saveFolder}.ts · pages/api/pipeline/{register-saved,save-output}.ts · lib/expand/paths.ts · NEW r18-fix-safe.test.ts |
| UX | O8, O9, O10 | components/workshop/nodePanels/{ResizeCardFace.tsx,resizeFaceModel.ts,ResizeCardFace.module.css,ResizePanel.tsx,ModelChip.tsx} · components/workshop/expand/** · components/workshop/flow/RunTargetButton.tsx · lib/pipeline/runState.ts · components/workshop/WorkshopOverview.tsx · components/workshop/LayerSystem.tsx · components/layout/explorerReveal.ts · NEW r18-fix-ux.test.ts |
