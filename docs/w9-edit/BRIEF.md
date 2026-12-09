# W9 — One "Edit" tab; every picture tool is a node (frozen brief)

Repo `~/Desktop/ArsTechnicAI` (HEAD 240b27a). Read `~/.hermes/skills/software-development/arstechnicai/SKILL.md`
(W7 node architecture: node-def builders `lib/pipeline/nodes/*`, runner registry `lib/pipeline/runners*`, panel
registry `components/workshop/nodePanels/*`; browser recipe). Gates: vitest 80+ files all green; tsc 423 (never raise).
Dev server :3010 only. No `timeout`. Never git commit/stash/checkout/add. No paid AI calls (mock fetch).
Another agent has uncommitted edits in WorkshopOverview.tsx, useCanvasInput.ts, ImportPictures.tsx, clusterLayout.ts,
nodeGroups.ts, BACKLOG.md, tools/workshop_picture_probe.ts — never edit or revert them.

## User ask
Merge the inspector tabs **Retouch** (13 tools, `lib/pipeline/retouch.ts` RETOUCH_OPS, `components/workshop/RetouchPanel.tsx`,
banana2) and **Banana 3** (6 tools, `components/workshop/Nb3Panel.tsx`, `lib/nb3/*`) into ONE tab. Every tool is a NODE
too: check each tool individually, merge the similar ones, merge them with the existing nodes, and list them in the
Add-node menu and the quick wheel.

## Decided mapping (20 tools → 12 picture-edit nodes)
| Node (type id) | Merges | Modes / key params | Engine |
|---|---|---|---|
| **Edit a part** (`nb3-edit`, existing) | NB3 Edit a part + Retouch *Retouch* (fix flaws) + *Add object* + *Remove* | `action`: edit / fix flaws / add / remove; prompt fields per action (what, where, strength); mask optional (painted or wired) | NB3 edit |
| **Light Room** (`light-room`, existing) | Retouch *Lighting* | add a "Quick setup" select = the 18 LIGHTING setups + notes: with no lights placed, Relight uses the setup text (today's Retouch prompt); with lights, the rig | NB3 edit |
| **Camera Angle** (`camera-angle`, existing) | Retouch *Camera* | Retouch's shot size + angle selects map to one angle row (preset chips already cover them); nothing to add except making sure shot size/angle names match | NB3 edit |
| **Color Grade** (`color-grade`, existing in catalog) | Retouch *Color* | color direction + mood (Retouch fields) | NB3 edit |
| **Upscale & enhance** (`upscale`, existing) | NB3 Upscale + Retouch *Enhance* | `mode`: upscale (2K/4K/8K, NB3 upsampling) / enhance detail (same size, strength) | NB3 upscale / edit |
| **Cut out & background** (`nb3-cutout`, existing) | NB3 Cut out + Retouch *Background* | `mode`: cut out objects (transparent) / replace background (prompt) / remove background | NB3 |
| **Depth & focus** (`nb3-depth`, existing) | NB3 Depth & maps + Retouch *Focus* | `mode`: maps (depth/normal/… as today) / refocus (focus on, depth of field, bokeh) | NB3 |
| **Time & weather** (`edit-time-weather`, new) | Retouch *Time of day* + *Weather* | time (TIME_OF_DAY, optional "keep"), weather (WEATHER, optional "keep") | NB3 edit |
| **Character & expression** (`edit-character`, new) | Retouch *Character* + *Expression* | who, change appearance (optional), new expression/pose (optional), keep pose | NB3 edit |
| **Restyle** (`edit-restyle`, new) | Retouch *Style* | target style (ART_STYLES), strength | NB3 edit |
| **Split layers** (`nb3-layers`, existing) | — | as today | NB3 |
| **Layered SVG** (`nb3-svg`, existing) | — | as today | NB3 |

AI Edit (`image-edit`, banana2 free prompt) stays as the "free prompt" node (not part of this family).
Prompts: reuse `buildRetouchInstruction` wording for retouch-derived modes (it is tested); every version stamps
`meta.from`. Old projects: existing `nb3-*`/`upscale`/`color-grade` params keep working (new params have defaults that
reproduce today's behaviour).

## Lanes
| Lane | Expert | Builds | Owns |
|---|---|---|---|
| nodes | Pipeline engineer | the 12-node family: defs (new types + new mode params), runners, prompts, migration of old params, Add-node menu family heading "Edit pictures", wheel family (Visuals → "Edit ▸" replacing "Banana 3 ▸"; keep "Light & cam" or fold it in — decide by measuring the wheel), icons | `lib/pipeline/nodes/nb3Nodes.ts`, `lib/pipeline/nodes/lightRoom.ts`, `lib/pipeline/nodes/cameraAngle.ts`, new `lib/pipeline/nodes/editNodes.ts`, `lib/pipeline/runners/nb3.ts`, `lib/pipeline/runners/lightRoom.ts`, new `lib/pipeline/runners/editNodes.ts`, `lib/nb3/**`, `lib/lightroom/prompt.ts`, `lib/pipeline/retouch.ts` (additive), `lib/pipeline/catalog.ts` (color-grade def + merge block: add `editNodeDefs`), `lib/pipeline/runners/index.ts`, `lib/pipeline/wheelSlices.ts`, `components/workshop/PipelineNodeCard.tsx` (icon map only), `components/workshop/nodePanels/Nb3NodePanels.tsx` (forms for new modes) + new `components/workshop/nodePanels/EditNodePanels.tsx`, `components/workshop/nodePanels/index.ts`, tests `tests/lib/w9-nodes*.test.ts` + existing nb3/wheel tests it must update |
| tab | Interaction designer | ONE inspector tab **Edit** replacing Retouch + Banana 3: a grid of the 12 tools (icon + name, grouped: Fix & change · Light & camera · Look · Layers & export); picking a tool shows its form for a quick in-place run on the active picture (today's behaviour of each tab) and a **Make a node** button (adds the node wired after this one, form values + mask carried, like Nb3Panel's "Make a node"); keyboard + aria; inspector width 310 px | `components/workshop/NodeInspector.tsx`, `components/workshop/inspector/**` (tabs.ts), `components/workshop/RetouchPanel.tsx`, `components/workshop/Nb3Panel.tsx`, `Nb3Panel.module.css`, `Nb3MaskPainter.tsx`, new `components/workshop/edit/**`, tests `tests/lib/w9-tab*.test.ts` + existing inspector tests it must update |
The tab lane needs the nodes lane's type ids/params: they are fixed by the table above; read `b-nodes.md` for any change.

## Rules
Boards `artifacts/w9-edit/b-<lane>.md`, HANDOFF `artifacts/w9-edit/<lane>-HANDOFF.md`, screenshots
`artifacts/w9-edit/<lane>/NN-*.png` judged with vision. Browser: Playwright MCP in a FRESH context, paid routes blocked
(`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)` → 418), prelude `/Users/macmax/.hermes/cache/scratch/w7c-vB/prelude.js`
with project name `W9 <lane> sandbox`; delete your drafts + held-pictures records at the end.
