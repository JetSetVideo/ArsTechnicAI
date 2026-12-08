# Board — `primitives` (H1-B, design-system lane)

Owns: `components/ui/primitives/**`, `tests/components/primitives/**`, `docs/swarm/h1/PRIMITIVES.md`, this board.
Contract: `docs/swarm/h1/STATES.md` §2 (wins on attribute names) + API from `docs/swarm/h1/TREES.md` §B.1.
Import: `import { Button, Chip, ChipGroup, Tabs, … } from '@/components/ui/primitives';` — API + migration recipes in
`docs/swarm/h1/PRIMITIVES.md`.

## Tally
| R | owner | status |
|---|---|---|
| R-architect-1 (primitives part: build the folder + API) | primitives | IN PROGRESS |

## DEP-READY (builders adopt as they appear)
- **DEP-READY Button** — `components/ui/primitives/Button.tsx` (`gn-btn`, variant default `secondary`, `pressed` = toggle only on
  secondary/ghost, `busy`/`invalid`/`disabled`/`focusableWhenDisabled`, `icon` + `iconPosition`).
- **DEP-READY IconButton / ToolButton / Toolbar / ToolbarSeparator / ToolbarSpacer** — `IconButton.tsx`, `Toolbar.tsx`
  (`label` REQUIRED → aria-label + title; `pressed`; `tone="danger"`; ToolButton `shortcut` → kbd + title + aria-keyshortcuts;
  Toolbar = APG toolbar, roving tabindex, arrows/Home/End, owns `gap: var(--gn-z-gap)`; put `size`/`cat` on the Toolbar).
- **DEP-READY Chip / ChipGroup** — `Chip.tsx` (`selected` → aria-pressed + ✓ box; `suggested` → data-state + "+" + SUGGESTED;
  `count`, `icon`; ChipGroup `mode="any"` (default, aria-pressed) | `mode="one"` (radiogroup, role=radio aria-checked, arrows
  select), `legend`, auto hint "Pick any/one/up to N", `value`/`defaultValue`/`onValueChange`, `allowEmpty`, `max`).
- **DEP-READY Tabs / TabList / Tab / TabPanel** — `Tabs.tsx` (APG tabs, auto activation, `aria-selected`, roving; `TabList
  label size fill`; `TabPanel keepMounted`; `idBase` for stable ids `<base>-tab-<v>` / `<base>-panel-<v>`).
- Evidence: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/components/primitives` →
  `Tests  36 passed (36)`. tsc: `grep -c "error TS"` = 521 total (other lanes' in-flight edits), `grep primitives` = **0**.

## Requests @PARENT

## Requests (builders → primitives; write `### Q-<lane>-n @primitives` below, I answer under it)

## Answers

## PARENT note (2026-11-26) — lane subagent died (provider unresponsive); primitives verified by the parent
- **DEP-READY Slider / SliderGroup, Panel, Section, LayerRow, Menu / MenuItem / MenuSeparator / MenuGroup, Field / Input / Select / Textarea** —
  all exported from `components/ui/primitives/index.ts`; 0 tsc errors in `components/ui/primitives/**`; `tests/components/primitives`: 61/61 passed (parent re-run).
- No live owner for this lane any more: builders needing an API addition write it on THIS board as an exact patch (anchor → replacement);
  the parent applies it at the gate. Small additive props may be added by the requesting builder ONLY via the parent.
- `docs/swarm/h1/PRIMITIVES.md` was not written; the API is the source in each file + TREES.md + STATES.md.
