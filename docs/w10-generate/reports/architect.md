# W10 — Architect feasibility map (read-only, HEAD 9b57f7f)

Agent: `architect` (node-graph product architect). Read only: no source edited, no browser.
Read: docs/w10-generate/DRAFT.md, catalog.ts, types/pipeline.ts, stores/pipelineStore.ts (runNode, completeEdge,
applyBlueprint), lib/pipeline/runners.ts + runners/resize.ts, lib/expand/{server,geometry}.ts, pages/api/expand/run.ts,
pages/api/import/picture.ts, lib/nb3/{server,ops,estimate}.ts, Nb3MaskPainter.tsx, LayerSystem.tsx, NodeInspector.tsx
(DrawingStudio mount), components/draw/DrawingStudio.tsx, BlueprintShelf.tsx, WorkflowPicker.tsx, WorkflowMenu.tsx,
lib/pipeline/blueprintBridge.ts, types/blueprint.ts, import/ImportPictures.tsx, nodePanels/registry.tsx, wheelSlices.ts.

## 0. Facts that shape the plan (quoted from code)

| # | Fact | Where | Consequence |
|---|------|-------|-------------|
| F1 | Ports are STATIC per type: everything reads `PIPELINE_NODE_DEFS[type].inputs/outputs` (≈14 workshop call sites: PipelineNodeCard, EdgeLayer×2, wireRefusal×2, LaneFrames×2, geometry, groupCycles, nodeSizing, inspector/tabs, edit/makeNode, blueprintBridge, store×7) | grep `.outputs` / `.inputs` | Port types that change with an Import's kind need ONE resolver, not per-kind types |
| F2 | `PipelineEdge.type` is stored at wire time (`edgeType = pendingEdge.portType`) | pipelineStore.ts completeEdge ~1508 | Changing a port's type leaves stale edge types; must re-check + prune |
| F3 | `portsCompatible`: `'any'` is compatible with EVERYTHING | catalog.ts:1367 | Do not ship a real `any` output — it disables wire refusal |
| F4 | runNode generic branch for `execution` import/manual/compose/local ADDS a "<title> spec" text variant | pipelineStore.ts:1967-2038 | New `import`/`prompt`/`sketch`/`annotate` must early-return or own a runner, or Run All stacks junk versions |
| F5 | Only `image-import`/`moodboard-import` early-return on run | pipelineStore.ts:1961 | same as F4 |
| F6 | `RunContext` gives runners flattened `pictures[]` + `texts{port}` only — no upstream variant, layers, meta | lib/pipeline/runners.ts | A Generate RUNNER cannot see region notes (`layerDirectives(v)`), Prompt negative, or Import kind → parent must extend RunContext |
| F7 | Built-in banana path already sends layer notes: `layerDirectives(v)` → "The source picture includes these layer notes: …" for banana-image(-edit) | pipelineStore.ts ~2160, lib/pipeline/layers.ts:130 | "Annotate" = picture + AssetLayer mask/text/draw layers, NO new port type needed |
| F8 | `AssetLayer` kind `mask` already carries `prompt` + `maskMode include/exclude`; `paintMaskLayers` rasterises them for NB3 hard masks | types/pipeline.ts:151, lib/nb3/client | Regions exist in the data model today |
| F9 | Banana results are data URLs kept in the variant; NOTHING is written to disk for keyframe-gen etc. | runNode banana branch, `callBanana` | Generate needs a server save step |
| F10 | Save-with-name exists only server-side in expand: `outputFolder(req, source)`, `writeExclusive` (wx, `_2…`, private), `renderName`/`uniqueName`/`sanitizeStem`/`nodeSlug` (pure, geometry.ts), owner-only local paths `canUseLocalPaths` | lib/expand/server.ts:185,276; geometry.ts:357-432; pages/api/expand/run.ts | Reuse the pure name code as is; extract folder+write into a shared module |
| F11 | "Project folder" today = `public/generated` + `.name.owner.json` sidecar from `x-ars-project` (Explorer shows it under `<project>/Generated`) | pages/api/import/picture.ts:97 | Default folder = library + owner sidecar; a real on-disk project dir does not exist |
| F12 | `renderName` knows {name node v w h ratio q preset date time model n}; unknown tokens stay literal | geometry.ts:391 | `{project}` `{prompt}` need a pre-substitution wrapper (no Resize-file edit) |
| F13 | DrawingStudio is already embeddable: `initial{backgroundImage,width,height,source}`, `onApply({png, doc})`; mounted in NodeInspector:691 and LayerEditorModal:369; docs persist in IndexedDB (`lib/draw/doc/persist.ts saveDoc`) | components/draw/DrawingStudio.tsx | Sketch node = thin wrapper; brush/opacity/colour/eraser/shapes/eyedropper/undo all exist |
| F14 | NB3 kinds = edit/layers/cutout/upscale/svg/perceive — no text→image | lib/nb3/ops.ts:23 | "Banana 3" in Generate = `edit` with refs when a picture is wired; pure text→image on B3 is NEW provider work |
| F15 | Blueprints: `{nodes{moduleId,x,y,parameters}, connections}` — no group chain, layout, nesting, exposed ports; `applyBlueprint` puts all nodes in ONE plate; store = zustand persist `ars-blueprints` (localStorage, per browser) | types/blueprint.ts, stores/blueprintStore.ts:102, pipelineStore.ts:2382 | Custom workflow needs optional Blueprint fields + disk storage |
| F16 | "Workflows" toolbar (WorkflowMenu) = whole-pipeline snapshots in `.ars-data` (pages/api/workspace/pipelines.ts) | WorkflowMenu.tsx | Name collision with "custom workflow" blocks |
| F17 | `'3d'` is used as a port type (model3d-import, keyframe-gen `models`) but is NOT in `PipelinePortType` | catalog.ts:605,734 vs types/pipeline.ts:24 | Fix the union when touching ports (counts toward tsc baseline 516) |
| F18 | Hard-coded picture-import sets live in the OTHER agent's files: `IMPORT_PICTURE_TYPES` (ImportPictures.tsx:22), `IMAGE_IMPORT_TYPES` + canvas drop `addNode('image-import')` (useCanvasInput.ts:122,187) | — | W10 must wrap, not edit; hand off 2 one-line changes |

## 1. Feasibility table

Verdict: GREEN = mostly reuse, AMBER = new subsystem but bounded, RED = needs a foundation change first.

| Node / feature | Verdict | Reuse (file:function) | New | Ports | Effort |
|---|---|---|---|---|---|
| **Import** (`import`) | AMBER (needs F1 resolver) | `ImportPictures.tsx: uploadPicture, addPicturesToNode, sortPictureFiles, isPictureFile, assetFormatLabel` (import, don't edit); `pages/api/import/picture.ts` (pictures → `/generated/imp-*.webp` + owner sidecar); `IMPORT_VARIANT_CAP`; RunContext `allPictures` already batches any `execution:'import'` node | `lib/pipeline/importKinds.ts` (pure: `detectKind(files)` by mime/ext → picture/pictures/video/audio/text/3d; `importTitle(kind, variants)` → "Import · 3 pictures", "Import · video 0:42"; `kindPortType`); `nodes/importNode.ts`; `nodePanels/ImportNodePanel.tsx` with its OWN hidden file/folder inputs + drop zone (the shared host filters to pictures only); `pages/api/import/file.ts` for video/audio/text/3d (sha-named, owner sidecar, size cap, duration via ffprobe optional) | ONE output id `out`; its type resolved per node from `params.kind` (image / image-set / video / audio / script / 3d). Empty node: output shown disabled ("Pick a file first"), type `data`. Kind change → store action re-types and prunes incompatible edges (one undo step + toast "2 links removed") | M |
| **Prompt** (`prompt`) | GREEN | `buildPrompt` placeholder syntax (`{x}`, `[[…]]`), `setVariantText`, `/api/pipeline/generate` kind text for "Improve with AI", `registerNodePanel` | `nodes/authorNodes.ts` def (execution `manual`, early-return); `PromptPanel.tsx` (textarea, Avoid, variables chips); `lib/pipeline/promptVars.ts` (pure: `{name}` ← wired text by source-title slug or port label; unresolved vars listed); `runners/prompt.ts` only for "Improve with AI" (new version, `from` lineage) | in: `context` text multi optional; out: `text` (type `text`). Negative travels in `variant.meta.negative` (needs RunContext.inputs, F6) | S |
| **Sketch** (`sketch`) | GREEN | `DrawingStudio` (`initial.backgroundImage` = wired picture, `onApply({png,doc})`); `addVariant`; NodeInspector:691 pattern; `pictureForGenerator` | `SketchPanel.tsx` ("Draw…" opens studio; canvas ratio/size select; "Trace over input" toggle); upload PNG via `/api/import/picture` (stay off data URLs, keeps drafts small); `variant.meta.drawDocId` to reopen | in: `under` image optional; out: `sketch` image (strokes, transparent — export with `background:null`) + `composite` image. Two fixed outputs, no dynamic typing | S–M |
| **Annotate** (`annotate`, "Layers / notes") | GREEN | `LayersPanelBody`, `LayerOverlay`, `LayerEditorModal`, `setVariantLayers` + `layerTree.ts` ops, `layerDirectives`, `paintMaskLayers` (hard mask), `Nb3MaskPainter` (brush regions) | `nodes/authorNodes.ts` def; `AnnotatePanel.tsx`: on wire, copies upstream front picture into its own variant (`from` lineage) and opens the layer editor; region = `mask` layer (box/lasso/brush) with `prompt`; list view "1 · make him smaller"; numbered badges on card | in: `image` image; out: `image` image (picture + layers). **No `regions` type**: layers ride on the variant (F7/F8). Generate reads them via RunContext.inputs | S |
| **Generate** (`generate`) | AMBER (F6 + save route) | Prompt assembly: `buildPrompt`, `describeReferencePictures`, `layerDirectives`; models: `bananaModels.ts normalizeAspectRatio/normalizeImageSize`; text+image call `/api/pipeline/generate` (already `recordUsage`); B3: `lib/nb3/client` edit + `estimateUsd`; names: `geometry.ts renderName, uniqueName, sanitizeStem, nodeSlug`; folders: logic of `lib/expand/server.ts outputFolder` + `writeExclusive`; owner gate `lib/expand/api canUseLocalPaths`; ResizePanel "Save" section UX; batch = `BATCHABLE_EXECUTIONS` via execution `banana-image` | `nodes/generate.ts`; `lib/pipeline/generatePlan.ts` (PURE: inputs → {prompt, negative, refs order ≤6, notes, model, cost, file names preview} — the "exact prompt + cost" preview and the runner share it); `runners/generate.ts`; `lib/files/saveOutput.ts` (server: folder resolve, system-path guard, wx write, owner sidecar, `{project}`/`{prompt}` pre-substitution then `renderName`); `pages/api/pipeline/save-output.ts` (dataUrl/text → file; owner-only for non-library folders); `GeneratePanel.tsx` (ownsRun, cost shown before run) | in: `prompt` text multi; `pictures` image multi (refs); `sketch` image multi; `style` style; `palette` palette; `characters` character multi; `location` location; out: ONE id `out`, type from `params.mode` (image→`image`, text→`text`) via the same resolver as Import (mode switch prunes edges). Text mode saves `.md/.txt` | M–L |
| **Group → custom workflow** | AMBER | `graphToBlueprint`, `compileBlueprint`, `applyBlueprint` (packCluster, findClusterOrigin), `WorkflowPicker` (insert mode), `blueprintStore.addBlueprint/exportBlueprint/importBlueprint`, `groupTree.ts chainOf/groupMembers/groupTree/layoutGroup/fitGroup`, `groupPorts.ts crossingOf` (exposed ports = wires crossing the plate border) | `lib/pipeline/customWorkflow.ts` (pure: `groupToBlueprint(nodes, edges, groupId)` incl. subgroups, layout, icon, exposed ports; `blueprintToChains` for insert); optional Blueprint fields `groups?`, `node.group?`, `exposed?`, `custom?`; `pages/api/workspace/workflows.ts` (disk `.ars-data/workflows/*.json`); "Save as workflow" in `GroupToolbar.tsx`; "My workflows" in WorkflowPicker + Add node + a wheel slice; store `applyBlueprint` honours group chains/layout | Exposed ports listed in the picker card ("in: Picture · out: Image") — insert does not need dynamic ports: the blueprint nodes keep their own ports | M |
| Layouts row/column/grid/free | DONE (W8) | `setGroupLayout`, `layoutGroup` | — | — | 0 |

## 2. Port types: decision

- **No `regions` type, no real `any` output.** Regions = AssetLayers on an `image` (F7, F8). `any` would switch off wire refusal (F3).
- **Fixed port IDs, resolved TYPES.** Add `lib/pipeline/nodePorts.ts`:
  `nodePorts(node) → { inputs, outputs }` = def ports, except types with a resolver
  (`import`: `out` type from `params.kind`; `generate`: `out` type from `params.mode`). All ≈14 call sites read
  `nodePorts(node)` instead of `def.inputs/outputs`. Edges keep working across kind changes because the port id never changes.
- Store action `retypeNode(id)` (parent): after a kind/mode change, re-check every edge touching the node with
  `portsCompatible`, update `edge.type`, drop misfits, one undo step, toast count.
- **Mixed drop** ("one output per kind") is NOT recommended: a node's variants are one list of one kind, and multi-kind
  outputs need dynamic output COUNT (geometry, nodeSizing, groupPorts). Instead: a mixed drop spawns one Import per
  kind, auto-grouped in a plate "Imported files" (reuse `groupNodes`). Same user result, zero geometry work.
- Add `'3d'` to `PipelinePortType` (F17).

## 3. Migration

| Old type | W10 decision | Why |
|---|---|---|
| `image-import`, `moodboard-import`, `video-import`, `audio-import`, `script-import`, `model3d-import` | **Keep types, no data migration.** Add def flag `legacy: true` (hidden from Add node, wheel, `linkCandidates`); card shows them as "Import · <kind>" via `lib/pipeline/nodeDisplay.ts` `displayTitle/displayIcon`. Map `LEGACY_IMPORT_KIND = {'image-import':'picture', 'moodboard-import':'pictures', …}` so `importKinds` and Generate treat them the same | Saved drafts, 15 refs in blueprintBridge starters, Resize `wiredJobs`, lanes.ts, ExplorerPanel, pages/project/[id].tsx and the other agent's canvas drop all create/read them. Edge `fromPort` ids differ per old type (`images`, `image`, `video`, `audio`, `script`, `model`) → a type rewrite must also rewrite edges; defer to a W11 "Convert to Import" one-shot with a fixture test |
| Starter blueprints | Switch new starters to `import` (+`params.kind`) in blueprintBridge; old saved blueprints still compile (legacy types remain in catalog) | — |
| `keyframe-gen` (Key Visual) | **Keep**, visible. Generate is a superset; add "Convert to Generate" later (param map: subject+extra → prompt; camera/style params → Generate "Look" section) | Template + 9 typed inputs + REFERENCE_ROLES; starters depend on it |
| `sketch-gen` | **Keep, rename title "AI rough sketch"** (type id unchanged) | Avoid two "Sketch" entries; the hand-drawn one takes the name |
| `prompt-craft` | **Keep, rename "Prompt Lab (AI)"**; its `text` output wires into Prompt `context` or Generate `prompt` | Different job (writes prompts from a script) |

## 4. Generate: save path (concrete)

1. Runner gets the image (`dataUrl`) or text from `/api/pipeline/generate` (or NB3 `/api/nb3/run`, which already writes `/generated/nb3-*`).
2. Runner POSTs `/api/pipeline/save-output` `{ data | url, kind:'image'|'text', saveTo:'project'|'folder'|'same'|'subfolder', folder?, subfolder?, nameTemplate, tokens:{project,node,v,n,model,prompt,w,h}, format, quality, projectId }`.
3. Server (`lib/files/saveOutput.ts`): `project` → `generatedDir()` + `libraryStem` + owner sidecar (`ownerSidecarName/makeOwnerRecord`, as picture.ts); `folder` → `cleanUserPath` + `isSystemPath` guard, owner-only (`canUseLocalPaths`, 403 otherwise); `same/subfolder` → dir of the first wired picture's `meta.path` (`usableOriginPath`, as Resize). Name: substitute `{project}` `{prompt}` (first 6 words, slug) then `renderName` → `uniqueName` → `wx` write (never overwrite).
4. Response `{ outputPath, fileName, folder, url? (library only), thumb }` → `addVersion({ image: url ?? thumb, meta:{ outputPath, folder, name, model, __prompt }, from })` — identical meta keys to Resize so Explorer/lineage/`allPictures.path` work unchanged.
5. Decision for the founder: default "project folder" = library + owner sidecar (what Explorer calls `<project>/Generated`). A real per-project disk folder is a separate feature (W11).
- Extraction note: `writeExclusive` is private in lib/expand/server.ts. Lane copies the ~20 lines into saveOutput.ts; a later steward pass can make expand import it (keeps Resize untouched in W10).

## 5. Custom workflows vs Workflows snapshots vs BlueprintShelf

- **Snapshots** (WorkflowMenu, `.ars-data/pipeline-*` snapshots) = whole-canvas versions → rename UI label to **"Saved versions"** to free the word.
- **Custom workflow** = a Blueprint with `custom: true`, captured from ONE group: `customWorkflow.groupToBlueprint` keeps
  members (params, not variants — no pictures/keys stored), internal edges, subgroup chain + layout + icon, and
  `exposed` = crossings from `groupPorts.crossingOf` (label + port type), so the picker can show "needs: Picture".
- **Storage**: disk route `.ars-data/workflows/<id>.json` (survives browser/profile; the `ars-blueprints` localStorage
  store only caches). Export/import JSON reuses `blueprintStore.exportBlueprint/importBlueprint`.
- **Insert**: WorkflowPicker "My workflows" + Add node "My workflows" group + wheel slice → `applyBlueprint(bp,'insert')`;
  parent extends applyBlueprint to rebuild nested `clusterParents`/layout when `bp.groups` exists (else today's flat plate).
- BlueprintShelf (home page "start a project from a blueprint") lists custom ones too, unchanged code path.

## 6. Lane split (5 lanes + parent; disjoint files)

| Lane | Role | Owns (create/edit) | Must not touch |
|---|---|---|---|
| **PARENT** (conductor) | foundations + integration | `types/pipeline.ts` (`legacy?` on def, `'3d'` type), `lib/pipeline/runners.ts` (`RunContext.inputs: {port,nodeId,nodeType,title,variant,picture?,text?,notes?}[]`), `stores/pipelineStore.ts` (early-return for import/prompt/sketch/annotate; fill `inputs`; `retypeNode`; applyBlueprint group chains), `lib/pipeline/catalog.ts` (merge builders, `legacy` flags, renames, `linkCandidates` skips legacy), `runners/index.ts`, `nodePanels/index.ts`. Lands foundations FIRST (wave 0), then merges lane proposals | lane files |
| **L1 graph-core** | dynamic port typing + display | NEW `lib/pipeline/nodePorts.ts`, `lib/pipeline/nodeDisplay.ts`; migrate call sites in `PipelineNodeCard.tsx`, `flow/EdgeLayer.tsx`, `flow/wireRefusal.ts`, `flow/LaneFrames.tsx`, `geometry.ts`, `groupCycles.ts`, `lib/pipeline/nodeSizing.ts`, `inspector/tabs.ts`, `edit/makeNode.ts`, `flow/CanvasToolbar.tsx` (hide legacy), `flow/LinkWheelOverlay.tsx`; tests `tests/lib/w10-ports.test.ts` | useCanvasInput.ts, clusterLayout.ts, nodeGroups.ts |
| **L2 import** | porter | NEW `lib/pipeline/importKinds.ts`, `lib/pipeline/nodes/importNode.ts`, `components/workshop/nodePanels/ImportNodePanel.tsx` (+ .module.css), `pages/api/import/file.ts`; tests `tests/lib/w10-import-kinds.test.ts` | ImportPictures.tsx (import its exports only), useCanvasInput.ts → write `artifacts/w10-generate/handoff-other-agent.md` (2 lines: add `'import'` to both sets; drop → `addNode('import')`) |
| **L3 authoring** | interface-smith | NEW `lib/pipeline/nodes/authorNodes.ts` (prompt, sketch, annotate), `lib/pipeline/promptVars.ts`, `lib/pipeline/runners/prompt.ts`, `nodePanels/PromptPanel.tsx`, `SketchPanel.tsx`, `AnnotatePanel.tsx` (+css) | LayerSystem.tsx, Nb3MaskPainter.tsx, components/draw/** (reuse only; proposals file for any API need) |
| **L4 generate** | provider-broker | NEW `lib/pipeline/nodes/generate.ts`, `lib/pipeline/generatePlan.ts`, `lib/pipeline/runners/generate.ts`, `lib/files/saveOutput.ts`, `pages/api/pipeline/save-output.ts`, `nodePanels/GeneratePanel.tsx` (+css); tests `w10-generate-plan.test.ts`, `w10-save-output.test.ts` (tmp dir, wx collision, system-path refusal, non-owner 403) | lib/expand/** (read only), /api/pipeline/generate.ts (read only; proposals if a field is missing) |
| **L5 workflows** | graph-engineer 2 | NEW `lib/pipeline/customWorkflow.ts`, `pages/api/workspace/workflows.ts`; edit `types/blueprint.ts` (optional fields), `stores/blueprintStore.ts`, `lib/pipeline/blueprintBridge.ts` (starters → `import`), `components/workshop/WorkflowPicker.tsx`, `flow/GroupToolbar.tsx` ("Save as workflow"), `lib/pipeline/wheelSlices.ts`, `WorkflowMenu.tsx` (label only), `BlueprintShelf.tsx` (list custom); tests `w10-custom-workflow.test.ts` (round-trip nested group + exposed ports) | nodeGroups.ts, clusterLayout.ts, groupPorts.ts (read only) |

Order: wave 0 parent (types, RunContext.inputs, early-returns, `legacy`), then L1–L5 in parallel (each lane writes
`artifacts/w10-generate/proposals-<lane>.md` for parent-owned edits — remember the disk is case-insensitive), wave 2
parent merges `retypeNode` + applyBlueprint groups, then cross-lane walk: Import picture → Annotate → Prompt → Sketch →
Generate (fetch-mocked, no paid call) → file in folder → group → Save as workflow → insert. Gates: tsc ≤ 516, vitest per lane.

## 7. Top risks

1. **Port re-typing (F1/F2)** — 14 call sites + stored `edge.type`; a missed site draws wrong colours or lets a bad wire through. Mitigate: L1 owns all sites; test that every `def.inputs/outputs` read outside nodePorts.ts is gone (grep gate); `retypeNode` prunes with undo.
2. **Junk versions on Run/Run All (F4/F5)** — new authored nodes fall into the "spec" branch unless the parent early-returns them in wave 0.
3. **Runner blindness (F6)** — without `RunContext.inputs`, Generate silently drops region notes, negatives and Import kind; the preview would not match what is sent. `generatePlan` must be the single source for both preview and run.
4. **Saving outside the library** — owner-only, system-path guard, no URL for non-library files (card shows the 640-px thumb only; reload shows nothing unless a serve route exists — Resize has the same limit). Decide the "project folder" meaning (F11) before L4 builds UI.
5. **Other agent's files (F18)** — canvas drop and the shared picker keep creating `image-import`; until the handoff lands, Add node gives `import` but drag-drop gives legacy nodes (both work, inconsistent naming).
6. **Banana 3 text→image does not exist (F14)** — offer B3 only when a picture is wired (edit with refs), or scope a new NB3 kind + estimate with provider-broker; never show a cost we cannot compute.
7. **Custom workflows per-browser (F15)** — localStorage loses them across profiles/devices and hits quota; disk route required; blueprints must never store variants (pictures, data URLs) or keys.
8. **Sketch persistence (F13)** — the editable doc lives in IndexedDB (per browser); other devices get the PNG only. Store `drawDocId`; say "editable on this browser" in the panel.
9. **Naming confusion** — two "Sketch", two "Workflows", two prompt nodes. Renames in §3/§5 are part of W10 scope, not polish.
10. **Type debt** — `'3d'` missing from the union (F17); fixing it may move the tsc count; record the before/after.
