# PROPOSALS — graph (data / node-graph engineer) · Wave A

Evidence: `artifacts/w7-nodes/board-graph.md` (F-graph-n), `artifacts/w7-nodes/PORT_MATRIX.md` (generated from catalog.ts by
`~/.hermes/cache/scratch/w7graph_matrix.ts`), screenshots `artifacts/w7-nodes/graph/*.png`. All OBSERVED in code at HEAD 07a3280;
U3 also OBSERVED in the browser (graph/01, graph/02). No generation was run.

## Ranked proposals

| # | Proposal | U | Files likely touched | Effort | Evidence |
|---|----------|---|----------------------|--------|----------|
| P-graph-1 | **Linked assets both ways**: pure `linkedAssets(nodeId, nodes, edges)` → `{madeFrom[], usedBy[], versionOf?, versions[]}` from (1) `variant.meta.from[]`, (2) edges in BOTH directions, (3) `parentVariantId` in-node. Inspector renders "Made from" and "Used by" groups, every row clickable (select + `view.revealNode`, and selects the exact variant when known). Info › "Derived from" becomes a link + "Versions made from this" | U3 | new lib/pipeline/lineage.ts (+ tests/pipeline/lineage.test.ts), components/workshop/NodeInspector.tsx:284-298 + 643-740, components/workshop/LayerSystem.tsx:528 | M | F-graph-5, F-graph-7, F-graph-10, graph/01-02 |
| P-graph-2 | **Stamp lineage at run time**: every cross-node producer writes `meta.from = [{nodeId, variantId, port}]` for the upstream variants actually used — Expand (per job; the wired variant), banana generators/edits (inEdges loop), NB3/Retouch keep `parentVariantId` and add `meta.from` when the base came over a wire; new dp nodes (Light Room, Camera Angle, NB3 nodes) use the same shape | U3 | stores/pipelineStore.ts (expand branch ~1848-1902, runNode ~1936-2014, nb3Run ~1345), types/pipeline.ts (doc the meta key) | S | F-graph-6 |
| P-graph-3 | **Storyboard Frames `refs: image-set, multi, optional`** (one port accepts every image producer through the existing image→image-set coercion) — closes the largest hole in the matrix (5 image producers ✗ → ✓); same `ref:image` on Location Plates and Prop Design | U10 | lib/pipeline/catalog.ts (storyboard-frame, location-plate-gen, prop-design inputs), tests/pipeline/catalog*.test.ts | S | F-graph-1, PORT_MATRIX §5, F-director-1 |
| P-graph-4 | **One output saver + one naming scheme**: `lib/pipeline/outputs.ts` `planOutput()/saveOutput({source, nodeTitle, version, w, h, ext, quality, template, saveTo, subfolder})` used by Resize/Expand, NB3, Retouch, banana image nodes (today: data URL only, no file). Tokens `{name} {node} {v} {w} {h} {ratio} {q} {date} {time} {model} {n}`; default `{name}_{node}_v{v}_{w}x{h}`; `renderName` stays pure so the inspector shows a live preview; never overwrite (`wx` + `_2`) | U1 | new lib/pipeline/outputs.ts (+test), lib/expand/geometry.ts (renderName tokens), lib/expand/server.ts (outputFolder → planOutput), lib/nb3/server.ts:47, pages/api/pipeline/generate.ts (optional save) | M | F-graph-8, F-photo-4 |
| P-graph-5 | **Source path travels with the wire** so "Same folder / Sub-folder" work for wired pictures: import variants send `{path: public/generated/imp-…}` (or the original file path kept in `meta.sourcePath`) instead of a data URL; inspector shows "Saving to: <resolved folder>/<preview name>" from a `dryRun` plan; when no path exists the option is disabled with the reason | U1 | stores/pipelineStore.ts:1849-1875, lib/expand/server.ts:141-146, components/workshop/expand/ExpandFields.tsx | S | F-graph-9 |
| P-graph-6 | **Picture tabs only on picture nodes**: replace the `isTextOnlyNode` negation with `hasPictureOutput(def)`; 16 node types lose Retouch/Banana 3/Layers (audio, assembly, delivery, video, world manual forms) → also un-clips Info/⋯ on those nodes | new (helps U11) | lib/pipeline/scriptComposition.ts:233 (or new nodeKinds.ts), components/workshop/NodeInspector.tsx:254-260,372-400, NodeDeck | S | F-graph-11, graph/30-31, F-director-8, F-ux-12 |
| P-graph-7 | **Wired text must reach the prompt**: `buildPrompt` appends `"<Port label>: <text>"` for every wired port not referenced by `{__input_<port>}` (23 ports today, incl. music-gen.script, sfx-gen.shotlist, subtitle-gen.timeline); PORT_MATRIX §7 becomes a regression test (`every wired AI text port reaches the prompt`) | new (=P-director F-3) | lib/pipeline/catalog.ts buildPrompt :1232, tests/pipeline/buildPrompt.test.ts | S | PORT_MATRIX §7, F-director-3 |
| P-graph-8 | **Finishing chain types**: Sequence reads its wired `clips` in order (strip = fallback, `clips` optional), gains `subtitles:subtitle*` + `overlays:overlay*`; split `data` into `scenes`, `motion-spec`, `overlay`; Transcode accepts `timeline` directly (format optional); Animate Image gains optional `motion: motion-spec|text`; Animatic `frames` accepts video too | new | catalog.ts (sequence, overlay-text, script-breakdown, motion-direction, transcode, image-to-video, animatic, portsCompatible), pipelineStore.ts:1769-1795, blueprint fixtures | M | F-graph-2/3/4/13, PORT_MATRIX §5/§5b |
| P-graph-9 | **Collapse duplicate node types** (keep type ids as aliases for saved projects): Upscale → NB3 upscale; AI Edit = NB3 Edit with optional mask, Retouch ops as presets; Thumbnail → Key Visual preset "Thumbnail" (+headline); Polish Dialogue → Write Script mode "refine"; Import References + Import Image → one Import Pictures node whose output is image-set when >1 picture | new (feeds U4 menu size) | catalog.ts (`aliasOf` map + migration in pipelineStore load), Add-node menu + wheel lists | M/L | F-graph-14, F-dp-4, F-photo-10 |
| P-graph-10 | **Audio/assembly/delivery honesty pass**: rename Dialogue/VO, Music, SFX to "VO script / Music brief / SFX cue list" (subtitle no longer "Realistic speech synthesis"), drop dead `pitch`; Transcode CRF/Bitrate get `visibleWhen`; nodes that only snapshot params say "spec" on the card ("No media is rendered yet") | new | catalog.ts (titles/subtitles/visibleWhen), PipelineNodeCard empty-state text | S | F-graph-12, F-graph-15, graph/10-23 |
| P-graph-11 | **Move Linked assets out of the Layers tab** (it sits under the layer stack, below the fold): a compact "Links" strip at the top of Params/Pictures (`↑ 1 made from · ↓ 2 used by`) expanding to the P-graph-1 list | U3 | NodeInspector.tsx | S | F-graph-10 |
| P-graph-12 | **Wire-time feedback for coercions**: wires that rely on image-set→image (which picture?) or text→script render dashed and the tooltip names the coercion; incompatible drop says why (pairs with F-critic-1) | new | components/workshop/flow/* wire rendering, catalog.ts export `coercionOf(from,to)` | S | PORT_MATRIX §5b |

---

## P-graph-1 / P-graph-2 · lineage contract (U3)

```ts
// lib/pipeline/lineage.ts  (pure, no store import)
export interface LineageRef { nodeId: string; variantId?: string; port?: string; via: 'meta' | 'edge' | 'version' }
export interface LinkedAssets {
  madeFrom: LineageRef[];   // meta.from of the ACTIVE variant ∪ incoming edges (dedup by nodeId+port; meta wins)
  usedBy:   LineageRef[];   // outgoing edges ∪ any variant anywhere whose meta.from points at this node
  versionOf?: LineageRef;   // parentVariantId inside the same node
  versions: LineageRef[];   // variants in this node whose parentVariantId === active variant id
}
export function linkedAssets(nodeId: string, nodes: PipelineNode[], edges: PipelineEdge[], variantId?: string): LinkedAssets
```
Acceptance (U3): Import Image wired into Resize and AI Edit → Import's inspector lists both under "Used by"; after a Resize run,
deleting the wire still shows "Made from Import Image v1" on the Resize output; a Retouch version shows "Version of v1" and v1
shows "Versions made from this: v2"; every row selects the node (and variant) and reveals it on canvas. Unit tests: edges both
ways, meta-only after wire removal, cycle-safe (A→B→A), evicted parent (24-cap) shows "removed version" instead of a raw id.

## P-graph-4 / P-graph-5 · save + naming (U1 data side)

Today (code): 4 schemes — `imp-<sha>-<slug>.webp` (import), `{name}_expanded_{w}x{h}` beside source or library (Expand),
`nb3-<sha>-<kind>-<i>` (NB3), no file at all for banana nodes (data URL in the draft JSON; label `v<n>`). Saving beside the
source only works when Source paths are typed; a wired picture always lands in `public/generated` regardless of "Save to".
Proposed single rule: Save to = Library (default) | Same folder as source (enabled when the source has a path) | Sub-folder |
Choose folder… (owner only, existing `isSystemPath` guard); name template default `{name}_{node}_v{v}_{w}x{h}` (e.g.
`Portrait_Louis_Robert_Pelletier_resize_v3_1536x2048.png`); preview line under the field from the same `renderName`; the
variant label = file stem (no more `· flattened · draft` chains; the chain lives in lineage).

## Votes
(in board-graph.md `## Votes`)


---

# Wave B · lane graph — parent-owned edits for D12/D13 (exact anchor → replacement)

(Appended here: `proposals-graph.md` and `PROPOSALS-graph.md` are the SAME file on the case-insensitive Mac disk.)
All helpers below already exist in lane-owned files (`lib/pipeline/catalog.ts`, `lib/pipeline/bananaModels.ts`) and are
unit-tested (`tests/lib/w7-graph-catalog.test.ts`). The route already accepts `imageSize` and maps old ratios server-side
(`tests/api/pipeline-generate-w7.test.ts`), so the edits can be applied in any order.

## G1 · types/pipeline.ts — request/response carry imageSize
Anchor:
```ts
  aspectRatio?: string;
  model?: string;
  temperature?: number;
  apiKey: string;
}
```
Replacement:
```ts
  aspectRatio?: string;
  /** W7 D13: Gemini output quality '1K' | '2K' | '4K' (imageConfig.imageSize). */
  imageSize?: string;
  model?: string;
  temperature?: number;
  apiKey: string;
}
```
Anchor:
```ts
export interface BananaResponse {
  text?: string;
  dataUrl?: string;
  model?: string;
```
Replacement:
```ts
export interface BananaResponse {
  text?: string;
  dataUrl?: string;
  model?: string;
  /** What the route actually sent (absent when the model refused it). */
  imageSize?: string;
  aspectRatio?: string;
```

## G2 · stores/pipelineStore.ts — import the helpers
Anchor (import from '@/lib/pipeline/catalog', line ~14):
```ts
  PIPELINE_NODE_DEFS, STAGES, STAGE_ORDER, defaultParams, buildPrompt, portsCompatible,
```
Replacement:
```ts
  PIPELINE_NODE_DEFS, STAGES, STAGE_ORDER, defaultParams, buildPrompt, portsCompatible,
  describeReferencePictures, migrateLegacyParams, normalizeAspectRatio,
```

## G3 · stores/pipelineStore.ts — old saved ratios load as a real value (D12)
Anchor:
```ts
function normalizeLoadedNode(node: PipelineNode): PipelineNode {
  const safe = Array.isArray(node.variants) ? node : { ...node, variants: [] };
  return withoutRetiredModelError(safe);
}
```
Replacement:
```ts
function normalizeLoadedNode(node: PipelineNode): PipelineNode {
  const safe = Array.isArray(node.variants) ? node : { ...node, variants: [] };
  // W7 D12: '2.39:1' (no longer offered — Gemini refuses it) → '21:9'; same object when nothing changes.
  const params = migrateLegacyParams(safe.type, safe.params ?? {});
  return withoutRetiredModelError(params === safe.params ? safe : { ...safe, params });
}
```

## G4 · stores/pipelineStore.ts runNode — labelled references (P-director-1)
Anchor (inEdges loop):
```ts
          const lineage: { nodeId: string; variantId: string; port: string }[] = [];
```
Replacement:
```ts
          const lineage: { nodeId: string; variantId: string; port: string }[] = [];
          const pictureRefs: { title: string; portLabel?: string; sourceType?: string }[] = [];
```
Anchor:
```ts
            const picture = await pictureForGenerator(v);
            if (picture) upstreamImages.push(picture);
```
Replacement:
```ts
            const picture = await pictureForGenerator(v);
            if (picture) {
              upstreamImages.push(picture);
              pictureRefs.push({
                title: v?.label && v.label !== src.title ? `${src.title} — ${v.label}` : src.title,
                portLabel: def.inputs.find((p) => p.id === e.toPort)?.label,
                sourceType: src.type,
              });
            }
```
Anchor:
```ts
          if ((def.execution === 'banana-image-edit' || def.execution === 'banana-image') && maskDirectives.length > 0) {
```
Replacement (insert BEFORE the anchor, keep the anchor line):
```ts
          if (def.execution === 'banana-image' && pictureRefs.length > 0) {
            // Same order and cap as `images` below, so "1)" names the first attached picture.
            const line = describeReferencePictures(pictureRefs.slice(0, 6));
            if (line) prompt = `${line} ${prompt}`.trim();
          }
          if ((def.execution === 'banana-image-edit' || def.execution === 'banana-image') && maskDirectives.length > 0) {
```

## G5 · stores/pipelineStore.ts runNode — send imageSize + a valid ratio (D12/D13)
Anchor:
```ts
              aspectRatio: typeof node.params.aspectRatio === 'string' ? node.params.aspectRatio : undefined,
```
Replacement:
```ts
              aspectRatio: normalizeAspectRatio(node.params.aspectRatio),
              imageSize: kind !== 'text' && typeof node.params.imageSize === 'string' ? node.params.imageSize : undefined,
```
Optional (records the real quality on the version), in the `addVariant` call just below:
`meta: { model: result.model, ...(lineage.length ? { from: lineage } : {}) },` →
`meta: { model: result.model, ...(result.imageSize ? { imageSize: result.imageSize } : {}), ...(lineage.length ? { from: lineage } : {}) },`

## Note for lane `inspector` (not graph-owned)
`components/workshop/LayerSystem.tsx:560` renders `ASPECT_RATIOS` for the LOCAL Reframe transform. The list is now the 10
Gemini ratios (2.39:1 removed; 2:3, 3:4 and 5:4 added). A local crop can still do 2.39:1 exactly, so if you want it, add
`['2.39:1', '2.39:1 — Anamorphic (local crop)']` to that select only.
