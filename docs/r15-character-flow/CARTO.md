# R15 — CARTO (cartographer lane): root causes, change surface, lane split

Baseline c92bc61 (working tree clean on source; only untracked assets). Read-only analysis + one browser probe on :3010
(own headless Chrome, paid routes faked → `paid: {}`; sandbox "R15 carto sandbox" = proj-8bf3942f… draft + held-pictures
deleted, no files written). Probe script: `~/.hermes/cache/scratch/r15/carto/ch4.js`; screenshots `ch4-fresh.png`,
`ch4-after-hmr.png`, `ch4-sheet.png` (same dir).

Measured on the default scene (Import → Character → Sheet, zoom 1 at 1440×900, card model size 292×200 → drawn 198×136 at 68 %):
| card | face / preview (px) | footer | subtitle |
|---|---|---|---|
| Character | `[data-bible-card]` 184×69 inside `.nodePreview` 186×71 | `Run` (data-card-run=`open`, 35×15) + badge `1` | "Character Bible — look, references, voice" |
| Sheet | no face, preview 186×71 | `Run` (`run`) + chip "Nano Banana 2 ≈ $0.07" + badge `+` | "banana2 turnaround & expressions" |
| toolbar | `[data-run-pipeline]` width **224 px** (14rem) | | |

---------------------------------------------------------------------------------------------------------------------

## RP-1 — Run pipeline cannot re-run an up-to-date canvas

**Today.**
- `lib/pipeline/runQuote.ts:340-401 quoteRun`: per card in `orderForRun` layers: `!cardRuns` → skip "nothing to run" (357);
  Generate: `pendingRun(node, plan,'all').upToDate` → skip "done, nothing changed" (361-365); others: `isUpToDate`
  (82-90: `variants[0].meta.runKey === nodeFingerprint`, Film = `filmKey`) → skip (369-370). Paid skipped → `paidSkipped`.
- `nothingToRunReason` (426-440): `runnable === 0 && blocked === 0` → "Everything is up to date — change a card or its inputs to run again".
- `components/workshop/flow/RunTargetButton.tsx:72-74`: `nothing` → `off` → `aria-disabled`, class `rp.idle`, `run()` returns (85).
- Store `runAll` (`stores/pipelineStore.ts:2488-2525`) re-quotes, then re-checks freshness per card at run time:
  Generate `pendingRun(...).upToDate → return` (2512), paid non-Generate `isUpToDate → return` (2515).
- Generate runner does NOT refuse an up-to-date batch: `pendingRun` (runners/generate.ts:104-122) returns `{...fresh(), upToDate:true}`
  = ALL items + a NEW `batchRun`, so a forced run pays every item again — the skip lives only in quote + runAll.
**Why.** W10 FIX safety rule "never re-pay silently" was implemented as "never re-run done work"; there is no explicit-again path.
**Minimal change.**
1. `QuoteContext.again?: boolean` in quoteRun: when set, done+unchanged cards become `action:'run'`, `why:'run again'`, new flag
   `QuoteNode.again = true`; Generate priced with `plan.usdTotal`/`plan.items.length` (like `upstreamChanges`). Blockers/loops/model
   unchanged. `RunQuote.againCount`, `againUsd`. **Rule:** `needsConfirm = usd > limit || (again && againUsd > 0)` → any paid re-run is
   ALWAYS priced + confirmed, even under the $1 limit (that is the "never re-pay silently" guarantee).
2. `runAll(apiKey, { again, approvedUsd, only })`: pass `again` to quoteRun and skip the two re-checks (2512/2515) for nodes with
   `quote.nodes[id].again`; Generate still gets `approveGenerateRun(id,'all', q.usd)` (runner refuses growth > 5 %).
   Store is a hub → parent applies this 6-line patch (proposal from lane RUN).
3. RunTargetButton: when `nothing` starts with "Everything is up to date", the button stays ENABLED in an `again` state:
   label "Run again · N cards", sub "≈ $x"; click → `quoteRun({again:true})` → confirm dialog (existing `ask`) titled
   "Run N done cards again? ≈ $x" listing each card (`paidLines`) with "already done — paid again". Confirm Spend uses
   `isDeliberateConfirm(openedAt, now, e.detail)` (runQuote.ts:462 — the toolbar confirm does not use it today; gap).
   Free-only re-runs (Character/Style DNA manual runners, usd 0) may run without the dialog.
**Files.** lib/pipeline/runQuote.ts, flow/RunTargetButton.tsx, flow/RunPipeline.module.css (lane RUN); stores/pipelineStore.ts runAll (parent).
**Risks / gates.** tests/lib/r12-run-fix.test.ts:147-163 (`nothingToRunReason` strings — keep the function, add a new `againable`
helper rather than changing its text); r12-run-state.test.ts:169-200 (runTarget); w10-safety.test.ts:336-345 SOURCE gate on
RunTargetButton (`cancelRef.current?.focus()`, `ref={cancelRef}…>Cancel<`, inline `if (e.key === 'Enter') { e.preventDefault()`,
no `confirmRef`) — the again-confirm must reuse the same `ask` block; r14-fix-spend / r14-integration (quote prices, approvals);
film-fix-core-store (Film `filmKey` freshness). quoteKey (446) already includes runKey/batchRun → memo stays valid.
**Accept.** Up-to-date scene: `[data-run-pipeline]` has no `aria-disabled`, `data-run-state="again"`, label `/^Run again · \d+ cards?/`;
click → `[data-run-confirm]` visible with N `[data-run-confirm-list] li`; Cancel → 0 calls to `/api/pipeline/generate`; Spend →
calls === Σ runs in the quote (Sheet 1 → 1 call); a second click < 400 ms after the dialog opens spends nothing; no-selection label
"Run pipeline · N cards" where N = runnable cards; blocked cards still listed in `[data-run-refused]`.

## RP-2 — Run button states + width

**Today.** `flow/RunPipeline.module.css:25` `.runTarget { width: 14rem }` (R12 FIX SF-8 "toolbar never reflows"); `.labelMain`
ellipsis (27). States: `.idle` (30, nothing), `.blocked` (16) ONLY for model blocks (`modelBlockedCount`, RunTargetButton.tsx:153);
setup/loop blocks, needs-confirm and running have no style (running = spinner icon + `disabled`).
**Change.** One `data-run-state` attribute = `ready | again | nothing | blocked | confirm | running` (derived in RunTargetButton from
quote: blocked.length → blocked, needsConfirm → confirm, nothing → nothing/again, anyRunning → running) and CSS per state in
RunPipeline.module.css (keep gradient `.runBtn` for ready; amber outline for confirm; orange gradient for any blocked; neutral for
nothing; outlined teal for again). Width: `width: auto; min-width: 8.5rem; max-width: 18rem` (hug text). Optionally pure
`runButtonState(quote, anyRunning)` in runQuote.ts for a unit test.
**Files.** RunPipeline.module.css, RunTargetButton.tsx (lane RUN). **Risks.** No test pins 14rem/SF-8 (grep: none). The toolbar will
reflow by ±60 px between states — user asked for it; check CanvasToolbar at 1280 px still fits (zoom controls, History).
**Accept.** width(`[data-run-pipeline]`) = text width + padding (e.g. "Run pipeline" ≤ 150 px, not 224); each of the 6 states has a
distinct computed `background-image`/`border-color`; aria-label unchanged pattern.

## CR-1 — No Run button on Character and Character Sheet cards

**Today.** `PipelineNodeCard.tsx:1028-1044`: every non-picture card (`!picture`) except Film renders the footer
`<CardRunButton>` + `variantBadge`. `flow/CardRunButton.tsx:85-147` = button (`data-card-run`) + model chip (`[data-card-model]`,
price `≈ $x`). Character: `ownsRun` (CharacterBiblePanel registry entry) → label "Run", action `open` (probe: `runState:"open"`).
Sheet: `ownsRun:false` (StyleDnaPanel.tsx:70) → real quick run from the card with chip "Nano Banana 2 · ≈ $0.07".
**Change.** Registry flag, not a type list in the card: `NodePanelEntry.cardRun?: false` (registry.tsx, parent) set by
CharacterBiblePanel (`character-profile`) and the Sheet panel (`character-sheet-gen`); PipelineNodeCard skips `<CardRunButton>`
when `nodePanelFor(type)?.cardRun === false` and keeps the badge (or moves it, CS-1/CH-1). Model + price move to the subtitle (CS-1)
— toolbar Run selection keeps price + confirm.
**Card types with a toolbar equivalent** (= `cardRuns()` true, toolbar "Run selection" runs them): every type whose execution is
not `author`/`import`: banana-image (moodboard-gen, character-sheet-gen, location-plate-gen, prop-design, storyboard-frame,
generate, sketch-gen, keyframe-gen, thumbnail-gen), banana-image-edit (image-edit, image-to-video), banana-text (logline-gen,
dialogue-polish, prompt-craft, script-breakdown, shotlist-gen, motion-direction, dialogue-tts, music-gen, sfx-gen, montage-notes,
subtitle-gen), nb3 (nb3-edit, light-room, camera-angle, color-grade, upscale, nb3-cutout, nb3-depth, edit-time-weather,
edit-character, edit-restyle, nb3-layers, nb3-svg), expand (image-expand), manual (style-dna, character-profile,
location-profile, caption-style, overlay-text, publish), local (palette-extract, frame-interpolate, stabilize), compose (animatic,
audio-mix, format-profile; film already has no Run). Prompt in AI writing mode also runs. Cards whose button only says "Open"
(author/import: prompt, sketch, annotate, import) have no run at all. **R15 scope = character-profile + character-sheet-gen**;
natural next candidates: style-dna and the other `manual` cards (their "Run" is a free version sync).
**Risks.** w10-fidelity.test.ts:389 source-gates PipelineNodeCard (WHOLE_PICTURE_TYPES lines — untouched); w10-core grep gate
(no def.inputs/outputs reads in PipelineNodeCard). r12-run-state tests derive views, not the card. A Sheet with a setup blocker loses
its card-level "Set up" hint → keep blocker text in the subtitle/title.
**Accept.** On Character and Sheet cards: `[data-card-run]` count 0, `[data-card-model]` count 0, no "≈ $" in the card's innerText;
Generate card still has `[data-card-run]`; toolbar "Run selection · 1 card" on a selected Sheet shows "≈ $0.07".

## CS-1 — Sheet card: model name replaces subtitle; versions badge inside the picture

**Today.** Subtitle = `def.subtitle` via `importLabels` (PipelineNodeCard.tsx:754-756, rendered 939). Model + fallback text come
from CardRunButton (`cardModel(node)` lib/pipeline/runState.ts; `answeredBy` for "(fallback — the card asks for …)",
CardRunButton.tsx:96-103). Badge = footer `.variantBadge` (1033-1042, WorkshopFlow.module.css:1123).
**Change.** Small pure `cardSubtitle(node)` (new `lib/pipeline/cardSubtitle.ts`, or in runState.ts next to `cardModel`) → for
types flagged `subtitle: 'model'` (registry flag, Sheet only in R15): "Nano Banana 3 (fallback)" / "Nano Banana 2 · Google"; full
sentence in `title`. PipelineNodeCard renders it at 939. Badge: when the card has no footer (CR-1), render the existing badge
button absolutely positioned inside `.nodePreview` (bottom-right, z above `<img>`), same `data-deck`, aria-label, click →
`openInspectorTab(id,'layers')`. Footer row disappears → preview gains ~30 px.
**Files.** PipelineNodeCard.tsx + WorkshopFlow.module.css (lane CARD); runState.ts helper (lane CARD).
**Risks.** `answeredBy` needs `node.variants[0].meta.model` (Sheet runner sets `meta.model`, characterSheet.ts:166 ✓).
`.nodePreview img {object-fit:cover}` specificity note (skill: prefix face rules).
**Accept.** Sheet `[class*=nodeSubtitle]` text matches `/Nano Banana/`; badge rect inside preview rect (contains); preview height
grows by ≥ 28 px at zoom 1 vs 71 px today; badge click opens `[data-tab=layers][aria-selected=true]`.

## PT-1 — Ports collapse, hover unrolls

**Today.** `lib/pipeline/adaptivePorts.ts`: adaptive only when ≥ `ADAPTIVE_MIN_OPTIONAL = 4` optional inputs (18, 50-57) → only
Generate/Key Visual/Storyboard. Character (3 optional: script, refs, voice) and Sheet (3: character, style, ref) draw every port.
`inputRows` (68-80) = required + var + wired, then add slot, then pending-revealed rows BELOW the add slot. Wire ends:
`components/workshop/geometry.ts:23-29 inputPortPos` → `inputRowIndex` (hidden ports map to the add-slot row) via the edge source
registered at geometry.ts:7. Card height: `nodeSizing.ts:59-64 portFloor` → `inputRowCount` (at-rest rows). Card render:
PipelineNodeCard.tsx:758 + 1077-1137 (`data-port-revealed`).
**Change.** (a) Make adaptivity a def/registry choice instead of the count: `isAdaptiveType` true when count ≥ 4 OR
`def.collapsePorts === true` (set on character-profile, character-sheet-gen; parent edits catalog) — keeps r12-prompt.test.ts:163-164
(`prompt` false) green. (b) `inputRows(node, wired, pending, { unrolled })`: `unrolled` appends ALL hidden ports as `revealed`
rows after the add slot (same slot as pending), add-slot label "+N" (N = hidden count). (c) PipelineNodeCard keeps a
`hovered` state (`onPointerEnter/Leave` on the card root, plus `:focus-within` for keyboard) and passes it. Because revealed rows
come AFTER every wired row and the add slot, **wire endpoints never move** (geometry reads the at-rest rows only, unchanged), and
`portFloor` stays at-rest → hover never resizes the card; revealed rows may hang below the card (ports are absolutely positioned;
need `overflow: visible` on the card for them — check `.node` overflow). Hit tests: revealed ports are real `[data-port]` DOM
children of the card, so moving onto them does not fire the card's pointerleave and `useWireDrag` drop-on-port works.
"As many as fit" is NOT recommended: rows would depend on card height while `portFloor` derives height from rows (cycle); use
wired + required + "+N" instead.
**Files.** adaptivePorts.ts (+tests) (lane PORTS); PipelineNodeCard.tsx hover + "+N" render (lane CARD); catalog.ts flag (parent).
**Risks.** r12-prompt.test.ts:160-205 (inputRows/inputRowCount counts for Generate); w10-core grep gate (port readers through nodePorts —
keep it); EdgeLayer/useWireDrag must not read hover rows. Character card height drops from portFloor(4 rows)=… to fewer rows → older
saved cards keep their stored height.
**Accept.** Character with only `refs` wired: at rest `[data-port-side=in]` = 2 (refs + add slot "+2"); hover → 4 (+2 with
`data-port-revealed`); the `g[data-edge-id]` path end of the refs wire is identical (±0.5 px) before/after hover; card
`getBoundingClientRect().height` identical before/after hover; dropping a wire on a revealed `voice` port creates `toPort:'voice'`.

## CH-1 — Character face fills the card; badge inside the face

**Today.** `BibleCardFace` (`components/workshop/bible/BibleCardFace.tsx:29-62`) is the registry `Card` slot, drawn inside
`.nodePreview` (PipelineNodeCard.tsx:1025) with `.face { position:absolute; inset:0 }` (Bible.module.css:4). The preview is what is
left after header (46) + subtitle + footer (38) + margins (`.nodePreview margin: 6px 8px`, WorkshopFlow.module.css:1032-1044) →
measured 186×71 of a 198×136 card (52 %). Hero = 36 % width (Bible.module.css:5).
**Change.** With CR-1 (no footer) + badge inside the face: the preview gets the footer's height back (~+30 px). Add a card class
for "face cards" (`nodePanelFor(type).Card && cardRun === false` → `.nodeFaceCard .nodePreview { margin: 4px; }`) in
WorkshopFlow.module.css, and put the versions badge as a corner chip inside `.face` (BibleCardFace gets `node.variants.length` +
a button calling `openInspectorTab(id,'layers')`, or reuse the card's in-preview badge from CS-1 — pick ONE: card lane renders it
for all face cards). Optional default size bump for character-profile (`defaultHeight: 240`, catalog → parent).
**Files.** Bible.module.css + BibleCardFace.tsx (lane BIBLE); PipelineNodeCard.tsx/WorkshopFlow.module.css (lane CARD).
**Accept.** face rect ≥ 92 % of card width and ≥ 70 % of card height at default size (today 93 % × 51 %); badge rect inside face rect;
no footer row on the Character card.

## CH-2 — Inspector sections collapse/expand (Identity, Body and scale, Age, Looks, References, Voice, Style lock, Boards, Story notes)

**Today.** `BiblePanel.tsx:38-46 Section` = static `<section><h4>`; Story notes is already a `<details>` (363); jump bar `JUMPS`
(380-405, `[data-bible-jump]`). Boards = `<BibleBoards>` (421, components/workshop/boards/BibleBoards.tsx).
**Change.** `Section` → disclosure: `<h4><button aria-expanded aria-controls>` + summary line (badge = count/first value), open state
per node in a small zustand/module map keyed by node id (panel is keyed by node id, NodeInspector.tsx:774-776 — local state would
reset per card; acceptable) ; jump buttons open the target section before scrolling. **Files.** BiblePanel.tsx, Bible.module.css
(lane BIBLE). **Risks.** tests/lib/bible-panel.test.ts + r14-fix-bible.test.ts source/markup gates on BiblePanel/BibleFields (2 src
reads each — re-run). **Accept.** 9 `[data-bible-section] button[aria-expanded]`; Enter/Space toggles; jump to Boards opens it.

## CH-3 — Full real prompt with clickable chips

**Today.** Compiler = `lib/bible/compile.ts:121-136 compileBible` → `phrases[{key,text}]` in PHRASE_ORDER
(identity/scale/look/view/expression/light/style/layout) + negatives; Sheet's exact request = pure `sheetPlan`
(lib/pipeline/runners/characterSheet.ts:54). Chip language = `PromptUnrolled`/`TagTree` (components/workshop/prompt/PromptText.tsx:78).
**Change.** New `BiblePrompt` block in the bible panel: render `compileBible(bibleOf(node), {model}, style)` phrases as chips; click a
chip → open + scroll the section that owns that phrase (identity→Identity, scale→Body and scale, look→Looks…); "copy" of the full text.
**Files.** components/workshop/bible/BiblePrompt.tsx (new) + BiblePanel.tsx (lane BIBLE). **Accept.** chips count = phrases.length;
chip text joined === `compileBible(...).text`; clicking `[data-bible-phrase=look]` expands Looks.

## CH-4 — BUG: "expand" shows the old W10 panel — VERIFIED (mechanism reproduced)

**Today.** `nodePanels/CharacterPanel.tsx:199` `registerNodePanel(CHARACTER_TYPE, { Panel: CharacterPanel, Card: CharacterCard … })`;
`nodePanels/CharacterBiblePanel.tsx:9` registers BiblePanel/BibleCardFace for the same type. Registry = plain `Map.set`, last writer wins
(`registry.tsx:31-33`). Import order: `nodePanels/index.ts:13 './CharacterPanel'` then `:17 './CharacterBiblePanel'`; CharacterPanel is
ALSO imported by `PromptPanel.tsx:32` (side-effect import) and `bible/BibleCardFace.tsx:8` (for `syncCharacterVersion`).
**Browser proof (:3010).** Fresh load → `[data-node-panel=character-profile]` contains `[data-bible-panel]` ("References | Voice | Style lock |
Boards | IDENTITY …"), card face `[data-bible-card]`. The card's only "expand" control is the header `Expand to fit content`
(`fitToContent`, PipelineNodeCard.tsx:957-968; resized 198×136 → 138×226) — it does NOT change the panel. Then re-executing ONLY the
module `./components/workshop/nodePanels/CharacterPanel.tsx` (webpack `req.c` delete + `req(id)` = what Fast Refresh does when that file,
or anything it re-exports into, changes) → panel becomes **"SENT TO GENERATE | Name | Who | Look | Wearing | Prompt line … PICTURES 1 ref"**
(12 `[data-character-field]`) and the card face becomes W10 `[data-character-card]` (screenshot ch4-after-hmr.png) — exactly the user's report.
**Why.** CharacterPanel.tsx exports non-component helpers (`syncCharacterVersion`, `writeCharacter`, `addCharacterPictures`) so it is not a
Fast-Refresh boundary: an edit re-executes it (re-registering W10) and bubbles to its importers (BibleCardFace, PromptPanel, index.ts), but
CharacterBiblePanel.tsx is not invalidated, so it never re-registers → W10 wins until a full reload. The user's :3002 dev server took R14's
edits to CharacterPanel.tsx (writeCharacter → bibleEdit) while open. Any double registration is order-fragile by design.
**Minimal change.** (1) Delete the `registerNodePanel` call (CharacterPanel.tsx:199) and the W10 `CharacterPanel`/`CharacterCard` components;
move the helpers still used (`syncCharacterVersion`, `writeCharacter`, `addCharacterPictures`) to a non-UI module
(e.g. `components/workshop/bible/characterLegacy.ts` or lib/pipeline/characterRefs.ts) and re-export from CharacterPanel.tsx only if tests need
the path (tests/lib/w10-reuse.test.ts:27 imports it). (2) Remove side-effect imports `PromptPanel.tsx:31-32` and `nodePanels/index.ts:13`
(parent). (3) Registry guard: `registerNodePanel` warns in dev when a type is registered twice from a different module (parent, registry.tsx).
Optional test: source gate "exactly one registerNodePanel(CHARACTER_TYPE" across components/.
**Files.** CharacterPanel.tsx, CharacterBiblePanel.tsx, BibleCardFace.tsx, PromptPanel.tsx (2 lines) (lane BIBLE); index.ts, registry.tsx (parent).
**Risks.** w10-reuse.test.ts imports `syncCharacterVersion, writeCharacter` from CharacterPanel path; AuthoringPanels.module.css `.char*` classes
become dead (leave or delete in lane BIBLE). **Accept.** `grep -c "registerNodePanel(CHARACTER_TYPE" components -r` = 1; re-run the probe's HMR
step (re-execute CharacterPanel/its replacement) → panel still has `[data-bible-panel]`, 0 `[data-character-field]`.

## CH-5 — Click the avatar → new Import wired into refs

**Today.** Face hero (`BibleCardFace.tsx:32-35`) is a passive div; card-level drop handler `useBibleDrop` (BibleFields.tsx) adds files to the
bible; inspector "Pictures…" = `[data-bible-pick]` (BiblePanel.tsx:257) → file input → upload. Wired Import → refs is kept by
`installBibleSync` (R14). Store `spawnLinkedNode({type, newPortId, sourceId, sourcePortId, sourceSide, at})` (pipelineStore.ts:261-269,
1695+) creates + wires + places in one undo step; `paramsToFit` makes an Import `kind=picture` when wired to an image input.
**Change.** Hero becomes a `<button data-bible-hero-add aria-label="Add pictures — new Import wired to References">`; click (stopPropagation) →
`spawnLinkedNode({ type:'import', newPortId:'out', sourceId: node.id, sourcePortId:'refs', sourceSide:'in', at: left of card })` then
`requestImport(newId,'files')` (components/workshop/import/ImportPictures.ts, same call as PipelineNodeCard.tsx:802/984) so the file chooser opens immediately; an existing
wired Import is reused (`requestImport(existingId)`) instead of spawning a second. **Files.** BibleCardFace.tsx (+ small helper in
bible/bibleWrites.ts) (lane BIBLE). **Risks.** `requestImport` import path lives in PipelineNodeCard/import module (read-only use);
hero click vs card select/drag: use `onPointerDown stopPropagation` only on the button. **Accept.** one click on `[data-bible-hero-add]` →
nodes +1 (type import, kind picture), edges +1 (`out>refs`), 1 undo step removes both; after choosing a file, bible.refs +1.

## CH-6 — Character list + distinct default names

**Today.** Workshop Character starts with `emptyBible().name = ''` (lib/bible/model.ts:237-238) → face "Unnamed character";
Asset Creator names `New ${kind}` (lib/assets/assetCreatorGraph.ts:843, 988) → every one is "New character". Existing lists: Home
Asset Creator `SavedBibles` (components/home/cast/SavedBibles.tsx, /api/bibles, public/generated/bible-*.json) and Cast dialog
(cast/CastDialog.tsx, castModel.ts). Nothing lists the Characters of the open project.
**Options.** (a) **Explorer panel section "Characters"** (components/layout/ExplorerPanel.tsx, 1109 lines — already lists project
assets): rows = `character-profile` nodes of the open canvas (+ saved bibles), inline rename (`bibleEdit` name), click → select + reveal
card. (b) toolbar popover (crowded, R11 z-index rules). (c) Home only (SavedBibles) — not visible while working. **Recommend (a)** as a new
self-contained component `components/workshop/cast/CharacterList.tsx` mounted by ExplorerPanel (1 line).
Name generator: pure `lib/bible/names.ts nextCharacterName(existing: string[], seed)` (curated first-name list, never repeats a name on the
canvas, falls back to "Character 2/3…"), applied where a Character is created: store `addNode`/`spawnLinkedNode`/blueprint insert
(hub → parent hook `seedNewNode(type, nodes)`), and assetCreatorGraph.ts:843/988 instead of `New ${kind}`.
**Files.** lib/bible/names.ts, cast/CharacterList.tsx (lane CAST); ExplorerPanel.tsx mount (lane CAST); assetCreatorGraph.ts (lane CAST);
store hook (parent). **Risks.** no test pins "New character" (grep assetCreatorGraph/bible-studio tests: 0 hits);
Explorer G2 "one row per canvas node" rules. **Accept.** add 3 Characters → 3 different names, none "New character"/"Unnamed";
`[data-character-list] li` count = Character nodes; rename in the list updates the card face name in one undo step.

## SH-1 — Character Sheet inspector (Params / Edit / Layers / Info)

**Today.** Tabs from `components/workshop/inspector/tabs.ts:35-51 inspectorTabsFor`: any picture output → Params · Edit · Layers · Info
(probe: `params,edit,layers,info`). Params = `SheetSourcesPanel` (StyleDnaPanel.tsx:43-68, `replaceForm:false`) above the generic form
of catalog.ts:526-552 (Name/Appearance "if no input", layout, emotion, intensity, pose, art style, aspect, size, seed, count). Edit =
`EditPanel` (NodeInspector.tsx:570-575). Layers = versions (577+). Info = lineage (756-765).
**Change.** Own panel `nodePanels/SheetPanel.tsx` (`replaceForm:true`, `cardRun:false`, `subtitle:'model'`): sources block (existing),
then only the fields the runner reads (hide Name/Appearance when a Character is wired — today they are just labelled "not used"), Layout
as a segmented choice, Save block (SH-3), Run lives in the toolbar. Tabs: keep Params · Layers · Info; Edit becomes "make a node" only
(SH-2). **Files.** nodePanels/SheetPanel.tsx (new), StyleDnaPanel.tsx (drop the Sheet registration) (lane SHEET).
**Risks.** r14-fix-studio.test.ts:80-86 pins `registerNodePanel(CHARACTER_SHEET_TYPE, { Panel: SheetSourcesPanel` in StyleDnaPanel.tsx and
the param ids/labels → update the gate in the same lane; w7-inspector.test.ts tab ids. **Accept.** Sheet inspector shows no field the run
ignores (with a Character wired: 0 inputs for name/appearance); one Save section; no Run button inside the panel.

## SH-2 — Edit tab → node makers only

**Today.** `components/workshop/edit/EditPanel.tsx` grid of 12 tools (EDIT_TOOL_ORDER, editTools.ts); opening a tool renders RetouchPanel /
Nb3Panel forms that RUN in place (inline paid run) plus "Make a node" (`spawnEditNode`, edit/makeNode.ts:19-48: spawnLinkedNode +
setParam per field + optional mask).
**Change.** Tool button → directly `spawnEditNode(node, tool.id, makeNodeParams(tool, defaultMode, {}))` + select the new node (its own
panel has the form + run). Keep the grid, groups and keyboard roving; drop the inline forms (or keep them behind a "Quick run" disclosure if
the user wants it elsewhere — decision for the parent). Scope: all picture nodes share EditPanel, so this changes every picture card's
Edit tab, not only the Sheet. **Files.** EditPanel.tsx (+ css, editTools.ts if needed) (lane SHEET). **Risks.** tests/lib/w9-tab.test.ts
(EditPanel markup server-rendered :179-200, spawnEditNode :32) and nb3.test.ts; tab hint string in tabs.ts:47 ("run once here or make a
node"). **Accept.** clicking any of the 12 `[data-edit-tool]` buttons → nodes +1 of that type, edges +1 `sheet>image`, selection = new node,
0 paid calls; no `[data-edit-form]` rendered.

## SH-3 — Sheet "Save as" (name template + folder)

**Today.** Sheet runner (characterSheet.ts:130-170) POSTs `/api/pipeline/generate`, then `ctx.addVersion({ image: data.dataUrl })` — a data
URL; autosave ingests it later as `public/generated/imp-<sha>-v1.webp`. No name, no folder, no `meta.name/outputPath`. Generate saves through
`/api/pipeline/save-output` (runners/generate.ts:294-316: `{kind, data|url, stem, format, saveTo, folder, subfolder, originPath, projectId}`,
wx + `_2`, `checkSaveFolder` BEFORE paying at 214-216; names lib/files/outputName.ts).
**Change.** Add the Generate Save params to the Sheet def (`nameTemplate` default `{project}_{name}_sheet_{n}`, `saveTo`, `folder`,
`subfolder`, `format`) — catalog.ts:526 is a hub (parent) or move the def to `lib/pipeline/nodes/characterSheet.ts` (W7 pattern, parent edits the
merge block). Runner: `checkSaveFolder` before the first fetch; after each model answer `POST /api/pipeline/save-output` and add the version with
`image: saved.url`, `label: saved.fileName`, `meta.{name,outputPath,folder,url}`; a refused save stops the batch (Generate `SaveStop` rule).
Reuse a shared client helper (extract `postJson`/save call from generate.ts into lib/files/saveClient.ts — lane SHEET owns the new file;
generate.ts unchanged).
**Risks.** tests/lib/bible-refs.test.ts:74-97 stubs `fetch` and expects `bodies.toHaveLength(1)` for one Sheet run → filter bodies by URL
`/api/pipeline/generate` (lane SHEET edits that test); skill note "don't add extra fetches to the Sheet runner" is exactly this gate.
bible-boards (BibleBoards runs boards via `runBoardPlans`, separate path — keep it consistent or extend in a later round).
**Accept.** One Sheet run (faked generate) → 1 generate call + 1 save-output call; version `meta.name` = resolved template; file exists in
the chosen folder; with `saveTo=folder` + a forbidden folder → 0 generate calls and a "Not run" error.

---------------------------------------------------------------------------------------------------------------------

## LANE SPLIT (exactly one lane per file)

| lane | items | files owned (exclusive) |
|---|---|---|
| **RUN** | RP-1, RP-2 | lib/pipeline/runQuote.ts · components/workshop/flow/RunTargetButton.tsx · flow/RunPipeline.module.css · tests/lib/r15-run.test.ts (new) · tests/lib/r12-run-fix.test.ts (if strings move) |
| **CARD** | CR-1, CS-1, CH-1 (card chrome), PT-1 (render) | components/workshop/PipelineNodeCard.tsx · components/workshop/WorkshopFlow.module.css · flow/CardRunButton.tsx (+ .module.css) · lib/pipeline/runState.ts (cardSubtitle) · tests/lib/r15-card.test.ts (new) |
| **PORTS** | PT-1 (pure) | lib/pipeline/adaptivePorts.ts · lib/pipeline/nodeSizing.ts · components/workshop/geometry.ts · tests/lib/r12-prompt.test.ts · tests/lib/r15-ports.test.ts (new) |
| **BIBLE** | CH-1 (face), CH-2, CH-3, CH-4, CH-5 | components/workshop/bible/** (BibleCardFace, BiblePanel, BibleFields, Bible.module.css, bibleModel, bibleWrites, new BiblePrompt.tsx, characterLegacy.ts) · nodePanels/CharacterPanel.tsx · nodePanels/CharacterBiblePanel.tsx · nodePanels/PromptPanel.tsx (remove line 31-32 only) · nodePanels/AuthoringPanels.module.css · tests/lib/w10-reuse.test.ts · bible-panel / r14-fix-bible tests |
| **SHEET** | SH-1, SH-2, SH-3 | lib/pipeline/runners/characterSheet.ts · nodePanels/SheetPanel.tsx (new) · nodePanels/StyleDnaPanel.tsx · components/workshop/edit/** (EditPanel, editTools, makeNode, css) · components/workshop/inspector/tabs.ts · lib/files/saveClient.ts (new) · tests bible-refs, r14-fix-studio, w9-tab, w7-inspector |
| **CAST** (optional 5th) | CH-6 | lib/bible/names.ts (new) · components/workshop/cast/CharacterList.tsx (new) · components/layout/ExplorerPanel.tsx · lib/assets/assetCreatorGraph.ts · tests assetCreatorGraph / new r15-names |

**Hub files the parent owns (lanes send proposals):** stores/pipelineStore.ts (runAll `again`, new-Character name seeding hook) ·
lib/pipeline/catalog.ts (Sheet Save params or nodes/ merge, `collapsePorts` flags, optional Character defaultHeight) ·
components/workshop/nodePanels/registry.tsx (`cardRun`, `subtitle` flags + duplicate-registration warning) ·
components/workshop/nodePanels/index.ts (drop './CharacterPanel', add './SheetPanel') · components/workshop/NodeInspector.tsx ·
types/pipeline.ts (`collapsePorts?` on PipelineNodeDef) · docs/README/LEDGER.
**Order.** Parent lands registry flags + catalog flags + index.ts first (stubs), then lanes run in parallel; BIBLE's CH-4 fix is independent
and can ship first. Cross-lane contracts: CARD reads `nodePanelFor(type).cardRun/subtitle` and `inputRows(..., {unrolled})` (PORTS);
BIBLE's face must not render its own versions badge if CARD renders the in-preview badge (decide: CARD renders it for every face card).
