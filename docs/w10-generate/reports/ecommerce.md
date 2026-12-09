# W10 user agent — `ecommerce` (Jun, 27, small online shop)

Walk: 2026-12-09, HEAD as served on :3010, fresh Playwright context 1440×900, paid routes blocked
(`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)` → 418). €0 spent. Sandbox project
"W10 user ecommerce sandbox" (proj-a47157ad…), test batch = 4 PNG renamed `SKU101–104.png` + `SKU101_spec.txt` +
`SKU102_spec.pdf` in one folder. Sandbox draft, held-pictures record, 4 `imp-*-SKU10x.webp` + owner sidecars and the
batch folder are deleted.

Screenshots (this folder):
- `ecommerce-01-add-import.png` — Add node filtered by "import": 6 import nodes spread over 6 film-stage groups.
- `ecommerce-03-folder-chooser.png` — Folder… on Import References: 4 pictures listed, the .txt and .pdf silently gone.
- `ecommerce-04-imported-batch.png` — node renamed "Import .png", deck of 4, inspector grid with file names.
- `ecommerce-05-script-import.png` — Import Script: "Paste or upload screenplay" but only a paste box.
- `ecommerce-07-resize-inspector.png` — Resize: "Using the 4 wired pictures", Shape/Fit/Output size.
- `ecommerce-08-resize-save-naming.png` — Save: `{name}_white` → "SKU101_white.webp in ~/Desktop/shop".
- `ecommerce-09-resize-run-blocked.png` — "Expand & save" ran 4 calls at once, no confirm; per-file errors on the card.
- `ecommerce-10-cutout-background.png` — Cut out & background: Replace background, "≈ $0.07 · 1 call · 1 image",
  but "from: SKU101.png" only — the other 3 wired pictures are silently ignored.

---

## 1. Story & problems

I sell desk gadgets and small electronics. Every week a supplier sends me a folder: ~40 product photos (phone shots,
mixed light, sometimes a scratch or a smudged label), plus a spec sheet per product — usually a PDF, sometimes a .txt
or a CSV. Each file starts with the SKU (`SKU101.png`, `SKU101_back.jpg`, `SKU101_spec.pdf`).

For each SKU I need two kinds of AI work:

- **Read / analyse (picture → text)**: what is the product, what does the label say (model, capacity, CE marks),
  is there a defect (scratch, dent, dust, wrong colour vs spec), and then write **alt text** (≤125 chars) and a
  **product description** (title, 3 bullets, 80-word paragraph) using the spec sheet as facts. Output I can paste
  into Shopify: one CSV row per SKU.
- **Generate (picture → pictures)**: the *same* product (no redesign, label must stay readable) on **5 backgrounds**
  (white, marble, wood desk, lifestyle desk, gradient), **consistent lighting** across the 5 and across SKUs,
  **square 2K**, saved as **`{sku}_{bg}.webp` into a `shop/` folder** I upload as-is.

That is 40 × 5 = 200 images + 40 texts per week. My problems: (a) I can't babysit 200 single runs — I need one
batch; (b) I need to know the bill before I press anything (200 × $0.07 ≈ $14 is fine; a surprise 4K re-detail is not);
(c) file names are my database — a wrong name means a wrong product page; (d) a defective photo must be flagged,
not prettified by the AI and shipped.

## 2. What I tried today (mouse only) and where I got stuck

| Step | What happened | Verdict |
|---|---|---|
| Add node → "import" | 6 import nodes in 6 film groups (Moodboard/Script/World/Visuals/Motion/Audio). For "a folder of product photos" I had to guess between *Import References* and *Import Image*. Searching "pdf", "folder", "batch", "product", "describe", "analyse", "alt text" → **nothing**. | Stuck-ish: vocabulary is film-only |
| Import References → Folder… → my mixed folder | Nice chooser: tick/untick, ⇧-range, "4 selected". But **the .txt and .pdf vanished with no "2 files skipped" line**. Thumbnails were blank tiles in the headless browser (names only). | Works for pictures; silent drop of my spec sheets |
| Import 4 pictures | Pictures landed (webp copies, original names kept as labels: SKU101.png…). Card retitled **"Import .png"** (not "4 pictures"), subtitle SKU101, "1/4 · This one / All 4", deck badge 4. Explorer "Imports" folder still said **0**. In the headless run the first real mouse click on "Import 4 pictures" did nothing; a DOM click worked (possibly a harness quirk — flagging, not claiming). | OK, title tells the wrong thing |
| Spec sheets | Import Script says "Paste or upload screenplay" and its card says "Import in inspector", but the inspector has **only a paste box + Format (Fountain…)** — no upload. The only file picker that took my .txt was the **Explorer's upload** (it landed in Library as `SKU101_spec.txt`, browser-local) — and no node can read it from there. PDF: no route at all. | **Stuck** |
| Analyse picture → text | No node takes a picture and returns text. No describe / caption / OCR / defect / alt-text node. Text nodes (logline, script…) are screenplay-shaped. | **Stuck — the half of my job that is text is impossible** |
| Resize, wired from the 4-picture import (real mouse drag) | Toast "Using the 4 wired pictures" ✔. Shape 1:1, Fit = letterbox (free), Output 2K, Save to "Choose folder…" `~/Desktop/shop`, File name `{name}_white`, Format WebP → live preview **"→ SKU101_white.webp in ~/Desktop/shop"**. This is exactly the naming UX I want. | Best node today |
| …but | "Same folder as the original" / "Sub-folder beside the original" are **unavailable** for imported pictures (the import forgot the path). `{name}` is the whole stem (`SKU101_back` would give `SKU101_back_white`) — no `{sku}` = "text before the first _". No `{bg}`/variable token, so 5 backgrounds = 5 nodes with hand-typed suffixes. Preview shows only the first of 4 names. | Partial |
| Resize run button | Says **"Expand & save"** although the panel says "no AI call"; pressing it fired **4 POSTs at once with no confirm and no total** (blocked by me → card listed 4 per-file errors, good). For Extend mode the same button spends money with no "4 × ≈$x" line. | Cost missing on batch |
| Cut out & background (Banana 3), wired from the same 4-picture import | Replace background + "white marble tabletop, soft studio light from the left", Size 2K → **"Estimate ≈ $0.07 · 1 call · 1 image"**, prompt preview foldout. Good cost UX. **But "from: Import .png · SKU101.png" — 1 of 4.** Nothing on card or inspector says the other 3 are ignored. No name/folder/format fields: output would land as `nb3-*` in the project library. | Silent batch loss; no naming |
| Canvas | Wire from the import ran **behind** the Import Script and Resize cards; the "Film order" strip and the 312-px inspector eat a third of a 1440 screen for a job that has no film. | Noise for a shop |

Net: today I can import a folder of pictures and crop/letterbox them to `shop/SKU_x.webp` for free. I cannot read
labels, write a single word of copy, import a spec sheet, or generate 5 backgrounds × N products in one run with my
names.

## 3. Verdict per DRAFT node

1. **Import (unified)** — YES, and it fixes my first 5 minutes. Must: accept *folders* with mixed files and say what it
   did with each kind ("4 pictures · 2 documents (1 PDF, 1 TXT) · 0 skipped"); PDF/TXT/CSV/MD = **document** kind with
   text extracted (PDF text layer; scanned PDF → offer OCR with a price). "Mixed drops → one output per kind" is right;
   add **grouping by filename key** (SKU prefix) so picture + spec of the same product travel together as one *item*.
   Card title should be the count and kind ("Import · 4 pictures + 2 docs"), not "Import .png". Keep the original path
   so "Same folder"/"Sub-folder beside" work for imports.
2. **Prompt** — YES, small and essential. `{name}` variables are exactly what I need **if** they can be filled *per item*
   (`{sku}`, `{bg}`, `{spec}`) and if a variable can be a **list** (`bg = white | marble | wood | desk | gradient`) that
   multiplies runs. Negative "avoid" field: "do not change the label text, logo or product shape".
3. **Sketch** — not for me. Keep it optional; don't put it in the default e-commerce workflow.
4. **Layers / notes (annotate)** — useful for me only as **"protect this region"** (label, logo) and "fix this scratch".
   A *keep* region (never redraw) matters more to me than an instruction region.
5. **Generate (Image | Text)** — the right hub, but the draft is single-shot. Missing for me: (a) **Text mode that reads
   pictures** (vision → text) with output *formats*: plain, JSON fields, CSV row; (b) **batch semantics** — when a set of
   N pictures is wired, run N (× variables), never silently take the first; (c) **cost = items × variants × size** shown
   on the card and on the button, with a confirm above a threshold; (d) **consistency** controls — one shared lighting /
   style reference + seed across the whole batch; (e) naming template with **item variables** (`{sku}_{bg}`), folder,
   **format** (webp) and **collision rule** (Resize's "never overwrite, _2" is good); (f) "dry run" = shows the 200
   filenames + total price without calling a model.
6. **Organise / custom workflow** — YES. I'd save "Shop pack" once (Import → Analyse → Generate ×5 bg → Save) and reuse
   it every week with a new folder. Exposed inputs: folder, backgrounds list, size. Needs a **one-button weekly run** with
   the cost line, not a pipeline I re-wire.

Also: the Add-node menu needs **job words** (product, catalogue, background, alt text, describe, batch, PDF) or a
"Shop" group; the film stages (Script/World/Motion) are noise for me.

## 4. Ideal node chain

```
[Import · folder]  ~/Supplier/2026-W50/   → "40 items · 40 pictures + 38 docs · 2 skipped (.DS_Store)"
   │ group by: filename key  {sku} = text before first "_"
   ├─ items (picture + spec text per SKU)
   ▼
[Generate · Text]  "Analyse product"   (vision)                      cost line: ≈ $x × 40 (price not measured)
   in: item.picture, item.spec  ·  Prompt: "Describe product, read label, list defects; facts from spec only"
   out: JSON {title, label_text, defects[], alt_text≤125, bullets[3], description≈80w}
   ├──► [Check · defects]  defects ≠ [] → hold item, flag on card ("3 items need a look")  ─► (me)
   ├──► [Save text]  shop/products.csv  (one row per {sku})  +  shop/{sku}.json
   ▼
[Prompt]  bg = white | marble | oak desk | lifestyle desk | soft gradient   (list variable → ×5)
          "Same product, unchanged label and shape, on {bg}; soft key light from left, 45°, shadow under"
          avoid: "changing text, logo, colour, proportions"
   ▼
[Annotate · keep]  (optional, per item) protect label/logo region
   ▼
[Generate · Image]  Banana 3 · 1:1 · 2K · 1 variant · seed locked · lighting ref = item 1 output (consistency)
   batch: 40 items × 5 bg = 200 calls  ·  "≈ $14.00 · 200 images"  · [Dry run] [Run 1 item first] [Run all]
   name:  {sku}_{bg}.webp     folder: <project>/shop/     on clash: add _2
   ▼
[Contact sheet / Review]  grid per SKU (5 bg), approve / redo one, label-text diff vs analysed label_text
```

Saved as custom workflow **"Shop pack"** with exposed inputs: folder, bg list, size, model.

## 5. Top 10 requirements

| # | Level | Requirement | Why / evidence today |
|---|---|---|---|
| 1 | MUST | **Wired picture sets run as a batch everywhere** (N pictures → N runs), and any node that uses only one says so on the card ("uses 1 of 4"). | Cut out & background showed "from: SKU101.png" with 4 wired, no warning (shot 10); Resize already does "Using the 4 wired pictures". |
| 2 | MUST | **Generate · Text mode that reads pictures** (vision → text) with structured output (fields/JSON/CSV row) for describe, label OCR, defects, alt text, product copy. | No picture→text node exists; searches "describe/analyse/caption/alt text" return nothing. |
| 3 | MUST | **Cost before running on every paid run, multiplied by batch** (items × variables × variants × size), on the button, plus confirm above a user threshold. | Banana 3 shows "≈ $0.07 · 1 call" (good); Resize "Expand & save" fired 4 calls with no total/confirm (shot 09). |
| 4 | MUST | **Unified Import accepts folders with mixed types and reports every file**: "40 pictures · 38 documents · 2 skipped (why)". PDF/TXT/CSV/MD → document kind with extracted text. | Folder of 4 PNG + TXT + PDF → chooser listed 4, dropped 2 silently (shot 03); Import Script has no upload (shot 05). |
| 5 | MUST | **Output naming with item variables + folder + format** on Generate: `{sku}_{bg}.webp` into `shop/`, live preview of the first *and* the count ("+199 more"), never overwrite. | Resize's live preview "→ SKU101_white.webp in ~/Desktop/shop" is the model to copy (shot 08); Banana 3 nodes have no name/folder/format. |
| 6 | MUST | **Product fidelity guard**: "keep" region / "don't change label, logo, shape, colour" enforced by default for product shots, and a post-check that compares label text before/after. | Shop images with altered labels are unusable and a legal risk. |
| 7 | SHOULD | **Group files by a key** (`{sku}` = filename prefix, configurable) so picture + back shot + spec travel as one item through the chain. | Supplier folders are SKU-prefixed; today every picture is an anonymous variant. |
| 8 | SHOULD | **List variables multiply runs** (`bg = white \| marble \| …` → ×5) instead of 5 copies of the node. | Resize needs one node per suffix today (no `{bg}` token). |
| 9 | SHOULD | **Batch consistency**: one shared light/style reference + locked seed across all items; "run 1 item first" preview before "run all". | 200 images must look like one catalogue. |
| 10 | SHOULD | **Shop vocabulary + reusable "Shop pack" workflow**: Add-node search finds product/catalogue/background/alt text/PDF/batch; save the chain as a custom workflow with exposed folder/bg list; keep imported pictures' original path so "same folder / sub-folder beside original" work. | Menu is film-stage only (shot 01); Resize's "Same folder as the original — unavailable" for imports (shot 08). |
