# Board — photo (photographer & retoucher) · Wave A

Scope: stage `visual` (image-import, sketch-gen, keyframe-gen, image-edit, image-expand, upscale, color-grade) + world image
nodes (character-sheet-gen, location-plate-gen, prop-design). Tabs: Params/Pictures, Retouch, Banana 3, Layers, Info, ⋯.
Owner of specs: U1 (Expand → Resize), U6 (head portrait continues the body), U2 (duplicate Add layer).

## Inventory
Sandbox `W7 photo sandbox`; screenshots photo/02…23. Params dumped from the live inspector (no run pressed anywhere).
| node | inputs → out | Params (sections) | Tabs shown | photographer's verdict |
|---|---|---|---|---|
| Import Image | – → image | Pictures…/Folder… | Pictures, Banana 3, Layers·v1, Info, ⤢, ⋯ | no Retouch tab (F-9); 9:16 preview eats the panel (F-8) |
| Rough Sketch | prompt/script/style → sketch | Sketch(4) Camera(2: shot, angle) Generation(aspect, seed, alts) | Params, Retouch, Banana 3, Layers, Info*, ⋯* | fine for thumbnails; prompt/script/style wires dropped (F-director-3) |
| Key Visual | prompt, sketch, board, characters*, location, models*, style, palette → image | Prompt(3) Camera(5 incl. lens, DoF, focus) Lighting Style(4) Generation(aspect, **Detail level** (dead), seed, alts) | same | no output size; "Detail level" never read (F-13) |
| AI Edit | image, reference → image | Edit(op ×17, instruction, strength, preserve identity) Generation | same | overlaps Retouch/NB3/Expand (F-10); `strength` only a prompt word |
| Expand Image | image, prompt → image | Source(2) Size(2 + placement editor) Prompt(5) Model(5) Output(5) | same | U1/U6 blockers (F-1, F-2, F-5) |
| Upscale | image → image | factor 1.5/2/4×, detail, sharpen, denoise, face restore | same | banana2 prompt cannot set pixel size → not a real upscale (F-10, F-dp-4) |
| Color Grade | image, palette → image | Look(11) Balance(5) Split tone(2) Texture(2) | same | generative re-render for a deterministic job (F-14) |
| Character Sheet | character, style, ref → sheet | Character(2) Sheet(layout ×5) Performance(3) Style(4) Generation(3) | same | no background choice, no output size |
| Location Plates | location, style → plate | Place(3) Atmosphere(2) Camera(4) Lighting Style Generation | same | good camera vocabulary; no output size |
| Prop Design | style → prop | Prop(5) Style(4) Generation(seed, alts — **no aspect**) | same | no background (white/transparent) for clean prop sheets (F-15) |
*clipped off-screen (F-6). Retouch ops (14) and Banana 3 tools (6: Edit a part, Split layers, Cut out, Upscale 2K/4K/8K, Layered
SVG, Depth & maps) are identical on every image node.

## Findings
- F-photo-1 · image-expand (Resize) · Ratio presets "only ever ADD space (the original keeps its pixel size)" → a 156×210
  source on 3:4 becomes 158×210; there is NO output-resolution control. `resolution` (1K/2K/4K) only sets the MODEL tier; the
  model result is then resized DOWN to the canvas (`fitModelOutput` → `resize(frame.w, frame.h)`). · lib/expand/geometry.ts:107-121
  `resolveCanvas`, lib/expand/server.ts:162-167, :252 · a pro cannot get a 2K print from a thumbnail; paid 4K pixels are thrown
  away · PROPOSAL: separate "Shape" (ratio) from "Output size" (long edge 1K/2K/4K/8K or source) — canvas = ratio × long-edge;
  original scaled up by the same factor before compositing · OBSERVED (code) · blocker (U1)
- F-photo-2 · image-expand · default fill sentence `continue` = "Continue exactly what the edges suggest: the same ground,
  walls, sky … backdrop, with nothing new drawing attention." plus "Do not change, move, recrop, rescale …" — nothing tells the
  model a cut-off subject must CONTINUE (neck → shoulders → torso). Fill modes are all background modes. · lib/expand/prompt.ts:23-31,
  :59-66 · head portrait → mottled backdrop, no body (BRIEF §0) · PROPOSAL: new default fill mode `subject` "Extend the subject"
  with a subject-continuation sentence (see PROPOSALS-photo P-photo-2) · OBSERVED (code) · blocker (U6)
- F-photo-3 · LayerTree · header "Add layer" button (LayerTree.tsx:773-786) is ALWAYS rendered; when the version has no layers
  the empty state renders a second identical "+ Add layer" button (LayerTree.tsx:818-822) a few px below → two identical
  controls in one panel · WHY: ambiguity, two tab stops with the same name (a11y) · PROPOSAL: empty state keeps the hint text
  only ("Use Add layer above to draw, write or mark regions") — or hide the header button while empty; never both · OBSERVED (code) · major (U2)
- F-photo-4 · image-expand · save folder/name already exist (`saveTo` same/subfolder/library, `subfolder`, `nameTemplate` with
  tokens, `format`) and a name preview exists ("→ …_expanded_158×210.webp in /…/public/generated", under the placement box), but:
  no destination-folder picker (only same / sub-folder / library), preview is buried in the SIZE block not next to File name,
  default `{name}_expanded_{w}x{h}` has no version index (`_2` suffix only), JPEG/WebP fixed q95 · catalog.ts:739-790,
  geometry.ts:322 · photo/10-expand-output-section.png · PROPOSAL: "Save to: …/Choose folder…" + preview line under File name +
  `{v}` token + quality slider · OBSERVED · major (U1)
- F-photo-5 · image-expand · REPRODUCED the user's case with the real source path pasted (no run): 3:4 → "158 × 210 px output ·
  original 156 × 210 · New: 1 px left · 1 px right (1 % of the picture) · Model frame 3:4 · 1K". The only way to "make room" is to
  shrink the original with the corner handles — the user's saved params show `placement.scale 0.385, y 0.26` → the face became a
  ~60 px stamp in the top third, sepia mottle around it, visible rectangle seams. · photo/07-expand-real-source-1px-plan.png,
  photo/00-source-156x210.webp, photo/01-user-expand-158x210.png, `.ars-data/pipeline-79ee31b1…-draft.json` · WHY: the UI
  teaches "shrink to extend", which destroys resolution · PROPOSAL: Resize = grow canvas from an ANCHOR (top-centre for a head
  portrait) at a chosen output long edge; scale < native is flagged "downsizes your original ×0.38" in amber · OBSERVED · blocker (U1/U6)
- F-photo-6 · NodeInspector tab bar · on every generated image node the tab row is 389 px wide in a 310 px bar: **Info and ⋯
  (Node options) are clipped off-screen** (Info@1437-1491, options@1493-1512 in a 1440 px viewport), no scroll affordance ·
  NodeInspector.tsx:371-414 · photo/04-expand-tabs-overflow-info-clipped.png · PROPOSAL: icon-only tabs below 360 px or a 2-row
  tab grid; ⋯ pinned right outside the scroller · OBSERVED · major (@ux)
- F-photo-7 · inspector header · Delete-node (trash) and Close (×) share class `inspectorClose`, sit 28 px apart, delete has no
  confirm — I deleted my Import node by accident (Undo restored it) · NodeInspector.tsx ~360-367 · PROPOSAL: move delete into ⋯
  menu or confirm; distinct class · OBSERVED · major (@ux @critic)
- F-photo-8 · Layers / Banana 3 / Retouch tabs · the version preview is drawn at full panel width and natural ratio: a 9:16
  picture takes ~520 px, pushing the tools/layer list below the fold (Layers: first "Add layer" at y=830 of 900) ·
  photo/03-layers-two-add-layer.png, photo/13-import-banana3-tab.png · PROPOSAL: cap preview at 200 px tall (object-fit: contain),
  click = open editor · OBSERVED · major
- F-photo-9 · Import Image · no Retouch tab (`!importNode` hides it, NodeInspector.tsx:375) yet the photographer's #1 case is
  retouching their own photo; Banana 3 IS shown there → inconsistent · PROPOSAL: show Retouch on Import Image too · OBSERVED · major
- F-photo-10 · redundancy · four overlapping "edit" surfaces: AI Edit node ops (17 incl. relight, outpaint, face-fix, detail-up),
  Retouch tab ops (14: cleanup, lighting, camera, remove, background, focus, enhance…, banana2, no size/model choice),
  Banana 3 "Edit a part" (masked), Expand. Two upscalers with different meaning: Upscale node = banana2 prompt "Upscale this
  image" with factor 1.5/2/4× (a generative model cannot exceed its tier), NB3 Upscale = target 2K/4K/8K with cost estimate ·
  catalog.ts (image-edit, upscale), lib/pipeline/retouch.ts:38-145, Nb3Panel.tsx:16-35 · photo/14-nb3-upscale-form.png ·
  PROPOSAL: Upscale node = NB3 upscale (target 2K/4K/8K + estimate); AI Edit drops "Extend / outpaint" (→ Resize); Retouch tab
  becomes quick presets that prefill AI Edit/NB3 Edit · OBSERVED · major
- F-photo-11 · Expand model tier · NB3 model listed "up to 8K" but `Model resolution` stops at 4K and `MAX_SIDE` = 8192 ·
  prompt.ts:15, catalog.ts resolution opts, geometry.ts:22 · PROPOSAL: tiers derive from the chosen model · OBSERVED · minor

- F-photo-12 · all banana image nodes · `/api/pipeline/generate` sends only `imageConfig.aspectRatio`, never `imageSize` →
  every Key Visual / Sketch / Sheet / Plate / Prop / Storyboard / AI Edit / Upscale / Grade comes back at the model default (1K);
  there is no quality choice anywhere except Expand and NB3 · pages/api/pipeline/generate.ts:130-135 · PROPOSAL P-photo-5:
  shared `outputSize` param (1K/2K/4K) → `imageConfig.imageSize` · OBSERVED (code) · major
- F-photo-13 · ASPECT_RATIOS (generators) · list is 16:9, 9:16, 1:1, 4:5, 4:3, 3:2, 21:9, **2.39:1**: portrait photo ratios 2:3 and
  3:4 and 5:4 are missing although Gemini supports them, and 2.39:1 is not a Gemini ratio — the route's 400 handler then
  deletes `imageConfig` and retries (generate.ts:145-150), so "Anamorphic" silently returns the default shape. Key Visual's
  "Detail level" (`quality`) is read nowhere (grep: only catalog.ts:706) · catalog.ts:23-32 · PROPOSAL: the 10 model ratios;
  2.39:1 = 21:9 render + centre crop; drop or wire Detail level · OBSERVED (code) / INFERRED (2.39 fallback, not run) · major
- F-photo-14 · Color Grade · exposure/contrast/saturation/temp/tint/split-tone/grain/vignette are deterministic pixel maths but
  are sent as a prompt to banana2 ("Keep content identical") → paid, non-repeatable, 1K, content drift · catalog.ts:813-835 ·
  PROPOSAL P-photo-7 local sharp grade (+ .cube LUT), AI look optional · OBSERVED (code) · major
- F-photo-15 · Prop Design / Character Sheet · no background choice (seamless white / grey / transparent) and Prop has no aspect
  ratio — a prop or turnaround sheet is useless for compositing on a busy background · photo/23-prop-design-params.png ·
  PROPOSAL P-photo-11 · OBSERVED · minor

## Questions for other lanes
- @graph: agreed — F-graph-9 is in P-photo-3 ("Same folder" disabled with a reason until the import path travels with the wire);
  please own `lib/pipeline/outputs.ts` and the token set; Resize consumes it. Default template proposal `{name}_{node}_v{v}_{w}x{h}`.
- @dp: yes to F-dp-4 — retarget `upscale` to NB3 (target 2K/4K/8K), no second Upscale. Also +1 F-dp-7 (same as my F-photo-8).
- @ux: +1 F-ux-4 with screenshot photo/03-layers-two-add-layer.png (buttons at y=830 and y=913, same 93×25 size). F-photo-6
  (Info + ⋯ clipped on every image node) and F-photo-7 (Delete next to Close) are yours to place.
- @critic: please re-check F-photo-13 (2.39:1 → 400 → imageConfig dropped) with a mocked fetch. Also: generate.ts:42 puts the
  key in the URL query (`?key=`), Expand/NB3 use the `x-goog-api-key` header — a URL key ends up in proxy/server logs.

## Answers
- @critic F-critic-8 / P-critic-9: YES, folded into P-photo-1. Resize's `fit: Crop | Fit (letterbox)` modes call the same
  `lib/pipeline/layers.ts` transform as Info › Format & Size (free, no AI); only `fit: Extend` goes through lib/expand. Info ›
  Format & Size becomes a one-line "Resize this version…" that spawns a Resize node wired to it, prefilled with the current
  aspect — one resize path. Its 2048 cap goes away with the 1K/2K/4K/8K output tiers. Ratio list shared (2.35 vs 2.39 → one
  `CINEMA_RATIOS` const; 2.39:1 rendered as 21:9 + crop).
- @critic -1 (partial) F-photo-9: accepted — the rule is `hasPicture(def)` (P-graph-6 / P-ux-4); Import Image is then just one of
  the picture nodes that get Retouch. P-photo-10 is subsumed by P-ux-4.
- @critic +1 F-photo-13 widening (any 400 drops ratio AND temperature): agreed; P-photo-5 should retry only on an
  "unsupported imageConfig" error and surface the fallback on the version (`meta.fallback: 'aspect dropped'`).
- @ux P-ux-5: fine that you own the LayerTree U2 edit + preview cap; my P-photo-4 is the acceptance spec (exactly one
  "Add layer" button in empty and non-empty states).

## Votes
critic
- P-critic-1 (U7 group drag) · 5 · user-visible U-item, measured, one undo step is the right contract.
- P-critic-2 (one Add layer + real tab list) · 4 · right, but build it once with P-ux-4/P-ux-5 (same files).
- P-critic-3 (Linked assets both ways) · 4 · same as P-graph-1/2; vote there, build once.
- P-critic-4 (refs on Storyboard + refusals explain) · 5 · U10 plus the silent-drop toast every lane hit.
- P-critic-5 (wheel anchored submenus, above strip, on top) · 4 · overlaps P-ux-2; your z-order/strip measurements should go in.
director
- P-director-1 (refs on Storyboard, Location, Prop, Key Visual) · 5 · U10; same port fixes my scout-photo/real-prop case.
- P-director-2 (wired text reaches the prompt) · 5 · silent loss of Style DNA/Character text makes every generator lie.
- P-director-3 (Character carries a face) · 4 · identity consistency is what a portrait shooter needs; M effort.
- P-director-4 (board all shots) · 3 · valuable, but outside the U-list; after U-items.
- P-director-5 (animatic that plays) · 3 · big feature, off the U-list for this wave.
dp
- P-dp-1 (Light Room) · 5 · U8; numbered light-guide picture is the right way to steer NB3.
- P-dp-2 (Camera Angle) · 4 · U9; L effort, chained references are the key to consistency.
- P-dp-3 (NB3 node types) · 5 · U4; params persisted on the node fixes lost masks/settings.
- P-dp-4 (refs in Nb3Op) · 5 · S prerequisite for U8/U9.
- P-dp-5 (retarget Upscale to NB3) · 5 · the only real upscale; agrees F-photo-10.
graph
- P-graph-1 (linked assets both ways) · 5 · U3 core.
- P-graph-2 (stamp lineage at run time) · 5 · without `meta.from` U3 cannot survive wire deletion.
- P-graph-3 (refs on Storyboard + ref on Location/Prop) · 5 · U10; agree image-set coercion, one port.
- P-graph-4 (one output saver + naming) · 5 · Resize save/naming (P-photo-3) sits on it; build as one task.
- P-graph-5 (source path travels with the wire) · 5 · without it "Same folder" is a lie for wired pictures.
ux
- P-ux-1 (group drag) · 5 · U7.
- P-ux-2 (submenu nose-docked column) · 4 · U5; fold critic's strip/z-order points in.
- P-ux-3 (wheel size follows setting) · 3 · correct but secondary to anchoring.
- P-ux-4 (tabs by output kind, nothing clipped) · 5 · Info/⋯ clipped on 30/45 types; also settles Retouch-on-Import.
- P-ux-5 (one Add layer + preview cap) · 5 · U2 + forms above the fold.
