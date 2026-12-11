# Round 12 — Results (prompts, adaptive ports, model-aware Run, wire gestures)

Spec: `docs/r12/SPEC.md` (vocabulary §0, requirement IDs). Status words follow `.claude/agents/scribe.md`:
**built** = walked in the browser on the date given, **declared** = code exists but was not reached, **planned** = no code.
Scratch evidence (screenshots, lane reports) lives in `~/.hermes/cache/scratch/r12/` — that folder is not in the
repository; file names below are relative to it.

Gates at the close of the FIX wave (2026-12-11): `tsc` **417** errors (baseline 516, ratchet ≤ 417, none in R12 files) ·
`vitest run tests/lib` **86 files / 1404 tests pass** · dev log: no new `Syntax Error` / `Module not found`
(3 older `PromptComposition.module.css` lines predate the FIX wave). Spend: **0 real model calls** — every paid route
(`/api/pipeline/generate`, `/api/nb3/run`, `/api/expand/run`, `/api/pipeline/save-output`) was faked in-page.

R12 test files (`tests/lib/`): `r12-prompt` (21), `r12-prompt-fix` (39), `r12-run-state` (24), `r12-run-fix` (28),
`r12-generate-error` (3), `r12-nb3-route-error` (2), `r12-wire-gesture` (11), `r12-wire-fix` (25) — 153 cases.

## 1. Requirements → status

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| P1 | Write Script merged into Prompt (AI writing modes) | built 2026-12-11 | Prompt `generationMode`: Hand-written · New draft · Weave @tags · Continue · Refine (`lib/pipeline/nodes/prompt.ts`, `SCRIPT_MODES` in `scriptComposition.ts`). `script-gen` is `legacy`; `promptTagsMigration.ts` + `installPromptGraphSync` convert it on load (localStorage AND disk draft, fix-prompt L1, `fix-prompt-05/06`), blueprint, seed and sync. Brief fields (logline, setting, genre, tone, structure, dialogue, audience, notes) editable (`fix-prompt-06`). Writing-mode Prompt is a paid runnable card (`runners/prompt.ts`, `isAiWritingPrompt`); Storyboard / Spoken scene starters use a "Script" Prompt in New draft mode (`fix-prompt-07/08`). |
| P2 | Rename "Write Script" / "Scripts" / "Prompts" → Prompt | built 2026-12-11 | Prompt input `context` labelled **Prompt**; Generate input `prompt` labelled **Prompt** (multi) (`nodes/generate.ts`). Add node search "script", "screenplay" still finds Prompt. |
| P3 | @tags shown as chips everywhere; red missing-card chip | built 2026-12-11 | Card face, inspector editor, Generate input list. Tags to deleted cards are kept and drawn as red `[data-tag-missing]` chips with remove (×/Delete); undo restores the source (`fix-prompt-03/04`). Raw `@{script:}` never reaches a request body (`wireText()`, fix-prompt L2: 4 captured bodies, 0 raw tags). |
| P4 | Nested tags + Unroll | built 2026-12-11 | `expandTagsTree` / `tagTreeText` in `scriptComposition.ts`; cycle marker `↻ cycle stopped`; visual depth marker `›› N` + screen-reader "Level N:" (A17, `fix-prompt-10`). Tests: depth 3, cycle, missing card, empty card (`r12-prompt*.test.ts`). |
| P5 | Interactive Generate input list | built 2026-12-11 | `components/workshop/prompt/GenerateInputList.tsx` (`li[data-gen-input]`): source card (click selects), chips, Unroll, remove, reorder on multi ports, "Add input" for free port types. Chip ellipsis + one-line "Prompt" label at 1024 px (SF-2/SF-3, `fix-prompt-09`). |
| P6 | Exact prompt inside the input list | built 2026-12-11 | "Show exact prompt (run N of M)" sits in the Prompt entry; screenshot `prompt-generate-inputs.png`, `t-newbie-08-gen-inputs-exact.png`. |
| A1 | Adaptive ports + add slot + chooser | built 2026-12-11 | `lib/pipeline/adaptivePorts.ts`: cards with ≥ 4 optional inputs (`ADAPTIVE_MIN_OPTIONAL`) draw wired rows + one add slot `+input` (`ADD_SLOT_PORT_ID`); several compatible ports → chooser (`prompt/addSlot.tsx`); pending wire reveals compatible ports. Chooser keys ↑↓ / Enter / Esc and pictures-first order (WIRE-FIX A8, PWR-10, `fix-wire-chooser-keys.png`). |
| A2 | Card height follows visible ports | built 2026-12-11 | `inputRowCount` via `setAdaptiveEdgeSource` (registered by `components/workshop/geometry.ts`); `prompt-addslot-zoom.png`. |
| A3 | Ports read via `nodePorts.ts` only | built 2026-12-11 | W10 grep gate in `w10-core.test.ts` green in the 1404-test run. |
| R1 | Card run button: run state, provider, model, price, Fix model | built 2026-12-11 | `flow/CardRunButton.tsx` ← `deriveRunState` / `runButtonView` / `cardModel` (`runState.ts`). Provider dot from `lib/usage/providers.ts`. Fix model opens the inspector on the Model field with alternatives; models already failed for this key are marked "— not available to your key" (PWR-7). Fallback model shown as "(fallback)" (LK5, `fix-run-6-fallback-model.png`). |
| R2 | Toolbar Run = run target | built 2026-12-11 | `flow/RunTargetButton.tsx`: "Run selection · N cards" / "Run pipeline", blocked badge, refusal dialog with "Run the other N cards · ≈ $x" (LK3, `fix-run-4-refused-partial.png`: exactly 1 generate + 1 save call). Disabled with reason when nothing runs (`nothingToRunReason`, `fix-run-1-empty.png`). Loop cards listed as blocked, never dropped (`orderForRun`, `fix-run-9-loop-blocked.png`). |
| R3 | Inspector run row: Save to beside Run, Fix model | built 2026-12-11 | `nodePanels/GenerateRunState.tsx`; sticky run block at 820×640 (SF-6, `fix-run-11/12-820-*.png`); inspector Retry on `failed:model` sends 0 calls and offers the switch (LK7, `fix-run-7-retry-refused.png`). |
| R4 | Structured model error | built 2026-12-11 (generate) · declared-by-test (NB3 404) | `/api/pipeline/generate` and `/api/nb3/run` answer 502 `{error, code:'model-unavailable', tried, suggestion}` (`lib/nb3/errorShape.ts`, `lib/pipeline/modelError.ts`). NB3 route proven with Google **mocked** (`r12-nb3-route-error.test.ts`), not against a live 404. |
| W1 | Stuck pending wire fixed | built 2026-12-11 | Left or right click on empty canvas opens the link wheel; centre **Delete wire**; Esc cancels (`wireGesture.ts` `emptyCanvasPress`; `wire-w1-leftclick-wheel.png`, `wire-w1-rightclick-wheel.png`). Keyboard: Enter / Shift+F10 on the canvas region opens the wheel (A1/A2, `fix-wire-wheel-tab-centre.png`). |
| W2 | Dropped wire → wheel with Delete wire | built 2026-12-11 | `wire-w2-drop-wheel.png`. |
| W3 | New card auto-linked to the pending wire | built 2026-12-11 | Toolbar Add node or wheel pick while a wire is pending → `addWithWire` / `spawnLinkedNode`, one undo step (`wire-w3-toolbar-linked.png`; test-newbie: one Undo removes card + wire, nodes 7→6, edges 7→6). |
| W4 | Pending wire visual state + hint | built 2026-12-11 | Dashed free end + `PENDING_WIRE_HINT`; hint flips and clamps on both axes (SF-1, `fix-wire-hint-820-bottom.png`). |
| §5 | Tests, gates, profile swarm, docs | built 2026-12-11 | Gates above; six profiles below; docs: this file, README, ARCHITECTURE, BACKLOG, LEDGER, GLOSSARY, W10 CONTRACT. |
| §5 | Push to GitHub | planned | Not part of this record; shipwright on the user's yes. |

Additional wire behaviour built in the FIX wave (no spec ID): loops refused at wire time with one toast
(`wouldCloseLoop`, `fix-wire-loop-refused-backward.png`); backward wires routed around cards (`wireRoute.ts`, NB-06);
Fit respects the inspector (`viewFit.ts`, NB-04); keyboard wiring with one roving port tab stop per card (A1);
Add node combobox with French search terms (`addMenuSearch.ts`, SF-4); focus never drops to `<body>` on the WIRE
surfaces (A3); selection announced in `[data-canvas-live]` (A5); stage-less card guard (`stageGuard.ts`, NB-22).

## 2. Test profiles (walks on :3012, 2026-12-11)

| Profile | Report | Findings (P0 · P1 · P2) | Headline |
|---|---|---|---|
| First-time user | `test-newbie.md` | 0 · 6 · 16 | Typed `@light` stayed literal (NB-05), Fit under inspector (NB-04), backward wire through cards (NB-06), missing chip absent (NB-14). |
| Power user | `test-power.md` | 2 · 5 · 6 | @tag cycle → "Run selection · 0 cards" (PWR-1), unknown tag invisible (PWR-2), Shift+click on 7 % of a Prompt face (PWR-3). |
| Limited key | `test-limitedkey.md` | 2 · 4 · 3 | Real NB3 404 gave Retry not Fix model (LK1), cycle dropped cards from Run (LK2), no partial run (LK3). |
| Keyboard + screen reader | `test-a11y.md` | 3 · 10 · 6 | Wires not finishable by keyboard (A1), Enter on Delete wire created a card (A2), focus lost to `<body>` (A3). |
| Small screen + French | `test-small-fr.md` | 0 · 6 · 4 | Hint off-screen (SF-1), chip overflow (SF-2), no French search (SF-4), run row not sticky (SF-6). |
| Legacy project + code steward | `test-legacy.md` | 3 · 7 · 9 | Disk-loaded Write Script not converted (L1), raw `@{script:}` downstream (L2), starters stopped writing (L3). |

Every P0 (10) was fixed in the FIX wave (`fix-prompt.md`, `fix-run.md`, `fix-wire.md`). P1/P2 status per ID is in
those three reports.

## 3. Open items

| Item | State | Detail |
|---|---|---|
| A19 input list label | partly built | `ul` has an id + `aria-label="Inputs of <card>"`; the INPUTS section toggle has no `aria-controls` (generic Section in GeneratePanel). |
| nodeSizing script-gen rules | kept on purpose | `script-gen` catalog def (legacy) and its size rules stay, pinned by fn-refine-blind / nodeSizing tests; dead UI branches were removed (ScriptNodeInspector gone). |
| NB3 "model unavailable" | proven mocked only | Route mapping tested with Google mocked; no live 404 (no spend). |
| Failed-model memory | session only | `noteModelFailure(id, failure, apiKey)` keeps `tried` per key in memory; a page reload (or HMR re-executing `runState.ts`) forgets it. The saved error text still yields Fix model after reload. |
| Card Run behind an old loop | open | Loops are refused at wire time; a loop saved before R12 still lets the CARD Run button run (tag expansion stops the cycle) while the toolbar quote blocks it. |
| Writing-mode Prompt on the card face | open | No card-face run button for a writing Prompt; Run pipeline / Run selection run it. |
| A3 focus in non-WIRE surfaces | partly built | Input list move/remove focus targets (GenerateInputList) not re-walked after the FIX wave. |
| Link wheel wedge boxes | open (cosmetic) | Wedge buttons are full 280×280 squares under their clip-path; clicks unaffected. |
| Unaddressed P2s | open | NB-01 counter over "+ Add scene", NB-08 raw port types in chooser, NB-09/10/12/13/18/19/20, A10 input-list announcements, A18 small hit targets at overview zoom, SF-7 selection bar over inspector, PWR-8 ⌘A/⌘D/⌘C/⌘V, PWR-13 undo group window — not in any FIX report. |
