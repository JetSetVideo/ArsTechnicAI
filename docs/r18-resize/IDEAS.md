# R18 — IDEAS: how the Resize node should work (ideas lane, 2026-12-19)

Inputs: DRAFT.md (RS-1…RS-9), r16-generate/NODE-SENTENCE.md, r17-generate-node/{SPEC,GOOGLE-OPTIONS}.md, r15-character-flow/HISTORY.md
(P1–P14, standing rules). Repo HEAD `1daddb6`, read-only. No paid call, no key sent. Status: **proposal — the SPEC decides.**
Ranks: **V**alue / **C**ost (build) / **R**isk (spend, data, re-pay, perf) as H/M/L. **★ = minimum set for R18.**

## 0. What the code does today (facts the ideas rest on)

| Fact | Where | Why it matters |
|---|---|---|
| Three fit modes already exist: `extend` (model), `crop` (free), `fit` = letterbox with a colour (free) | lib/expand/resize.ts:37 `FIT_MODES` | RS-5 is mostly naming + a Zoom mode + a frame editor, not a new engine |
| Default model = `gemini-3-pro-image` (Nano Banana Pro, $0.134/picture at 1K **and** 2K) | lib/expand/prompt.ts:13-21 | the user's real card ran on Pro; NB3 2K = $0.0504 [PR] |
| Silent fall-through over every `EXPAND_MODELS` id | lib/expand/gemini.ts (`candidates`) | source of "Nano Banana Pro (fallback — the card asks for Nano Banana 2)" (RS-4); R17 rule at HEAD: refused option = 1 call + plain sentence, no fallback |
| Model frame = nearest of **10** ratios | lib/expand/geometry.ts:275 `MODEL_RATIOS` | NB3 / NB 2.1 / NB2 take **14** (1:4 4:1 1:8 8:1) [IG]; a 1584×396 LinkedIn banner (4:1) is generated as 21:9 and ~40 % is thrown away |
| Sends `temperature` ("Creativity") and `seed` | nodes/resize.ts Model section, gemini.ts | temperature is deprecated on NB3 and ignored on newer models; seed has no documented picture effect — both on R17's do-not-add list (S5: no fake option) |
| Toolbar quote prices every Resize as **NB2 2K × jobs × alternatives**, whatever the mode or model | lib/pipeline/runQuote.ts:178-184 | a free Crop/Fit card is quoted as paid; a Pro card is under-quoted (P2, P4) |
| No item ledger / `runKey` stamp on Resize versions; no `estimate` in `registerRunner('image-expand')` | lib/pipeline/runners/resize.ts:146 | Run again over an Import of N re-pays all N (P3) |
| Batch over an Import of N pictures already runs (one job per picture) | runners/resize.ts `wiredJobs` | multi-picture is there; it lacks pricing, freshness and per-picture framing |
| "Original pixels: Keep exact — paste the enlarged original back" + seam blend | resize.ts `ORIGINAL_PIXELS`, server.ts:311-330 | the app already guarantees the original survives without a model mask |

## 1. What Google documents (Extend = an edit with a bigger frame)

Google documents **no "outpaint" feature by name**. Extending = an image edit ([IG] "Image editing (text-and-image-to-image)") where
the picture sits on a larger canvas and `aspect_ratio` / `image_size` set the output frame; "by default, the model matches the output
image size to that of your input image" [IG §aspect-ratios]. The app supplies the grey canvas + words (prompt.ts) today.

| Model | Ratios for the frame | Output sizes | Keeps the original pixel-exact? | $ per Extend (2K) | Verdict for Extend |
|---|---|---|---|---|---|
| **Nano Banana 3** `gemini-nano-banana-3` | 14 (up to 8:1 / 1:8) | 1K 2K 4K 8K | **Yes, by hard mask** (white = new area): base PNG 512×512 … 2K patch budget, ≤ 8:1, mask same size [IG §hard-mask-editing] | $0.0504 (1K $0.0336; masked edits observed billed at 2K — repo note, not in docs) | **default** — cheapest, exact, widest ratios |
| Nano Banana 2.1 | 14 | 1K 2K 4K | no mask → paste-back + seam blend | $0.0504 | good second |
| Nano Banana 2 `gemini-3.1-flash-image` | 14 | 512 1K 2K 4K | paste-back | $0.101 | keep (served on older keys) |
| Nano Banana Pro `gemini-3-pro-image` | **10** (no 1:4 4:1 1:8 8:1) | 1K 2K 4K | paste-back | $0.134 (1K = 2K price) | "best quality" option, not default |
| NB2 Lite / NB 2.5 | 14 / 10 | 1K only | paste-back | $0.0336 / $0.039 | drafts only; hide 2K/4K when chosen |

Other documented NB3 tools that fit Resize (Interactions, image_config.task):
- **Direct upsampling** (`task:"upscale"`): 1–14 pictures → 2K / 4K / 8K, preserves composition and aspect ratio, **no text, no
  aspect_ratio** (400 if set), input 1:8…8:1, 8K needs a ≥ 2K-tier input [IG §direct-upsampling-rules]. = the honest "make Zoom/Scale
  sharp" step; already wired in lib/nb3/ops.ts.
- 8K Extend is not one call: a masked base is capped at the 2K patch budget → 8K = Extend at 2K + Upscale (2 calls, priced as 2). Later.

Sources: [IG] https://aistudio.google.com/docs/image-generation.md (fetched 2026-12-19; same page as ai.google.dev/gemini-api/docs/image-generation),
[PR] https://ai.google.dev/gemini-api/docs/pricing, plus GOOGLE-OPTIONS.md §2 tables.

## 2. How pro tools present reframing — patterns, not features

| Tool | What they do | Pattern worth taking | Source |
|---|---|---|---|
| Photoshop Generative Expand | Expand lives **inside the Crop tool**: drag handles outward → white area → Generative Expand; blank prompt allowed; model picker; 3 variations | **One frame gesture for crop and extend**; empty words = "continue what is there" | https://helpx.adobe.com/ie/photoshop/using/generative-expand.html · https://bwillcreative.com/how-to-use-generative-expand-in-photoshop |
| Lightroom Classic Crop | aspect presets menu, lock icon, **drag the photo inside the frame**, X swaps landscape/portrait, custom ratio saved to the menu | drag the picture, not the numbers; one key/button flips orientation | https://helpx.adobe.com/si/lightroom-classic/how-to/crop-straighten-photo.html |
| Figma image fill | Fill / **Fit** / Crop / Tile; Fit = whole image visible (may leave space), Fill = covers (clips) | warns us: "Fit" means *whole picture visible* to designers, while the user's RS-5 "Fit" = cut to shape → the sentence must spell the effect (*cut the edges* vs *add bands*) | https://help.figma.com/hc/en-us/articles/360041098433 |
| Canva Magic Expand / Magic Switch | "choose a size **or** drag any crop handle"; warns faces/hands/transparent pictures may extend badly; Magic Switch "resize one design into many for all channels" | size presets and free drag are the same control; honest warning about what extends badly; one source → many formats | https://www.canva.com/en_in/help/using-magic-expand/ · https://www.canva.com/pro/magic-resize/ |
| Adobe Express Resize | Expand image checkbox **on by default when the image qualifies**; Resize vs **Duplicate & Resize** (keeps the original); Results + Generate more + Keep/Discard | the paid fill is a checkbox on a resize, not a separate tool; never destroy the original (our versions already do this, P8) | https://helpx.adobe.com/si/express/web/image-creation-and-editing/generate-and-edit-with-ai/resize-with-expand.html · https://helpx.adobe.com/ae_en/express/web/image-creation-and-editing/edit-images/resize-image.html |
| Premiere / CapCut Auto Reframe | track the subject into a new aspect; target resolution remembered; "preview to confirm the main subject remains in the intended area" | **auto focus + a preview you correct by hand**; remember the last target | https://helpx.adobe.com/premiere/desktop/add-video-effects/commonly-used-effects/auto-reframe-overview.html · https://www.capcut.com/tools/auto-reframe |
| sharp (our engine) | `fit: cover` with `position: sharp.strategy.attention` (luminance frequency, saturation, **skin tones**) or `entropy` | a **free, local** auto focus for Fit/Zoom — no model call | https://sharp.pixelplumbing.com/api-resize |

Shared lesson: every tool shows **the frame on the picture** before anything is committed, and the paid fill is an *option of the
frame*, not a different product.

## 3. Ideas

### 3.1 Mode model — one frame, four verbs (RS-5)

The card holds ONE target frame (shape + size) and a **mode word** that says what happens where frame and picture disagree:

| Mode (sentence verb) | Frame vs picture | Engine | Cost | Sub-choice (dim default) |
|---|---|---|---|---|
| **Extend** | frame ⊇ picture; new area invented | model (default NB3, hard mask) | paid | *new area ‹continue the scene›* (today's `fillMode`), *words ‹…›* |
| **Fit** | frame ⊆ picture, as large as possible (cover) | sharp extract | free | *‹cut the edges›* / *‹keep it all, add bands ‹colour››* (today's letterbox `fit`) |
| **Zoom** | frame ⊆ picture, smaller, centred on a focus point | sharp extract | free | *‹×2›* zoom, *focus ‹auto›*; optional *sharpen with ‹Nano Banana 3›* (Upscale task, paid) when the crop has fewer pixels than the output |
| **Scale** | same shape, other pixels (1K/2K/4K/8K/exact/%) | sharp resize | free | when it enlarges > 1.5×: fact *"enlarged ×2.4 — soft"* + optional *sharpen with ‹NB3›* (paid) |

Rules:
- **I1 ★ Explicit mode, frame clamped to it.** In Fit/Zoom the frame cannot leave the picture; in Extend it must contain it. A drag never
  turns a free card into a paid one (P2 — Photoshop's "drag out = expand" is right for a one-off tool, wrong for a pipeline that Run all
  reaches). If the user drags past the edge in Fit, the edge glows and a chip offers *"Extend instead"* (one click = one undo step).
  V H · C M · R L.
- **I2 ★ Free modes never touch the model path**: no model chip, the word *free — no model* in its place; quote = $0, runs = local; the
  runner skips the spend guard. Fixes runQuote.ts:178. V H · C L · R L.
- **I3 ★ Mode keeps old cards**: `fit: extend|crop|fit` maps to Extend / Fit(cut) / Fit(bands); Zoom and Scale are new values; legacy
  `size` path untouched. V H · C L · R L (no key change for old cards).
- I4 "Smart fill" (cut what is too much, extend only what is missing, per format) — V M · C M · R M (spend depends on picture). **Later**.

### 3.2 Card face = the sentence (RS-2, RS-3, RS-4; NODE-SENTENCE S1–S4)

```
Extend ‹Louis-Robert-Car-Paris› to ‹16:9› ‹2K› with ‹Nano Banana 3›
new area ‹continue the scene› · original ‹kept pixel for pixel›
2048 × 1152 px · your 1344 × 756 → 90 % · 38 % new
[ preview: picture inside the dashed 16:9 frame, new area hatched ]
→ ‹Louis-Robert-Car-Paris_resize_v2›.png in ‹OneDrive/…/AI-Generated›
```
Free modes: `Fit ‹4 pictures› to ‹9:16› ‹1080 × 1920› · free` / `Zoom ×2 on ‹auto focus› at ‹1:1› ‹1K› · free` / `Scale to ‹4K› · free`.
- **I5 ★ Facts line replaces the catalog subtitle**: output px (tier, ratio) · source px → scale % · new area % (Extend) or cut % (Fit/Zoom)
  · warnings in plain words (*"enlarged ×2.4 — soft"*, *"masked edits come back at 2K"*). V H · C L · R L.
- **I6 ★ Every word is a chip** opening that one field (`requestGenerateField` pattern): mode, shape, size, model, new area, file, folder.
  V H · C M · R L.
- **I7 ★ Model chip = Generate's `ModelChip`** (menu with "≈ $x per picture", served first, refused option = plain sentence, no silent
  fallback). Pro stays in the menu, NB3 default. V H · C M · R M (needs an `image-expand` branch in `cardModel`/`modelMenuRows`).
- **I8 ★ No price, no Run on the card** (R17 L1, RS-3/RS-6): toolbar runs and prices. V H · C L · R L.
- **I9 ★ Preview before paying = the planned frame**: source + dashed frame + hatched new area (Extend) or dimmed cut area (Fit/Zoom),
  drawn client-side from `placementRect`/`coverage` (no request). After a run: the result (RS-1 fix first). V H · C L · R L.
- **I10 Exact free preview**: for Fit/Zoom/Scale the card shows the real output from `/api/expand/preview` (same sharp code that saves) —
  WYSIWYG at $0. V M · C M · R L (cache by params+source hash, debounce; never on keystroke at N=50).

### 3.3 Panel = the same sentence, expanded (Generate hierarchy, R17 L8)

1. **What will be made** (open): the facts line + the large frame editor (§3.4) + per-format rows when several (§3.5).
2. **Source**: the wired picture(s) with count (*"4 pictures from ‹Import›"*), or Pictures/folders paths (`sources`, sub-folders toggle).
3. **Frame & mode**: mode segmented control (Extend · Fit · Zoom · Scale), shape chips (14, per-model greyed with reason), size chips
   (1K 2K 4K 8K · exact · source), position (anchor grid + "drag on the picture"), Extend: new area, subject note, framing, words, avoid;
   Fit: cut/bands + colour; Zoom: ×, focus.
4. **Model** (Extend, or Sharpen on Zoom/Scale only): ModelChip + documented options only (NB3 thinking; no Creativity, no Seed).
5. **Output**: format, file name, where — **the same Output block as Generate** (Project folder / same folder / sub-folder / another
   folder) (RS-8). "Last saved" → Versions tab (RS-7).
- **I11 ★** this order + folds remembered per type (`usePanelSections('image-expand')`). V H · C M · R L.
- **I12 ★ Remove Creativity (temperature) and Seed**; Seam blend becomes automatic (shown only under "Details" for non-mask models).
  V M · C L · R L (S5; old values ignored, not sent → item keys must not include them for new cards).

### 3.4 Direct-manipulation frame editor (on the picture)

- **I13 ★ Drag the picture inside the frame** (Lightroom) — for Extend: where the original sits; for Fit/Zoom: what stays. Corner handles
  resize the frame with the ratio locked; a ⟲ button swaps landscape/portrait (Lightroom X — button, mouse-only); anchors snap (thirds,
  centre, edges). Whole drag = ONE undo step labelled *"Moved the frame on Resize"*. Builds on today's `placement` widget + `snapPlacement`.
  V H · C M · R L.
- **I14 Focus point** (Zoom/Fit, multi-format): a single draggable dot = what must stay in every format; default **Auto focus** = sharp
  `attention` (free, local, skin-tone aware). One dot drives every format's frame (§3.5). V H · C M · R L.
- **I15 Safe-area overlay per preset** (toggle, off by default): broadcast title/action safe 90 % / 93 % (SMPTE ST 2046-1, via
  https://nab.org/xert/scitech/2010/TVTechCheck/TV031510.asp) and a 9:16 "UI covers this" overlay (Reels ≈ 14 % top / 35 % bottom / 6 %
  sides per Meta's guidance as quoted by https://www.sharevia.co/blog/instagram-reels-safe-zone — **verify against Meta before shipping**,
  store numbers with source + date). Overlay only — never changes the output. V M · C L · R L (wrong numbers = misleading; date them).
- I16 Free-form frame drawn by drag (Canva "freeform area") — V L · C M · R L. Later; ratio presets + custom cover it.

### 3.5 Many formats at once, and batches

- **I17 Formats chip list**: *to ‹16:9› ‹9:16› ‹1:1›* — one source → N outputs, each a **version** of the card (newest first, one
  `batchRun` = ONE undo step) and its own file (`{ratio}` in the default name, so names never collide). Each format inherits mode + focus;
  a format row can override its frame (drag) or its mode (e.g. 16:9 Extend, 9:16 Fit). V H · C M · R M.
- **I18 ★ Priced once in the toolbar**: `registerRunner('image-expand', …, { estimate })` = Σ paid items only (Extend items × model price;
  Sharpen = upscale price; free items 0). *"Run selection · 3 formats × 4 pictures — 4 extends ≈ $0.20, 8 free"*. V H · C L · R L.
- **I19 ★ Item ledger like Generate** (`params.__made`, itemKey = source picture id + mode + frame + shape + size + model + words; never
  name/folder/format): Run again re-pays nothing that is saved; changed items only; `again` → confirm (P3, R16 FIX MONEY). Try 1 first
  works over pictures × formats. V H · C M · R H if skipped (re-pay over batches is the money bug).
- **I20 Batch over an Import of N**: already runs; add the count on the sentence (*‹4 pictures›*), a thumbnail strip in the editor to
  check/adjust each picture's frame (per-picture override stored by picture id; default = shared relative focus / Auto focus).
  V H · C M · R M (overrides must survive reordering → key by variant id).
- I21 Format packs (*"Social set: 1:1 + 4:5 + 9:16 + 16:9"*) as one chip — V M · C L · R L. Cheap once I17 exists.

### 3.6 Defaults (new cards only; stored on creation like R17 L6)

| Param | Default | Why |
|---|---|---|
| mode | **Fit** (always — no guessing from the picture) | free first; Extend is one click and its price shows in the model menu + toolbar (P2). Old cards keep `extend`. |
| shape | 16:9 | today's default; most common target |
| size | 2K | today's default; NB3 masked edits come back at 2K anyway |
| model (Extend) | NB3 if served, else cheapest served by `defaultImageModel` | $0.0504 vs Pro $0.134; only NB3 keeps pixels by mask |
| original pixels | kept pixel for pixel (mask on NB3, paste-back elsewhere) | the user's photo is never redrawn unless asked (P8) |
| focus | Auto (sharp attention) | free, subject-aware |
| new area | continue the scene | Photoshop: blank prompt = continue |
| output | PNG, Project folder, `{name}_{node}_v{v}_{w}x{h}` (+ `_{ratio}` with several formats) | aligned with Generate R17 L6 / RS-8 |
| alternatives | 1 | each is a paid call |

### 3.7 What NOT to add (keep it simple)

- No Creativity/temperature, no Seed, no `max_output_tokens`, no image-count field (R17 §5.12; not honoured or undocumented).
- No silent model fallback; no auto-switch to a paid mode by dragging (I1).
- No free-form rotation/straighten, no perspective/lens fixes — Drawing Studio / Edit tab territory (P6).
- No "content-aware fill" second engine (local inpainting) — one paid engine, one free engine.
- No per-platform export pipeline (upload to Instagram/TikTok), no auto-reframe for video — Film node's job.
- No 8K Extend in one click (needs Extend 2K + Upscale = 2 calls) until priced as two.
- No new node type: Resize stays `image-expand` (saved projects open); Crop/Zoom are modes, not cards.
- No safe-area numbers without a dated source; no guessing platform pixel sizes beyond today's `SIZE_PRESETS`.

## 4. Ranking (★ = minimum set for R18)

| # | Idea | V | C | R | R18 |
|---|---|---|---|---|---|
| RS-1 | Result shows wherever saved (record expand saves in `saved-outputs.jsonl`) | H | L | L | ★ (DRAFT) |
| I2 | Free modes: no model, $0 quote, honest `estimate` | H | L | L | ★ |
| I18 | Runner `estimate` = Σ paid items, mode/model aware | H | L | L | ★ |
| I19 | Item ledger: no silent re-pay over batches/formats | H | M | H if skipped | ★ |
| I1 | Explicit mode, frame clamped; "Extend instead" chip | H | M | L | ★ |
| I3 | Map old `fit` values; legacy path untouched | H | L | L | ★ |
| I5 | Facts line replaces subtitle | H | L | L | ★ |
| I8 | No price / Run on card or panel | H | L | L | ★ |
| I7 | Generate's ModelChip, NB3 default, no fallback | H | M | M | ★ |
| — | 14 model ratios for NB3/2.1/NB2 (`MODEL_RATIOS` per model) | M | L | L | ★ |
| I9 | Planned-frame preview before paying | H | L | L | ★ |
| I6 | Chips on every word | H | M | L | ★ |
| I11 | Panel order What/Source/Frame/Model/Output + Generate Output block | H | M | L | ★ |
| I12 | Remove Creativity + Seed; auto seam blend | M | L | L | ★ |
| I13 | Drag picture in frame, locked-ratio handles, ⟲ swap, 1 undo step | H | M | L | ★ |
| — | Zoom + Scale modes (sharp) | H | L | L | ★ |
| — | NB3 hard-mask Extend (pixel-exact, cheaper) | H | M | M (live probe on user's yes; base ≤ 2K budget) | ★ behind a fake-route test; live check only on yes |
| I14 | Focus point + Auto focus (sharp attention) | H | M | L | next (R18 if time) |
| I17 | Formats chip list (N versions) | H | M | M | next — needs I18/I19 first |
| I20 | Per-picture frame strip for Import batches | H | M | M | next |
| I10 | Exact free preview of the output | M | M | L (perf gate) | next |
| I15 | Safe-area overlays (dated sources) | M | L | L | next |
| I21 | Format packs | M | L | L | after I17 |
| — | Sharpen with NB3 Upscale on Zoom/Scale | M | M | M (paid; 8K needs 2K-tier input) | later |
| I4 | Smart fill (cut or extend per format) | M | M | M | later |
| I16 | Free-form frame | L | M | L | no |

**Minimum R18 set in one sentence:** the result shows; one card, four honest verbs (Extend paid on NB3 by mask, Fit/Zoom/Scale free);
the card face is the sentence with a facts line, a model chip and the planned frame; the panel follows Generate's order with Generate's
Output; the frame is dragged on the picture in one undo step; the toolbar prices only what calls a model and never re-pays a saved item.

## 5. Open questions for the SPEC
1. Default mode for a NEW card: **Fit (free)** proposed; the user's own scene used Extend — confirm.
2. "Fit" wording clash with Figma (Fit = whole picture visible): keep the user's word, spell the effect (*cut the edges* / *add bands*)?
3. NB3 mask Extend needs one live paid probe (≈ $0.05) on the user's yes: does the result stay pixel-exact and is it billed at 2K?
4. Multi-format outputs as versions of one card (proposed) vs one card per format (spawned) — versions keep one undo step and one quote.
