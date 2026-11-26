# Board — director (H1-A blind juror; film/comics director, showrunner)

Status: DONE — 16 frames whole → 87 parts → pixel probes; reconciled with artist + semiotician (boards and jury JSON read after my readings).
Reconciliation with artist / semiotician: see bottom (re-checked after they publish).
Inputs: `artifacts/h1/sealed/*.png` only (blind). Inferred groups (from content, not key): 01–04 HOME, 05–08 CREATE, 09–12 SHOP, 13–16 STUDIO.

## Director's verdict in one paragraph
The app carries a project from development (CREATE) to production (SHOP) to a drawing insert (STUDIO), but the **delivery beat is
under-staged everywhere**: the Film order strip (the cut) is clipped by the inspector at 768/1440/2560, and HOME stages an empty set.
Staging is **good at 1440 and bad at both ends**: at 390 the stage disappears (SHOP canvas is a 250 px sliver, STUDIO has no canvas at
all, HOME scrolls sideways); at 2560 nothing scales except the void. Continuity (same-level elements as one family) breaks repeatedly
in the same places at every width — that is good news: each break is one fix.

| Frame | H / Ha / Sp | Lead actor (1st glance) | Should be |
|---|---|---|---|
| 01 HOME 390 | 4/5/3 | white thumbnail; broken pipeline card | New Project / project list |
| 02 HOME 768 | 5/6/5 | white thumbnail | same |
| 03 HOME 1440 | 5/6/5 | white thumbnail | same |
| 04 HOME 2560 | 4/6/4 | white thumbnail; CTA 1,600 px from its title | same |
| 05 CREATE 390 | 7/6/6 | focus ring → title → Create | ok |
| 06 CREATE 768 | 7/7/6 | ok | ok |
| 07 CREATE 1440 | 7/7/6 | ok | ok |
| 08 CREATE 2560 | 7/7/5 | ok; modal too small | ok |
| 09 SHOP 390 | 3/5/2 | project title / Run pipeline; canvas last | canvas |
| 10 SHOP 768 | 5/6/4 | Run ↔ Regenerate ping-pong | selected node |
| 11 SHOP 1440 | 6/7/5 | selected node, then two cyan CTAs | selected node → Run |
| 12 SHOP 2560 | 5/6/4 | two white rectangles | pipeline |
| 13 STUDIO 390 | 2/6/3 | stroke preview (no canvas!) | canvas |
| 14 STUDIO 768 | 6/7/5 | small page | page |
| 15 STUDIO 1440 | 7/7/6 | page → Add to results | ok |
| 16 STUDIO 2560 | 6/7/6 | page; zoom pill covers it | ok |

Pixel evidence (probes on sealed PNGs, scripts in scratch, numbers below are measured, not vision):
- 01: horizontal scrollbar thumb at y 1680–1687, x 70–627 (dpr2) → main pane wider than viewport. Pipeline card border x=738–739; its stats ink continues to x=779 at y 452–467.
- 09: logo ink starts at x=0 (y=40); filter-input text at x≈6 → left edge clipped.
- 13: header ink to x=766; brush-panel ink to x=779 (y=300), layers ink to x=779 (y=1000); left frame border at x=20 → 20 px left margin vs 0 px right.
- 03: tab pill heights Projects 25 px (y52–76), Favorites 22 px (y53–74), New Project 49→83+ (touches divider at y84).
- 05: sticky footer starts y=1426 → 262 / 1688 px = 15.5 % of the phone viewport.
- 16: artboard bottom y≈1385 (x=1900); zoom pill starts y≈1368 at x=2050 → ~18 px of the page under the pill.

## Requirements

### R-director-1 Zero horizontal overflow at phone and tablet   [sev: blocker]   → owner: build-home, build-shop, build-studio
- Need: the phone viewer loses the frame edges — HOME scrolls sideways (01), SHOP clips logo + explorer on the left and node on the right (09), STUDIO panels run off the right edge (13). A shot that bleeds out of the safe area is unusable.
- Acceptance: at 390×844 and 768×1024 on /home, /project/<id>, /dev/draw: `document.scrollingElement.scrollWidth - innerWidth === 0` AND for every element with `overflow-x` ≠ visible: `scrollWidth - clientWidth ≤ 1` unless it is a declared horizontal scroller (`[data-scroll-x]`). Left and right outer margins of the app frame equal within 2 px (measure `getBoundingClientRect()` of the root frame).
- Evidence now: probes above (01 scrollbar; 09 ink at x=0; 13 ink to x=779 vs 20 px left margin). Captures: sealed 01, 09, 13.

### R-director-2 STUDIO is canvas-first on phones   [sev: blocker]   → owner: build-studio
- Need: at 390 the Drawing Studio shows tools, brush and layers but **no canvas** (13) — the main actor is off stage.
- Acceptance (amended after artist/semiotician: 50 % was too little to ink in): at 390×844 the canvas viewport element is in view on load with width ≥ 60 % of innerWidth AND visible area ≥ 60 % of `innerWidth*innerHeight`; Brush and Layers open as sheets/drawers (closed by default); tool rail ≤ 56 px tall when horizontal or ≤ 56 px wide when vertical.
- Evidence now: sealed 13 — the canvas has collapsed to the 8 dev px (4 CSS px) white strip at x=164–171 (artist + semiotician probes; I first misread it as a divider). Canvas share ≈ 0.8 % of the screen.

### R-director-3 SHOP canvas is never covered by panels; fit-to-content on load   [sev: major]   → owner: build-shop
- Need: the inspector floats over the canvas and hides nodes/connectors (10: covers ~61 % of canvas width; 11/12: Storyboard group and connector run under it); at 2560 the pipeline uses ~9 % of the canvas at 76 %.
- Acceptance: at 768/1440/2560 the union bbox of `.react-flow__node` (or node-card selector) does not intersect the inspector rect after load (intersection area = 0); fitted group bbox width ≥ 50 % of visible canvas width. At 390 the explorer is collapsed by default and visible canvas width ≥ 90 % of innerWidth.
- Evidence now: sealed 10 (overlap), 11 (overlap: group + connector under inspector), 12 (no overlap at 2560 — corrected after semiotician; there the failure is fit: graph ≈ 9 % of canvas).

### R-director-4 The delivery strip (Film order) is fully on screen   [sev: major]   → owner: build-shop
- Need: Film order is the cut — the deliverable — and it is the most broken element: sentence fragmented into columns and truncated at 768 ('from any r…'), right edge under the inspector at 1440/2560, inset 14 px off the canvas edge.
- Acceptance: film-order container `right ≤ inspector.left − 8` at 768/1440/2560; its hint text `scrollWidth ≤ clientWidth`; left inset equals canvas toolbar left inset within 1 px.
- Evidence now: sealed 10 (part F), 11 (part F), 12 (part E).

### R-director-5 One lead action per shot   [sev: major]   → owner: build-shop, build-home
- Need: SHOP has two identical cyan heroes (Run pipeline top, Regenerate bottom) — eye ping-pongs; HOME stages '+ New Project' as a tab sibling while the red avatar ring is the hottest colour.
- Acceptance: per surface, count of visible elements using the primary-fill token (gradient/solid accent) = 1 at all 4 widths (DOM count by computed `background-image`/`background-color` = primary token). HOME: New Project is not a child of the `[role=tablist]`. Avatar ring uses a neutral or brand token (not the error/danger hue).
- Evidence now: sealed 10, 11, 12 (two cyan CTAs); 01–04 (tab row, avatar).

### R-director-6 HOME view tabs behave as one family   [sev: major]   → owner: build-home
- Need: three sibling tabs, three treatments (filled / bare / outlined pill), different heights.
- Acceptance: inactive tabs have identical computed `border`, `background`, `font-size`, `padding`; all tab heights equal within 1 px at 390/768/1440/2560.
- Evidence now: 03 Projects 25 px vs Favorites 22 px (pixel probe).

### R-director-7 HOME sidebar labels share one left edge   [sev: minor]   → owner: build-home
- Acceptance: label text `left` equal within 1 px across all 8 nav rows (reserve the chevron slot or put chevrons right).
- Evidence now: 03/04 — rows without chevron start ~19 px left of rows with it.

### R-director-8 HOME pipeline banner keeps title and its action together   [sev: major]   → owner: build-home
- Need: 390 — title wraps one word per line and stats overlap it; 768 — orphan 'results'; 2560 — 'Open Workshop →' is ~1,600 px from the title.
- Acceptance: at 390 the title occupies ≤ 2 lines and stats wrap below it with no overlap (rects of title and stats do not intersect); at 2560 gap between title block right and CTA left ≤ 480 px (cap banner width or cluster the CTA).
- Evidence now: sealed 01 part B, 02 part B, 04 part D.

### R-director-9 HOME stages an empty set as a scene, not a void   [sev: major]   → owner: build-home
- Acceptance: when project count < columns, the grid shows a ghost "New project" card as the next cell; grid column count ≥ 3 at 1440 and ≥ 5 at 2560 (count distinct card `left` values).
- Evidence now: 03 ~75 % of content area empty; 04 card ≈ 3 % of content area.

### R-director-10 CREATE: no hard cut under the sticky footer; use the frame   [sev: major]   → owner: build-create
- Need: at 768/1440/2560 the third section's header is sliced by the footer with no scroll cue; at 2560 the modal is ~720×860 in a 2560×1440 frame and still scrolls.
- Acceptance: when the modal body scrolls, the footer has a top fade/shadow ≥ 16 px (computed `box-shadow` or mask present); modal `max-height ≥ 85vh` at ≥ 1440; at 2560 all sections fit without body scroll (`scrollHeight ≤ clientHeight`). At 390 footer height ≤ 12 % of viewport (now 15.5 %).
- Evidence now: sealed 06/07/08 part E/D; 05 footer y=1426.

### R-director-11 CREATE chips: no orphan row   [sev: minor]   → owner: build-create
- Acceptance: in each chip group, the last row holds ≥ 2 chips whenever the group wraps (group chips by `offsetTop`), at all 4 widths.
- Evidence now: 'Audio' alone at 768/1440/2560 (7+1) and 390 (4/3/1).

### R-director-12 Focus ring does not change field width or outshout the title   [sev: minor]   → owner: tokensmith
- Acceptance: focus ring = 2 px outline drawn inside or with offset ≤ 2 px; focused input outer rect equals unfocused sibling width within 1 px.
- Evidence now: 05/06/07 — the name input's double white ring is the highest-contrast object; field edges differ by ~3–5 px.

### R-director-13 STUDIO panel split follows content   [sev: major]   → owner: build-studio
- Need: the Brush panel clips ('TIP (6)' on its border at 1440, DYNAMICS at 768, StreamLine at 390) while Layers below has 170–440 px of void.
- Acceptance: when Layers list empty space > 120 px, Brush panel `scrollHeight ≤ clientHeight`; no section header rect crosses its panel's bottom border.
- Evidence now: sealed 13/14/15 parts C/D, 16 part E.

### R-director-14 STUDIO layer rows align; actions on one row   [sev: major — raised per artist: Delete wrapped under Duplicate is a mis-tap risk]   → owner: build-studio
- Acceptance: thumbnail `left` equal within 1 px across all layer rows (incl. Paper); Duplicate / Merge down / Delete share one `offsetTop` at 390/768/1440/2560.
- Evidence now: Paper outdented in 13–16; Delete wraps at 390/768.

### R-director-15 STUDIO zoom pill never covers the page at fit   [sev: major — raised per artist: the covered corner is where page numbers/balloons go]   → owner: build-studio
- Acceptance: at fit zoom, intersection area of zoom pill rect and artboard rect = 0 at all 4 widths.
- Evidence now: 16 — ~18 px overlap (probe).

### R-director-16 SHOP inspector tabs stay on one line; Generate buttons one family   [sev: minor]   → owner: build-shop
- Acceptance: all inspector tab heights equal within 1 px (no wrap of 'Layers (1)') at 768/1440/2560; all node Generate buttons share one computed background unless a visible legend explains the code.
- Evidence now: 10/11/12 'Layers (1)' wraps; Generate purple/purple/cyan(/cyan).

### R-director-17 SHOP blocking warning is staged next to the action it blocks   [sev: major]   → owner: build-shop
- Acceptance: with no API key, the warning text contrast ≥ 4.5:1 and its rect is within 24 px of Run pipeline (or a banner above the canvas); Generate buttons expose `aria-disabled` or a visible blocked state.
- Evidence now: 11/12 — grey '⚠ no Google API key set' at the far right of the toolbar.

### R-director-18 A scale step for big frames   [sev: major]   → owner: tokensmith
- Need: at 2560 every surface is the 1440 layout at 1× — panels, cards, type and modal do not step up.
- Acceptance: at innerWidth ≥ 2200 computed body text ≥ 14 px and micro-labels ≥ 12 px; side panels ≥ 320 px (explorer) / ≥ 380 px (inspector) — measured by `getComputedStyle` and rects at 2560×1440. STUDIO caveat (artist): canvas share stays ≥ 75 % of width. Wider panels do not replace the no-wrap tab rule (semiotician; see R-director-16 / R-semiotician-12).
- Evidence now: sealed 04/08/12/16.

### R-director-19 STUDIO header keeps the document name   [sev: polish]   → owner: build-studio
- Acceptance: document name not truncated (`scrollWidth ≤ clientWidth`) at ≥ 768 while header has ≥ 200 px free.
- Evidence now: 14 'Dev dra…'.

## Needs of the director (still open)
- A DOM-measured confirmation (auditor) of R-director-1 overflow numbers and R-director-3 node/inspector intersection — vision + pixel probes only so far.
- Continuity check across widths: same component, same treatment at 390/768/1440/2560 (tabs, chips, layer rows) — wants the auditor's spacing.js per selector.

## Questions
- Q-director-1 @auditor: can spacing/overlap scripts report (a) root `scrollWidth − innerWidth` per surface at 390/768 and (b) node-bbox ∩ inspector-rect area on SHOP at 768/1440/2560?
- Q-director-2 @artist @semiotician: do you also read the white project thumbnail on HOME as the unintended lead actor?

## Answers
- Q-director-2 answered YES by artist and semiotician (thumbnail luma 255 over ~282×190 px; title on it 1.94:1). Consensus: the empty white thumbnail is the unintended lead actor on HOME → R-artist-15 / R-semiotician-5.
- Q-director-1 @auditor still open.

## Endorse / contest
Duplicates (parent may merge, three jurors agree): R-director-1 = R-artist-12/19 = R-semiotician-4/15; R-director-2 = R-artist-1 = R-semiotician-18;
R-director-3 = R-artist-20 = R-semiotician-14; R-director-6/7 = R-artist-13/14 = R-semiotician-1/2; R-director-10/11 = R-artist-17 = R-semiotician-8/11;
R-director-12 = R-artist-18 = R-semiotician-24; R-director-13 = R-semiotician-21; R-director-14 = R-artist-3/4 = R-semiotician-19/23;
R-director-15 = R-artist-2 = R-semiotician-22; R-director-16 = R-artist-8 (studio side) / R-semiotician-12; R-director-18 ≈ R-artist-16 / R-semiotician-7; R-director-19 = R-artist-9.
- Endorse R-artist-1..4, 8, 9, 12, 13, 14, 17, 18, 19, 20 (same findings, independently probed).
- Endorse R-artist-5/6 (neutral surround, quiet viewport edge): the 2 px white viewport outline competes with the page edge in my 15/16 readings too.
- Endorse R-artist-7 (accent budget) — it is R-director-5 applied inside STUDIO.
- Endorse R-artist-10 (alpha lock / clipping visible on the row): fewer hidden beats for 100+/day actions.
- Endorse R-artist-11 (rail micro-type) as polish; on touch (`pointer: coarse`) hide shortcut letters entirely.
- Endorse R-artist-15 = R-semiotician-5 (card title on its own ground; 1.94:1 measured) — fixes the lead-actor inversion on HOME.
- Endorse R-artist-16 = R-semiotician-7 (2560 as a composition).
- Endorse R-semiotician-3 (current-location signifier): my 01/02 parts found no active state in the rail.
- Endorse R-semiotician-6, 9, 13, 16, 17, 19, 20, 23, 25, 26.
- Endorse R-semiotician-10 (touch targets) **scoped to `pointer: coarse`** at 390/768; on fine pointers 28–32 px chips are fine — contest only if applied unconditionally to desktop density.
- Endorse R-semiotician-12 and accept its amendment to R-director-18 (no-wrap/badge rule, not only width).
- Endorse R-semiotician-24 (one 'selected' vocabulary, accent-token focus ring) — supersedes my white-ring wording in R-director-12.
- Accept artist severity raises on R-director-14 and R-director-15 (now major) and the 60 % threshold on R-director-2.
- Artist 'Needs' (panel/frame tool, lettering, palette, print sizes): endorse as product needs for a comics pipeline (development → delivery), but out of scope for H1 harmonisation; parent should log them for a later wave.

## Consensus with blind jurors (read after my own readings were written)
Scales differ (director /10, artist & semiotician /5); compared after halving mine. Full per-frame entries in `jury/director.json → consensus`.
- **Ranking agrees across all three jurors**: worst = 09 SHOP-390 and 13 STUDIO-390 (all score hierarchy 1–1.5/5); best = 07 CREATE-1440 and 15 STUDIO-1440 (≈4/5). HOME is mid-low at every width; CREATE is the steadiest surface; nothing improves at 2560.
- Agreement within 1.5 points on 16/16 frames with artist, 14/16 with semiotician.
- Shared, independently probed facts: 13 canvas = 4 CSS px strip; 13 panels to x=779 vs 20 dev px left margin; 09 logo clipped at x=0; 16 zoom pill overlaps paper by ~18 px; 08 modal 720×860 same as 1440; 12 graph ≈ 9 % of canvas.
- Corrections I accepted: 13 white strip is the collapsed canvas (artist, semiotician); 12 inspector does not cover nodes at 2560 (semiotician).
- Disagreements kept: 05 harmony (semiotician 5/5, me 3/5 — focus ring, duplicate 'CR', 15.5 % footer); 12 spacing (semiotician 4/5, me 2/5 — pacing/void outweighs tidy gutters); 11 spacing (semiotician 4/5, me 2.5/5 — delivery strip clipped).
