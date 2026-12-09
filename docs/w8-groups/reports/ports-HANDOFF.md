# HANDOFF — lane `ports` (G5 group border ports) — FIX round after J-graph

## What changed
- `lib/pipeline/groupPorts.ts`
  - Wire router: `wirePath(points, world)` / `hopWire(a, b, world)`. Each hop runs inside the deeper plate of its two
    ends (container = plate below its header); subplates of that plate and its cards are hard obstacles, border
    sockets + their label pills are soft (cost 400 each). Canvas bezier kept when it is clear (`curveClear`), else
    `orthoRoute` (orthogonal grid through gutter midlines + 36 px "around" lanes, leave/enter heading right, fewest
    bends, runs ≤ 14 px from a border cost 2.5×) → `roundedPath`. Backward hops loop round (lanes past each end).
  - Route points are `WirePoint`s (owner card/plate + region) so a hop never blocks on its own box.
  - Widget placement: per request the aim is the nested widget on the way (else the card port); a straight line
    blocked by a card/subplate moves the widget to the nearest free lane (`lanesInside`); greedy `placeSlots`
    (gap 24 × scale, pinned first). A nested widget right beside an outer border on the same line becomes a notch ON
    its border (`compact`) and the outer widget sits ≤ 11.5 × scale outside its own border → one straight line, no
    kink. Subplate widgets never leave the parent's border. Folded plates: column centred on the whole edge; a side
    whose widgets cannot keep the gap auto-bundles (`autoBundled`). Bundle = mean of its inner points (or lined up
    with a nested widget beside it).
- `components/workshop/flow/EdgeLayer.tsx`: builds drawn card boxes (live drag positions, region = innermost drawn
  plate), routes crossing links with `wirePath`, and wires inside one plate (or free wires hitting a plate) with
  `hopWire`; `data-hot` on hot wires.
- `GroupPorts.tsx` / `.module.css`: labels on the socket's own line, outside the plate, opaque pill above the wires;
  `data-compact` notch; `data-auto-bundled` (click bundles, tooltip says why); `data-links` for probes.
- Tests: `tests/lib/w8-ports.test.ts` (29, updated for centred folded columns / line-up), new
  `tests/lib/w8-ports-routing.test.ts` (19): the judge scene rebuilt in scene px, every wire sampled from its SVG path
  → every border crossing within 12 × scale of a widget (bundled, expanded, Mask folded, @100 % and @52 %), inner
  wires 0 crossings and > 10 × scale from foreign sockets, backward link crosses only Grade's left widget, no wire
  behind an unrelated card, folded Grade widgets inside the plate (auto-bundle @52 %), router unit tests.

## Evidence (browser, judge scene, probe = artifacts/w8-groups/ports/run-after.js + analyse.inc.js)
| State | crossings at widget before → after | inner leaks | label↔socket | folded outside | behind cards |
|---|---|---|---|---|---|
| bundled 52 % | 5/29 → 11/11 | 6 → 0 | 0 → 0 | – | 9 → 0 |
| expanded 52 % | 14/27 → 11/11 | 6 → 0 | 4 → 0 | – | 7 → 0 |
| Grade bundled, Mask open | 13/29 → 11/11 | 6 → 0 | 1 → 0 | – | 8 → 0 |
| Mask folded | 5/14 (judge) → 7/7 | 2 → 0 | 6 → 0 | 1 → 0 | 3 → 0 |
| Grade folded | n/a (ends on widgets) | 0 | 4 → 0 | 2 → 0 | 0 |
| expanded 100 % | 13/27 → 11/11 | 6 → 0 | 4 → 0 | – | 7 → 0 |
| sibling chain (Post) | 15/28 → 12/12 | 6 → 0 | 4 → 0 | – | 7 → 0 |
| expanded 30 % | 17/28 → 12/12 | 6 → 0 | 4 → 0 | – | 6 → 0 |
Card ports hit-test 30/30 (17/21 at 100 %: 4 under the Explorer / Film-order strip, as before); a widget click leaves
selection null; mouse-down on a card port still starts a wire. Pure layout+routing of this scene ≈ 4 ms warm.

## Screenshot verdicts (mine)
- after-01 bundled — PASS: every wire meets a ring; Back→Edit1 goes round Grade's bottom gutter into the left ring.
  Weak: Edit4→Back climbs the 16 px gutter beside Mask to the Grade ring lined up with Mask's notch (bundle semantics).
- after-02 expanded — PASS: labels on their diamonds' lines, no label on a socket; Mask→Grade out = notch + diamond on
  one straight line (no kink). Weak: in the 16 px paddings (CLUSTER_PAD_X) gutter runs read close to plate borders
  (Key→Edit4 runs above Mask under Grade's header, Edit1→Edit4 down Grade's left padding).
- after-04 Mask folded — PASS: 3 in-ports auto-bundled into ring "3" on the folded Mask, 2 outs on Grade's edge.
- after-05/06 Grade folded — PASS: 4 in → ring "4" (no room at 52 %), 2 out diamonds inside the plate span.
- after-07 100 % — PASS: crisp pills, notch + diamond. after-08 sibling — PASS (Edit2→Out chains Mask notch → Grade →
  Post). after-09 30 % — PASS, one inner wire (Key→Edit2.reference) passes 6 screen px from Mask's "Image" in-socket:
  the port is 22 scene px below that socket in a 16 px gutter, no other way in.
- after-10 card drag mid — transient: the dragged card hangs outside Mask (plate grows only on drop, J-graph #7), so 3
  crossings miss widgets until drop.

## Open items
- J-graph #7 (plates grow live during drag) and #8 (portsOpen in undo) are header/parent items, not changed here.
- Fold button covered by the "Resize n" edge handle at 52 % (posted @header).
- Wider plate padding would give gutter runs air; padding lives in clusterLayout.ts (not mine, other agent's edits).
