# J-graph: G5 group border ports and wire routing (independent judge)

Judge: node-graph tools expert (Houdini/Nuke/Blender habits). Commit 1aa7b1f, dev server :3010, Playwright with a fresh
context, paid routes answered 418, no source edits.

## Verdict: PARTIAL PASS (correctness 6/10, readability 6/10)

The G5 contract holds in these cases:
- Forward links that cross borders go through widgets, and nested groups chain through every border.
- Clicks toggle between expanded and bundled.
- Folded groups keep their widgets.
- Card ports and drags are unaffected.

Wires the router does not own still cross plate borders away from any widget. This affects backward links, loops of
inner wires, and wires that cut through a child plate. One inner wire runs straight past border widgets. A Nuke or
Houdini user would read these as "this wire enters the group here", which is wrong. Folded plates are too short for
their widgets.

## Scene (built through `window.__arsPipeline`; clicks and drags use the real mouse)
- Free cards: Import, Prompt Lab, Out (top right) and Back (bottom right, wired back into the group).
- Outer group **Grade** = {Edit1, Edit4, subgroup **Mask** = {Key Visual, Edit2}}.
- Later, **Post** = {Out} as a sibling group.
- 10 links. Two enter 2 borders (Import→Key.sketch, Prompt→Key.prompt). One fan-out enters 1 border (Import→Edit1).
  Edit1→Edit2 crosses only the Mask border. Two wires stay inside one group (Key→Edit2 inside Mask, Edit1→Edit4 inside
  Grade). Edit2→Out leaves 2 borders (3 once Post exists). Key→Edit4 leaves Mask but stays in Grade. Edit4→Back leaves
  Grade. Back→Edit1.reference is a **backward** link that enters Grade from the right.
- Probe (`~/.hermes/cache/scratch/j-graph/analyse.inc.js`):
  - Samples each drawn wire every 2 px and finds every point where it crosses a plate rectangle.
  - Measures the distance from each crossing to the nearest widget socket of that plate (≤ 12 px counts as "through a
    widget").
  - Compares all label and socket boxes pairwise against each other, against cards and against plate headers.
  - Calls `elementFromPoint` at every card port and every widget socket.

## Evidence (numbers)
| State | Shot | Widgets | Crossings at a widget / total | Label↔label | Label↔other socket | Card ports hit |
|---|---|---|---|---|---|---|
| Bundled, 52 % | graph-01-bundled | 4 rings (Grade in 4 / out 2, Mask in 3 / out 2) | 5 / 29 | 0 | 0 | 30/30 |
| Expanded, 52 % | graph-02-expanded | 11 diamonds | 13 / 27 | 0 | **4** | 30/30 |
| Grade bundled, Mask open | graph-03 | 7 | 13 / 29 | 0 | 1 | 30/30 |
| Mask folded | graph-04-mask-folded | 11 | 5 / 14 | 0 | **6** | 17/17 |
| Grade folded | graph-05-grade-folded | 6 (4 in, 2 out) | n/a (wires end on widgets) | 0 | **4** | 11/11 |
| Grade folded + bundled | graph-06 | 2 rings | n/a | 0 | 0 | 11/11 |
| Expanded, 100 % | graph-07-expanded-100 | 11 | 13 / 27 | 0 | 4 | 17 on screen OK (4 sit under the Explorer or scene strip) |
| Card drag (mid) | graph-08-card-drag-mid | 11 | 9 / 25 | 0 | 5 (+2 labels under the dragged card) | 24 (inspector covers 4) |
| Group drag (mid) | graph-09-group-drag-mid | 11 | 12 / 23 | 0 | 3 (+1 label on the Edit1 card) | 24 |
| Sibling chain (Post) | graph-11-sibling-chain | 12 | 15 / 28 | 0 | 4 | 30/30 |
| Expanded, 30 % | graph-12-expanded-30 | 11, 10 px font, 11 px socket | 17 / 28 | 0 | 4 | 30/30 |

- **Routed crossings.** In the expanded state, every hop the router assigns lands at the widget: 4–6 px from the
  centre, which is the PORT_OUTSET.
  - Hops per link: 2, 2, 1, 1, 0, 0, 2 (3 with Post), 1, 1, 1.
  - Edit2→Out chains Mask out → Grade out → Post in.
  - The 2 inner wires get 0 hops and no widget. ✔
- **Clicks (real mouse on the socket).**
  - Grade's in ring → `portsOpen` true. Mask's ring → Mask labelled.
  - A Grade out diamond → bundled again; a second click re-opens it.
  - A ring on the folded plate → bundled. ✔
  - Selection stays null and no marquee starts.
  - Keyboard: focus plus Enter expands Mask (`aria-expanded=true`, label "Bundle the ports of Mask (1 input)"). ✔
- **Folded groups keep their widgets.**
  - Folded Mask: 3 in + 2 out. Folded Grade: 4 in + 2 out. Every crossing link ends on one of them. ✔
- **Widgets vs cards.**
  - At rest, 0 widget sockets overlap a card.
  - 30/30 card ports hit-test to themselves.
  - A mouse-down on Edit2's out-port starts a pending wire. ✔
  - A card drag from its title moves Edit2 by (+109, +182) scene px, and its border widgets follow live.
  - A Mask header drag moves the plate +80 px and all 5 of its widgets +79 px mid-drag. ✔

## Ranked defects

1. **Backward crossing links cut through the group** (high).
   - What happens: Back→Edit1.reference comes from the right. It enters Grade's right border with no widget (crossing
     35–83 px from the nearest one). It then crosses the Mask plate twice (39–130 px from any widget), leaves Grade's
     left border, loops, and finally enters through the left "Reference" diamond. It reads as an input on the right
     border. Shots: 01, 02, 07, 11.
   - Fix: in `hopPath`/EdgeLayer, give the outside segment the plate rects (its own plate and every plate it passes) as
     obstacles. Route it around the plate's top or bottom gutter, then into the left widget. Alternative: let a
     backward link use an in-widget on the side that faces its source.
2. **Inner wires loop out of their own plate and through border widgets** (high; breaks "no inner wire does").
   - Key→Edit2 (both inside Mask): the back-loop leaves Mask's right border about 5 px from the "Image" out-diamond.
     It comes back in about 5 px from the "Image" in-diamond on the left. It looks routed through both widgets.
   - Edit1→Edit4 leaves and re-enters Grade's left border about 220 px from any widget, in every state and at every
     zoom.
   - Fix: when both ends are inside one plate, clamp the bezier control offsets so the loop stays inside the plate's
     inner padding. A vertical S between the cards also works. Never let a wire with 0 hops pass within one socket
     radius of a widget.
3. **Segments run through unrelated or child plates and behind cards** (medium).
   - Key→Edit4.reference leaves through Mask's out widget correctly. It then swings outside Grade's right border (no
     widget, ~200 px away), cuts back across Mask, and loops out of Grade's left border.
   - In bundled mode, Edit4→Back runs to the Grade out ring placed level with Mask, so it slices through Mask's
     lower-right corner (crossings 156–221 px from Mask's widgets).
   - The Grade-in → Mask-in Prompt/Sketch segments run behind the Edit1 card header (02, 09, 11). They look as if
     they enter Edit1.
   - Fix: treat cards and plates the wire does not belong to as obstacles. Route between widgets through the plate
     gutter (above the header line, or in the gap between columns of cards). Place a bundle ring at the median y of its
     inner ports, not at the y of the first widget.
4. **Folded plates are shorter than their widget column** (medium).
   - Folded Mask is 69 px tall, but its 3rd in-widget is 15 px below the plate bottom (04).
   - Folded Grade is 73 px tall, and 2 of its 4 in-widgets ("Prompt", "Sketch") hang 11 px and 36 px below it (05).
   - Wires still attach, but the widgets float off the block.
   - Fix: `foldedPlateSize(direct, maxPortsPerSide)`, i.e. grow the folded height to header + n·gap. Alternative: when
     the folded plate cannot fit n widgets, fall back to a bundle ring automatically.
5. **Labels sit on the neighbouring socket and wires run through them** (medium, readability).
   - The label-to-label count is 0 everywhere. But every expanded state has 4–6 labels whose box overlaps the socket
     of the widget above. Labels are drawn above the wire, and the slot gap (about 24 px at 52 %) is smaller than
     label height plus socket.
   - Wires pass through the "Reference" and "Sketch" labels (07, 11). At 52 % you have to trace the line to know which
     label belongs to which diamond.
   - Fix: put the label on the socket's own baseline, outside the plate (in-ports: label left of the diamond; out-ports:
     right of it), with an opaque pill above the wire layer. Alternative: make the slot gap at least label height plus
     socket size.
6. **Nested stepping makes a kink at the outer border** (low). The Mask out → Grade out step makes the wire cross
   Grade's border 15 px before the Grade widget (short diagonal, 11). Fix: offset the outer widget in x only when its
   y is free, or route horizontally to the border and step outside it.
7. **During a drag, widgets track the card but the plate does not grow** (low).
   - In 08, the dragged card hangs outside Mask and Grade, and 2 "Image" labels slide under it.
   - In 09, Mask sticks out of Grade until drop.
   - Both settle on drop (Grade bottom 645 → 722). This is acceptable, but Houdini grows the network box live.
8. **Port toggles are undo steps** (low). ⌘Z after a widget click reverts `portsOpen` (node and edge counts unchanged).
   That is view state in the graph's history. Fix: exclude `portsOpen` from the undo subscriber, or document it.
9. **Hover highlight not verified.** The widget gets `data-hot`, but my selector found no `g[data-edge-id]` marked
   hot. Check the highlight by eye on a real display.

## What works well
- Diamonds are colour-coded by port type (text = cyan). Rings with counts and a conic ring per type are compact and
  read like Nuke's input arrows.
- Labels are deduplicated across adjacent nested borders (the inner Mask out diamond has no label).
- Counter-scaling keeps the 10 px font legible at 30 %.
- Widgets never cover card ports, card drags or header drags. Pointerdown on a socket starts no marquee.

## Cleanup
- Deleted 4 sandbox drafts named `W8 judge graph sandbox` (`.ars-data/pipeline-proj-{45551d7f,e13eee30,ac78e7ea,e2bd1255}-*-draft.json`).
- No held-pictures records existed for them; no imports were made.
- Scripts: `~/.hermes/cache/scratch/j-graph/run2.js`, `run3.js`, `analyse.inc.js`.
