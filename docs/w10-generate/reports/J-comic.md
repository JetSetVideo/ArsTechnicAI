# W10 judge — user `comic` (Malik, webtoon artist) — re-walk with the new nodes

Walk: 2026-12-09, :3010, fresh Playwright context 1440×900, real mouse/keyboard (file chooser, port drags, region
boxes, sketch strokes, marquee + ⌘G). Paid routes: `/api/nb3/run` and `/api/pipeline/generate` were FULFILLED locally
with a fake picture (`/generated/jcomic-fake-result.png`, 432×768), `/api/(expand/|draw/edit|generate)` → 418.
**No paid call was made** (init-script fetch log: 4× `/api/nb3/run` + 4× `/api/pipeline/save-output`, all local).
Sandbox "W10 judge comic sandbox" (proj-57d007c9…). Panels: `ep04_p11.png`, `ep04_p12.png` (1080×1920),
`ep04_p13.png` (1024×1024); reference `nia_model_sheet.png` — copies of `public/generated/gen_*.png` in
`~/.hermes/cache/scratch/j-comic/`.

Screenshots: `artifacts/w10-generate/J/comic-NN-*.png` (judged with vision; key ones cited below).

## What I did (as Malik)
1. Home → New project → **Choose a starting workflow → "Fix a character in panels"** (02–05): inserts a plate with
   Import(pictures) + Import(picture) + Character + Prompt → Generate (Nano Banana 3, roles panels=Subject,
   ref=Reference, name `{name}_fixed_{n}`). Card badge "MIXED"; thumbnail is a coat turnaround, not panels.
2. Import card **Files…** → 3 panels (06): title "Import · 3 pictures", chips "Pictures · 3 · 3 PNG · 1080 × 1920 px ·
   original kept", order kept (p11, p12, p13). Second Import → model sheet: title `nia_model_sheet.png`.
3. Character card (07/08): Name "Nia", Appearance text, Apply → one text version. **No picture slot.**
4. Prompt (09/10): replaced the starter text with `{character} is crying… Keep the pose, hat, lighting, lettering and
   line weight of each panel.` → a `character` text port appears, preview warns "Still empty: {character}".
   Dragged the **Character** output onto `{character}` → refused (11/12) with the toast
   *"Prompt has no character input — It accepts context, character."* Workaround: list `character = Nia`
   (preview "1 run · character × 1", sent as "Nia is crying…").
5. Add node "annotate"/"sketch" (13/14: search shows "Sketch · Draw by hand · pose, layout or ink" and
   "AI rough sketch"), then mouse-wired panels → Annotate.Picture, panels → Sketch.Underlay, Annotate → Generate
   "Picture + notes", Sketch → Generate "Sketch" (15/16): all 4 accepted.
6. **Annotate** large editor (17–22): box on the lettering strip → *Keep exactly*; box on the figure → *Move / scale
   to box* + dashed "3 → here" target dragged left; box on the face → "Nia cries: tears on both cheeks…" strength
   80 %. My first face box missed; I could **not drag it** because it sat inside the figure box: the drag moved the
   outer region every time, even after selecting "Region 1" in the list (19, 21). Deleted it and redrew → regions
   renumbered 1 keep · 2 move · 3 change. Editor used **only panel p11** of the 3 wired, with no notice.
7. **Sketch** (24–26): red pose stick figure, width 12 → 4, opacity 80 % → 40 %, blue composition line, eraser,
   underlay 30 %, role **Guide (pose / layout)** default with "Generate follows this pose / layout and never draws
   these lines". Save → `…-Sketch-sketch.webp` + `…-sketch-over-picture.webp` (900×1600), card badge
   "Pose / layout guide".
8. **Generate** (27–31): inputs list shows Prompts, both picture wires with role chips, Sketch, Picture + notes (3
   region lines), Characters (text). Name template typed `{name}_fixed_v{n}` → preview
   "→ ep04_p11_fixed_v1.webp … ep04_p13_fixed_v3.webp (+2 more) in W10 judge comic sandbox/Generated".
   Batch "3 × 1 × 1 = 3 runs", warning *"Regions from 'Annotate' apply to every picture of the set."*,
   **Show exact prompt + 3 pictures** with thumbnails (p11 subject · Sketch · model sheet reference), "≈ $0.04 per
   run", **Run all · 3 runs · ≈ $0.12** → 3 files `ep04_p11_fixed_v1.webp`, `ep04_p12_fixed_v2.webp`,
   `ep04_p13_fixed_v3.webp` + owner sidecars; then **Run first item** → `ep04_p11_fixed_v1_2.webp` (never overwrites).
   Captured request body of `/api/nb3/run`: keys `apiKey, op, image, refs` — **no `mask`**, op has no seed.
   Version lineage `meta.from` = panel, sketch, model sheet — **not** Annotate, **not** Character.
9. **Save as workflow** (32–42): Annotate/Sketch added by Add node landed visually inside the starter plate but were
   not members; dragging them inside did not join. Ungroup → marquee all 7 → ⌘G → rename "Fix Nia's face" → Save as
   workflow: "No wire crosses this group's border yet", open ports = Character.Script, Prompt.Context,
   Generate.Location/Style/Palette/Documents (in) and Generate.Picture, Sketch+picture (out). **No "panels in" /
   "character in"** possible. Ticked "Sends Picture", saved (toast). Add node → MY WORKFLOWS "Fix Nia's face · 7 cards ·
   sends Picture" → inserted beside the original without overlap (42); copy's Imports are empty but still titled
   "Import · 3 pictures" / "nia_model_sheet.png"; Prompt text emptied; Character name/appearance and `character = Nia`
   list kept.

## Top-10 requirements (users/comic.md §5)

| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Character input on every picture-edit / Generate node | **PARTLY** | Generate has a **Characters** port; the starter wires Character → it (05). Prompt `{character}` refuses the Character wire with a self-contradictory toast (12). W9 `edit-character` still `inputs: [image, notes]` (lib/pipeline/nodes/editNodes.ts:46). |
| 2 | Character node holds pictures (model sheet) + locked description | **NOT MET** | Character inspector = Identity / Look / Inner life / Voice only (07); version = text only. The model sheet travels only as a separate Import with role Reference. Prompt carries noise ("Role: protagonist · Age: 30 · Voice: natural"). |
| 3 | Region notes = shape + instruction, never baked; several per picture, one run | **PARTLY** (close) | 3 numbered regions, instruction + kind (change / keep / move-scale) + strength, mask layers only, all 3 lines in ONE prompt (29). Missing: per-region character link; inner region inside another region can't be grabbed/moved (19, 21). |
| 4 | Sketch strokes are guidance, not ink | **MET** | Guide role default, width/opacity/colour/eraser/undo/underlay opacity (25); prompt says "composition sketch — follow its composition and poses loosely; do not copy its lines as ink"; saved as files not data URLs. |
| 5 | Edit mode keeps the rest pixel-identical | **NOT MET** (for the batch) | With a panel set the plan sets `masked=false` (generatePlan.ts: `masked = … && !axis …`); captured `/api/nb3/run` body has **no mask**, yet the prompt still promises "keep exactly … pixel for pixel" and "Everything outside the numbered regions stays exactly as it is." Masking only exists for a single annotated picture. |
| 6 | Run over a set: one output per panel, fixed seed/settings, lineage, cost per panel + total | **PARTLY** | 3 panels → 3 files, per-item lineage to its panel, "≈ $0.04 per run" + "Run all · 3 runs · ≈ $0.12", Run first item. But seed is never sent (handoff open item 1), and the regions/sketch drawn on p11 are applied unchanged to p12/p13 (different framing, p13 is square). |
| 7 | Subject transform (move/scale to target box, background filled) | **PARTLY** | Region kind "Move / scale to box" with a draggable target (18/19) → sent as words only ("move and scale what is there into the box 5–59% across…"); excluded from the mask; nothing checks the result. |
| 8 | Compare & contact sheet, accept/reject per panel | **NOT MET** (W11 by brief) | Only the card's version strip "1/4 · … This one / All 4" (31). No before/after, no accept. |
| 9 | Card overlays line up and stay readable | **PARTLY** | Annotate card draws the whole picture + list strip, but a portrait panel renders ~50 px wide and pins are not legible at 120 % zoom (23); list text truncated. Generate card shows only "3 × 1 × 1 = 3 runs · ≈ $0.12" — no region pins, character, sketch or names. |
| 10 | Honest, comic-friendly naming | **PARTLY** | Plain model labels ("Nano Banana 3 · editing"), "AI rough sketch" vs "Sketch · Draw by hand", no Brand-colour block, Import single title = file name. But the set is "Import · 3 pictures" (no panel ids); `v{n}` uses the batch counter → `ep04_p13_fixed_v3` for panel 13's first version, a re-run gives `_v1_2`; double period in region text ("her.. Fill"). |

Score: MET 1 · PARTLY 6 · NOT MET 3.

## Blocking defects (ranked)

1. **Batch edits lose the mask and reuse panel-1 regions on every panel.**
   Repro: starter "Fix a character in panels" → Import 3 panels → wire the panel Import into Annotate → mark a keep
   region + a change region → wire Annotate into Generate "Picture + notes" → Run first item; inspect
   `/api/nb3/run` body: no `mask`; prompt still says "pixel for pixel". Annotate silently edits only the first panel.
   Fix: let Annotate hold regions per set item (or say "Uses 1 of 3 — same regions for all" on its card and in the
   editor), build `buildBaseAndMask` per batch item from that item's regions (drop `!axis` from `masked`), and never
   write "pixel for pixel / stays exactly" when no mask is sent.
2. **Character has no pictures.** Repro: open the Character card → no image input/slot; Generate's "Characters"
   input contributes text only. Fix: give `character-profile` an `image-set` input (or drop target) stored as
   `refs`; `generatePlan` already takes `payloadOf(characters).pics.slice(0, 2)` — it only needs pictures to exist.
   Trim the prompt line to name + look (drop Role/Age/Voice).
3. **`{character}` cannot take the Character.** Repro: Prompt text with `{character}` → drag Character.out onto the
   `character` port → refused, toast "Prompt has no character input — It accepts context, character." Fix: let
   `var:` ports accept `character` (fill with its name) or at least word the toast "{character} takes text; type a
   list value or wire a Text node". Add the `characters` port to the W9 Character & expression node.
4. **Version token is the batch counter.** Repro: template `{name}_fixed_v{n}` over 3 panels → `…p11_fixed_v1`,
   `…p12_fixed_v2`, `…p13_fixed_v3`; Run first item again → `…p11_fixed_v1_2`. Fix: add a per-item `{v}` (next
   free version for that stem, computed by save-output) and use it in the starter; keep `{n}` for run number.
5. **A comic "block" cannot be saved with panel/character inputs, and cards don't join plates.** Repro: insert the
   starter, Add node Annotate/Sketch (they land inside the plate, not members; dragging in doesn't join) → Save as
   workflow offers no "panels in"/"character in" (Imports are sources), Keep values off empties the Prompt recipe but
   keeps stale Import titles "Import · 3 pictures" on empty cards. Fix: drop-into-plate joins the group (and Add node
   inside a selected plate adds to it); expose an Import's `out` as a "Takes pictures" border port (replaceable
   source), reset `autoTitle` when per-shot values are emptied, and treat Prompt text as a recipe (keep unless it
   contains only per-shot vars).

Also seen: nested annotate regions can't be selected/moved (inner box always loses to the outer one, even after
picking it in the list — 19/21); lineage omits Annotate and Character; viewer-bank thumbnails sit over the plate
header (05/37); seed not sent to the model.

## Cleanup
Context closed. Deleted: sandbox draft `pipeline-proj-57d007c9…-draft.json`, `held-pictures-proj-57d007c9….json`,
my 10 files + sidecars in public/generated (4 `ep04_*_fixed_*`, 4 imports, 2 sketch files) and
`jcomic-fake-result.png`, saved workflow `wf-mxgk1tad-fk8sjodp.json`. Other agents' files (Ana/Jun/restorer) untouched.
No source edited.
