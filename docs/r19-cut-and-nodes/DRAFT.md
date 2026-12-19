# R19 — every node clean on the canvas + a Cut node (decoded ask, 2026-12-19)

User: "keep improving following the md files and the previous improvements made for all the other nodes. The nodes must be optimised for the
UI to stay clean and manually relevant while the parameter panel on the right does the more precise features. One node needed: cut an
image into multiple pieces using the borders to precisely cut with straight lines, or with free-hand forms, circles or squares, to get one
or more new images with only the chosen part (or excluding it). Use the swarm to improve this prompt, its vocabulary, the possible
interactions, check they don't overlap with other nodes that could simply be used instead. The concept: go step by step connecting nodes
to obtain processes that can eventually be applied to one image or more."
Baseline: 360eed5 (pushed). Process as R15–R18: decode → swarm (vocabulary/overlap, node audit, map) → SPEC → lanes → judges → fix → walk.

## Part A — every node follows the established node language (R15–R18)
- **NA-1** Card = the runnable sentence (NODE-SENTENCE.md): words open their fields; facts line as subtitle; no price and no card Run on
  paid cards (toolbar runs and prices); model chip where a model is used; fold icon; fit to picture; results strip on picture outputs;
  "Can't show it here" states; plain failure sentence; family colours + port shapes; hollow/filled ports; Versions tab.
- **NA-2** Panel = precise controls: sections in the order "what will be made → inputs → settings → output → results", folds remembered per
  type, no duplicate run buttons, Output block shared with Generate/Resize.
- **NA-3** Money rules everywhere: honest toolbar price per node, made ledger (no re-pay), save preflight, approval covers the click.
- **NA-4** Audit every node type in the catalog against NA-1..3 and rank the gaps (value / cost / risk); fix the top set this round.

## Part B — the Cut node (working name; the swarm proposes the vocabulary)
- **CT-1 Shapes:** straight lines (split along a line from border to border — e.g. a grid or a single cut), free-hand shapes (lasso /
  polygon), circles/ellipses, rectangles/squares. Snap to the picture borders and to other cuts for precision; numeric entry in the panel.
- **CT-2 Keep or remove:** each shape either keeps its inside (new picture = only that part) or removes it (the picture without that
  part — transparent or filled). Several shapes → several pictures (one per piece) or one combined picture.
- **CT-3 Outputs:** pieces as separate pictures (a set — wires on to the next node, e.g. Resize, Generate as Reference, Film), optional
  transparent background (PNG), trimmed to the piece or kept at full canvas size (for re-assembly).
- **CT-4 Step-by-step processes:** the Cut node is one step; applied to an Import of N pictures it cuts each the same way (relative shapes),
  or per picture when shapes are drawn on one picture only — the swarm decides the clearest rule.
- **CT-5 Free and local:** cutting is pixel work (sharp), no model, $0. AI-assisted selection (subject, "cut the car") is an option only
  if it reuses an existing node (NB3 cutout / perceive) instead of duplicating it.
- **CT-6 No overlap:** check against Resize (Fit/Zoom crops), Annotate (regions/masks), NB3 layer split / cutout / mask painter, the Edit
  family (12 tools), Drawing Studio selection — reuse their engines; say what each node is for in one line so users pick the right one.
