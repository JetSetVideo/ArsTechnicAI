# PROPOSALS — critic (QA skeptic + accessibility) · Wave A

Evidence: `artifacts/w7-nodes/critic/` (screens), `critic/u5-measure.json` (wheel geometry, 21 slice opens at 3 drop
points), `critic/panel-sweep.json` (automated sweep of all 45 node types × every inspector tab, no Run pressed).
Board: `board-critic.md` (exact repro steps for U2 U3 U5 U7 U10, all reproduced).

Ranked. Format: P-critic-n · U-item/new · files likely touched · effort · evidence.

## P-critic-1 · U7 · group drag moves every picked card, one undo step
Dragging any card that is in `picked` translates all picked cards by the same delta (preview for all during the move,
one store write on release, one undo entry); dragging an unpicked card picks it alone (today's behaviour). Selection
bar must not drop `picked` on pointerdown of a picked card.
Files: components/workshop/PipelineNodeCard.tsx (334-386), components/workshop/dragPreview.ts (multi-id preview),
stores/pipelineStore.ts (`setNodePositions(map)` batch action), flow/useCanvasSelection.ts. Effort M.
Evidence: `critic/40-u7-marquee.png`, `critic/42-u7-after-drag.png` (Δ 100,297 vs 0,0); independently matches F-ux-1.
Test: vitest on `setNodePositions` (one history entry) + browser JS PointerEvent drag of 3 picked cards.

## P-critic-2 · U2 + a11y · one "Add layer" and a real tab list in the inspector
(a) LayerTree empty state keeps the sentence, loses its button (LayerTree.tsx:817-821) → exactly one Add layer.
(b) Inspector tab row: `role=tablist`, each tab `role=tab` + `aria-selected` + roving arrow keys; picture tabs
(Retouch / Banana 3 / Layers) only on nodes whose output port is `image`/`image-set` **and** that have a picture version —
today 30 of 45 node types show them, incl. Palette, Style DNA, Character, Location, Import 3D Model, Import Audio, Mix,
Sequence, Format Profile, Transcode, Publish (`panel-sweep.json`). That alone removes the clipping on ~20 node types;
for the rest, keep ⋯ outside the scroller and make the row fit (icon+short label) so **Info is never off-screen**
(clipped on 30/45 today, Info@1437-1491 in a 1440 viewport).
Files: components/workshop/LayerTree.tsx, components/workshop/NodeInspector.tsx (371-414), WorkshopFlow.module.css.
Effort S (a) + M (b). Evidence: `critic/32-u2-two-add-layer.png`, `critic/21-u3-child-info.png`, panel-sweep.json.

## P-critic-3 · U3 · Linked assets both ways, from lineage not only from live wires
Render two groups in the Layers tab (and mirror in Info): **Made from** (incoming edges + `meta.from` of the active
version) and **Used by** (outgoing edges + any version on another node whose `meta.from` points here). Rows are
`<button>`s (select + reveal the node, pick that version). Empty-state copy stops saying "Connect upstream nodes" (that
sentence teaches the one-way model). Adopt @graph's pure `linkedAssets()` in lib/pipeline/lineage.ts.
Files: components/workshop/NodeInspector.tsx (285-299, 643-730), lib/pipeline/lineage.ts (new), store run paths that
stamp `meta.from`. Effort M. Evidence: parent shows (0) / child shows (1) for the same wire (`critic/32-…`, `critic/33-…`).

## P-critic-4 · U10 + feedback · `refs` image input on Storyboard Frames, and refusals that explain themselves
(a) `refs: image-set, multi, optional` on storyboard-frame (same shape as @graph/@director).
(b) Any incompatible wire release shows a hint at the drop point for ~2.5 s: "<Target> has no <type> input — accepts
shotlist, character, location, style" and, when a same-type port exists on another node type, "drop on empty canvas to
add one". Also show the reason on hover during the drag (today only `portDim`).
Files: lib/pipeline/catalog.ts, components/workshop/PipelineNodeCard.tsx (wire release), flow/useWireDrag.ts. Effort S+S.
Evidence: `critic/10-u10-wire-hover.png`, `critic/11-u10-after-drop.png`, control `critic/12-control-wire.png`.

## P-critic-5 · U5 · wheel geometry: anchored submenus, wheel clamped above the film strip, wheel on top
Acceptance numbers to test against (from `u5-measure.json`): for every slice at drop points centre / right edge /
bottom edge, (1) submenu centroid within ±½ slice span of the slice mid-angle (today up to 88° off), (2) every chip
within 300 px of the wheel centre (today up to 515 px), (3) no chip under the inspector, the selection bar or the film
strip, (4) the wheel disc itself above the film strip (LinkWheelOverlay clamps the disc to the canvas rect but only the
menu space uses `stripTop`; bottom drop puts the Storyboard slice inside the strip), (5) wheel z-index above the
selection bar and floating viewers. Geometry must use the rendered `size`, not `WHEEL_SIZE` (F-ux-2).
Files: lib/pipeline/wheelSlices.ts, components/workshop/ChoiceWheel.tsx, flow/LinkWheelOverlay.tsx,
WorkshopFlow.module.css. Effort M. Evidence: `critic/5x-u5-*.png`, u5-measure.json; +1 F-ux-3.
Test: pure vitest over `optionBoxes/childBoxes` at the three spaces asserting (1)-(3).

## P-critic-6 · new (a11y) · every inspector field gets a programmatic label
NodeInspector renders `<label className=fieldLabel>{param.label}</label>` as a sibling with no `htmlFor` and the
control has no id (NodeInspector.tsx:838-868) → **166 of 212 Params controls (78 %) have no accessible name** across the
45 node types (sweep, header title input excluded); the node-title input in the inspector header has no label either.
Fix once: `useId()` per field, `htmlFor`/`id` (or wrap), `aria-describedby` for `param.help`. Same in RetouchPanel,
Nb3Panel, LayerSystem field labels.
Files: components/workshop/NodeInspector.tsx, FieldWidget, RetouchPanel.tsx, Nb3Panel.tsx, LayerSystem.tsx. Effort S.
Evidence: `critic/panel-sweep.json` (unlabeledList per node/tab).

## P-critic-7 · new (a11y) · a keyboard path to nodes and wires
Cards are `tabIndex=-1`, no role/name; the canvas region (`role=region`, tabbable) only pans/zooms. A keyboard user
cannot select a node, so cannot reach any inspector. Ports are divs (tabIndex -1). Proposal: cards `tabIndex=0`
(roving: Tab enters the canvas, arrows move between cards by position), `role=group aria-label="<title> node, <n>
versions"`, Enter = select/open inspector; a "Connect…" item in the node options menu listing compatible targets
(keyboard wiring). Files: PipelineNodeCard.tsx, flow/useCanvasInput.ts. Effort M.
Evidence: sweep `cards tabindex: -1:null:null` ×5; canvas `role=region` label "Arrow keys pan…"; ports `<div tabIndex=-1>`.

## P-critic-8 · new · Add node menu keyboard + state hygiene
Arrow ↑/↓ move through items from the search field (role=menu promises it), Enter adds, Esc returns focus to "Add node";
clear the search on close (it reopens filtered today); open on click as well as pointerdown.
Files: components/workshop/flow/CanvasToolbar.tsx. Effort S. Evidence: `critic/03-addmenu-stale-query.png`, board F-critic-2.

## P-critic-9 · U1 decision guard · one resize path, not three
Import Image › Info already has FORMAT & SIZE (aspect ×9, reframe crop/letterbox, width Keep…2048, PNG/JPEG/WebP,
"Apply → new version", `critic/20-u3-parent-info.png`). The Resize node (U1) must share that code (lib/pipeline/layers.ts
transform) and the Info block should become "Open as Resize node…" — otherwise the app has Expand + Info Format&Size +
Resize. Also align the aspect list: Create Project offers **2.35:1**, node params offer **2.39:1**, neither is a Gemini
ratio (F-photo-13). Effort S (decision + wiring). Evidence as cited.

## P-critic-10 · new · small correctness fixes found in the sweep
- Info empty state "No versions yet — type inside the node or run Generate." shown on 44/45 node types, incl. Import
  Image/Video/Audio and manual Apply nodes → per-execution sentence (import: "Import a file", manual: "Fill the form and
  Apply", AI: "Generate").
- "Delete node" sits 28 px from Close with the same class, no confirm, title-only name (NodeInspector.tsx:358-367) →
  move into ⋯ or confirm + aria-label (+1 F-photo-7).
- Canvas badge "5 nodes · 1 links · 0/8 media" overlaps "+ Add scene"; "1 links" plural.
- Drop-settle can push a card under the Film order strip (`critic/42-u7-after-drag.png`) → settle inside `usableCanvasRect`.
- Fit view ignores the inspector (+1 F-ux-6).
- Import dialog: focus not moved into the dialog (aria-modal=true, focus on body).
- `/api/pipeline/generate` sends the Google key as `?key=` in the URL (generate.ts:42) while Expand/NB3 use the
  `x-goog-api-key` header → switch to the header (keys end up in proxy/server logs). (+1 @photo note)
Files: NodeInspector.tsx, WorkshopFlow.tsx/CSS, lib/pipeline/placement.ts, pages/api/pipeline/generate.ts. Effort S each.
