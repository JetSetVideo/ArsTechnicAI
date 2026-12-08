# Wave H1-B — builders answer the imposed requirements (preamble every lane reads first)

Repo `~/Desktop/ArsTechnicAI`. Read in order: this file → `docs/swarm/H1_PLAN.md` → `docs/swarm/h1/H1A.md` (rules, motion canon,
surfaces) → **every board in `docs/swarm/h1/boards/`** (95 requirements R-*; find yours with
`grep -n "owner: <your-lane>" docs/swarm/h1/boards/*.md`) → `docs/swarm/h1/AUDIT.md`, `TREES.md`, `STATES.md` → `styles/gn-states.css`
(imported globally since ebdf8ee; generated from `tools/swarm/tokens/gen.ts` + the tables in STATES.md — never hand-edit the CSS;
request token changes from PARENT).

## Parent rulings (binding)
1. Severity disputes: R-semiotician-19 (layer-row alignment) = **major** (2 of 3 jurors). R-semiotician-24 (accent focus ring) =
   **rejected**: the focus ring stays near-white so it never collides with a category "selected" colour (tokensmith's reason).
2. Phone canvas rule (STUDIO and SHOP): the work surface gets **≥ 60 % of the viewport width AND area** at 390×844.
3. Favorites stays a filter chip (not a third tab) but shares the tabs' control height via `data-size` (architect's proposal).
4. Primary/danger buttons are never toggles; toggles use chip, secondary, ghost or tool.
5. Splits (R-architect-2/3/4/5) are **behaviour-preserving refactors**: same click paths, same store writes, all tests green, the
   same DOM test hooks (`data-node`, `data-node-id`, `data-canvas-overlay`, `data-layer-tree`, role/aria names). Ship the split
   only if you re-walk the surface's click paths in the browser afterwards; otherwise ship a partial split and say what remains.
6. Director scores are on /10: halve them when comparing.
7. "Equal spacing" target (H5): same-role siblings in one container: gaps equal within 1 px at all six sizes; every
   container with ≥ 2 same-role children declares `gap` (or equal grid tracks). Toolbars: the Toolbar primitive owns spacing,
   groups separated by a ToolbarSeparator.
8. Every requirement addressed to you ends the wave as **DONE** (file:line + the re-measured number with the command) or
   **REFUSED** (reason, and who should own it instead). Silence = failed wave. Tally table at the top of your board.

## Ownership (write ONLY these; ask the owner for anything else via its board `## Requests` + `@lane`)
| Lane | Owns | Main requirements |
|------|------|-------------------|
| `primitives` | `components/ui/primitives/**` (NEW), `tests/components/primitives/**`, `docs/swarm/h1/PRIMITIVES.md`, `docs/swarm/h1/boards/primitives.md` | R-architect-1 (Button, IconButton/ToolButton + Toolbar + ToolbarSeparator, Chip + ChipGroup, Tabs, Slider, Panel, Section(legend + category code), LayerRow, Menu/MenuItem, Field/Input/Select), API per TREES.md + STATES.md contract (`.gn-<family>`, ARIA state, `data-size`, `data-cat`, `data-variant`). **Post `DEP-READY <primitive>` on your board as each one lands — the four builders adopt them as they appear. Ship Button, IconButton/ToolButton/Toolbar, Chip/ChipGroup and Tabs FIRST (within ~25 tool calls).** |
| `build-home` | `components/layout/DashboardLayout.tsx` + `.module.css`, NEW `components/home/**` (split targets), `components/dashboard/**` EXCEPT `ProjectsGrid.*` and `components/dashboard/create/**` | R-*→build-home (overflow at 390/768, tabs, sidebar alignment, banner, empty state, inline styles ≤ 25, 0 whole-store subscriptions, dead code, split ≤ 600 lines) |
| `build-create` | `components/dashboard/ProjectsGrid.tsx` + `.module.css`, NEW `components/dashboard/create/**` (modal extraction) | R-*→build-create (modal out of ProjectsGrid, footer/scroll cue, Audio orphan, 44 px touch chips at 390, 2560 step, re-render per keystroke) |
| `build-shop` | `components/layout/AppShell.tsx` + css, `components/workshop/**`, `stores/pipelineStore.ts` | R-*→build-shop (390/768 clipping, inspector vs canvas overlap + fit on load, Film order fully visible, toolbar heights + group spacing, Layers tab wrap, tree state styles, 0 whole-store subscriptions, drag writes, WorkshopFlow/LayerTree splits, shared LayerRow) |
| `build-studio` | `components/draw/**`, `lib/draw/ui/**`, `lib/draw/i18n.ts` | R-*→build-studio (canvas ≥ 60 % at 390, header overflow, zoom pill off the paper, layer rows aligned + one-row actions, neutral grey surround option, slider tracks equal, TIP clipped, 4 selected styles → 1, shared LayerRow) |
| `leakfix` | `hooks/useDiskReconciliation.ts`, `pages/api/workspace/scan.ts`, `pages/api/generate.ts` (placeholder path only), `pages/api/pipeline/generate.ts` (ownership metadata only), NEW `tests/hooks/diskReconciliation.test.ts`, `docs/swarm/h1/boards/leakfix.md` | The W1 defect S07 / frontend-1: a new project's Explorer and cover get 5 foreign `gen_*.png`. Proven cause (W1_GATE.md): reconciliation adopts every file of `/api/workspace/scan` (no project filter) into the open project, runs on every page mount, and `/api/generate` without a key writes placeholder files to `public/generated`. Fix: record the owning projectId when a file is generated (sidecar or generations.json field), adopt only files owned by the open project, list orphans in Library (not in a project), run once per session; never delete or move user files. Acceptance: a fresh project shows 0 foreign files (count in the Explorer DOM + `ars-technicai-files` store), existing projects keep their own files, test proves adoption rules. |

## Gates (quote real output on your board)
- Types: total `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep -c "error TS"` ≤ **515**; 0 in your paths.
- Tests: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run` — all green (baseline 679 passed). Another lane's
  half-edit may break a run: attribute by path and re-run before blaming anyone.
- Re-measure with the reviewers' own tools on YOUR surface, before and after, same profile data (see AUDIT.md top for the recipe;
  `tools/swarm/tokens/check_surface.py`; `tools/swarm/trees/map.ts`; `tools/swarm/trees/renders.py`).
- Browser: your own session name (below), **http://127.0.0.1:3010 only**, `Page.bringToFront` + focus emulation; press **Skip tour**
  on a first project visit; check `elementFromPoint` before real clicks. After-shots at 390/768/1440/2560 under `artifacts/h1b/<lane>/`.
- After every edit, `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3010/<route>` and grep
  `/Users/macmax/.hermes/cache/scratch/ars-dev-3010.log` for `Syntax Error|Failed to compile|Module not found` before browser checks.
- Never: `npm install`, `next build`, :3002, deletes of user data, git writes, paid calls, `transition: all`, ease-in.
  Removing dead code you own is allowed only after grep proves no importer (quote the grep).
- Write your first file within ~10 tool calls; re-read all h1 boards after ~15, ~40, ~70 calls and answer `@<you>`.
