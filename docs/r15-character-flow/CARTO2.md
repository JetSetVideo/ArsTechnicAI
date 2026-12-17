# R15.2 — CARTO2 (cartographer lane): root causes, change surface, lane split for DRAFT2

Read-only (working tree mid-FIX-wave, baseline c92bc61 + uncommitted R15). User draft read READ-ONLY with python
(`.ars-data/pipeline-proj-1ed38934…-draft.json`, data URLs never printed). Repro scripts (pure, no browser, no spend):
`~/.hermes/cache/scratch/r15/carto2/ch9a.ts`, `ch9c.ts` — run with
`deno run -A --sloppy-imports --import-map=~/.hermes/cache/scratch/r15/carto2/im.json <file>` from the repo.
No browser probe was needed: both bugs reproduce on the pure functions, and the user's draft shows the same state.

**User scene, as stored (savedAt 11:16):** Style DNA → Sheet; Character `ebe74ef4` (title "Character",
`params.name = "New character"`, `params.bible.name = "New characte"`, `bible.refs = []`, version label/text
"New characte — 35 years old", updatedAt **09:45:59**); legacy `image-import` `8a0150d2` (title "Portrait_Louis_…",
`variants[0].image` = **data URL** 11 687 chars, `meta.ingest.source = "explorer"`) wired `image → refs`. The Sheet version
(09:19:38) was made from `bibleRefs: ["ref-mxrafnum211zx"]`, prompt "Reference 1 — New character reference (imp-6b43…webp)
… Character: New character" — so at 09:19 the bible **had** the wired ref and the full name; both were lost between 09:19
and 09:45:59. R14 commit c92bc61 is 09:57: R14 FIX (STW-03) and the W10-panel HMR bug (CH-4) were live on :3002 in that window.

---------------------------------------------------------------------------------------------------------------------

## CH-9a — "New characte" — VERIFIED (mechanism reproduced; cause already deleted, residue remains)

**Cause.** The OLD W10 `CharacterPanel` (HEAD `components/workshop/nodePanels/CharacterPanel.tsx`, shown instead of the bible
panel by the CH-4 HMR double-registration) had a **per-keystroke controlled input bound to `params.name`**:
`<input value={val('name')} onChange={e => writeCharacter(id, {name: e.target.value})}>` (HEAD :113-117). R14 changed
`writeCharacter` (HEAD :44-53): a card that STORES a bible is edited through `bibleEdit(..., b => applyLegacyPatch(b, patch))`
(lib/bible/legacy.ts:65-86) — the bible changes, **`params.name` never does**. So the field's value never moves: one Backspace
writes `bible.name = "New characte"` and the input snaps back to "New character" (looks untouched); typing "r" writes
"New characterr". The card face / Explorer / version read `bibleOf()` = the bible → "New characte"; `params.name` keeps the
stale legacy value. The bible existed because bibleSync stored one when the Import was wired (fromLegacy copy, name "New character").
Repro (`ch9a.ts`): `{"fieldShowsAfter":"New character","bibleName":"New characte","paramsName":"New character"}`, then
`{"afterTypingR":"New characterr","fieldShows":"New character"}`.
**Ruled out.** CommitText (bible/BibleFields.tsx:29-80) commits `live.current.draft` from the last render on blur/unmount —
no off-by-one; `cleanName` (cast/castListModel.ts:29) slices at 60 (`NAME_MAX`, = `BIBLE_LIMITS.name`); names.ts never renames
a non-placeholder ("New characte" is not in `PLACEHOLDERS`, names.ts:19) and never truncates; `fromLegacy` copies `p.name` whole.
**Today.** CharacterPanel.tsx is deleted in the working tree (R15 BIBLE CH-4, `git status: D`), so the writer is gone. Residue:
(1) the user's bible keeps "New characte" (only the user can say the right name — do not auto-repair); (2) `params.name`
(and every legacy flat key: gender/appearance/wardrobe/age/role/voiceStyle/accent) silently diverges from the bible on every
card that stores one; readers that still use it: `characterRefs.ts:61` (only without a bible — OK), Sheet fallback
`SheetPanel.tsx:224` / `characterSheet.ts:240` read the SHEET's own `params.name` (a different card — OK), the catalog param
`name` is `promptable` (catalog.ts:512) so blueprints/Asset Creator `setParam(name)` on a bible card are ignored silently.
**Minimal change.** (a) `withBible` (lib/bible/legacy.ts:53) mirrors `params.name = bible.name` (and drops nothing else) so the
two can never disagree again — one place, every bible write goes through it (store `bibleEdit`, bibleSync, characterNames).
Old cards keep their stale value until their next bible write (no load-time write, CB-05). (b) Source gate test: no
`params.name`/`setParam(…'name'…)` write for `character-profile` outside lib/bible + characterNames.ts. (c) Card header/inspector
show the same name (CH-13). (d) Say to the user: "New characte" came from one Backspace in the old panel; rename it once.
**Accept.** unit: `withBible(n, {...b, name:'Mara'}).params.name === 'Mara'`; browser: rename in inspector → card title, face,
Explorer row, version label, `params.name` all equal.

## CH-9b — subtitle repeated in the header

**Cause.** `NoRunSubtitle` (PipelineNodeCard.tsx:181-205, R15 CR-1/CS-1, uncommitted) renders `sub.text` plus a hidden
`<span className="sr-only"> — {sub.title}</span>`. For a card with no model (Character), `cardSubtitle` (runState.ts:315-350,
default branch) returns `title === text === base` = "Character Bible — look, references, voice", so the accessible name /
innerText / copy read it twice (the `title` tooltip repeats it a third time).
**Status.** Already fixed by the FIX wave in the working tree (PipelineNodeCard.tsx:203: span only when `title !== text`).
Remaining: the Character's subtitle is the static def text (catalog.ts:499) — useless next to a face that says the same; with
CH-13 the header line becomes `<name> · #ID` and the subtitle should carry the STATUS only (needs setup / N references /
"1 picture waiting for the library", CH-9c). **Accept.** header `innerText` contains each phrase once; `[data-card-subtitle]`
title attribute absent when equal to text.

## CH-9c — wired legacy data-URL picture → "0 references" forever — VERIFIED

**Causes (two).**
1. **Live producer, not only legacy data:** the canvas drop handler `useCanvasDrop` (components/workshop/flow/useCanvasInput.ts:136-213)
   still creates LEGACY `image-import` cards and stores `ingestImage(...).dataUrl` as the version image and `params.file`
   (lines 177-179, 203-205) — for files AND for Explorer drags, even when the Explorer asset already is a library file
   (`asset.path` `/generated/imp-6b43…webp` exists on disk, 8 390 B, Dec 9). That is exactly the user's card
   (`meta.ingest.source = "explorer"`).
2. **Refusal + drop:** `reconcileWiredOutcome` (lib/bible/edit.ts:110-147, R14 FIX STW-03) refuses non-storable URLs
   (`isStorableUrl` :31-34) → `refused` toast once per session (bibleSync.ts:41-59) — AND `keepRef` (:129) DROPS an
   existing wired ref whose wire now carries a data URL. That is how the user's working ref `ref-mxrafnum211zx` (used by the
   09:19 Sheet run) vanished at the first store write after STW-03 hot-reloaded. Repro (`ch9c.ts`):
   `{"wiredRefs":1,"refsAfter":0,"refused":["imp-6b43-Portrait.webp (not a library file yet)"]}`.
3. **The promised rescue never happens:** edit.ts:28-30 says "once the source is a library file (autosave ingest, re-import)
   the ref follows it". The only "autosave ingest" is the held-pictures recorder (hooks/useCanvasPictures.ts:268-296): it
   uploads a COPY (`imp-afe2c…-imp-6b43…webp`, recorded in `.ars-data/held-pictures-proj-1ed38934….json`, key
   `data:11687:cab25cad`) for the Explorer "kept" rows but **never rewrites the node** — the Import keeps its data URL, so the
   ref never comes back.
**Safe ingest path (recommended).** One async, idempotent store action (hub) `promoteLegacyPicture(nodeId, variantId)`:
data URL → `POST /api/import/picture` (same call as `uploadImportPicture`, components/workshop/nodePanels/importFlow.ts:69, with
`x-ars-project`; reuse the recorder's already-uploaded URL when the held-pictures record has the same key) →
`updateVariant(node, v, { image: url, meta: {...meta, name, width, height, promotedFrom: 'data'} })` + `params.file = url`.
bibleSync then sees a storable URL and adds/keeps the ref in the SAME write (existing BRK-04 "ref follows its version").
Triggers: (a) bibleSync's refusal path (instead of only toasting: schedule promotion of the refused wired versions, then toast
only if the upload fails); (b) `useCanvasDrop` stops making data URLs: Explorer assets with a `/generated/` path become a
unified `import` (kind picture) version pointing at that URL (no re-encode, no new file); dropped files go through
`importInto` (importFlow.ts) like the Import card. Undo: the promotion is a data move, not a user edit — label it
"Moved <file> into the library" via `pendingEditLabel` (or merge into the wire's step when triggered by wiring). Never on load
synchronously (async after `isLoadingProject` ends; no write when the upload fails). Never delete the data URL before the
server answered. Card face/subtitle states "1 picture waiting for the library…" while pending, "1 picture could not be added:
<reason>" on failure (never "0 references" silently).
**Also fix:** `keepRef` must KEEP a wired ref whose source temporarily carries a data URL (or keep it until promotion
finishes) — dropping already-accepted refs is data loss (P8).
**Files.** lib/bible/edit.ts, lib/pipeline/bibleSync.ts, components/workshop/flow/useCanvasInput.ts, NEW
lib/pipeline/legacyPictures.ts (pure: which versions need promotion; reuse map from held record) + client helper (lane INGEST);
store action (parent). **Risks.** tests/lib/r14-fix-bible.test.ts pins STW-03 refusals (keep the refusal for blob URLs and when
upload fails); every test fixture using `image-import` data URLs (19 files list `image-import`) must not start uploading
under vitest (gate on `typeof document` + injected uploader); skill: data-URL fakes are ingested as imp-* — walks must clean them.
**Accept.** Open the user-shaped scene (sandbox copy): within 3 s the Import's version is `/generated/imp-…`, the Character
shows 1 reference with the right name, the ref keeps its id if it existed, undo history has one "Moved … into the library"
step; Explorer drag of a library picture onto the canvas creates 0 new files and a version whose image starts with `/generated/`.

## SP-1 — hollow = not connected, filled = connected (every port)

**Today.** One render path for card ports: PipelineNodeCard.tsx:1216-1279; state class from `portLook()` (:117-134):
`portOn` when `portConnected()` (:813-815, edges by side) and no wire is being drawn; `portLive/portReady/portDim` while
picking. CSS (WorkshopFlow.module.css:1195-1271): **inputs** `.portIn` = tinted core (14 % colour) + pastel ring, `.portIn.portOn`
= filled → nearly the rule already, but unwired is not truly hollow. **Outputs** `.portOut` = ALWAYS filled vivid
(:1221-1230); `.portOut.portOn` only adds glow (:1236-1240) → wired and unwired outputs look the same (the user's "Sheet"
output). Add slot (`.addSlot`, prompt/PromptComposition.module.css:5-27) = dashed hollow "+" / "+N" pill (not a port of a type).
Folded cards hide ports (`.nodeFolded .port {visibility:hidden}`, :851). Folded plates draw lane cycles (flow/LaneFrames.tsx:135)
= already hollow (`.laneCycle`, no `.laneCycleEmpty` rule) vs filled `.laneCycleOn`. Group border widgets (flow/GroupPorts.tsx)
exist only for crossing wires (always connected).
**Change (CSS + one attribute).** `.port` base for BOTH sides = hollow: `background: #10101e; border: 2px solid var(--port-color)`;
`.portOn` (both sides) = `background: var(--port-color)` (+ the output glow kept on `.portOut.portOn`). Keep pastel ring tone
only if contrast ≥ 3:1 on #10101e. `portLive` filled (the wire is attached to it). Revealed rows (PT-1 unrolled) are unwired →
hollow by construction. Add `data-port-wired="true|false"` on each port div (walk + test hook). Out-of-scope note: hover scale
1.45 unchanged.
**Files.** WorkshopFlow.module.css (port block), PipelineNodeCard.tsx (attribute) — lane CARD2. **Risks.** no test pins
`portOn`/port colours (grep tests: 0). Contrast of a hollow 12 px ring at overview zoom (A18 small targets) — measure at 0.36.
**Accept.** for every `[data-node] [data-port]:not([data-add-slot])` at rest: computed `background-color` = port colour ⇔ an edge
touches (side, port id); else rgb(16,16,30). Same check on Generate (adaptive), Character (collapsePorts, hovered), Prompt
(var ports), Film, Import outputs.

## SP-2 — one header control: the icon IS "fit to content"

**Today.** Non-Prompt header (PipelineNodeCard.tsx:1018-1059): passive `<span nodeIcon>` + title box + optional "Expand version
stack" (`canFanStack`) + "Expand to fit content" `scriptHeaderBtn` (`Maximize2`) shown only when `hasOverflow` and not folded.
Prompt header (:938-990): icon span + title input + Unroll + Expand-to-fit + deck button. `fitToContent()` (:363-469) is a
ONE-SHOT (no state, no way back except Undo); face cards use `faceFitSize` + `nudgeNeighbours` (lib/pipeline/cardFit.ts),
others `computeOptimalNodeSize` + `fitWithoutOverlap`; corner double-click = same fit (:1176); other entry points dispatch
`ars:fit-node-content` (LayerSystem.tsx:528, NodeInspector.tsx:364). Group pattern to copy: GroupPlates.tsx:476-488
`button.clusterIcon[data-group-fold]` aria-expanded + label from `foldToggleLabel` (lib/pipeline/groupHeader.ts:32).
**Change.** Replace the icon span by `<button data-card-fit aria-pressed={fitted} aria-label title>` on every card (both header
variants); delete the separate Expand-to-fit buttons (keep the version-stack button). State: **fitted** = the card is at the
size the last fit gave it. Store `node.sizeBeforeFit?: {width,height}` (types/pipeline.ts + store, hub): set by fit, cleared by
any manual resize; toggle off = `setNodeRect(sizeBeforeFit)` + clear (one undo step "Back to free size: <name>"). Pure view
helper in cardFit.ts `fitToggleView({fitted, overflow, faceNeedsFit})` → `{pressed, label, disabled}`: free+overflow →
"Fit <name> to its content"; fitted → "Back to free size"; free+no overflow → aria-disabled "Already fits its content".
Title adds the mouse shortcut "(or double-click a corner)" — there is no key shortcut today; do NOT take F/N// (film keys).
Icon look = group icon (raised vs pressed-in), ≥ 24 px hit box (pad), stopPropagation on pointerdown (header drags still move).
**Files.** PipelineNodeCard.tsx, WorkshopFlow.module.css, cardFit.ts (lane CARD2); types + store fit toggle (parent).
**Risks.** tests/lib/r15-card.test.ts pins faceFitSize/fit; w10-core grep gate (no def.inputs reads); header drag start
(:555/564 ignore `button` targets — icon becomes a button, so a press on the icon no longer starts a drag: acceptable, same as
groups). **Accept.** 0 `[aria-label="Expand to fit content"]`; every card has one `[data-card-fit]` inside the header; click →
size changes + `aria-pressed=true`; click again → original size ±1 px; one undo step each.

## CH-8 — one input connector: "connected" vs "can add" (on top of PT-1)

**Today (PT-1, uncommitted R15).** `inputRows(node, wired, pending, {unrolled})` (lib/pipeline/adaptivePorts.ts:87-109): rows =
required + var + WIRED inputs, then ONE add row `{kind:'add', free, hidden, label:'+N'}` (collapsePorts types: Character,
Sheet), then hidden ports as `revealed` rows while hovered/focused or while a compatible wire is pending. Card render
PipelineNodeCard.tsx:1181-1246: add slot `[data-add-slot][data-add-slot-count]` ("+2" pill + label "+2 inputs"), click →
`clickAddSlot(nodeId, free)` (prompt/addSlot.tsx:57-61) → `AddSlotChooser` lists FREE ports; picking one STARTS a wire from that
input (`pick()` :75-87) — the user must then go find a source card. Wired rows show only the port label (no source name).
Wire ends: geometry reads the at-rest rows only (`inputRowIndex` :117-123, hidden ports sit on the add row).
**Change.**
1. Pure `connectorModel(node, nodes, edges, stage)` in adaptivePorts.ts → `{ wired: [{port, sources:[{nodeId, title}]}],
   addable: [{port, makers: LinkCandidate[] }] }`; makers = `linkCandidates(port.type, 'output', def.stage)` (catalog.ts:1449)
   filtered to a short preferred list per type: `image-set` → Import (paramsToFit sets kind=picture), `audio` → Import (kind
   audio), `script`/text → Prompt, `character` → Character, `style` → Style DNA; first = default.
2. The "+N" slot opens a CONNECTOR popover (extend AddSlotChooser, same file, same keyboard roving/Esc rules) with two
   labelled groups: **Connected** — each wired input + its source card title ("Pictures ← Portrait_Louis…"; click = select +
   reveal that source); **Can add** — each addable input as a row that is (a) a drop target (a pending wire dropped on the row
   → `completeEdge(node, port.id, …)`), (b) "Connect a card…" (today's behaviour: start a wire from it) and (c) one button per
   maker "Add Import" / "Add Prompt" = `spawnLinkedNode({type, newPortId: maker.portId, sourceId: node.id, sourcePortId:
   port.id, sourceSide: 'in', at})` (store :1720; one undo step "Added <Type> to <name> <Port>"), placed LEFT of the card in the
   visible canvas (reuse the FIX wave's placement for the avatar Import — not under the Explorer); for `refs` reuse
   `spawnRefsImport` (bible/bibleWrites.ts:161) so the file chooser opens (CH-5 behaviour).
3. Card at rest unchanged (wire ends fixed). Hover-unroll stays (D8). Wired rows' `title` gains the source: "Pictures — from
   Portrait_Louis…".
**Vocabulary.** Character port label "Script" contradicts the glossary ("Prompt", never Script, for the text card) — rename the
port LABEL to "Story" or "Prompt" (catalog, parent; port id `script` unchanged).
**Files.** adaptivePorts.ts, components/workshop/prompt/addSlot.tsx (+ PromptComposition.module.css), PipelineNodeCard.tsx
(lane CARD2); catalog label (parent). **Risks.** r12-prompt.test.ts:160-205 + r15-ports.test.ts (inputRows counts; keep
inputRows unchanged, add a NEW function); Generate also uses the add slot ("+ input") — same popover there is fine but must keep
the R12 A3 refocus; spawnLinkedNode returns null when `paramsToFit` fails → show the reason, never a dead button.
**Accept.** Character with refs wired: popover lists Connected 1 (with source title) + Can add 2 (Script/Story, Voice samples);
"Add Import" on Voice samples → nodes +1 (import kind audio), edges +1 `out>voice`, 1 undo step, new card fully on screen;
dropping a pending Style DNA wire on the Sheet's "Style" row wires `toPort:'style'`; wire ends of existing wires ±0.5 px.

## CH-10 — colours that show colour

**Today.** Model: `skinTone?: number` (Monk 1-10, lib/bible/model.ts:184; clamp `BIBLE_LIMITS.monk`, :59),
`eyes?: string`, `hair?: string` (free words). UI (bible/BiblePanel.tsx:110-117): `<Select label="Skin tone (Monk)">` with
options "Monk 1…10" (no swatch, jargon), `CommitText` "Eyes", "Hair". Writes `setField` (bible/bibleModel.ts:114-124). Prompt:
`identityPhrase` (lib/bible/compile.ts:33-37) → "skin tone Monk 3, green eyes, auburn hair". No Monk colour data anywhere in
the repo (grep "monk": only model/compile/bibleModel/BiblePanel). Colour inputs elsewhere are native `<input type=color>`
(LightProps.tsx:68 + hex field = the closest pattern); the user dislikes a native picker as the MAIN control (HISTORY §2 Look).
**Change.**
1. Data: NEW `lib/bible/colours.ts` (pure): `MONK_SCALE` = 10 `{ step, hex, name }` from the published Monk Skin Tone scale
   (skintone.google; verify the hex values against the source before landing — e.g. 1 `#f6ede4` … 10 `#292420`) with plain names
   ("1 — lightest" … "10 — deepest"); curated named swatches for eyes and hair (≈ 12 each, name + hex); `nearestNamed(hex, list)`.
2. Storage (additive, legacy-safe): keep `eyes`/`hair` WORDS (they are what the prompt sends); add optional
   `colours?: { eyes?: string; hair?: string; skin?: string }` = `#RRGGBB` (validated in `normalizeBible`). Picking a swatch
   writes BOTH the word (its name) and the hex; typing a word clears the hex unless it still matches; a custom hex with no name
   writes `nearestNamed` as the word. Skin keeps `skinTone` (step); `colours.skin` only for a custom non-Monk tone.
3. Prompt impact: **none for existing bibles** — compile reads the same words/step, hex is never sent (a hex in a prompt is not
   reliably understood). Optional wording change "skin tone Monk 3" → "light skin (Monk skin tone 3 of 10)" CHANGES the text →
   every Sheet/board fingerprint with a skin tone changes → Run pipeline lists them as changed (priced, confirmed above the
   limit). Decide before building (parent); default: keep the phrase byte-identical.
4. UI (BiblePanel): "Skin tone" = radio group of 10 round swatches (24 px, `role=radiogroup`, arrow keys) + "Not set"; tooltip
   + visible help "Monk skin tone scale — 1 = lightest … 10 = deepest"; Eyes / Hair = swatch row + plain name + hex field
   (+ "More colours…" opening the native picker as a secondary control). History labels "Set <name> eye colour to green".
**Files.** NEW lib/bible/colours.ts + model.ts (`colours` field, normalize) (lane MODEL); BiblePanel.tsx, bibleModel.ts,
Bible.module.css (lane BIBLE-UI). **Risks.** bible-panel.test.ts / r14-fix-bible.test.ts markup gates on BiblePanel (Select
label "Skin tone (Monk)" not pinned — grep tests: 0); contrast of light swatches on the dark panel (ring outline).
**Accept.** 10 swatches with computed background = MONK hex; picking eyes "Green" → bible `eyes:"green"`, `colours.eyes:#…`,
compileBible text unchanged vs typing "green"; one undo step per pick; no native picker opened by a swatch click.

## CH-11 — a Character can be anything (kind, size, states, particularities, looks over time, relations)

**Today.** `CharacterBible` v1 (model.ts:173-201): person-only: name, gender, identityLock (3-12 permanent traits), heightCm,
headsTall, build, ageYears, `ageStages[] {id, years, delta?, heightCm?}`, skinTone/eyes/hair, appearance, `looks[] {id, name,
makeup, hair, wardrobe, dirt}` + activeLookId, voice, consent, refs (+ `tags.age`, `tags.look`), notes (role/personality/want/
need/arc), excluded. Requests (`BibleRequest`, :215-) choose `age` and `look`. Compile phrases (compile.ts): identity
("Character: <name>, N years old, <gender>; skin…, eyes, hair; appearance" + identity lock + age-stage sentence), scale
("172 cm (5′8″) tall, 7.5 heads tall, athletic build"), look.
**Consumers of bible fields (grep, every file):** read `bibleOf/compileBible/bibleFor/bibleLine/normalizeBible/emptyBible`:
lib/bible/{compile,legacy,model,refs}.ts · lib/pipeline/{bibleBoards,bibleSync,characterRefs,generatePlan}.ts ·
lib/pipeline/runners/{characterSheet,dialogueTts,lightRoom,nb3}.ts · lib/assets/{assetCreatorGraph,bibleFiles}.ts ·
pages/api/bibles/index.ts · stores/pipelineStore.ts · components/workshop/bible/{BibleCardFace,BiblePanel,bibleWrites,promptView}.ts(x) ·
components/workshop/boards/BibleBoards.tsx · cast/{castListModel,characterNames}.ts · lineup/lineupModel.ts ·
nodePanels/{LightRoomPanel,SheetPanel}.tsx · voice/VoiceProfile.tsx · components/home/cast/castModel.ts.
Field-level: `ageStages` → compile, bibleBoards (ages board), runners/lightRoom, assetCreatorGraph, BiblePanel, bibleModel,
BibleBoards, LightRoomPanel; `heightCm` → compile, lineup.ts, bibleBoards, bibleFiles, assetCreatorGraph, AssetCreatorStudio,
castModel, SavedBibles, CastDialog, ProportionScaleChart, assetCreatorStore, BiblePanel, BibleCardFace, bibleModel, lineupModel,
LineupBoard, pages/api/bibles/lineup; `headsTall/skinTone/eyes/hair/identityLock` → compile, BiblePanel, bibleModel
(+ assetCreatorGraph for identityLock); `activeLookId` → castModel, assetCreatorGraph, BiblePanel, bibleModel. Tests:
bible-model, bible-compile, bible-consumers, bible-boards, bible-studio, bible-panel, r14-fix-bible.
**Change (additive; `v` stays 1; `normalizeBible` tolerant; absent = today's person behaviour).**
- `kind?: 'person'|'animal'|'creature'|'object'|'vehicle'|'other'` (absent = person). Field sets per kind in a pure table
  (`KIND_FIELDS` in NEW lib/bible/kinds.ts): person = today; animal/creature = species word, size, colours, no Monk;
  object/vehicle = material/colour list, size dims, no age/voice by default.
- Size: keep `heightCm` (the lineup's unit); add `lengthCm?`, `widthCm?` + `sizeUnit?: 'cm'|'m'|'in'|'ft'` (display only;
  ONE parser in lineup.ts like `parseHeightText`). Lineup for any kind = its largest dimension.
- **States & evolutions**: NEW `states?: { id, name, order, years?, delta?, heightCm?, marks?: string[], lookId? }[]`
  generalising ageStages. Compatibility: `ageStages` stays the stored field for age states (no rewrite on load); a pure
  `statesOf(bible)` = age stages (as states named "At N") + named states, ordered — every NEW reader uses statesOf; the 8 old
  readers keep working untouched. `BibleRequest.state?: id` → compile adds the state sentence like the age-stage sentence
  ("Same character after the battle: loses the left hand. Keep the identity lock.").
- **Particularities**: identityLock = permanent ("never change"); state-bound marks live in `states[].marks`. No new list.
- **Looks over time**: `Look.stateId?` (worn from that state); boards/Generate pick `lookFor(bible, req.look ?? lookOfState)`.
- **Relations**: `relations?: { id, kind: string, to: { nodeId?: string; savedId?: string; name: string } }[]` ("sister of",
  "owner of"); never sent to image prompts (story only; shown in Full prompt as "not sent"); a relation to a canvas card shows
  that card's current name, falls back to the stored name when the card is gone.
- Compile impact: with `kind` absent, every phrase must stay BYTE-IDENTICAL (golden test on bible-compile fixtures) — otherwise
  every Sheet/board fingerprint changes and Run pipeline re-prices all Characters. New kinds: identity head "Character:" →
  "Subject: <name>, a <species|object word>"; scale uses length/width ("4.5 m long, 1.8 m wide"); heads-tall person only.
  `bibleLine` (version text / `{var}` fill / Generate "Characters:") likewise unchanged for persons.
**Files.** lib/bible/model.ts, compile.ts, legacy.ts, lineup.ts, NEW kinds.ts/states.ts (lane MODEL); BiblePanel sections
"Kind", "Size", "States over time", "Relations" (lane BIBLE-UI); boards/LightRoom/assetCreatorGraph adopt `statesOf` LATER
(optional; not needed for compatibility). **Risks.** normalizeBible clamps/filters (unknown fields would be DROPPED on the next
write if not added to normalize — must add every new field there first); /api/bibles size cap 2 MB fine; saved bibles v1 load
unchanged. **Accept.** old drafts: `compileBible` output identical for all fixtures; a vehicle bible compiles without "years
old"/heads; a state request adds exactly one sentence; relations never appear in `sheetPlan().prompt`.

## CH-12 — Character library (project · app-wide) + Explorer shows the entire list

**Today.** Saved bible = `public/generated/bible-<slug>-<id>.json` (lib/assets/bibleFiles.ts: `SavedBible {v, id, name, owner,
savedAt, bible, studio?}`, summary for lists); routes pages/api/bibles/index.ts (GET = this OWNER's only; POST writes + owner
sidecar `.bible-…owner.json` naming the project from `x-ars-project`, :105-107), [id].ts (GET/DELETE), lineup.ts. Client:
components/home/cast/studioBridge.ts (`listSavedBibles/saveBibleFile/loadSavedBible/deleteSavedBible`). Used ONLY on Home:
AssetCreatorStudio save (:369) + SavedBibles.tsx list/load. **The workshop cannot save or place a saved bible.** Explorer
"Characters" (cast/CharacterList.tsx, mounted at ExplorerPanel.tsx:1046 under `tab === 'local'`) = Character cards of the OPEN
canvas only (`characterRows`, castListModel.ts:13-19). There is no "project vs app library" notion: a saved bible is app-wide
per owner; the sidecar only records where it was saved from. Character drafts of other projects are not indexed anywhere.
**Change.**
1. `SavedBible` gains `scope: 'project'|'library'` + `projectId?` (absent/v1 = library); `bible.savedId?` on a placed card links
   it to its file (MODEL adds the field; LIBRARY owns bibleFiles.ts).
2. API: `GET /api/bibles?projectId=` returns `{ library: […], project: […] }` (owner-filtered as today); NEW
   `GET /api/workspace/characters` = Character cards of EVERY project draft (`.ars-data/pipeline-*-draft.json`, server-side
   light parse: project id/name, node id, bible name, hero url, savedId; cached by mtime — drafts are ~0.8 MB) — read-only.
3. Explorer "Characters" becomes one list with 4 groups: **On this canvas** (today's rows, rename, reveal) · **Saved in this
   project** · **Other projects** (read-only rows, "in <project>") · **Library** (app-wide). Each row says where it is linked /
   saved (projects using its savedId, file folder) and has "Place on canvas" (store action `placeCharacter(saved, at)`, hub:
   adds a `character-profile` with the bible + savedId in one undo step "Placed <name> on the canvas", visible-canvas spot).
4. BiblePanel gains "Save to this project" / "Save to the library" (+ "Update saved copy" when savedId exists); refuses with the
   names of non-library refs (`bibleFileProblems`) — which CH-9c makes rare.
**Files.** lib/assets/bibleFiles.ts, pages/api/bibles/**, NEW pages/api/workspace/characters.ts, components/workshop/cast/**,
components/home/cast/{SavedBibles.tsx,studioBridge.ts} (lane LIBRARY); BiblePanel buttons (lane BIBLE-UI, calling LIBRARY's
client helper); store `placeCharacter` (parent). **Risks.** tests r14-fix-bible / bible-studio pin /api/bibles shapes (GET list
→ keep `bibles` key as the union for old callers); owner rules (another owner's ids never revealed); Explorer G2 "one row per
canvas node" rules for files are separate (characters are not file rows). **Accept.** with 2 projects + 1 library bible: the
section shows 4 groups with correct counts; "Place on canvas" → +1 Character with that name and refs, 1 undo step; "Save to this
project" in project A is not listed under "Saved in this project" in project B but appears under "Other projects".

## CH-13 — name + short id in the header (card, inspector, Explorer)

**Today.** Card title = `displayTitle(node)` (lib/pipeline/nodeDisplay.ts:65-77) = `node.title` = "Character" for every
Character (PipelineNodeCard.tsx:826/836, `cardTitle` also feeds every port aria-label). Inspector header = `<input
value={displayTitle(node)} onChange={renameNode}>` (NodeInspector.tsx:400-406) — edits `node.title`, a THIRD name besides
`bible.name` and `params.name` (CH-9a family). Explorer row = bible name, no id. No short-id helper exists (grep).
**Change.** Pure `cardName(node)` in nodeDisplay.ts: Character → `bibleOf(node).name || 'Unnamed character'`, else
displayTitle; `shortCardId(id, ids)` = first 4 chars of the uuid, upper-case, lengthened until unique among the canvas' cards
("#EBE7"). Card header: `<name> · #EBE7` (id in a muted chip, `data-card-id`), subtitle = status only (CH-9b). Inspector
header for `character-profile`: the title input edits the BIBLE name through `renameFromInspector` (BiblePanel.tsx:84-90 rule:
refuses duplicates) + the same id chip; other types unchanged. Explorer row: name + id chip. Port aria-labels use cardName
("Pictures input of Mara"). `node.title` stays as stored (legacy readers, Sheet fallback).
**Files.** nodeDisplay.ts + PipelineNodeCard.tsx (lane CARD2); NodeInspector.tsx (parent); CharacterList row (lane LIBRARY).
**Risks.** w10-core.test.ts uses displayTitle (keep it unchanged; add cardName); walks that match "Character" in aria-labels.
**Accept.** card header text = bible name + "#XXXX"; the same "#XXXX" in `[data-inspector-panel]` header and the Explorer row;
renaming in any of the three updates all three (one labelled step).

---------------------------------------------------------------------------------------------------------------------

## LANE SPLIT (exactly one lane per file; starts AFTER the FIX wave lands — FIX owns PipelineNodeCard, WorkshopFlow.module.css,
adaptivePorts, runState, cardFit, bible/**, cast/**, names.ts, runQuote, RunTargetButton, characterSheet, SheetPanel, edit/**)

| lane | items | files owned (exclusive) |
|---|---|---|
| **CARD2** | SP-1, SP-2, CH-8, CH-13 (card), CH-9b (subtitle status) | components/workshop/PipelineNodeCard.tsx · components/workshop/WorkshopFlow.module.css · lib/pipeline/cardFit.ts · lib/pipeline/adaptivePorts.ts · components/workshop/prompt/addSlot.tsx · prompt/PromptComposition.module.css · lib/pipeline/nodeDisplay.ts · tests/lib/r152-card.test.ts (new) · tests/lib/r15-ports.test.ts · tests/lib/r15-card.test.ts |
| **INGEST** | CH-9c | lib/bible/edit.ts · lib/pipeline/bibleSync.ts · components/workshop/flow/useCanvasInput.ts · NEW lib/pipeline/legacyPictures.ts · NEW components/workshop/import/promotePicture.ts (client upload) · hooks/useCanvasPictures.ts (expose the uploaded-URL map, read-only API) · tests/lib/r14-fix-bible.test.ts · tests/lib/r152-ingest.test.ts (new) |
| **MODEL** | CH-9a (withBible mirror), CH-10 data, CH-11 core | lib/bible/model.ts · compile.ts · legacy.ts · lineup.ts · refs.ts · index.ts · NEW lib/bible/{colours,kinds,states}.ts · tests bible-model / bible-compile (golden) / r152-model.test.ts (new) |
| **BIBLE-UI** | CH-10 UI, CH-11 UI, CH-12 save buttons | components/workshop/bible/** (BiblePanel, BibleFields, bibleModel, bibleWrites, BibleCardFace, Bible.module.css, promptView, bibleSections) · tests bible-panel / r152-bible.test.ts (new) |
| **LIBRARY** | CH-12, CH-13 (Explorer row) | lib/assets/bibleFiles.ts · pages/api/bibles/** · NEW pages/api/workspace/characters.ts · components/workshop/cast/** · lib/bible/names.ts (read-only use; owner for any change) · components/home/cast/{SavedBibles.tsx, studioBridge.ts, castModel.ts} · components/layout/ExplorerPanel.tsx (mount line only) · tests bible-studio / r15-names / r152-library.test.ts (new) |
| **PARENT (hub)** | contracts | stores/pipelineStore.ts (`promoteLegacyPicture`, `toggleCardFit` + `sizeBeforeFit`, `placeCharacter`, labels) · types/pipeline.ts (`sizeBeforeFit?`) · lib/pipeline/catalog.ts (Character port label "Script" → "Story"/"Prompt", Character subtitle) · components/workshop/NodeInspector.tsx (CH-13 header) · nodePanels/registry.tsx · docs |

Cross-lane contracts (freeze first, in a CONTRACT2 note): `CharacterBible` new optional fields + `statesOf()` + `MONK_SCALE`
(MODEL → BIBLE-UI, LIBRARY); `cardName/shortCardId` (CARD2 → LIBRARY, parent); `promoteLegacyPicture(nodeId, variantId)`
store signature (parent ↔ INGEST); `fitToggleView` + `toggleCardFit(id)` (CARD2 ↔ parent); `connectorModel` (CARD2 internal).

## ORDER
1. **FIX wave lands** (it owns half of these files today; no R15.2 lane may start on them before).
2. **Parent hub stubs** (one commit-sized step): types `sizeBeforeFit?`; store actions `toggleCardFit`, `promoteLegacyPicture`
   (stub), `placeCharacter` (stub); catalog port label; CONTRACT2 with the field list above.
3. **INGEST first among lanes (data safety, P8)** — it stops new data-URL Imports and restores the user's lost reference;
   in parallel **MODEL** (pure, unblocks BIBLE-UI + LIBRARY; golden compile test proves no fingerprint churn).
4. Then **CARD2**, **BIBLE-UI**, **LIBRARY** in parallel (CARD2 is independent of MODEL except `cardName` reading `bibleOf`).
5. Parent integration: NodeInspector header (CH-13), store actions real, user-scene walk on a SANDBOX COPY of the user's draft
   (never the real file), mouse-only at 1440×900 + 1280×720, all paid routes faked; blind judges.
User-facing note for the parent: "New characte" = one Backspace in the old panel (now removed) — ask the user for the name;
the lost Pictures reference comes back automatically once INGEST lands (the file already exists in the library).
