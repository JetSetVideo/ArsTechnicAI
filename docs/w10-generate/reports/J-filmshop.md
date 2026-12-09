# W10 judge: `filmmaker` (Ana) + `ecommerce` (Jun)

Walk date 2026-12-09. Dev server :3010. Fresh Playwright context, 1440×900, mostly mouse: Add node clicks, card and inspector clicks, typing, port-to-port drags, header drags, shift-select, file choosers.
- Sandbox: "W10 judge film-shop sandbox" (proj-8812b066…).
- Paid routes were never forwarded. `/api/pipeline/generate` was FULFILLED by a page route with a fake 64 px PNG or fake text, so the real save path ran (`/api/pipeline/save-output`). `/api/(nb3/|expand/|draw/edit|generate)` got 418.
- Call counts come from an init-script `fetch` wrapper.
- The context picked up a real Google key from settings. My first 4 image calls carried it, and the route refused them locally. Nothing reached Google: **$0 spent**.
- Test files are in `~/.hermes/cache/scratch/j-film/`:
  - `shop/` = SKU101–104.png (4 distinct `gen_*` copies), `SKU101_spec.txt` and `SKU102_spec.pdf` (from cupsfilter).
  - `ref_scout.png` is the reference picture.

Screenshots are in `artifacts/w10-generate/J/filmshop-NN-*.png` (judged with vision). Key ones:
- 04 prompt panel
- 06 sketch editor
- 12 wired chain
- 13 Generate names + cost
- 14 exact prompt
- 15 4 takes
- 16 text generate
- 21 save-workflow dialog
- 22/23 two inserts
- 30 folder import
- 33 alt-text panel
- 35 image cost
- 36 confirm
- 38 Run-pipeline guard
- 40/41/42 Shop pack (blocked)
- 43 Shop pack run first

## What happened (evidence)

**Ana**
- **Add node:** "prompt" → Prompt + Prompt Lab (AI); "sketch" → Sketch + AI rough sketch; "generate" → **Generate Moodboard listed first**, then Generate and Key Visual ("banana2 hero frame" jargon is still there).
- **Prompt (typed):** `{scene} shot 3: Mara at the rain-streaked window, back to camera, {lens}, night, small in frame` + Avoid. "+ list" buttons were offered for each `{var}`. Lists: `scene = S01`, `lens = 35mm`. Preview "1 run · scene × 1 · lens × 1 · Sent as S01 shot 3 … 35mm …". The store holds one version.
- **Import:** Files… on the inspector → `ref_scout.png`. Card shows "Picture · 1 PNG · 1920 × 1080 px · original kept".
- **Sketch:** 16:9 picked, then "Start drawing". Editor tools: brush/eraser/line/eyedropper, width, opacity, colours, undo/redo/clear, Guide/Ink. I drew 3 strokes and pressed "Save sketch", which wrote `imp-…-Sketch-sketch.webp` and `…-sketch-over-picture.webp`.
  - **The editor canvas is 1600×900 drawn into a 1018×769 box (`object-fit: fill`), so the frame is stretched while drawing.**
  - No thirds or safe-frame guides.
- **Wiring:** 5 wires by mouse drag (Prompt→Prompts, Import→Pictures, Sketch→Sketch, Prompt→Text-Generate, Generate→Text-Generate.Pictures). All 5 connected on the first try once the cards were moved clear of the inspector.
- **Generate (image) settings:** 16:9, 2K, "How many each" 4 (keyboard on slider), name `{scene}_shot03_v{n}`, sub-folder `Boards/S01/`.
  - Panel: "1 × 1 × 4 = 4 runs", first `Boards_S01-S01_shot03_v1.webp` … last `…_v4.webp`, "in W10 judge film-shop sandbox/Generated · never overwrites", buttons "Run first item · ≈ $0.10" / "Run all · 4 runs · ≈ $0.41".
  - Show exact prompt lists both pictures with their roles: ref = subject by default; I clicked the Location chip.
- **Run all (no confirm, under $1):** 4 × generate + 4 × save-output. Files `Boards_S01-S01_shot03_v1…v4.webp` came back HTTP 200.
  - **Run first item again → `Boards_S01-S01_shot03_v1_2.webp`, not v5.**
- **Generate (text):** Text mode with 8 presets (incl. Shot description, Dialogue variants). Out port type = `text`. Name `{scene}_shot03_desc`. "1 × 1 × 1 = 1 run · ≈ $0.0032". It saved `S01_shot03_desc.txt`. 5 takes were wired but it used 1, and no "uses 1 of 5" note was shown.
- **Group:** shift-click selection was flaky (a shift-click toggled a card off, so the first group held 3 of 5 cards). A shift-drag selected all 5 → Group. Group tools include "Save as workflow".
  - Dialog: "No wire crosses this group's border yet · Show 17 open ports inside · Keep values off". Saved "Ana shot block J" with a toast.
- **Add node → MY WORKFLOWS → "Ana shot block J · 5 cards", inserted twice:** 3 plates stacked vertically, no overlap (gaps ≥114 px). Prompt text was emptied and pictures/sketch were dropped. But:
  - **The name template stays `{scene}_shot03_v{n}`.**
  - The lists `scene = S01`, `lens = 35mm` are kept.
  - **The empty Import is still titled "ref_scout.png".**
  - Nothing numbers shots 4 and 5.
  - The inserts landed above the viewport without being revealed.

**Jun**
- **Add node search:** "product", "alt text", "background", "pdf" and "batch" now return Import/Generate/Cut out etc.
- **Import → Folder… (inspector) → `shop/`:** "Import · 4 pictures" (4 PNG, 1024 × 1024) + "Import · 2 documents" (1 TXT · 1 PDF, PDF text read), grouped in plate "shop". 6 upload calls.
  - The plate landed under the Film order strip.
  - **The card-face "Folder…" button sat at y=779, under the Film order strip; clicking it never opened a chooser (8 s timeout).**
- **Generate Text:** alt + JSON fields `alt_text, title`, `{sku}_alt`, sub-folder `shop/`. Panel: "4 × 1 × 1 = 4 runs · ≈ $0.01", first `shop-SKU101_alt.json`, last `shop-SKU104_alt.json`.
  - Exact prompt: "Documents: — Import · 2 documents: SKU101 Desk lamp …", **the same spec text for every picture**.
  - Run all: 4 text + 4 save calls. Four .json files saved as pretty JSON.
- **Prompt:** `… on a {bg} background …`, list `bg = white | marble | oak` → "3 runs · bg × 3".
- **Generate Image:** 1:1, 2K, `{sku}_{bg}`, `shop/` → "4 × 3 × 1 = 12 runs", first `shop-SKU101_white.webp`, last `shop-SKU104_oak.webp (+11 more)`, "Run all · 12 runs · ≈ $1.22".
  - **Run all → dialog "Spend ≈ $1.22 on 12 runs? That is over your $1.00 limit … Files go to …" [Cancel] [Spend ≈ $1.22]. Cancel → 0 calls.**
  - **Run first item → 1 generate + 1 save (`shop-SKU101_white.webp`, vars {bg: white}).** This is one run, not "one item across all backgrounds".
- **Toolbar Run pipeline:** the image node was refused before any fetch ("Not run: … ≈ $1.22 is over your $1.00 limit … nothing was sent or spent"). **But it silently re-ran the already-done text node: 4 more paid calls → `shop-SKU10x_alt_2.json`.** There was no total dialog.
- **Workflows → "shop" → click "Shop pack" (one click inserts it):** plate "Shop pack" = Import (pictures) + Prompt (`bg` list, text filled) + Generate (Nano Banana 3, `{name}_{bg}_{n}`, "Sub-folder beside the picture", `shop/`, 1K) + Generate text (alt, plain, `{project}_{node}_{n}`). It landed bottom-right, under the inspector and the Film order strip.
  - Folder… into its Import → 4 pictures + new "Import · 2 documents"; the Import was moved into a new "shop" plate.
  - **Generate: "Prompts: 'Prompt' is wired but empty — write or run it first. Nothing was sent." Both Run buttons are disabled.** The Prompt has text in params but 0 versions.
  - Typing one space + backspace in the prompt created a version and unblocked it: "Run first item · ≈ $0.04 / Run all · 12 runs · ≈ $0.43". Run first item → 1 `/api/nb3/run` call (418 by me).

## Ana — top-10 requirements

| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Plain Prompt node (text, Avoid, `{vars}`, findable, AI opt-in) | **MET** | Found by "prompt"; text + Avoid typed; "+ list" per variable; preview "Sent as S01 shot 3 … 35mm"; one version (shot 04). Improve-with-AI not re-tested here (authoring lane showed the diff). |
| 2 | Output name template + folder, first/last preview, v{n} continues, never overwrite | **PARTLY** | Template + first/last preview + `_2` collision work (shot 13). The sub-folder becomes a **name prefix** (`Boards_S01-S01_shot03_v1.webp`, flat in `<project>/Generated`). Re-run gives `…_v1_2`, not v5. No `{shot:02}` padding token. |
| 3 | Cost before spend + one total for Run group / pipeline | **PARTLY** | Card + buttons show "4 runs · ≈ $0.41". The confirm above the limit works (Jun). **Run pipeline shows no total and re-runs done paid nodes** (4 extra text calls). |
| 4 | Hand-drawn Sketch (tools, ratio lock, guides, trace, strength) | **PARTLY** | All tools present; 16:9 locked once drawn; "Follow the sketch" slider on Generate; guide/ink roles. **Canvas shown stretched** (1600×900 into 1018×769, fill). No thirds/safe-frame guides. Underlay is possible but not tried. |
| 5 | Readiness checks + exact prompt preview | **MET** | Wired-but-empty input blocks with a message and disabled buttons (shot 42). Text card "1 run · 1 to fix" before the image ran. "Show exact prompt + 2 pictures" lists order + roles (shot 14). |
| 6 | Group → Save as block, insert into free space, auto `{shot}`, empty inputs, saved off-browser | **PARTLY** | Save as workflow → `.ars-data/workflows`, listed in Add node; 2 inserts, no overlap, prompt/pictures emptied. **No `{shot}` increment: the copies keep `{scene}_shot03_v{n}`.** No exposed-field form. The empty Import keeps the "ref_scout.png" title. Inserts land off-view. |
| 7 | Generate · Text with film presets, typed output, versioned, named | **MET** | Pictures/Text switch; out port `text`; Shot description / Dialogue variants presets; `S01_shot03_desc.txt` saved and versioned (shot 17). |
| 8 | Linked block instances | **NOT MET** | Out of scope (W11). The copies are independent. |
| 9 | Flow-ordered layouts, generator always visible | **NOT MET (as observed)** | Not re-tested: Column/Row exist. Observed: 4 new cards placed in a row running off-screen left (Prompt at x −831 at 140 %); Generate hidden under the inspector; the Import card grew over the Sketch card after import (overlap: true). |
| 10 | Reliable Import + role per picture | **PARTLY** | Files…/Folder… in the inspector work; role chips Subject/Reference/Style/Location work (default Subject for a location photo). The card-face Folder… sits under the Film order strip and is dead there. |

## Jun — top-10 requirements

| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Wired sets run as a batch; "uses 1 of N" | **MET (Generate)** | 4 pictures → 4 alt runs; 4 × 3 → 12 image runs. Counted calls: 4+4, and 1+1 for first item. W9 chip not re-tested. |
| 2 | Text mode reads pictures, structured output | **MET** | Alt ≤125 + JSON fields → 4 pretty `.json` files (shot 34); exact prompt asks for ONLY JSON with the keys. |
| 3 | Cost × batch on the button + confirm above the limit | **MET (node) / PARTLY (pipeline)** | "Run all · 12 runs · ≈ $1.22" → "Spend ≈ $1.22 on 12 runs?" → Cancel = 0 calls (shot 36). Run pipeline refused the image node, but re-spent on the text node with no total. |
| 4 | Mixed folder import reports every file; docs read | **MET** | "Import · 4 pictures" + "Import · 2 documents (1 TXT · 1 PDF)", PDF text read, plate "shop" (shot 30). The skipped line was not exercised (0 skipped). |
| 5 | Naming `{sku}_{bg}` + folder + format, preview first + count | **PARTLY** | `{sku}_{bg}` + "(+11 more)" + WebP work. `shop/` becomes a prefix (`shop-SKU101_white.webp` in `<project>/Generated`). Shop pack's "Sub-folder beside the picture" cannot work for imports. |
| 6 | Product fidelity guard | **PARTLY** | Avoid text + "subject — keep its identity, shape, printed text and colours" in the exact prompt. No default keep-region, no label post-check. |
| 7 | Group files by key (picture + spec per SKU) | **NOT MET** | The same spec text is attached to all 4 pictures (SKU101 spec sent with SKU104). |
| 8 | List variables multiply runs | **MET** | `bg = white \| marble \| oak` → ×3 → names per bg (shot 35). |
| 9 | Batch consistency + "run 1 item first" | **PARTLY** | "Same seed for the whole batch" toggle exists (seed not sent to Gemini, per the generate handoff). **Run first item = 1 run** (SKU101 × white), not SKU101 × all backgrounds. |
| 10 | Shop vocabulary + reusable "Shop pack" | **PARTLY** | Searches now hit. Shop pack exists but is **blocked out of the box** (Prompt has no version). Its names `{name}_{bg}_{n}` ≠ `{sku}_{bg}`; text node is plain + `{project}_{node}_{n}`, not saved to shop/. A mixed folder moves its Import into a new plate. |

## Blocking defects, ranked

1. **Shop pack starter is dead on arrival.**
   - Repro: Workflows → search "shop" → click Shop pack → Folder… on its Import → open its Generate. The panel shows "Prompts: 'Prompt' is wired but empty", and Run first / Run all are disabled. The Prompt node has `params.text` + `lists.bg` but `variants.length === 0`.
   - Fix: when a blueprint/workflow inserts a `prompt` with text, add its version (as typing does). Or have `generatePlan` read an `author` Prompt's params when it has no version.
2. **Workflow inserts copy the previous shot's file names.**
   - Repro: Save a group whose Generate name is `{scene}_shot03_v{n}`, then insert it twice. Both copies keep `shot03`, so shots 4/5 write `S01_shot03_v1_2…` (wrong names = wrong edit). Empty copied Imports keep the old title "ref_scout.png".
   - Fix: a `{shot}` token / exposed per-instance field that auto-increments on insert, or treat `nameTemplate` as per-shot in `emptyPerShotValues`. Reset Import `autoTitle` to "Import" when emptied.
3. **Run pipeline re-spends with no total.**
   - Repro: run the alt-text Generate (4 runs), then press toolbar Run pipeline. It makes 4 more paid text calls (`*_alt_2.json`). Only the over-limit node is refused. No summed confirm.
   - Fix: a pre-flight that sums every paid node's `generatePlan` scope → one "Spend ≈ $X on N runs" dialog. Skip nodes that are done and whose inputs/params are unchanged.
4. **Sub-folder is only a name prefix, and v{n} restarts.**
   - Repro: sub-folder `Boards/S01/` gives `public/generated/Boards_S01-S01_shot03_v1.webp`; `shop/` gives `shop-SKU101_white.webp`. A re-run gives `v1_2`, not v5.
   - Fix: write into a real per-project folder tree (`<project>/Boards/S01/`, listed by Explorer). Make `{n}` continue from the highest existing number for the same stem.
5. **Spec documents are not matched to their pictures.**
   - Repro: Import a folder with SKU101–104.png + SKU101_spec.txt + SKU102_spec.pdf, wire Pictures + Documents into Generate Text. Show exact prompt for run 4 (SKU104) contains SKU101's spec.
   - Fix: `groupByKey` (`{sku}` prefix) to pair docs per item. Until then, a card/panel warning "1 document attached to all 4 runs — not matched by name".
6. **The sketch editor stretches the frame.**
   - Repro: Sketch → ratio 16:9 → Start drawing. `canvas.width/height` = 1600×900, but its box is 1018×769 with `object-fit: fill`, so strokes are drawn into a distorted 4:3 view of a 16:9 frame.
   - Fix: size the canvas box by aspect ratio (CSS `aspect-ratio` + contain inside the body) and re-measure after the ratio changes. Add thirds / safe-frame guides.

Also seen (not blocking):
- Card-face buttons under the Film order strip are dead (Folder… at y=779).
- New cards and imported plates land off-view or under the inspector; the Import card grows over its neighbour.
- "Run first item" runs 1 run, not one item × all list values.
- The text Generate used 1 of 5 wired takes with no "uses 1 of 5" note.
- Add node "generate" lists Generate Moodboard first.
- Key Visual still says "banana2".
- The "Expand to fit content" icon is easily taken for fit-view, and there is no fit-view button.
- Shift-click selection toggled a card off once (the first group held 3 of 5 cards).

## Cleanup (verified)
- Workflow `wf-mxgjvp1i-2m0xv77s` deleted (DELETE 200) and the empty `.ars-data/workflows` dir removed.
- Sandbox draft + held-pictures for proj-8812b066… deleted.
- 24 new files in `public/generated` (4 takes + `_2`, desc.txt, 8 alt .json, `shop-SKU101_white.webp`, 6 imports, 2 sketch files, ref) plus 24 owner sidecars deleted. Every one was verified as owned by the sandbox id. `ls` diff vs before = empty.
- Playwright context closed. Only the shared telemetry log remains.
- No source edited.
