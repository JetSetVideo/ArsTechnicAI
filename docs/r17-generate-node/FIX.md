# R17 FIX wave (findings: ~/.hermes/cache/scratch/r17/review/{advocate,breaker}.md, shots/after/INDEX.md "New problems")
Baseline 59b4c98 (local); tsc 417; tests/lib 152 files / 2639 green; typing ≤ 40 ms/key at 50 cards. COMMON.md + SPEC.md (L1–L12) binding.
Every fix: a test that fails before (reviewers' repros in ~/.hermes/cache/scratch/r17/breaker/, review/), mouse proof 1440×900 + 1280×720,
ALL paid routes faked + counted, sandbox cleanup, never the user's drafts or real files, NO git writes. Other lanes' files →
artifacts/r17-generate-node/fix-<lane>/proposals.md (exact anchor → replacement).

## Parent decisions
- **M1 A refused option is not a missing model** (BRK-01): a 400 naming a field/option = "option refused" → no fallback to another model,
  no model marked failed; the card says which option the model refused, in one sentence, with the fix (reset that option).
- **M2 Settings survive a model round trip** (BRK-02): each card remembers its options per model (`params.__perModel[modelId]`, not in
  any key); switching back restores them exactly; a value snapped on switch is announced; a round trip that restores the same options =
  same item keys (0 calls).
- **M3 R16 compatibility keys only for what R16 made** (BRK-03/04): the compat key applies only to versions made before R17 (version
  meta marker, e.g. absence of `meta.keyV17`), and the "made before" confirm checks both keys.
- **M4 Price shown = price charged**: the model menu's per-picture price uses the card's current settings (size, thinking tokens,
  grounding) via the same pricing function as the toolbar; prove menu = toolbar for 1 picture at every model/size.
- **M5 The picture always gets the room** (ADV-01, ADV-02, BRK-05, BRK-06): fit accounts for every line on the face (batch rows, strip,
  prompt head) so the shown picture has ≤ 2 px bands at any batch size; the fit height is capped to what fits the visible canvas (≤ 80 %
  of the canvas height at the current zoom) and the card is revealed whole; auto-fit re-arms after undo; inexact fits (1:8) say so.
- **M6 Results are findable** (ADV-03, BRK-07, after-shots): file names never cut before the suffix (middle ellipsis keeps `_1…_4` +
  extension) on the card and in the Explorer; Explorer rows show date + time; a missing file shows "File missing — <name>"; the output
  line = "Saved <last file> · next <name>"; prompt head shows exactly what will be sent (no default name before the first run — fix the
  stale Character text source).
- **M7 One meaning per word** (ADV-04/05): "Library" = the app's shared picture library only; files saved elsewhere say their real folder;
  Show in Explorer reveals the file in the tree where it really is. Two Generate cards never preview the same file name (name includes the
  card title or short id when titles clash); the toolbar always names the blocked card ("Nothing can run · <card>: …").
- **M8 Words on the face** (ADV P2): "Make 4 pictures · as the source shape · 1K · with Nano Banana 3"; batch maths only in the panel;
  "This one | All 4" explained by its tooltip and label ("Show this picture / all 4"). How many = stepper (− 1 +), never a slider.
- **M9 Panel length** (after: 4.01 screens): first open of a Generate = What will be sent + Inputs open, the rest folded with a one-line
  summary each (e.g. "Model & picture — Nano Banana 3 · 1:1 · 1K · think medium"); target ≤ 2.2 screens; fold memory unchanged.
- **M10 Small**: "Check the key" scrolls to and focuses the key field; failed card accessible text = the plain sentence; unknown settings
  tab → default tab (BRK-08); model menu price never touches the edge at 1280.

## Lanes
| Lane | Items | Files (from CARTO lane split) |
|---|---|---|
| MONEY | M1, M2, M3, M4 | OPTIONS row (generateModels, nodes/generate, generatePlan, bananaModels, nb3/ops, api/pipeline/generate) + lib/pipeline/runners/generate.ts + lib/pipeline/runQuote.ts + pages/api/nb3/run.ts + lib/usage/pricing.ts + NEW r17-fix-money.test.ts |
| FACE | M5, M6 (card side + prompt head source), M8 | FACE + FRAME rows (GenerateCardFace*, generateFaceModel, GenerateVersionStrip*, versionInfo, PipelineNodeCard, cardFit, WorkshopFlow.module.css) + lib/files/outputName.ts + NEW r17-fix-face.test.ts |
| PANEL | M6 (Explorer side), M7, M9, M10 | PANEL + MODEL rows (GeneratePanel*, GenerateInputList, GenerateRunState*, panelSections, ModelChip*, runState, keyModels) + components/layout/{ExplorerPanel.tsx, explorerReveal.ts, shellEvents.ts, AppShell.tsx} + settings modal files + RunTargetButton.tsx + NEW r17-fix-panel.test.ts |
