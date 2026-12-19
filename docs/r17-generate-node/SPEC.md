# R17 SPEC — the Generate node, second pass (binding for the R17 lanes)

Inputs: DRAFT.md (ask), CARTO.md (file:line, LANE SPLIT + contracts — follow it exactly), GOOGLE-OPTIONS.md (verified option inventory,
"gaps to close"), before shots artifacts/r17-generate-node/shots/before/INDEX.md. Rules/gates/browser recipe: docs/r15-character-flow/COMMON.md
(read FIRST). Baseline e973cd8 + parent hub stubs; tsc 417; tests/lib green; typing ≤ 40 ms/key with 50 Generate cards (R16 perf gate).

## Parent decisions (L1–L12)
- **L1 Price leaves the card AND the panel** (GX-1): subtitle = status · model (`pending` flag replaces the price-dependent wording). Prices
  remain on the toolbar Run/confirm and, as "≈ $x per picture" per row, inside the model menu (to choose). Reverses R16 H3.
- **L2 Model chip** (GX-2) on the card face sentence ("Make ‹1 picture› ‹16:9› ‹1K› with ‹Nano Banana 3›") and at the panel top: one
  `ModelChip`, menu = every Google image model in GOOGLE-OPTIONS (served by the key first; others "not on your key", disabled with reason),
  each row: what it does (words → picture / edits pictures / max refs people·objects / sizes / special: 8K, background, masks) + price per
  1K picture. Pick = one undo step labelled "Switched <card> to <Model>". Options the new model refuses snap to the nearest with a notice.
- **L3 Fold icon on EVERY card** (GX-4): top-left icon folds the card to its header (`node.cardFolded`, parent action
  `toggleCardFold(id)` — landed), one input socket + one output socket on the folded header, wires keep their ends. Fit moves to the
  corner double-click. Reverses R15.2 SP-2 everywhere.
- **L4 Corner double-click fits the picture** (GX-3): on a card with a picture, the card's face takes the picture's natural ratio (whole
  picture, no bands) at a sensible width; cards without a picture keep fit-to-content. Hand resize keeps the picture whole and scales it
  (`resizeKeepingPicture`); the 3-px preview after a batch (before J03) is a bug to fix.
- **L5 Prompt visible** (GX-5): the card face shows the first ~2 lines of the exact prompt of item 1 (expanded tags, wired text), "+N
  more prompts" for lists; click = opens the panel on it. The panel's first section "What will be sent" is OPEN by default: full exact
  prompt(s) + the pictures with their roles. Must respect the 40 ms/key gate (reuse planCache; never re-plan per face render).
- **L6 Defaults** (GX-6): NEW Generate cards: model NB3 (Google's recommendation and cheaper — unless the key does not serve it), PNG,
  1K, thinking `medium` (Google default) — all stored on creation; existing cards keep their stored values (no re-pay; test proves it).
  Format and size are chips (all options visible, the default marked).
- **L7 Results on the card** (GX-7): a version strip on the face (thumbnails, newest first), click = make it the shown picture; each
  picture: batch n of m, date + time, file name, Library/folder, "Show in Explorer". The output line shows the LAST saved file, then the
  next name.
- **L8 Panel hierarchy** (GX-8): 1 What will be sent · 2 Inputs · 3 Model & picture (model chip, shape, size, how many, thinking,
  background, grounding, safety) · 4 Output (format, file name, where) · 5 Results (the version list with time/batch/file). Every section
  folds; folds remembered per card TYPE (`usePanelSections(type)`, persisted). Inputs grouped: Text · Pictures (Subject / Reference) ·
  Sketch · Characters · Layers (overlay layers of a wired picture) · Earlier results; each group its family look + a one-line role
  explanation.
- **L9 Google options** (GX-9, GOOGLE-OPTIONS gaps): every selectable model's documented options exposed and sent; NB2 14 shapes, thinking,
  512; search grounding (web / image where documented) and safety settings; refs limits shown as people/objects; mask at 4K/8K = notice
  "masked edits run at 2K"; NB2 route error wording; fix the NB2 4K price; do-not-add list respected (no seed, temperature, image count).
  Multi-turn edit (previous_interaction_id) is OUT of scope (next round).
- **L10 Leftovers** (GX-10): hint greys ≥ 4.5:1; Prompt Save button readable when disabled (aria-disabled + reason); link wheel slices,
  lanes and plates neutral (user-set lane colours still honoured); model failure = one plain sentence + the fixes (switch to a served model
  / check the key) — raw API text only under "Details".
- **L11 Spend**: confirm rules unchanged (R15 D1 / R16 K1). Nothing in R17 may change a batch/item key of an existing card.
- **L12** New label/words in MD before code: glossary additions go in CARTO/HANDOFF ("Fold", "What will be sent", "Earlier results").

## Contracts (freeze; parent landed `PipelineNode.cardFolded` + store `toggleCardFold`)
As CARTO "Contracts to freeze first": `cardSubtitle({…, pending?})` · `ModelChip({node, apiKey, placement})` · `FaceModel.prompt?:
{head, full, runs}` · `versionRows(node): VersionRow[]` (lib/pipeline/versionInfo.ts) · `pictureFitSize(...)` (cardFit) ·
`resizeKeepingPicture(...)`, `foldedSize`, folded sockets (GEO) · `usePanelSections(type)` · `MODEL_OPTIONS` extended per GOOGLE-OPTIONS.
Publish your contract exports within your first ~10 tool calls; read others duck-typed.

## Lanes = CARTO LANE SPLIT (MODEL, OPTIONS, FACE, FRAME, GEO, PANEL, LOOK); PARENT owns stores/pipelineStore.ts, types/pipeline.ts,
catalog.ts, registry.tsx (proposals to artifacts/r17-generate-node/<lane>/proposals.md).

## Acceptance (parent walk, mouse-only 1440×900 + 1280×720, fake ListModels = NB3 only, every paid route faked + counted)
No $ on card/panel; model chip on card + panel opens the menu, switch = 1 labelled step; top-left icon folds/unfolds any card, wires
follow; corner dblclick → card ratio = picture ratio (bands ≤ 2 px); hand resize keeps picture whole; card shows the prompt head; panel
opens on "What will be sent"; new card = NB3 · PNG · 1K · medium; strip shows 3 results with batch/time/file and Show in Explorer; panel
sections fold and stay folded on another Generate; input groups labelled with role lines; NB2 shows 14 shapes; grounding/safety sent
(fake captures the body); failure = plain sentence; typing ≤ 40 ms/key at 50 cards; existing card re-run quote unchanged (0 calls).
