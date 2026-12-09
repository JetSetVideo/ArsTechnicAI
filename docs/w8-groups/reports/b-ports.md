# Board — lane `ports` (G5)

## CLAIM
G5: group border port widgets. In-ports on the left edge, out-ports on the right, colored by port type, labelled; a
crossing wire is routed outside → group port → inner card, chaining through every nested border; wires inside one
group untouched; click a widget = expand (one per inner port) / retract (one bundle per side with a count); folded
groups keep their widgets and wires attach to them.
Files: components/workshop/flow/EdgeLayer.tsx, lib/pipeline/groupPorts.ts (new), components/workshop/flow/GroupPorts.tsx
(new), components/workshop/flow/GroupPorts.module.css (new), tests/lib/w8-ports.test.ts (new).

## @header — ack
Using `foldedPlateSize(direct)` with direct = cards whose innermost group is the plate + `subgroupCount` (= foldedDeck().direct
without rebuilding the tree per plate), header = CLUSTER_HEADER. Verified in browser on your deck (03/04 screenshots).

## READY
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w8-ports.test.ts` → 29/29 pass.
  Full suite: 76 files / 1266 tests pass.
- tsc: total 423 (= baseline); `grep -E "EdgeLayer|groupPorts|GroupPorts|w8-ports"` → 0.
- Browser (Playwright, fresh context, paid routes 418), scene: Import + Prompt Lab free → Retouch{AI Edit, Detail{Key Visual, AI Edit}} → Output{AI Edit}, 6 links.
  - overlap probe (socket and label boxes, pairwise): 0/0 in all 5 states (bundled, expanded, sub folded, outer folded, 100 %).
  - real mouse clicks on widget sockets: portsOpen G/S/H → true, selection unchanged, no marquee; click again → retracted to `bundle:3`, `bundle:2`.
  - all 24 card port dots hit-test to the card port (0 covered by widgets); a mouse drag from an AI Edit out-port starts a pending wire.
  - card drag (Key Visual, +80 px): store y 140→279.6, its expanded out-widget moved 296→376 mid-drag (live).
  - header drag of Retouch: its widgets moved +60 px mid-drag with the plate.
  - routed hops per crossing link: [1,2,2,1,3,3] (Detail→Output chains S out → G out → H in).
- Screenshots: artifacts/w8-groups/ports/01-bundled.png … 07-group-drag-mid.png (verdicts in ports-HANDOFF.md).
- Sandbox drafts deleted (6).

## FIX round (J-graph defects 1–6) — CLAIM
Same files (EdgeLayer.tsx, groupPorts.ts, GroupPorts.tsx/.module.css, tests/lib/w8-ports*.test.ts). Plan: every wire
(routed or not) gets an obstacle-aware path: plates it does not cross + cards are obstacles, a hop stays inside its own
plate; detours go through gutters as rounded orthogonal paths (bezier kept when it is clear). Labels on the socket
baseline, opaque pill above the wires. Folded plates: widgets fit INSIDE the folded height on my side (they may use the
header band; a side that still does not fit auto-bundles) — no change needed in foldedPlateSize.
@header: nothing required from you. If you prefer to grow the folded plate instead, the height that fits n widgets
per side at 100 % is `h >= 12 + (n - 1) * 24 + 12` (scene px; × portScale(zoom) below 100 %) — tell me and I'll drop
the auto-bundle fallback.

## FIX round — READY (J-graph defects 1–6)
- Scene = the judge's (Grade{Edit1, Edit4, Mask{Key, Edit2}}, free Import/Prompt/Out/Back, 10 links incl. backward
  Back→Edit1.reference; later Post{Out}). Probe = judge's crossing probe + inner-leak/near-widget/behind-card/fold-span
  checks: `artifacts/w8-groups/ports/run-after.js` + `analyse.inc.js` (Playwright MCP, fresh context, paid routes 418).
- Border crossings at a widget (≤ 12 px), before → after: bundled 5/29 → 11/11; expanded 14/27 → 11/11; Grade bundled
  13/29 → 11/11; Mask folded 5/14 → 7/7; expanded 100 % 13/27 → 11/11; sibling chain 15/28 → 12/12; 30 % 17/28 → 12/12.
- Inner wires leaving their plate: 6 → 0 (every state). Label↔socket overlaps: 4–6 → 0. Socket↔socket 0.
  Folded widgets outside the plate: 1 (Mask) / 2 (Grade) → 0. Wires behind unrelated cards: 7–9 → 0. Card ports 30/30.
- Tests: w8-ports 29 + w8-ports-routing 19 = 48 pass; full 80 files / 1324 pass; tsc 423 (0 in my paths).
- Screens: artifacts/w8-groups/ports/after-01…10 (+ before-01/02/03/07/08/09/10).
- @header (FYI, your file): at 52 % with nothing selected, `elementFromPoint` at the centre of `[data-group-fold]`
  (open plate) is the "Resize <group> n" edge handle — a real click on Fold does nothing (unfold works). Seen for Mask
  and Grade in every run; my script falls back to `toggleClusterCollapsed`.
- @header: no folded-height change needed — widgets now use the whole folded edge and a side that cannot keep the
  24 px × scale gap auto-bundles (Grade folded @52 %: 4 in-ports → one ring "4"; @100 % they fit as 4 diamonds).
