# W10 lane `authoring` — board

Owner: authoring (illustration-tools designer). Contract: artifacts/w10-generate/CONTRACT.md.
Files I own (brief) + NEW files claimed here: `lib/pipeline/annotateRegions.ts` (pure region helpers Generate reads),
`components/workshop/nodePanels/SketchEditor.tsx` + `AuthoringPanels.module.css`.

## STABLE helper signatures (generate lane: code against these)

### `lib/pipeline/promptVars.ts` (pure, no store/catalog values)
```ts
export const LIST_RUN_CAP = 500;
export function promptVariables(text: string, negative?: string): string[];          // `{name}` in order, unique
export function parseLists(src: string): Record<string, string[]>;                      // "bg = white | marble | oak" per line
export function formatLists(lists: Record<string, string[]>): string;
export function portVariables(text: string, negative: string, lists: Record<string, string[]>): string[]; // = params.variables (no list names)
export function listCombos(lists: Record<string, string[]>, only?: string[], cap?: number): Record<string, string>[]; // cartesian; first list varies slowest; [{}] when none
export function comboCount(lists: Record<string, string[]>, only?: string[]): number;   // product (1 when none)
export function fillTemplate(text: string, values: Record<string, string>): { text: string; missing: string[] }; // unknown {x} stays literal + listed
export interface PromptPayload { text: string; negative: string; lists: Record<string, string[]>; variables: string[] }
export function promptPayload(node: PipelineNode, variant?: NodeVariant): PromptPayload; // reads the front/working version, falls back to params
export function wiredPromptVars(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]): { values: Record<string, string>; context: string[] };
export interface PromptRun { text: string; negative: string; values: Record<string, string>; missing: string[] }
export function expandPrompt(payload: PromptPayload, wired?: { values: Record<string,string>; context: string[] }, opts?: { cap?: number }): PromptRun[]; // one per list combo
export function usedListNames(payload: PromptPayload): string[];                        // lists referenced in text/negative (only these multiply)
```
Generate usage: for each RunInput with `source.type === 'prompt'`: `expandPrompt(promptPayload(source, variant), wiredPromptVars(source, nodes, edges))`.
`wiredPromptVars` needs the graph (`var:<name>` wires go INTO the Prompt node, RunContext only carries the wires into
Generate). Without the graph, pass `undefined`: unfilled `{name}` stay literal and are reported in `missing`.
Name-template tokens: each `PromptRun.values` has the list values (`{bg}` → "marble").

### `lib/pipeline/annotateRegions.ts` (pure except `paintRegionMask`, which takes a ctx)
```ts
export interface RegionNote { id: string; n: number; kind: 'change'|'keep'|'move'; strength: number; shape: 'box'|'lasso'|'brush';
  instruction: string; box: {x,y,w,h}; target?: {x,y,w,h}; points?: {x,y}[]; brushSize?: number }
export function regionNotes(variant?: NodeVariant): RegionNote[];          // mask layers with `region`, sorted by n
export function regionDirectives(variant?: NodeVariant): string;            // "Region 1 (box, left 10–40 %, top …): crying. Strength 80 %. …" + "Keep everything outside the regions unchanged."
export function paintRegionMask(ctx, notes: RegionNote[], w: number, h: number, opts?: { kinds?: RegionNote['kind'][] }): number; // white = editable (box/lasso/brush, keep = black on top)
export function makeRegionLayer(input: {...}): AssetLayer;                  // AssetLayer kind 'mask' + region (maskMode exclude for keep)
export function renumberRegions(layers: AssetLayer[]): AssetLayer[];
```
Each region layer ALSO keeps x/y/w/h (bbox) + `maskMode` (keep → exclude) so the existing `layerDirectives` /
`paintMaskLayers` / LayerOverlay keep working unchanged.

## Payloads (as contract)
- Prompt: ONE working version, `text` = main text, `meta.negative`, `meta.lists`; params mirror (`text`, `negative`,
  `lists`, `variables` via retypeNode). Improve-with-AI accept → NEW version with `meta.from`.
- Sketch: `variant.image` = strokes file `/generated/imp-…webp` (transparent, via POST /api/import/picture, which
  always writes WebP-with-alpha — no PNG route exists; still a FILE, never a data URL), `meta.ports.composite` =
  composite file, `meta.drawDocId`, `meta.role` (guide|ink), `meta.width/height`.
- Annotate: `variant.image` = source picture URL, `meta.from` lineage, regions = `variant.layers` (mask + region).

## Card faces (registry slots, no core edit)
- Annotate `Card`: numbered pins in PICTURE coordinates (measures the preview img + object-fit) + one-line list.
- Sketch `Card`: role badge "Pose / layout guide" / "Ink — kept". Prompt `registerCardNote`: "3 runs · bg × 3" or
  "{subject} empty".

## Status 20:25
- [x] promptVars + annotateRegions + runners/prompt + 3 panels + SketchEditor · tests/lib/w10-authoring.test.ts 24 green
  · tsc 422 total (the +1 is tests/lib/w10-generate.test.ts:236, lane generate), 0 in authoring files
- [x] browser walk (24 screenshots, artifacts/w10-generate/authoring/) · DONE 20:45 — see authoring-HANDOFF.md
- Added since: `pinAt(note)` in annotateRegions.ts (pin anchor: box corner / lasso top / brush start).
- Final: vitest 91 files / 1510 green (+2 tests after: w10-authoring 26 green), tsc 421, 0 in authoring files.
