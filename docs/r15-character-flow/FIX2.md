# R15.2 FIX wave (findings: ~/.hermes/cache/scratch/r15/review/{advocate2,breaker2}.md, shots/afterC/INDEX.md)
Baseline d83d42b; tsc 417; tests/lib 2248 green. COMMON.md + SPEC2.md still binding. Lanes own the files listed in SPEC2 (same rows);
anything else → artifacts/r15-character-flow/fix2-<lane>/proposals.md (exact anchor → replacement). Every fix: test that fails before,
mouse proof at 1440×900 + 1280×720, all paid routes faked + counted, sandbox cleanup, never the user's real drafts.

## Parent decisions
- **F1 Promotion is a load conversion, not an edit** (ADV2-01, BRK2-03, BRK2-05): it is NOT an undo step (like `loadedGraph`
  conversions), it is persisted with the next autosave, and one toast summarises N pictures ("3 pictures moved to the library").
  Undo can therefore never bring the inline data back. Failed uploads are retried on the next attempt in the same tab (BRK2-11).
- **F2 Promotion never makes anything look changed** (BRK2-01): the moved picture keeps its identity for freshness — record
  `meta.promotedFrom` (content hash of the inline bytes) and make fingerprints/run keys read the stable identity, so a fresh Character +
  Sheet stay up to date ("nothing to run") after promotion. Unit test: quote → promote → quote = same, 0 paid.
- **F3 Picture keys hash the WHOLE content** (BRK2-02): sha-256 of the full bytes (or the server sha), never a sample.
- **F4 One saved copy, one owner card** (ADV2-11, ADV2-12, BRK2-04, BRK2-10): Place makes a card linked as `placedFrom: savedId`
  (no `savedId`), WITH the saved pictures as its own refs (not lost because they came by wire). Only the card that saved it shows
  "Update saved copy"; a placed card shows "Save as a new character". Changing scope is an explicit "Move to the library" /
  "Move to this project" action with its own history label — never a side effect of Update. The SERVER mints saved ids; project
  saves require the caller to own that project.
- **F5 Fit icon state is measured, never assumed** (C11, ADV2 fit no-op, BRK2-12): a new card is "free size"; the icon shows "Fit" only
  when fitting would change the size; a toggle that changes nothing is disabled with the reason in the tooltip; "Back to your size" also
  returns the neighbours the fit pushed (remember them in `sizeBeforeFit.moved`) in one undo step.
- **F6 Text caps and stable sizes** (BRK2-06/07): states/marks/relation text capped (state delta 300, mark 80, relation kind 40, ≤ 40
  states, ≤ 40 relations, ≤ 20 marks); switching kind never rewrites stored sizes (fields hide, values stay).

## Lanes
| Lane | Findings |
|---|---|
| INGEST | F1, F2, F3, BRK2-11, ADV2 hashed undo label → readable name ("Moved Portrait_Louis… to the library") |
| LIBRARY | F4 (client + api/bibles + libraryModel), BRK2-08 (zero-width twin on Place), ADV2 Explorer truncation (name + #id never ambiguous), Library group reachable at 1280 (collapse long "Other projects") |
| CARD2 | F5, BRK2-09 (empty name = no edit), ADV2-02 wires removable by mouse (click a wire → it is selected → Delete/"Remove link" button; tooltip must match behaviour), connector at 1280 (≥ 24 px targets, ≥ 11 px text via counter-scale), popover never covers the whole face, pinned preview vs group title (apply CARD2 P1 part 2 via proposal for WorkshopOverview if needed) |
| BIBLE-UI + MODEL (one lane, BIBLE) | F6, vehicle/object kinds hide Age and drop "same face" (prompt unchanged for persons — golden), relation field empty by default + relation to a canvas Character saves, prompt title uses the Sheet's own name and never "'Character Sheet' … Character Sheet", "Hero not approved" pill one line, inspector growth (3.8 screens): new sections folded by default when empty |
