# R15 — HISTORY (historian lane): philosophy, standing rules, prior decisions per DRAFT ID

Read-only analysis of commits W7 → R14 (`c92bc61`, R13 `ddfdb2a` + R14 `c92bc61` are **local, not pushed**:
`git log origin/main..HEAD`), docs/merge/{LEDGER,BACKLOG,PROGRAM}.md, README/Design, docs/{w7..r14}/**, artifacts/**,
r14 review findings (`~/.hermes/cache/scratch/r14review/*.md`) and the code they point to. Quotes are verbatim.
"Reverses" = the R15 ask undoes a decision that was taken on purpose; it must be said to the user and the reason that
produced the old decision must be kept some other way.

## 1. Product philosophy (14 principles)

| # | Principle | Source quote | Path |
|---|---|---|---|
| P1 | "Done" means it ran — evidence, not stories | "A claim of completion quotes the real output of the gates below, from this session." / "Prove the cause first … A plausible story is not a cause." | docs/merge/PROGRAM.md §three standing rules |
| P2 | Nothing spends by surprise; price before paying, one confirm | "a 600-frame loop on a paid model must not start by accident" · "Run pipeline — Prices the whole run first, one confirm above the limit, skips done-and-unchanged paid nodes, disabled while a node runs; no double runs." | BACKLOG G2 · docs/w10-generate/RESULTS.md |
| P3 | Never pay twice for what is already saved | confirm says "N already saved are not paid again"; critic D8 "Retry re-runs (and re-pays) the items that already succeeded" was fixed as "resume without re-paying" | artifacts/w10-generate/safety-HANDOFF.md #4 · J-critic.md · commit 4823e43 |
| P4 | Run buttons must not lie; every surface tells the same truth | Hate: "Run buttons that look ready when the model/key is wrong; … card \"Generate\" pretending it can spend when inspector says Set up." · "One derivation for every Run surface: lib/pipeline/runState.ts" | LEDGER W11 block · skill R12 RUN · BACKLOG W11-4 |
| P5 | What the user sets is what the model receives | "Fix the Style DNA / Character / Character Sheet chain so what the user sets is what the model receives." · "Preview and price must equal what is sent" · "No raw `@{script:…}` token is ever sent to a model." | docs/r14-assets/PROMPT.md §0 · BACKLOG W11-1 · README "Prompts, runs and wires (R12)" |
| P6 | One canonical place per thing; no parallel editors / data models | "one action, one canonical location" · "One Drawing Studio only — never two drawing toolbars at once." · "keep it as the front door that creates the bible in the current project (no second data model)" | Design.md §1 · LEDGER "Preference — Drawing Studio merge" · PROMPT.md §8.3 |
| P7 | Every fact typed once | "≤ 26 actions, each fact typed once" · ADVOCATE-02 "The studio asks for the same fact twice" | PROMPT.md §5 · r14review/advocate.md |
| P8 | The user's data is never lost or overwritten | "Versioned, non-destructive outputs: a re-run makes a child, never an overwrite" · saves "never overwrite" (`wx`, `_2`) · "deleting a group/nodes removes them from the canvas only; their pictures stay in the project folder" · "Never delete by script." | BACKLOG G4 · w10 BRIEF §Generate · LEDGER W8 G2 · PROGRAM.md rule 2 |
| P9 | Plain words, no internal jargon, no raw ids | Hate: "Raw `@{script:uuid}` in a field they edit" · ADVOCATE-03 "Internal concept wording … \"graph\" ×4, node numbers" · "\"take\", \"alternative\", \"result\" → **Version** in UI, `variant` in code" | LEDGER W11 · advocate.md · docs/swarm/GLOSSARY.md §3 |
| P10 | A readable pipeline: the card says what the step does | "Build a **readable pipeline on the canvas** … Make *what each step does* obvious on the card and in the inspector." · disappointment: "Generate still a \"porcupine\"" | docs/w11-generate-clarity/BRIEF.md §0, §4 · LEDGER W11 Goal |
| P11 | Honest about built vs planned | "Video nodes say \"Plan only — no video processed\"" · status words "**built** = walked in the browser … **declared** … **planned**" | w10 RESULTS "Honesty" · docs/r12/RESULTS.md header |
| P12 | Every user action = one labelled undo step | "Every user action has its own history label." · W3 "One undo step for create + link." | docs/r14-assets/COMMON-B.md §Quality bar · docs/r12/SPEC.md W3 |
| P13 | Keep the workshop's own look | "The user prefers the workshop's own look (`.tbtn`, gradient `.runBtn`, opaque add-menu `rgb(34,34,40)`) over the H1 primitives' neutral Button … Keep the primitives' behaviour … and the workshop classes for the look." | arstechnicai skill §Compare against HEAD |
| P14 | Every picture tool is a node; the graph is the product | W9 title "One \"Edit\" tab; every picture tool is a node" · the merge goal: "a no-code interface for managing media with AI … around an infinite canvas in the manner of ComfyUI or Figma Weave" | LEDGER W9 · PROGRAM.md intro |

## 2. Standing user rules / preferences

**Testing style**
- "MacBook trackpad + Safari first; mouse-only when checking clicks; real pinch for zoom claims." (LEDGER Preference 2026-12-10, repeated W11 "How they test").
- Sizes: R12 walks at 1440×900, 1024×700, 820×640; R13/R14 judges at 1280×720 (docs/r12/RESULTS.md, PROMPT.md CB-13). DRAFT adds 1440×900 + 1280×720 mouse-only.
- Click paths, not URLs (advocate close-out "click paths", PROGRAM.md §round step 9; LEDGER R8.1 "author verifies with mouse clicks in the open project").
- Tests for success AND failure states (W11 "Process they asked for"; r12 SPEC §5 "vitest cases for successes AND failures").
- $0 spend in tests: every paid route faked (r12 RESULTS "0 real model calls"; COMMON-B "No spend: fake … (success AND failure shapes)"). Paid live checks only on the user's yes (BACKLOG R12-3).

**Process**
- "Expand vocabulary in MD before code; screenshot + multi-agent UI review; tests for success and failure states; update README/Design/docs; push GitHub when the round closes (only when they say)." (LEDGER W11).
- Specs are approved before build and then binding: "R14 — Character Bible: SPEC (APPROVED by the user 2026-12-16 with the defaults of §8 — binding)" (PROMPT.md title). Ambiguities are asked, with an advocate default if silent (W11 BRIEF §5).
- Round shape used R12–R14: DRAFT → analysis swarm → SPEC/PROMPT (approved) → CORE + CONTRACT → lanes with disjoint files → persona judges / review wave → FIX lanes → parent integration → docs (README, ARCHITECTURE, BACKLOG, LEDGER, GLOSSARY) → commit; push on yes.
- Backlog rows move only with quoted evidence (BACKLOG header; PROGRAM.md "Definition of done").
- Ports: :3002 is the user's server — never touch; agents :3010 (PROGRAM.md). No `npm install`, no `next build` while dev serves (skill).
- tsc ratchet: never raise (417 at R14 close, LEDGER R14). Removals via `surgeon`, one file, proof nothing imports it, after a yes (PROGRAM.md rule 2).

**Wording**
- UI = code = docs vocabulary (PROMPT.md §2 title "Vocabulary (UI = code = docs)"); retired words listed explicitly (GLOSSARY §7 "Retired by R12").
- "card" not node in the UI (r12 SPEC §0); "Version" not variant (GLOSSARY §3); "Prompt" not Script (r12 P2).
- No raw ids, no model ids in labels (`banana2` in a subtitle is the kind of jargon the user flags — catalog.ts:528).

**Look**
- Workshop classes (`.tbtn`, gradient `.runBtn`, opaque menus) — P13. Text ≥ 11 px, targets ≥ 24 px, contrast ≥ 4.5:1 (R14 a11y audit A11Y-05/09/15, R12 A14 badge "white text ≥ 4.5:1 over every gradient stop").
- Hates (Drawing Studio intake): native `<input type=color>` as main control, separate shape buttons, cut pieces not becoming layers (LEDGER Preference).
- Habits: double-click a tool → its board; Esc drops tool/selection before closing; Shift locks square/circle (same).
- Picture cards: "cursor scrub through versions; pick which version (or All N) reaches the next node's input … must stay true" (LEDGER W11 Standing; BACKLOG W11-10 "open — evidence each round").

## 3. Prior decisions per DRAFT ID

### RP-1 Run pipeline runs the whole canvas by default
- **History.** W10 critic D2 (money): "Run pipeline has no total price and no confirm" → W10 FIX: `quoteRun()` first, ONE confirm above
  `projectLimit`, "skips done+unchanged nodes (Generate: `pendingRun().upToDate` via `meta.batchKey/itemKey`; others:
  `variants[0].meta.runKey === nodeFingerprint`)", `busy` while any node runs (skill W10 FIX; commit 4823e43 "resume without
  re-paying"). R12 R2: toolbar = **run target** — "with cards selected → \"Run selection · N cards · ≈ $x\" … with none → \"Run
  pipeline\"" (r12 SPEC). R12 FIX: `nothingToRunReason` → aria-disabled + `.idle` look; the exact string is
  `'Everything is up to date — change a card or its inputs to run again'` (lib/pipeline/runQuote.ts:438). R14: runner `estimate`
  + `blocker(…, {upstreamChanges})` so Run all never under-quotes (LEDGER R14; ADVOCATE-18 P0 fixed).
- **What is already true.** With nothing selected the button already targets the whole canvas and the quote already lists
  run / blocked / up-to-date counts (`quote.summary` "… · N up to date (skipped)", runQuote.ts:399). The real gap is only the
  **up-to-date canvas → disabled** rule, plus the fact that any selection silently turns it into "Run selection".
- **Reverses?** PARTLY. "Skip up to date" was the guard for P3 (never re-pay silently). The ask needs an explicit **re-run**,
  not removal of the skip: keep skip as the default quote, offer "Run again · N cards · ≈ $x" that ALWAYS confirms (deliberate
  confirm, `isDeliberateConfirm`, focus on Cancel — W10 critic D4 "one Enter spends").
- **Must preserve.** approvedUsd/`projectLimit` (never a hard-coded $1); blocked cards never sent and never in `usd`
  (`blockedUsd` only); re-entrancy guard; Film freshness `filmKey`; `blocker` upstreamChanges rule; Generate `pendingRun`
  resume (re-running a done Generate re-pays the whole batch — say so in the confirm).
- **Dependency with CR-1.** Today the card button's `done` state titled "Run again…" (lib/pipeline/runState.ts:325) is the
  only one-click way to re-run a done card. Removing it (CR-1) while the toolbar stays disabled when up to date leaves **no
  way to re-run a Character Sheet** except the bible Boards. RP-1 re-run must ship in the same round as CR-1.
- **Backlog.** Closes none outright; touches R12-5 (card Run behind an old loop disagrees with toolbar — moot for cards that
  lose the button).

### RP-2 Run button states + width hugs its text
- **History.** R12 FIX SF-8: "fixed-width Run button: what (line 1) + price / blocked (line 2), so the toolbar never reflows."
  `.runTarget { width: 14rem … }` = 224 px (components/workshop/flow/RunPipeline.module.css:25-26). States drawn today: gradient
  `.runBtn` (ready), `.blocked` orange→red gradient (model-blocked), `.idle` grey (nothing to run, aria-disabled so it keeps its
  tooltip + focus), spinner + "Running…"/"A card is running…". **needs-confirm has no look of its own** (tooltip "asks first (over
  your $x limit)" only).
- **Reverses?** YES — the width rule (SF-8, small-screen French profile). Keep its reason: the toolbar must not jump while
  labels change (Running… ↔ Run pipeline ↔ Run selection · 3 cards) — use hug width + a min-width, put the button where its
  growth does not shift other tools, and re-measure at 1024×700 / 820×640 and in French.
- **Must preserve.** aria-disabled (not disabled) on the idle state; badge contrast A14 "≥ 4.5:1 over every gradient stop";
  aria-label = visible label + price + blocked count; workshop look (P13); no width animation for a 100+/day control
  (H1-A design-lexicon rule).

### CR-1 No Run button (and no price) on Character and Character Sheet cards
- **History.** W7: `ownsRun` "hides the inspector footer button and turns the card button into \"Set up\" (no cost-less spending
  from the card)" (skill W7). R12 R1 rebuilt it as `CardRunButton` (state + provider dot + model + price + Fix model), and R12 R2
  decided "Per-card \"Run\" stays for quick single runs and goes through the same spend guard" (r12 SPEC). Character is
  `execution: 'manual'` with `ownsRun` (bible panel) → its button only **opens** the inspector (`quickRun: !ownsRun`,
  CardRunButton.tsx:62-64); the Sheet has no owning panel → it quick-RUNS and spends from the card when ≤ the limit.
  R14 review: ADVOCATE-23 "card Run buttons 19×8 px, ports 4×4 px" at the 0.36 landing zoom; A11Y-05 (faces at 54 %) still open.
- **Reverses?** YES, R12 R2's "per-card Run stays" — for these two types. It is in line with W7 (no spending from the card).
- **Must preserve.** The status signals the button carried: `failed:model` → "Fix model" (opens the Model field with
  alternatives, R12 R1/PWR-7), `needs-setup` → "Set up first: <blocker>", "Running…", and the **fallback honesty** (CS-1). A
  card that loses its button still needs a non-button status chip. Keyboard path to run one card: X picks a focused card,
  ⌘A, toolbar Run (R13 FX-WIRE). R12-6 ("card-face run button for a writing-mode Prompt", open) points the other way — decide
  one rule for all cards, not two.

### CS-1 Character Sheet card: model name replaces subtitle; versions badge into the preview
- **History.** Subtitle is the catalog string `'banana2 turnaround & expressions'` (lib/pipeline/catalog.ts:528) — jargon
  (P9). The model line is R12 LK5: `` `${shown.short} (fallback — the card asks for ${model?.short}) · ${provider} · ≈ $x for Run` ``
  (CardRunButton.tsx:104) — shown because a limited key answered with another model. `variantBadge` (PipelineNodeCard.tsx:1035).
  R14 parent: "no variant count on Dialogue" (precedent for per-type badge rules).
- **Reverses?** No; it moves information.
- **Must preserve.** Fallback honesty ("Nano Banana 3 (fallback — the card asks for Nano Banana 2)" must not shrink to "Nano
  Banana 3"); the badge must not cover the version scrubber overlay `n/N · name` and tick strip, nor the deck "Bring picN to
  front" slivers (W11-10 regression guard: scrub + "This one | All N"); text ≥ 11 px at landing zoom (A11Y-05).

### PT-1 Ports collapse; hover unrolls; "+N"
- **History.** R12 A1/A2: adaptive ports for cards with ≥ 4 optional inputs (`ADAPTIVE_MIN_OPTIONAL = 4`,
  lib/pipeline/adaptivePorts.ts:18) = wired rows + one `+ input` add slot; "While a wire is pending, the card temporarily
  reveals all compatible ports"; card height follows visible rows (closed W11-6 "Fewer Generate port circles"). W10 core: ports
  read ONLY via `nodePorts.ts` (grep gate in w10-core.test.ts). R12 WIRE-FIX: ports are `role=button`, one roving tab stop per
  card. Character inputs = Script, Pictures, Voice samples (catalog.ts:504-506) → 3 < 4, so today they are all drawn.
- **Reverses?** No — extends A1 to a lower threshold + a hover reveal.
- **Must preserve / risks.** Hidden ports stay valid drop targets and appear during a pending wire; keyboard can reach every
  port; wire ends recomputed through `setAdaptiveEdgeSource`; hover-driven height changes move wires and the card under the
  trackpad cursor (U12 drag-jump history) and do nothing on touch; prove every port with `elementFromPoint`. Open P2s nearby:
  NB-08 raw port types in the chooser, A18 small hit targets at overview zoom (r12 RESULTS §3).

### CH-1 Character card face fills the card; badge inside the face
- **History.** R14 BIBLE-PANEL: `BibleCardFace` = hero master (else first ref "Not approved"), name, height chip
  `172 cm · 5′8″`, counts, stale chip, drop veil; "Card face is display + drop only (no buttons) so it never fights card
  selection/drag" (artifacts/r14-assets/bible-panel/HANDOFF.md). ADVOCATE-12: card title stays "Character" after naming;
  "28 reference:" clipped. Faces live in the registry `Card` slot inside `.nodePreview` (skill W10 authoring).
- **Must preserve.** `[data-bible-card][data-node-id][data-refs][data-voices][data-bible-drop=card][data-over]` (CONTRACT §5,
  walk scripts depend on them); `.nodePreview img { object-fit: cover }` specificity trap; ResizeObserver must re-run when the
  picture arrives (skill pitfalls).

### CH-2 Inspector sections expand/collapse
- **History.** `BiblePanel` sections in CB order: Identity → Body and scale → Age → Looks → References (Hero master) → Voice →
  Style lock → Boards → "Story notes (not sent to models)" (already a `<details>`, BiblePanel.tsx:363-364). ADVOCATE-10: "Boards
  are 3,188 px down a 4,737 px inspector" → fix was `SectionJumps` (References · Voice · Style lock · Boards). ADVOCATE-23:
  "Bible inspector = 291 controls". R12-1 (A19, open): the Generate "INPUTS section toggle has no `aria-controls`".
- **Reverses?** No.
- **Must preserve.** CommitText commits a dirty draft on unmount (collapsing must not lose typing — R14 FIX BIBLE); panel keyed by
  node id (ADVOCATE-07 P0); headings stay focus targets for SectionJumps; toggle = button with `aria-expanded` + `aria-controls`
  (closes the A19 pattern here).

### CH-3 Full real prompt with clickable chips
- **History.** R12 P3/P4/P6: chips, Unroll with `›› N` depth and `↻ cycle stopped`, red missing-card chip, "Show exact prompt
  (run N of M)". R14 CORE compile.ts: "fixed order `PHRASE_ORDER = identity → scale → look → view → expression → light → style
  → layout`; only SET fields are sent; a missing value drops its whole clause"; negatives go to `BananaRequest.negative` ("Avoid:"
  part); voice "never in image prompts" (PROMPT.md §3); CB-01 "identity and style each appear once".
- **Must preserve.** P5: the preview must come from the same function the runner uses (`bibleFor` / `sheetPlan`), never a
  hand-built string. Open decision: a Character has no single prompt — each consumer adds view/expression/light; show the base
  (`bibleFor` with no request) and per-board requests in Boards.

### CH-4 BUG — Expand shows the old W10 panel
- **Code read (cause hypothesis, not yet reproduced).** Two registrations of the same type: CharacterPanel.tsx:199
  `registerNodePanel(CHARACTER_TYPE, { Panel: CharacterPanel, …, Card: CharacterCard })` and CharacterBiblePanel.tsx:9
  (`Panel: BiblePanel, Card: BibleCardFace`). Registry = `PANELS.set(type, entry)` (nodePanels/registry.tsx:31-32), last wins.
  Load order is the only guard: nodePanels/index.ts:13 `import './CharacterPanel'` then :17 `import './CharacterBiblePanel'` —
  CONTRACT line 82 states it ("imported AFTER CharacterPanel … so it wins"). CharacterPanel is also imported by PromptPanel.tsx:32
  and BibleCardFace.tsx:8 (`syncCharacterVersion`), so an HMR re-evaluation of CharacterPanel.tsx re-registers the W10 panel last.
  BIBLE-PANEL HANDOFF: "CharacterPanel.tsx untouched (W10 helpers still used by tests)". Related open: STW-15 (PRE) "legacy
  Character card face adds a version on open".
- **Direction.** Move the W10 helpers to a helper module, drop the old registration (surgeon rule: one file, proof nothing
  imports the panel, user yes). Prove the cause first (P1): reproduce with an HMR edit and after a cold reload.

### CH-5 Click the avatar → connected Import wired into Pictures
- **History.** 2026-12-01: "Import nodes: click an empty one → system picker" (LEDGER). R14 CB-04: "Character accepts wired
  Imports … drop on the card works"; the panel proof: drop 3 PNG + 2 audio → "data-refs 3, data-voices 2 … **0 Import nodes
  created**" (bible-panel HANDOFF). `installBibleSync` keeps wired Import → refs/voice in the same undo step; R14 FIX BIBLE:
  "Wired sync refuses data/blob URLs"; removed wired refs recorded in `bible.excluded`.
- **Reverses?** PARTLY: the face gets an action (was "display + drop only") and pictures would arrive through an Import card
  where R14 put them straight into the bible. Decide ONE model (click and drop both via Import, or both direct) — two would
  break P6.
- **Must preserve.** One undo step for create Import + wire + upload (P12); placement rules (free card, never under the
  inspector — `newNodeSpot`); no `select()` on a press that makes the 312-px inspector cover the control (R13 band lesson);
  click vs drag discrimination on the face.

### CH-6 Character list + distinct default names
- **History.** R14 vocabulary: "**Cast** | the set of bibles in a project (Generate/Film read names, refs, voices from it)";
  Cast dialog (CB-11, `[data-cast-dialog]`), saved bibles (`/api/bibles`), lineup. ADVOCATE-06: a second "Create character"
  "silently adds a full second set … with the same name and no \"update the existing Ada Quill?\" choice". ADVOCATE-12 (title
  stays "Character"). History label exists: "Renamed character to <name>". Backlog U3 (Home counts "Characters & places",
  open), L1 ("Characters & places (subjects)", open).
- **Must preserve.** Reuse the word **Cast** (P9, no new noun); name typed once and shown on card title + face + Generate labels
  ("Reference n — {name} {tag}"); consent gate for real-person likeness (PROMPT.md §3 `consent`). Closes ADVOCATE-06/12.

### SH-1 Character Sheet inspector (Params / Edit / Layers / Info)
- **History.** Tabs from components/workshop/inspector/tabs.ts:41-50 (picture nodes: Params · Edit · Layers · Info). R14 review:
  ADVOCATE-14 "Character Sheet inspector shows its own contradicting style controls and nothing of the wired Style DNA";
  ADVOCATE-16 "Sheet sends no user picture"; ADVOCATE-17 "Sheet inspector Run is labelled \"Generate\" / \"Regenerate (stacks a
  new alternative)\" with no price". BUG-1 (template sections CHARACTER / SHEET / PERFORMANCE / STYLE / GENERATION) fixed by the
  Sheet runner.
- **Must preserve.** CB-01/CB-03 (refs labelled, `refCap(model)`), the Sheet priced in runQuote via `sheetPlan`.

### SH-2 Edit tab → node makers only
- **History.** W9 frozen brief: "picking a tool shows its form for a quick in-place run on the active picture … and a **Make a
  node** button (adds the node wired after this one, form values + mask carried)". W9 open: "Quick run of Fix flaws / Add /
  Remove still uses banana2 without a mask (the node uses NB3 + mask)" — the quick run already disagrees with its own node.
- **Reverses?** YES, W9's in-place quick run. Scope question: tabs.ts is shared by every picture node — Sheet only, or all?
- **Must preserve.** Make a node = `spawnEditNode` / `retouchToNode`, values + painted mask carried, one undo step; legacy tab
  ids `retouch`/`nb3` → `edit` (`effectiveTab`); the tab remembers each tool's last mode.

### SH-3 Save as (name template + folder) on the Sheet
- **History.** W10 Generate: tokens `{project} {node} {name} {n} {var} {date}` + `{v}` = next free version, "never overwrite;
  folder default = project folder (`<project>/Generated`), pick another (owner only), sub-folder text allowed" (w10 BRIEF);
  critic D1 (money): a refused folder found only after paying → fixed "folder checked before paying" (`lib/files/saveFolder.ts`
  `checkSaveFolder`, client-safe; never import saveOutput.ts client-side). R12 R3: "Save to beside Run, sticky". Today the Sheet
  runner adds `image: data.dataUrl` (runners/characterSheet.ts:163), so the file is only an autosave ingest `imp-<sha>-…webp`;
  bible Boards already call `/api/pipeline/save-output` (lib/pipeline/bibleBoards.ts:401).
- **Must preserve.** Folder check before any paid call; a refused save after a paid call is the money bug to test; `{v}` kept
  literal to the server; up-to-date fingerprint must decide whether a name change alone makes the Sheet "changed" (re-pay risk).

### PROC
- Precedent: R12 six-profile swarm (newbie, power, limited key, keyboard+SR, small screen+French, legacy) → FIX lanes; R13/R14
  persona judges + read-only review wave (advocate, breaker, accessibilist, steward) → FIX lanes → parent re-runs the breaker's own
  probes. Push only on the user's word; R13 + R14 are still unpushed.

## 4. Glossary — UI strings in use (reuse exactly; grep-verified in components/ or lib/)

| Surface | Exact strings |
|---|---|
| Toolbar Run (`[data-run-pipeline]`, RunTargetButton.tsx) | "Run pipeline" · "Run selection · N card(s)" · "≈ $x" (line 2) · "N blocked" badge · "Running…" · "A card is running…" · tooltip "Run the whole pipeline left → right (select cards to run only those)" · "… · N up to date (skipped)" · "asks first (over your $x limit)" · "Blocked (not sent, ≈ $x): <title> (<reason>)" · refusal "Not run: N cards are blocked" / "Not run: a model is not available to your key" + "Run the other N cards · ≈ $x" · confirm "Ask before spending more than" · reasons "Everything is up to date — change a card or its inputs to run again", "Add a card first — nothing to run", "Nothing to run" |
| Card run button (CardRunButton / runState.ts) | "Open" ("Open it in the inspector — nothing runs, nothing is spent") · "Set up" ("Set up first: …") · "Run" / title "Run again on <model> (<provider>) · ≈ $x" · "Running…" · "Retry" · "Fix model" ("The model is not available to your key … — open the Model field") · model line "<model> (fallback — the card asks for <model>) · <provider> · ≈ $x for Run" |
| Generate inspector | "Save to" · "Run first item" ("One run only — check it before paying for the batch") · "Run all · N runs · ≈ $x" / "Retry all" · "Spend ≈ $x on N runs?" + "Cancel" · "Show exact prompt (run N of M)" · "Unroll" · "Sent to <model>" · "Retry the N not saved · ≈ $x" |
| Ports / wires | "+ input" (add slot) · "Delete wire" (wheel centre) · "Prompt" (port label) · Character inputs "Script", "Pictures", "Voice samples"; output "Character" · Sheet inputs "Character", "Style", "Face ref"; output "Sheet" · port aria "Pictures output of X" |
| Character card face (BibleCardFace) | "Hero master" / "Not approved" · "Unnamed character" · "Height not set" · height chip "172 cm · 5′8″" · stale title "Made from an older hero master — run the boards again" · drop veil "Drop pictures and voice samples" |
| Character inspector (BiblePanel) | sections "Identity", "Body and scale", "Age", "Looks", "References", "Voice", "Style lock", Boards, "Story notes (not sent to models)" · jumps "References · Voice · Style lock · Boards" · "Hero", "Stale", "Default look", tags "View/Expression/Look/Light/Age", "Consent", "Likeness", "Expires" · Boards "Make lineup picture" |
| Picture-node inspector tabs (tabs.ts) | "Params" · "Edit" (hint "Edit the active picture: 12 tools … — run once here or make a node") · "Layers" · "Info"; import nodes "Pictures" · "Versions" · "Info" |
| Edit tab / Import | "Make a node" · "Pictures…" · "Folder…" · "This one \| All N" · "Add to film" |
| Nouns (GLOSSARY + PROMPT.md §2) | card · port · wire · pending wire · link wheel · add slot · run target · run state · Version (not variant/take) · Character Bible · Identity lock · Reference · Hero master · Board · Look · Age stage · Lineup · Lighting matrix · Voice profile · **Cast** · Saved versions (whole-canvas snapshots) · Prompt (never "Script" for the text card). Retired: "Asset Pack", "Write Script", "Scripts input", "Bible notes (not sent)". |

## 5. Expert-agent test methods used before, and their pitfalls

| Method | Where used | Known pitfalls |
|---|---|---|
| **User/persona agents walk the job before the spec** (restorer, comic artist, filmmaker, shop owner; concept artist, director, bible expert) | W10 users/*.md, R14 users/*.md | They must walk the real UI on :3010 and count clicks; personas re-walk as judges with their own earlier top-10 as the scorecard. |
| **Six-profile test swarm** (newbie, power, limited key, keyboard+screen reader, small screen + French, legacy data) | R12 (P0 10 · P1 38 · P2 44) | Untreated P2s pile up (R12-7). Limited-key fakes must be MODEL-aware and mimic each route's real error shape (NB3 404 has no `code`). |
| **Judges with a different instrument than the builder** ("A builder's PASS is not evidence") — MET/PARTLY/NOT MET + SHIP/FIX-FIRST vote | docs/r13-film/JUDGE.md, W8/W10 judges | Measure, don't eyeball: sample paths, real `page.mouse`/`page.keyboard`, ffprobe, `elementFromPoint` at every control. |
| **Read-only review wave** (advocate mouse-only walk, breaker, accessibilist, steward) → FIX lanes → parent re-runs the breaker's probes | R11, R14 review (4 P0 · ~19 P1 · ~50 P2) | Verify each finding (code line or probe) before fixing; several were pre-existing → backlog rows, not diff growth (skill). `locator.click()` waits on aria-disabled → use `click({force:true})` for re-entrancy probes. |
| **a11y audit instrument** `~/.hermes/cache/scratch/r13/ftj/prelude.js` `audit(roots, tag)`: contrast vs dominant pixel under text, rect, elementFromPoint exposure, name, role, aria state | R13 judges, R14 a11y | Measure at the zoom the user LANDS on (54 % / 0.36 on seeded sandboxes), not 100 %; onboarding "Skip tour" overlay can return after seeding; Esc twice before any Tab trail. |
| **Blind part-whole juries / ui-legibility (W-questions)** with sealed screenshots + ground truth | H1 (`artifacts/h1/sealed/`, docs/swarm/jury/*.json), ui-legibility-blind-review skill | Agent consensus ≠ truth: score each claim REAL / MISREAD / TASTE against truth recorded at capture time; vision misreads small text and NNBSP; confirm layout claims by measurement; reuse the SAME prompts every round. |
| **Walk scripts** (Playwright MCP, own browser per call, prelude + build.py, sandbox project, faked paid routes, request-body capture) | every round since W7 | Other agents close shared contexts → launch own browser and do create→seed→prove in ONE call; editing `lib/**` empties the canvas (reopen); HMR resets undo stacks + in-memory model failures (prove in one call); fresh contexts mint new project ids — clean every sandbox draft + held-pictures + owned `public/generated` files; a data-URL fake gets ingested as `imp-*.webp` (delete). |
| **Money probes** | W10 critic, R14 FIX spend | Count paid calls AND save-output calls in the route handler (Node side); a refused save after a paid call = the money bug; double-click / Enter-Enter on every confirm. |

## 6. Conflicts to settle in the R15 spec (summary)

1. **CR-1 + RP-1 together**: removing the card Run while "Everything is up to date" disables the toolbar leaves no re-run path → the
   toolbar must gain an explicit, always-confirmed "Run again" for up-to-date cards (P3: never re-pay silently).
2. **RP-2 reverses R12 SF-8** (fixed 224 px so the toolbar never reflows): hug width needs a min-width + measured no-jump at
   1024 / 820 px and French.
3. **CR-1 reverses R12 R2** (per-card Run stays) for two types while R12-6 asks for MORE card buttons: one rule for all cards; the
   card keeps a status chip (Fix model / Set up / fallback model).
4. **CH-5 vs R14 CB-04**: click → Import card vs drop → direct refs ("0 Import nodes created"): pick one picture-intake model.
5. **SH-2 reverses W9's in-place quick run**; tabs.ts is shared by all picture nodes — scope must be stated.
6. **CH-4** is a load-order/HMR race between two registrations — fix by removing the W10 registration (surgeon rule, user yes).
