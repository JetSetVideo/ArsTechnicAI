# R16 FIX wave (findings: ~/.hermes/cache/scratch/r16/review/{advocate,breaker}.md, shots/after/INDEX.md "Problems seen")
Baseline d807c11 (pushed); tsc 417; tests/lib 140 files / 2429 green. COMMON.md (docs/r15-character-flow) + SPEC.md (H1–H10) binding.
Every fix: a test that fails before (use the reviewers' repros: ~/.hermes/cache/scratch/r16/breaker/brk*.test.ts, review/adv/), mouse proof
1440×900 + 1280×720, ALL paid routes faked + counted, sandbox cleanup, never the user's drafts, no git writes. Other lanes' files →
artifacts/r16-generate/fix-<lane>/proposals.md (exact anchor → replacement).

## Parent decisions
- **K1 A picture made is never bought silently again** (BRK-01/02/03/09, ADV-02): freshness is per ITEM, not per batch. Each Generate card keeps
  a node-level ledger of made item keys (`meta`/`params.__made`, outside versions, survives undo, version deletes and the 24 cap; capped
  by count, oldest dropped). An item whose key is in the ledger and whose picture is still on the card = done (0 calls). An item in the ledger
  whose picture is gone (undo, delete) = "paid again": the run is labelled **Run again** and ALWAYS confirms, even under $1 (R15 D1). Lowering
  How many or flipping a setting back = 0 calls.
- **K2 Try one first** (ADV-02): when the selected Generate's plan has > 1 item, the toolbar Run offers a second action **"Try 1 first · ≈ $x"**
  (runs item 1 only, through the same approval path). The item lands in the ledger, so the full run then pays only the rest.
- **K3 No paid picture lost to undo** (BRK-04): while a card runs, undo/redo of that card's versions is refused with a toast "Stop the run first";
  edits made during a run apply to the NEXT run and the card says so ("changed during the run — applies next run") (BRK-09).
- **K4 One source per sentence**: the blocked fix line, its tooltip and the card's fix text come from `blockerShort` (ADV-07); toolbar label and
  tooltip count the same cards (ADV-08); the model-failure suggestion only names models the key serves (after-capture); a failed Run again
  is never "up to date"; a Generate waiting on an unrun upstream says "Waits for <card> (runs first)", not "Set up first".
- **K5 The output line names the file the next run really writes** (ADV-01/11): the server resolves next free names (`{v}`, `_2`) for the
  library via a read-only endpoint; the card/panel show them; at 1280 the selected card is never covered by the inspector (reveal) and the
  name wraps rather than "…" (ADV-10).
- **K6 Owner = this machine only** (BRK-05): owner only when the socket peer is loopback AND the Host is loopback AND the request carries no
  proxy marker of any kind (Forwarded, X-Forwarded-*, X-Real-IP, Via, True-Client-IP, CF-Connecting-IP…); a deliberate proxy setup needs an
  explicit env opt-in. **K7 Folders agents read are refused** (BRK-08): ~/.claude, ~/.codex, ~/.cursor, ~/.config, ~/.hermes (except
  ~/.hermes/cache/scratch, the test TMPDIR), the app repo and .ars-data. **K8** key-probe cache keyed by SHA-256 of the key (BRK-07);
  `setInputRole` never wires the same picture twice (BRK-06).
- **K9 Colour leftovers** (ADV-04): stage colours remain only as text labels; Add-menu group headers, minimap, inspector header, section titles,
  sliders use the family colour of what they show or a neutral. **K10** Space types in every text field (canvas Space handler ignores editable
  targets everywhere, ADV-03). **K11** Add-input chips keep the Generate selected (new card pulses + announced) (ADV-09). History: batch label
  counts the real pictures; no debug text in rows (ADV-05); badge says "open Versions" (ADV-06).

## Lanes
| Lane | Items | Files |
|---|---|---|
| MONEY | K1, K2, K3, K4 | lib/pipeline/runners/generate.ts · lib/pipeline/runQuote.ts · components/workshop/flow/RunTargetButton.tsx (+ RunPipeline.module.css) · stores/pipelineStore.ts · lib/pipeline/runState.ts · lib/pipeline/modelError.ts · lib/pipeline/planCache.ts · NEW tests r16-fix-money.test.ts |
| SAFE | K6, K7, K8 + `nextFreeNames(stems)` pure helper | lib/auth/requestAuth.ts · lib/files/saveFolder.ts · lib/files/saveOutput.ts · pages/api/pipeline/save-output.ts · lib/ai/keyModels.ts · pages/api/providers/google/models.ts · lib/pipeline/pictureRoles.ts · NEW tests r16-fix-safe.test.ts |
| FACE | K5, K11, ADV-05, ADV-06, "waits for" on the card | lib/files/outputName.ts · components/workshop/nodePanels/{GenerateCardFace.tsx,generateFaceModel.ts,GenerateCardFace.module.css,GeneratePanel.tsx} · components/workshop/prompt/GenerateInputList.tsx · NEW pages/api/pipeline/next-names.ts (calls SAFE's helper) · components/layout/history/** · components/workshop/PipelineNodeCard.tsx (badge text + reveal only) · NEW tests r16-fix-face.test.ts |
| LOOK | K9, K10 | components/workshop/flow/AddNodeMenu.tsx (+css) · minimap files · components/workshop/NodeInspector.tsx + inspector css · components/workshop/WorkshopFlow.module.css · the canvas Space handler (useSpaceKey / useCanvasInput — find it) · lib/pipeline/typeFamily.ts · NEW tests r16-fix-look.test.ts |
