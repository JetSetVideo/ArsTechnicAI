# Board — lane generate
- [x] generatePlan (pure) · outputName · saveOutput + /api/pipeline/save-output
- [x] runner (ownsBatch, approval-based spend guard) · GeneratePanel (+ card note) · W9 "Uses 1 of N" (card + panel)
- [x] tests w10-generate (25) + w10-generate-save (9); full vitest 91/1510; tsc 421
- [x] walk (fake generate route, 418 elsewhere): 01–09 screenshots, files landed with names, sandbox + files deleted
- Helper signatures for other lanes: `generatePlan(node, RunInput[], {project, hasKey})`, `runInputsFromGraph(id, nodes, edges)`,
  `pictureUse(id, nodes, edges, port)`, `registerCardNote(type, C)` (nodePanels/registry), `renderOutputStem(tpl, tokens)`.
See generate-HANDOFF.md.
