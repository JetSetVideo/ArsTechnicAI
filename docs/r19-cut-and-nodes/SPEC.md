# R19 SPEC — one spender, clean nodes, and the Cut node (binding for the R19 lanes)

Inputs: DRAFT.md, NODE-AUDIT.md (53 types, money risks, ranked fixes, lanes), CUT-DESIGN.md (name, vocabulary, sentence, editor, outputs,
overlap proof), NODE-SENTENCE.md, R17/R18 SPECs. Rules/gates/browser recipe: docs/r15-character-flow/COMMON.md (read FIRST).
Baseline 360eed5 (pushed); tsc 417; tests/lib 167 files / 2939 green; typing ≤ 40 ms/key at 50 cards.

## Parent decisions
- **P1 One spender** (audit fixes 1, 2, 4, 8): only the toolbar spends. Every paid card has no card Run (`cardRun:false` default for paid
  executions); every panel/inspector run button (old Generate/Regenerate, the 12 NB3 tools' Run, Camera Angle, Light Room ×2, Dialogue)
  becomes **"Run this card"** = the toolbar path (`runThisCard(id)`: quote + Run-again confirm + approvedUsd). Store backstop: an outer
  `runNode` on a paid card with no approval entry refuses a re-pay of an unchanged card or a price above the limit. Free cards also run only
  from the toolbar (one rule — CUT-DESIGN Q9); free generic cards that only write a plan lose their Run/Apply and show "Plan only".
  Toolbar prices: NB3 tools with no picture are blocked "wire a picture"; generic price uses the real prompt length.
- **P2 Honest nodes** (fix 3): the fake Seed field is gone from the 10 picture cards (stored values kept, never sent); Animate Image,
  Music and SFX say what they really make ("… brief", text output) — no claimed video/audio they don't produce.
- **P3 Panel kit** (fix 6): `PanelSection`, `OutputBlock`, `WhatWillBeMade` extracted from Generate/Resize (no behaviour change there),
  used by the NB3 tool panels and the Cut panel.
- **P4 Sentence face for the 12 NB3 edit tools** (fix 5, 10): "‹Restyle› to ‹watercolor› at ‹2K›" + facts subtitle + ModelChip (NB3,
  read-only when only NB3 can do it) + results strip + plain failure line + whole picture + ≥ 11 px; no price/Run.
- **P5 NB3 made ledger** (fix 7): per-item keys like Resize (picture identity + sent params); a resume after Stop or a re-run pays only
  what is missing. Shared `lib/pipeline/madeLedger.ts` extracted from generate/resize.
- **P6 The Cut node** (CUT-DESIGN, user questions decided by the parent): name **Cut** ("cut a picture by hand into exact pieces — free,
  no AI, pixel for pixel"); the AI card is renamed **"Cut out (AI) & background"**. Several keep shapes → one picture per shape; "the rest"
  off by default (toggle); Import of N → same cuts in % with circles staying circles (short-side rule); pieces are versions, cap 256 on Cut
  cards only; R19 lines = border-to-border lines + grids (lines that stop on other lines later); Line key `\`; every run saves to the
  Project folder (Output block) as PNG with transparency by default; free, server-side sharp, re-run makes no duplicate files; one
  "Pieces" port passing a set. Editor only in the panel's large view; the card shows cuts + numbered pieces.
- **P7 Deferred:** story/audio/delivery sentence faces (audit fix 9), per-picture cut adjustments, lines ending on lines, AI-assisted
  cut selection (users chain "Cut out (AI)" instead).

## Lanes (one lane per file; others → artifacts/r19-cut-and-nodes/<lane>/proposals.md, exact anchor → replacement)
| Lane | Items | Files |
|---|---|---|
| SPEND | P1 | flow/CardRunButton.tsx · NodeInspector.tsx (footer/run buttons) · nodePanels/registry.tsx · stores/pipelineStore.ts · lib/pipeline/runQuote.ts · flow/RunTargetButton.tsx (`runThisCard`) · nodePanels/{LightRoomPanel,CameraAnglePanel}.tsx run buttons only · Dialogue panel run button · NEW r19-spend.test.ts |
| CATALOG | P2, Cut out rename | lib/pipeline/catalog.ts · lib/pipeline/nodes/*.ts except cut.ts and generate/resize (seed params, titles, subtitles, Animate/Music/SFX outputs) · NEW r19-catalog.test.ts |
| KIT | P3 | NEW nodePanels/panelKit.tsx (+css) · GeneratePanel.tsx · ResizePanel.tsx · Nb3NodePanels.tsx / Nb3Panel.tsx · NEW r19-kit.test.ts |
| FACE | P4 | NEW nodePanels/SentenceFace.tsx (+css) · PipelineNodeCard.tsx · nodePanels/EditNodePanels.tsx · lib/nb3/editModes.ts · WorkshopFlow.module.css · NEW r19-face.test.ts |
| LEDGER | P5 | NEW lib/pipeline/madeLedger.ts · lib/pipeline/runners/nb3.ts · lib/nb3/nodeOps.ts · (generate/resize runners only to import the shared helper, no behaviour change) · NEW r19-ledger.test.ts |
| CUT-ENGINE | P6 engine | NEW lib/cut/** (shapes, geometry, pieces maths, % rule, combine rule) · NEW pages/api/cut/run.ts · NEW lib/pipeline/nodes/cut.ts · NEW lib/pipeline/runners/cut.ts · NEW r19-cut-engine.test.ts |
| CUT-UI | P6 UI | NEW components/workshop/cut/** (CutEditor, CutCardFace, CutPanel registered in its own file) · NEW r19-cut-ui.test.ts |
Order: CUT-ENGINE publishes types/plan API first (within ~10 tool calls); KIT publishes the kit early; SPEND's `runThisCard` early.
Hub (parent applies proposals): catalog merge line for cut.ts (CATALOG lane may do it), version cap 256 for cut (SPEND owns the store).

## Acceptance (mouse-only 1440×900 + 1280×720, every paid route faked + counted, sandbox, never the user's drafts/files)
Re-run the audit's money probes P1–P6 → 0 paid calls without a toolbar confirm; no card Run/price on any paid card; NB3 tool resume pays only
what is missing; Seed gone; Animate/Music/SFX honest; Generate/Resize unchanged (their tests green); NB3 tool cards show the sentence;
Cut: draw a 3×3 grid → 9 pieces saved (PNG, transparent), a circle keep → round transparent piece, remove a rectangle → picture with a hole,
Import of 3 → 27 pieces, re-run → 0 new files, Pieces wire into Resize runs per piece; $0 everywhere for Cut.
