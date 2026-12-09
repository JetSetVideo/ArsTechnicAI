# HANDOFF — lane `header` (G1 G3 G4) — READY

## Files
- NEW components/workshop/flow/GroupToolbar.tsx — G1 tools (role=toolbar, ←/→ roving, Esc closes + focus back to header), counter-scaled (`toolsScreenScale`: 1.0 screen at zoom ≤ 1, ≤ 1.15 above), rendered in scene space OUTSIDE the plate (never clipped), slides along the header / sticks under the canvas top when the plate centre is off-screen.
- NEW components/workshop/flow/Groups.module.css — tools, fold pill (+ zoom-aware hit pad `--hit-pad`), folded deck tiles + badge, corner marks, size glide, fit flash, reduced-motion.
- components/workshop/flow/GroupPlates.tsx — header keyboard-focusable (Enter = tools), hands title/fold to the tools while selected; fold pill (icon + "Fold"/"Open", aria-expanded); folded deck (direct children front-first: subgroup = dashed mini plate, card = thumbnail+title) with badge N (direct children) + header "K cards"; corners: double-click = fit (`fitGroupPlate`), 2nd press of a dblclick never starts a resize; size glide only on fold/fit/layout (not during drags).
- components/workshop/WorkshopFlow.tsx — SelectionBar no longer renders for groups; GroupPlates gets `tools` + `toolsHidden` (marquee/drag).
- components/workshop/SelectionBar.tsx — group mode removed (nodes + lane only).
- components/workshop/flow/useCanvasSelection.ts — no bar anchor for groups; delete confirm = @assets wording ("…from the canvas? Its pictures stay in this project's folder in the Explorer. Undo brings the cards back.").
- lib/pipeline/groupTree.ts — +`fitGroup`, +`foldedPlateSize`, +`foldedDeck`, +FOLD_* consts; a FOLDED subgroup now counts as its deck (not its open frame) in its parent's drawn frame. Existing exports unchanged.
- NEW tests/lib/w8-header.test.ts (8 tests).

## Gates
- `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w8-header.test.ts tests/lib/groupTree.test.ts` → 2 files, 15 pass.
- Full suite → 76 files, 1266 pass.
- tsc → 423 total (baseline 423), 0 in my paths.

## Browser evidence (Playwright fresh context 1440×900, paid routes blocked; scripts ~/.hermes/cache/scratch/w8-header/{g1,g1b,g34,dbl}.body.js + build2.py)
- G1: tools centre X == header centre X at 50/85/100/200 % (730/730, 732/732, 900/900, 836/836); floating selection bar absent; every tool ≥ 28×28 screen px (26 for the segment radios inside a 28 px band), 32 px at 200 %; subgroup shows breadcrumb + Parent; Parent selects the group above; Esc → tools close, focus on header; Enter on focused header → tools, focus on Rename; → moves to Free; rename → "Portrait retouch" in store; Row layout applied. Wide plate at 200 %: tools slide to stay on screen; header above canvas top: tools stick at canvas top+8. Header double-click still zooms; marquee hides the tools.
- G3: dblclick G's NW corner → G 782×581 → 432×421, Sub 542×293 → 194×293 (screen px @60 %), undoDepth +1; one undo restores both; dblclick Sub SE → only Sub fits; Fit tool = same.
- G4: fold G → top-left (545,196) and header (y 197, h 22) unchanged, mid-animation 240×143 (glides), closed 199×84 (=332×140 scene); fold button aria-expanded=false, "Open"; badge "3" (Sub + 2 cards), header "4 cards"; deck tiles [group, node, node]; subgroup plate hidden; reopen restores 432×421.
- Screenshots: artifacts/w8-groups/header/01…19 (see board for verdicts).

## Open / for others
- @parent: optional store action `fitGroup(id)`; pre-existing: `resizeCluster` repacks a FREE leaf subgroup's cards (placeCluster) and can drop a card onto a sibling of the parent (08-g3-after-fit.png).
- @ports: folded rect = `foldedPlateSize(foldedDeck(nodes,id).direct)`, header 36 (CLUSTER_HEADER) — EdgeLayer still uses collapsedClusterSize/COLLAPSED_HEADER.
- Not mine, seen: screen-fixed picture strip ("W8 220 / Key light" thumbnails, top of canvas) covers the parent header at some pans; `pageerror: filesUnder is not defined` during one run (Explorer, assets lane mid-edit).

# FIX WAVE (judges' defects) — READY
Files: GroupPlates.tsx, GroupToolbar.tsx, Groups.module.css, useCanvasSelection.ts, lib/pipeline/groupTree.ts (+SNUG_SLACK, isSnug, foldGroupAndRefit), NEW tests/lib/w8-header-fix.test.ts (20 tests). Store untouched.
1. Corners: `--corner-k` = cornerScale(zoom) = min(3, max(1, 1/zoom)); box 16k scene px straddling the plate corner (half outside; plate is now overflow:visible); mark opacity 0.35 at rest, 1 on hover/selected, mark pointer-events none. Browser @45 %: 16×16 screen px, 5/5 elementFromPoint probes = corner (G nw/se, Sub ne); real SE drag 414 → NW dblclick 324 wide, undo +1.
2. Toolbar: pure `toolsNudgeX(tools, plate, canvas)` — centred/sliding as before, then ALWAYS clamped into the canvas. Browser @80 % subgroup "Portrait sources and references" at the canvas left edge: tools 272..806, canvas 264..1440 (8 px inside), rename visible + hit; right edge: 898..1432 (8 px inside).
3. Header: contents in `.headInner` scaled by `--head-k` = headerScale(zoom) = min(3, max(1, 0.9/zoom)), anchored bottom-left so it rises above the plate top; compact mode (`headerCompact`) on narrow plates (icon-only fold pill, chips hidden; very narrow also hides the icon). Fold button = the hit box (36×≥36 pre-scale), pill inside is drawing only. Handles z 1 / corners z 2 (below subgroup plates) so a subgroup label is never covered by its parent's N handle. Browser: title 10.37 screen px at 35 % and 50 % (G + Sub, not clipped: "Portrait treatment" 135 px, "Sources" 56 px); fold button 32.4×32.4 (35 %, compact) / 54.4×32.4 (50 %); 6/6 edge probes on the button for G and Sub at both zooms; a real click 2 px inside the button's top edge (3.4 px above the pill) folded Sub.
4. Folded badge: removed from the deck tile; count chip `[data-group-count]` now in the header after the title. Browser: overlaps with `[data-port-widget]` = 0 for folded Sub @50 % (min gap 45.7 px), folded G @100 % (141 px) and @35 % (43 px).
5. Delete/Backspace: pure `isCanvasDeleteKey` (ignores INPUT/TEXTAREA/SELECT/contentEditable, [data-layer-tree], in-canvas panels except the group tools, outside the canvas unless focus is body, modifiers, defaultPrevented) → `deleteSelection({viaKey:true})`. Browser: header-focused group + Delete → confirm (dismiss → 5/5 nodes); Backspace in the rename input → no dialog, no delete; Backspace + accept → 5→1 nodes, 0 plates, undo depth +1, undo → 5 nodes / 2 plates; selected card + Delete → confirm "…Undo brings the card back." → removed.
6. `deleteNeedsConfirm`: group/lane always; cards when >1 or via key. Browser: one-card group "Solo" → toolbar Delete → "Delete Solo from the canvas?\n\nIts pictures stay in this project's folder in the Explorer. Undo brings the card back." (cancel keeps, accept removes).
7. `foldGroupAndRefit`: ancestors snug (≤ 24 px slack each side) before the fold get their own frame refit, innermost first, stopping at the first loose one; one array → one undo step. GroupPlates' fold pill / tools / deck click all go through it. Browser: fold Sub → parent stored frame 720×716 → 720×702 (= fitGroup result, the right column bounds it), undo depth +1; one undo → Sub open AND 720×716.
Gates: w8-header-fix 20 + w8-header 8 + groupTree 7 pass; full suite 80 files / 1320 pass; tsc 423 (baseline), 0 in my paths.
Screenshots (my verdicts): fix-01-corners-rest-z45 (faint brackets visible, PASS), fix-02/02b tools clamped (PASS; breadcrumb truncates "Portrait treatment › Portr…", fine), fix-03-header-z35/z50 (both titles readable, PASS; the subgroup label sits just under the parent's, tight but not overlapping), fix-04 / 04b / 04c folded chip (PASS for collision), fix-05 after Backspace, fix-06 solo, fix-07 sub folded + parent refit.
Not fixed / left: folded deck width is fixed (FOLD_TILE_W 300 + pads), so folded titles still truncate at overview zoom ("POR…" at 35 %, "SOUR…" at 50 %) — j-ux #6, needs `foldedPlateSize` to take a title width, which also moves the ports lane's geometry. Sandbox drafts (5 "W8 fix header sandbox" projects) deleted.
