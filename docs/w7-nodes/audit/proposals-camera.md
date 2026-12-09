# proposals-camera — parent-owned changes the Camera Angle node would like (lane camera)

C-1 · types/pipeline.ts — execution + widget + family (PROPOSALS-dp §0.1)
  anchor: `  | 'manual';           // Pure authored data (profiles, notes, settings)`
  replace: `  | 'manual'            // Pure authored data (profiles, notes, settings)\n  | 'nb3';              // Nano Banana 3 Interactions op (registered runner)`
  then lib/pipeline/nodes/cameraAngle.ts switches `execution: 'banana-image-edit'` → `'nb3'` (lane camera, 1 line).
  Why: card/inspector say "Generate with Nano Banana 2" / "powered by your Nano Banana 2 key" for an NB3 node.

C-2 · components/workshop/NodeInspector.tsx footer Run button (~line 897 `) : !importNode && (`)
  Today a camera-angle node shows TWO run buttons: the panel's "Generate 3 angles · ≈ $0.26" and the footer
  "Regenerate (stacks a new alternative)" with no cost. Proposal: `) : !importNode && !customPanel?.replaceForm && (`
  (panels with replaceForm own their run button), or add `runLabel?: (node) => string` to NodePanelEntry.

C-3 · stores/pipelineStore.ts — `angles` output (image-set) = every version with `meta.cameraRun === <last run id>`
  (runner already stamps `meta.cameraRun`, `meta.angleIndex`, `meta.angleCount`). Then add to the node def:
  `outputs: [{ id: 'image', … }, { id: 'angles', label: 'All angles', type: 'image-set' }]` (lane camera).
  Not added now: without store support the port would emit only the active picture.

C-4 · lib/pipeline/runners.ts RunContext — `warn(msg)` so a stopped run can say "Stopped after 2 of 5 angles"
  on a 'done' node (same need as proposals-resize R-2).

C-5 · Stop: the panel's Stop calls `requestExpandStop(node.id)` (lib/expand/client.ts) because RunContext.stopped()
  reads that flag. A neutral `requestRunStop(nodeId)` exported from lib/pipeline/runners.ts would decouple it.
