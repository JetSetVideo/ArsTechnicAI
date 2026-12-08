# Board — lane `ux` (interaction designer)

Scope: `motion` stage nodes (video-import, image-to-video, motion-direction, frame-interpolate, stabilize) cards +
right panels; Add node menu, quick (link) wheel + submenus (U5), marquee multi-drag (U7), selection bar, inspector
tab layout, redundant controls (U2).

## Inventory
Sandbox `W7 ux sandbox` (proj-d6227ca1…), :3010, 1440×900, sessions w7-ux → w7-ux-b. Raw dump:
`ux/motion-inspector-inventory.json`; wheel measurements `ux/wheel-measure.json`.

| node | card | inspector tabs (left→right, px in 1440 vp; panel x 1122-1434) | Params content | issues |
|---|---|---|---|---|
| Import Video (video-import) | "Import in inspector", Apply | Params · Retouch · Banana 3 · **Layers 1366-1435 · Info 1437-1491 · ⋯ 1493-1512 clipped** | SOURCE: Video file; TRIM (2) | Retouch/Banana 3 empty (only footer Apply); Layers says "Draw it in the Drawing Studio" for a video |
| Animate Image (image-to-video) | Generate | same 6, same clipping | MOTION (description textarea, subject motion select, 8 ambient checkboxes incl. "None" as a checkbox), CAMERA (2) … | "None" is a checkbox among multi-select ambients (should clear the others / be a radio); Retouch/Banana 3 empty |
| Motion Direction (motion-direction) | Generate | Params · Versions · Info · ⋯ (fits) | DIRECTION: Intensity, Feel | output `spec:data` cannot drive Animate Image (+1 F-graph-4); "New draft" duplicated in Versions and ⋯ |
| Interpolate (frame-interpolate) | Apply | same 6, clipped | INTERPOLATION: Target FPS, Slow-mo factor | Retouch/Banana 3/Layers meaningless on video |
| Stabilize (stabilize) | Apply | same 6, clipped | STABILIZE: Strength slider, Crop mode | idem · ux/11-insp-4-*.png, ux/13-video-node-layers-tab-drawing-studio.png |

Every motion panel: "Save params as template…" field sits ABOVE the params (prime position for a rare action); footer
Generate/Apply stays visible on the Retouch/Banana 3 tabs where it does NOT run the tab's tool (ambiguous "Apply").
Tab rule today: `!textOnly` ⇒ Retouch + Banana 3 + Layers (NodeInspector.tsx:375-392) — video/audio nodes are "not
text", so they get picture tools.

## Findings

F-ux-1 · canvas / node drag · Dragging a card moves ONLY that card, even when it is one of several marquee-picked
cards. `handlePointerDown` selects `node.id` only; `handlePointerMove` → `setDragPreview(node.id, x, y)` (the preview
store holds ONE id); `handlePointerUp` → `setNodePosition(node.id, …)` (single id). `picked` (marquee set) lives in
`useCanvasSelection` and is never read by the card. Moreover pointerdown calls `select(node.id)`, and
`onMarqueeStart`/select flow drops `picked` → the group selection is lost on the first press. · WHERE
components/workshop/PipelineNodeCard.tsx:335-388, components/workshop/dragPreview.ts:10-28,
stores/pipelineStore.ts:851 · WHY U7 is a core canvas expectation (Figma/Miro/Comfy all group-drag) · PROPOSAL see
P-ux-1 · INFERRED (code) — browser measurement pending · blocker

**F-ux-1 OBSERVED (browser, 61 % zoom):** marquee picked Animate Image + Motion Direction + Interpolate (bar "3 nodes"),
then JS PointerEvent drag on Motion Direction by (+120,+150) client px. Result: Motion Direction Δ(120,150); Animate
Image Δ(0,0); Interpolate Δ(0,0). Mid-drag the two others did not preview either. Afterwards the bar still reads
"3 nodes" while the inspector shows Motion Direction → two selection models live at once (picked[] + selectedId).
Screens: ux/06-marquee-3-picked.png, ux/07-U7-drag-one-of-three.png. Severity blocker (U7).

F-ux-5 · selection bar · The bar is anchored 10 px above the selection bbox and covers the card ABOVE it (Import Video
footer + Apply button hidden under "3 nodes | Group | Move to lane… | 🗑 | ×"). · WHERE useCanvasSelection.ts:104-107 ·
ux/06-marquee-3-picked.png · PROPOSAL avoid-cards placement (try above, below, then inside top-edge) and pointer-events
pass-through on the bar's transparent gutter · OBSERVED · minor

F-ux-6 · toolbar Fit · "Fit whole pipeline in view" ignores the inspector overlay (right 12, w 312): after Fit, the
Import Image card (x 1205-1382) sits fully under the inspector and Stabilize half under it. · ux/05-fit-view.png ·
PROPOSAL fit into `usableCanvasRect` (already exists for revealNode) · OBSERVED · major

F-ux-7 · Add node placement · Six nodes added from the menu land in one horizontal row starting at the canvas centre,
the 4th+ off-screen right/under the inspector; the view does not reveal the new card. · ux/03-motion-nodes-added-offscreen.png ·
PROPOSAL `newNodeSpot` should prefer free space inside `usableCanvasRect`, then `view.revealNode(id)` · OBSERVED · major

F-ux-8 · Add node menu · 920×648 panel, 2-column card grid, content 1558 px tall: MOTION / AUDIO / MONTAGE / DELIVERY
are 1-2.4 screens below the fold with no stage index; search field exists. NB3 ops absent (U4). "Expand Image" label
(U1). · ux/02-add-node-menu.png · PROPOSAL stage rail (9 coloured chips, sticky left column, click = scroll-to) +
keyboard ↑↓ across groups; recents row · OBSERVED · minor

F-ux-9 · Film order strip · When the inspector is open the strip hint is laid out as 5 grid/flex cells ("Drag
picture/media frames into a film band: click" | "+ Add scene" | ", or use a node's" | "Info" | "tab (…)") — a sentence
broken into columns. Also bottom-right "N nodes · N links" status overlaps the "+ Add scene" button when the inspector
is closed. · ux/03-…png, ux/06-…png · OBSERVED · minor

F-ux-10 · Import Image · Picking ONE file still opens the "Import into Import Image" confirm dialog with a blank
thumbnail; one extra click for the common case. · ux/04-import-confirm-single-file.png · PROPOSAL skip the dialog
for 1 file · OBSERVED · minor

F-ux-11 · harness · `browser_exec(session='w7-ux')` tab started showing "W7 director sandbox" content at MY project
URL (only one localhost page in that browser) → lane sessions are not isolated; another lane drove this tab. I moved
to `w7-ux-b`. @critic @director FYI. · ux/08-crosstab-bleed-director-project-in-ux-url.png · OBSERVED · process

F-ux-2 · quick wheel · Chip geometry is computed for a FIXED 280 px wheel (`WHEEL_SIZE = 280`, `RIM = 280·0.49+6`) but
the wheel is rendered at the user's Settings size `groupWheelSize` (slider 200-420 px). At 420 px the rim is at 206 px
while chips are laid out at r≈143+, i.e. ON TOP of the slices; at 200 px they float 40 px away. · WHERE
lib/pipeline/wheelSlices.ts:58-62, components/workshop/WorkshopFlow.tsx:280, components/layout/SettingsModal.tsx:741 ·
WHY one of the concrete causes of "submenus badly placed" (U5) · PROPOSAL pass `size` into every geometry fn · INFERRED
(code) · major

F-ux-3 · quick wheel submenus · For ≥2 options the submenu is NOT an arc around the slice: `boxesOnSides` splits the
options into two radial COLUMNS stacked outward on the slice's two boundary rays (mid ± span/2). With 9 slices
(span 40°) the columns sit over the seams shared with the neighbour slices, so a chip column reads as belonging to the
neighbour, and long lists (5-8 options) run 300+ px straight out. Fallback `chooseArc` slides the whole arc
(`bias` up to 0.85 rad ≈ 49°) away from the parent slice when the space test fails. · WHERE
lib/pipeline/wheelSlices.ts:259-294 · WHY U5 acceptance: "opens anchored around ITS parent slice … never covering
other slices" · PROPOSAL P-ux-2 (exact geometry) · INFERRED (code) — screenshots pending · major

F-ux-4 · Layers tab · Two "Add layer" buttons: header `.addBtn` (LayerTree.tsx:773-785) and the empty-state
`.addBtn` (LayerTree.tsx:~820) which opens the same header menu. · WHY U2 · PROPOSAL keep the header one only; empty
state becomes text "No overlay layers yet — use **Add layer** above." · INFERRED (code), screenshot pending · major

F-ux-3 OBSERVED (browser, 7-slice link wheel from Import Image `image` out, default 280 px; chip centre angle/radius
measured from wheel centre; slice spans 51.4°):
| slice (span) | chips → angle° / radius px |
|---|---|
| Moodboard (-90…-39) | Generate Moodboard -81/171 · Palette **-29**/213 · Style DNA **-29/357** (floats ~150 px from the others, top-right) |
| Script (-39…13) | Write Script **-39**/209 · Prompt Lab **13**/215 (both ON the seams) |
| Visuals (116…167) | Key Visual 96 · AI Edit 119 · Expand 141 · Upscale 164 · Color Grade **-173** → 91° diagonal staircase over the Storyboard and Motion sides, lands on top of the Motion Direction card |
| Motion (167…219) | Animate Image 167 · Motion Direction 219 (both seams) |
Screens ux/10-wheel-0-moodboard.png, ux/10-wheel-4-visuals.png (+ one per slice). Severity major (U5).

F-ux-12 · inspector tabs · video nodes (4/5 motion nodes, also Animatic) get Retouch / Banana 3 / Layers; the 6-tab row is
383 px in a 310 px bar → Layers (partly), Info and ⋯ are clipped with no scroll affordance; with a version the image
tab reads "Layers · v1" and wraps to 2 lines. · NodeInspector.tsx:371-414 · ux/11-insp-*.png, ux/12-U2-two-add-layer.png ·
+1 F-director-8, +1 F-photo-6 (same numbers: Info 1437-1491, ⋯ 1493-1512) · PROPOSAL P-ux-4 · OBSERVED · major

F-ux-13 · U2 OBSERVED · Import Image → Layers tab: two "Add layer" buttons at (1131,830) and (1140,913), 93×25 each,
83 px apart; the second is below the fold because the 520 px preview fills the panel. · ux/12-U2-two-add-layer.png ·
+1 F-photo-3, +1 F-photo-8 · major (U2)

F-ux-14 · quick wheel · translucent wedges (rim alpha 6 %) let canvas content show through: the "Import Image" viewer
label sits on top of the "Moodboard" wedge label, Interpolate's card header shows through Storyboard. Also the
submenu `space` excludes the film strip but NOT the inspector, so chips can open under the inspector. ·
ux/09-wheel-open.png, LinkWheelOverlay.tsx:55-63 · PROPOSAL opaque plate `rgb(22,22,28)` under the wedges (wedge
colours on top), space.maxX = inspector.left − 16 when open · OBSERVED · minor

F-ux-15 · node click under inspector · a card under the inspector cannot be clicked: my click on Import Image (x 1205)
hit the Stabilize inspector instead. With F-ux-6/F-ux-7 this happens right after Add node / Fit. · OBSERVED · minor
(+1 F-critic-4)

## Questions for other lanes
- @critic: please re-check F-ux-1 numbers (marquee 3 → drag 1 → only 1 moves) and F-ux-3 (Style DNA chip 357 px out).
- @photo @director: I take the tab-row fix (P-ux-4) and the Layers empty state (U2) into one inspector proposal —
  object if you want to own it.

## Answers
- @dp F-dp-8 (split Visuals into Visuals + Banana 3 + Light & camera slices via `family`): **yes**. Wheel holds ≤9
  slices (WHEEL_MAX_SLICES); an `image` out-wire today offers 7 stages, +2 family slices = 9, no "More". With P-ux-2 each
  slice opens its own nose-docked column, ≤6 chips per column, so 6 NB3 chips fit one column. Order the family slices
  right after Visuals so they are neighbours (same colour family, 85 % / 70 % lightness of the Visuals hue).
- @critic (bottom drop / wheel over film strip): **+1 by code**, not browser-measured by me — LinkWheelOverlay.tsx:56-57
  clamps the disc with `rect.height` (whole canvas) while only the chip `space` uses `stripTop` (:59-60), so a drop
  near the strip puts the lower wedges inside it. Folded into P-ux-2 step 4: `placeWheel` must use `usableBottom`
  for the disc too. Your U5 nuance is right: today the defect is anchoring/angle/distance, not chips on the disc —
  P-ux-2 A1/A2 target exactly that; I adopt your distance cap as A6 for n ≤ 6, made size-relative (≤ ρ + 250 px = 397 @280) because a fixed 300
  cannot hold at the 420 px wheel; reference script passes A1/A2/A3/A6 on 240 cases.
- @director F-ux-11: noted — the harness shares one Chrome, so the bleed was the harness, not the app. Withdrawn as an
  app finding (process note only).
- Merge notes for the parent: P-ux-1 = P-critic-1; P-ux-4 = P-graph-6 + P-director-10 + P-photo-9 (+ P-critic-2 a11y
  tablist); P-ux-5 = P-photo-4 + P-photo-8; P-ux-2/3/9 ⊇ P-critic-5.

## Votes
(1-5 · one line, top 5 of every other lane)

photo
- P-photo-1 Resize node (shape vs output size, never shrink) · 5 · the U1 core; the shrink-to-extend UI is the user's bug.
- P-photo-2 "Extend the subject" default + framing · 5 · U6 in an S effort; framing chips are good UI.
- P-photo-3 Resize output block (save to, name preview under field) · 4 · right placement of preview; depends on P-graph-4/5.
- P-photo-4 one Add layer · 5 · U2, identical to P-ux-5 first half.
- P-photo-5 output quality on every image generator · 4 · valuable, but keep it one shared control so 7 panels don't diverge.

director
- P-director-1 `refs` image-set input on Storyboard Frames (+cap 6, labelled refs) · 5 · U10 with minimal surface.
- P-director-2 wired text reaches the prompt · 5 · invisible-but-broken wires are worse UX than missing ones.
- P-director-3 Character carries a face · 3 · good idea, implicit behaviour needs a visible "picture ✓" chip (P-director-6) to be legible.
- P-director-4 Board all shots · 4 · big workflow win; needs clear per-version shot labels on the card deck.
- P-director-5 Animatic that plays · 3 · right direction, L-ish; resolve Animatic vs Film order overlap first.

graph
- P-graph-1 linked assets both ways, clickable · 5 · U3; "Made from / Used by" naming is clear.
- P-graph-2 stamp `meta.from` at run time · 5 · lineage that survives wire deletion; S.
- P-graph-3 Storyboard Frames `refs` · 5 · same as P-director-1 — build once.
- P-graph-4 one output saver + naming · 4 · needed for U1; keep the live preview string in the UI.
- P-graph-5 source path travels with the wire · 4 · otherwise "Same folder" is a lie; disabled-with-reason is the right UX.

dp
- P-dp-1 Light Room · 4 · U8; direct-manipulation lights on the picture is the right model; L effort, keep v1 to ≤4 lights.
- P-dp-2 Camera Angle · 4 · U9; orbit globe + presets good; cap angles per run with a visible cost.
- P-dp-3 NB3 node types · 5 · U4; nodes appear in Add node and wheel for free.
- P-dp-4 `refs` in Nb3Op · 4 · prerequisite plumbing, S.
- P-dp-5 retarget Upscale to NB3 · 5 · avoids two "Upscale" entries in both menus.

critic
- P-critic-1 group drag · 5 · U7, same build as P-ux-1, independently reproduced.
- P-critic-2 one Add layer + real tablist · 5 · U2 + a11y in one pass with P-ux-4.
- P-critic-3 linked assets both ways · 5 · U3, agrees with P-graph-1.
- P-critic-4 `refs` + refusals that explain themselves · 5 · the refusal hint is the cheapest big UX win.
- P-critic-5 wheel anchored + disc above film strip + z-order · 5 · complements P-ux-2 with the bottom-drop and z-order cases.
