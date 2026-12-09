# W9 lane `nodes` — HANDOFF

## The 12 nodes
| # | Node | type | modes / key params | engine | tests (tests/lib/w9-nodes*.test.ts) |
|---|---|---|---|---|---|
| 1 | Edit a part | nb3-edit | action edit/fix/add/remove; what, where, strength; mask any action | NB3 edit | prompts fix/add/remove, plans masked, runner fix/add/remove, panel fields |
| 2 | Light Room | light-room | setup '' / 18 LIGHTING (+notes) when no light on | NB3 edit | quick setup prompt, runner quick vs rig, panel quick |
| 3 | Camera Angle | camera-angle | unchanged; Retouch shot/angle ids = catalog ids | NB3 edit | retouchToNode camera |
| 4 | Color Grade | color-grade | + direction, mood (''), size, thinking | NB3 edit (was banana2) | legacy prompt identical, runner + palette lineage |
| 5 | Upscale & enhance | upscale | mode upscale/enhance; strength | NB3 upscale / edit | plan + runner enhance (measures size) |
| 6 | Cut out & background | nb3-cutout | mode cutout/replace-bg/remove-bg; bg | NB3 cutout / edit | runner replace/remove bg |
| 7 | Depth & focus | nb3-depth | mode maps/refocus; subject, dof, bokeh | NB3 perceive / edit | runner refocus |
| 8 | Time & weather | edit-time-weather (new) | time, weather (keep + lists) | NB3 edit | prompt join, runner |
| 9 | Character & expression | edit-character (new) | who, change, to, keepPose | NB3 edit | 3 prompt cases, runner |
| 10 | Restyle | edit-restyle (new) | style, strength | NB3 edit | prompt, runner |
| 11 | Split layers | nb3-layers | as before | NB3 | w7 tests |
| 12 | Layered SVG | nb3-svg | as before | NB3 | w7 tests |

## Gates
- vitest full: 83 files / 1377 tests green. New: w9-nodes.test.ts (28), w9-nodes-panels.test.ts (6).
- tsc: 423 (baseline 423); 0 errors in nodes-lane files.
- Browser (fresh Playwright context, paid routes → 418): artifacts/w9-edit/nodes/01 menu, 02 wheel, 03–22 panels; judged with vision.

## Open
- CanvasToolbar.tsx edited without ownership (see board).
- Wheel child columns can poke ~5 px past the canvas's left edge when the wheel sits near the left (pre-existing childBoxes geometry, no horizontal fit).
