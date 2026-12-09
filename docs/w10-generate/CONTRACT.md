# W10 — Core contract (lane `core`, frozen for lanes import / authoring / generate / workflows)

Build ONLY against this file. Everything below exists in the tree and is covered by `tests/lib/w10-core.test.ts`
(25 tests). If you need a change to anything here, write it to `artifacts/w10-generate/proposals-<lane>.md`
(the disk is case-insensitive — append, never overwrite) instead of editing core files.

## 0. Rules every lane follows
- **Read ports through `lib/pipeline/nodePorts.ts`**, never `PIPELINE_NODE_DEFS[type].inputs/outputs` (a grep gate
  in w10-core.test.ts fails on new reads in the port-reader files). Type-level (no node yet): `typePorts(type)`.
- **Never** add an `'any'` port. Port IDS are fixed; TYPES may follow params (`typeFrom`) and Prompt adds input
  ports from a list param (`paramPorts`).
- Change a port-driving param with `setParam(id, key, v)` or `retypeNode(id, patch)` — both re-check wires.
- Node def builders import only TYPES from catalog (W7 rule). Your def file is merged by catalog.ts already.
- Your panel / runner files are already imported by `components/workshop/nodePanels/index.ts` /
  `lib/pipeline/runners/index.ts` — keep the `registerNodePanel` / `registerRunner` calls, replace the bodies.

## 1. Types (`types/pipeline.ts`)
```ts
PipelinePortType += '3d'
interface PortTypeFrom { param: string; map: Record<string, PipelinePortType>; fallback: PipelinePortType; labels?: Record<string, string> }
PipelinePort.typeFrom?: PortTypeFrom          // type (and label) follow node.params[param]
interface ParamPorts { param: string; idPrefix: string; type: PipelinePortType }
PipelineNodeDef.paramPorts?: ParamPorts       // each string in node.params[param] → optional input `${idPrefix}${name}`
PipelineNodeDef.legacy?: boolean              // hidden from Add node, link wheel, linkCandidates; still loads
PipelineNodeDef.specOnly?: string             // "Plan only — no video processed": card note; Run refuses w/o input
NodeExecution += 'author'                     // Prompt/Sketch/Annotate: Run / Run all never touch it (no version, no runner, no cost)
interface AnnotateRegion { n: number; kind: 'change'|'keep'|'move'; strength?: number; shape?: 'box'|'lasso'|'brush'; target?: {x,y,w,h} }
AssetLayer.region?: AnnotateRegion            // on kind 'mask' layers; `prompt` = the instruction
```
`types/blueprint.ts` (optional, additive): `BlueprintNode.groupId?`, `BlueprintNode.title?`,
`Blueprint.groups?: BlueprintGroup[]` with `BlueprintGroup { id; parentId?; title?; icon?; frame?; layout?; collapsed?; portsOpen? }`.

## 2. Helpers
`lib/pipeline/nodePorts.ts` (pure, catalog values only):
| helper | what |
|---|---|
| `nodePorts(node) → { inputs, outputs }` | resolved ports (cached per node object) |
| `nodeInputs(node)`, `nodeOutputs(node)` | one side |
| `findPort(node, portId, 'in'\|'out')` | one resolved port |
| `portIndex(node, portId, side)` | row index (geometry) |
| `typePorts(type)` | ports with def defaults (Add node, wheel, starters) |
| `resolvePorts(def, params)` | uncached core |
| `paramPortNames(def, params)` | cleaned names of a paramPorts list |
| `portDrivingParams(type)` | params that change ports (`import`: kind, `generate`: mode, `prompt`: variables) |
| `edgeFit(edge, byId)` | does a wire still fit (resolved) |
| `reconcileNodeEdges(nodes, edges, nodeId) → { edges, dropped, retyped }` | pure re-check (same array back if unchanged) |
| `paramsToFit(type, portId, side, wireType)` | `{}` / `{ kind: 'picture' }` / null — used by link-wheel spawn |
| `portPicture(variant, fromPort)` | `variant.meta.ports[fromPort]` else `variant.image` |
| `droppedLinksMessage(n)` | "1 link removed" / "N links removed" |

`lib/pipeline/nodeDisplay.ts`: `displayTitle(node)` (legacy imports → "Import · <kind>", renamed types → new title,
user renames win), `isAddable(def)`, `isLegacyImportType(type)`, `LEGACY_IMPORT_KIND` (`image-import`→picture,
`moodboard-import`→pictures, `video-import`→video, `audio-import`→audio, `script-import`→document,
`model3d-import`→3d), `IMPORT_KIND_LABEL`, `type ImportKind = 'picture'|'pictures'|'video'|'audio'|'document'|'3d'`,
`RENAMED_TITLES`, `SEARCH_SYNONYMS`, `searchText(def)`, `matchesNodeSearch(def, q)`.

`lib/pipeline/insertGroups.ts`: `applyBlueprintGroups({ blueprint, nodes, sourceIds, newId, sizeOf })`,
`shiftInserted(nodes, dx, dy)`, `groupChain(groups, id)` — used by the store's applyBlueprint.

## 3. Store (`stores/pipelineStore.ts`)
- `retypeNode(id, patch?) → number` — merges `patch` into params, `reconcileNodeEdges`, ONE `set` (one undo step),
  toast `info("N links removed", "<title> changed what it sends or takes — … Undo puts them back.")` when N>0.
- `setParam(id, key, v)` routes to `retypeNode` when `key ∈ portDrivingParams(type)`.
- `completeEdge` re-resolves both ends (a stale caller type cannot wire a misfit); edge.type = resolved source type.
- `spawnLinkedNode` uses `paramsToFit`: a wire from an image input spawns `import` with `kind: 'picture'`, etc.
- `runNode`: `execution 'author'` → returns (status idle, no version). `import` (and legacy image/moodboard-import)
  → returns. Generic manual/local/compose: **no junk** — unchanged params keep the front version. `specOnly` nodes:
  no wired input → status error "Plan only — no video processed. Wire an input first — this node only writes a
  plan."; with input → version label "<Title> plan", text starts "Plan only — no video processed.".
- Runners registered with `{ ownsBatch: true }` skip the store's per-picture batch loop: called ONCE.
- `applyBlueprint(bp, mode, focus)`: if `bp.groups?.length`, rebuilds plates (innermost → `clusterId/Title/Icon/
  Frame/Layout/Collapsed/PortsOpen`, outer → `clusterParents` outermost first) with FRESH group ids, keeps node
  x/y (blueprint space; `(0,0)` is a real position here) and frames, computes missing frames from members, shifts
  everything into free space. Nodes without `groupId` stay free cards. No `groups` → old single plate.
  `compileBlueprint` now returns `sourceIds` (compiled id → blueprint node id) and honours `BlueprintNode.title`.

## 4. RunContext (`lib/pipeline/runners.ts`)
```ts
interface RunInput {
  edge: PipelineEdge;           // the wire
  port: string;                 // = edge.toPort (input on THIS node)
  type: PipelinePortType;       // resolved source OUTPUT type at run time
  source: PipelineNode;         // raw upstream node (params, all variants, layers, meta) — do not mutate
  variant?: NodeVariant;        // batch pick, else front version
  variants: NodeVariant[];      // ALL versions for an import / outputAll source (unless a pick), else [variant]
}
RunContext.inputs?: RunInput[]  // the store ALWAYS sets it; read as `ctx.inputs ?? []` (optional only for old tests)
registerRunner(type, fn, { ownsBatch?: boolean }); runnerOptions(type)
```
`pictures[]` now use `portPicture(variant, edge.fromPort)` (Sketch `composite` sends the composite).

## 5. Node types (FINAL ids; lanes own the def file and may add params / help / tags, never change port ids or types)
| type | file / owner | exec | inputs | outputs | params skeleton |
|---|---|---|---|---|---|
| `import` | nodes/import.ts · import | `import` | — | `out` (data; `typeFrom kind`: picture→image, pictures→image-set, video→video, audio→audio, document→text, 3d→3d; labels Picture/Pictures/Video/Audio/Text/3D model) | `kind`, `note` |
| `prompt` | nodes/prompt.ts · authoring | `author` | `context` text multi opt · `var:<name>` text opt (paramPorts `variables`) | `text` text | `text`, `negative`, `variables` string[], `lists` {name: string[]} |
| `sketch` | nodes/sketch.ts · authoring | `author` | `under` image opt | `sketch` image · `composite` image | `role` guide\|ink (guide), `ratio` (underlay + ratios), `underlayOpacity` 0.5 |
| `annotate` | nodes/annotate.ts · authoring | `author` | `image` image | `image` image | `defaultKind` change\|keep\|move, `defaultStrength` 1 |
| `generate` | nodes/generate.ts · generate | `banana-image` (+ runner ownsBatch) | `prompt` text multi · `pictures` image-set multi · `sketch` image multi · `annotated` image · `characters` character multi · `location` · `style` · `palette` · `documents` text multi (all optional) | `out` (image; `typeFrom mode`: image→image, text→text) | `mode`, `model` nb2\|nb3, `aspectRatio`, `imageSize`, `variantCount`, `seed`, `seedLock`, `sketchStrength`, `textPreset`, `textFormat`, `jsonFields`, `instruction`, `roles` {sourceNodeId: role}, `nameTemplate` `{project}_{node}_{n}`, `saveTo` project\|same\|subfolder\|folder, `folder`, `subfolder`, `format` webp\|png\|jpg, `confirmAbove` 1 |

Output payload conventions (what downstream / Generate reads):
- **Import**: versions as today (`image` file URL + `meta.path/name/width/height`); non-picture kinds put text in
  `variant.text` (document) or a file URL in `meta.url` (video/audio/3d — lane import decides, document it).
  Set `params.kind` via `retypeNode(id, { kind })` when files arrive; empty node = `data` (nothing wires).
- **Prompt**: ONE working version; `text` = main text, `meta.negative`, `meta.lists`. Update in place
  (`updateVariant`); new versions only on "Improve with AI" accept (`meta.from`). Keep `params.variables` in sync
  through `retypeNode(id, { variables })`.
- **Sketch**: `variant.image` = strokes PNG FILE (never a data URL), `variant.meta.ports.composite` = composite file,
  `meta.drawDocId` to reopen, `meta.role`.
- **Annotate**: `variant.image` = the source picture (lineage `meta.from`), regions = `variant.layers` of kind
  'mask' with `prompt` + `region`. Never flatten notes into pixels.
- **Generate**: runner `lib/pipeline/runners/generate.ts` (`registerRunner('generate', fn, { ownsBatch: true })`),
  panel `GeneratePanel` registered `ownsRun: true` (card button = "Set up"). Stub runner throws "Generate is not
  ready in this build yet — nothing was sent or spent."

Panels (stubs, `components/workshop/nodePanels/`): `ImportNodePanel` (import), `PromptPanel`, `SketchPanel`,
`AnnotatePanel` (authoring), `GeneratePanel` (generate, `ownsRun`). None uses `replaceForm` yet — set it in your file.
`lib/pipeline/runners/prompt.ts` is an empty module (Improve-with-AI lives behind a panel button, never runNode).

## 6. Catalog / display changes (done)
- Add node order: Visuals opens with Import, Prompt, Sketch, Annotate, Generate (`W10_VISUAL_NODES` in catalog.ts).
- 6 old import types `legacy: true` (hidden, load fine, card "Import · <kind>"). `linkCandidates` skips legacy and
  matches `typeFrom` ports by any mapped type.
- Renames (ids unchanged): `sketch-gen` "AI rough sketch", `prompt-craft` "Prompt Lab (AI)"; Key Visual tagged
  `generate`. Search = title + subtitle + tags + synonyms (restore, old photo, scratch, faded, film, product,
  background, alt text, pdf, folder, batch, describe, pose, face, emotion, character).
- Spec-only: `stabilize`, `frame-interpolate`, `transcode`, `animatic` (`specOnly`, subtitle "· plan only").
- Card: `author` nodes and `import` show "Open" (opens the inspector, never runs). Default card height grows with
  the port count (`portFloor` in nodeSizing.ts) so Generate's 9 inputs / Prompt variables stay on the card.

## 7. Not done by core (owners)
- Canvas drop + shared picker still create `image-import` (other agent's files) → `for-other-agent.md`.
- Viewer bank title (WorkshopOverview.tsx:130, other agent) still shows the stored title → `for-other-agent.md`.
- Run all still runs Generate (paid) without the panel's confirm dialog — lane generate: guard in the runner
  (e.g. refuse when the estimate exceeds `confirmAbove` and the run did not come from the panel).
- Starters → `import` (lane workflows, blueprintBridge); `groupToBlueprint` must emit `groups` + `groupId`.
