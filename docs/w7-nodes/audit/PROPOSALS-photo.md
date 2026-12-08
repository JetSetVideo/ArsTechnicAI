# PROPOSALS — photo (photographer & retoucher) · Wave A

Evidence lives in `artifacts/w7-nodes/board-photo.md` (F-photo-n) and `artifacts/w7-nodes/photo/*.png`.
Note for the parent: the real type id is **`image-expand`** (catalog.ts:739), not `expand-image` as BRIEF §2 says. Keep `image-expand`.

## Ranked proposals

| # | Proposal | U | Files likely touched | Effort | Evidence |
|---|----------|---|----------------------|--------|----------|
| P-photo-1 | **Resize node** (rename of Expand Image): separate SHAPE (ratio/anchor/extend) from OUTPUT SIZE (long edge 1K/2K/4K/8K / source / exact px); canvas is built at output size and the original is upscaled into it — never shrunk to "make room" | U1 | lib/expand/geometry.ts (resolveCanvas, placement), lib/expand/server.ts (planExpand, runExpand), lib/pipeline/catalog.ts (`image-expand` title/params), components/workshop/expand/ExpandFields.tsx, tests/expand/* | L | F-photo-1, F-photo-5, photo/07, photo/01 |
| P-photo-2 | **Default fill mode "Extend the subject"** + framing target (bust / half body / ¾ / full body) + optional subject description; exact prompt below | U6 | lib/expand/prompt.ts (EXPAND_FILL_MODES, buildExpandPrompt), catalog.ts (fillMode default, new `framing`, `subjectNote`), tests/expand/prompt.test.ts | S | F-photo-2, photo/01 |
| P-photo-3 | **Resize output block**: Save to (Library / Same folder / Sub-folder / Choose folder…), file-name template with `{v}` + live preview UNDER the field, format + quality slider; source path travels with the wire so "Same folder" works | U1 | catalog.ts, ExpandFields.tsx, server.ts outputFolder, stores/pipelineStore.ts (send import path, F-graph-9), lib/pipeline/outputs.ts (shared with @graph F-graph-8) | M | F-photo-4, F-graph-8/9, photo/10 |
| P-photo-4 | **One "Add layer"** in the layer panel: header button stays; empty state = text only | U2 | components/workshop/LayerTree.tsx:818-822 (+ its test) | S | F-photo-3, photo/03 (two buttons at y=830 and y=913) |
| P-photo-5 | **Output quality on every image generator**: `imageSize` 1K/2K/4K (+ model) passed to Gemini; aspect list = the 10 ratios Gemini really supports (add 2:3, 3:4, 5:4; 2.39:1 → 21:9 + crop); remove dead "Detail level" | new | pages/api/pipeline/generate.ts (imageConfig.imageSize), lib/pipeline/catalog.ts (ASPECT_RATIOS, shared `outputSizeParam`), stores/pipelineStore.ts (runNode body) | M | F-photo-12, F-photo-13 |
| P-photo-6 | **Upscale node = NB3 upscale** (target 2K/4K/8K + cost estimate, factor→tier map for old projects); AI Edit drops "Extend / outpaint" (→ Resize) | new (agrees F-dp-4) | catalog.ts (upscale, image-edit), stores/pipelineStore.ts (execution route), lib/nb3/* reuse | M | F-photo-10, photo/14 |
| P-photo-7 | **Color Grade runs locally** (sharp: exposure, contrast, saturation, WB temp/tint, split-tone, grain, vignette, optional .cube LUT) — free, deterministic, no content drift, full resolution; "AI look" stays as an optional mode | new | catalog.ts (color-grade execution `local`), new lib/grade/*.ts + api route, tests | M | F-photo-14 |
| P-photo-8 | **Inspector previews capped** (≤200 px tall, contain) on Retouch / Banana 3 / Layers so forms and Run are above the fold | new (agrees F-dp-7) | components/workshop/NodeInspector.tsx (.insPreview), LayerTree overlay preview css | S | F-photo-8, photo/03, photo/13 |
| P-photo-9 | **Inspector tab row fits**: Info and ⋯ are clipped on every generated image node; and Delete-node moves away from Close | new (@ux) | NodeInspector.tsx:360-414 + css | S | F-photo-6, F-photo-7, photo/04 |
| P-photo-10 | **Retouch tab on Import Image** (photographer's #1 case) — subsumed by P-ux-4 / P-graph-6 `hasPicture` rule (critic -1 partial accepted) | new (agrees F-dp-11) | NodeInspector.tsx:258,375 | S | F-photo-9 |
| P-photo-11 | Prop Design: background option (seamless white / neutral grey / transparent cut-out) + aspect ratio + `ref:image` input (real prop photo); Location Plates: `ref:image` input (scout photo, agrees director W17); Character Sheet: background choice | new | catalog.ts (prop-design, location-plate-gen, character-sheet-gen) | S | F-photo-15, director W17 |

---

## P-photo-1 · Resize node — exact spec (U1)

Title **Resize**, subtitle "Reframe, extend and set output size · saves a new version". Type id stays `image-expand`; tags keep
`expand outpaint uncrop` so search for "Expand" still finds it. Old projects: missing new params → defaults that reproduce the old
behaviour (`outputSize: 'source'`, `anchor` derived from `placement`).

Inspector sections, top to bottom (the user decides shape → size → content → where):

1. **Source** (unchanged): wired picture or paths/folders.
2. **Shape**
   - `ratio`: Keep original · 1:1 · 4:5 · 3:4 · 2:3 · 9:16 · 5:4 · 4:3 · 3:2 · 16:9 · 21:9 · 2.39:1 · Custom W:H.
   - `fit`: **Extend** (add new picture around — default) · **Crop** (cut to the shape, no AI, free) · **Fit** (letterbox with a colour).
   - `anchor` (Extend/Crop): 9-point grid; default **auto** = top-centre when the source is taller than wide AND the new space is
     below (portrait → body), centre otherwise. Shows "New space: bottom 58 % · sides 6 %".
   - `extend` (optional, Extend only): per side % (top/right/bottom/left) for "add 40 % below" without picking a ratio.
   - The placement editor stays, but the original's scale is **locked to 100 % of its upscaled size** unless the user unlocks it;
     scaling it below the output's native size shows an amber line "Your picture is shrunk to 38 % — it will lose detail".
3. **Output size** (new, the user's "quality")
   - `outputSize`: **Source pixels** · **1K** (1024 long edge) · **2K** (2048, default) · **4K** (4096) · **8K** (8192, NB3 only) · Exact W×H.
   - The canvas = ratio × long edge. The original is scaled UP to its place in that canvas.
   - `originalPixels`: **Re-detail** (default when enlargement > 1.5×: the model redraws the original area too, sharper, likeness
     guarded by the prompt; `keepOriginal=false`) · **Keep exact** (paste back the original, Lanczos-enlarged, soft) ·
     **Upscale first** (NB3 upscale pass to the tier, then outpaint; shows the extra estimate).
   - Plan line: "**1536 × 2048** px (2K, 3:4) · your picture 156 × 210 → enlarged 7.3× · model frame 3:4 · 2K · ≈ $0.13".
   - Model resolution is derived (tier = output size); the separate `resolution` select disappears (keep the param for old projects).
4. **Content** (fill mode — P-photo-2) + prompt, lighting, style, avoid.
5. **Model**: model, creativity, seed, alternatives.
6. **Save** (P-photo-3).

One resize path (agrees P-critic-9): `fit: Crop | Fit` reuse the free `lib/pipeline/layers.ts` transform behind Info › Format
& Size; Info › Format & Size becomes "Resize this version…" (spawns a wired Resize node prefilled with the current aspect).
Only `fit: Extend` calls the model. Ratio list is one shared const (Create Project 2.35:1 vs nodes 2.39:1 today).

Acceptance: 156×210 head portrait, ratio 3:4, Output 2K, anchor auto → plan reads `1536 × 2048`, anchor top-centre, new space
bottom; output file is 1536×2048 (mocked model in tests), the face occupies the top ≈45 %, not a 60 px stamp.

Pure-geometry change list (geometry.ts): `resolveCanvas(src, shape, outputSize)` returns canvas at the tier;
`placementRect` uses `baseScale = fitScale(canvasAreaForOriginal, src)` (scale UP allowed) instead of `min(1, …)`;
`anchorPlacement(anchor, canvas, rect)`; `autoImageSize` becomes `tierFor(outputSize)`. `fitModelOutput` already resizes the
model frame to canvas size → with the canvas at 2K nothing is thrown away any more.

## P-photo-2 · U6 — prompt wording that makes Nano Banana continue a cropped subject

Why the current text fails: every fill sentence describes background ("ground, walls, sky … backdrop, nothing new drawing
attention"), and the fixed lines say "Do not change, move, recrop, rescale…" — nothing says the person must continue past the cut,
so the model treats the grey as backdrop and paints mottle (photo/01). The tiny scaled-down original made it worse.

New `EXPAND_FILL_MODES[0]` (default) — `subject` · label "Extend the subject (person, animal, object continues)":

```
The original is a crop of a larger photograph. Anything its edges cut through — a person's neck, shoulders, chest, arms,
hands, clothing, hair, or an object — must continue naturally into the new area as the same subject: same identity, same
clothing (cut, fabric, colour, pattern, collar, tie, buttons), same pose and body proportions implied by the head and
shoulders, lit by the same light. {FRAMING} Only after the subject is complete, continue the background behind it exactly as it
looks around the original (same tone, gradient, texture and blur).
```

`{FRAMING}` from the new `framing` param (default `auto`):
- `auto` → "Show as much of the body as the new canvas allows, cut naturally by the frame edge."
- `bust` → "Frame it as a head-and-shoulders portrait: continue down to mid-chest."
- `half` → "Frame it as a half-length portrait: continue the torso and arms down to the waist."
- `three-quarter` → "Frame it as a three-quarter portrait: continue the body down to the knees."
- `full` → "Frame it as a full-length portrait: continue the body to the feet, standing on a floor that matches the light."

Optional `subjectNote` (text, "What the subject is wearing / doing", e.g. "man in a dark wool suit, white shirt, purple tie,
hand-coloured 1910s studio print"): appended as `The subject: {subjectNote}.` — naming the clothes is the single biggest
fidelity gain for continuation.

Changes to the fixed lines in `buildExpandPrompt` (all modes):
- Line 1: "Outpaint this photograph." → keep, add the anchor: "The original sits at the {top centre} of a larger canvas; the
  flat mid-grey (#808080) areas {below and on both sides} are empty canvas to fill, not part of the scene."
- Replace "Do not change, move, recrop, rescale or restyle the existing picture." with "Keep the original area's content,
  position and scale; you may only re-detail it when asked." (when `originalPixels = re-detail`: "Redraw the original area at
  full sharpness without changing the face, expression or likeness.")
- Add for photos: "It must read as one continuous photograph from one camera: same lens and perspective, same photographic
  process (film grain, softness, hand-colouring, print tone)."
- Keep "No borders, frames, seams, grey patches, text, logos or watermarks." and add "no second person, no duplicated head".

Background-only modes stay (`continue` renamed "Background only — continue the scene", `environment`, `backdrop`, `landscape`,
`architecture`, `pattern`, `creative`). Migration: params store the default (`fillMode: 'continue'` is in the user's draft though
they never picked it), so old `continue` maps to `subject` — `subject` also continues the background once the subject is done,
so it is a superset; the background-only behaviour is a new explicit value `background`.

Acceptance (vitest, no network): `buildExpandPrompt({fillMode:'subject', framing:'half', coverage:{pads:{bottom:800,…}}})`
contains "continue the torso and arms down to the waist", "below", and does NOT contain "nothing new drawing attention".
Live (parent, paid): the Pelletier portrait, 3:4, 2K, subject/auto → shoulders + suit + tie continue, face size ≥ 40 % of width.

## P-photo-3 · Save + naming (U1, with @graph F-graph-8/9)

- `saveTo`: **Project library** (default) · Same folder as the original · Sub-folder beside the original · **Choose folder…**
  (owner only, `isSystemPath` guard, remembered per node). When the source has no file path (wired data URL), "Same folder" is
  disabled with the reason "this picture has no folder — it came through a wire" until F-graph-9 sends the import path.
- `nameTemplate` default `{name}_{node}_v{v}_{w}x{h}` (shared token set from F-graph-8: `{name} {node} {v} {w} {h} {ratio} {q}
  {date} {time} {model} {n}`); live preview **directly under the field**: "→ Portrait_Louis_Robert_Pelletier_resize_v3_1536x2048.png
  in ~/Pictures/Pelletier". `{v}` = next version number of this node.
- `format`: Same · PNG · JPEG · WebP · TIFF (16-bit when the source is) + `quality` slider 60-100 (JPEG/WebP, default 92).
- Every save also records `meta.parentPath`/`parentVariantId` (U3, @graph).

## P-photo-4 · U2 — exactly one "Add layer"
LayerTree.tsx:818-822: replace the empty-state `<button className={styles.addBtn}>` with
`<p>No overlay layers on this version yet. Use <b>Add layer</b> above to draw, write or mark regions.</p>`.
Acceptance: `document.querySelectorAll('[data-layer-tree] button')` filtered by text "Add layer" = 1 in both empty and non-empty
states (now 2 at y=830 and y=913 in photo/03).

## Appendix — node-by-node inventory (photographer's verdict)
See board `## Inventory`.
