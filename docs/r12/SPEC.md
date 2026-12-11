# Round 12 — Prompt composition, adaptive ports, model-aware Run, wire gestures

The user's request (2026-12-10, voice-transcribed) rewritten as a precise specification. Every requirement has an ID; builders, testers and the ledger refer to these IDs.

## 0. Vocabulary (definitions used in code, UI and docs)

| Term | Definition |
|---|---|
| **Card** | A node as drawn on the Workshop canvas. User-facing word ("card"); code keeps `PipelineNode`. |
| **Port** | A connection socket on a card edge. **Input port** (left) receives, **output port** (right) emits. Each has a **port type** (`text`, `script`, `image`, `image-set`, `character`, …) and a colour. |
| **Wire** (link, edge) | A connection from an output port to an input port. `PipelineEdge`. |
| **Pending wire** | A wire being created: one end fixed on a port, the free end following the pointer (`store.pendingEdge`). Started by **dragging** from a port (drag mode) or by **clicking** a port (click-to-connect mode). |
| **Link wheel** | The radial chooser (`LinkWheelOverlay`, `ChoiceWheel`) listing card types that can take the pending wire; picking one spawns a **linked card** at the drop point (`spawnLinkedNode`). |
| **Prompt card** | The single text-authoring card (type `prompt`). Holds hand-written text, `{variables}`, lists, **@tags**, and an optional AI **writing mode** (former Write Script). |
| **@tag** (prompt reference) | An inline token `@{script:<cardId>}` (legacy name kept in storage) that stands for the whole text of another, wired Prompt card. Shown to users as a named chip `@Title`. |
| **Nested @tag** | An @tag inside the text of a card that is itself referenced. **Expansion** replaces tags recursively; a **cycle** (A → B → A) stops with a visible marker, never loops. |
| **Unroll** | Showing the fully expanded text of a prompt, with each inserted part visually attributed to its source card (collapsible). |
| **Adaptive ports** | A card shows only ports that are wired, plus ONE **add slot** ("+ input") that accepts any compatible wire and routes it to the right typed port. Unused typed ports are hidden (still valid targets). |
| **Run target** | What the main Run button would run: the **selection** (one or more selected cards) or, with no selection, the **whole pipeline**. |
| **Provider** | The company/API a model belongs to (`lib/usage/providers.ts`: Google, OpenAI, Anthropic, …). **Model readiness** = whether the configured key can call the card's model: `ready`, `unchecked`, `unavailable` (last run failed with *Model unavailable*), `no-key`. |
| **Run state** of a card | `idle` · `needs-setup` (missing input/model) · `ready` · `running` · `done` · `failed:model` · `failed:other`. Drives the button label, colour and tooltip. |

## 1. Prompt composition (lane PROMPT)

- **P1 Merge Write Script into Prompt.** The `script-gen` card ("Write Script") becomes a **mode** of the Prompt card, not a separate card: Prompt gets an optional *AI writing* section (mode: Hand-written · New draft · Weave @tags · Continue · Refine; model; format; length; language). Existing projects with `script-gen` cards keep working: they open as Prompt cards (migration on load, params kept, wires re-attached to the equivalent ports). Add-node menu and link wheel show one "Prompt" entry (search terms "script", "screenplay" still find it).
- **P2 Rename.** User-facing names "Write Script" / "Scripts" / "Prompts" input become "Prompt". The Generate input port label becomes **Prompt** (multi).
- **P3 @tags shown as chips everywhere** the text is displayed (Prompt card face, Generate inspector input list, exact-prompt view): `@{script:<id>}` renders as a chip with the source card's title and colour; unknown ids render as a red "missing card" chip. Raw ids never appear.
- **P4 Nested tags + unroll.** Every displayed prompt has an **Unroll** toggle showing the expanded text, nested parts indented/attributed per source (depth marker), cycles marked "↻ cycle stopped". Collapsed view keeps chips. Pure helper in `lib/pipeline/scriptComposition.ts` (`expandTagsTree` or equivalent) with tests: depth 3, cycle, missing card, empty card.
- **P5 Interactive input list** (Generate inspector "Inputs" list, `li[data-gen-input]`): each entry shows its source card (click = select/reveal it), its chips, Unroll, and can be removed (unwire) or reordered when the port is multi. The list adapts to what is wired (only wired inputs + an "add input" affordance listing the port types still free).
- **P6 Exact prompt moves into the input list**: the "Show exact prompt (run N of M)" disclosure moves inside the Prompt entry of the input list (it is the final, unrolled text sent to the model).

## 2. Adaptive ports (lane PROMPT, catalog-level)

- **A1** Cards with many optional inputs (Generate has 9) render only wired ports + one **add slot**. Dropping a wire on the add slot (or anywhere on the card body) routes it to the first compatible free port (`portsCompatible`); if several fit, a small chooser appears. While a wire is pending, the card temporarily reveals all compatible ports (as today's hint) so precise drops still work.
- **A2** Card height follows the visible port count (`portFloor`), so the Generate card shrinks back.
- **A3** Ports read via `lib/pipeline/nodePorts.ts` only (W10 grep gate stays green).

## 3. Model-aware Run (lane RUN)

- **R1 Card button reflects the run state and provider.** "Set up" becomes a run-state button: label (`Set up` / `Run` / `Running…` / `Retry` / `Fix model`), provider dot + model short name ("● Nano Banana 3"), cost when known. `failed:model` (last error *Model unavailable…*) → amber/red "Fix model" that opens the inspector on the Model field with the error explained and the alternatives the key can reach (from `/api/pipeline/models` or the server's discovery list if exposed; otherwise the param options).
- **R2 Merge with the toolbar Run.** The toolbar Run button runs the **run target**: with cards selected → "Run selection · N cards · ≈ $x" (only those + their unmet upstream, per `quoteRun`); with none → "Run pipeline · ≈ $x". Its tooltip lists blocked cards (`failed:model`, `needs-setup`) and it refuses with a clear message instead of failing mid-run when a selected card's model is known unavailable. Per-card "Run" stays for quick single runs and goes through the same spend guard.
- **R3 Inspector run row:** the "Save to" field moves into the run row block (destination next to the Run buttons); the run buttons show the same run state; an existing error (`data-gen-error`) turns the buttons into "Fix model" (for model errors) and keeps the message attached to the field it concerns.
- **R4 Server error shape:** `/api/pipeline/generate` returns `{ error, code: 'model-unavailable', tried: [...], suggestion }` so the UI does not parse strings (keep `error` text for old clients).

## 4. Wire gestures (lane WIRE)

- **W1 Bug: stuck pending wire.** Clicking (not dragging) a port starts click-to-connect; today a left click on empty canvas does nothing (`useMarquee` returns when `wirePending`) and only a right click cancels. Fix: with a pending wire, a **left or right click on empty canvas** opens the **link wheel** at that point; the wheel gains a **Delete wire** (cancel) slice at its centre/first position; Esc cancels too.
- **W2** Drop of a dragged wire on empty canvas keeps opening the wheel (unchanged), now also with **Delete wire**.
- **W3 Auto-connect new cards.** If a wire is pending (or the wheel is open) and the user creates a card from the wheel **or from the toolbar Add node menu**, the new card is placed at the wire's end and the wire is connected to its first compatible port (`spawnLinkedNode`/`paramsToFit`). One undo step for create + link.
- **W4** Visual state: the pending wire shows a dashed end + a cursor hint "Click a port to connect · click empty space for options · Esc to cancel".

## 5. Tests and quality

- Pure logic (tag expansion tree, adaptive port routing, run state derivation, run target) in `lib/**` with vitest cases for successes AND failures (no key, model unavailable, cycle, missing card, incompatible wire, empty selection).
- Gates: tsc ≤ 417 (no new errors in touched files); `tests/lib` all green; dev log clean.
- **Test swarm with diverse profiles** (after the build): first-time user, power user (keyboard + many cards), user with a wrong/limited key (model unavailable), screen-reader/keyboard-only user, small screen (1024×700), French-speaking user. Each walks the real UI, screenshots, reports; fixes follow.
- **Docs**: update README.md (Workshop section), ARCHITECTURE.md (ports/run state), docs/merge/BACKLOG.md + LEDGER.md, docs/swarm/GLOSSARY.md (vocabulary above).
- **Push**: commit to `main` and push to GitHub `JetSetVideo/ArsTechnicAI` (exclude `public/generated/**` user files and `.ars-data`).
