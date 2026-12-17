# R15 SPEC — Character → Character Sheet flow (binding for the build lanes)

Inputs: DRAFT.md (decoded ask), HISTORY.md (philosophy, rules, past decisions), CARTO.md (root causes, change surface, lane split),
before-shots `artifacts/r15-character-flow/shots/before/` (INDEX.md). Baseline commit c92bc61. tsc baseline 417; vitest tests/lib green.

## Decisions on the conflicts (parent, 2026-12-17)
- **D1 Never re-pay silently stays.** Run pipeline still runs only changed cards by default. When nothing changed it does NOT go dead: it
  becomes **"Run again · N cards"** and ALWAYS asks first when the re-run costs > $0 (list of cards, "already done — paid again", price);
  the Spend button uses `isDeliberateConfirm` (no double-click spend). Free re-runs (Character, Style DNA) need no dialog.
- **D2 Card Run buttons removed only where the user named them** (Character, Character Sheet) via the registry flag `cardRun: false`
  (landed). Every other card keeps its R12 card Run. The card keeps its STATUS visible (needs setup / model failed / fallback) in its
  subtitle; nothing that used to be visible becomes silent.
- **D3 Toolbar width hugs its text** with `min-width` so short states do not shrink to a sliver; measured at 1440, 1280, 1024 and in French.
  This consciously reverses R12 SF-8 (fixed 14rem) at the user's request.
- **D4 Pictures reach a Character two ways, both kept and stated**: clicking the avatar/hero area creates an **Import wired into
  References** and opens the picker in the same step (CH-5, one undo step "Added pictures to <name>"); dropping files on the card keeps
  R14's direct-to-bible behaviour. The card face gains exactly ONE button (the avatar) — the rest of the face stays display + drop so it
  never fights select/drag.
- **D5 Edit tab = node makers on every picture card** (SH-2): each of the 12 tools becomes a button that creates the matching node,
  wired from this card, selected, inspector open on it. No inline spend from the Edit tab. (Inline run remains available in the
  created node.) Make a node keeps undo = one step.
- **D6 Model name on the Sheet card** replaces the static subtitle and keeps the fallback wording ("Nano Banana 3 (fallback — the
  card asks for Nano Banana 2)"); price shows only in the toolbar/inspector. The Sheet panel wording names the SAME model.
- **D7 CH-4**: only ONE module registers `character-profile` (the bible). The W10 `CharacterPanel` UI + registration are deleted; its pure
  helpers move to a UI-free module. The registry now warns when two owners register one type (landed: `registerNodePanel(type, entry, owner)`
  — pass the owner string in every R15-touched registration).
- **D8 Ports (PT-1)**: types with `collapsePorts: true` (landed on character-profile + character-sheet-gen) show wired ports + one "+N"
  slot; hovering or focusing the card unrolls the unwired ones BELOW the wired rows (wire ends never move); keyboard reaches them.
  Not "as many as fit" (circular height).
- **D9 Character list (CH-6)** lives in the Explorer panel as a "Characters" section (every Character card on the canvas: avatar, name
  editable inline = bibleEdit "Renamed character to X", click selects + reveals the card). New Characters get a distinct generated name
  (never two "New character"), seeded at creation in the same undo step as the add.
- **D10 Save as (SH-3)**: the Sheet saves through the Generate path (`/api/pipeline/save-output`, name template + folder, checked BEFORE
  any paid call, `{v}` supported), never only as an `imp-<sha>` autosave.

## Acceptance (measured by the parent walk, mouse-only, 1440×900 + 1280×720, every paid route faked)
| ID | Pass when |
|---|---|
| RP-1 | Up-to-date scene: `[data-run-pipeline]` not aria-disabled, `data-run-state="again"`, label `Run again · N cards`; click → confirm lists N cards + price; Cancel → 0 paid calls; Spend → calls = quoted runs; a dblclick on Spend within 400 ms of opening spends 0. Changed scene: "Run pipeline · N cards" with N = runnable. |
| RP-2 | 6 states (ready/again/nothing/blocked/confirm/running) each with a distinct computed style; "Run pipeline" width ≤ 160 px; no overlap in the toolbar at 1024 px. |
| CR-1 | Character + Sheet cards have no `[data-card-run]` and no price chip; their status still readable on the card. Others unchanged. |
| CS-1 | Sheet subtitle = model name (+ fallback wording); versions badge inside the preview box (rect contained), still clickable. |
| PT-1 | Character/Sheet unhovered: only wired ports + "+N"; hover/focus: all ports, wire endpoints unchanged (±1 px); keyboard Tab reaches them. |
| CH-1 | Bible face ≥ 85 % of the card body height; text ≥ 11 px at 100 % zoom; badge inside the face. |
| CH-2 | Every bible section title is a button (aria-expanded) that collapses/expands; state kept per card for the session; Boards ≤ 2 clicks away. |
| CH-3 | "Full prompt" block = the exact text the Sheet/Generate would send (same function), with one chip per part; clicking a chip expands/collapses that part in place. |
| CH-4 | After editing/HMR of any bible file the Character inspector is the bible panel; grep finds ONE `registerNodePanel('character-profile'` / CHARACTER_TYPE registration. |
| CH-5 | Click avatar → Import card created, wired to `refs`, file chooser opens; choosing 2 files → bible refs +2 (wired), ONE undo step. |
| CH-6 | Explorer "Characters" lists every Character; inline rename = one labelled step; 3 new Characters → 3 distinct names. |
| SH-1 | Sheet Params show only fields the run uses, in run order; Layers/Info unchanged; wording names one model. |
| SH-2 | Edit tab on a picture card: 12 buttons, each creates the wired node (undo 1 step), 0 paid calls from the tab. |
| SH-3 | Sheet "Save to" name + folder; a run saves `<name>_v1.png` (or template) in the folder; bad folder refused before any paid call. |
| BLIND | Fresh blind judges score the after-shots ≥ the before-shots on every question group (BLIND.md). |

## Lanes (exactly one lane per file; hub = parent; proposals → artifacts/r15-character-flow/<lane>/proposals.md)
| Lane | IDs | Files |
|---|---|---|
| RUN | RP-1, RP-2 | lib/pipeline/runQuote.ts · components/workshop/flow/RunTargetButton.tsx · flow/RunPipeline.module.css · tests/lib/r15-run.test.ts · tests/lib/r12-run-fix.test.ts · stores/pipelineStore.ts **runAll body ONLY** (patch tool, exact strings) |
| CARD | CR-1, CS-1, CH-1 (chrome), PT-1 (render) | components/workshop/PipelineNodeCard.tsx · components/workshop/WorkshopFlow.module.css · flow/CardRunButton.tsx (+ css) · lib/pipeline/runState.ts · tests/lib/r15-card.test.ts |
| PORTS | PT-1 (pure + geometry) | lib/pipeline/adaptivePorts.ts · lib/pipeline/nodeSizing.ts · components/workshop/geometry.ts · tests/lib/r12-prompt.test.ts · tests/lib/r15-ports.test.ts |
| BIBLE | CH-1 (face), CH-2, CH-3, CH-4, CH-5 | components/workshop/bible/** · nodePanels/CharacterPanel.tsx (delete UI) · nodePanels/CharacterBiblePanel.tsx · nodePanels/PromptPanel.tsx (import line only) · nodePanels/AuthoringPanels.module.css · NEW lib/pipeline/characterLegacy.ts · tests/lib/w10-reuse.test.ts · tests/lib/bible-panel.test.ts · tests/lib/r14-fix-bible.test.ts · tests/lib/r15-bible.test.ts |
| SHEET | SH-1, SH-2, SH-3 | lib/pipeline/runners/characterSheet.ts · NEW nodePanels/SheetPanel.tsx (imported from StyleDnaPanel.tsx) · nodePanels/StyleDnaPanel.tsx · components/workshop/edit/** · components/workshop/inspector/** · NEW lib/files/saveClient.ts · tests/lib/bible-refs.test.ts · tests/lib/r15-sheet.test.ts |
| CAST | CH-6 | NEW lib/bible/names.ts · NEW components/workshop/cast/** · components/layout/ExplorerPanel.tsx (+ its css) · lib/assets/assetCreatorGraph.ts · components/home/cast/castModel.ts · tests/lib/r15-names.test.ts |
| PARENT | hub | stores/pipelineStore.ts (except runAll) · lib/pipeline/catalog.ts · nodePanels/registry.tsx · nodePanels/index.ts · NodeInspector.tsx · types/pipeline.ts · docs |
Landed by parent before the wave: `NodePanelEntry.cardRun?: false`, `registerNodePanel(type, entry, owner?)` duplicate warning,
`PipelineNodeDef.collapsePorts?`, `collapsePorts: true` on character-profile + character-sheet-gen.
