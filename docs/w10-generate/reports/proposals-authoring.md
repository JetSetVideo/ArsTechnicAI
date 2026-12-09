# W10 lane `authoring` — proposals for core / other lanes (nothing below was edited by authoring)

1. **Generate needs the graph to fill Prompt `{variables}`** (lane generate / core). `var:<name>` wires go INTO the
   Prompt node; `RunContext.inputs` only carries wires into Generate. Either the Generate runner/panel calls
   `wiredPromptVars(source, nodes, edges)` with store state, or core adds `RunContext.graph?: { nodes, edges }`
   (one line where the store builds the context). Without it, unfilled `{name}` stay literal and `PromptRun.missing`
   lists them (so the readiness strip can block).
2. **Portrait pictures make tiny Annotate / Sketch cards** (core, `lib/pipeline/nodeSizing.ts`). The card preview is
   ~220×80 px; a 9:16 panel shows at ~45×80 even with the authoring card face (contain, pins aligned). Suggest the
   default height of `annotate` / `sketch` follow the front version's aspect (`meta.width/height`), capped.
3. **PNG upload option** (owner of `pages/api/import/picture.ts`). The route always re-encodes to WebP q92 (alpha
   kept). Sketch files are therefore `/generated/imp-…-sketch.webp` (transparent, a FILE, never a data URL). If a PNG
   is required by a model, add `x-ars-format: png` (lossless) — the Sketch upload already sends a `.png` name.
4. **Default card overlay for mask layers** (core, `LayerOverlay` in LayerSystem.tsx) draws mask boxes in BOX
   coordinates on a `cover`-cropped preview (Malik's "overlay spills"). Authoring's `Card` faces cover it for
   annotate/sketch; other picture nodes with mask layers still show the misaligned boxes.
