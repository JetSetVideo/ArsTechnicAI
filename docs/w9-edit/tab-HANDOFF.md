# W9 lane `tab` — HANDOFF (inspector "Edit" tab)

## What changed
- Inspector picture nodes now show **Params/Pictures · Edit · Layers · Info · ⋯** (Retouch + Banana 3 merged into `edit`).
- `components/workshop/edit/editTools.ts` (pure): 12 tools = `PICTURE_EDIT_FAMILY`, groups Fix & change (Edit a part, Cut out & background,
  Character & expression, Time & weather) · Light & camera (Light Room, Camera Angle, Depth & focus) · Look (Color Grade, Restyle,
  Upscale & enhance) · Layers & export (Split layers, Layered SVG). Each tool has modes; a mode runs through the Retouch path
  (banana2, `RetouchPanel fixedOp`) or the NB3 path (`Nb3Panel fixedTool`, mask painting kept). All 14 Retouch ops + 6 NB3 tools covered.
  "No background" = NB3 edit pre-filled (REMOVE_BG_PROMPT, transparent). `nextToolIndex` = 2-D roving keys.
- `components/workshop/edit/EditPanel.tsx` + `.module.css`: grouped grid (role=group + h3, one tab stop, ←→↑↓ Home/End, hint via
  aria-describedby), tool view (back "All edit tools", title, segmented radiogroup for modes, form), Escape (outside fields) → grid with
  focus restored on the tool; mode remembered per tool while the node stays selected.
- `components/workshop/edit/makeNode.ts`: `spawnEditNode` — spawnLinkedNode(image out → image in) + params filtered against the def
  (`filterToDef`; mask params + Camera `angles` always pass) + painted mask saved (`/api/nb3/mask`) → maskUrl/maskSize/maskFor; selects it.
  Retouch modes use the nodes lane's `retouchToNode()` (lib/nb3/editModes.ts) — one source of truth for ids/values.
- `RetouchPanel`: props `fixedOp`, `onMakeNode`; exported `retouchValuesWithDefaults`; standalone behaviour unchanged (NodeDeck still uses it).
- `Nb3Panel`: props `fixedTool`, `preset {prompt, background, label}`, `makeNodeAs {type, params}`; make-node goes through `spawnEditNode`;
  embedded mode shows the last-run line; labels linked (htmlFor/id), toggle buttons aria-pressed, icon buttons aria-labels; presets hidden
  when a mode pre-fills its prompt; "Transparent PNG" option → "Transparent" (fit the 3-col row).
- `inspector/tabs.ts`: `InspectorTab = params|edit|layers|info`; `LEGACY_TABS`/`canonicalTab`; `effectiveTab` maps `retouch`/`nb3` → `edit`.

## Legacy ids → edit
grep: nothing in code/tests opens `retouch`/`nb3` via openInspectorTab or deep links (only `layers`/`params`). The store's in-memory
`inspectorTab` may still hold `retouch`/`nb3` (old code, store default list) → `effectiveTab` shows Edit and the effect writes `edit` back
(proven in browser: `setInspectorTab('retouch')` and `('nb3')` both land on Edit, store reads `edit`).

## Proposal for the parent (store is not mine)
`stores/pipelineStore.ts:46` — `export type InspectorTabId = 'params' | 'edit' | 'layers' | 'info' | 'retouch' | 'nb3';`
(keep the two legacy ids as accepted input). NodeInspector casts `t as InspectorTabId` in one `setTab` wrapper until then.

## Evidence
- Tests: `tests/lib/w9-tab.test.ts` 19 + updated `tests/lib/w7-inspector.test.ts` 10 → 29/29; full vitest 83 files / 1377 tests green.
- tsc: 423 (= baseline), 0 errors in owned paths.
- Browser (Playwright, own headless Chrome, fresh context, paid routes 418, mocks for nb3/run, nb3/mask, pipeline/generate):
  screenshots `artifacts/w9-edit/tab/01…09-*.png`, all judged PASS by vision. Measured: inspector 312 px, 4 tabs + ⋯ inside, body
  scrollX 0 and 0 overflowing elements in all 27 tool/mode states; keys ArrowRight/Down/Down/Left/Up/End/Home → cutout/time-weather/
  light-room/time-weather/edit/svg/edit; Enter opens with focus on back; mode radios by arrows (edit→fix→add, form follows); Escape returns
  focus to the tool; mask painted → Make a node → nb3-edit wired from source with action=edit, prompt, onlyMasked, maskUrl/Size/For;
  Weather quick run → 1 version via pipeline/generate ("Change the weather to fog…"); Upscale 4K quick run → 1 version via nb3/run +
  result line; Restyle Make a node → edit-restyle style=manga strength=0.8. 0 page errors (console: degraded-mode 401/503 only).
- Sandbox drafts + held-pictures deleted.

## Open items
- Fix flaws / Add / Remove quick runs keep today's banana2 Retouch path (no mask); their NODE runs on NB3 with mask. Unify the quick run on
  NB3 later if wanted (cost changes).
- Store type proposal above. NodeDeck.tsx (unused?) still has its own "retouch" deck tab — not touched (not owned).
- Without a picture the grid shows a hint and tools open their panels' "run Generate first" hint; Make a node needs a picture there.
