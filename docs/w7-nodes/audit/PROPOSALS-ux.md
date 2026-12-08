# PROPOSALS — lane `ux` (interaction designer) · Wave A

Evidence: `artifacts/w7-nodes/board-ux.md` (findings F-ux-n), screenshots `artifacts/w7-nodes/ux/`, wheel measurements
`ux/wheel-measure.json`, geometry reference `ux/wheel_geometry_reference.py` (240/240 layout cases pass A1-A3).
Ranked by user value × certainty. Effort S ≤ ½ day, M ≤ 2 days, L > 2 days.

| # | Proposal | U | Files likely touched | Effort | Evidence |
|---|---|---|---|---|---|
| P-ux-1 | Group drag: dragging any marquee-picked card moves all picked cards by the same delta, one undo step | U7 | PipelineNodeCard.tsx, dragPreview.ts, flow/EdgeLayer.tsx, stores/pipelineStore.ts (+`moveNodes`), WorkshopFlow.tsx (pass picked) | M | F-ux-1, ux/06, ux/07 |
| P-ux-2 | Wheel submenus = nose-docked column anchored on the parent slice (exact geometry below) | U5 | lib/pipeline/wheelSlices.ts, ChoiceWheel.tsx, WorkshopFlow.module.css, tests/wheelSlices.test.ts | M | F-ux-3, ux/10-wheel-*.png |
| P-ux-3 | Wheel geometry follows the user's wheel size (200-420) instead of the fixed 280 | U5 | wheelSlices.ts (every fn takes `size`), ChoiceWheel.tsx, LinkWheelOverlay.tsx | S | F-ux-2 |
| P-ux-4 | Inspector tabs by output kind + no clipped tabs | new (U11) | NodeInspector.tsx, WorkshopFlow.module.css | S | F-ux-12, F-director-8, F-photo-6 |
| P-ux-5 | One "Add layer" per layer panel + preview capped at 200 px | U2 | LayerTree.tsx, LayerTree.module.css, NodeInspector.tsx (preview) | S | F-ux-13, F-photo-3, F-photo-8 |
| P-ux-6 | Add node / Fit / reveal respect the inspector (usable rect) | new | lib/pipeline/placement.ts (`newNodeSpot`), flow/useViewGlide.ts (fit), WorkshopFlow.tsx | S | F-ux-6, F-ux-7, F-ux-15, F-critic-4 |
| P-ux-7 | Selection bar avoids covering cards; one selection model during a drag | new | flow/useCanvasSelection.ts, SelectionBar.tsx | S | F-ux-5, ux/06 |
| P-ux-8 | Add node menu: stage rail + arrow keys + clear query on close | U4 support | flow/CanvasToolbar.tsx, WorkshopFlow.module.css | M | F-ux-8, F-critic-2 |
| P-ux-9 | Wheel legibility: opaque plate, dim non-open wedges, `space` excludes the inspector | U5 | ChoiceWheel.tsx, LinkWheelOverlay.tsx, CSS | S | F-ux-14 |
| P-ux-10 | Film order strip: hint is one sentence; node/link badge never overlaps "+ Add scene" | new | film strip component + CSS | S | F-ux-9, F-critic-5 |
| P-ux-11 | Motion panels: "Save params as template" moves into ⋯; Animate Image ambient "None" clears the others | new | NodeInspector.tsx, catalog.ts (image-to-video ambient param) | S | inventory, ux/11-insp-1-* |
| P-ux-12 | Single-file import skips the confirm dialog | new | components/workshop/import/ImportPictures.tsx | S | F-ux-10, ux/04 |

---

## P-ux-1 · U7 group drag (spec)

Today (OBSERVED): marquee picks 3, drag 1 by (+120,+150) px → that card Δ(120,150), the other two Δ(0,0); bar still
"3 nodes" while the inspector shows the dragged node. Cause: `handlePointerDown/Move/Up` use `node.id` only; the preview
store holds one id; `setNodePosition(id)` (PipelineNodeCard.tsx:335-388, dragPreview.ts, pipelineStore.ts:851).

Behaviour
1. Press on a card that is **in `picked`** (card already receives `marked`) → group drag of `picked`. Do NOT call
   `select(node.id)` on press (it opens the inspector and creates a second selection); select on click without move.
2. Press on a card **not** in `picked` → clear `picked`, single drag (today's behaviour).
3. ⇧-press on a card toggles it in `picked` and starts no drag.
4. Preview: `dragPreview` gets `{ ids: string[], dx: number, dy: number }` (scene units). Every card in `ids` draws at
   `stored + (dx,dy)`; EdgeLayer uses the same offset for wire ends. One zustand write per pointermove, all cards read it.
5. Commit on pointerup: new store action `moveNodes(moves: {id,x,y}[])` = ONE `set()` → one undo step; then
   `settleNode` per id. Lane insertion (drag-to-lane) only when a single card is dragged; group drags are free moves.
6. The selection bar hides while dragging (already `!draggingId`) and re-anchors on drop.

Acceptance (browser, JS PointerEvents, any zoom z): marquee 3 cards → drag one by (Δx,Δy) client px → all 3 cards'
`getBoundingClientRect()` move by (Δx,Δy) ±1 px; mid-drag all 3 preview; one ⌘Z restores all 3; picked stays 3.
Unit: pure `applyGroupMove(nodes, ids, dx, dy)` + `moveNodes` creates exactly one history entry.

## P-ux-2 · U5 wheel submenu geometry — "nose-docked column"

Measured today (default 280 px, 7 slices, span 51.4°): chips sit on the slice SEAMS (Script −39°/13°, Motion 167°/219°),
Style DNA floats 357 px out at −29° (Script's side), Visuals' 5 chips form a 91° staircase from 96° to −173° over the
Storyboard and Motion sides and on top of a card. Cause: `boxesOnSides` stacks options on the two boundary rays
(mid ± span/2), and the fallback `chooseArc` rotates the whole arc away by up to 0.85 rad (49°) when space is short.

Definitions (wheel-local, origin = wheel centre, y down; D = wheel size from Settings, default 280):
- rim `r = 0.49·D` (137.2 @280) · nose radius `ρ = r + 10` (147.2) · chip `w×h = 140×34`, gap 6 → pitch `p = 40`.
- slice i of k: `θ = −90° + (i + ½)·360°/k`, `c = cos θ`, `s = sin θ`; nose `N = ρ·(c, s)`.

Layout (side slices `|s| ≤ 0.5`: ≤6 chips per column; top/bottom/diagonal slices: ≤3 chips per column; extra
columns step 146 px outward, or side by side for pure top/bottom):
1. **Horizontal anchor** — `c ≥ 0.3`: column left edge = `N.x` (grows right; 2nd column at +146) ·
   `c ≤ −0.3`: column right edge = `N.x` (grows left; 2nd column at −146) · otherwise: column centred on `N.x`
   (2 columns side by side, centred).
2. **Vertical anchor** — `|s| ≤ 0.5` (side slices): column vertically centred on `N.y` (top = `N.y − H/2`,
   `H = n·40 − 6`) · `s > 0.5` (bottom): top = `N.y`, grows down · `s < −0.5` (top): bottom = `N.y`, grows up.
3. **Rim clearance** — any chip whose nearest point is closer than ρ to the centre is pushed outward in 2 px steps
   (horizontally for side/diagonal slices, vertically for top/bottom). This bends side columns into a rim-hugging arc.
4. **Viewport** (`space` = canvas minus 16 px, minus film strip, minus inspector when open): translate the column ONLY
   along its own axis (vertical for side columns, horizontal for top/bottom) until it fits, but stop when the
   chip nearest the nose would leave the slice band (acceptance A1). Never rotate it to another slice.
   If it still does not fit, the wheel itself moves: `LinkWheelOverlay.placeWheel` reserves room
   `28 + 146` px horizontally and `28 + min(H, 120)` vertically instead of `28` (drop point marked with a 6 px dot +
   1 px leader from the drop point to the wheel centre).
5. **Drill-down (More)** — child column docks to the parent chip's outer side (`x ± (140 + 8)`), top aligned with
   the parent chip, same rules 3-4.
6. **Association cues** — the open wedge keeps `data-open` (full colour), other wedges drop to 45 % opacity; a 1.5 px
   leader in the stage colour (60 %) runs from the wedge's outer-arc midpoint `r·(c,s)` to the nearest chip edge.
   Hover bridge = convex hull of open wedge + column(s) + 12 px (replaces the 420 px pad ring).
7. **Timing / keys** — open on 80 ms dwell (no flicker when the pointer crosses wedges); ←/→ rotate the open slice,
   ↓/↑ walk its chips, Enter picks, Esc closes (focus returns to the canvas).

Reference positions, D = 280, k = 7, n = 3 (chip top-left, wheel-local px):
| slice | θ | nose N | chips |
|---|---|---|---|
| 0 Moodboard | −64.3° | (63.9, −132.6) | [64,−247] [64,−207] [64,−167] |
| 1 Script | −12.9° | (143.5, −32.8) | [144,−90] [148,−50] [148,−10] |
| 2 World | 38.6° | (115.1, 91.8) | [115,92] [115,132] [115,172] |
| 3 Storyboard | 90° | (0, 147.2) | [−70,147] [−70,187] [−70,227] |
| 4 Visuals | 141.4° | (−115.1, 91.8) | [−255,92] [−255,132] [−255,172] |
| 5 Motion | 192.9° | (−143.5, −32.8) | [−284,−90] [−288,−50] [−288,−10] |
| 6 Delivery | 244.3° | (−63.9, −132.6) | [−204,−247] [−204,−207] [−204,−167] |
(add `D/2` to convert to the wheel element's own coordinates.)

Acceptance (vitest on the pure layout, for D ∈ {200, 280, 420}, k ∈ {7, 9}, every slice, n ∈ {1,2,3,5,8}):
- A1 the chip nearest the wheel has its centre within `span/2 + 12°` of θ;
- A2 every chip is ≤ 8 px from another chip of the same submenu (one connected group);
- A3 no chip comes closer than `r + 4` to the centre (never covers a wedge);
- A4 with `space` set at each of the 4 canvas corners, no chip leaves `space` and A1 still holds;
- A5 chips never overlap another chip (gap ≥ 6);
- A6 (after @critic's "≤300 px") for n ≤ 6 every chip centre is ≤ ρ + 250 px from the wheel centre (= 397 @280;
  a fixed 300 cannot hold at D = 420 where ρ alone is 216; today chips reach 515 px);
- A7 (from @critic) the wheel DISC is clamped to `usableBottom` too (today `placeWheel` uses the full canvas height,
  LinkWheelOverlay.tsx:56-57, so a bottom drop puts the lower wedges inside the film strip), and the wheel's z-index
  sits above the selection bar and floating viewers.
The reference script passes A1, A2, A3 and A6 for all 240 cases (`ux/wheel_geometry_reference.py`). Browser check: hover every
slice, screenshot, assert A1/A3 from `getBoundingClientRect()`.

## P-ux-3 · wheel scales with Settings › Node wheel size
`WHEEL_SIZE = 280` and `RIM = 280·0.49 + 6` are module constants while the wheel renders at `groupWheelSize` (200-420).
At 420 the rim is at 206 px but chips are laid out from 143 px → chips cover wedges. Make `size` a parameter of
`optionBoxes`, `childBoxes`, `menuBridge`, `hugRadius`, `hitsCircle`, `boxAt`; ChoiceWheel passes its size. Chip size
stays 140×34 (text legibility), only radii scale. Acceptance: A1-A5 at 200 and 420.

## P-ux-4 · inspector tabs by output kind, nothing clipped
Rule today `!textOnly` → Retouch + Banana 3 + Layers, so video nodes (Import Video, Animate Image, Interpolate,
Stabilize, Animatic) get picture tools; the 6-tab row is 383 px in a 310 px bar → Info and ⋯ clipped (1437-1512 in a
panel spanning x 1122-1434); "Layers · v1" wraps.
- Tab set from the node's primary output port type: `image|image-set` → Params · Retouch · Banana 3 · Versions · Info;
  `video|audio|text|data|…` → Params · Versions · Info. (Import Image: Pictures instead of Params.)
- Rename "Layers" to **Versions** everywhere (versions list first, "Overlay layers" section inside for pictures):
  one word, no "· v1" suffix (count goes in a 16 px badge).
- ⋯ (Node options) and the full-editor button live OUTSIDE the tab scroller, pinned right; the scroller gets
  `overflow-x:auto` + 16 px fade masks. Below 360 px panel width, secondary tabs become icon-only with `aria-label`.
- Footer Generate/Apply is hidden on Retouch/Banana 3 (those tabs have their own Run button) to remove the ambiguous
  "Apply".
Acceptance: every tab's `getBoundingClientRect().right ≤ panel.right` at 1440 and 1280; motion nodes show 3 tabs.

## P-ux-5 · U2 one Add layer + compact preview
- Keep the header "Add layer" (stable position, menu anchor). Empty state = text only: "No overlay layers on this version
  yet — use **Add layer** above to draw, write or mark regions." (LayerTree.tsx ~818-822 button removed).
- Version preview in Layers/Retouch/Banana 3 tabs: `max-height: 200px; object-fit: contain`, click opens the full
  editor; today a portrait preview is ~520 px and pushes Add layer to y = 830 / 913 of 900.
Acceptance: `[...panel.querySelectorAll('button')].filter(b => /Add layer/.test(b.textContent)).length === 1` with 0
and with ≥1 layers; Add layer visible without scrolling at 1440×900.

## P-ux-6 · placement and Fit respect the inspector
- `newNodeSpot` searches free space inside `usableCanvasRect` (canvas minus inspector minus film strip), near the
  viewport centre, then `view.revealNode(id)` with a 220 ms glide. Six consecutive adds must all be visible.
- "Fit whole pipeline" fits into the usable rect (inspector open → right inset 312 + 24).
- Acceptance: after 6 adds and after Fit, every card rect is inside the usable rect.

## P-ux-7 · selection bar placement + one selection model
- Candidate anchors in order: 10 px above the selection bbox, 10 px below, inside the bbox top edge; pick the first
  whose bar rect intersects no unselected card and stays in the usable rect.
- While `picked.length > 1` the inspector stays closed (pressing a picked card no longer calls `select`); the bar is
  the selection UI. Clicking (no drag) a picked card collapses to that single node and opens the inspector.

## P-ux-8 · Add node menu
920×648 panel holds 1558 px of content; Motion/Audio/Montage/Delivery are 1-2.4 screens down.
- Sticky left rail (120 px) of 9 stage chips in pipeline order; click/hover = scroll that group into view; the active
  group highlights while scrolling. NB3 / Light & camera families (U4, F-dp-8) get sub-headings inside Visuals.
- ↑/↓ from the search field moves through visible items (roving tabindex), ←/→ jump group, Enter adds; Esc closes and
  returns focus to "Add node"; query clears on close (F-critic-2).
- Optional "Recent" row (last 5 added types) above the groups.

## P-ux-9 · wheel legibility
Opaque plate `rgb(22,22,28)` under the wedges (today rim alpha is 6 %, the "Import Image" viewer label sits on the
"Moodboard" label); non-open wedges 45 % when a submenu is open; `space.maxX = inspector.left − 16` when the inspector
is open (LinkWheelOverlay.tsx:55-63 only excludes the film strip).

## P-ux-10 · Film order strip
The empty-state hint is split into 5 grid cells ("…: click" | "+ Add scene" | ", or use a node's" | "Info" | "tab …")
when the inspector is open — wrap it in one `<p>` outside the band grid. The "N nodes · N links" badge overlaps
"+ Add scene" at 1440 with the inspector closed — move the badge left of the Map button or into the strip header.

## P-ux-11 · motion panel details
- "Save params as template…" is the first control of every Params tab; move it into ⋯ ("Save as template…").
- Animate Image › Ambient motion: "None" is one more checkbox among 7 multi-select ambients; ticking None must clear the
  others (and ticking any other clears None).
- Motion Direction: "New draft" appears in Versions and in ⋯ — keep Versions only.

## P-ux-12 · single-file import
Choosing one picture opens "Import into Import Image · 1 picture" with a blank thumbnail and an extra click. Skip the
dialog when exactly one file is chosen; keep it for ≥2 / folders.
