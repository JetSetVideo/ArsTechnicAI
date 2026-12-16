# R13 JUDGE — Storyboard artist (Léa) · Film node

Walk 2026-12-16, http://localhost:3010, Playwright MCP own context, 1440×900 (plus 1280×720 for F-11). Sandbox "R13 judge storyboard sandbox", Storyboard type.
The first context was closed by something outside my walk after S7, so the scene was rebuilt in a second project: proj-0d790027… for S1–S7, proj-504fd238… for S8–S15.
Fixtures: 10 real PNG imports panel1..10 (ffmpeg testsrc). The 12- and 30-panel scale cards reuse those files, so no new files.
Scene: **Seq 1** = Import1 (P1-P3) + subgroup **Shot** = Import2 (P4-P6); **Seq 2** = Import3 (P7-P9). Setup (imports, groups) used the UI file chooser plus store `groupNodes`. Every judged action used a real mouse or keyboard through `page.mouse` / `page.keyboard`.
Instruments: elementFromPoint at the centre of every control; an in-page sampler of `aria-pressed` and the playhead's x every 25 ms with `performance.now()` (I did NOT use the clock subscription); a fetch wrapper counting `/api/video|generate|nb3|expand` calls; `undoDepth`/`undoLabel` checked after every ⌘Z.
Scripts: `~/.hermes/cache/scratch/r13jsb/s1..s15.js` (prelude + build.py). Shots: `artifacts/r13-film/shots/judge-storyboard/`.

## 1. Scorecard

### SPEC acceptance (my scope)
| ID | Verdict | Measured | Evidence |
|---|---|---|---|
| F-02 | **MET** | Real port→port mouse drag Import(3)→Film gave 3 clips `panel1/2/3.png · 3.0 s` in file order, "3 clips · 9.0 s". This was 1 undo step ("Linked Import · 3 pictures to Film"). Removing the wire gave 0 entries in 1 step ("Removed a link"). ⌘Z → 3 clips, ⌘Z → 0 | S15 dump |
| F-03 | **MET** (film side) | Group toolbar Add to film on Seq 1 (Import + subgroup) gave 1 block "Seq 1 · 6", 6 clips, "6 clips · 18.0 s", entry `group:<id>` `auto`, bracket "Shot". Adding a member to Seq 2 gave 10 clips with "Seq 2 · 4" in the same step ("Moved Extra into Seq 2"); ⌘Z → 9. A 4th picture imported into Import2 gave 10 clips, ⌘Z → 9 (1 step). Import1 leaving Seq 1 gave 6 clips, ⌘Z → 9. Caveat: my 3 real-mouse drags of a card into the plate never joined it (card pushed out to y −279 / 791; regroup code, not Film code), so the 7th member was added with one store write | S3, S4, S5, S7; 02-film-from-groups.png, 03-live-add-member.png |
| F-04 | **MET** | Outer border −188 px at 31.333 px/s gave exactly −6.0 s ("Resized Seq 1 to 12.0 s", block `equal` 288 f). Inner border at 40.286 px/s: roll, block length kept 288 f, timing → `manual` (48/67/29/48/48/48), label "Rolled panel2.png / panel3.png". Inner border +50 px → +30 f (expected 29.8). ⌥-drag on an inner border ripples +1.25 s, total 21.0→22.3. ⌥-drag on an outer border rolls, total 22.25→22.25 ("Rolled Seq 1 / Seq 2"). Even out → 6 × 2.0 s, `equal`. Each = 1 undo step | S9, S13; 06-dock-open.png, 07-manual.png |
| F-06 | **MET** | Card ▶ (real click), total 22.25 s → wall time **22.235 s** (−0.015 s, sampler step 25 ms). Playhead x went 877→1198 and never moved backwards. **0** calls to video/generate/nb3/expand. Space in the band plays and pauses. Space on the canvas does not play (crosshair cursor). Delete in the band removed 1 clip ("Removed panel1.png from Film"), the node stayed (4→4 nodes), focus moved to the next clip, ⌘Z → 9 | S10, S13 |
| F-11 | **PARTLY** | Film zoom 1: **65/73** controls hit at 1440×900 and **65/73** at 1280×720. The 8 misses are the card band's **timestamps** under `WorkshopFlow_nodeFooter` (7) and an SVG (1). The card's "Shot" bracket is also hidden (`WorkshopFlow_node` on top). All dock controls hit, ≥ 24 px. At the 63 % zoom after creation, card ▶ is 19.6×15.2 px and block headers 15.2 px tall (canvas-scaled) | S12, S13; 10-hit-1440.png, 11-hit-1280.png |

### My earlier requirements (users/storyboard-artist.md)
| ID | Verdict | Measured | Evidence |
|---|---|---|---|
| SB1 group → film in one gesture | **PARTLY** | Group-linked film of both sequences: **4 actions** (header, Add to film, header, Add to film) or header + F ×2. Result: entries `group:f1db…`, `group:fb90…`, P1…P9, 2 ribbons. Target was ≤ 3. My 3-action ideal (marquee all + F) gives 3 **node** entries "Import · 3 pictures" ×3, no group ids, no bracket, not live. ⌘A selects nothing ("Pick cards or a group first…") | S3, S13, S14; 12-marquee-F.png |
| SB2 all pictures of a multi-picture node | **MET** | 3-picture Import → 3 clips (S15). Group block flattens 2 Imports → 6 clips | S3, S15 |
| SB3 live group sync | **PARTLY** | Count is live in 1 render and ⌘Z is 1 step. But the appended panel10 lands at the **front** of Import2's clips (P3, **P10**, P4, P5, P6), not after P6. History label for that import is "Renamed Import · 3 pictures" | S4/S5 dump (`variants: panel10#4, panel4#3, panel5#2, panel6#1`) |
| SB4 deterministic order + reorder | **MET** | Band drag of the "Seq 2 · 3" header → P7 P8 P9 P1…P6 ("Moved Seq 2"). ⌥← on a P7 clip gives the same result and focus stays on "Clip 1 of 9, panel7.png". After swapping the plates on the canvas, the inspector's "Reorder from canvas" button (126×24, hit OK) reorders in 1 click ("Reordered Film from canvas"). Every path is undone by one ⌘Z | S8; 04-block-dragged.png, 05-reorder-from-canvas.png |
| SB5 in-app playback | **MET** | See F-06: 22.235 s against 22.25 s, 0 network calls | S10 |
| SB6 equal split + edit | **MET** | 6 panels at 12 s → 2.0 s each. Rolling one inner border → 2.8 / 1.2 s, the others stay at 2.0 s, block total 12.0 s. Even out → 2.0 ×6 | S9 |
| SB7 every control reachable | **PARTLY** | 65/73. Card timestamps and the bracket are covered (see F-11). I measured 1280×720, not 1280×800 | S12 |
| SB8 readable labels | **PARTLY** | Clip labels = file names, no "v3" anywhere. Blocks are labelled with the group names ("Seq 1 · 6"). Clips have **no group path** in their label or aria ("Clip 4 of 9, panel4.png, 3.0 s", expected "Seq 1 › Shot › panel4"). On the card at 9 clips every label is truncated ("pane…"). Blocks made by marquee + F are named after the card ("Import · 3 pictures") | S3, 10-hit-1440.png |
| SB9 scale 12–60 | **PARTLY** | **12 panels:** card clips 26.7 px, dock Fit 70.5 px, 0/12 labels fully readable at Fit, 12/12 after ⌘+ ×2 (110 px). **30 panels:** card clips 10.7 px; **dock Fit leaves the last clip off-screen** (x 1452–1482 against a dock ending at 1440; px/s pinned at the 10 px/s minimum), Fit shows as pressed, 0/30 labels readable. Shift-wheel scrolls to the last clip (right edge 1428); End leaves the view where it is. No page overflow, `visualViewport.scale` stays 1 | S11, S12; 08-scale-12.png, 08-scale-30.png, 09-scale-30-fit.png |
| SB10 findable + migrates | **MET (code)** | `INTENT_FIRST` maps film/timeline/montage/animatic/sequence → Film (addMenuSearch.ts:57-60). I did not re-walk it; F-01/F-08 belong to other judges | addMenuSearch.ts:57 |

## 2. Findings

### SB-J1 [P1] Films created by Add to film / F / "Make a film" are 200 px tall, so the card band's timestamps and subgroup bracket sit under the card footer
What: the 8 card timestamps ("End of panelN at … s — click to type a time", 40×24) fail elementFromPoint: 7 are covered by `WorkshopFlow_nodeFooter`, 1 by an SVG. The "Shot" bracket on the card (top 390, card bottom 435) is covered by `WorkshopFlow_node`. Same result at 1440×900 and 1280×720. The band needs 24+44+16+24 = 108 px. A Film made with Add node gets `defaultHeight` 340.
Evidence: S12 `hit1440.miss`, S13 `cardBracket`; 10-hit-1440.png (no timestamps or bracket on the card).
Where: stores/pipelineStore.ts:1811-1816 builds `want = {w, h: def.defaultHeight}` but writes only `width: want.w`.
Fix: add `height: want.h` to the new Film node (one token). Optionally clip-check the card face so the stamp row never renders under the footer.

### SB-J2 [P1] Dock "Fit to width" does not fit past ~84 s (30 panels × 3 s)
What: at 30 clips, `\` leaves the band at 10 px/s, the track 924 px wide in an 870 px timeline. The last clip is at x 1452–1482 (dock right edge 1440), but Fit still shows as pressed. Léa's 60 panels at 2 s (120 s) would overflow by about 350 px.
Evidence: S12 `scroll30`, 09-scale-30-fit.png.
Where: components/workshop/film/filmEditorStore.ts:9 `MIN_PX_PER_SEC = 10`; FilmEditorDock.tsx:49 `clampPxPerSec(fitPxPerSec(...))`.
Fix: never clamp the fit scale (allow < 10 px/s while `zoom === null`, or lower MIN to about 2). Let manual zoom keep its own floor.

### SB-J3 [P1] Selecting several plates and pressing F loses the group links
What: a Shift-marquee over both sequence plates followed by F gives 3 `node` entries labelled "Import · 3 pictures" with 0 brackets and no ribbons. Adding a panel to a group no longer reaches this film. ⌘A selects nothing. To get a live, group-linked film of 2 sequences Léa has to make 4 separate actions (header + Add to film/F per group).
Evidence: S14 `marqueeF`, 12-marquee-F.png.
Where: components/workshop/film/links/filmActions.ts:33-39 `filmRequestOf`: only the single `selection.groupId` becomes a group source; picked cards are always node sources.
Fix: when every picked card belongs to whole top-level groups that were fully covered, send those groups as `{kind:'group'}` sources in reading order (keep cards outside any group as nodes). One `addToFilm` call → one undo step.

### SB-J4 [P1] A picture appended to an Import lands at the front of its clips, not at its file position
What: importing panel10 into Import2 (P4-P6) gives the band P3 | **P10** | P4 P5 P6 (and the 4-picture block starts with P10). The Import holds `variants = [panel10#4, panel4#3, panel5#2, panel6#1]` because new pictures are prepended. The film reads `variants` as file order.
Evidence: S5 `a_variants`, `a_film.last`.
Where: lib/film/entries.ts:85-86 ("Imports keep file order (variants[0] = first file)"). That holds for one batch, not for an append.
Fix: order import media by an import sequence: `meta.importedAt`/`version` ascending within the node, or a batch-aware sort (batches in import order, files in file order inside a batch).

### SB-J5 [P2] Clip labels have no group path
What: aria/title are "Clip 4 of 9, panel4.png, 3.0 s". `FilmClip.groupPath` exists but is unused. SPEC D4 says "Labels = file/picture label (+ group path)". On a 9-clip card the visible labels are cut to "pane…".
Evidence: S3 clip dump.
Where: components/workshop/film/band/bandModel.ts:138-141 `clipName`, FilmBand.tsx:433 `title`.
Fix: `title`/aria = `${groupPath.join(' › ')} › ${label}` when the path is not empty. The visible text can stay short.

### SB-J6 [P2] Wrong history label when pictures are added to an existing Import
What: adding panel10 to "Import · 3 pictures" is recorded as "Renamed Import · 3 pictures" (the auto-title change wins). The film change is in the same step, which is correct.
Evidence: S4 `a_added.undo`.
Where: describeEdit in stores/pipelineStore.ts (title diff checked before variants).
Fix: report a variants-plus-auto-title change as "Imported 1 picture into <title>".

### SB-J7 [P2] Fit mode rescales the dock band after every trim
What: in the dock in Fit mode, px/s went 31.33 → 40.29 after the resize and → 38.02 after a ripple. The next border has moved under the pointer, and a second drag of the same length gives a different number of seconds.
Evidence: S9 `s0.pps / s1.pps / s5.pps`.
Fix: freeze the scale for the duration of a gesture plus about 600 ms after commit, or turn Fit off after a manual trim and show "Fit" as unpressed.

### SB-J8 [P2] Card-face controls are below 24 px at the zoom the canvas has after Add to film
What: at the 63 % zoom after creation, card ▶ is 19.6×15.2, Open editor 60.6×15.1, block headers 15.2 tall, the "Make a film" chip 59×15. They are 24 px only at 100 %.
Evidence: S10 `play`, S11 `chip/openEditor`.
Fix: counter-scale the face toolbar (as group headers do with `--head-k`), or accept it and document that the dock is the accessible surface.

### SB-J9 [P2] Even out is hidden on blocks narrower than 132 px
What: on the card, a 3-panel block is 107 px wide at 63 %, so the "manual" badge is shown without its Even out button. The inspector still has Even out (FilmPanel.tsx:48).
Where: FilmBand.tsx:395 `manual && w >= 132`.
Fix: when there is no room, show an icon-only Even out (aria-label kept) instead of nothing.

### Note (outside the Film code): my 3 real-mouse drags of a fresh card onto Seq 2 never joined the plate (the card was pushed out, `clusterTitle` null). Someone working on regroup/collision should reproduce this (S6).

## 3. Click/key counts: before vs today
| Goal | Before (R13 persona walk) | Today |
|---|---|---|
| Film of both sequences, P1…P9, group order | **39 clicks** (Layers row → Info → Add to film ×9), no group link | **4 actions** (Seq 1 header · Add to film · Seq 2 header · Add to film) or header + F ×2, group-linked and live. 3 actions if marquee + F, but not group-linked (SB-J3) |
| Play it | impossible | **+1** (card ▶ or Space in the band). Total: 5 = my fallback target. My ideal (⌘A, F, Space = 3) is not reached |
| Reorder sequences | n/a | 1 drag, or ⌥← (1 key), or Reorder from canvas (1 click) |
| 6 panels to 2 s each | n/a | 1 border drag (or 1 typed time); Even out = 1 click |
| Single Import → film | 4 clicks per picture | 1 click ("▶ Make a film" chip), or 1 wire drag |

## 4. Vote
**FIX-FIRST.** The core works: live group blocks, exact timing, real-time playback, single-step undos. SB-J1 (a one-token height fix) hides the card's timestamps and subgroup bracket on every film made by the fast paths, and SB-J2/SB-J3/SB-J4 break Léa's 30-60-panel, multi-sequence work.

## Clean-up
Contexts closed (the tab was sent to about:blank first). Deleted: both sandbox drafts and held-pictures files (proj-0d790027…, proj-504fd238…), plus 20 `public/generated/imp-*-panel*` files (webp + `-original.png`) and their 20 `.owner.json` sidecars naming those ids. 0 "panel" files remain. No paid calls (fetch wrapper: 0). No source edits.
