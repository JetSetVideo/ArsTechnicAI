# W8 — Groups as process blocks (frozen brief)

Repo `~/Desktop/ArsTechnicAI` (HEAD 52850f5). Read `~/.hermes/skills/software-development/arstechnicai/SKILL.md`
(sections "W7 node architecture", "Pitfalls", browser notes). Groups model: `lib/pipeline/groupTree.ts` (chain =
`clusterParents` + cluster* fields; `groupTree()`, `moveGroup`, `layoutGroup`, `setGroupCollapsed`, `foldedGroupOf`),
plates `components/workshop/flow/GroupPlates.tsx`, wires `components/workshop/flow/EdgeLayer.tsx`, toolbar
`components/workshop/SelectionBar.tsx` (group mode wired in `components/workshop/WorkshopFlow.tsx`).
Gates: vitest 73 files / 1211 pass; tsc 423 errors (never raise). Dev server :3010 only (never :3002, no `next build`,
no second `next dev`, no npm install). No `timeout` on macOS. Never git commit/stash/checkout/add.

## The user's goal
The user builds image-treatment processes by hand: import pictures, group nodes, wire them, run AI. Groups must read
and behave like process blocks.

| # | Ask (user's words decoded) | Acceptance |
|---|----------------------------|------------|
| G1 | Group tools live IN the group header, centered — not in the floating selection bar | selecting a group shows its tools centered in its own header (Rename, Free/Row/Column/Grid, Fit, Fold, Select cards, Parent, Ungroup, Delete); the floating bar no longer shows for a group; still keyboard-reachable; works at 50–200 % zoom (tools stay a readable size, e.g. counter-scaled) |
| G2 | Deleting a group removes it from the CANVAS only, never the pictures from the project folder in the Explorer | after deleting a group of picture nodes, the project folder in the Explorer still lists those pictures (and they survive reload); the confirm text says so |
| G3 | Double-click a group's corner (or subgroup's) → fit the plate snugly around all its cards and subgroups | dblclick on any of the 4 corner handles → frame = tight plate around children (subgroups fitted first, then parents), one undo step |
| G4 | Fold button: open = whole group shown; closed = all subgroups and cards stacked on one another with a counter of children | closed plate shows a neat deck (subgroups as mini plates/cards + cards) and a badge "N" (direct children) and total cards; button is clear (icon + state, ≥ 28 px hit area); open/close animates or at least does not jump the plate |
| G5 | Group inputs/outputs: wires that CROSS a group's border pass through port widgets on the plate border; wires between cards inside the same group do not | each group shows in-ports (left edge) and out-ports (right edge) for crossing links, colored by port type; a crossing wire is drawn outside→group port→inner card; nested groups chain through each border; widgets are clickable to expand (one widget per inner port, labelled) / retract (one bundled widget with a count); folded groups keep their widgets and wires attach to them |

## Lanes (disjoint ownership — edit only what you own; anything else → `artifacts/w8-groups/proposals-<lane>.md` with exact anchor → replacement)
| Lane | Expert | Builds | Owns |
|------|--------|--------|------|
| header | Interaction designer | G1 G3 G4 | `components/workshop/flow/GroupPlates.tsx`, new `components/workshop/flow/GroupToolbar.tsx`, new `components/workshop/flow/Groups.module.css`, `components/workshop/SelectionBar.tsx`, `components/workshop/WorkshopFlow.tsx`, `components/workshop/flow/useCanvasSelection.ts`, `lib/pipeline/groupTree.ts` (add `fitGroup`; keep existing exports/behaviour), `tests/lib/groupTree.test.ts`, new `tests/lib/w8-header*.test.ts` |
| ports | Node-graph / visual designer | G5 | `components/workshop/flow/EdgeLayer.tsx`, new `lib/pipeline/groupPorts.ts`, new `components/workshop/flow/GroupPorts.tsx` (render it from inside EdgeLayer or as a sibling layer EdgeLayer returns), new `components/workshop/flow/GroupPorts.module.css`, new `tests/lib/w8-ports*.test.ts`. Expanded/retracted state per group: store it on the group info via `patchGroup(nodes, id, g => ({...g, portsOpen}))` — the parent adds `portsOpen?: boolean` to `GroupInfo` in types/pipeline.ts (already done for you) and a store action `setGroupPortsOpen(id, open)` (already done). |
| assets | Data engineer | G2 | `lib/pipeline/canvasPictures.ts`, `hooks/useCanvasPictures.ts`, `pages/api/workspace/canvas-pictures*`, `components/layout/ExplorerPanel.tsx`, `stores/fileStore.ts` (additive), new `tests/lib/w8-assets*.test.ts`. The delete confirm text lives in useCanvasSelection.ts (header lane) — post the wording on your board @header. |

## Rules
- Another agent (not part of this swarm) has uncommitted edits in `components/workshop/WorkshopOverview.tsx`,
  `components/workshop/flow/useCanvasInput.ts`, `components/workshop/import/ImportPictures.tsx`,
  `lib/pipeline/clusterLayout.ts`, `lib/pipeline/nodeGroups.ts`, `docs/merge/BACKLOG.md`, `tools/workshop_picture_probe.ts`:
  never edit or revert them.
- No paid AI calls. Browser: Playwright MCP (`mcp__playwright__browser_run_code_unsafe`, schema via tool_describe) in a
  FRESH context you create (`page.context().browser().newContext({viewport:{width:1440,height:900}})`), block paid
  routes with `ctx.route(/\/api\/(pipeline\/generate|nb3\/|expand\/|draw\/edit|generate)/, r => r.fulfill({status:418}))`.
  A reusable page prelude (open/create a sandbox project) is `/Users/macmax/.hermes/cache/scratch/w7c-vB/prelude.js` —
  change the project name to `W8 <lane> sandbox`. Store handle `window.__arsPipeline`. The headless screenshot tool
  drops hover state — assert hover from the DOM.
- Screenshots: `artifacts/w8-groups/<lane>/NN-*.png`; judge every screenshot yourself (vision) and say what is wrong.
- Board: `artifacts/w8-groups/b-<lane>.md` (CLAIM, progress, READY with commands + numbers + screenshot paths,
  questions @lane). Re-read the other boards every ~20 tool calls; answer what is addressed to you.
- HANDOFF `artifacts/w8-groups/<lane>-HANDOFF.md` after every finished step.
- Gates before READY: your tests pass; `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep -E "<your paths>"` prints nothing new; full suite `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run 2>&1 | tail -4` green.
- Delete your sandbox project drafts (`.ars-data/pipeline-proj-*-draft.json` containing your sandbox name) at the end.
