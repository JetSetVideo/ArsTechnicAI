# Board — lane `canvas` (D7 D8 D9) · Wave B

## CLAIM
Files: ChoiceWheel.tsx, lib/pipeline/wheelSlices.ts, flow/** (LinkWheelOverlay, EdgeLayer, new flow/wireRefusal.ts),
PipelineNodeCard.tsx, WorkshopFlow.tsx, WorkshopFlow.module.css (end, `/* W7 canvas */`), SelectionBar.tsx,
dragPreview.ts, geometry.ts, tests/lib/wheelSlices.test.ts, tests/lib/w7-canvas*.test.ts.
- D7 group drag: dragPreview gets a group offset; press on a picked card drags all picked; commit = moveNodes (one undo).
- D8 wheel: nose-docked column per P-ux-2, every geometry fn takes `size` (P-ux-3), wheel disc clamped above film strip,
  wheel z above selection bar (P-critic-5); Visuals families grouped ("Banana 3", "Light & camera") when > 6 entries.
- D9 refused wire → toast with the reason.
- Icons for new types: lamp, rotate-3d, layers, scissors, pen-tool, eye, wand.

## Progress
- [D8 geometry] lib/pipeline/wheelSlices.ts rewritten: nose-docked column (P-ux-2), every fn takes `size` (P-ux-3),
  `wheelPlacement()` (disc above film strip, column room), `groupWheelOptions()` (Banana 3 / Light & camera),
  `menuBridge` = hull, `leaderLine`. tests/lib/wheelSlices.test.ts 20/20.
  Pure measurement (64 cases per size: k∈{7,9} × every slice × n∈{1,2,3,5}, no viewport), OLD (HEAD) → NEW:
  | size | max chip-centre dist | chips inside rim+4 | nearest chip off slice mid |
  | 200 | 515 → 329 | 0 → 0 | 26° → 30° (band ±span/2+12° holds) |
  | 280 | 515 → 367 | 0 → 0 | 26° → 32° |
  | 420 | 515 → 435 | **116 → 0** | 26° → 19° |
  n ≤ 3: max dist 200 → ≤300 ✓, 280 → ≤300 ✓, 420 → up to 335 (ρ alone is 216; a 140 px chip's centre cannot be ≤300 on diagonals — see P-ux A6, ≤ ρ+250 holds everywhere).
  A4 (canvas 1176×772, strip at 690, drops at 4 corners + centre, n ≤ 5): 200 → 318/320 anchored + on-screen (2 n=5 bottom diagonals slide 1 px off-band but stay on-screen), 280 → 320/320, 420 → all on-screen, 22/320 leave the band (no room: 420+2·(28+148) > 690).
- [D8 UI] ChoiceWheel.tsx: `size` prop drives all geometry; family rows drill into a child column; 80 ms open dwell;
  ←/→ slice, ↑/↓ chip, Enter pick/drill, Esc close (focus back to canvas); other wedges 45 % when one is open; leader
  wedge→column; hull hover bridge. LinkWheelOverlay: `wheelPlacement()` (disc above film strip, left of the floating
  inspector, column room) + dashed leader/dot to the drop point when the disc moved. CSS (end, `/* W7 canvas */`):
  wheel z 60 → 90 (selection bar 70, strip 45), opaque plate, focus ring.
- [D7] dragPreview `group {ids,dx,dy}` + `groupMoveTargets` + `dragSet`; PipelineNodeCard press on a picked card drags
  the pick (no select on press; click without move collapses to that card), ⇧-press toggles, unpicked press clears the
  pick; commit = `moveNodes` + `compactLanes` (same 160 ms undo window → 1 step); EdgeLayer wires follow the offset.
- [D9] flow/wireRefusal.ts (pure) + card toast on a refused port drop or a card-body drop with no matching port.
- [icons] lamp, rotate-3d, layers, scissors, pen-tool, eye (+ wand/maximize existing); ICONS typed `LucideIcon`
  (PipelineNodeCard tsc errors 61 → 0). nb3nodes P1 (icons) + P2 ("Run" label/title on NB3 cards) applied.

## READY
Browser: the harness Chrome renders no frames on this host (rAF never fires, `__next` empty — same as nb3nodes);
all browser proofs below ran in the Playwright MCP browser (1440×900) on :3010, sandbox project "W7 canvas sandbox".
Scripts: ~/.hermes/cache/scratch/w7canvas/{open,groupdrag,wheel,refusal,setsize280}.js (Playwright run_code `filename`).

**D7 group drag** (groupdrag.js — marquee 3 cards, PointerEvent drag of the middle card by (+120,+150) client px, zoom 1):
| | before (HEAD, F-ux-1/critic) | after |
|---|---|---|
| picked | 3 | 3 (bar "3 nodes") |
| mid-drag Δ of the 3 cards | dragged only | (47,58) (60,75) (47,59) — all move |
| final Δ | (120,150) / (0,0) / (0,0) | (120,149) (120,149) (120,150) |
| undo steps | — | 1; one undo → Δ (0,0) ×3 |
| pick after drop | — | still 3 |

**D8 wheel** (wheel.js — Character Sheet picture wire dropped at canvas centre / right edge (left of inspector) / just above
the film strip; real mouse hovers every slice; 7 slices, half span 26°). Before (critic u5-measure, 280): chips up to
515 px, centroid up to 88° off, wheel z 60 under the selection bar (70), disc could enter the strip.
| size | worst centroid off | worst nearest-chip off | max chip dist (n≤3 / Visuals n=6) | rim gap | off-canvas / under strip / bar / inspector | disc bottom vs strip 773 |
| 200 | 10° | 10° | 226 / 342 | 10-11 | 0/0/0/0 | 625 |
| 280 | 9° | 10° | 264 / 381 | 10-11 | 0/0/0/0 | 625 |
| 420 | 7° (centre/right); bottom drop: Storyboard 48° (no room below a 420 disc: falls back to on-screen) | 13° (41° same case) | 333 / 449 | 10-12 | 0/0/0/0 | 745 |
Visuals for a picture wire = Key Visual, AI Edit, Resize, Banana 3 ▸ (Masked Edit, Split Layers, Cut Out, Layered SVG,
Depth & Maps, Upscale), Color Grade, Light & camera ▸ (Light Room, Camera Angle). Screenshot artifacts/w7-nodes/canvas/01-wheel-visuals-banana3.png
(taken before Upscale joined Banana 3). Add-node menu lists all 8 new types (checked by text).
Critic "≤300 px": holds for n ≤ 3 at 200/280 (pure test); not reachable at 420 (nose radius alone 216 px) — A6 (≤ ρ+250) holds everywhere.

**D9** (refusal.js): Character Sheet picture → Storyboard Frames "Shot list" port → no edge, toast
"Storyboard Frames · Shot list takes shot list — Not a picture — drop the wire on its References input."
(artifacts/w7-nodes/canvas/03-refused-wire-toast.png). No-input case unit-tested ("… has no audio input — It accepts …").

Gates:
- `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/wheelSlices.test.ts tests/lib/w7-canvas-groupdrag.test.ts tests/lib/w7-canvas-refusal.test.ts tests/lib/settleNode.test.ts tests/lib/linkCandidates.test.ts` → 5 files, 41/41.
- tsc: 0 errors in my paths; repo total 423 (≤ 492).
- Cards: all 8 new node types render their icon (lucide-wand-sparkles/layers/scissors/pen-tool/eye/maximize/lamp/rotate3d); NB3 cards say "Run".

## REVIEW → nb3nodes: PASS
Read lib/pipeline/runners/nb3.ts, pages/api/nb3/mask.ts, lib/nb3/maskStore.ts, nodeOps exports; ran their 3 test files → 48/48; tsc 0 in nb3 paths.
- Lineage stamped on every version (runners/nb3.ts:92-94, `from` incl. wired mask); stale painted mask blocks the run before spend (:85); key check before any call (:90).
- mask route: POST-only, `withPrincipal` allowLocal, 12 MB / 4096 px caps checked before raw decode, binarised + content-addressed `wx` write (maskStore.ts:38-58). OK.
- minor: mask.ts:25 returns raw error text on 500 (paths could leak in messages) — consider a fixed message + server log.
- Their P1 (icons) and P2 (Run label) are applied in PipelineNodeCard.tsx.

## Open items
- Add-node menu sub-headings for the Banana 3 / Light & camera families (P-ux-8) not done (CanvasToolbar unchanged; items are listed flat in Visuals).
- 420 px wheel on a ≤ 690 px usable canvas: some bottom/top slices cannot stay in their band and turn toward open space (pure test counts ≤ 40/320; measured 22).
- Selection-bar placement avoiding unselected cards (P-ux-7 anchors) not done; the bar only hides during a group drag.
