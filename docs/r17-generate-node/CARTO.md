# R17 — CARTO (cartographer lane): root causes, change surface, lane split for DRAFT (GX-1 … GX-10)

Baseline: HEAD e973cd8 (pushed). Read-only map; every claim has file:line at e973cd8. GX-9 (Google option inventory) is a separate
lane (web research) and only its UI slots are mapped here.

## The user's card today (read-only, `.ars-data/pipeline-proj-1ed38934-…-draft.json`, project "New character — Asset Graph")
- 9 cards / 8 wires. Generate `835cb31a` ("Generate", stored size **384 × 375**, no `sizeBeforeFit`, never fitted) — params:
  `model:'nb3'`, `aspectRatio:'source'`, `imageSize:'1K'`, `variantCount:1`, **`format:'png'` (set by the user)**, stale `seed:-1`,
  `seedLock:false` (ignored since R16 H5), `roles:{<portrait>:'reference'}`, `nameTemplate:'{project}_{node}_{n}'`, `saveTo:'project'`,
  `__made:{of:<self>, keys:[2]}`. Wires in: Prompt → `prompt`, portrait `image-import` → `pictures`, Character → `characters`.
- 2 versions (front = newest, `activeVariantId` = v2):
  - v2 `New-character---Asset-Graph_generate_1.png` **1344 × 756 (16:9)**, 2.7 MB, today 11:52, batch `…-mxuask89`, 1 of 1.
  - v1 `New-character---Asset-Graph_generate_1_2.webp` **1152 × 864 (4:3)**, today 11:48, batch `…-mxuanh4u` (portrait then went
    to `sketch`, see `meta.from[0].port`).
  - Each version: `createdAt` (ms), `label` (= file name), `meta.{name,url,folder,outputPath,width,height,model,__prompt,vars,run,
    batchKey,batchRun,batchTotal,itemKey,doneItems[],from[],generated}`, `paramsSnapshot` (full params at run time), `layers: []`.
- What the card draws today: a 384-wide card whose face band (sentence + output line) sits above a contain-scaled 16:9 picture
  → empty bands above/below the picture (GX-3), subtitle "Done · Nano Banana 3" / "Ready · Nano Banana 3 · ≈ $0.1x" (GX-1), the
  versions badge top-right "2 versions" (2 pictured versions → `previewBadgeTop`), the scrubber strip at the bottom of the preview.
- Second Generate `6695620d` (unrun, default size, `format:'png'`, `imageSize:'2K'`, name `{name}_restored_v{v}`, wired from Annotate
  → `annotated`) — a restore starter.
- Files on disk (leave them): `public/generated/New-character---Asset-Graph_generate_1.png` (12-19 11:52),
  `…_generate_1_2.webp` (12-19 11:48), and an older `…_generate_1.webp` (12-18 11:24, not on the card any more).

## Recorded decisions this DRAFT reverses — every place that relies on them
**R16 H3 "subtitle = status · model · price" (GX-1 reverses it):**
- `components/workshop/PipelineNodeCard.tsx:276-277` (NoRunSubtitle reads `runnerOptions('generate').estimate`), `:289` (`price:` arg).
- `lib/pipeline/runState.ts:343-347` (`price?` contract doc), `:369-371` (needs-setup short form keyed on `price !== undefined`),
  `:382-387` (Ready/Done decided by `ctx.price`) — **the Done/Ready status depends on the price**, so dropping the price needs a
  replacement boolean (`pending?: boolean` = estimate.runs > 0), or "Done" shows for a changed/stopped batch.
- `lib/pipeline/runners/generate.ts:619-633` (`blocker` + `estimate` registered "for the card subtitle"; `estimate` is used ONLY by
  the card — runQuote's Generate branch `runQuote.ts:446-470` comes first and `nodeRunEstimate` `runQuote.ts:152` is skipped for
  Generate). Keep `blocker`; `estimate` may stay (harmless) but its comment must change.
- Tests: `tests/lib/r16-integrate.test.ts:111-121` (describe "H3 · Generate subtitle = status · model · price" — 4 expectations with
  `≈ $`), `tests/lib/r16-fix-money.test.ts:248` (passes `price:''` to get the short form). `tests/lib/r15-card.test.ts:12-31` already
  pins "never a price" for other cards (stays green).
- Docs/comments: `nodePanels/GenerateCardFace.tsx:5-6`, `generateFaceModel.ts:8` ("Status · model · price live in the header
  subtitle"), docs/r16-generate/SPEC.md H3, skill generate-and-spend.md "R16 handoff" (no code).
- Not on the card but also a price (keep unless the user says otherwise): panel `RequestSummary` "≈ $x per run"
  (`prompt/GenerateInputList.tsx:142`), toolbar Run (`flow/RunTargetButton.tsx`).

**R15.2 SP-2 / E5 "card icon = fit toggle" (GX-4 reverses it):**
- `components/workshop/PipelineNodeCard.tsx:302-338` (`FitIconButton`, `data-card-fit`, aria-pressed, `toggleCardFit`),
  `:1196` (Prompt header) and `:1264` (every other card) render it; `:786` header-drag guard exempts `[data-card-fit]`;
  `:511-516` `fitted` selector; `:627-633` `canFit` measure.
- `lib/pipeline/cardFit.ts:104-130` `fitToggleView`, `:132-264` memory (`markFitted`, `isCardFitted`, `clearFitMemory`,
  `toggleCardFit`, `relabelFit`, `bindFitStore`); `types/pipeline.ts:299-300` `sizeBeforeFit`.
- CSS `components/workshop/WorkshopFlow.module.css:1334-1348` `.fitIconBtn` (pressed look).
- Tests (source gates!): `tests/lib/r152-card.test.ts:54-113` (fitToggleView labels; **`<FitIconButton ` count === 2**,
  `data-card-fit={fitted ? 'fitted' : 'free'}`, `aria-pressed={view.pressed}`, `clearFitMemory(node.id)`),
  `tests/lib/r152-fix2-card.test.ts:23-118` (fitChangesSomething, isCardFitted, toggle back with nudged neighbours, and source
  regexes on the icon's `onPointerDown`, `e.detail >= 2`, `onPointerEnter={onMeasure}`, the `[data-card-fit]` drag guard,
  `markFitted(node.id, before, plan.moves.map`).
- Other entry points to the same fit (stay valid if the fit moves to the corner): `NodeInspector.tsx:384-386` and
  `LayerSystem.tsx:524-529` dispatch `ars:fit-node-content` → `PipelineNodeCard.tsx:697-704` → `fitToContent`.
- Applies to EVERY card type (Prompt, Import, Character, Sheet, Film, Edit family…), not only Generate (E5 was "everywhere").
  **Decision for the parent:** fold icon on every card (one header control, like groups) or Generate only. The map below assumes
  every card (the icon is shared code); Generate-only = a `node.type === 'generate'` branch in FitIconButton (worse: two meanings).

## GX-1 — No price on the card
**Root cause.** `NoRunSubtitle` (PipelineNodeCard.tsx:272-300) subscribes to `runnerOptions('generate').estimate` (:277) and passes
`price` (:289) into `cardSubtitle` (runState.ts:334-390), which prints "· ≈ $x" (:386-387). The face itself never prints a price
(generateFaceModel.ts:8).
**Change.** runState.ts: replace `price?: string` by `pending?: boolean` ("something left to pay"); text = `Ready · <model>` /
`Done · <model>` / `Set up first · <model>` (keep the short needs-setup form when `pending !== undefined`); title keeps "Run it from the
toolbar (Run selection) — the price and the confirm are there." PipelineNodeCard.tsx:277/289: `pending = estimate.runs > 0`
(boolean selector — cheaper re-renders than a number). Tests: rewrite r16-integrate:111-121 to "status · model, never a price"
(add `expect(text).not.toMatch(/\$/)`) and r16-fix-money:248 `price:''` → `pending:false`.
**Accept.** `[data-card-subtitle]` of a ready / done / changed Generate never contains "$"; changed-after-done reads "Ready · …".

## GX-2 — Model = a chip with a popover (card + panel top)
**Today.** The model name is only plain subtitle text (`cardSubtitle` → `model.short`, runState.ts:350) — not a button. The face
sentence has words for count/shape/size only (`faceSentence`, generateFaceModel.ts:47-67) although `GenerateFaceField` already lists
`'model' | 'textModel'` (:13) and `fieldSelector` maps them (:137-141). The panel's model is a `<select data-gen-param="model">`
(GeneratePanel.tsx:294, `ParamField` :44-100) with per-option notes from `useModelOptionNotes` (GenerateRunState.tsx:66-79:
"— not available to your key" / "· worked with your key" / "· not listed for your key" / "· listed for your key") and the failure
note `ModelFixNote` (GenerateRunState.tsx:85+). The panel's mode row shows `plan.modelLabel` as plain text (GeneratePanel.tsx:261).
**Data already there.** `MODEL_OPTIONS` (lib/pipeline/generateModels.ts:55-71: `short`, `label`, `makesFromWords`, `editsPictures`,
`maxPictures`, `ratios`, `sizes`, `thinking?`, `background?`, `hardMask`, `maskedBillSize`); key knowledge = `useKeyModels(apiKey)`
(lib/ai/keyModels.ts:244) → `served`/`worked`/`failed`, ordering `servedImageModels` (:48), `defaultImageModel` (:61),
`defaultModelReason` (:257); per-choice flags `modelChoices(node,{served,worked,failure})` (runState.ts:195-222: `tried`, `listed`,
`worked`) + `untriedAlternatives` (:230). Text mode: `textModel` options in nodes/generate.ts:72-75, `BANANA_TEXT_MODELS` names.
**Write path / undo.** `setParam(id,'model',v)` (pipelineStore.ts:1091-1103) — `model` is NOT port-driving (`portDrivingParams`
nodePorts.ts:143-150 = `mode` only) so it is one plain `set` = one undo step; its label today comes from `cardEditLabel`
(runState.ts:458-475) → "Set Generate model to “nb3”" (raw id via `shortValue`, :444-450). For a readable label call
`usePipelineStore.getState().labelLastEdit(\`Switched ${cardName(node)} to ${MODEL_OPTIONS[id].short}\`)` right after the write
(store :2115; pattern = SPEC2 E6). Switching mode (Pictures ↔ Text) stays `retypeNode` (port retype + toast).
**Where it can live.** (a) Card: add a 4th word to `faceSentence` — `with ‹Nano Banana 3›` field `'model'` (text mode: `'textModel'`),
and let `GenerateCardFace.tsx` render THAT word as `<ModelChip>` instead of `Word` (Word :90-98 opens the inspector; the chip opens a
popover). Keep the subtitle as status · model (plain) or drop the model there to avoid saying it twice — parent decision; the
w10/r15 tests read `data-card-subtitle-model` (PipelineNodeCard.tsx:293), keep that attribute. (b) Panel: the same chip replaces
`<span className={s.modeNote}>{plan.modelLabel}</span>` (GeneratePanel.tsx:261) or sits above the mode row; the `<select>` at :294
can stay as the keyboard/full path (or be replaced by the chip — keep `data-gen-param="model"` on the chip so face words,
`requestModelFix` focus (`useModelFixFocus`) and `fixModel` (:209-213) still land).
**New file.** `components/workshop/nodePanels/ModelChip.tsx` (+ css): button `[data-gen-model-chip]` + popover `[data-gen-model-menu]`
(role=menu or listbox, arrow keys, Esc, focus return), rows from `modelChoices` sorted served-first (`servedImageModels` order), each
row = `short` + one plain line from MODEL_OPTIONS ("words → picture · edits pictures · up to 13 pictures · 1K–8K · 14 shapes"),
unserved rows marked "not on your key" (`listed===false && !worked`, or `tried`). Popover placement: the card is scaled by zoom —
portal to `document.body` with `position:fixed` from `getBoundingClientRect()` (no card z-index fight; the connector instead raises
the card: PipelineNodeCard.tsx:518/1124 `connectorOpen` → z 50). Must stop pointerdown/dblclick (Word pattern :93-94), and the canvas
keyboard: Escape/arrows inside `[data-canvas-overlay]` (skill: Space in panels → `keepSpaceInPanel`).
**Accept.** Click chip → menu lists NB2, NB3 (served first, others "not on your key") with what each does; pick → one undo step
"Switched Generate to Nano Banana 2"; ⌘Z restores; the face sentence + subtitle + panel chip update; no paid call.

## GX-3 — Corner double-click = the card fits its picture; manual resize scales the preview
**Today.** Corner handles: `PipelineNodeCard.tsx:1406-1421` (8 handles; corners `onDoubleClick → fitToContent()` :1419). Resize:
`handleResizeDown/Move/Up` :706-747 (`computeResizedRect(orig, handle, dx, dy, min, e.shiftKey)` — shift = lock the CARD's aspect,
nodeSizing.ts:120-150, not the picture's), `setNodeRect` + `clearFitMemory` (:737-744). `fitToContent` :635-695 runs `planFit`
:570-625. **Root cause:** Generate is a face card (`faceCard = noCardRun && !!Card`, :482-483) so `planFit` takes the FACE branch
(:579-586): `faceFitSize` (cardFit.ts:22-27) = at least 320 × 232 (`FACE_FIT_W/H` :16-17), clamped to the current size ≤ 480 × 420 —
it never looks at the picture. The image branch (:594-606 → `computeOptimalNodeSize` nodeSizing.ts:187-230) knows the natural ratio
(img `naturalWidth` via `imgRef` :1322, else `meta.width/height`) but assumes a fixed chrome (`chromeH = 92`, :215) that does not
include the face band. `measureOverflow` (:522-526) for face cards only checks the 320 × 232 floor → `canFit` false once the face fits.
**Preview today.** The face (`GenerateCardFace.tsx:119-152`, CSS `GenerateCardFace.module.css:4-16` `.face{position:absolute;inset:0}`)
covers `.nodePreview` (WorkshopFlow.module.css:1046-1064, face cards `margin:4px`, :1158) and stacks `.band` (sentence + status +
output line, natural height) over `.body{flex:1; grid}` with `.picture{object-fit:contain}` (:116-124). So the preview ALREADY scales
with the card (contain, ratio kept) on a hand resize — what is wrong is the leftover bands: body box ratio ≠ picture ratio. The card
also draws its own `<img>` under the face (:1319-1326, contain for `WHOLE_PICTURE_TYPES` :104) + `LayerOverlay` + `VersionScrubber`.
**Change.**
- cardFit.ts (pure): `pictureFitSize({ natural:{w,h}, chromeH, chromeW, current, min, max })` → card w/h so that
  `(h - chromeH) / (w - chromeW) = natural.h / natural.w`; keep the current width when it gives h within [min.h, MAX_NODE_H 820],
  else solve from height; cap by MAX_NODE_W 860 (nodeSizing.ts:10-11). Tests pin 16:9 at 384 wide → exact height, 9:16, 1:8.
- PipelineNodeCard.tsx `planFit`: for `faceCard && active?.image` add mode `'picture'`: natural size from `imgRef`/`meta.width,height`
  (the user's v2 = 1344 × 756), `chromeH` MEASURED from the DOM = card height − `[data-gen-face] .body` height (header + band + margins
  vary with wrapping; text-mode fit already measures in a 2nd frame :671-694, reuse that pattern), `chromeW` = card w − body w. Then
  `fitWithoutOverlap` or `nudgeNeighbours` (face branch today nudges; keep nudging so the picture is never shrunk by a neighbour).
  `markFitted` keeps "Back" working for the inspector "Fit" button (NodeInspector.tsx:384, LayerSystem.tsx:528).
- Hand resize keeps the picture ratio: when the card is picture-fitted (or always for Generate with a picture — parent decision), the
  corner drag passes a `lockRatio = {natural, chromeH, chromeW}` to a new pure `resizeKeepingPicture(...)` (cardFit.ts or
  nodeSizing.ts) instead of `computeResizedRect(..., e.shiftKey)`; edge (n/s/e/w) drags free. Preview scaling itself needs no CSS change.
- Version switch: v1 is 4:3, v2 16:9 — the fit uses the FRONT version; scrubbing does not refit (say "double-click a corner to fit
  this picture" in the corner handle title, `RESIZE_HANDLES[].label`).
- Corner dblclick is reached only by mouse; keep the inspector "Fit" (NodeInspector.tsx:384) as the keyboard path.
**Tests.** r152-card / r152-fix2-card source gates on `fitChangesSomething(size, …)` and `markFitted(node.id, before, plan.moves.map`
(r152-fix2-card.test.ts:113-114) must still match after the new branch. **Accept.** User's card 384 × 375 + 16:9 v2 → dblclick corner →
the body box ratio = 1344/756 ± 1 px, no empty band (pixel probe: top/bottom rows of `.body` are picture pixels, not rgb(19,17,33));
drag the se corner → ratio kept; ⌘Z = one step "Fitted Generate to its picture" (`relabelFit` cardFit.ts:223).

## GX-4 — Top-left icon folds the card (state on the icon, like group plates)
**Today.** No per-card fold exists. `PipelineNode.collapsed?` (types/pipeline.ts:314-315, comment "Collapsed nodes render as compact
chips inside their group") + store `setCollapsed` (pipelineStore.ts:1297-1298) exist but have NO caller; `collapsed` is already in
the undo diff (`graphEdited` node compare, pipelineStore.ts:717) but `describeEdit` (:632-686) has no label for it. The card's
`folded` (PipelineNodeCard.tsx:1051-1052) means "inside a folded GROUP deck" (`foldIndex`, drawn NODE_W × NODE_H, `.nodeFolded`
WorkshopFlow.module.css:842-864, ports `visibility:hidden`) — a different thing; don't reuse that name.
**Group pattern to copy (R11).** GroupPlates.tsx:477-488 `button.clusterIcon[data-group-fold=collapsed|expanded]`, `aria-expanded`,
label `foldToggleLabel(title, collapsed)` (groupHeader.ts:32-34: "Expand X" / "Collapse X into a deck"), pointerdown stopped, click →
`toggleClusterCollapsed`/`toggleFold` (pipelineStore.ts:3014 `setGroupCollapsed`). Folded plate size `foldedPlateSize` (groupTree.ts)
with header height kept; wires to folded plates end at sockets (`foldedLaneEnd`, EdgeLayer.tsx:201-202).
**Change surface.**
- Header control: `FitIconButton` (PipelineNodeCard.tsx:307-338) becomes `FoldIconButton` (`data-card-fold="folded|open"`,
  `aria-expanded={!folded}`, label "Fold <card> to its header" / "Unfold <card>", same ⇧/⌘-pick + `e.detail>=2` guards). Both
  headers (:1196 Prompt, :1264 others). Drag guard :786 must exempt `[data-card-fold]` instead of `[data-card-fit]`. Fit moves to the
  corner dblclick only (GX-3) + inspector Fit; `fitted`/`canFit` state (:511-516, :627-633) stays for the inspector button or goes.
- State: reuse `node.collapsed` (rename the comment) or add `node.cardFolded?: boolean` (types/pipeline.ts, hub) — `collapsed` is
  already in the undo diff and in saved drafts; a new name avoids old blueprints that might carry `collapsed` (customWorkflow.ts:196 is
  GROUP `g.collapsed`, not nodes). Write = one `set` + `labelLastEdit('Folded <card>' | 'Unfolded <card>')`.
- Size: `nodeSize()` (lib/pipeline/nodeSizing.ts:43-56, 44 call sites: fit, overlap, viewFit, groups, minimap) returns
  `h = FOLDED_CARD_H` (header ≈ 8+24+6 px padding + subtitle line ≈ 50; measure `.nodeHeader`) when folded, width unchanged; `portFloor`
  (:59-63) / `minNodeSize` (:94) must not force 200 px on a folded card. Card render: PipelineNodeCard.tsx:1121-1122 height, hide
  `.nodePreview`, footer, resize handles (:1407 `!folded &&`), CardNote, deck stack.
- Ports + wires on a folded card: today every port sits at `PORT_TOP 52 + i × 22` (geometry.ts:10-35 `inputPortPos/outputPortPos`,
  card dots PipelineNodeCard.tsx:1444/1481/1516) — below a 50-px header. Folded: all inputs share ONE socket on the left edge at header
  mid-height and all outputs one on the right (like folded plate sockets, groups-and-wires.md), with a count ("3 in"); geometry.ts reads
  the fold flag; EdgeLayer needs no change (it calls the geometry helpers :160/201-202); useWireDrag.ts:176 too. Dropping a wire on a
  folded card = Connect-to chooser (`[data-add-slot-chooser]`) or unfold on hover — parent decision (simplest: drops on a folded card
  open the chooser). Wire hit-testing reads DRAWN rects (skill pitfall).
- Interaction with group decks: a folded card inside a folded group just uses the deck size (deck wins).
**Tests to change.** r152-card.test.ts:105-113 (FitIconButton count 2, `data-card-fit`, aria-pressed), r152-fix2-card.test.ts:107-118
(icon onPointerDown/onPointerEnter/onMeasure regexes, `[data-card-fit]` drag guard) — rewrite for `data-card-fold`; keep the pure
fit tests (cardFit memory) if the inspector Fit keeps "Back". w10-core grep gate (no `def.inputs` reads in port readers) applies to
geometry.ts changes. **Accept.** Click icon → card = header only (height ≤ 56 px), wires still attached at the header, icon shows
folded state (`aria-expanded=false`), click again → same size as before; one undo step each, labelled; Generate keeps running while
folded (status in the subtitle).

## GX-5 — The exact prompt on the card (beginning) and at the top of the panel (full, open)
**Exact source (one).** `generatePlan(...).items[i].prompt` (lib/pipeline/generatePlan.ts:784-800): image mode = shared lines
(`sharedLines(vars, regionMode)`: Prompt words, Instruction, Characters/Style/Location phrases, regions, "Avoid: …") + the
"Pictures attached, in order: …" list (`pictureListFor` :665-678; `sharedLines` :679); text mode = task + lines + documents + pictures + reply format.
Wired Prompt text is unrolled there: `wiredFill` (:468-474) = `wiredPromptVars(i.source, nodes, edges)` (lib/pipeline/promptVars.ts:181,
tags built from `expandTagsTree` scriptComposition.ts:316) → `replaceTags` (promptVars.ts:218) → `fillTemplate` (wired `{var}`s); list
vars are filled per item (`fillVars` :263). The runner sends exactly `item.prompt` (runners/generate.ts:434 NB3 `prompt: item.prompt`,
:446 generate route) and stores it on each version as `meta.__prompt` (:510) — the user's v2 `__prompt` = "A Renault 1910 car in the
street of Paris in a realistic colour style\nCharacter: Louis-Robert, 35 years old; brown eyes." (so the card can show "what was sent"
for an old version too). UI plans come from `planFromGraph` (lib/pipeline/planCache.ts) — the same plan as toolbar/panel.
**Panel today.** `RequestSummary` (prompt/GenerateInputList.tsx:117-145) = `<details data-gen-exact>` CLOSED by default, summary
"Show exact prompt + N pictures" (`requestSummary` :68-84), body "Words of run 1 of M:" + `<pre data-gen-prompt>{first.prompt}</pre>` +
every picture sent (all runs) + documents + "Sent to <model> · ≈ $x per run" (:142). Placed 3rd in the panel (GeneratePanel.tsx:265),
after the output line and the Make radios.
**Card today.** The face shows no prompt (generateFaceModel.ts:47-117: words, status, output only).
**Change.**
- generateFaceModel.ts (pure): `FacePlan.items[].prompt` + `faceModel(...).prompt = { head, full, runs }` where head = first ~140 chars
  of `items[0].prompt` cut at a word, `…` when cut; for a blocked plan with no items → null (the question line already says what is
  missing). GenerateCardFace.tsx: a 2-line clamped `<p data-gen-face-prompt>` under the sentence, a button that opens the panel's
  prompt (`openGenerateField(id,'prompt')` — add `'prompt'` to `GenerateFaceField` :12-14 and `fieldSelector` :137).
- **Perf gate (skill Gates):** the face model is JSON-compared per plan (GenerateCardFace.tsx:46-52) so that "a keystroke upstream
  rarely changes the face" (PERF-01). With the prompt on the face, EVERY keystroke in a wired Prompt re-renders every downstream face.
  Clip the head BEFORE comparing, and re-measure keystroke→frame at N=50 (≤ 40 ms, `~/.hermes/cache/scratch/r16/perf/run1.js`).
- Panel: `RequestSummary` → an always-visible first section "What will be sent" (open by default, foldable via GX-8's remembered
  sections), full `items[0].prompt` + run switch when runs > 1 (‹ run 2 of 6 ›, each run's own `items[k].prompt`), the picture list,
  the docs. Drop the word "Show". Keep `data-gen-exact`/`data-gen-prompt` attributes (walk hooks). tests/lib/r16-panel.test.ts:52/56
  pin the summary TITLE "Show exact prompt + 5 pictures + 1 document" → update; :124 pins the panel ORDER (output line → Make →
  `<RequestSummary` → status → Inputs → …) → update to GX-8's order.
- The "≈ $x per run" line (:142) is a price in the panel, not on the card: GX-1 leaves it (parent may drop it for one price truth).
**Accept.** Card shows "A Renault 1910 car in the street of Paris in a realistic colour style Character: Louis-Robert…" (expanded
@tags, no raw `@{script:…}`); panel opens with the full text visible without a click; byte-equal to the request body (fake route
capture `JSON.parse(body).prompt`).

## GX-6 — Defaults: PNG; formats and sizes as chips
**Today.** `lib/pipeline/nodes/generate.ts:95-96` `format` default `'webp'`, options WebP / PNG / JPEG (select, Save section,
GeneratePanel.tsx:347, image mode only); `imageSize` default `'1K'` (:54-56, select; NB3 adds 8K); `aspectRatio` default `'source'`
(:50-53); `variantCount` from `kit.variantCountParam` (:66). Ext: `outputFormat()` (lib/files/outputName.ts:130-131, unknown → webp) →
`generatePlan.ts:656-657` `ext`; save encode `lib/files/saveOutput.ts:259-266` (png `compressionLevel:6`; webp lossless when the source
picture is lossless; jpg flattens transparency — `background:'transparent'` needs PNG/WebP, nodes/generate.ts:64); bare stems default
to webp in `nextFreeNames` parsing (saveOutput.ts:355-361) — the face passes `stem.ext` (outputName.ts:170), fine.
**Re-pay check (must not).** `format` is in `NOT_SENT` (runners/generate.ts:122) and Save-section params are dropped from
`batchParams` (:123-133); `itemKey` (:101) hashes only what is sent. `legacyItemKey` (:114-119, R10–R15 stamps) hashes `item.ext`, but
it is computed from the STORED `format` and `defaultParams(def)` (catalog.ts:1288) writes every default into a card's params at
creation (pipelineStore.ts:1031, :1865; blueprints blueprintBridge.ts:846) → every existing card already stores `format` (the user's
two Generate cards store `'png'`). Changing the def default only affects NEW cards → no key changes → **no re-pay**. Proof test: a
card with stored `format:'webp'` + done items → change default → `pendingRun().upToDate` stays true; a card made with defaults →
`format:'png'` stored, `quoteRun` 0 calls after a done run.
**Disk cost.** PNG ≈ 8× WebP for the user's picture (2.74 MB vs 0.35 MB, `public/generated/New-character---Asset-Graph_generate_1*`);
mention on the chip title.
**Change.** nodes/generate.ts:95-96 default `'png'`, option order PNG · WebP · JPEG (+ help "PNG keeps every pixel; WebP ≈ 8× smaller;
JPEG has no transparency"). Panel: Format + Size (and Shape) as radio chips (`radioStep` + `s.chip` pattern, GeneratePanel.tsx:246-260)
with `data-gen-param` kept on the group; the face's size word already exists (generateFaceModel.ts:61-65); add a format word to the
output line? — the output line already ends in `.png` (outputLine). Starter `blueprintBridge.ts:619` sets `format:'png'` already.
**Accept.** New Generate → panel shows PNG selected, Size 1K selected, alternatives one click; output line `….png`; existing cards
unchanged; 30-item done batch → change format → Run = 0 calls (rename rule H6).

## GX-7 — Browse every picture the card made (batch, when, where, open in Explorer)
**Data per version (all already stored).** `NodeVariant.createdAt/updatedAt` (ms), `label` (= file name), `version`, `meta.name`,
`meta.url` (`/generated/<file>` = Library) or `meta.outputPath` + `meta.folder` (real path; other folders), `meta.width/height`,
`meta.model` (answered model → `answeredBy`, runState.ts:240), `meta.__prompt` (exact words sent), `meta.vars`, `meta.run`,
`meta.batchRun` (`<cardId>-<base36 time>` — an id, NOT an ordinal: number batches by distinct `batchRun` in `createdAt` order),
`meta.batchTotal`, `meta.batchKey`, `meta.itemKey`, `meta.doneItems[]`, `meta.from[]` (lineage: node/variant/port), `paramsSnapshot`.
Card ledger `params.__made = {of, keys}` (runners/generate.ts:179-190 `madeKeys/withMade`, keys only — no file names). Writer: runner
runners/generate.ts:501-515 (`ctx.addVersion` meta). **Cap:** Generate keeps 24 versions (pipelineStore.ts:422-424 `variantCap`) — older
pictures leave the card (files stay in `public/generated`); "every picture this card made" beyond 24 has no list today (the Explorer
shows generated versions one row each, `canvasPictureFiles` lib/pipeline/canvasPictures.ts:623, only for versions still on a card).
**UI today.** `VersionScrubber` (components/workshop/VersionScrubber.tsx:29-118, shared with Import): ≥ 2 pictured versions → hover
across the picture flips versions, label "2/2 · <name>", click = make it the front (`selectVariant`), switch "This one | All N"
(`setOutputAll`). No date, no batch, no folder, no keyboard path. Versions badge `[data-preview-badge]` "2 versions" →
Versions tab (PipelineNodeCard.tsx:1355-1372). Deck cards behind the card (:1147-1190, hover peek, click = front). Versions tab
(`components/workshop/LayerSystem.tsx`, inspector id `layers`): per version "Created / Updated" (`fmtDate` :439, :543-544). History
labels "Ran Generate — N new versions" (runState.ts:480). Explorer reveal: no API — `useFileStore().selectPath` (stores/fileStore.ts:717)
+ `expandPath` (:731) + `filesListingPicture(roots, src)` (canvasPictures.ts:335, row paths listing a picture) + the Explorer open state
in AppShell.tsx.
**Change.**
- NEW pure `lib/pipeline/versionInfo.ts`: `versionRows(node)` → `{id, n, of, batch: k, batchOf, pictureInBatch, at: createdAt, name,
  where: 'Library' | folder, url, path, w, h, model, prompt}` (batch ordinal from `batchRun` order; legacy versions without
  `batchRun` = their own batch). Tests with the user-scene shape (2 versions, 2 batches).
- NEW `components/workshop/nodePanels/GenerateVersionStrip.tsx` (Generate face, under the picture): ‹ › buttons + "2 / 2 · Batch 2 ·
  today 11:52 · Library · New-character…_1.png" + "Show in Explorer" + "Make front". Keyboard reachable (unlike the hover scrubber).
  The face draws it (GenerateCardFace.tsx `.body` area) — the shared VersionScrubber stays for Import (it is under the face, z 3).
- NEW `components/layout/explorerReveal.ts`: `revealInExplorer(src)` = open Explorer + `expandPath` parents + `selectPath(row)`;
  versions already dropped by the 24-cap have no row → say "kept in Library as <name>" (no row).
- Versions tab rows get the same fields (LayerSystem.tsx) — optional, TABS lane file.
**Accept.** User's card: strip reads "2 / 2 · Batch 2 of 2 · 19 Dec 11:52 · Library · New-character---Asset-Graph_generate_1.png",
‹ goes to "1 / 2 · Batch 1 of 2 · 11:48 · …_1_2.webp"; "Show in Explorer" selects that row; front switch = 1 undo step "Picked
version 1 of Generate" (cardEditLabel runState.ts:487); no paid call.

## GX-8 — Panel hierarchy: 5 foldable sections, remembered per card type; inputs grouped by kind
**Today (GeneratePanel.tsx:235-371, top → bottom).** (1) output line `[data-gen-out]` :241-244 · (2) Make radios Pictures|Text +
`plan.modelLabel` :246-262 · (3) `<RequestSummary>` closed `<details>` :265 · (4) running/Stop or "model not available" button
:268-280 · (5) Section **Inputs** :283-287 (`GenerateInputList` + `AddInputChips` `<details data-gen-add-input>`) · (6) Section
**Picture/Text** :290-326 (model, shape+size, thinking, background, how many + formula, **Save to** + folder, **Instruction**) ·
(7) Section **Save** :329-349 (file name + tokens + names, sub-folder, **format**, ask-before-spending) · (8) checks :351-360, errors,
"Last saved" :368-370. `Section` (:103-120) = local `useState(start)` → resets on every card switch (the inspector is keyed by node);
opens itself on a face-word request (`subscribeGenerateField` :106-109); `data-gen-section={title}`, aria-controls (A19 done).
**Asked order.** 1 What will be sent (exact prompt + pictures — GX-5) · 2 Inputs · 3 Model & picture options (model chip GX-2, shape,
thinking, background, how many) · 4 Output (format, size, name, where = Save to/folder/sub-folder, ask-before-spending) · 5 Results
(GX-7 version rows). Size moves from Picture to Output per the DRAFT (parent may keep it with shape — it is a model option and
changes the price; flag it).
**Fold memory pattern.** Bible: `components/workshop/bible/bibleSections.ts:36-64` zustand `useBibleSections` — per CARD id, session
only, `DEFAULT_OPEN` + `FOLD_WHEN_EMPTY`, `revealSection`. GX-8 wants per card TYPE and remembered: NEW
`components/workshop/nodePanels/panelSections.ts` (zustand `persist`, key e.g. `ars:panel-sections`, `{[type]:{[section]:boolean}}`,
`isOpen(type, key, default)`, `setOpen`, reveal = open without persisting a choice). Section titles stay `<button aria-expanded>`
with `hidden` bodies (r15-bible.test.ts:70-76 forbids `<details>` in BiblePanel only; GN-7 A19 pattern).
**Inputs by kind (data).** Ports (nodes/generate.ts:25-35): prompt, pictures, sketch, annotated, characters, location, style, palette,
documents. Rows are sorted by port order only (GenerateInputList.tsx:199-272); each row = port dot + label + source + text/regions,
role radios on picture rows (:258, `RoleRadios` :147-186, hints `PICTURE_ROLE_HINT` pictureRoles.ts:36-41 shown only as `title`).
Kinds to group: **Text** (prompt, documents; + the Instruction field, today in Picture :325), **Pictures** (pictures port, roles
Subject/Reference; annotated = "Picture + notes"), **Sketch** (sketch + `sketchStrength` :285), **Characters** (characters,
location), **Style** (style, palette — DRAFT does not name it; keep as its own group or under Pictures), **Layers** = the overlay
`AssetLayer`s of a wired picture version — the plan sends them (`base.layers` generatePlan.ts:772-777: own non-mask layers + Annotate
mask regions) but the panel shows only region lines on Picture + notes (:259-263) → list layer names/kinds per picture row,
**Results reused** = a row whose `i.source.type === 'generate'` (an earlier Generate's output wired in; a card cannot take its own
output — loops refused, `wouldCloseLoop` wireGesture.ts). One plain line per kind/role (from `PICTURE_ROLE_HINT` + new hints).
Distinct looks: family colour strip already on rows (`--family-color`, :231; family map typeFamily.ts).
**Tests.** r16-panel.test.ts:122-128 pins the ORDER string list (`data-gen-out ` → `aria-label="Make"` → `<RequestSummary` → status →
`title="Inputs"` → model → … → `title="Save"` → nameTemplate) — rewrite for the new order; :136-143 input-row regexes
(`{v?.image && <div className={gs.inputThumb}`, `pictureRow && <RoleRadios`, `addMakerCard(node.id, c.port, c.maker)`,
`<details className={gs.addInput}`) — keep or update with the grouping.
**Accept.** Five section headers in that order; fold "Inputs" on card A → open card B (another Generate) → Inputs folded; reload →
still folded; a face word still opens its section.

## GX-9 — Every Google option (slots only; the inventory is its own research lane)
Options live in ONE value-free table `lib/pipeline/generateModels.ts:18-71` (`ModelOptionSet`) → def params `nodes/generate.ts:40-98`
→ plan `generatePlan.ts` (`ratioFor/sizeFor/thinkingFor/backgroundFor`, `PlanCall` fields only when ≠ default — itemKey hashes `call`,
skill R16 MODEL) → bodies `lib/nb3/ops.ts` (Interactions) and `pages/api/pipeline/generate.ts` (generateContent) →
`lib/pipeline/bananaModels.ts` ratios/sizes. Panel shows them via `modelTakes` (GeneratePanel.tsx:299-300). Any new option: add to the
table + def (visibleWhen model) + plan (sent only when set) + body + a test that the body carries it and an UNSET option leaves
`itemKey` unchanged (no re-pay for done cards). "Nano Banana Pro" / "Nano Banana 2" ids must come from Google's current docs + the
ListModels probe (`/api/providers/google/models`), never invented.

## GX-10 — R16 leftovers
- **Panel hint greys.** `.fieldHelp{color:#62627a}` and `.sectionCount{color:#62627a}` (WorkshopFlow.module.css:1707, :1714) =
  **3.0:1** on the inspector #171723 (3.14 on the card #131121) — fail. `.note/.dim/.modeNote #8d8da6` (GeneratePanel.module.css:3-4,
  :23) = 5.49:1 pass; `.fieldLabel #9a9ab2` 6.46 pass. Fix: #62627a → ≥ #8d8da6 (shared by EVERY panel's help text).
- **Prompt "Save" button.** PromptPanel.tsx:296-299 `<button className={wf.tbtn} disabled={!payload.text.trim()}>Save` (snippet save);
  `.tbtn:disabled{opacity:0.4}` (WorkshopFlow.module.css:52) drops it under 4.5:1 when the Prompt is empty. Fix locally (aria-disabled
  + a readable disabled style in AuthoringPanels.module.css, + a title saying why) rather than the global `.tbtn:disabled` rule.
- **Link wheel colours.** `WorkshopFlow.tsx:74-76` `stageColor = settings.appearance.stageLaneColors[stage] || STAGES[stage].color` →
  `LinkWheelOverlay colorOf={stageColor}` (:354-359) → `linkWheelSlices` (flow/LinkWheelOverlay.tsx:16-35, slice per STAGE, colour =
  stage hue) → `ChoiceWheel.tsx:267/365/409` `--stage-color`. Fix: slices neutral + item icons `typeFamilyColor(type)` (the Add menu
  rule, K9), or slice colour = family of what the slice makes.
- **Lanes/plates stage tint (decide: neutral).** Same `stageColor` feeds `LaneFrames` (flow/LaneFrames.tsx:47) and `GroupPlates`
  (flow/GroupPlates.tsx:335/362 `--stage-color`) — WorkshopFlow.tsx:289 (lanes), :299 (plates); :235 feeds the toolbar's lane list. One change: pass a neutral `colorOf` (keep the user's
  `stageLaneColors` setting only if they set one — decide) ; the card keeps `--stage-color` (PipelineNodeCard.tsx:1124) for chip
  hover tints (GeneratePanel.module.css:19 `.chipOn` uses `--stage-color` too).
- **Model failure UI (raw text + one fix).** Card face prints `node.error` raw, 2-line clamp (GenerateCardFace.tsx:129-130 `.failed`);
  panel: a reason button (GeneratePanel.tsx:276-280) + `ModelFixNote` (GenerateRunState.tsx:85-133: head, raw message, "Tried: …",
  "Server suggests: …", one button PER untried alternative). Ask: plain sentence + ONE fix ("Use Nano Banana 2" = first of
  `untriedAlternatives`, runState.ts:230; else "Add a key that can call it"), raw text behind a "Details" disclosure. With GX-2 the
  fix can open the model chip menu instead.
- **Role explanations** — see GX-8 (one plain line per role/kind; `PICTURE_ROLE_HINT` exists, only as a tooltip today).

## LANE SPLIT (exactly one lane per file; other files → `artifacts/r17-generate-node/<lane>/proposals.md`, exact anchor → replacement)
| Lane | Items | Files (owned) |
|---|---|---|
| **MODEL** | GX-1 (subtitle text), GX-2 (chip + menu), GX-10 one-fix wording helper | lib/pipeline/runState.ts · NEW components/workshop/nodePanels/ModelChip.tsx + ModelChip.module.css · lib/ai/keyModels.ts (served-first order helper only) · tests r16-integrate.test.ts (H3 block :111-121), r16-fix-money.test.ts (:248 only), NEW r17-model.test.ts |
| **OPTIONS** | GX-9 (research + table), GX-6 (PNG default, option order, help) | lib/pipeline/generateModels.ts · lib/pipeline/nodes/generate.ts · lib/pipeline/generatePlan.ts · lib/pipeline/bananaModels.ts · lib/nb3/ops.ts · pages/api/pipeline/generate.ts · NEW r17-options.test.ts (incl. "PNG default never re-pays") |
| **FACE** | GX-5 card, GX-7 strip + reveal, GX-2 chip placement on the face, GX-10 card failure line | components/workshop/nodePanels/GenerateCardFace.tsx · generateFaceModel.ts · GenerateCardFace.module.css · NEW nodePanels/GenerateVersionStrip.tsx (+css) · NEW lib/pipeline/versionInfo.ts · NEW components/layout/explorerReveal.ts · tests r16-card.test.ts (:44-54 pin the sentence words — a 4th model word changes them), NEW r17-face.test.ts |
| **FRAME** | GX-3 (corner fit to picture, resize keeps ratio), GX-4 (fold icon + folded render), GX-1 call site (:277/:289 → `pending`) | components/workshop/PipelineNodeCard.tsx · lib/pipeline/cardFit.ts · components/workshop/WorkshopFlow.module.css (also takes LOOK's 2-line grey fix) · tests r152-card.test.ts, r152-fix2-card.test.ts, NEW r17-frame.test.ts |
| **GEO** | GX-4 geometry (folded size, one socket per side), GX-3 pure resize-keeping-ratio | lib/pipeline/nodeSizing.ts · components/workshop/geometry.ts · NEW r17-geo.test.ts |
| **PANEL** | GX-5 panel top, GX-6 chips, GX-8 sections/groups/roles, GX-2 chip at panel top, GX-10 panel failure note | components/workshop/nodePanels/GeneratePanel.tsx + GeneratePanel.module.css · components/workshop/prompt/GenerateInputList.tsx · nodePanels/GenerateRunState.tsx + .module.css · NEW nodePanels/panelSections.ts · tests r16-panel.test.ts, NEW r17-panel.test.ts |
| **LOOK** | GX-10 wheel/lanes/plates tint, Prompt Save, hint greys (via FRAME proposal) | components/workshop/WorkshopFlow.tsx · components/workshop/flow/LinkWheelOverlay.tsx · components/workshop/ChoiceWheel.tsx · components/workshop/flow/LaneFrames.tsx · components/workshop/nodePanels/PromptPanel.tsx · nodePanels/AuthoringPanels.module.css · NEW r17-look.test.ts |
| **PARENT (hub)** | contracts, fold state, labels | stores/pipelineStore.ts (`toggleCardFold(id)` one set + label "Folded/Unfolded <card>", `describeEdit` case; nodeSize re-export) · types/pipeline.ts (`cardFolded?: boolean`, or repurpose `collapsed` — decide) · lib/pipeline/catalog.ts (none expected) · nodePanels/registry.tsx (none expected) · docs |

**Contracts to freeze first (parent).** `cardSubtitle({…, pending?: boolean})` (price removed; accept and ignore `price` during the
wave) · `ModelChip({ node, apiKey, placement:'card'|'panel' })` · `FaceModel.prompt?: {head, full, runs}` + `GenerateFaceField 'prompt'`
· `versionRows(node): VersionRow[]` · `pictureFitSize(...)` (cardFit) + `resizeKeepingPicture(...)` / `foldedSize` / folded port sockets
(GEO) · `usePanelSections(type)` · `PipelineNode.cardFolded`. Read other lanes' new fields duck-typed (R16 rule).

## ORDER
1. **Parent:** confirm the open decisions (fold icon on every card vs Generate only; reuse `collapsed` vs `cardFolded`; Size in
   Output vs Picture; keep the panel's "≈ $ per run"; neutral lanes/plates even if the user set lane colours) → types + store
   `toggleCardFold` → freeze contracts.
2. **Wave A (pure, parallel):** MODEL, GEO, OPTIONS (GX-9 research first; GX-6 default is a 1-line change + test, land early).
3. **Wave B (UI, parallel, against A's contracts):** FRAME (needs GEO), FACE (needs MODEL chip + versionInfo), PANEL (needs MODEL chip
   + panelSections), LOOK (independent).
4. **Parent integrate:** tsc ratchet (last measured 417), tests/lib green, perf gate (Prompt typing with 50 Generate faces ≤ 40 ms/key —
   GX-5 puts the prompt on every face), mouse walks 1440×900 + 1280×720 with every paid route faked + counted (0 calls for: model
   switch, fold, fit, PNG default, version browse), blind judges before/after, the user's draft untouched.
