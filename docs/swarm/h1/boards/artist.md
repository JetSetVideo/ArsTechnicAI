# Board — artist (H1-A blind juror; comic artist / illustrator / colourist)

Readings: `docs/swarm/h1/jury/artist.json` (16 frames, 91 parts). Inputs: only `artifacts/h1/sealed/NN-wW.png` (blind).
Method (H7): whole frame first, then 4–8 parts per frame judged alone (vision `region=` on 15-w1440, labelled full-res crop
sheets for the rest), then part vs whole compared. Numbers marked **probe** are pillow pixel measurements on the sealed PNGs
(dev px; 390/768 are dpr2, so CSS = dev/2); numbers marked *estimate* are vision readings only.
Surface identity, inferred blind: 01–04 HOME, 05–08 CREATE, 09–12 SHOP, 13–16 STUDIO.

## Verdict in one line per surface (hierarchy / harmony / spacing, 1–5; 390·768·1440·2560)
- HOME 2·3·3·2 / 2·3·3·3 / 1·3·3·2. One white thumbnail is the focal point of every frame. The phone frame overflows, and the 2560 frame stretches into a void.
- CREATE 4·4·4·3 / 4·4·4·4 / 3·3·4·3. The best-composed surface. Three faults: the Audio orphan chip, a section clipped under the footer with no depth cue, and three different left edges.
- SHOP 1·2·3·3 / 2·3·3·3 / 1·2·3·3. Fine at desktop. At 768 and below it falls apart: wrapped toolbar, clipping at x=0, the inspector covering the graph, and the Layers tab wrapping.
- STUDIO 1·3·4·4 / 3·4·4·4 / 2·3·4·3. Canvas-first and well made at 1440/2560. At 390 the canvas is **4 CSS px wide**.

## Part→whole: where the crop contradicted the frame (H7 keeps these as explained disagreements)
- 15 layer rows: the whole frame reads as tidy, but the crop shows Layer 1 thumbnail at x=1111 vs Paper at x=1085 (**probe**, 26 px). The part wins.
- 07 aspect+runtime: the whole frame suggests Outputs is under-separated. In the crop, the group gap (~32) is larger than the in-group gap (~18). The separation exists but is weak (value-flat), not missing.
- 01/02/03 chips: the whole frame reads them as noise. As a part they are an orderly row (equal pills, even gaps). The fault is low value contrast, not spacing.
- 09 tree and 13 tool rail: both are well made in isolation (even 48 / 92 dev px pitch). The frame around them fails. Do not "fix" these parts.
- 12 nodes: equal ~65 px gaps. The "lost in the canvas" reading is about scale (no zoom-to-fit), not spacing.

## Requirements

### R-artist-1 Give the Studio a phone composition: canvas first, panels as sheets   [sev: blocker]   → owner: build-studio
- Need: at 390 the three-column layout is kept and the canvas collapses to a white strip. Nobody can ink, letter or colour there.
- Acceptance: at 390×844 the canvas viewport rect is ≥ 70 % of the window area, and the paper at "fit" is ≥ 300 CSS px wide. Brush/Colour/Layers open as sheets or drawers. Measure with getBoundingClientRect of the canvas viewport element divided by innerWidth×innerHeight (auditor breakpoint script).
- Evidence now: 13-w390 white run x=164–171 dev px at y=800 and y=1200 (**probe**), i.e. 4 CSS px. The inspector fill reaches x=779 (no right margin).

### R-artist-2 Never lay chrome over the paper at fit   [sev: major]   → owner: build-studio
- Need: the zoom pill sits on the bottom-right corner of the artwork at 2560. That is exactly where a page number, signature or last balloon goes.
- Acceptance: at fit zoom, at 390/768/1440/2560, the intersection of the zoom-pill rect with the paper rect is 0 px² (DOM rects).
- Evidence now: 16-w2560 pill y=1368–1417, paper bottom y=1385, right x=2147 (**probe**). The overlap is about 190×18 px.

### R-artist-3 Align every layer row on one column grid   [sev: major]   → owner: build-studio
- Need: the Paper row is indented differently from Layer 1, so the thumbnail column zig-zags. With 20+ layers (inks, flats, shadows, FX, letters) this becomes unreadable.
- Acceptance: the thumbnail left x and the name left x are equal within 1 px across all layer rows, whether selected or not and including Paper, at 4 widths (spacing audit, the row thumbnail and label rects).
- Evidence now: 15-w1440 Layer 1 thumbnail x=1111–1150 vs Paper x=1085–1124 (**probe**, 26 px). Vision sees the same offset at 13/14/16.

### R-artist-4 Keep the layer action buttons on one row and flush with the panel content edge   [sev: major]   → owner: build-studio
- Need: Delete wraps alone onto a second row at 390 and 768, directly under Duplicate. That invites mis-taps on a destructive action.
- Acceptance: Duplicate / Merge down / Delete share one top y (within 1 px) at 4 widths. The last button's right edge equals the blend-select right edge within 1 px, or the row uses equal `1fr` tracks. The gap before Delete is ≥ 8 px.
- Evidence now: 15-w1440 button ink ends x=1372 vs select x=1407 (**probe**, ~35 px ragged); widths 93/112/76, gaps 8/8
  (semiotician probe); wrap visible in 13-w390, 14-w768. Same need as R-director-14 / R-semiotician-23 (merge them).

### R-artist-5 Let me judge colour: a neutral surround and a quiet viewport edge   [sev: major]   → owner: build-studio (+ tokensmith for the token)
- Need: the canvas surround is cool blue-black and the viewport has a 2 px near-white outline. Simultaneous contrast lifts mid-values, so olive drab, khaki and field grey will look lighter than they will print. The outline is a second white edge competing with the paper edge.
- Acceptance: (a) the surround colour comes from one token (e.g. `--studio-surround`), and a user setting offers a neutral grey with R=G=B and luma 45–128 (sampled pixel). (b) The viewport outline is ≤ 1 px with luma ≤ 60, or is absent. Sample the canvas corner at 4 widths.
- Evidence now: 15-w1440 surround (7,7,12), outline (244,244,255) 2 px at x=88–89 (**probe**).

### R-artist-6 Keep everything outside the paper darker than the paper   [sev: minor]   → owner: build-studio
- Need: the brush stroke preview is a near-white block next to the artwork. It is the second-brightest mass on screen and pulls the eye off the page.
- Acceptance: outside the paper rect, no single element larger than 40×40 CSS px has mean luma > 180, except the primary CTA. Measure with a screenshot probe over the inspector cards at 1440.
- Evidence now: 15-w1440 stroke preview ~[1074,155,1408,238] is pale lavender/white (*estimate*, vision ×3 frames).

### R-artist-7 Give the accent a budget: one hot CTA, quieter "selected"   [sev: minor]   → owner: tokensmith (state tokens), then build-studio
- Need: the same hot magenta appears on the CTA, active tool, EN chip, tab underline, 5 slider fills, selected layer and disclosure arrows (~15 places). The CTA stops reading as the one action, and a saturated hue next to the art biases hue judgement.
- Acceptance: separate tokens for primary-action fill vs selected/active outline vs slider fill. In the Studio at 1440, the number of elements whose computed background equals the CTA fill colour is 1 (DOM scan of computed background-color).
- Evidence now: 15/16 whole-frame readings (*estimate*, consistent across 4 widths).

### R-artist-8 Make the inspector tabs equal siblings   [sev: minor]   → owner: build-studio
- Acceptance: the gaps between Brush/Library/Colour/Text/AI are equal within 1 px, or the tabs are equal `1fr` tracks. No tab wraps at 390/768.
- Evidence now: vision reads AI/Text gap as wider at 13/14 (*estimate*). The auditor should measure.

### R-artist-9 Studio header: no truncated title next to empty space, no status outside its card   [sev: minor]   → owner: build-studio
- Acceptance: at 768 the document name is not ellipsised while the header has ≥ its natural width free (compare scrollWidth with clientWidth). At 390 every header child's right edge is ≤ the header card's right edge minus 8 px.
- Evidence now: 14-w768 "Dev dra…", 13-w390 "Not saved yet" crossing the card border (*estimate*).

### R-artist-10 Show clipping and alpha lock on the layer row, not behind a disclosure   [sev: minor]   → owner: build-studio
- Need: flatting and shading under clipping masks is the colourist's most frequent layer action (100+/day, so it should get no animation either).
- Acceptance: each layer row exposes clip and alpha-lock toggles as `button[aria-pressed]`, reachable in 1 click with no disclosure open.
- Evidence now: 15/16 "▸ ALPHA LOCK, CLIPPING, COLOUR LABEL" collapsed.

### R-artist-11 Fix the tool-rail micro-type and zoom label   [sev: polish]   → owner: build-studio
- Acceptance: shortcut letters ≥ 10 CSS px, or hidden on `(pointer: coarse)`. The zoom readout is formatted `57%` (no space). The fit and fullscreen icons differ in shape (not two bracket-squares).
- Evidence now: 13–16 shortcut letters ~7–8 CSS px; "57 %", "19 %", "127 %" (*estimate*).

### R-artist-12 Home on a phone: no horizontal overflow, banner restacked   [sev: blocker]   → owner: build-home
- Acceptance: at 390 and 768, `document.scrollingElement.scrollWidth === clientWidth`. The pipeline banner title takes ≤ 2 lines at 390, with stats stacked under it and no rect overlap between the title and stats.
- Evidence now: 01-w390 grey scrollbar thumb at y=1684 (**probe**). The title runs one word per line, the stats overlap "nodes" and run past the card border at x=739.

### R-artist-13 One treatment for the Projects / All Assets / Favorites tabs; New Project set apart   [sev: major]   → owner: build-home
- Acceptance: the three tabs have equal height, padding, radius, font-size and border-width in the rest state (sibling audit: 0 diffs). The gap from Favorites to New Project is ≥ 16 px, or New Project moves out of the tab group.
- Evidence now: 03-w1440 ink gaps 28 / 22 / 7 px between tabs and CTA (**probe**). Favorites is an outlined pill, its siblings are not.

### R-artist-14 One left edge for the sidebar labels   [sev: minor]   → owner: build-home
- Acceptance: the label text left x is equal within 1 px across all nav items, with or without a chevron. Reserve the chevron slot.
- Evidence now: 03-w1440 label x=59 on chevron rows vs x=39 on Asset Creator/New Template/Workflows (**probe**). Same at 2560.

### R-artist-15 Make the card title readable over its thumbnail   [sev: major]   → owner: build-home
- Acceptance: the title and meta text over the scrim reach ≥ 4.5:1 against the darkest-surrounding scrim pixel under the text box, sampled at 4 widths. Either the scrim starts darker or the text sits below the image.
- Evidence now: white title over light-grey scrim in 01–04 (vision, 4/4 frames).

### R-artist-16 Make 2560 a composition, not a stretch   [sev: minor]   → owner: build-home
- Acceptance: at 2560, the horizontal gap between the banner's title block and its stats block is ≤ 480 px. Either cap content at ≤ 1800 px or add grid columns or larger cards.
- Evidence now: 04-w2560 ~1900 px void in the banner (*estimate*). One 340 px card.

### R-artist-17 No orphan chip and no clip without a depth cue in the Create modal   [sev: major]   → owner: build-create
- Acceptance: (a) the format chips never leave a single chip alone on the last row at 390/768/1440/2560. Use an equal-track grid or reorder; gaps stay equal within 1 px (already 8 px, **probe** 07). (b) When the body can scroll further, a fade or shadow ≥ 16 px tall sits on the footer's top edge; check computed style or a pixel gradient.
- Evidence now: Audio is alone in 05/06/07/08. The yellow section is sliced mid-glyph under the footer in 06/07/08.

### R-artist-18 One left edge in the Create modal, and a focus ring that stays in its column   [sev: minor]   → owner: build-create
- Acceptance: header text, card content and footer text left x are equal within 1 px, or a written reason is given. The focus ring overhangs the field rect by ≤ 2 px.
- Evidence now: 05-w390 header 32 / content 54 / footer 24 dev px (*estimate*). In 07 the ring sits ~6 px outside the label edge (*estimate*).

### R-artist-19 Keep the workshop inside the viewport at 390/768   [sev: blocker]   → owner: build-shop
- Acceptance: at 390 and 768 no visible element has rect.left < 0 or rect.right > innerWidth. Zoom-in, the % readout and zoom-out are one non-wrapping group. The inspector tab labels never wrap: all tab heights are equal within 1 px at 4 widths.
- Evidence now: 09-w390 logo, filter input and tree icons are cut at x=0, and the toolbar splits the zoom group. "Layers (1)" wraps in 10/11/12.

### R-artist-20 The inspector must not cover the graph or the film strip   [sev: major]   → owner: build-shop
- Acceptance: at 768/1440/2560 the rect intersection between the inspector and the film-order strip is 0. At "fit", the node bounding box intersects the inspector rect by 0 px².
- Evidence now: 10-w768 film-order copy is fragmented and clipped under the inspector. In 11-w1440 the Storyboard frame and its outgoing edge run under the inspector.

## Needs of the artist (still open)
- A **panel/frame tool** (stroke-only rectangles with a gutter setting, page presets with trim/bleed/safe area). Today only the Rect (M) tool exists, and it is unclear whether it is a marquee or a shape.
- **Lettering**: balloon + tail, caption box and SFX layer types; a comic font set; balloons on their own text layers above the inks.
- **Colour**: foreground/background swatches plus a saved palette strip on the rail (a WW2 period palette: olive drab, khaki, field grey, sepia, Prussian blue); hex/HSB entry visible without changing tabs.
- **Print reality**: documents bigger than 1600×1000 (e.g. 4000×6000 at 600 dpi) and a halftone/screentone fill.
- A **grey/paper-white proof view** (desaturated chrome while painting) — see R-artist-5/7.

## Questions
- Q-artist-1 @auditor: please measure R-artist-8 (tab gaps) and R-artist-18 (left edges) with DOM rects. My numbers there are vision estimates.
- Q-artist-2 @build-studio: is Rect (M) a selection marquee or a vector shape? A comic panel tool depends on the answer.
- Q-artist-3 @tokensmith: will the state table separate "primary action" from "selected" colour (R-artist-7)?

## Answers
- A to Q-director-2 (@artist): **yes**. The white thumbnail is the single high-key mass, so it leads every HOME frame (01–04), and in SHOP the white node preview does the same. As a colourist: the brightest value on a dark page should be the action or the content title, not a blank paper. Fix it with a darker scrim/caption band or a mid-grey thumbnail ground for empty or near-white art (see R-artist-15, R-semiotician-5).

## Endorse / contest
- Endorse R-director-1, R-semiotician-4, R-semiotician-15. These are the same blockers as R-artist-12/19. Merge them under one overflow script.
- Endorse R-director-2 and R-semiotician-18 (= R-artist-1), but **contest the threshold**: 50 % of the area (director) is too little room to ink in. Settle on canvas width ≥ 60 % of innerWidth **and** area ≥ 60 %.
- Endorse R-director-3, R-director-4 and R-semiotician-14 (= R-artist-20). The film strip is the deliverable.
- Endorse R-director-5: one primary fill per surface. In the Studio this extends to the magenta budget (R-artist-7).
- Endorse R-director-6/7 and R-semiotician-1/2 (= R-artist-13/14). The measurements agree across three probes.
- Endorse R-director-8 and R-semiotician-7 (= R-artist-16), and R-director-9 (ghost "new project" card: good staging of an empty set).
- Endorse R-director-10, R-semiotician-8/11 and R-director-11 (= R-artist-17).
- Endorse R-director-12 and R-semiotician-24. The focus ring must not be white and must not overhang. This is the strongest-value stroke in CREATE.
- Endorse R-director-13 and R-semiotician-21. For colouring and inking, the brush panel must show TIP/DYNAMICS without clipping while Layers sits empty.
- Endorse R-director-14, R-semiotician-19 and R-semiotician-23 (= R-artist-3/4). **Contest severity**: polish/minor → major. A destructive Delete wrapped under Duplicate is a mis-tap risk, and misaligned layer thumbnails cost time on every layer pick.
- Endorse R-director-15 and R-semiotician-22 (= R-artist-2). **Contest severity** minor → major: the corner under the pill is where page numbers and final balloons go.
- Endorse R-director-16/17 and R-semiotician-12/13/16/17/20/25/26.
- Endorse R-semiotician-5 (title 1.94:1, measured) as the evidence for R-artist-15.
- Endorse R-semiotician-10 (44 px coarse targets). The Studio tool rail must meet it too at 390/768.
- Endorse R-director-18 with one caveat for STUDIO: at 2560, panels may grow (inspector ≥ 380 px), but the canvas share must stay ≥ 75 % of the width.
- Endorse R-director-19 (= R-artist-9).

## Reconciliation with the blind jurors (after my readings were written)
- My scores agree with the director's (/10 halved) and the semiotician's within 1 point on 16/16 frames, and the three rankings match: worst 09/13, best 07/15. Per-file detail is in `jury/artist.json → consensus`.
- Facts found by independent probes: the 13 canvas is 4 CSS px; 15 layer thumbnails sit at 1111 vs 1085; the 16 zoom pill overlaps the paper by ~18 px; there is a 01 scrollbar; 03 sidebar labels sit at 59 vs 39; 07 chip gaps are exactly 8 px.
- I accepted the semiotician's measured layer-button gaps of 8/8 and withdrew my vision estimate of 2–4 px.
- Disagreement kept: on 16 spacing I give 3 and the semiotician gives 4, because of the overlay on the artwork. On 05 harmony I give 4 and the director gives 3; the colour-coded sections outweigh the footer weight for me.
- Caveat: the semiotician's final scores equal mine on 13/16 frames. The parts were independent, but the score convergence may come from reconciliation.
