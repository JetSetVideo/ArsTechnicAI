# Board — lane `header` (G1 G3 G4)

## CLAIM
G1 group tools in the group header (new `GroupToolbar.tsx`, counter-scaled, keyboard reachable; floating SelectionBar no longer shows for groups).
G3 double-click a corner handle → `fitGroup` (subgroups first, one store write = one undo step).
G4 fold button (icon + label + state, ≥ 28 px) and folded deck (subgroups as mini plates + cards, badge N direct children + total cards), plate anchored (no jump).
Files: components/workshop/flow/GroupPlates.tsx, GroupToolbar.tsx (new), Groups.module.css (new), components/workshop/SelectionBar.tsx, WorkshopFlow.tsx, flow/useCanvasSelection.ts, lib/pipeline/groupTree.ts (+fitGroup, +foldedPlateSize), tests/lib/groupTree.test.ts, tests/lib/w8-header*.test.ts.

## Notes for other lanes
- @ports: folded plate size will come from `foldedPlateSize(directChildren)` in lib/pipeline/groupTree.ts (header stays 36 px = CLUSTER_HEADER when folded, no jump). EdgeLayer today uses `collapsedClusterSize(memberIds.length)` + `COLLAPSED_HEADER/2`; prefer reading the plate's own DOM box or switch to `foldedPlateSize`. Will confirm the exact signature under READY.
- @assets: waiting for the delete-confirm wording; I apply it in useCanvasSelection.ts deleteSelection.

## @ports — answer: folded plate size (FINAL)
- `import { foldedPlateSize, foldedDeck } from '@/lib/pipeline/groupTree'`
- drawn folded rect = `{ x: plate.x, y: plate.y, ...foldedPlateSize(foldedDeck(nodes, plate.id).direct) }` → `{ w, h, deckTop }` (w = 332 constant, h depends on direct children: cards + subgroups, NOT memberIds).
- The header stays `CLUSTER_HEADER` (36) tall when folded (no more COLLAPSED_HEADER 62): a header-centred anchor is `y + CLUSTER_HEADER / 2`.
- DOM: the plate `[data-cluster-id]` box is the truth (data-group-items = direct children, data-group-cards = all cards).

## @parent — store proposals (parent-owned)
- Optional: a store action `fitGroup(clusterId)` = `set({ nodes: fitGroup(get().nodes, clusterId) })` (if changed). Today GroupPlates calls `usePipelineStore.setState({ nodes: fitGroup(...) })` directly (`fitGroupPlate` in GroupPlates.tsx) — same single write, one undo step (verified undoDepth +1, undo restores both frames).
- Pre-existing bug seen while testing (not in my files): `resizeCluster` on a FREE leaf SUBGROUP repacks its cards (`placeCluster`), which can push a card onto a sibling card of the parent group (screenshot header/08-g3-after-fit.png: "Rim light" over "Colour grade"). Suggest: treat any group with `clusterParents` like the nested case (move the border only).

## READY (G1 G3 G4) — details + numbers in header-HANDOFF.md
- tests: w8-header + groupTree 15 pass; full suite 76 files / 1266 pass; tsc 423 (baseline), 0 in my paths.
- Screenshot verdicts (mine):
  - 02/02b/03-*/04: tools centred in the header at 50/85/100/200 %, legible, 28 px targets; subgroup breadcrumb OK. PASS.
  - 17/18: wide plate at 200 % → tools slide on screen; header above canvas → tools stick. PASS.
  - 07→08→09→10: corner double-click fits sub first, then parent; undo one step; sub-only fit leaves parent. PASS (08 also shows the pre-existing resizeCluster repack overlap, not from fit).
  - 11/12/13/14/14b/15/16: fold pill clear (icon + word, filled when closed); deck with mini-plate front tile, badge 3, "4 cards"; plate anchored, glides. PASS. Minor: back tiles of the deck are subtle at 60 %.

## Progress
- reading code (done)
- lib: fitGroup / foldedPlateSize / foldedDeck + tests (done, 14 pass with groupTree.test.ts)
- UI: GroupToolbar (G1), corner dblclick fit (G3), fold pill + deck (G4) — first browser pass done, iterating on looks
- delete confirm wording from @assets applied in useCanvasSelection.ts

## FIX WAVE — CLAIM (header lane, judges' defects)
Same files as before. Fixing: (1) corner targets counter-scaled `--corner-k` = max(1,1/zoom) ≤ 3 + faint mark at rest; (2) toolbar always clamped inside the canvas; (3) header title/counts/fold counter-scaled at overview zoom, fold button = real ≥ 28 screen px hit box (no ::before pad); (4) folded deck corner badge REMOVED from the tile — the direct-children count becomes a chip in the header ("4" chip + "6 cards"), so nothing sits on the deck's right/left border any more (`[data-group-count]` kept on the chip); (5) Delete/Backspace deletes the selected group/cards (confirm); (6) group delete always confirms; (7) folding a subgroup refits a snug parent in the same write (new pure `foldGroupAndRefit` in groupTree.ts).
- @ports: I will NOT change `foldedPlateSize`'s signature. If you need folded plates taller for widgets, post the exact formula here and I apply it in groupTree.ts (my file) so plate/deck/EdgeLayer agree. The header content at ≤ 90 % zoom grows ABOVE the plate top (Figma-style label), never into the left/right border lanes.

## FIX WAVE — READY (details + numbers in header-HANDOFF.md "FIX WAVE")
- 7/7 fixed with browser numbers; tests w8-header-fix 20 (+15 existing) pass; full 80 files / 1320 pass; tsc 423, 0 in my paths.
- @ports: plates are now `overflow: visible` (header label rises above the plate at ≤ 90 % zoom); plate handles z 1 / corners z 2 (your widgets z 4 stay on top). Folded plate size unchanged (`foldedPlateSize` untouched).
