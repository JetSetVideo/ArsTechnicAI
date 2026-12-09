# W10 lane `workflows` — board

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Save as workflow on group tools (name, exposed border ports, keep values) | done | GroupToolbar `data-tool="save-workflow"` → SaveWorkflowDialog |
| 2 | Disk store `.ars-data/workflows/<id>.json` + `/api/workflows` (GET/POST, GET/PATCH/DELETE id) | done | tests/lib/w10-workflows.test.ts (disk + API) |
| 3 | `groupToBlueprint` writes `groups` + `groupId` (nesting, frames, layout, sizes) | done | test "writes groups…" |
| 4 | Per-shot values emptied unless Keep values | done | test "empties per-shot values…" |
| 5 | Insert in FREE space (twice), nesting + layout kept, fresh group ids | done (unit) | test "two inserts land clear…" |
| 6 | My workflows in Add node / Workflows picker / wire wheel (auto-wired) | done | CanvasToolbar, WorkflowPicker tab, LinkWheelOverlay + `workflowWheelSlice` |
| 7 | Rename / delete saved workflow | done | picker rows; test "load / rename / remove" |
| 8 | Whole-canvas snapshots relabelled "Saved versions" | done | WorkflowMenu, BlueprintShelf, picker tab, home quick action |
| 9 | 4 starters on new nodes; old starters → `import` | done | test "starters on the new nodes" |
| 10 | Browser walk + screenshots | see HANDOFF | |
