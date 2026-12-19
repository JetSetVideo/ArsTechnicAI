# R17 — the Generate node, second pass (decoded ask, 2026-12-18)

User (voice-transcribed): "keep improving the software, especially the generation node … central to the application."
Process as R15/R16: decode → map (+ Google option inventory) → SPEC → lanes → blind + informed judges → fix → walk.
Baseline: R16 fix wave committed locally on top of d807c11 (pushed).

## Decoded items
- **GX-1 No price on the card.** The Generate card never shows a price (the toolbar Run already does). Subtitle = status · model.
  (Reverses R16 H3's price on the card — user's word.)
- **GX-2 Model = a button on the card.** The model name on the card is a clickable chip; it opens a small menu listing the models (the ones
  the key serves first, the others marked "not on your key"), with what each does (makes from words / edits pictures / max pictures /
  sizes). Picking one switches the card (1 undo step). The same chip sits at the top of the panel.
- **GX-3 Card fits its picture.** Double-click on a card corner = the card adapts to the generated picture's real ratio/size (shows the whole
  picture, no crop, no empty bands). Resizing the card by hand resizes the preview with it (preview scales, keeps the ratio).
- **GX-4 Top-left icon folds the card.** Clicking the card's top-left icon folds the card to its header and unfolds it (state shown on the
  icon, like group plates). Fit-to-content moves to the corner double-click (GX-3). (Reverses R15.2 SP-2 icon = fit — user's word.)
- **GX-5 The real prompt is visible.** The card shows the beginning of the exact prompt that will be sent (expanded @tags, wired text);
  the panel shows the full exact prompt at the TOP, open by default (not a collapsed "Show exact prompt").
- **GX-6 Defaults: PNG.** New Generate cards save PNG by default; other formats (WebP, JPEG…) and sizes are chips you can pick. Same for
  size: a clear default, the alternatives one click away.
- **GX-7 Browse the results on the card.** A strip/scrubber on the card to go through every picture this card made: which batch, when
  (date + time), where it is (Library / folder + file name), open in Explorer. Multiple pictures per run must be easy to find.
- **GX-8 Panel hierarchy.** Every panel section folds/unfolds (remembered per card type), with a clear order and visual hierarchy:
  1 What will be sent (exact prompt + pictures), 2 Inputs, 3 Model & picture options, 4 Output (format, size, name, where), 5 Results.
  Inputs grouped by kind with distinct looks: Text (prompts/scenes), Pictures (subject/reference), Sketch, Characters, Layers (overlay
  layers of an input picture), and earlier Results reused as inputs. Each role explained in one plain line.
- **GX-9 Every Nano Banana 3 / Nano Banana Pro option.** The node exposes every option Google documents for its image models (Nano
  Banana 3, Nano Banana Pro, Nano Banana 2): aspect ratios, image sizes (1K/2K/4K…), number of images, reference image limits (objects /
  people), thinking level, background, search grounding, safety, output mime type, text rendering/language, multi-turn edit… — verified
  against Google's current docs, no invented option, each mapped to the request body.
- **GX-10 R16 leftovers.** Role explanations; panel hint greys + Prompt "Save" button under 4.5:1; link wheel slices still stage-coloured;
  raw error text + single fix on a model failure; canvas lanes/plates stage tint (decide: neutral).

## Standing rules
Mouse-only proofs 1440×900 + 1280×720; one undo step per action with its label; never spend without price + confirm (toolbar); never re-pay
silently; workshop look; blind judges before/after; the user's real drafts read-only; no live paid call without the user's yes; push only
on the user's word.
