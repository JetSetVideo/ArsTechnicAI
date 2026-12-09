# W9 board — lane `nodes`

## Type ids + params (contract for lane `tab`) — param ids = Retouch field ids where a Retouch tool merged in
Pure helpers for the tab: `lib/nb3/editModes.ts` → `PICTURE_EDIT_FAMILY` (12 ids, brief order), `MODE_PARAMS`
(mode param per type), `modeOf(type, params)`, `fieldVisible(type, paramId, params)`, `editInstruction(...)`.
`retouchToNode(opId, values)` → `{ type, params }` maps each of the 13 Retouch ops to its node + params (tab's "Make a node").

| Node | type | mode param = values (default first) | mode-specific params |
|---|---|---|---|
| Edit a part | `nb3-edit` | `action` = `edit` / `fix` / `add` / `remove` | edit: `prompt`; fix: `what`, `strength` (0.6); add: `what`, `where`; remove: `what`; all: mask (painted `maskUrl/maskSize/maskFor` or wired `mask`), `onlyMasked`, `background`, brand, `size`, `thinking` |
| Light Room | `light-room` | `setup` = `''` (none) / 18 LIGHTING ids | `notes` (existing). No light on + `setup` set → Retouch Lighting prompt; any light on → the rig (setup ignored) |
| Camera Angle | `camera-angle` | — | unchanged; `retouchToNode('camera', {shot, angle})` → `params.angles=[CameraShot]` |
| Color Grade | `color-grade` | — | new `direction` (''), `mood` ('' = none, MOODS), `size` (2K); old look/balance params unchanged. Engine now NB3 edit |
| Upscale & enhance | `upscale` | `mode` = `upscale` / `enhance` | upscale: `target` (legacy `factor` still read); enhance: `strength` (0.5) |
| Cut out & background | `nb3-cutout` | `mode` = `cutout` / `replace-bg` / `remove-bg` | cutout: `objects`, `placement`; replace-bg: `bg` |
| Depth & focus | `nb3-depth` | `mode` = `maps` / `refocus` | maps: `maps`, `prompt`, `segmentWhat`; refocus: `subject`, `dof` (shallow), `bokeh` (creamy) |
| Time & weather | `edit-time-weather` (new) | — | `time` (`keep` + TIME_OF_DAY, default `golden-hour`), `weather` (`keep` + WEATHER, default `keep`) |
| Character & expression | `edit-character` (new) | — | `who` ('the main character'), `change`, `to`, `keepPose` (yes/no) |
| Restyle | `edit-restyle` (new) | — | `style` (ART_STYLES, watercolor), `strength` (0.8) |
| Split layers | `nb3-layers` | — | as today |
| Layered SVG | `nb3-svg` | — | as today |

Missing mode param = first value (today's behaviour). New edit types + color-grade: `size` 1K/2K/4K (2K), `thinking` (medium).
Every version: `meta.from` (lineage), `meta.mode` for mode runs, `meta.nodeType`.

## Log
- (nodes) contract posted before code.
- (nodes) DONE. Contract above unchanged, plus `fieldLabel/fieldPlaceholder(type, id, params)` in editModes.ts.
  Titles now: Edit a part · Upscale & enhance · Cut out & background · Depth & focus (types unchanged).
  Color Grade execution `banana-image-edit` → `nb3` (runner lib/pipeline/runners/editNodes.ts; old params → identical
  template prompt via `legacyColorGradePrompt`).
- (nodes) ⚠ OUTSIDE MY OWNED LIST: `components/workshop/flow/CanvasToolbar.tsx` (Add-node menu) — the brief asks nodes
  for the "Edit pictures" heading but no lane owns that file. Edit is +1 import and a heading row (`data-add-family="edit"`)
  before the first family item, + search matches "Edit pictures". Parent: keep or revert.
- (nodes) Wheel: ONE "Edit ▸" row (Banana 3 ▸ and Light & cam ▸ both gone). Measured at 1440×900: Visuals = 4 rows,
  Edit's 12-row child column y 282→756 (film strip at ~772) — fits. Screenshots artifacts/w9-edit/nodes/01…22.
