# W8 judge `j-ux`: G1 / G3 / G4 from a senior product and interaction designer

Commit 1aa7b1f, dev server :3010. Playwright MCP in a fresh context (1440×900 and 1280×800), paid routes blocked (`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate|image|video|audio)` → 418). Generate and Run were never pressed. Sandbox project "W8 judge ux sandbox" (proj-29ce3f1e…). Its draft and held-pictures file are deleted.

## The process I built (mouse wherever possible)
1. Add node → "Import Image" ×3 → each card's **Pictures…** → OS file chooser (`gen_detailed-character-portrait…12.png`, `gen_test-for-robot…png`, `gen_a-computer…png`) → **Import 1 picture**. (`ux-02-import-dialog.png`, `ux-03-three-imports.png`)
2. Add node → "AI Edit" ×3. I set the positions through the store (two columns) and renamed the cards "Portrait/Robot/Computer source" and "Retouch …".
3. Wired 3× out→in with **real mouse drags** between ports. Edges went 0→3 and the store-gate fallback was not needed. (`ux-04-wired-1440.png`)
4. Click + ⇧-click the 6 cards → selection bar **Group the selection** → "Group 1". Then ⇧-click the 3 sources → **Make a subgroup** → "Group 2". (`ux-05`, `ux-06`, `ux-07-grouped-1440.png`)
5. Renamed both groups from the header tools by mouse → "Portrait treatment" › "Sources". (`ux-12`)

## Verdicts

| # | Verdict | One line |
|---|---------|----------|
| G1 header tools | **PASS-with-defects** | Tools are centred on the header (dx 0–1 px) at 50/100 % and slide to stay on screen at 200 %. No floating bar for groups, at both sizes and every zoom. Keyboard works. But a subgroup's tools are wider than its plate and get **clipped at the canvas edge**, and the plain (unselected) header text is unreadable at ≤ 50 %. |
| G3 corner dblclick fit | **PASS-with-defects** | Double-clicking any of the 4 corners gives a tight plate: 16/17/16/14 scene-px margins. The subgroup is fitted first, it is one undo step, and it works on an unselected plate too. But the corner hit target is **16 scene px, not counter-scaled (7 px on screen at 45 %)**, and corners are invisible until you hover or select. Resizing a subgroup first re-flows its cards. |
| G4 fold / deck | **PASS-with-defects** | Neat deck, badge = direct children (4), header "6 cards", top-left fixed, and the size glides (576×724 → 236×150 mid → 199×88). Clicking the deck opens it. But the fold pill shrinks with zoom (drawn 21×10 px and unreadable at 35 %; hit area does stay 28 px). On a folded subgroup the badge "3" sits right beside the port bundle "3". The folded title truncates ("PORTRAIT TREAT…"), and the parent keeps a big empty hole after a subgroup folds. |

## Evidence

### G1: tools in the header (`ux-10-g1-<W>-z<zoom>[-clip].png`, `ux-11`, `ux-12`)
| run | tools box (x,y,w,h) | header box | centre dx | min button | floating bar |
|---|---|---|---|---|---|
| 1440 z50 | 364,154,401,32 | 324,161,479,18 | +1 | 26 | 0 |
| 1440 z100 | 604,163,401,32 | 325,162,958,36 | +1 | 26 | 0 |
| 1440 z200 | 972,179,461,37 | 326,163,1916,72 | −81 (slid to stay on screen; header is 1916 px wide) | 30 | 0 |
| 1280 z50 | 364,154,401,32 | 325,161,479,18 | 0 | 26 | 0 |
| 1280 z100 | 604,163,401,32 | 325,162,958,36 | +1 | 26 | 0 |
| 1280 z200 | 812,179,461,37 | 326,163,1916,72 | −241 (slid) | 30 | 0 |
- Tools (10; 11 on a subgroup): Rename, Free/Row/Column/Grid, Fit, Fold, Select cards, [Parent], Ungroup, Delete. All are present. Tool text stays 12 px on screen at 50–100 % and 13.8 px at 200 %.
- Subgroup at 80 %: plate 259 px wide, **tools 488 px (534 after rename to "Sources")**, tools.x = 242 < canvas.x ≈ 264. The pencil and the start of the "Portrait treatment › Sources" breadcrumb are cut off under the Explorer edge (`ux-11-g1-subgroup-1440.png`).
- Parent tool (mouse) → selection moves to the parent ✔. Rename by mouse ✔ (store titles updated).
- Keyboard: focus header + Enter → tools open, focus on "Rename Portrait treatment". → moves to "Free". Esc → tools close and focus returns to the header ✔.
- Unselected header title: **7 px on screen at 50 %** (0.72 rem × zoom), about 4 px at 35 % (`ux-38`). The subgroup's "SOURCES" title can't be read in any overview shot (`ux-40-process-overview-1280.png`, zoom 51 %).

### G3: double-click a corner to fit (`ux-20`…`ux-25`)
All at zoom 45 %, 1440×900. Margins are in scene px between the plate and the bbox of its cards and subgroups (top is measured from the header).
- Start (already fitted): G 432×493, margins L16 T17 R16 B14; S the same.
- Messed up by mouse: subgroup SE +70/+50, parent SE +110/+40, parent NW −50/−25 → G 592×608 (L127 T73 R260 B103), S 216×513 (R172). Undo depth 32.
- Double-click the parent **NW** → G 432×543 with L16 T17 R16 B14, S 146×513 with R16. **The subgroup is fitted too, and it is one undo step** (32→33; Undo button → both restored, 33→32).
- **NE, SW, SE** double-clicks each gave the same fitted result (432×543). Undo restored each one.
- Subgroup SE double-click (subgroup selected) → only S fitted (146 wide); G untouched (592×608) ✔.
- Double-click a corner of an **unselected** plate → fits (depth +1) ✔.
- Corner handle measured at 7×7 screen px at 45 % (10×10 at 60 %). The corner mark's `::after` opacity is 0 when unselected and 1 when selected. Nothing tells a new user the corner is double-clickable unless they hover the title tooltip.
- Side effect: dragging the **subgroup's** SE corner re-flowed its cards. "Computer source" moved down by about 110 scene px, so after the fit the subgroup stays tall (463 → 513 px) with uneven gaps (`ux-20`, `ux-21`). This is the pre-existing `resizeCluster` → `placeCluster` repack the header lane already flagged.
- My first G3 run placed the bottom corners under the "Film order" panel, so the drags hit the panel and selected its text instead (old `ux-20` overwritten; numbers re-taken at 45 %). A user would hit the same thing whenever a plate's bottom edge sits under that panel.

### G4: fold / deck (`ux-30`…`ux-38`)
- Open pill: drawn 36×17 at 60 % with a 28 px hit area via `--hit-pad`. Label "Fold", aria-expanded=true, tooltip "Fold the group into a deck".
- Fold "Sources" (mouse) → 199×84 deck, header "SOURCES 3 cards Open", badge "3" (aria "3 items inside · 3 cards in all"), front tile "Portrait source · Import Image" with a thumbnail, and 2 peeking tiles. Bundled wire "3" leaves the deck ✔. **But the badge "3" and the port-bundle "3" sit next to each other on the deck's right edge** (`ux-31`), so two identical numbers mean different things.
- After the subgroup folds, the **parent stays 576×724**: about 75 % of the parent is now an empty hole (`ux-31`). The user has to double-click a corner to tidy it.
- Fold the parent (mouse): top-left 404,151 → 404,151 (does not jump). Mid-animation at 80 ms: 236×150. Closed: 199×88 (60 %) = 332×147 scene. Header "PORTRAIT TREATMENT 6 cards Open". **Badge "4" = direct children** (Sources + 3 retouches), aria "4 items inside (1 subgroup) · 6 cards in all". Tiles: group "Sources · Subgroup · 3 cards" in front (dashed mini plate), then 3 node tiles. The subgroup plate is hidden ✔ (`ux-32`, `ux-33`, `ux-33b`).
- Folded title truncates: "PORTRAIT TREAT…" at 60 % (`ux-33b`). The deck width is fixed at FOLD_TILE_W 300 plus padding, whatever the title length.
- Folded and selected at 1280 / 100 %: tools 466 px wide over a 332 px deck. Fold tool reads "Open". Fit is disabled (correct) (`ux-35`).
- A click on the deck body opens the group (960×1207 at 100 %) ✔ (`ux-36`). The nested Sources fold state is remembered ✔ (`ux-37`).
- At 35 %: pill drawn **21×10 px**. "Fold"/"Open" is about 4 px text, so you can't tell open from folded except by colour (`ux-38`). The hit area is still 28 px.

### Also seen (outside G1/G3/G4 but they hurt this user's process view)
- **Viewer bank overlay** (`WorkshopOverview.tsx:360` `.outputBackdrop`, `WorkshopFlow.module.css:223`, z-index 0, pointer-events none) paints the 3 source thumbnails **over** the plates. It covers the parent's Fold pill and header and the badge in `ux-31`, `ux-33b`, `ux-35`, `ux-40`. Clicks pass through, but the user can't see what they are clicking.
- **Import dialog**: in 3 of 3 runs a real mouse click on "Import 1 picture" did nothing (the dialog stayed open and no upload was made). A DOM `.click()` worked. I could not reproduce it in a 4th probe, so the cause is unknown; it may be a harness artifact. The first dialog's thumbnail was black (`ux-02-import-dialog-0.png`). Imported cards are titled **"Import .png"** (action log "Renamed Import Image undefined"). `ImportPictures.tsx` is another agent's file.
- When a card is selected after a ⇧-click group, the 2 source cards kept a teal "selected" wash after Esc (`ux-07`).

## Defects, ranked (most harmful for a mouse-only user who wants a clear process view)
1. **Corner fit target is tiny and invisible (G3).** It is 16 scene px, so 7 px on screen at 45 %, and its mark is opacity 0 until hover or selection. Fix: in `components/workshop/WorkshopFlow.module.css:653`, make `.clusterNE/.clusterNW/.clusterSE/.clusterSW` `width/height: calc(16px * var(--corner-k, 1))`. Then set `--corner-k: max(1, 1/zoom)` (capped at 3) on the plate style in `GroupPlates.tsx:~266`, next to `--hit-pad`. In `Groups.module.css:206-220`, show a faint corner mark at rest (opacity 0.35) instead of 0. Add "double-click to fit" to the header tooltip (`GroupPlates.tsx:354`).
2. **Subgroup tools are clipped at the canvas edge (G1).** In `GroupToolbar.tsx:97`, `if (right - left > pr.width) x = 0;` keeps a wider-than-plate toolbar centred even when that pushes it past `c.left/c.right`. Fix: replace that line with a clamp to the canvas only: `if (right - left > pr.width) { x = 0; if (left < c.left + pad) x = c.left + pad - left; else if (right > c.right - pad) x = c.right - pad - right; }`. Also consider dropping the breadcrumb crumb (`GroupToolbar.tsx:171`) when the plate is narrower than the tools.
3. **Group titles and the fold pill are not counter-scaled, so the process can't be read at overview zoom (G1/G4).** The header title is 7 px at 50 % and 4 px at 35 %. The pill is drawn 21×10 at 35 %. Fix: in `GroupPlates.tsx:345-400`, wrap icon, title, counts and fold button in a span with `transform: scale(max(1, 0.6/zoom))` and `transform-origin: left center` (the pill keeps `margin-left:auto`, so anchor it right). Or set `font-size: calc(0.72rem * max(1, 0.6 / var(--z)))` on `.clusterTitle` (`WorkshopFlow.module.css:632`) and `.foldBtn` (`Groups.module.css:104-121`; height `calc(28px * max(1,0.6/var(--z)))`), passing `--z: zoom` in the plate style.
4. **Folded subgroup: the badge collides with the port bundle (G4/G5).** Two adjacent "3" circles on the deck's right edge mean different things. Fix: move the deck badge to the top-left (`Groups.module.css:186-189` → `top:-9px; left:-7px; right:auto`), or print the count in the header ("3 cards · 3 inside") and drop the corner badge for subgroups. Alternatively, ports lane: offset widgets ≥ 14 px below the deck's top-right.
5. **Folding a subgroup leaves the parent with a big empty hole (G4).** Parent stayed 576×724 when Sources collapsed to 199×84. Fix: in `GroupPlates.tsx` `toggleFold` (or `setGroupCollapsed` in `lib/pipeline/groupTree.ts`), when the parent's frame was tight before the fold (margins ≤ 24), run `fitGroup(parentId)` in the same setState, so it stays one undo step. Otherwise leave the user's manual frame alone.
6. **Folded title truncates ("PORTRAIT TREAT…").** In `lib/pipeline/groupTree.ts:332-345` `foldedPlateSize`, let the width grow with the title: `w = max(FOLD_TILE_W + 32, measureTitle(title) + counts + pill + 48)`, capped at about 480. Or show the full title in the front deck tile and keep the header short.
7. **Viewer bank paints over the plates** (not in the header lane). Fix: in `WorkshopFlow.module.css:223`, give `.outputBackdrop` `z-index:-1` and make sure `.scene` creates a stacking context above it (`position:relative; z-index:1`). Or render it before the scene in `WorkshopOverview.tsx:360`.
8. **Subgroup resize re-flows its cards** (pre-existing `resizeCluster` → `placeCluster`). Fix: in `stores/pipelineStore.ts` `resizeCluster`, skip `placeCluster` when `layout === 'free'`, and only clamp the frame to the children's bbox.
9. **Import picker** (not the header lane): imported cards are titled "Import .png" (`ImportPictures.tsx` `addPicturesToNode` rename uses an undefined base name). Mouse clicks on "Import N picture" failed 3/3 in this harness; that needs a human check.

## Screenshots
`artifacts/w8-groups/J/ux-00…ux-40-*.png`: G1 = ux-10/11/12, G3 = ux-20…25, G4 = ux-30…38, overview = ux-40-process-overview-{1440,1280}.png.
