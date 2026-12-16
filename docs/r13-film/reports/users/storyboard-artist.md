# R13 persona — Storyboard artist (Léa)

Walk: 2026-12-16, http://localhost:3010, Playwright MCP own context, 1440×900, project "R13 storyboard-artist sandbox"
(proj-6e48e6cb-f3c3-4fea-bf88-11ef1dbeff2c, Storyboard type). Fixtures: 9 PNGs panel1..9 (ffmpeg testsrc).
Shots: `artifacts/r13-film/shots/storyboard/NN-*.png`. No paid call: fetch wrapper counted 0 calls to generate/nb3/expand/video (step 15).

## Story
Léa boards a 12-panel spot: one group per sequence, a subgroup per shot. She imports each shot's panels, groups them,
and wants a timed animatic (2 s a panel by default) she can play to the director, then nudge timings.
Test scale: 9 panels in 3 Import nodes → **Group 2 "Seq 1"** = Import1 (P1-P3) + subgroup **Group 1 "Shot"** = Import2 (P4-P6);
**Group 3 "Seq 2"** = Import3 (P7-P9). Target: film P1…P9 in group order, played back.

## Walk log
| # | Step | User actions | What happened | Evidence |
|---|---|---|---|---|
| 1 | Create project | 4 | New Project → name → Storyboard → Create; opens an empty canvas | 01-newproject.png, 02-workshop.png |
| 1b | — | — | **Dead end D0:** Film order "+ Add scene" overlaps the "0 nodes · 0 links / media" map caption (bottom right) | 02-workshop.png |
| 2 | 3 Import nodes | 9 | Add node → type "import" → Enter, ×3. Cards land side by side | 03-addmenu-import.png, 04-three-imports.png |
| 3 | Import 9 pictures | 9 | Per node: select → Files… → pick 3 files. No confirm needed; each card "Import · 3 pictures" | 06-imported.png |
| 4 | Subgroup | 2 | Marquee around Import2 + ⌘G → "Group 1" | 07, 08-group1.png |
| 5 | Sequence groups | 4 | Marquee Import1 + Group 1 + ⌘G → "Group 2 · 1 SUBGROUP"; marquee Import3 + ⌘G → "Group 3" | 10-groups.png; store: clusterIds a2d9/24e5/0d32 |
| 5b | — | — | Names are "Group 1/2/3" in creation order, so the subgroup is "Group 1" and the first sequence "Group 2" (renaming = +2-3 actions each, not counted) | 10-groups.png |
| 6 | Film from a group | 2 | Group toolbar has 10 tools (Rename, Arrange ×4, Fit, Select cards, Save as workflow, Ungroup, Delete): **no film action** (D1). Right-click on the plate header: no menu (D2) | 11-group-tools.png, 12-plate-rightclick.png |
| 7 | Film order "+ Add scene" | 1 | **D3:** elementFromPoint at the button's centre/left/right = `WorkshopFlow_mapCaptionMedia` (the map caption "288 B media"), also after "Hide map". Click does nothing | 13-addscene-menu.png, 15-after-minimap-close.png |
| 7b | (DOM click to see behind it) | — | **D4:** the menu opens at y 654-768, ABOVE the strip, but `.sceneStrip` has `overflow:hidden` → menu invisible; its 3 items hit `WorkshopFlow_canvas`. **D5:** the 3 items all read "Import · 3 pictures · v3" (can't tell nodes/groups apart). Adding all 3 = 3 scenes, ONE picture per node (P1, P4, P7), 3 s each | 16-addscene-menu.png, 17-strip-3scenes.png; SceneStrip.tsx:85-115, pipelineStore.ts:1743-1756 |
| 8 | Info → "Add to film" | 2 | Adds the node's ACTIVE picture again → duplicate scene (P1 twice) | 18-info-tab.png |
| 9 | Switch picture on card | 1 | **D6:** the card's deck buttons "Show panel2.png" are covered by the Import face's "original kept" chip (Playwright: chip intercepts pointer events, 30 s timeout) | Playwright error, step 12 |
| 10 | Layers tab version list | — | Versions listed "v3 · panel1.png / v2 · panel2.png / v1 · panel3.png" — **D7:** version numbers run opposite to file order | 21-layers-tab.png |
| 11 | 9 pictures via Layers→row→Info→Add to film | **39** | Works: 9 scenes P1…P9, "9 scenes · 27.0s", each 3 s. Scene labels say "Import · 3 pictures v3/v2/v1" (node title + reversed version), not the file name or group; the index badge sits over the picture's corner | 22-strip-9scenes.png; store dump |
| 12 | Add Sequence node | 3 | Add-node search: "film" → Import/Generate/Animate Image (**no Sequence**, D8); "timeline" → **0 results**; "montage"/"sequence" → Sequence | 23-addmenu-sequence.png |
| 13 | Wire Import → Sequence | 1 | **D9:** drag from Import "Pictures (image-set)" to Sequence "Clips (video, multi)": no edge. Store gate (`startEdge/completeEdge`) also 0 edges (`portsCompatible('image-set','video')` false, catalog.ts:1401-1411) | 24-wire-import-to-sequence.png, 25-after-wire.png |
| 14 | Run Sequence | 1 | Free (compose). Output = TEXT EDL "Cut · 9 scenes · 27.0s", rows "Import · 3 pictures v3 [cut → next]"; `image:false, video:false`. Reads `scenes`, not its wires (pipelineStore.ts:2033-2060) | 26-sequence-ran.png |
| 15 | Play it | — | **D10:** buttons matching /play|preview|export|render/ on the page: **0**. Animatic node is "Plan only — no video processed" (catalog.ts:684-687) | step 15 dump |

**Totals (today):** setup 28 actions (project 4 + imports 18 + groups 6). Getting the 9 panels into film order: **39 clicks**
(the only route that works for a real pointer), +4 for Sequence. **Played back: impossible.**
Group order was achieved only because Léa added panels by hand in that order; the strip has no link to groups
(SceneRef has no group field, types/pipeline.ts:375-383), so reordering/adding a panel in a group never reaches the film.

## Where stuck
1. No way to send a group/subgroup to the film (D1, D2); film entries are per node AND per active picture only (`addSceneFromNode` takes only the active variant, stores/pipelineStore.ts:1743-1756).
2. The strip's own "+ Add scene" is unreachable (D3) and its menu is clipped (D4).
3. Choosing which picture of an Import goes to the film costs 4 clicks a picture (D6, D7 make it worse).
4. Sequence can't take pictures (D9) and outputs text (step 14). Nothing plays (D10).
5. Scale: strip cards are ~104 px; at 1440 px only ~11 fit (strip body 1156 px wide, scrollWidth = clientWidth at 9). Léa's 12 panels already overflow.

## Verdict on DRAFT F1-F6
- **F1 Film node — YES, essential.** Search must answer "film" and "timeline" (today "film" doesn't list Sequence; "timeline" gives 0 results, step 12). Retire the strip: its add button is dead (D3/D4).
- **F2 Group wiring — YES, it's the core of this persona's flow; spec it more tightly:**
  (a) a plate needs its OWN output port (or "Add to film" in `[data-group-tools]`) — today there's neither (11-group-tools.png);
  (b) an Import with N pictures contributes ALL N, not the active one (`addSceneFromNode` takes only the active variant, stores/pipelineStore.ts:1743-1756);
  (c) order inside a group = reading order of members (x then y), subgroups as nested blocks at their position;
  (d) the entry stays LIVE: adding/removing/reordering a panel in the group updates the film (one undo step);
  (e) labels = picture label/file name + group path ("Seq 1 › Shot › panel4"), never "Import · 3 pictures v3".
- **F3 Band — YES.** Must stay readable at 12-60 panels: zoom/fit-to-width, block brackets for groups/subgroups.
- **F4 Equal split — YES, with two fixes (my opinion):** split equally across LEAF pictures of the block (subgroups get a share proportional to their picture count, so every panel is equal by default); the block's default length = N × default panel time (2 s), not a fixed block length, so adding panel 13 doesn't shrink the other 12. A manual edit "pins" only the edited borders, others stay equal.
- **F5 Play — YES, highest gap.** Nothing plays today (D10); Animatic is plan-only. Preview must not need a render.
- **F6 Few clicks — YES.** Today 39+ clicks and no playback; target below.

## IDEAL path — "film of all groups in order, played back" (3 actions, max 5)
1. **⌘A** (or marquee across the sequence plates).
2. **⇧F** "Film from selection" (also in the selection bar and the wheel): creates a Film node right of the selection, wired to each top-level group in reading order; each group = one block, subgroups nested, panels equal at 2 s.
3. **Space**: plays on the Film card (J/K/L scrub; ←/→ panel step).
Fallback (5): Add node → "film" ↵ (2) · drag Seq 1 plate port → Film (1) · drag Seq 2 plate port → Film (1) · Space (1).

## Top-10 requirements (measurable)
| ID | Pri | Requirement | Acceptance |
|---|---|---|---|
| SB1 | MUST | Group/subgroup → film in one gesture (plate output port + `Add to film` in group tools + ⇧F on a selection) | From 10-groups.png state, ≤3 user actions give 9 entries P1…P9; store dump shows group ids on entries |
| SB2 | MUST | Multi-picture nodes contribute every picture | Import with 3 pictures wired → 3 clips (today 1, step 7b) |
| SB3 | MUST | Live group sync | Add a 4th picture to Import2 → film shows 10 clips within one render, no extra click; ⌘Z removes both in one step |
| SB4 | MUST | Deterministic order = group reading order, subgroup nested | Swap Seq 1/Seq 2 plates on canvas → "Reorder from canvas" (1 action) reorders blocks; band drag reorders without touching the canvas |
| SB5 | MUST | In-app preview playback | Space on a selected Film card plays; `currentTime` advances 0→total ±0.1 s; no fetch to /api/video/create during preview |
| SB6 | MUST | Equal split per leaf + pin on edit (F4) | Block of 6 panels at 12 s → each 2.0 s; drag one inner border to 3 s → that panel 3.0 s, others keep summing to the block |
| SB7 | MUST | Every film control is reachable | elementFromPoint at every Film/strip button centre hits the button at 1440×900 and 1280×800 (today D3/D4 fail) |
| SB8 | SHOULD | Readable labels | Clip label = picture label/file name + group path; no "v3" for the first file (D5, D7) |
| SB9 | SHOULD | Scale to 12-60 panels | 60 clips: band fit-to-width shows all with block brackets; no horizontal page overflow; scroll/zoom in the band |
| SB10 | SHOULD | Findable + migrates | Add-node search "film", "timeline", "animatic", "montage" each lists Film first or second; old `scenes` load as the first Film node's entries with same order and durations |

## Clean-up
Done: 18 `public/generated/imp-*` files (9 working webp + 9 `-original.png`) and their 18 `.owner.json` sidecars naming
proj-6e48e6cb… deleted (0 sidecars left); `.ars-data/pipeline-proj-6e48e6cb…-draft.json` + `held-pictures-…json` deleted;
a fresh context's /home lists 0 "R13 storyboard-artist sandbox" cards. The home card's "Project actions" menu did not open
on a scripted click (`[class*=menuDanger]` count 0), so I deleted the project's files instead of using the UI. Playwright contexts closed.
Note: my first context was closed externally mid-walk (another agent?); the draft survived and the walk resumed in a new context.
