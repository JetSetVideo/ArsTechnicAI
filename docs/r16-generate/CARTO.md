# R16 — CARTO (cartographer lane): root causes, change surface, lane split for DRAFT (GN-1 … GN-9)

Read-only. Working tree = HEAD `6df824f` (the brief said fde16de; `git log -1` shows 6df824f; only `docs/r16-generate/` is
untracked). User draft `.ars-data/pipeline-proj-1ed38934…-draft.json` read READ-ONLY with python (data URLs never printed).
No browser probe, no paid call. Google docs read via web_search (AI Studio "Nano Banana image generation", Cloud
"Gemini Nano Banana 3", Cloud blog "Devs guide to Nano Banana 3").

**User scene, as stored.** Prompt `1103b9b7` (hand mode, text "A Renault 1910 car in the street of Paris in a realistic
colour style", 1 version) → Generate `835cb31a` `prompt`. Legacy `image-import` `8a0150d2` (version image is now a library
file `/generated/imp-afe2c…webp`, `meta.promotedFrom: "data"` — R15.2 INGEST worked) → **Generate `sketch`** (edge
`f482b2ab`, `type: 'image'`) and → Character `refs`. Generate params: `model: "nb3"`, `aspectRatio: "source"`,
`imageSize: "1K"`, `variantCount: 1`, `seed: -1`, `roles: {}`, `nameTemplate: "{project}_{node}_{n}"`, `saveTo: "project"`,
`format: "webp"`, `confirmAbove: 1`; 0 versions, status idle, no error. So the stored state = NB3 + picture on Sketch + nothing
on Pictures/Picture + notes → exactly the blocker the user saw.

---------------------------------------------------------------------------------------------------------------------

## GN-1 — Picture ≠ Sketch (wire landing, roles, role switch)

**How a picture wire reaches a Generate input (every path).**
| Path | Code | Port chosen for an `image` wire |
|---|---|---|
| Drop ON a port circle | PipelineNodeCard.tsx:871-893 (`endWire` → `elementFromPoint(...).closest('[data-port], [data-connector-drop]')` → `completeEdge(hitNode, hitPort…)`) | **whatever row is under the pointer** |
| Drop on the add slot `+ input` | PipelineNodeCard.tsx:882-888 → `routeDroppedWire` (prompt/addSlot.tsx:50-62) → `routeWire` (lib/pipeline/adaptivePorts.ts:134-140) | several fit → chooser, ordered by `usualInputsFirst` (wireGesture.ts:200-215, `image: ['pictures']`) → **Pictures listed first**, focused first (addSlot.tsx:291) |
| Drop on the card BODY | PipelineNodeCard.tsx:895-901 (`isAdaptiveType` → `routeDroppedWire`) | same chooser → Pictures first |
| Wire dropped on empty canvas → link wheel → new Generate | `linkCandidates` (catalog.ts:1449-1483) `ports.find(...)` in def order → `pictures` (image→image-set compatible, catalog.ts:1424) → `spawnLinkedNode` (pipelineStore.ts:1726) | **Pictures** |
| Connector "Can add" row drop | addSlot.tsx:205-220 (`data-connector-drop`) | the row's port |
| Inspector "Add input: Sketch" chip | GenerateInputList.tsx:146-157 → `startEdge(node,'sketch',…,'in')` | the chip's port |

**Root cause (VERIFIED by code + draft; the exact gesture is INFERRED).** While an `image` wire is pending, an adaptive
card reveals EVERY hidden compatible input as a real port row *below the add slot*, in catalog order: `inputRows` →
`wanted(port)` (adaptivePorts.ts:87-109) with `pending` passed from PipelineNodeCard.tsx:1006. For the user's card
(Prompt already wired) the rows were: 0 Prompt · 1 `+ input` · 2 **Pictures** · 3 **Sketch** · 4 **Picture + notes**
(`portsCompatible(image, image-set|image)`, catalog.ts:1421-1425). Three identical-looking picture sockets 22 px apart
(`PORT_TOP + i * PORT_SPACING`, geometry.ts:9-10, PipelineNodeCard.tsx:1361/1393) — the drop landed on row 3 and `completeEdge` honours the
exact port (no "usual input" rule on a direct port hit, no confirmation, no role visible after). Every OTHER path picks
Pictures, which is why the code reads as "a picture is a reference before it is a sketch" (R12 fix PWR-10) and yet the user
got Sketch. Secondary: the revealed rows are labelled with port labels (`portLabel`, :1407) only on hover/at rest per CSS,
and the edge stores `toPort: 'sketch'` forever — nothing on the card says "used as sketch".

**How roles map to the request (one plan, three consumers).**
- Ports → roles: generatePlan.ts:489-492 `roleWires = by('pictures')` with `roleOf(params, sourceId, idx)` (:210-216,
  default first Pictures wire = `subject`, others `reference`; stored in `params.roles[sourceNodeId]`, keyed by SOURCE card,
  not edge). `sketch` port → `role: 'sketch'`, first picture only (:510); `annotated` → base picture + regions (:497-500,
  :552-553); `characters` → `character` (:513-545); `location`/`style`/`palette` ports → `location`/`style` (:553-559).
- **Base picture** ("the picture each run works on", :561-565) = Pictures-set axis, else Picture + notes, else first
  Subject. **Sketch is never a base** (`hasBase = !!(axis || single)`, :568).
- Request: `PlanItem.pictures` in send order, each with `portLabel` text (`ROLE_PHRASE` :56-61; sketch phrase
  `sketchPhrase(strength)` :630) → prompt lines. NB2 → `/api/pipeline/generate` `{kind: hasBase ? 'image-edit' : 'image',
  images: pics}` (runners/generate.ts:263-269, kind :588). NB3 → `/api/nb3/run` `{op:{kind:'edit'…}, image: base, refs}`
  (runners/generate.ts:248-262: `const [base, ...refs] = item.pictures` — the FIRST picture is the edit base).
  `buildPrompt` (catalog.ts) is NOT used by Generate (generatePlan builds its own prompt); `lib/nb3/ops.ts buildInteraction`
  (:190-266) turns `image` + `refs` into "Image 1 is the source picture to edit. Reference pictures: Image 2 (label)…".
- UI: role chips Subject/Reference/Style/Location exist ONLY on Pictures rows (GenerateInputList.tsx:122-131,
  `setRole` → `setParam(roles)`); Sketch / Picture + notes rows have no role control.

**Role switch — how it could work (minimal, no new data model).** A wired picture's "role" today is TWO things: the
edge's `toPort` (pictures | sketch | annotated) and, on Pictures, `params.roles[src]`. One pure helper
`pictureRoleOf(edge, params, idx)` → `'subject'|'reference'|'style'|'location'|'sketch'|'notes'` and one store action
`setInputRole(nodeId, edgeId, role)` (hub) = ONE `set` that (a) rewrites `edge.toPort` when the role lives on another port
(subject/reference/style/location → `pictures`, sketch → `sketch`, notes → `annotated`; `portsCompatible` re-check, single
`annotated` port → refuse/replace), (b) writes `params.roles[src]` for Pictures roles, labelled
"Used <src> as Sketch on Generate". Rows: the chip row moves to EVERY picture row (Pictures/Sketch/Picture+notes) with
6 chips; the card port label for the three picture ports reads "Picture · Sketch" etc. **Fix for the landing**: a direct
drop on a *revealed* row of an adaptive card should go through `routeWire` + `usualInputsFirst` like the body (land on
Pictures, the user re-roles in one click) OR the revealed picture rows collapse to ONE "Picture" drop target. Either way
`completeEdge` stays the single gate. Keep: `roles` keyed by source id (old drafts), `moveInputWire` order, undo label.
**Risks.** `itemKey`/`batchKey` include `p.role` (runners/generate.ts:71) → a role switch makes the card "changed"
(correct: it changes the request). GenerateInputList `move` writes `setState({edges})` with no label (:74-77) — fold into
the new action's label rule. Tests pinning chooser order: tests/lib/r12-*.test.ts (`usualInputsFirst`).

## GN-2 — Model follows the key; NB3 text-only; why NB3 + picture on Sketch is blocked

**Where the default is chosen.** Generate def `model` default `'nb2'` (lib/pipeline/nodes/generate.ts:36-38; options
"Nano Banana 2 · fast, text → picture" / "Nano Banana 3 · editing (needs a picture)"). New cards get it via
`defaultParams(def)` (pipelineStore.ts:1735 for spawned cards; addNode likewise). `GENERATE_MODELS` (generatePlan.ts:64-67):
nb2 → `gemini-3.1-flash-image`, `needsPicture:false`; nb3 → `gemini-nano-banana-3`, `needsPicture:true`. Settings'
`aiProvider.model` (SettingsModal.tsx:178-225, `RECOMMENDED_GENERATION_MODELS` = Imagen ids, stores/settingsStore.ts:6-11)
is the OLD generator's model — never read by the workshop Generate. There is no project/user "preferred picture model".

**What the app knows about what a key serves (all in-memory, per tab).**
- Server: `/api/pipeline/generate` tries `[asked, ...BANANA_IMAGE_MODELS]` (pages/api/pipeline/generate.ts:135-137,
  list in lib/pipeline/bananaModels.ts:2-9 — **NB3 is FIRST in the fallback list**), then `discoverModelIds(apiKey)`
  (ListModels, free) ranked by `rankDiscoveredImageModels` (bananaModels.ts:98-117), then 502
  `{code:'model-unavailable', tried, suggestion}` (:251-260). So an NB2 card on an NB3-only key normally ANSWERS via the
  NB3 fallback through generateContent (Google: "existing generateContent integrations continue to work with
  gemini-nano-banana-3") and the card shows "(fallback — the card asks for Nano Banana 2)" (`answeredBy`, runState.ts:221;
  CardRunButton.tsx:100-103). Whether the user's key failed that way is NOT in the draft (status idle, no error) — UNVERIFIED.
- `/api/nb3/run` (Interactions API) answers 404/403 through `nb3ErrorResponse` (lib/nb3/errorShape.ts) — skill note: no
  `code` on the real 404, so NB3 failures may not become `failed:model`.
- Client: `apiErrorFrom` (lib/pipeline/modelError.ts:32-44) → `noteModelFailure(nodeId, failure, apiKey)`
  (runState.ts:54-63) stores `FAILURES[nodeId]` + `UNREACHABLE[keyHash] ∪= tried`; `isModelUnreachable` (:65-67),
  `modelBlocked` (:276-280), `modelChoices` marks `tried` + `needs: 'needs a picture wired first'` (:190-205),
  `useModelOptionNotes` suffixes options "— not available to your key" (GenerateRunState.tsx). All reset on reload/HMR;
  nothing is persisted, nothing is learnt from a SUCCESS (no "this key served NB3" memory), no free probe exists in the UI.
- Free probe available today: Google ListModels (`discoverModelIds`, server-side in the generate route). A
  `GET /api/providers/google/models` (or POST with the key) returning the ids — free — is the "probe/remember" the DRAFT asks
  for; `pages/api/providers/[provider]` exists as a place (not read in depth). ListModels lists what the key may CALL; it
  cannot prove quota/billing — say "listed for your key", not "works".

**Does NB3 accept text-only image generation?**
- **Google: YES.** AI Studio docs: `client.interactions.create(model="gemini-nano-banana-3", input="Create a picture of …")`
  → `interaction.output_image`; Cloud notebook section "Text-to-image"; aspect ratios 1:1 … 21:9 + 1:4/4:1/1:8/8:1, sizes
  1K/2K/4K/8K, "leave aspect_ratio unset to let the model decide", "By default the model matches the output size to your
  input image, or otherwise generates 1:1 squares".
- **The repo: NO, by its own rule.** `validateOp` (lib/nb3/ops.ts:95) — `if (o.kind !== 'svg' && !okImage(o.image))
  → 'image … is required'`; header comment ops.ts:9-14 lists no text-to-image op; `buildInteraction` (:190-208) already
  handles a missing image (text-only input + refs, and the "Image 1 is the source picture" line is conditional on
  `op.image`). `GENERATE_MODELS.nb3.needsPicture: true` + label "editing, needs a picture" (generatePlan.ts:66) and the
  def option label (nodes/generate.ts:37) encode the same belief. `nodeOps.ts:33` already has a text-only precedent
  (`nb3-svg from text only`).
- Minimal change: ops.ts `validateOp` allows `kind:'edit'` (or a new `'generate'` kind) without `image` when `prompt` is
  set and no `mask`; generatePlan.ts:586-591 sends NB3 with `hasBase === false` as a text(+refs) call instead of blocking;
  runners/generate.ts:249-260 skip `sendPictures([base])` when there is no base (today `item.pictures[0]` would be a
  reference or sketch and silently become the edit base — see below); `needsPicture` → false + label rename;
  `modelChoices` `needs` note disappears. Pricing `runUsd` nb3 branch (generatePlan.ts:385-401) must price 0 input pictures.

**Why NB3 + picture on Sketch is blocked (VERIFIED).** generatePlan.ts:589-591: `mode==='image' && model==='nb3' &&
!hasBase` → blocker "Nano Banana 3 edits a picture: wire one into Pictures (as Subject) or Picture + notes — or switch to
Nano Banana 2 to make one from words." `hasBase` ignores `sketch`, `characters`, `style`, `location`, Pictures-as-Reference.
Same plan feeds: card note (GeneratePanel.tsx:406-433 → "1 run · 1 to fix"), CardRunButton `pricing.blockers`
(CardRunButton.tsx:55-58 → "Set up"), quoteRun (runQuote.ts:428 → `blockKind:'setup'`), panel blockers list. Note: if the
block were simply lifted, the runner would take `item.pictures[0]` = the sketch as the EDIT BASE (runners/generate.ts:249)
— wrong semantics (it would edit the sketch, not use it as composition). So "NB3 with a picture in ANY role runs" needs
NB3 text-to-image (no base) + every picture as a labelled ref (sketch phrase kept), not a relaxed `hasBase`.
**modelBlock vs setup.** `modelBlock` (RunTargetButton.tsx:78-81 → `modelBlocked(n, apiKey)` → "model unavailable to your
key") only fires after a recorded failure; the user's "1 blocked" is the SETUP blocker above, not a model block.

**GN-2 change surface.** lib/nb3/ops.ts (+ tests nb3-ops), lib/pipeline/generatePlan.ts (GENERATE_MODELS, hasBase rule,
NB3 no-base call, runUsd), lib/pipeline/runners/generate.ts (no-base NB3 body), lib/pipeline/nodes/generate.ts (option
labels, default), lib/pipeline/runState.ts (`modelChoices` needs, success memory), NEW free probe route + client
(`lib/ai/keyModels.ts` + `pages/api/providers/google/models.ts`), default resolution = pure `defaultImageModel(served)`
read at add time (hub: pipelineStore `addNode`/`spawnLinkedNode` defaults — or a subscriber like `installCharacterNames`).
**Risk.** Changing `model` default re-fingerprints nothing for existing cards (params stored), but blueprints/tests that
assume `nb2` (grep `'nb2'` in tests) and the price of a default card change. Never auto-switch an existing card's model
(P5/P8) — only the default for NEW cards + a one-click "Use Nano Banana 3" in Fix model.

## GN-3 — Runnable with a prompt or a picture; "Nothing can run · 1 blocked"

**Blocked reasons (runQuote.ts).** `quoteRun` (:397-477): Generate → `generatePlan` → `!plan.ok && !upstreamChanges` →
`q.blocker = plan.blockers[0]`, `blockKind:'setup'` (:428); other paid cards → `runnerOptions(type).blocker` (:446-447);
then `loop` (orderForRun leftovers) or `ctx.modelBlock(node)` → `blockKind: 'loop'|'model'` (:452-456). Blocked → listed,
price in `blockedUsd`, never sent (:457-460). `nothingToRunReason` returns null when anything is blocked (:502-520), so the
button stays ON in state `blocked`.
**Copy (RunTargetButton.tsx).** `BLOCK_LABEL` model "model unavailable" / setup "set up first" / loop "loop of wires"
(:35-37). Line 1 `what` = "Nothing can run" when `state==='blocked' && runnable===0` (:161-162); line 2 `sub` =
"1 blocked" (:167); aria-label `… · 1 blocked: <title> — <blocker>` (:170-172); title tooltip "Blocked (not sent, ≈ $x):
<title> — <full blocker sentence>" (:182); click → refusal dialog "Not run: 1 card is blocked" / "Not run: a model is not
available to your key" (:184-186) + "Nothing was sent or spent. Fix this card, then run again" (:220) + per-card button
"Set up <title>" → `openBlocked` = select + Params tab (+ `requestModelFix` for model) (:40-45, :231).
**Why the user saw "Nothing can run · 1 blocked" with a picture wired:** the GN-2 `hasBase` rule (picture on Sketch). The
one-line "what to do" exists only in the tooltip/refusal dialog; the visible button never names the card or the action.
**Change.** (1) GN-1 + GN-2 remove this cause (NB3 text-only; prompt OR any picture = runnable). Remaining blockers for
Generate should be: no prompt AND no picture AND no instruction; wired-but-empty; no key; folder; >500 runs. (2) Visible
line 2 for `nothingCanRun` with ONE blocked card = a short fix ("Set up Generate: wire a prompt") — needs a short form of
each blocker: add `short` to `QuoteNode` (runQuote.ts) from a new `GeneratePlan.blockerShort[]` (generatePlan.ts) —
keeps the R15 RP-2 min-width rule (measure at 1024/820 + French). (3) "point at the card": button click when
`nothingCanRun && blocked.length===1` → `openBlocked` directly + `revealCards([id])` (film/links/revealCards.ts) instead
of the dialog (one click less). **Must preserve:** w10-safety source gate (`if (e.key === 'Enter') { e.preventDefault()`
inline in RunTargetButton), aria-disabled semantics, `blockedUsd` never in `usd`, R15 `again` states.
**Files.** lib/pipeline/runQuote.ts, components/workshop/flow/RunTargetButton.tsx (+ RunPipeline.module.css),
lib/pipeline/generatePlan.ts (blocker wording/short forms — shared with GN-2 lane).

## GN-4 — Card space: no "Set up" button; status/model/price in the subtitle; note + preview merge

**Card face today (Generate).** Top→bottom in PipelineNodeCard.tsx: header (icon/fit, title, **static subtitle**
`def.subtitle` "Pictures or text from prompts, pictures and sketches" — nodes/generate.ts:13, drawn at :1197 because
Generate has no `cardRun:false`) → **card note** `GenerateCardNote` (registry `registerCardNote('generate', …)`,
GeneratePanel.tsx:406-436; text = "`1 run · 1 to fix`" or "`1 × 1 × 1 = 1 run · ≈ $0.04`" + `plan.cardNotes`; model
failure → "Model unavailable · <model>"), drawn at PipelineNodeCard.tsx:1221 → **`.nodePreview`** with
"Not generated yet" (:1258-1269, `ImageOff` + text) → **footer** `.nodeFooter` (:1293-1309) = `CardRunButton`
(flow/CardRunButton.tsx:83-148: "Set up" / "Run" / "Fix model" + model chip "Nano Banana 3 · ≈ $x") + versions badge "+".
**R15 precedent = the switch already exists.** Registry entry `cardRun?: false` (nodePanels/registry.tsx:29) → `noCardRun`
(PipelineNodeCard.tsx:415) removes the footer, swaps the subtitle for `NoRunSubtitle` (:212-236 → `cardSubtitle`,
runState.ts:315-351: "Set up first: <blocker>", "Running 40%… · <model>", "Model unavailable · <model>", "Last run failed",
"<model> (fallback)"), and moves the versions badge into the preview (`previewBadge`, :1274-1291). Used by Character
(CharacterBiblePanel.tsx:10) and Sheet (SheetPanel.tsx:255).
**Gap if Generate just sets `cardRun:false`.** `NoRunSubtitle` gets its blocker from `runnerOptions(type).blocker`
(PipelineNodeCard.tsx:214) — Generate's runner registers none (runners/generate.ts:369 `{ ownsBatch: true }` only) and
quoteRun special-cases Generate (runQuote.ts:419-430). So the subtitle would never say "Set up first". Fix: register
`blocker: (node, nodes, edges) => generatePlan(...).blockers[0]` + `estimate` on the generate runner (quoteRun keeps its own
Generate branch — the blocker option is skipped there because the generate branch comes first), OR branch in NoRunSubtitle.
Also: `cardSubtitle` never shows a price (D6, R15) — the DRAFT asks for "status/model/price"; adding the price REVERSES R15
D6 ("Never a price … that lives in the toolbar Run selection and the inspector") — say it to the user; the reason (the
toolbar price must be the one truth) is kept if the card price = the same `pendingRun(...).usd` the toolbar uses.
**Merge "1 run · 1 to fix" + "Not generated yet".** Card note and empty preview are two blocks; with `cardRun:false` the
note text can move INTO the empty preview (Generate `Card` face slot `registerNodePanel('generate', {Card})`, drawn at
:1271) and `GenerateCardNote` is dropped (registry holds one note per type; `cardNoteFor`). Keep the `noteCache` selector
rule (W10 skill: cheap, keyed by params + upstream versions, never positions).
**Reverses.** R12 R2 "per-card Run stays" for Generate (CR-1 already reversed it for Character/Sheet); W10 "card button =
Set up" (spending only in the panel). Keyboard path to run one card stays: X picks a focused card → toolbar Run.
**Files.** GeneratePanel.tsx (registration flags, remove GenerateCardNote or turn it into the face), NEW
`components/workshop/nodePanels/GenerateCardFace.tsx`, runners/generate.ts (blocker/estimate options),
runState.ts (`cardSubtitle` price/compact forms). PipelineNodeCard.tsx needs NO change if the face slot is used (it already
handles `noCardRun`); `CardRunButton.tsx` untouched (other cards).
**Accept.** Generate card has no `[data-card-run]`; `[data-card-subtitle]` reads "Set up first: …" for the user scene before
GN-1/2 and "Nano Banana 3 · ≈ $0.07" (or without price per decision) after; no "Not generated yet" + note duplication.

## GN-5 — Type colours (picture family / text family / Generate = both)

**Every colour source today.**
| Source | Where | Used by |
|---|---|---|
| Stage colours `STAGES[*].color` | catalog.ts:270-278 (concept #f59e0b, script #6366f1, world #22c55e, storyboard #0ea5e9, **visual #a855f7**, motion #ec4899, audio #14b8a6, assembly #f97316, delivery #84cc16); user override `settings.appearance.stageLaneColors` (WorkshopFlow.tsx:71-72) | card `--stage-color` (PipelineNodeCard.tsx:1045 → `.node` gradient WorkshopFlow.module.css:950-956), inspector `--stage-color` (NodeInspector.tsx:395 → GeneratePanel `.chipOn`, GeneratePanel.module.css:19), lanes/plates (LaneFrames, GroupPlates:335-362, WorkshopOverview:248/436), wheel (ChoiceWheel:267/365/409), add menu (WorkshopFlow.module.css:136-180), **@tag chips** (`chipColor(stage)`, prompt/PromptText.tsx:15-16/30/59) |
| Port colours `PORT_COLORS` | components/workshop/geometry.ts:13-20 (image #a855f7, **image-set #f59e0b**, text #38bdf8, script #818cf8, character #22c55e, location #4ade80, palette #f59e0b, style #fbbf24, …) — the DRAFT's "PORT_TYPE_COLOR" does not exist; this is it | card ports `--port-color` (PipelineNodeCard.tsx:1394/1424 → `.port` `--port-tone` WorkshopFlow.module.css:1205-1236), wires (EdgeLayer.tsx:219 + pending :254), group border sockets (GroupPorts.tsx:17), connector/chooser dots (addSlot.tsx:171-176), GenerateInputList dots (:98, :152), overview (WorkshopOverview) |
| Provider colour | lib/usage/providers.ts:14-17 (Google #4285F4) | CardRunButton model dot (:139) |
| Fixed chip CSS | GeneratePanel.module.css:10-20 `.chip` rgb(34,34,40) / `.chipOn` stage-mix; PromptComposition.module.css:70 `.portDot`, :119 `.portDotHollow`, :263-278 `.addInputBtn` (neutral border) | mode chips Pictures/Text, role chips, token chips, Add input chips |
**Root cause of "no families".** Two unrelated palettes: card/inspector/tags follow the STAGE (Generate = visual purple,
Prompt = script indigo), ports/wires follow the PORT TYPE, and inside the picture family the types already disagree:
`image` purple vs `image-set` amber (Generate's **Pictures** port is amber, **Sketch** purple — so the user's two picture
sockets look like different kinds), `palette`/`style` amber/yellow; text family = `text` sky vs `script` indigo.
**Family map (proposal, one pure module `lib/pipeline/typeFamily.ts`, client-safe, no React).**
| Family | Port types | Proposed colour (keep ≥ 4.5:1 for text on `rgb(34,34,40)`) |
|---|---|---|
| picture | image, image-set, mask, palette, style, storyboard, 3d? | one hue (e.g. #a855f7 today's image) |
| text | text, script, shotlist, subtitle, data (documents) | one hue (e.g. #38bdf8) |
| character/location | character, location | keep green (they carry pictures AND text — DRAFT silent: ask) |
| media | video, audio, media, timeline | keep |
| any | any | neutral |
`familyOf(type)`, `familyColor(family)`, `cardFamilies(def)` (a card's output/input families → one colour or a gradient
`linear-gradient(picture, text)` for Generate — Generate `out` follows `params.mode`, so the card accent can follow the
mode with the gradient on the inputs side). PORT_COLORS becomes `familyColor(familyOf(type))` (one line in geometry.ts) →
ports, wires, sockets, dots all follow; cards get `--family-color`/`--family-gradient` next to `--stage-color`; tag chips
switch `chipColor(stage)` → family of the tagged card's output.
**Risks.** Wires lose type distinction inside a family (image vs image-set compatibility is real — keep the HOLLOW/solid
or a dash for multi); stage lane colours are user-settable (appearance) — do not remove `--stage-color` (plates/lanes);
contrast audits R14 A11Y; walk scripts that read `--port-color` values. **Files.** geometry.ts (owner of PORT_COLORS: lane
COLOUR), NEW lib/pipeline/typeFamily.ts, WorkshopFlow.module.css (card accent/gradient rules), PromptText.tsx (tag chips),
GeneratePanel.module.css (.chipOn by family), PromptComposition.module.css (.addInputBtn tinted). EdgeLayer/GroupPorts/
addSlot need no edit if PORT_COLORS keeps its name.

## GN-6 — Where and under which name (card line + panel top)

**Source of truth = the plan.** `generatePlan` items: `stem = finalStem(renderOutputStem(template, {project, node: title,
name, n, vars, now}), saveAs, params.subfolder)` (generatePlan.ts:764), predicted name `nextName(stem)` (`{v}` filled from
this card's own versions, :704-714; server resolves `{v}` again, `wx`, `_2`), `names.first/last/repeats` (:786-798),
`folderLabel` (:789-792: `<project>/Generated[ · saved as sub-…]` | "the same folder as the picture" | "a sub-folder “x”
beside the picture" | the folder path). Helpers lib/files/outputName.ts (`GENERATE_NAME_TEMPLATE` :17, `NAME_TOKENS` :19,
`renderOutputStem` :58, `finalStem` :137, `libraryStem` :116), rules lib/files/saveFolder.ts (`checkSaveFolder` :102).
After a run: `variants[0].meta.outputPath` → panel "Last saved: …" (GeneratePanel.tsx:383-385).
**Panel today.** Name preview `→ <first>` / `… <last> (+N more)` / "in <folderLabel> · never overwrites" inside the Save
section (GeneratePanel.tsx:264-278, `data-gen-names`, `data-gen-name-first`, `data-gen-folder`), and AGAIN "Save to" +
"→ <folderLabel>" in the sticky run block (:302, `data-gen-save-dest`). Card: nothing.
**Change.** One pure `outputLine(plan)` → `{ text: "→ <project>/Generated/<first>.webp", title }` (generatePlan.ts or
outputName.ts) reused by the card face (GN-4) and the panel header (GN-7). User scene today: template
`{project}_{node}_{n}` → `New character — Asset Graph_Generate_1.webp`-like (sanitised by `libraryStem`/`latinName`).
Jargon to drop: `(folders: W11)` in folderLabel (:792) — internal round id in a user string (P9).
**Risk.** The card face must use the SAME memoised plan as the note (one `generatePlan` per change, not two); `{v}` preview
is a guess (say "next free" in the title).

## GN-7 — GeneratePanel structure (today) and the asked order

**Today (GeneratePanel.tsx:213-387), top → bottom.**
1. Mode radiogroup "Pictures | Text" + model label (:215-223).
2. Section **Inputs** (count) (:225-229): `GenerateInputList` (prompt/GenerateInputList.tsx:59-161) = `ul[data-gen-inputs]`
   one `li[data-gen-input]` per wire sorted by port order: **thumb box `.inputThumb` drawn for EVERY row, empty for text**
   (:96), head (port dot + label · source button · up/down for multi · remove), "Wired but empty", text with @tag chips
   (`PromptText`), role chips on Pictures rows only (:122-131), regions list on Picture + notes (:133-137), **"Show exact
   prompt + N pictures (run 1 of M)" `<details data-gen-exact>` nested INSIDE the first Prompt row** (:138, component
   :37-57) or after the list when no Prompt (:142); then **"Add input:" chips** = neutral buttons that only START a wire from
   that port (:146-157, `startFrom` → `startEdge(...,'in')`) — no card is created. Then `sketchStrength` slider when a
   sketch is wired (GeneratePanel.tsx:228).
3. Section **Picture** (image) / **Text** (:231-255): model (+ ModelFixNote), Shape + Size two-col, How many each, Seed,
   Same seed toggle; text: textModel, Task, Output, JSON fields, How many, task note; **Instruction** textarea last.
4. Section **Batch** (formula) (:257-262).
5. Section **Save** (:264-284): File name + token chips + name preview + folder line; Sub-folder; Format; Ask before spending.
6. Checks: blockers (`role=alert`) + warnings (:286-295).
7. Sticky **run block** (:299-355, GenerateRunState.module.css:31-32 `position: sticky`): finished live region, **Save to**
   select + "→ folder", Folder + "Choose folder…", failed:model reason/Fix model/Retry, **"Run first item · ≈ $x" + "Run all
   · N runs · ≈ $x"** + Stop.
8. Confirm dialog (:357-375), errors (:379-382), "Last saved" (:383-385).
**Asked order (DRAFT GN-7).** Top: the whole request (exact prompt + N pictures — must cover EVERY connected asset:
today it shows run 1's pictures only, `first.pictures`) → inputs full width (no empty thumb on text rows) → Picture section
(model, shape) + How many + Save to moved up → no run row → Add input chips coloured (family), foldable, a click CREATES the
card and wires it (= connector "Add Import/Prompt…" `addMakerCard`, prompt/addSlot.tsx:118-151, already one undo step
"Added <Card> to <name> · <Port>").
**Change surface.** GeneratePanel.tsx (reorder, drop run row, header line GN-6), GeneratePanel.module.css,
GenerateInputList.tsx (thumb only for picture rows, ExactPrompt lifted to the top as its own component, Add-input chips →
`addMakerCard` via `connectorModel` makers, `<details>` fold), GenerateRunState.tsx/.module.css (sticky block shrinks to
status/Stop or goes). **Reverses / must preserve.** (a) W10 "Run first item — check it before paying for the batch"
(P2/P3): the toolbar has no first-item scope → either keep a small "Try 1 run · ≈ $x" or say it is removed. (b) Stop must
stay reachable while running (requestExpandStop). (c) `failed:model` Fix model / Retry-refusal (R12 LK7) must move with the
model field. (d) **w10-safety.test.ts:336-343 source gate** requires GeneratePanel.tsx to keep the confirm (`cancelRef`
focus, `ref={cancelRef}…>Cancel<`, inline Enter guard) — removing the confirm from the panel needs the test edited in the
same lane. (e) w10-generate.test.ts:272 "Run first item runs exactly one call" (runner scope test; keep the scope even if
the button goes). (f) R12-1 A19: section toggles lack `aria-controls` (Section :83-95) — fix while touching.

## GN-8 — Inspector tabs: merge Layers + Info

**Today.** components/workshop/inspector/tabs.ts:36-52 `inspectorTabsFor`: picture-output cards → Params · Edit ·
Layers ("Versions, overlay layers and linked assets") · Info ("Version info and lineage"); others → Params · Versions ·
Info; import → Pictures · …. NodeInspector.tsx:307 builds them; tab bodies: `tab === 'layers'` (:573-751): Versions list
(pin/copy/delete, "New draft" for text), Overlay layers (`LayersPanelBody`, LayerSystem.tsx; DrawingStudio editor),
**Linked assets** (`LinkedAssetsPanel`, :701-705), Script @tags; `tab === 'info'` (:752-760): **Linked assets again**
(`LinkedAssetsPanel` = "Made from / Used by", inspector/LinkedAssetsPanel.tsx:2/107, :754) + `VariantInfoBody`
(LayerSystem.tsx:455 — version facts + "Add to film" :577). So Linked assets is already duplicated in both tabs.
**Change.** `inspectorTabsFor` returns Params · Edit · **Versions** (id stays `layers` — the store value, badge
`openInspectorTab(id,'layers')` callers PipelineNodeCard.tsx:1149/1283/1301/1316 and R15 walks keep working) and drops `info`;
`effectiveTab` already falls back to Params for an id not offered → add `info` to `LEGACY_TABS` → `layers` instead.
NodeInspector renders VariantInfoBody under the Versions list (active version facts + lineage), Linked assets once.
**Tests.** tests/lib/w7-inspector.test.ts (:13-59 ids/labels), tests/lib/w9-tab.test.ts (:135-142) pin today's tab lists —
same lane edits them. **Scope question.** tabs.ts is shared by every card type: merge for all (simplest, one rule) or
Generate only? Default: all (P6 one canonical place).

## GN-9 — Option inventory: what each model accepts vs what the UI exposes

| Option | NB2 route `/api/pipeline/generate` (generateContent) | NB3 route `/api/nb3/run` (Interactions, ops.ts) | Google NB3 docs | Generate UI (nodes/generate.ts) | Verdict |
|---|---|---|---|---|---|
| Prompt | `prompt` ≤ 30 000 (route :109-115) | `prompt` ≤ 20 000, required for edit (ops.ts:101-102) | yes | Prompt port + Instruction | OK (no length shown) |
| Negative | `negative` → "Avoid:" part (:100/132) — runner does NOT send it; plan puts "Avoid: …" in the prompt (generatePlan.ts:665) | none (prompt only) | — | via Prompt negative / Style DNA | OK, not a field on Generate |
| Pictures / refs | `images` ≤ 14 (:124) | `image` base + `mask` + `refs` ≤ 12 (ops.ts:115) | 14 per request | ports; cap `MAX_PICTURES` nb2 `refCap(...)`, nb3 13 (generatePlan.ts:89) | cap not shown in UI |
| Aspect ratio | 10 ratios `GEMINI_ASPECT_RATIOS` (bananaModels.ts:35-37) | 14 incl. 1:4 4:1 1:8 8:1 (ops.ts:26-28); dropped when masked (:253) | 14 + unset = model decides | 10 + "Same as the picture" (catalog.ts:40-51) | **NB3 4 ratios hidden** |
| Size | 1K/2K/4K (`normalizeImageSize`), retried without on 400 (:160-176) | 1K/2K/4K/**8K**; masked → 2K (ops.ts:249) | + custom WxH | 1K/2K/4K | **NB3 8K + custom WxH hidden**; masked-2K billing shown only in price |
| Count | 1 call = 1 picture; `variantCount` loops calls | same | — | How many each (`kit.variantCountParam`) | OK |
| **Seed** | **NOT read by the route** (destructuring :96-102 has no `seed`; body never sets it) | not in Nb3Op | not documented for NB3 | Seed + "Same seed for the whole batch" (nodes/generate.ts:48-51); runner sends `seed` to the NB2 route only (runners/generate.ts:271); panel says "· seed N" in "Sent to" (GeneratePanel.tsx:187) | **FAKE OPTION** (P5 violation: shown, recorded on versions, never reaches the model) |
| Temperature | `temperature` 0-2 (:146), removed on 400 retry | — | — | not exposed | hidden (route accepts) |
| Thinking | — | `thinking` minimal/medium/high (ops.ts:105); **runner hard-codes `'minimal'`** (runners/generate.ts:259) | thinking_level + thinking_summaries | not exposed | **hidden** (price depends: estimate.ts:9-10) |
| Background | — | auto/transparent/opaque (ops.ts:106, :250-251) | native RGBA | not exposed | **hidden** |
| Output mime | route returns the model's | forced `image/png` for edit (ops.ts:252) | png/jpeg | Format webp/png/jpg = SAVE format (sharp), not the model's | OK but say "file format" |
| Brand colours / font | — | `brandColors` ≤ 8, `fontStyle` (ops.ts:112-113) | prompt-level | not on Generate (Nb3Panel only) | hidden on Generate |
| Search grounding | — | — | supported (docs) | — | not built |
| Safety settings | generateContent `safetySettings` not sent | — | — | — | not built (no fake) |
| Model fallback | silent fallback list incl. NB3 (:135-137) | none | — | "(fallback — …)" chip after the fact | honest only after a run |
| Text mode | `textModel` 4 Gemini ids, `temperature`, `system` | — | — | Task presets, Output plain/JSON, JSON fields | OK |
**Change surface.** Per-model option set as DATA: `MODEL_OPTIONS[model] = {ratios, sizes, thinking?, background?,
maxRefs, seed:false}` in lib/pipeline/generatePlan.ts (or new `lib/pipeline/generateModels.ts`, value-free so catalog/
nodes can import it) → nodes/generate.ts params get `visibleWhen: {param:'model', in:['nb3']}` for thinking/background,
the ratio/size options filtered per model in the panel (`ParamField` options), `normalize*` per model; runners/generate.ts
sends `thinking`/`background` for NB3; **Seed: remove from the UI or label it "recorded only — this model has no seed"**
(DRAFT "no fake option"). Pricing must follow thinking (estimate.ts `THINKING_TOKENS`) — generatePlan `runUsd` passes
'minimal' today (:389).
**Risks.** `itemKey` includes `plan.call` (runners/generate.ts:71) → adding fields to `call` makes every done Generate
"changed" (re-pay risk, P3): add new fields only when non-default, or use `stampMatches` old-key compatibility like R15 FIX.

---------------------------------------------------------------------------------------------------------------------

## Decisions to put to the user before SPEC (each reverses or extends a recorded decision)
1. **NB3 text-to-image** (GN-2): Google documents it; the repo forbids it (`validateOp` ops.ts:95). Lifting it is a code
   change, not a probe — first live NB3 text-only call costs ≈ $0.04–0.07 at 1K: needs the user's yes (no paid calls today).
2. **Default model for NEW Generate cards** from a free ListModels probe (never re-model existing cards, P5/P8).
3. **Price on the card subtitle** (GN-4) reverses R15 D6 ("never a price on the card"); keep it only if it is the toolbar's
   own number.
4. **"Run first item" goes with the run row** (GN-7) — W10's "check one before paying for the batch" has no toolbar scope.
5. **Seed** (GN-9): the NB2 route ignores it and NB3 has none → remove it or mark "recorded only".
6. **Tabs merge** (GN-8) for every card type or Generate only (tabs.ts is shared).
7. **Family colours** (GN-5): character/location (pictures + text) — own family or picture? Stage lane colours stay.

## LANE SPLIT (exactly one lane per file)

| lane | items | files owned (exclusive) |
|---|---|---|
| **MODEL** | GN-2, GN-9 (+ GN-3 blocker wording, GN-6 `(folders: W11)` jargon) | lib/nb3/ops.ts · lib/nb3/estimate.ts · lib/pipeline/generatePlan.ts · lib/pipeline/runners/generate.ts · lib/pipeline/nodes/generate.ts · lib/pipeline/bananaModels.ts · lib/pipeline/runState.ts · lib/pipeline/modelError.ts · pages/api/pipeline/generate.ts · pages/api/nb3/run.ts · NEW lib/pipeline/generateModels.ts (per-model option data, value-free) · NEW lib/ai/keyModels.ts + NEW pages/api/providers/google/models.ts (free ListModels probe) · tests w10-generate.test.ts, nb3 ops tests, NEW r16-model.test.ts |
| **WIRE** | GN-1 | components/workshop/PipelineNodeCard.tsx (endWire revealed-row routing, picture port labels) · lib/pipeline/adaptivePorts.ts · lib/pipeline/wireGesture.ts · components/workshop/prompt/addSlot.tsx · NEW lib/pipeline/pictureRoles.ts (`pictureRoleOf`, role ↔ port map) · tests r12-wire-fix.test.ts, r15-ports.test.ts, NEW r16-wire.test.ts |
| **RUN** | GN-3 | lib/pipeline/runQuote.ts · components/workshop/flow/RunTargetButton.tsx · components/workshop/flow/RunPipeline.module.css · tests r12/r15 run-quote tests, NEW r16-run.test.ts (keeps the w10-safety inline Enter guard text untouched) |
| **CARD** | GN-4, GN-6 (card line) | NEW components/workshop/nodePanels/GenerateCardFace.tsx + .module.css (face = status line, name/folder line, merged empty preview; old GenerateCardNote moved here) · lib/files/outputName.ts (`outputLine`) · components/workshop/flow/CardRunButton.tsx + .module.css (only if a shared piece is extracted) · NEW tests r16-card.test.ts |
| **PANEL** | GN-7, GN-6 (panel header), GN-1 UI (role chips on every picture row) | components/workshop/nodePanels/GeneratePanel.tsx (incl. its `registerNodePanel('generate', {…, cardRun:false, Card: GenerateCardFace})` line) · GeneratePanel.module.css · components/workshop/prompt/GenerateInputList.tsx · components/workshop/nodePanels/GenerateRunState.tsx + .module.css · tests w10-safety.test.ts (source gate), NEW r16-panel.test.ts |
| **COLOUR** | GN-5 | components/workshop/geometry.ts (PORT_COLORS ← families) · NEW lib/pipeline/typeFamily.ts · components/workshop/WorkshopFlow.module.css · components/workshop/prompt/PromptText.tsx · components/workshop/prompt/PromptComposition.module.css · NEW r16-colour.test.ts (contrast + family map) |
| **TABS** | GN-8 | components/workshop/inspector/tabs.ts · components/workshop/NodeInspector.tsx · components/workshop/LayerSystem.tsx · components/workshop/inspector/LinkedAssetsPanel.tsx · tests w7-inspector.test.ts, w9-tab.test.ts |
| **PARENT (hub)** | contracts | stores/pipelineStore.ts (`setInputRole(nodeId, edgeId, role)` = one labelled step rewriting `edge.toPort` + `params.roles`; default image model for new Generate cards from the probe; keep `approveGenerateRun` in runAll) · types/pipeline.ts (`PipelineEdge` unchanged; optional `NodePanelEntry` typing if moved) · lib/pipeline/catalog.ts (`ASPECT_RATIOS` per model / NB3 extra ratios, `portsCompatible` unchanged, Generate port labels if they live in catalog kit) · components/workshop/nodePanels/registry.tsx (only if a new slot is needed — the existing `Card` + `cardRun:false` slots suffice) · docs (README/GLOSSARY/LEDGER) |

Cross-lane contracts (freeze first, CONTRACT note): `pictureRoleOf(edge, params, idx)` + role list (WIRE → PANEL, MODEL);
`setInputRole` signature (parent ↔ WIRE/PANEL); `MODEL_OPTIONS[model]` shape + `GeneratePlan.blockerShort[]` +
`outputLine(plan)` (MODEL/CARD → PANEL, RUN, CARD); `familyOf/familyColor/cardFamilies` (COLOUR → PANEL, CARD);
`GenerateCardFace` props `{node, active}` (CARD → PANEL registration). PipelineNodeCard.tsx is WIRE's: CARD and COLOUR must
not edit it (the face slot and `--port-color`/PORT_COLORS name make that possible); any card-level CSS hook COLOUR needs
goes through a proposals file to WIRE.

## ORDER
1. **User decisions 1–7** (above) → SPEC. Vocabulary in MD first: "Picture" for the three picture ports, role names
   Subject/Reference/Style/Location/Sketch/Notes, "Versions" tab.
2. **Parent hub stubs + CONTRACT** (one step): `setInputRole` (stub), default-model hook, catalog ratios, contract signatures.
3. **MODEL first** (it removes the cause of GN-3, decides what PANEL must show, and owns the money rules) — in parallel
   **COLOUR** (pure, independent) and **TABS** (independent).
4. Then **WIRE**, **RUN**, **CARD**, **PANEL** in parallel (all read MODEL's contract; PANEL last to merge — it registers
   CARD's face and consumes WIRE's roles + COLOUR's families).
5. Parent integration: user-scene walk on a SANDBOX COPY of proj-1ed38934 (Prompt + Import → Generate): wire by mouse onto
   the card → lands on Pictures (Subject); switch to Sketch and back in one click each (one undo step each); NB3 runs with
   prompt only and with the picture in every role (paid routes faked, request bodies captured: no sketch as edit base);
   toolbar "Run selection" ready with one Generate selected; 1440×900 + 1280×720, mouse only; blind judges.
