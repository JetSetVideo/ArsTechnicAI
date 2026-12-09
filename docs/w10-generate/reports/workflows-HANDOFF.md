# W10 lane `workflows` — HANDOFF

Brief item 6 (custom workflows) against CONTRACT.md (Blueprint.groups / BlueprintNode.groupId, store applyBlueprint).

## What exists
- **Save as workflow** — selected group's tools get a bookmark button (`[data-tool="save-workflow"]`, GroupToolbar.tsx) →
  `SaveWorkflowDialog` (name; border ports: wires that cross the border ticked by default, "Show N open ports inside"
  for the rest; **Keep values** off by default). Saved with a toast pointing to where it is listed.
- **Model** `lib/pipeline/customWorkflow.ts` (pure): `groupToBlueprint` (root plate + every sub-plate as `groups`,
  parents first, `groupId` on each card, coordinates relative to the root plate, card sizes, user titles, inner wires
  only), `emptyPerShotValues` (prompt/subject/note text and any picked file/URL → default/empty; model, shape, modes,
  instructions, list variables and Import `kind` stay), `borderPortCandidates`, `makeWorkflow`, `validateWorkflow`,
  `insertBounds`, `canvasObstacles` (cards + every plate frame), `freeInsertCenter` (margin 48 + room for plate
  headers that rise above frames when zoomed out), `insertedIdMap`, `wirePortFor`, `exposedHint`, `matchesWorkflow`.
- **Disk** `.ars-data/workflows/<wf-…>.json` via `lib/pipeline/customWorkflowFiles.ts` (atomic write, never
  overwrites → 409, id regex + resolveInside) and `pages/api/workflows/index.ts` (GET list / POST) +
  `[id].ts` (GET / PATCH {name} / DELETE). Global (every project) — Ana's "saved with my account".
- **Client** `stores/customWorkflowStore.ts`: load / saveGroup / rename / remove / `insert(id, { near?, wire? })` —
  computes a free centre, calls `applyBlueprint(bp, 'insert', focus)` (store keeps groups), then wires a dropped wire
  to the exposed port.
- **Listed under "My workflows"** in Add node (top section, `[data-add-workflow]`), Workflows picker (new tab with
  add / rename / delete), and the wire wheel (`workflowWheelSlice` in wheelSlices.ts: only workflows whose exposed
  port fits the dropped wire; picking inserts + wires).
- **Relabels**: whole-canvas snapshots = "Saved versions" (WorkflowMenu trigger/header/empty/confirm texts, picker
  tab "This project" → "Saved versions", home quick action), BlueprintShelf "Save this canvas as a version", home
  BlueprintShelf "Starting graphs".
- **Starters**: Restore an old photo (Import → Annotate → Generate nb3), Fix a character in panels (Import panels +
  Import ref + Character + Prompt → Generate nb3, roles), Shot from prompt + ref + sketch (Prompt + Import + Sketch →
  Generate nb2 16:9), Shop pack (Import pictures + Prompt with `bg = white | marble | oak` → Generate image into
  `shop/` + Generate text alt). All 14 old `image-import` starters and Script to board's `script-import` now use
  `import` (kind picture / document, port `out`). compileBlueprint honours `width/height` and remaps `roles` keys to
  fresh ids. Picker badge reads Import kind ("Needs your picture(s) / script / words").

## Evidence
- tests/lib/w10-workflows.test.ts — 16 tests (groups/groupId + relative layout, per-shot emptying vs keep, border
  ports, two inserts clear of source/each other incl. rising headers, nesting + fresh ids + roles remap,
  insertedIdMap, client insert wires the dropped wire, load/rename/remove through fetch, disk create/list/rename/
  delete/409/unsafe id, API handlers, wheel slice filtering, 4 starters compile, no legacy import in starters,
  labels). Header-rise guard mutation-checked (rise=0 → the test fails).
- Browser walk (own Playwright context, paid routes 418, sandbox "W10 workflows sandbox"), screenshots in
  `artifacts/w10-generate/workflows/`, judged with vision:
  01 group tools with the bookmark · 02 Save dialog (name, "Takes Sketch · Generate" ticked, 8 open ports, Keep
  values copy) · 03 saved · 04 Add node → MY WORKFLOWS "Restore + notes (walk) · 4 cards · takes Sketch" ·
  05 picker My workflows tab · 06 two inserts (Add node + picker): 4 root items, 0 overlaps, min gap 52 scene px
  measured on drawn rects incl. rising headers, each copy keeps RESTORE › FIX, prompt text emptied ·
  07 wire wheel shows the "My workflows" wedge · 08 picked from the wheel: 4th copy placed + Sketch wired to its
  Generate.sketch · 09 renamed "Old photo restore" (disk confirmed) · 10 deleted (list 0) · 11 home "Saved versions".
- First walk found plates 17 scene px apart (headers rise 54 px above frames at 30 % zoom) → fixed with `rise`.
- Cleanup: test workflows deleted (folder empty, removed), sandbox draft `pipeline-proj-e4603104…-draft.json`
  deleted, no held-pictures / imported files created, context closed.

## Open items
- Wheel: a slice with ONE option commits on click (existing ChoiceWheel behaviour) — the workflow's name only shows
  once there are ≥2 matching workflows. Consider a fan for the "My workflows" slice even with one option (ChoiceWheel
  is not this lane's file).
- Undo: an insert is one store `set` (one undo step); the wheel's auto-wire is a second step.
- Per-shot rules are key-based (PER_SHOT_KEYS + file/URL sniffing); new node params holding per-shot text should use
  one of those keys or be added there.
- Files touched outside the brief's list (minimal, needed for the brief): `components/workshop/flow/CanvasToolbar.tsx`
  (Add node section), `components/workshop/flow/LinkWheelOverlay.tsx` (wheel slice), `components/dashboard/
  HomeLeftPanel.tsx` (one label). New: `stores/customWorkflowStore.ts`, `lib/pipeline/customWorkflowFiles.ts`,
  `components/workshop/flow/SaveWorkflowDialog.tsx` (+ .module.css).
