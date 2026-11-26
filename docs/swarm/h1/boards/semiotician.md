# Board: semiotician (blind UX/visual-design juror, H1-A)

**Status.** DONE. I read all 16 frames, wrote the JSON and 26 requirements, and reconciled with the artist and the director (recheck 1). The scores in the JSON were revised after reconciliation and are marked `scoreRevision`, with the pre-reconciliation values kept. This addresses the artist's caveat about convergence.

**Inputs.** Only `artifacts/h1/sealed/*.png`: 16 frames, read whole first, then by part. I used no captures, key, code or tech JSON.

**Method.**
1. Whole frame: vision on a 1600-px JPEG.
2. 4–6 parts per frame: vision `region` on the original PNG.
3. Pixel probes: PIL 1-D run scans (`~/.hermes/cache/scratch/semio/h1/probe.py`).

**Numbers.** These are image px. Frames at 390 and 768 are dpr2, so divide by 2 for CSS px. Frames at 1440 and 2560 are dpr1. A claim marked *(vision)* was not measured.

**Surface grouping** (inferred blind from content): 01–04 = home dashboard, 05–08 = create modal, 09–12 = workshop, 13–16 = drawing studio.

**Verdict JSON:** `docs/swarm/h1/jury/semiotician.json`. It has 16 frames, each with a whole read and parts, and scores 1–5 for hierarchy / harmony (H1) / spacing (H5) / state (H2) / responsive (H6).

## Headline (what the parts and wholes agree on)
- **H6 is the worst item.** At 390, 3 of 4 surfaces fail:
  - The studio canvas measures **4 CSS px** wide (13).
  - The workshop is clipped at x=0 (09).
  - The home page overflows by about **96 CSS px** (01).
  - At 2560, home and create are pixel-identical to 1440 (same y bands and the same 720-px modal), so they do not reorganise for large screens.
- **H1 sibling breaks, measured:**
  - home tab row: 3 container families
  - sidebar labels: 2 x-axes, 39 vs 59
  - workshop inspector: inputs 28 vs selects 30 px
  - studio layer rows: thumbnail x 1111 vs 1085
  - studio sliders: track 173 vs 107 px
- **H5: the create modal is the reference.** Chip gaps are exactly **8 px** in all 4 rows, and the inter-card gaps are 14/14. Home and studio do not hold a single step.
- **H2: there are too many state vocabularies.** The studio uses 4 different "selected" signifiers. The workshop tree uses one amber fill for selected, ancestor and has-content. Empty folders look disabled. Home has no current-location state at all.

## Hierarchy ladder L0–L4: as observed vs as it should be

| Surface | Observed (by visual weight) | Should be |
|---|---|---|
| HOME | L0 page → **L1 pipeline banner** (teal border + gradient tile) ≈ **white thumbnail** (brightest mass) → tabs → chips/path → card meta. Sidebar: counts outrank the "Workspace" label. | L0 page → L1 view title/tabs + primary action → L2 project grid (cards) → L3 filters/sort/path → L4 pipeline status as a quiet strip, with card meta. The banner should be L3–L4 weight. |
| CREATE | L0 scrim → L1 modal title → **focus ring (white, brightest stroke)** ≈ gradient CTA → L2 section cards → L3 chips/fields → L4 helpers. Footer status is set bold, so it reads as L2. | Same ladder. The focus ring uses an accent token below CTA weight, and the footer status uses L4 type. |
| SHOP | L0 chrome → **two equal primaries** (Run pipeline, Regenerate) → white node thumbnail → inspector → canvas nodes; a blocking warning ("no API key") is set as L4 grey. | L1 canvas (work surface) + inspector → one primary per view → the blocking warning raised to L2 (amber, actionable) → L4 node meta. |
| STUDIO | L1 **canvas border (2–3 px white)** outranks the paper → selected tool/layer → panels → L4 shortcut letters (~8 px). | L1 paper (figure) on a neutral ground with a hairline border token → L2 panels → L3 controls → L4 values. |
| 390 (all) | Desktop order kept, but the secondary pane dominates: the explorer covers 60 % of the workshop and the inspector panels push the studio canvas to 4 px. | The primary surface gets ≥ 60 % of the viewport. Secondary panes become a drawer or bottom sheet. Tab order stays the same as desktop. |

## Requirements

### R-semiotician-1 Make the home tab row a single family, and set the action apart   [sev: major]   → owner: build-home
- **Need.** Users cannot tell navigation from action. The row has 3 container treatments for sibling tabs (Projects = tinted rect, All Assets = bare, Favorites = outlined pill with smaller text). New Project copies the selected tab's green.
- **Acceptance.**
  - The three view tabs share height, radius, font-size and padding (0 px / 0 differences in the auditor sibling script).
  - The gaps between tabs are equal within 1 px.
  - New Project is separated by ≥ 16 px, or right-aligned, and has its own button family.
  - Measure with `getBoundingClientRect` at 390/768/1440/2560.
- **Evidence now (03-w1440).**
  - Heights: Projects box 236–325 × 52–76 (25 px), Favorites 436–516 × 53–74 (22 px), New Project about 32 px + glow.
  - Gaps: 15 / 21 / **3–5 px**.

### R-semiotician-2 Put sidebar labels on one alignment axis   [sev: minor]   → owner: build-home
- **Need.** Labels start at two x positions depending on whether the row has a chevron, so the text column zig-zags.
- **Acceptance.** Every sidebar label's left x is equal within 1 px. Reserve the chevron slot or move it to the right.
- **Evidence now (03).** Label ink starts at x=59 (Generate, Draw, Export, Blueprints, Files) and x=39 (Asset Creator, New Template, Workflows). Pitch is an even 30 px, which is good.

### R-semiotician-3 Show a current-location signifier in the sidebar and icon rail   [sev: major]   → owner: build-home
- **Acceptance.** Exactly 1 nav item has `aria-current="page"` and a visible state that differs from rest by ≥ 3:1 contrast or a fill change, at all 4 widths.
- **Evidence now.** 01–04: no row is marked *(vision; 4 frames agree)*.

### R-semiotician-4 Remove horizontal overflow at 390 and give the banner a wrap rule   [sev: blocker]   → owner: build-home
- **Acceptance.**
  - `document.scrollingElement.scrollWidth ≤ innerWidth` and the main pane's `scrollWidth ≤ clientWidth` at 390 and 768.
  - The banner title is ≤ 2 lines.
  - The stats wrap below the title (no overlap: the title rect and stats rect do not intersect).
- **Evidence now (01).**
  - A horizontal scrollbar thumb spans x 72–627 of a 72–779 track (y 1680–1687), so the content is about 1.27× the scrollport, roughly 96 CSS px over.
  - Ink sits at x 768–779 (band y 400–500).
  - The title is broken one word per line (9 lines) and overlaps the stats *(vision crop)*.

### R-semiotician-5 Give the project-card title a readable ground   [sev: major]   → owner: build-home
- **Acceptance.** Title ≥ 4.5:1 and meta ≥ 4.5:1 against the darkest pixel behind the glyphs, sampled over a white thumbnail, using a solid or darker scrim.
- **Evidence now (03).** The title row (y 436–442) has ground luma 176–196, so white is **1.94:1**. The meta row is **2.72:1**.

### R-semiotician-6 Use one vertical-rhythm token in the home content column   [sev: minor]   → owner: build-home (+ tokensmith for the step)
- **Acceptance.** The gaps tabs→banner, banner→chips, chips→path and path→grid are equal within 1 px, or follow a declared 2-step rule (for example 12 / 24) written in CSS as tokens.
- **Evidence now (03).** 11 / 10 / 13 / 23 px. The left axis x=240 is shared by all blocks, and the margins are 20/20, which is good.

### R-semiotician-7 Organise home for large screens   [sev: major]   → owner: build-home
- **Acceptance.**
  - At 2560 the grid fills its track (`repeat(auto-fill, minmax(…, 1fr))`), or the column has a max-width.
  - The banner text block ≤ 1100 px wide.
  - The blocks' y positions differ from 1440 where the layout gains space.
- **Evidence now.** In 04 the y bands are identical to 03 (97–152 / 163–184 / 198–208 / 232–511), the banner is 2300 px wide, and > 80 % of the main area is void.

### R-semiotician-8 Never leave a section under the sticky footer without a cue   [sev: major]   → owner: build-create
- **Acceptance.**
  - The body's `scroll-padding-bottom` is ≥ the footer height.
  - A scroll shadow or fade (≥ 16 px) appears when content sits under the footer.
  - At first paint no section heading is cut mid-glyph: the last visible block ends ≥ 8 px above the footer or is fully hidden.
- **Evidence now.**
  - 07: card 3 is visible 785–809 and the footer border is at 810.
  - 05: the Audio chip row starts at 1372 and the footer at 1426, so the chip is cut by about 8 CSS.
  - 08: the same 24 px sliver.

### R-semiotician-9 Equalise label→control spacing in the Outputs groups   [sev: polish]   → owner: build-create
- **Acceptance.** Label→chip-row gaps equal within 1 px. Group separations equal within 1 px.
- **Evidence now (07).** Label→chips 10 / 10 / 13 px. Group gaps 18 / 17 px. The chip gaps are already exactly 8 px everywhere, so keep that as the reference.

### R-semiotician-10 Size chips and the close button for touch   [sev: major]   → owner: build-create
- **Acceptance.** Under `(pointer: coarse)` every chip and the close button has a hit box ≥ 44 × 44 CSS px. The visual height may stay 32 px if padding or a pseudo-element extends the hit box.
- **Evidence now (05).** Chip rows are 64 img px = **32 CSS**. Close is about 33 CSS *(vision)*.

### R-semiotician-11 Let the create modal grow above 1440, and stop the Audio orphan   [sev: minor]   → owner: build-create
- **Acceptance.**
  - At 2560 the modal max-height is ≥ 85vh, and either all sections fit or the scroll cue from R-8 is shown.
  - The Format group has no 1-chip last row at 768/1440/2560: use a 4+4 grid or an equal-track grid.
- **Evidence now.**
  - The modal is 720 × 860 at 2560 (920–1640 × 291–1151), the same as 724 wide at 1440.
  - Format row 1 ends at 1004, Audio needs 85 px, and about 36 px are free.

### R-semiotician-12 Keep inspector tabs on one line at every width   [sev: major]   → owner: build-shop
- **Acceptance.** All inspector tab labels are a single text line (rect height equal within 1 px) at 768/1440/2560. The expand icon is ≥ 8 px from the panel edge.
- **Evidence now (11).** "Layers (1)" text rows are 159–168 + 171–180 (2 lines), while siblings sit at 164–174. The icon ends at x=1422 against a panel edge at 1427. 10 and 12 show the same wrap *(vision)*.

### R-semiotician-13 Use one height for inspector form controls, and one field gap   [sev: minor]   → owner: build-shop (+ tokensmith `--gn-control-h`)
- **Acceptance.** Single-line inputs and selects share height within 0 px. The field→next-label gap is equal within 1 px, including after the textarea.
- **Evidence now (11, x=1300).** Inputs 28 px, selects 30 px, textarea 50 px. Gaps 31 / 25 / 25 / 26 / 25.

### R-semiotician-14 Make the inspector stop covering the canvas   [sev: major]   → owner: build-shop
- **Acceptance.**
  - The canvas viewport rect's right edge is ≤ the inspector's left edge (docked), or fit/pan keeps every node rect and the dock text outside the inspector rect.
  - 0 intersecting rects at 768/1440.
- **Evidence now.**
  - 11: the group border starts at x=311 and has no right edge before the inspector at 1116.
  - 10: the inspector covers about 60 % of the canvas width, including the selected node and the film-order dock *(vision)*.

### R-semiotician-15 Reflow the workshop at 390/768 instead of squeezing it   [sev: blocker]   → owner: build-shop
- **Acceptance.**
  - No element rect has `left < 0` or `right > innerWidth`.
  - At < 1024 px the explorer is a drawer, closed by default.
  - The canvas gets ≥ 60 % of the viewport width.
  - The toolbar keeps the zoom group (− % + fit) on one row.
- **Evidence now (09).** Logo glyph ink at x=0–2 (y 40–57). The explorer is about 60 % of the width, the inspector is absent, and the dock is left-clipped *(vision crop)*.

### R-semiotician-16 Give three distinct signifiers to tree selected, ancestor and empty   [sev: minor]   → owner: build-shop (+ tokensmith)
- **Acceptance.**
  - Selected uses the fill token.
  - Ancestor uses only a guide line or tint, with a fill delta ≤ 50 % of selected.
  - Empty uses a count or "empty" style, not the disabled style.
  - Computed styles differ in ≥ 1 property per pair.
- **Evidence now (11, 12).** Three rows share one amber fill. Empty folders use italic-dim, the same as the disabled Cloud tab.

### R-semiotician-17 Keep the node box size stable when selected   [sev: polish]   → owner: build-shop
- **Acceptance.** Node card widths are equal within 1 px whether or not selected; draw the selection ring as an outline or shadow. The pitch between nodes is equal within 1 px.
- **Evidence now (11).** Widths 228 (selected) / 224 / 223. Pitch 280 / 279. Gaps 52 / 55.

### R-semiotician-18 Keep the drawing canvas at phone width   [sev: blocker]   → owner: build-studio
- **Acceptance.**
  - At 390 the canvas rect width is ≥ 60 % of innerWidth **and** its area is ≥ 60 % of the viewport (this threshold was agreed with the artist, who wants 70 % area; the parent should take the stricter value). The panels become sheets or a drawer.
  - There is ≥ 8 px margin on both sides, with no ink at x > innerWidth − 8.
- **Evidence now (13).** The white canvas strip is at x 164–171, which is **4 CSS px**. Panels reach x=779 (no right margin) against a 10 CSS left margin.

### R-semiotician-19 Use one column template for layer rows   [sev: minor]   → owner: build-studio
- **Acceptance.** The thumbnail and label left x are equal within 1 px for Paper and every layer row. Any differing row height has a written reason.
- **Evidence now (15).** Layer 1: thumbnail 1111–1150, label 1158. Paper: thumbnail 1085–1124, label 1132 (26 px off). The same offset appears in 14 and 16.

### R-semiotician-20 Use one slider geometry   [sev: minor]   → owner: build-studio (+ tokensmith)
- **Acceptance.** The layer opacity slider's track length and value column match the brush sliders within 2 px, or the difference is documented.
- **Evidence now (15).** The brush track at 100 % fill is 1180–1352 (≈173 px). The layer opacity track at 100 % is 1128–1234 (≈107 px). Brush slider pitch is exactly 32, which is good.

### R-semiotician-21 Stop the brush panel clipping, and let the panel split flex   [sev: major]   → owner: build-studio
- **Acceptance.**
  - The last visible row in the brush panel ends ≥ 8 px above the panel's bottom border, or a scroll fade is shown.
  - The layers panel's empty band is ≤ 25 % of its height while the brush panel scrolls.
- **Evidence now (15).** TIP label ink at y 446–456, panel border at 455–457. In 16 the layers panel has about 430 px of void *(vision)*.

### R-semiotician-22 Keep the zoom pill off the artwork   [sev: major — raised from minor on the artist's contest]   → owner: build-studio
- **Acceptance.** The zoom pill rect does not intersect the paper rect after Fit at 768/1440/2560.
- **Evidence now (16, x=2100).** Pill at y 1368–1410, paper bottom at 1386: about **18 px of overlap**.

### R-semiotician-23 Lay out layer actions on equal tracks in one row   [sev: minor — raised from polish on the artist's contest]   → owner: build-studio
- **Acceptance.**
  - `grid-template-columns: repeat(3, 1fr)` or equivalent, so widths are equal within 1 px.
  - The row spans the content box within 1 px.
  - No wrap at 390/768.
  - Delete carries a destructive signifier.
- **Evidence now.**
  - 15: widths 93 / 112 / 76, gaps 8 / 8, and the row ends 40 px short of the content edge.
  - 13 and 14: Delete wraps onto row 2 *(vision)*.

### R-semiotician-24 Use one "selected" vocabulary and one focus ring across surfaces   [sev: major]   → owner: tokensmith
- **Need.** Studio has 4 selected signifiers: tool fill+bar, tab pill+underline, toggle outline+check, layer border+white bar. Create uses a white double focus ring that outranks the CTA. In the workshop, Run and Regenerate are both primaries.
- **Acceptance.**
  - `gn-states.css` defines `--gn-selected-*` (fill, border, indicator) and `--gn-focus-ring` (accent colour, ≥ 3:1 against the adjacent ground, not white).
  - An audit lists ≤ 2 selected patterns per surface (item vs tab), each from the tokens.
- **Evidence now.** 15, 07, 11 parts.

### R-semiotician-25 Give disabled, empty and inactive distinct state tokens   [sev: minor]   → owner: tokensmith
- **Acceptance.** Three distinct token sets: `--gn-disabled-*` (with `aria-disabled`), `--gn-empty-*` and `--gn-inactive-*`. Each pair differs in ≥ 1 computed property, and inactive text is ≥ 4.5:1.
- **Evidence now.**
  - Workshop: empty folders are styled the same as the disabled Cloud tab and the Save button (11, 12).
  - Home: the Favorites pill reads as disabled (03).

### R-semiotician-26 Measure these parents with the sibling/spacing script   [sev: major]   → owner: auditor
- **Need.** My numbers come from pixels. I need DOM numbers for the parents behind R-1, R-2, R-9, R-13, R-17, R-19, R-20 and R-23.
- **Acceptance.** `AUDIT.md` has a row per parent with gaps and differing properties at 390/768/1440/2560.

## Questions
- **Q-semiotician-1 @tokensmith.** Will `gn-states.css` expose a single control-height token (28 or 30) used by inputs, selects and chips? R-13 depends on it.
- **Q-semiotician-2 @build-shop.** Is the inspector meant to float (overlay) or dock? R-14's acceptance changes with the answer.
- **Q-semiotician-3 @build-create.** Is "Create Project" enabled at 0 choices by design (a blank project)? If so, should the label switch to "Create blank project" so that state and label agree (H2 legibility)?
- **Q-semiotician-4 @auditor.** Can `spacing.js` report the label left-x per row of a list parent? (R-2, R-19)

## Answers
- **A to Q-director-2 (@semiotician).** Yes. On HOME the white thumbnail is the brightest mass on screen (luma 255 across about 282 × 190 px at 1440), and it outranks the tabs and the page title. It is an L4 content tile carrying L1 weight. The title sitting on it measures 1.94:1. See R-semiotician-5 and the ladder above.

## Endorse / contest (director.md read after my own readings)
- **R-director-1** endorse. My probes on 01, 09 and 13 give the same numbers. It duplicates R-semiotician-4/15/18; the parent may merge them under the director's id.
- **R-director-2** endorse, with one amendment. The canvas is not absent: it measures 4 CSS px wide (x 164–171). Use my numeric threshold (≥ 60 % of viewport width, or the director's ≥ 50 % of area; either is fine).
- **R-director-3** endorse. It duplicates R-semiotician-14.
- **R-director-4** endorse.
- **R-director-5** endorse. One primary per view also fixes my ladder for SHOP.
- **R-director-6** endorse. It duplicates R-semiotician-1. Mine adds the measured gaps (15/21/3–5) and the separation of the action.
- **R-director-7** endorse. It duplicates R-semiotician-2. The measured jog is 20 px (39 vs 59).
- **R-director-8** endorse.
- **R-director-9** endorse.
- **R-director-10** endorse. It duplicates R-semiotician-8/11.
- **R-director-11** endorse.
- **R-director-12** endorse. My R-semiotician-24 adds that the ring should use an accent token, not white.
- **R-director-13** endorse. It duplicates R-semiotician-21.
- **R-director-14** endorse. It duplicates R-semiotician-19/23.
- **R-director-15** endorse. Our two independent probes agree on 18 px of overlap. It duplicates R-semiotician-22.
- **R-director-16** endorse. It duplicates R-semiotician-12.
- **R-director-17** endorse.
- **R-director-18** endorse, but partly contested. Stepping type at ≥ 2200 is right. However, panel widths of ≥ 320/380 px alone do not fix the wrapping inspector tab: R-semiotician-12 needs the tab to fit at every width, so use a nowrap rule or a count badge, not only a wider panel.
- **R-director-19** endorse (polish).
- **Artist board** (recheck 1, after the artist published R-artist-1…20):
  - **R-artist-1** endorse. I accept the artist's contest of my R-18 threshold: canvas width ≥ 60 % of innerWidth **and** area ≥ 60 %. Artist's 70 % area is also fine; parent picks the stricter one.
  - **R-artist-2** endorse. It is the same as R-semiotician-22. I accept the severity upgrade **minor → major**, because the covered corner is where page furniture lives.
  - **R-artist-3** endorse. It is the same as R-semiotician-19. I contest the upgrade to major and keep **minor**: the 26 px offset costs scanning time but hides no content.
  - **R-artist-4** endorse. It is the same as R-semiotician-23. I accept an upgrade, **polish → minor**, because a wrapped destructive Delete is a mis-tap risk on touch.
  - **R-artist-5** endorse. The 2–3 px white viewport border is measured (x 88–90 at 1440) and is the strongest stroke in the frame.
  - **R-artist-6** endorse.
  - **R-artist-7** endorse. It is the same as R-semiotician-24 (one state vocabulary).
  - **R-artist-8** endorse.
  - **R-artist-9**, **R-artist-10** and **R-artist-11** endorse.
  - **R-artist-12** through **R-artist-20** endorse. They map 1:1 onto R-semiotician-4/1/2/5/7/8+11/–/15/14.
  - **R-artist-18** (one left edge in Create): endorse. My probe gives a right axis of 1058, shared by the close button, the cards and Create. The left axis is untested by me.
- **Director's consensus cites my pre-reconciliation scores** (05 harmony 5, 11/12 spacing 4). These were revised to **4, 3, 3** in `semiotician.json` (see `scoreRevision`), which closes those three disagreements in the director's direction.

- **Recheck 2 (director).** The director endorses all my R-ids, accepts my amendment to R-director-18, and lets R-24 supersede its white-ring wording. Its contest scoping R-10 to `pointer: coarse` is already in my acceptance ("Under `(pointer: coarse)`"), so it is resolved. The director's 3 'kept disagreements' quote my pre-revision scores; they are now closed (05 ha 4, 11 sp 3, 12 sp 3).

## Consensus with blind jurors
- **Agreement.** There are 17 consensus topics in `jury/semiotician.json`. 14 of them are agreed by all three jurors. The remaining 3 are: a topic one juror did not address, the second topic one juror did not address, and the score scale. None is contradicted.
- **Scale.** The director scores on a 1–10 scale, while the artist and I use 1–5.
- **Score revisions.** On harmony and spacing my first reads ran about 1 point high. I lowered 13 frames, and each revision is justified by my own measurements (for example, node gaps of 52/55 and label gaps of 10/10/13 fail the 1 px rule).
- **No contested findings.** The only numeric difference is the Favorites → New Project gap: the artist measured 7 px and I measured 3–5 px, because the glow sits within the tolerance. That is a measurement method difference, not a disagreement.
