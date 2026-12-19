# R19 — CUT DESIGN: the Cut node (vocabulary, interactions, outputs, process rules, overlap proof)

Inputs: DRAFT.md Part B (CT-1…CT-6, user's words), r16-generate/NODE-SENTENCE.md (S1–S6), r15-character-flow/HISTORY.md (P1–P14,
glossary, standing rules), r18-resize/{SPEC,IDEAS}.md (Fit/Zoom crops, frame editor, item ledger). Code read at HEAD `360eed5`
(read-only). No paid call, no key used. Status: **proposal — the R19 SPEC decides.** Sources [S1]…[S12] at the end.

## 0. Facts the design rests on (code at HEAD)

| Fact | Where | Consequence for Cut |
|---|---|---|
| No node cuts a picture into several pictures by hand today. "Cut" exists only as AI `nb3-cutout` (by object name) and as Drawing Studio "Cut to layer" | catalog grep; lib/pipeline/nodes/nb3Nodes.ts:69; lib/draw/i18n.ts:59,249 | a real gap, not a duplicate |
| Resize Fit/Zoom = ONE rectangle at a target shape, sharp `extract`, free | lib/expand/resize.ts `FIT_MODES`; lib/expand/server.ts:386-393; components/workshop/expand/frameRules.ts | Cut must not offer "crop to a format" — that is Resize |
| Annotate already draws box / lasso / brush regions on a picture (numbered, select/move), but they are NOTES — "never drawn into the picture" | lib/pipeline/nodes/annotate.ts:11-13; nodePanels/AnnotatePanel.tsx:23-191; lib/pipeline/annotateRegions.ts | reuse its surface + geometry (`clampBox`, `boundsOf`, `paintRegionMask`), not its meaning |
| Drawing Studio has rect/ellipse/lasso selection, even-odd polygon test, raster mask, Layer via Cut (⇧⌘J), trim; keys M / L / C | lib/draw/doc/selection.ts:1-6,58,171,235,267; lib/draw/ui/shortcuts.ts:16-18 | reuse geometry + key habits; P6: never a second drawing toolbar |
| A picture node can already hand ALL its versions downstream (`outputAll`, scrubber "This one \| All N"); store batches once per picture | stores/pipelineStore.ts:354,2399; components/workshop/VersionScrubber.tsx:38,100 | pieces = versions + `outputAll` → every next node runs per piece with no new port type |
| NB3 Cut out already returns "one version per object" | lib/pipeline/runners/nb3.ts:7,136-139 | precedent: a set of pictures = versions of one card |
| Versions cap = 24 per card (Import and Light Room have their own caps) | stores/pipelineStore.ts:431-433 | a 3×3 grid over 4 pictures = 36 pieces → Cut needs its own cap (see §4) |
| Ports are static per type; per-node ports need a resolver (`nodePorts.ts`, `typeFrom`) and retyping drops links | skill nodes-and-ports §W10 core | one output port, not one port per piece |
| NB3 `perceive: instances` = segmentation map; Cut out placement `in-place` / `centered` | lib/nb3/ops.ts:15,58,131; nb3Nodes.ts placement options | wording "Keep original position" already exists → reuse for "in place" |

## 1. Name, purpose, vocabulary

**Title: Cut** · subtitle (until the sentence replaces it): *"Cut a picture into pieces · lines, shapes or freehand · free"* ·
type id `cut` · stage `visual` · family Picture (amber, square port) · execution `local` · icon lucide `scissors-line-dashed`
(`scissors` is taken by Cut out) · tags: cut, slice, split, grid, tile, pieces, crop, lasso, freehand, circle, rectangle, puzzle,
carousel, transparent, hole.

**Purpose (one line, used in the Add menu, the Edit wheel and §6):** *Cut is for cutting a picture by hand into exact pieces — free,
no AI, pixel for pixel.*

Why "Cut" and not the pro words (all checked in §7 sources):
- *Slice* (Photoshop, Photopea, Figma, Affinity) = rectangular **export areas** for web, never freehand/ellipse or holes [S1][S6][S7][S8].
- *Crop* = ONE rectangle (Photoshop Crop [S2], ImageMagick `-crop` [S5]) = already Resize Fit/Zoom here.
- *Split* is taken by **Split Layers** (AI). *Cut out* is taken by **Cut out & background** (AI).
- *Cut* is the user's own word, the Drawing Studio's word ("Cut to layer"), and covers lines + shapes. Clash to settle (Q1): two cards
  starting with "Cut" in the Add menu → proposal: the AI one reads **"Cut out (AI) & background"**.

Vocabulary — UI = code = docs (P9). New nouns are few and plain:

| Word (UI) | Code | Means | Pro-tool equivalent |
|---|---|---|---|
| **piece** | `CutPiece` | one output picture | slice (PS/Photopea/Figma), tile (ImageMagick), piece (Canva splitter) |
| **cut** | `CutMark` (kind) | anything you draw on the picture: a line, a grid or a shape | guide (GIMP), slice, selection |
| **line** | kind `line` | a straight cut from border to border (any angle; Shift = 0/45/90°) | guide + guillotine (GIMP "Slice Using Guides") [S4] |
| **grid** | kind `grid` | ‹rows› × ‹columns› of lines, equal pieces | Divide Slice "Slices Down / Across" [S1], Canva rows × columns [S9], IM `-crop 3x3@` [S5] |
| **rectangle / ellipse** | kind `rect` / `ellipse` | a shape dragged on the picture (Shift = square / circle, ⌥ = from centre) | Rectangular / Elliptical Marquee [S3][S10], Procreate Rectangle/Ellipse [S11] |
| **freehand** | kind `freehand` | drag = fluid outline; click = corners (straight sides); both mix | Lasso + Polygonal Lasso [S3][S12], Procreate Freehand [S11] |
| **keep / remove** | `CutMark.keep: boolean` | a shape keeps its inside (new picture = only that) or removes it (a hole) | Invert / Add / Remove (Procreate) [S11]; New/Add/Subtract (PS) [S12] |
| **the rest** | `rest: boolean` | the part outside every *keep* shape, as one more piece (off by default) | auto slices (PS, Photopea) [S1][S7] |
| **trimmed / in place** | `fit: 'trim' \| 'in-place'` | piece cut to its own box, or kept at full picture size, same position (for re-assembly) | IM `+repage` vs virtual canvas [S5]; PS "Delete Cropped Pixels" [S2]; Cut out "Keep original position" (repo) |
| **background** | `background: 'transparent' \| '#hex'` | what fills outside a round/freehand piece and inside a hole | Procreate/PS transparency; JPG needs a colour |
| **snap** | `snap: boolean` (default on) | cuts stick to borders, centre lines, other cuts and grid lines | PS View › Snap To (guides, slices, document bounds; 4 px) [S1][S10]; Photopea [S7] |
| **one picture per piece / one picture** | `combine: boolean` | several pictures, or all kept parts in one picture | PS slices vs single crop |

Words NOT used in the UI: slice, tile, segment, mask, matte, marquee, lasso (the tool is **Freehand**; "lasso" stays a search tag),
guillotine, region (= Annotate's word), layer (= Split Layers / Studio).

## 2. The card sentence (NODE-SENTENCE S1–S6)

Chips in ‹ ›, *(dim)* = printed default. Every chip opens its one field in the panel (`requestGenerateField` pattern).

- Lines / grid: **Cut ‹Portrait› along ‹a 3 × 3 grid› → ‹9 pieces› · ‹trimmed› ‹PNG›**
- Mixed lines: **Cut ‹Portrait› along ‹2 lines› → ‹3 pieces› · ‹trimmed› ‹PNG›**
- Shapes keep: **Cut ‹Portrait›: keep ‹1 ellipse› → ‹1 piece› · ‹transparent› · ‹trimmed› ‹PNG›** (the user's example: *Cut ‹Portrait›
  into ‹3 pieces› · keep inside · trimmed PNG* is the same grammar)
- Shapes remove: **Cut ‹Portrait›: remove ‹1 freehand› → ‹1 picture› · hole ‹transparent› · ‹in place› ‹PNG›**
- Import of N: **Cut ‹40 pictures› along ‹a 3 × 3 grid› → ‹9 pieces each› (360) · ‹trimmed› ‹PNG›**
- Empty: *Cut ‹what? — wire a picture› · ‹draw a line or a shape›* in neutral grey (S4: a question, not an error).

Facts line (replaces the subtitle, like Resize `planLine()`): *600 × 800 → 9 pieces · 200 × 267 each · free — no model*; warnings in
plain words: *"JPG has no transparency — filled with ‹white›"*, *"piece 4 is empty — skipped"*, *"pieces differ by 1 px (800 ÷ 3)"*.
Output line (shared with Generate/Resize): *→ ‹portrait_cut_{piece}›.png in ‹Project folder›*.
Card face: the picture (contain) with the cuts drawn over it (dashed lines, shape outlines, removed parts hatched) and piece numbers
as pins (Annotate's `pinAt` placement); after a run the R17 results strip shows the pieces. No price, no card Run (free, but one rule
for all cards: the toolbar runs — R17 L1), no model chip (shows *free — no model* in its place, Resize I2). Fold icon, fit icon,
Versions tab as every picture card (NA-1).

## 3. Editor interactions

**Where:** drawing happens in the panel's large stage (same host as Resize's FrameEditor and Annotate's RegionSurface), never on the
card face: at canvas zoom the card is small and a press on it must stay "select / move the card" (R15 CH-1 rule "face = display +
drop only"). Double-click on the card picture opens the panel on the Cuts section (Annotate precedent).

**Tools (one rail of 5, Studio key habits, no brushes — P6 "never two drawing toolbars"):**

| Tool | Key | Gesture | Modifiers |
|---|---|---|---|
| Select | V | click a cut; Shift-click adds; drag body = move; handles = resize; drag a line's end = re-angle | Shift while moving = constrain axis (PS slices [S1]) |
| Line | \ (Q7) | drag anywhere → the line is extended to both borders while you drag; or drag inward from the picture's edge band = straight across (guide-from-ruler habit) | Shift = 0/45/90° |
| Grid | G | opens ‹rows› × ‹columns› steppers over the stage (2×2 default), Enter applies; the grid's lines then move like lines | — |
| Shape | M | drag = rectangle; **double-click the tool → rectangle \| ellipse** (Studio "double-click: rectangle or ellipse" — the user hates separate shape buttons, HISTORY §2) | Shift = square/circle, ⌥ = from centre [S10] |
| Freehand | L | drag = fluid outline; click = corner; mix both; close by clicking the start dot, double-click or Enter (Procreate/PS) [S11][S12] | Shift = 45° corners |

Other keys: X = swap keep ↔ remove on the selected shape · Delete/Backspace = remove the cut · arrows = 1 px, Shift+arrows = 10 px ·
Tab / Shift+Tab = next / previous cut · Esc = drop the tool, then the selection, then close (Studio habit) · ⌘ held while dragging =
no snap (proposal; PS/Photopea snap toggles are menus [S1][S7]) · ⌘Z/⇧⌘Z inside the editor = per-gesture undo (window CAPTURE
listener so the canvas ⌘Z never sees it — skill pitfall). Each finished gesture = ONE labelled workshop undo step (*"Added a line on
Cut"*, *"Moved ellipse 2 on Cut"*) — P12.

**Snap** (on by default, 6 screen px ≈ PS's 4 image px [S1]): picture borders and centre lines, ends and edges of other cuts, grid
lines, and 0/45/90° angles. The snapped target glows (Resize FrameEditor look). Reuse `snapPlacement`'s tolerance idea
(lib/expand/geometry.ts:198), not its code (it snaps a placement, not a point).

**Numeric entry (panel "Cuts" list, one row per cut, order = drawing order):**
- Line: *from ‹x, y› to ‹x, y›* or *‹horizontal› at ‹y›* / *‹vertical› at ‹x›* + angle.
- Grid: rows, columns (1–12 each), *equal pieces* (later: *pixels per piece* with a remainder piece, PS Divide [S1]; gutter/margin [S9]).
- Rectangle: x, y, w, h · Ellipse: centre x, y, w, h · Freehand: point count + *Edit on the picture* (no numeric points).
- Unit toggle **% | px** — stored in % of the picture (needed for §5); px shown for the picture on the stage.
- Per shape: keep / remove chip. Per piece (pieces preview strip): *skip this piece* tick.

**Card vs panel:** card = sentence chips + drawn cuts + piece pins + results strip (nothing to drag). Panel (NA-2 order) = **What
will be made** (facts line + pieces strip) → **Source** (wired picture(s), count, picture picker when N > 1) → **Cuts** (stage +
tool rail + list) → **Output** (Generate/Resize Output block + Cut's own rows: pieces ‹one per piece | one picture›, ‹trimmed | in
place›, background ‹transparent | colour›, *also the rest*). Folds remembered per type.

**How shapes and lines combine (one rule, written on the panel):** lines and grids divide the picture into pieces; a *keep* shape
makes its own piece; a *remove* shape cuts a hole in every piece it touches. Keep shapes present → the pieces are the keep shapes
(+ *the rest* if ticked), lines then divide those further. Only remove shapes → one picture with holes. Overlapping keep shapes
stay separate pieces (each keeps its full inside) unless *one picture* is chosen (then their union). Pieces with no pixels are
skipped and said in the facts line.

## 4. Outputs and wiring

- **One output port** `out` label **"Pieces"**, type `image` (Picture family). Pieces are **versions** of the card, newest run first,
  one `batchRun` = one undo step, `outputAll: true` by default → the next card runs once per piece (Resize, Upscale, Generate as
  Reference, Film). The scrubber's existing "This one | All N" picks one piece instead. No per-piece ports (ports are static per
  type; N ports that come and go would drop wires on every re-cut — nodes-and-ports §W10 core).
- **Each version's meta** (always, trimmed or not): `meta.cut = { piece: 3, of: 9, source: {nodeId, variantId}, box: {x,y,w,h} px in
  the source, shape: kind }` → a later Re-assemble step (ImageMagick `-mosaic` idea [S5]) and lineage "Made from" work without
  storing full-size pictures.
- **Versions cap:** Cut keeps every piece of its latest run (own cap 256, as Import has its own `IMPORT_VARIANT_CAP = 300`,
  stores/pipelineStore.ts:430); older runs drop first. Files are always
  on disk. 40 pictures × 9 = 360 → over the cap: the facts line says *"360 pieces · the card shows the latest 256 — all are saved"*.
- **Files:** saved through `lib/files/saveOutput.ts` (wx, `_2`, folder checks) with the shared Output block. Default name
  `{name}_cut_{piece}` where `{piece}` = zero-padded to the count (`01…09`, `001…360`), `{name}` = the source picture's name, so an
  Import of N never collides; reading order = rows top→bottom, left→right (shapes: by their top-left). Default saveTo = Project folder.
- **Format & background:** default **PNG**; WebP keeps transparency too; JPG → background colour required (default white) and the
  facts line says so. Rectangles from horizontal/vertical lines have no transparent pixels → any format, no warning.
- **Engine:** server-side **sharp**, same as Resize's free modes — `extract` for boxes; ellipse / freehand / holes as an SVG mask
  composited with a `dest-in` / `dest-out` blend, then `trim` to the box or keep in place (spike to confirm on the sharp version in
  node_modules). Card preview = client geometry only (no request; perf gate ≤ 40 ms/key at N=50). Runner: `registerRunner('cut', …,
  { ownsBatch: true, estimate: () => ({ usd: 0, runs: 0 }) })` + an early return in runNode so the generic branch never adds a
  "Cut spec" text version (skill pitfall). Freshness like Resize I19: `itemKey` = source picture identity (`imp-<sha>`) + cuts +
  fit + background + combine; never name/folder → Run again = 0 new files (P3/P8 — no clutter even though free).

## 5. Multi-picture rule (Import of N)

1. **Same cuts on every picture, in relative units** (% of width/height): lines and grids land at the same relative place; a grid is a
   count, so it adapts to every size. This is ImageMagick's percentage/`@` crop and Resize's relative focus [S5].
2. **Shapes keep their shape**: a shape's centre is relative, its size is relative to the picture's SHORT side, so a circle drawn on a
   4:3 picture stays a circle on a 9:16 one (not an ellipse). Shapes that end up outside a picture are clipped; an empty piece is skipped
   and counted in the facts line.
3. **Drawing on any picture edits the shared cuts.** The Source picker (thumbnail strip) only changes which picture the stage shows.
4. **Per-picture adjust = later (R20)**: a toggle *"Adjust this picture only"* stores an override keyed by the picture's version id
   (Resize I20 precedent); until then the rule above is the only rule — simplest to explain, same count of pieces per picture.
5. Order of outputs: picture 1's pieces 1…k, then picture 2's… ; names stay unique because `{name}` is per picture.

## 6. Overlap proof — what each nearby node is for, what Cut reuses, what must not be duplicated

| Node / tool | It is for (one line, for the Add menu) | Pixels or notes · cost | Cut reuses | Cut must NOT duplicate | Link |
|---|---|---|---|---|---|
| **Resize** (`image-expand`) | *Put one picture in a new shape or size — crop, add bands, zoom or extend with AI.* | pixels · Fit/Zoom/Scale free, Extend paid | sharp extract/encode path (lib/expand/server.ts), Output block, item-ledger pattern, facts-line style, frame-editor drag/snap look | ratio presets, "crop to a format", zoom/focus, scale, extend | Resize Fit panel: *"Need several pieces or a round cut? → Cut"*; Cut panel with ONE rectangle: *"Cropping to a format? → Resize"* |
| **Annotate** | *Mark numbered regions with notes that tell the next AI step what to change or keep.* | notes (mask layers), never pixels · free | RegionSurface select/move/box/lasso pointer code, `clampBox`/`boundsOf`/`paintRegionMask`/`pinAt` | instructions, change/keep/move kinds, brush regions | later: *"Use these regions as cuts"* (read Annotate shapes) |
| **Cut out & background** (`nb3-cutout`) | *Let AI find objects by name and cut them out, or replace/remove the background.* | pixels · paid (NB3) | its placement words ("Keep original position") | finding a subject, naming objects, background replacement | CT-5: Cut panel *"Cut a subject by name (AI)? → Cut out"* spawns a wired Cut out (no AI inside Cut) |
| **Split Layers** (`nb3-layers`) | *Let AI separate a picture into a background + movable layers, filling what was behind.* | pixels · paid | — | inpainting behind a removed part; layer stacks | — |
| **Edit a part** (`nb3-edit`, mask painter) | *Change, fix, add or remove something with AI; a painted mask keeps the rest.* | pixels · paid | — | painting masks; filling a hole with invented content | Cut remove-shape: *"Fill the hole instead of leaving it empty? → Edit a part (Remove)"* carries the shape as its mask |
| **Depth & focus** (`nb3-depth`, perceive instances) | *Make depth/normal/segment maps, or refocus.* | pixels · paid | — | segmentation | later: *"Cut along a segment map"* |
| **Upscale, Light Room, Camera Angle, Colour Grade, Time & weather, Character & expression, Restyle, Layered SVG** | AI redraw tools (light, angle, colour, time, people, style, size, vector) | pixels · paid | — | nothing in common — they change pixels, Cut only removes them | downstream consumers of pieces (e.g. Cut → Upscale per piece) |
| **Drawing Studio** selection (M/L, ⇧⌘J Cut to layer, trim) | *Hand-edit one picture: paint, select, cut parts to layers.* | pixels inside one document · free | `pointInSelection` even-odd rule, `selectionMask` rasterising, key habits (M, L, Shift, ⌥, Esc, double-click tool menu) | brushes, feather painting, layers, a second toolbar (P6) | Studio stays the one-off editor; Cut is the repeatable step over N pictures |
| **Sketch** | *Draw a pose/layout to guide Generate.* | new strokes · free | — | drawing | — |
| **Import / Film / Generate** | source / sequence / make | — | Import's `outputAll` batching, Film reads picture sets, Generate takes pieces as References | — | typical chains: Import → Cut → Resize → Film; Character Sheet "9 expressions grid" → Cut 3×3 → Character refs |

Verdict: no existing node cuts a picture by hand into several exact, free pictures; the nearest (Resize Fit/Zoom) is one rectangle at a
format. The only shared engines are sharp (Resize) and selection geometry (Annotate, Studio) — reused, not copied. No node should be
replaced by Cut; three nodes get a one-line link to/from Cut (Resize, Cut out, Edit a part).

## 7. Minimum R19 set vs later

| # | Item | V / C / R | R19 |
|---|---|---|---|
| C1 | `cut` node def, Picture family, one port "Pieces", `outputAll` default, own versions cap | H / L / M (cap) | ★ |
| C2 | Lines (border to border, any angle, Shift 0/45/90°) + Grid rows × columns | H / M / L | ★ |
| C3 | Shape tool rectangle/ellipse (double-click menu) + Freehand (drag + click corners) | H / M / L | ★ |
| C4 | Keep / remove per shape, *the rest* toggle, one picture per piece / one picture | H / M / L | ★ |
| C5 | Trimmed / in place, transparent / colour, PNG default, JPG warning | H / L / L | ★ |
| C6 | Snap (borders, centre, cuts, grid, angles) + ⌘ to disable; keyboard set of §3 | H / M / L | ★ |
| C7 | Numeric rows for line/grid/rect/ellipse, % \| px | M / L / L | ★ |
| C8 | Relative cuts over an Import of N (§5 rules 1–3, 5) | H / L / L | ★ |
| C9 | Server sharp runner, $0 estimate, item keys (no duplicate files), early return in runNode, `meta.cut` | H / M / M | ★ |
| C10 | Card sentence + facts line + drawn cuts + pins + results strip; panel order; Output block | H / M / L | ★ |
| C11 | Links: Resize ↔ Cut, Cut → Cut out, Cut → Edit a part | M / L / L | ★ |
| L1 | Per-picture override strip (§5 rule 4) | H / M / M | later |
| L2 | Lines that stop on another line (T-cuts) | M / M / L | later |
| L3 | Grid by pixels per piece (+ remainder), gutter / margin | M / L / L | later |
| L4 | Feather / soft edge | L / L / L | later |
| L5 | Cuts from Annotate regions / from a segment map / magnetic freehand (edge snapping, PS Magnetic Lasso [S3]) | M / M / M | later |
| L6 | Re-assemble node (pieces in place → one picture) | L / M / L | later, only if asked |
| L7 | Pick one piece as its own wire (chip *piece ‹3›*) | M / M / M | later (scrubber covers it) |

**Minimum R19 in one sentence:** a free Cut card that splits any wired picture (or each of N) along lines, a grid, rectangles,
ellipses or freehand shapes, keeps or removes each shape, and hands the pieces on as trimmed or in-place PNGs — drawn on the picture
with snapping and keys, read as one sentence on the card, saved without duplicates, and linked from Resize / Cut out / Edit a part.

## 8. Open questions for the user

1. **Name:** "Cut" (proposed) — and rename the AI card to *"Cut out (AI) & background"* so the two read apart in the menu? Or "Split"/"Slice"?
2. **Several keep shapes:** one picture per shape (proposed) or all of them in one picture by default?
3. **The rest** (outside the keep shapes) as an extra piece: off by default (proposed)?
4. **Import of N with different shapes:** circles stay circles (proposed, short-side rule) or everything stretches with the picture?
5. **Pieces on the card:** keep up to 256 pieces as versions (proposed) — fine, or only the latest picture's pieces?
6. **Lines in R19:** only border-to-border lines + grids (proposed); lines that stop on another line later?
7. **Line key:** `\` proposed (V/M/L/G are taken by the habits above) — or another?
8. **Save:** every run saves files to the Project folder like Resize/Generate (proposed), or pieces stay on the canvas until "Save"?
9. **Card Run:** free cards also run only from the toolbar (proposed, one rule) — or a card Run for free cards?

## Sources (fetched 2026-12-19)

- [S1] Photoshop — Manage slices (Slice Select, Shift-constrain, Snap To guides/slices/document bounds "within 4 pixels", Divide Slice
  "Slices Down / Across / Pixels Per Slice", remainder slice): https://helpx.adobe.com/photoshop/using/modifying-slice-layout.html
- [S2] Photoshop — Crop tool options ("Delete Cropped Pixels", ratio presets, "Show Cropped Area"):
  https://helpx.adobe.com/lv/photoshop/desktop/crop-resize-transform/crop-straighten/crop-tool-options.html
- [S3] Photoshop — Selection tools overview (Rectangular/Elliptical Marquee, Lasso, Polygonal Lasso, Magnetic Lasso "snap to edges"):
  https://helpx.adobe.com/photoshop/desktop/make-selections/get-started-selections/selection-tools-overview.html
- [S4] GIMP 3.0 — Slice Using Guides ("cuts the image along each guide, similar to … a guillotine"):
  https://docs.gimp.org/3.0/en/plug-in-guillotine.html
- [S5] ImageMagick — Cutting and Bordering (tile cropping, `@` equal divisions, virtual canvas kept vs `+repage`, `-mosaic` re-assembly):
  https://usage.imagemagick.org/crop/
- [S6] Figma — Export static designs (Slice tool = an absolute export area): https://help.figma.com/hc/en-us/articles/360040028114-Export-static-designs-from-Figma
- [S7] Photopea — Slices (rectangles, auto slices fill the rest, snapping to bounds/guides/grid/other slices, export → one image per slice):
  https://www.photopea.com/learn/slices
- [S8] Affinity Photo 2 — Working with slices (Export Persona, slices from layers or drawn, Continuous re-export):
  https://affinity.help/photo2/English.lproj/pages/ExportPersona/exportSlices.html
- [S9] Canva — Image Splitter (rows × columns + border, Instagram grids, carousels): https://www.canva.com/features/image-splitter/
- [S10] Photoshop — Marquee tools (Shift = square/circle, Alt/Option = from centre, Fixed Ratio / Fixed Size, Snap To):
  https://helpx.adobe.com/photoshop/desktop/make-selections/get-started-selections/make-selections-with-marquee-tools.html
- [S11] Procreate Handbook — Selections interface + Freehand (Freehand / Rectangle / Ellipse / Automatic, Add, Remove, Invert, Feather,
  drag = fluid line, tap = polygon corners, close by tapping the start point):
  https://help.procreate.com/procreate/handbook/selections/selections-interface ·
  https://help.procreate.com/procreate/handbook/selections/selections-freehand
- [S12] Photoshop — Polygonal Lasso (click corner points, New/Add/Subtract/Intersect, close on the start point):
  https://helpx.adobe.com/photoshop/using/tool-techniques/polygonal-lasso-tool.html
