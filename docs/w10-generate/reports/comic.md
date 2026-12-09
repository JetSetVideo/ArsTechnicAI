# W10 user agent `comic` — Malik, 31, comic/webtoon artist

Walk: 2026-12-09, :3010, fresh Playwright context 1440×900, paid routes blocked (418), sandbox project
"W10 user comic sandbox" (proj-7c35460f…). Panel used: `gen_detailed-character-portrait-po_…12-45-12.png`
(1080×1920, woman in a grey hat smiling over a red guitar), standing in for "panel 12".
Nothing was run or paid for. Sandbox draft, held-pictures record, `imp-ba225ed42e8aeab5-*` and its owner sidecar
were deleted afterwards.

Screenshots (this folder):
- `comic-02-panel-imported.png`: Import Image card after import. The title became "Import .png".
- `comic-03-expression-no-model-sheet.png`: Character & expression → Expression form. Text only, no reference slot.
- `comic-04-mask-painter-face.png`: Edit a part → Paint mask over the face. Brush size only.
- `comic-05-edit-part-one-mask-one-prompt.png`: one mask + one prompt, plus an unrelated "Brand colours / font" block. Estimate $0.07.
- `comic-06-layers-tab.png`: Layers → Shape layer. The overlay on the card spills past the picture's edges.
- `comic-07-layers-text-note-baked.png`: a "note" can only be a visible Text layer. The inspector preview clips it to "NO".
- `comic-08-full-layer-editor-pose-scribble.png`: full layer editor, a red stick-figure pose drawn with the pen.
- `comic-09-no-model-sheet-input.png`: dropping a Character wire on Character & expression is refused: "has no character input".

---

## 1. My story and my problems (in my words)

I draw a weekly webtoon, about 60 panels an episode. I don't use AI to invent pages. I use it to **change** panels I
already drew or rendered, because changing them by hand is slow and boring:

- **Size in frame.** My editor says "Nia's too big in panel 12, she's crowding the speech bubble." I need her 30 %
  smaller, moved left, with the background filled in behind her. Today that means redrawing the panel.
- **Face fixes against the model sheet.** After 20 panels her jaw drifts and the eyes get rounder. I have a model sheet
  (front, ¾, profile, 6 expressions). I want the AI to fix the face **to that sheet**, not to its own idea of
  "a woman in a hat".
- **Emotion swaps.** The script changed: panel 12 was laughing, now she's crying. Same pose, same hat, same lighting.
  Only the face changes, and it's still *her* face.
- **Identity across 20 panels.** This is the big one. Each fix is useless if panel 13 gives me a slightly different
  person. I need one "Nia" I can point every edit at, and a way to run the same fix on 20 panels and compare them
  side by side.
- **My rough poses must be obeyed.** I can draw a stick figure in 10 seconds. I want the AI to put Nia in *that* pose,
  not a pose it likes better. My red scribble is an instruction. It must never come back as red lines baked into
  the art.
- **Several instructions per panel.** "Face → crying", "her → 30 % smaller", "remove the guitar strap". Three regions,
  three notes, one run, and the rest of the panel stays pixel-identical.

## 2. What I tried today (mouse only) and where I got stuck

1. **Import Image → Pictures…** The import worked. The card was then titled **"Import .png"** (the console logged
   `Renamed Import Image undefined`). With 20 panels, 20 cards all called "Import .png" means I can't find panel 12.
   (Harness note: the first "Import 1 picture" clicks did nothing until the test tab was brought to front. That was
   the test browser, not the app.)
2. **Edit tab → Character & expression.** The tool grid is clear and "Swap or restyle a character / change a face or
   pose" is exactly my job. But:
   - The **Character** mode prompt reads "Replace with …". When "Which character" is empty it silently drops the
     target. With a full form it worked.
   - The **Expression** mode gives a good prompt: "Change the expression/pose of the woman in the grey hat to:
     crying…". But it has **no picture slot for my model sheet**, **no mask**, and no "this character" link. Typing
     "see model sheet" into the prompt means nothing to the model.
   - The label says "Instruction sent to **banana2**", while the family says Banana 3. Which model runs?
   - As a node (`edit-character`) its inputs are only **Image** and **Extra notes (text)**. Dropping my
     **Character** wire on it was refused with the toast "Character & expression has no character input"
     (comic-09). That is the moment I'd give up.
3. **Edit a part → Paint mask.** The painter is good: Paint/Erase, brush size, Invert, Clear, "unpainted stays
   pixel-identical". My first stroke landed on the hat; Clear + repaint was easy. But:
   - It holds **one mask and one prompt**. I can't say "face → crying" and "body → smaller" in one go.
   - The inspector preview does not show the painted mask after "Use this mask"; only the text
     "Mask: painted" does.
   - A **"Brand colours (hex) and font style"** block sits under my face edit. It's noise for a comic panel.
   - "Make her 30 % smaller" is not an *edit a part* job: the whole figure moves and the background needs filling.
     No tool says "resize/move a subject inside the frame".
4. **Layers tab → Add layer** (Shape, Text, Draw, Image…, Include mask, Exclude mask, Filter, Empty group).
   This is the closest thing to "Sketch" + "regions with notes" today:
   - Shape layer: opacity, blend mode, Rectangle/Ellipse/Line/Arrow, fill, stroke colour, stroke width. Good.
   - The overlay drawn **on the node card is not lined up with the picture**: the rectangle spills past the
     picture's left and right edges (comic-06/07), while the inspector preview places it correctly.
   - There is **no instruction field on a region**. The only "note" is a **Text layer**, which gets **baked into
     the picture** ("Visible drawings, text, and shapes are baked into the picture the next generator receives, and
     the written notes go with the prompt"). I couldn't find where a "written note" that is *not* visible ink lives.
     The preview clipped my note to "NO".
5. **Full layer editor** (comic-08): select, pen, rect, ellipse, arrow, text, include mask, exclude mask, image
   collage, 6 ink swatches + a custom colour. I drew a red stick-figure pose. Missing for sketching: **no pen width,
   no per-stroke opacity, no eraser for ink, no undo button in view, no onion-skin/trace opacity for the picture
   underneath**. All strokes go into one "Drawing" layer. Above all, the pose is **baked as red ink**: nothing tells
   the generator "follow this pose, don't draw these lines". The "Drawing Studio" button also overlaps the close ✕
   at top right.
6. **Rough Sketch node** (`sketch-gen`) **generates** a sketch from text. It is not a place where I sketch.
   **Character node** (`character-profile`) takes a Script and outputs a character, with **no picture input**, so I
   can't put my model sheet in it. **Key Visual** takes Characters + References + Sketch + Storyboard frame, but it
   generates a new frame. It is not an edit that keeps the rest of my panel.

**Where I'm stuck:** I can change an emotion or paint one region, but I can't give the AI my model sheet, can't give
several regions their own instructions, can't make a pose sketch that acts as guidance, can't resize a character in
the frame, and can't run one fix across 20 panels.

## 3. Verdict per draft node (docs/w10-generate/DRAFT.md)

| Draft node | Verdict | Why (Malik) |
|---|---|---|
| 1 **Import** | **Keep, with fixes** | One node is fine, but name each picture properly (not "Import .png"). A *multi-picture* import of 20 panels must stay a **set I can iterate over**, keeping file order and the panel number from the file name (`ep04_p12.png` → "p12"). Add a "model sheet" kind, or let me tag pictures as *reference* vs *to edit*. |
| 2 **Prompt** | **Keep** | Variables `{name}` are useful: `{character}` cries in `{panel}`. Add **saved snippets** ("Nia face spec", "keep line weight") so 20 panels share one wording. "Improve with AI" must show the diff before replacing my words. |
| 3 **Sketch** | **Keep, but redefine** | It is a **guide**, not ink. It needs per-stroke **role** (pose / composition / silhouette / ink-to-keep), width, opacity, colour, eraser, undo, and the picture underneath at adjustable opacity. Output must be *guidance* (pose / lineart control) **plus** an optional "bake as ink". Today's Layers editor already has pen + colours: reuse it, don't build a third painter. |
| 4 **Layers / notes** (`annotate`) | **Most important for me. Keep and strengthen** | Each region = shape + **instruction + target character + strength**, and the notes are **never baked**. Region kinds: *change inside*, *keep exactly* (exclude), *move/scale this subject to here* (a target box). Must merge today's mask painter, Include/Exclude masks and Shape layers into one model. Must show numbered pins on the card that match the list. |
| 5 **Generate** | **Keep, but split the job** | One hub is too vague for edits. I need it to know it is **editing an existing picture** (keep everything not covered by a region) and not inventing a new one. It needs a **Character / Reference** input that edit nodes lack today, plus **Run over a set** (20 panels → 20 outputs, same seed and settings). Output name `{project}_{panel}_{change}_v{n}` and folder: yes. Preview of the exact prompt + cost: yes, **per panel and total**. |
| 6 **Organise / custom workflow** | **Keep** | "Fix Nia's face" saved as a block that I drop next to any panel is exactly how I'd work. It must expose *panel in*, *character in*, *picture out*, and remember settings. |

**Missing from the draft entirely:**
- **Character identity**: a *Character* node that holds pictures (model sheet, turnaround, expression sheet) and a
  locked description, with an output **every** picture node accepts. This is the #1 gap.
- **Batch/sequence**: run one chain over N panels and get a **contact sheet** to compare consistency.
- **Subject transform**: smaller/bigger/move a character, with the background filled in (an edit kind, not a prompt).
- **Compare / pick**: A/B or slider against the original panel before I accept a version.
- **Region-level "keep exact"** so lettering, speech bubbles and line art stay untouched.

**Confusing today:**
- "banana2" vs "Banana 3" labels on the same tool.
- "Rough Sketch" sounds like where I sketch, but it generates.
- "Character" node vs "Character & expression" tool vs "Character Sheet": three things, none connected.
- "Written notes go with the prompt": where are they? Only visible Text layers exist.

**What the card must show before I pay:**
1. The **source panel thumbnail with numbered region pins** (1 face → crying, 2 body → 70 %), lined up with the
   picture.
2. **Which character** it is locked to (avatar of the model sheet) and how many reference pictures go in.
3. **Mode**: *Edit (rest stays identical)* or *New picture*.
4. **Sketch guide** thumbnail + "pose guide, not ink".
5. **Batch count**: "20 panels × 1 = 20 pictures".
6. **Cost**: per picture and total, including the masked-2K and thinking surcharges (today's $0.07 shows this for
   one picture only).
7. **Output name + folder** preview (`ep04_p12_crying_v1.png → Project/Generated/ep04`).
8. **Exact prompt** expandable, with region notes inlined.

## 4. My ideal node chain

```
[Import · panels]  ──panels (image-set, ordered)───────────────┐
   kind: pictures · 20 · sorted by name · panel ids p01…p20     │
                                                                ▼
[Character · Nia] ──character (refs + locked text)──▶ [Annotate · panel regions] ──picture+regions──▶ [Generate · Edit panel] ──image-set──▶ [Compare / Pick] ──image──▶ (Project/Generated/ep04)
   in: pictures (model sheet, expressions)                ▲  in: picture | image-set              ▲ in: picture+regions, character(s),  in: originals + edits
   out: character                                          │  out: picture + regions[]             │ sketch guide, prompt               out: chosen versions
   settings: name, locked description,                     │  regions: box/lasso/brush             │ mode: Edit (keep rest) | New
   face/hair/outfit notes, "identity                       │  each: instruction, kind              │ model: Banana 3 (edit) default
   strength" (low/med/high)                                │  (change | keep exact | move-to),     │ run over: each panel in set
                                                           │  character link, strength             │ seed: fixed across set
[Sketch · pose guide] ──guide (image + role)───────────────┴───────────────────────────────────────┘ size: match source · count/panel: 2
   in: picture underneath (optional)                                                                  output name: {episode}_{panel}_{tag}_v{n}
   out: guide image (transparent) + role                                                              folder: Project/Generated/{episode}
   settings: role = pose | composition | ink-to-keep;                                                 shows: prompt, $/panel, $ total
   pen width 1–64, opacity 0–100, colour, eraser, undo,
   underlay opacity 0–100, onion-skin previous panel
[Prompt · "Nia crying"] ──text──▶ Generate
   "{character} is crying: tears, brows up, lips trembling. Keep pose, hat, lighting, line weight."
```

Node by node:

1. **Import** (`import`). Out: `image` (1) or `image-set` (many, **ordered**). Settings: sort by name/date, panel id
   from the file name, tag each picture **Edit** or **Reference**. Card: "Import · 20 panels · ep04_p01…p20".
2. **Character** (`character`, upgraded `character-profile`). In: `image-set` (model sheet / expressions) **or**
   pictures dropped straight on the card. Out: `character` = {name, reference pictures, locked description}.
   Settings: name, locked look text, identity strength. Card: avatar + "6 refs · locked".
3. **Sketch** (`sketch`). In: optional `image` underlay. Out: `guide` (transparent strokes + role) and optional
   `composite`. Settings: role per layer (pose / composition / silhouette / ink-to-keep), pen width, opacity, colour +
   picker from underlay, eraser, line/shape, undo/redo, underlay opacity, canvas = source size.
   Card: strokes over a faded underlay + role badge "POSE GUIDE".
4. **Annotate / Regions** (`annotate`). In: `image` or `image-set` (the same regions apply to every panel, or per
   panel). Out: `image` + `regions[]`. Each region: shape (box, ellipse, lasso, brush), **number**, **instruction**,
   **kind** (change inside · keep exact · move/scale subject → target box), optional **character** link,
   **strength**. Notes are never baked. Card: picture + numbered pins + list "1 face → crying · 2 Nia → 70 %, left".
5. **Prompt** (`prompt`). Out: `text`. Variables `{character}`, `{panel}`. Saved snippets.
6. **Generate** (`generate`), mode **Edit picture**. In: `image | image-set` (required), `regions`, `character`
   (multi), `guide` (multi), `text`, `refs`. Settings: model (Banana 3 edit default), keep-unmasked-identical ON, size =
   source, count per panel, seed locked across set, output name template, folder. Out: `image-set` (one per input
   panel, lineage to its source). Card: "20 panels × 2 = 40 · ≈ $2.80", the exact prompt for panel 1, name preview.
7. **Compare / Pick** (`compare`). In: originals + results. Out: chosen `image`(s). Slider / side-by-side, contact
   sheet of all 20 to check identity drift, "accept" writes the final file name.

Saved as the custom workflow **"Fix character in panels"** with border ports: *panels in*, *character in*,
*picture out*.

## 5. Top 10 requirements (ranked)

1. **MUST: Character input on every picture-edit / Generate node.** A `character` (with reference pictures) must be
   wireable into Character & expression, Edit a part and Generate. Today the drop is refused (comic-09).
2. **MUST: Character node holds pictures.** Model sheet / expression sheet / turnaround as references + a locked
   description, reused across all panels.
3. **MUST: Region notes = shape + instruction, never baked.** Several numbered regions per picture, each with its own
   instruction, kind (change / keep exact / move-scale) and optional character. One run handles all of them. Text
   notes must not end up as pixels (today they do).
4. **MUST: Sketch strokes are guidance, not ink.** A pose/composition role the generator follows, with pen width,
   opacity, colour, eraser, undo, and the underlay at adjustable opacity. "Bake as ink" only by explicit choice.
5. **MUST: Edit mode keeps the rest pixel-identical.** Generate must know it edits an existing panel: unmasked
   pixels, lettering and line art stay untouched. Today's mask painter promise is good; extend it to multi-region.
6. **MUST: Run over a set.** One chain over 20 ordered panels, seed and settings fixed, one output per panel with
   lineage, and cost shown per panel and in total before running.
7. **SHOULD: Subject transform.** "Make her smaller/bigger/move left" as a region kind (source box → target box) with
   the background filled in, not only prompt words.
8. **SHOULD: Compare & contact sheet.** Before/after slider and a grid of all panels' faces to catch identity drift,
   then accept/reject per panel.
9. **SHOULD: Card overlays line up and stay readable.** Regions/pins drawn in picture coordinates on the card (today
   they spill past the picture), and the mask shown on the preview after "Use this mask".
10. **SHOULD: Honest, comic-friendly naming.** Import cards titled after the file/panel (not "Import .png"), output
    names `{episode}_{panel}_{tag}_v{n}` into a chosen folder, one model label (no "banana2" on a Banana 3 tool),
    "Rough Sketch" renamed "AI sketch" so "Sketch" means hand drawing, and no Brand-colour block on face edits.
