# R18 SPEC — the Resize node (binding for the R18 lanes)

Inputs: DRAFT.md, CARTO.md (file:line — follow it), IDEAS.md (ranked ideas; ★ = R18 set), before shots artifacts/r18-resize/shots/before/INDEX.md.
Rules/gates/browser recipe: docs/r15-character-flow/COMMON.md (read FIRST). Baseline 1daddb6; tsc 417; tests/lib green; typing ≤ 40 ms/key.

## Parent decisions (N1–N10)
- **N1 Results always show (RS-1).** Cloud-sync folders are user folders: `~/Library/CloudStorage/<provider>/…` and iCloud Drive
  (`~/Library/Mobile Documents/com~apple~CloudDocs/…`) are allowed in `isBlockedFolder`; the rest of ~/Library stays blocked. Resize saves
  through the SAME checks as save-output (real path, K7 agent/app folders, SEC-04) and records the file (`rememberSavedFile`). Files saved
  by Resize before R18 (the user's OneDrive picture): an owner-only server step registers picture files referenced by image-expand versions
  in `.ars-data` drafts, only if the path is in an allowed folder and the bytes are a picture. A picture that still cannot load shows a
  visible state "Can't show it here — <reason>" + Show in Explorer, never a broken image.
- **N2 Four modes, chosen explicitly (RS-5):** Extend (model) · Fit (crop to the format, or "keep all" with bands) · Zoom (crop in on a
  focus area you drag) · Scale (size only). Fit/Zoom/Scale run locally (sharp), cost $0, never call a model. Dragging the frame never
  changes the mode. New cards default to **Fit** (free); existing cards keep their stored mode.
- **N3 Model only for Extend (RS-4):** the R17 `ModelChip` generalised to Resize (served first, per-model memory). New Extend default
  Nano Banana 3 (hard mask keeps the original pixels exact); Pro and others selectable. No silent fallback to a pricier model (SEC-03
  rule); the card never says "fallback — the card asks for…" unless a real fallback happened. Existing cards keep their stored model.
  Creativity (temperature) and Seed are no longer sent (do-not-add list) — run keys must ignore them so no existing card re-pays.
- **N4 Honest money:** the toolbar prices Resize from the card's real plan (mode, model, size, number of pictures); free modes = $0;
  per-item made ledger like Generate (R16 K1): running again over N pictures never pays twice; Run again confirms.
- **N5 Card (RS-2, RS-3, RS-4):** card = sentence "‹Fit› to ‹16:9› ‹2K›" / "‹Extend› to ‹16:9› ‹2K› with ‹Nano Banana 3›"; the facts line
  (`planLine()`) replaces the subtitle; the planned frame is drawn on the picture before running; after a run the result shows (with the
  R17 results strip); model chip + versions badge at the top; no price, no card Run (`cardRun:false`).
- **N6 Panel:** What will be made → Source → Frame & mode (drag editor on the picture: move the picture in the frame / drag the focus
  area, ratio-locked handles, landscape/portrait swap; each drag one undo step; the stage can show Source or Result) → Model (Extend
  only) → Output (Generate's Output block; stored `library` = Project folder, never rewritten). No "Expand & save" button; toolbar Stop
  stops a Resize batch (`stopRun` → `requestExpandStop`).
- **N7 "Last saved" moves to the Versions tab** (head slot, reusing versionRows/lastSaved).
- **N8 14 ratios** (Google's documented set for NB3/NB2.1/NB2).
- **N9 Later, not R18:** several formats from one picture at once, automatic subject focus, social safe areas (sources to verify).
- **N10 Live paid check** of NB3 mask Extend (~$0.05) only on the user's yes; until then proven with fakes.

## Lanes (one lane per file; others → artifacts/r18-resize/<lane>/proposals.md, exact anchor → replacement)
| Lane | Items | Files |
|---|---|---|
| SAVE | N1 | lib/files/saveFolder.ts · lib/files/saveOutput.ts · lib/expand/server.ts · pages/api/expand/run.ts · lib/expand/paths.ts · lib/ai/gemini.ts (fallback cap) · NEW pages/api/pipeline/register-saved.ts (or inside save-output) · NEW r18-save.test.ts |
| PLAN | N2, N3 (keys/params side), N8 | lib/expand/resize.ts · lib/pipeline/nodes/resize.ts · lib/pipeline/runners/resize.ts · lib/expand/** pure planners (not server.ts/paths.ts) · NEW r18-plan.test.ts |
| PRICE | N4, N3 card model text | lib/pipeline/runState.ts · lib/pipeline/runQuote.ts · NEW r18-price.test.ts |
| MODEL | N3 chip | components/workshop/nodePanels/ModelChip.tsx (+css) · lib/pipeline/generateModels.ts (resize rows/helpers only) · lib/ai/keyModels.ts · NEW r18-model.test.ts |
| FACE | N5 | NEW components/workshop/nodePanels/ResizeCardFace.tsx (+css) · components/workshop/PipelineNodeCard.tsx · components/workshop/WorkshopFlow.module.css · NEW r18-face.test.ts |
| PANEL | N6, N7 | components/workshop/nodePanels/ResizePanel.tsx · components/workshop/expand/** (ExpandFields, useExpandSources, stage) · components/workshop/NodeInspector.tsx · components/workshop/LayerSystem.tsx (Versions head) · NEW r18-panel.test.ts |
| PARENT | hub | stores/pipelineStore.ts (stopRun) · types/pipeline.ts · catalog.ts · nodePanels/registry.tsx (cardRun:false for resize, Card slot, versions head slot) |

## Acceptance (mouse-only 1440×900 + 1280×720, all paid routes faked + counted, fake ListModels NB3 + Pro, sandbox, never the user's files)
Result saved to a cloud-like scratch folder shows on the card + Versions; the user's existing OneDrive picture shows after registration (prove
on a COPY placed in a scratch CloudStorage-shaped path, never the real file); free Fit/Zoom/Scale = $0 and 0 model calls; Extend priced
= charged; running again = 0 calls; card sentence + facts line + planned frame; model chip on Resize; no card Run / price / Expand & save;
toolbar Stop stops a batch; panel ≤ 2 screens at 1440; Last saved in Versions; existing cards' run keys unchanged.
