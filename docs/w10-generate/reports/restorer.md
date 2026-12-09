# W10 user agent — `restorer` (Claire, 58, family historian)

Walk date: 2026-12-09 · dev server :3010 · Playwright, fresh context, 1440×900 · paid routes blocked (`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)` → 418) · **no paid call was made** (no 418 was ever hit: I never pressed a paid Run).
Screenshots: `artifacts/w10-generate/users/restorer-NN-*.png`. Sandbox drafts, held-pictures record and the imported file were deleted afterwards.

---

## 1. My story and my problems

I'm Claire. For twelve years I've been building our family history: the Pelletier side from Québec and the Normandy side. I'm not a graphic designer. I scan, I label, I write captions, and I share everything with twenty-odd cousins.

Right now I have two things on my desk.

**A portrait of my great-grandfather Louis-Robert, about 1924.** It's a studio print that someone kept in a wallet. I scanned it at 1200 dpi. It has:
- one long scratch and a white crease across the shoulder,
- dust specks and silvering at the edges,
- faded, yellowed contrast, so the face has gone flat.

I want it to look as it did the day it was printed. I don't want a "better" or prettier face. If his nose changes, or his eyes become a modern stock-photo face, the picture is a lie and my cousins will notice. Colourising is a separate wish. I might do it for a slideshow, but it's an interpretation and has to be labelled as one.

**A 1960s 8 mm home movie.** It's my parents' wedding, about 3 minutes. A lab transferred it to an MP4. The problems:
- It runs too fast and jerky. It was shot at 16–18 frames per second and the transfer plays it at 25/30.
- The camera shakes. My uncle held it.
- The colours have gone magenta-red (faded Ektachrome).
- It flickers.
- It's covered in dust and hairs, and has a few torn, burnt-looking frames near the splice.

What I need is:
- the right speed,
- steadier movement,
- natural colours,
- the dirt gone,
- the broken frames patched,

and the same people, the same gestures and the same faces throughout. I don't want AI to invent a new wedding.

**What scares me:**
1. **Losing or overwriting the original.** My scan is the only copy. Every step must leave it untouched and save new files next to it, with names I understand.
2. **Cost.** I'm a pensioner and I pay my own Google key. A 3-minute film at 18 fps is about 3,200 frames. If something "repairs every frame with AI" at 5 cents a frame, that's $160 without warning. I need the price before I click, and a ceiling.
3. **Being lied to by the screen.** If a button says "Stabilize · done", I believe it did something.
4. **Jargon.** "banana2", "NB3", "variants", "ports"… I don't know these words.

---

## 2. What I tried today, and where I got stuck

| # | What I did (mouse only) | What happened | Screenshot |
|---|---|---|---|
| 1 | Opened my new project. | Empty canvas with a "✨ Choose a starting workflow" button. Fine. | `restorer-01-empty-workshop.png` |
| 2 | Opened "Choose a starting workflow". | 23 workflows: Remove background, New setting, Remove an object, Extend the frame, Upscale… All about **changing** pictures. | `restorer-02-starting-workflows.png` |
| 3 | Typed **restore**, then *scratch*, *film*, *colour* in the workflow search. | **"Nothing matches that search."** for each one. *old* only matched a section header. | `restorer-03-workflow-search-restore.png` |
| 4 | Add node → searched *restore*, *scratch*. | Nothing. *colour* → only "Color Grade". *fix* → "Edit a part". *video* → Import Video, Animate Image, Motion Direction, Interpolate, Stabilize. | `restorer-04-addnode-video.png` |
| 5 | Added **Import Image**, clicked *Pictures…*, picked my scan. | A chooser opened ("Import into Import Image · 1 selected"). In this headless walk my mouse click on **Import 1 picture** did nothing three times, and no request left the page. Only a DOM-level click imported it. Possibly a test-harness artefact, but worth a check: a stuck import button is exactly where I'd give up. | `restorer-04b-import-chooser.png` |
| 6 | Looked at the imported card. | The card is titled **"Import .webp"**, which is not my photo's name (the subtitle is). The picture is 156 × 210 px (the sample file). Nothing on the card says px size, dpi or "original, protected". | `restorer-05-portrait-imported.png` |
| 7 | Inspector → **Edit** tab. | 12 tools: Edit a part, Cut out, Character & expression, Time & weather, Light Room, Camera Angle, Depth, Color Grade, Restyle, Upscale, Split layers, Layered SVG. **No "Repair / Restore" tool.** "Character & expression: change a face" is next to where I'd look, and that frightens me. | `restorer-06-edit-tools.png` |
| 8 | **Edit a part → Fix flaws**. Typed "scratches, dust spots, the crease across the shoulder and the faded contrast — do not change his face". | Good: it shows the exact instruction it will send, and says "Keep everything else identical". Bad: **no price** next to *Apply → new version*. It says "Instruction sent to **banana2**" while the tool header says "Banana 3". **No mask brush in this mode**, so I can't say *where* the scratch is. **No before/after.** | `restorer-07-fix-flaws-cost.png` |
| 9 | **Upscale & enhance**. | "Estimate ≈ **$0.05** · 1 × 2K image" next to *Run Upscale*. This is what I want everywhere. It warns elsewhere that it is "not a dedicated super-resolution model, so edges can be reinterpreted". For a face, that means it may redraw him. | `restorer-08-upscale-cost.png` |
| 10 | **Color Grade**. | Only *moods* (Serene, Melancholic, Nostalgic…). The instruction reads "Adapt the color grading: **.** Overall melancholic mood": an empty direction plus a mood I didn't choose. There's no "bring back the original colours / remove the yellow cast" (faithful) option. | (text captured; same panel as 08) |
| 11 | Added **Import Video**, **Stabilize** and **Interpolate** for the 8 mm film. | Import Video has "Click to choose a file" and a Trim section. No fps, duration or frame preview until a file is loaded. **I had no real 8 mm file to test.** What I'd need is below. | `restorer-09-video-import.png` |
| 12 | Pressed **Apply** on Stabilize with **no video connected**. | It turned **done**, with "v1 · Stabilize spec · Strength: 0.5 Crop mode: auto". It didn't stabilise anything. The code confirms it: `stabilize` and `frame-interpolate` are `execution: 'local'` nodes that only snapshot their settings as text (`stores/pipelineStore.ts` ~L1966). A green "done" with no film is the "screen lies to me" fear come true. | `restorer-10-stabilize.png` |

**What I'd need to test the video side for real:**
- a 30–60 s transfer of an 8 mm reel, a real MP4/MOV with dust, flicker, shake and a colour cast, scanned at 16 or 18 fps or transferred at 25/30 with duplicated frames,
- the app to actually decode it: show frame count, detected fps, a scrubber and a frame-by-frame view.

**Bottom line today:**
- **Photo:** I could get partway, with *Edit a part → Fix flaws* (no price shown, no mask, no compare) and Upscale (price shown).
- **Film:** I could do nothing. Every motion node is a "spec" placeholder.

---

## 3. Verdict on each draft node (docs/w10-generate/DRAFT.md)

| Draft node | Verdict | Why / what must change for me |
|---|---|---|
| **1. Import** (one node, detects kind) | **KEEP, change** | One "Import" is fine. But for archives it must: (a) **keep the full-resolution master untouched**. No silent 2048 px workshop copy as the thing that gets processed, or at least say clearly "working copy 2048 px · original 4800 × 6200 kept". (b) Show the card's **real file name** as its title, not "Import .webp". (c) Show **px, dpi → print size, bytes**. For video: **duration, detected fps, frame count, resolution, audio yes/no**, plus a scrubber. (d) Carry a 🔒 "Original — never modified" badge. |
| **2. Prompt** | **KEEP (optional)** | I rarely need a free prompt. I'd rather describe the damage inside the repair node. Useful for one shared note like "do not alter faces, keep period clothing", wired into several repair nodes. |
| **3. Sketch** | **CHANGE** | I won't draw. What I need is a **mask brush to mark damage**: soft brush, eraser, size, zoom to 100–400 %, "auto-detect scratches & dust" as a starting mask I can correct. Stroke *colour* is meaningless to me; mask opacity/feather matters. |
| **4. Layers / notes (`annotate`)** | **KEEP — most important for me** | Regions with an instruction are exactly right: "repair crease", "leave this", "**protect face**". Add (a) region types *repair / protect / leave* (protect = pixels must not change), (b) auto-detected damage regions, and (c) for video, regions that hold over a **frame range** (e.g. a hair on frames 412–430). |
| **5. Generate** (the hub, Image/Text) | **CHANGE — scary as written** | A "generator" that redraws the whole picture is the opposite of restoration. I need a **Repair mode** where only masked pixels may change, and the rest is checked **pixel-identical** (and shown as such). It must also have: **price before run** (every mode, not only Upscale), a **before/after slider**, and the **model named in plain words** ("Google image model, about $0.04"). It covers Image/Text only. **Video isn't covered.** Output name/folder is good: default `{original}_restored_v{n}` beside the original. |
| **6. Organise / custom workflow** | **KEEP** | I want to save "Restore an old photo" once and run it on a folder of 200 scans (**batch**, with a total price before starting). It should appear when I type "restore" in Workflows. |

**Missing nodes (not in the draft at all):**
- **Compare**: before/after slider, side-by-side, difference view, at 100 %.
- **Restore colour (faithful)**: de-yellow, fade/contrast recovery, no "moods". Local and free.
- **Colourise**: a separate node, labelled "interpretation".
- **Film speed / frame rate conform**: detect 16/18 fps, play at true speed.
- **Deflicker**.
- **Clean frames**: dust/hair/scratch removal per frame, local.
- **Pick damaged frames + Repair frame**: AI only on frames I choose.
- **Real Stabilize / Interpolate**: the current ones are text specs.
- **Video export**.
- **Provenance note**: what was done, with which model, and when, saved as a sidecar for my archive.

---

## 4. My ideal node chain

### A. Old photo: "Restore an old photo" (custom workflow, row layout)

| # | Node (name I'd search) | In → Out | Settings I'd see | Cost |
|---|---|---|---|---|
| 1 | **Import** (photo) | file/folder → `image` (master) | Name, px, dpi → print size, bytes; 🔒 *Original, never modified*; "working copy" size if any | free |
| 2 | **Mark damage** (annotate/mask) | `image` → `image` + `mask` + `regions` | Auto-detect *scratches · dust · creases · tears* (adjustable sensitivity) → editable mask; brush/eraser/feather; region types **Repair / Protect / Leave**; "Protect all faces" ✔ default | free (local) |
| 3 | **Repair** (Restore · scratches & dust) | `image` + `mask` + `regions` (+ optional `text` note) → `image` | Mode *Only inside mask* (default, locked on); strength; "faces: never redraw" ✔; shows exact instruction; **"≈ $0.04 · 1 image · Google image model"** next to Run; result checked: "% of pixels changed outside mask = 0" | paid, shown |
| 4 | **Restore colour** (faithful) | `image` → `image` | Remove yellow/magenta cast · recover contrast · black/white point · "Keep it black & white" toggle; live preview | free (local) |
| 5 | **Compare** | 2 × `image` → (view) | Slider original ⇄ restored, 100 %/fit, difference overlay, face crops side by side | free |
| 6 | **Enlarge for print** (Upscale) | `image` → `image` | Target as **print size** (e.g. 20 × 25 cm @ 300 dpi) → computed px; "faithful (no redraw)" vs "AI detail (may reinterpret faces)" with that warning on the card; price | paid, shown |
| 7 | *(optional branch)* **Colourise**, labelled *Interpretation* | `image` → `image` | Era hints ("1920s studio"), reference colours I know (his tie was burgundy); output name suffix `_colourised` | paid, shown |
| 8 | **Save** | `image` → file | Name `{original}_restored_v{n}`; folder default = the original's folder / project; format **TIFF 16-bit / PNG / JPEG for sharing**; keep EXIF/dates; **provenance sidecar** (steps, models, date) | free |

### B. 8 mm home movie: "Restore a home movie"

| # | Node | In → Out | Settings | Cost |
|---|---|---|---|---|
| 1 | **Import** (video) | file → `video` (master) | Duration, frame count, **detected fps**, resolution, audio; scrubber + frame stepper; 🔒 original | free |
| 2 | **Film speed** (frame-rate conform) | `video` → `video` | "Shot at: 16 / 18 / 24 fps (auto-detected)"; remove transfer duplicate frames; plays at true speed | free (local) |
| 3 | **Stabilize** (real) | `video` → `video` | Strength, crop/zoom/borders, **3-second preview before full run**, before/after split | free (local) |
| 4 | **Deflicker + Clean frames** | `video` → `video` | Flicker strength; dust/hair/scratch removal (temporal, local); preview range | free (local) |
| 5 | **Find damaged frames** | `video` → `frames` (list) + thumbnails | Auto-flag torn/burnt/blank frames; I tick which to repair | free |
| 6 | **Repair frames** | `frames` + `video` (+ masks via Mark damage) → `video` | AI **only on ticked frames**, neighbours as reference so faces stay the same; **"14 frames × $0.04 = ≈ $0.56"**; spend cap | paid, shown, capped |
| 7 | **Restore colour** (shot-consistent) | `video` → `video` | Pick one reference frame, correct the magenta/fade, apply to the whole reel or per scene | free (local) |
| 8 | **Smooth motion** (Interpolate, real) | `video` → `video` | 18 → 25/30 fps; "may create artefacts on fast motion"; preview | free (local) or paid, shown |
| 9 | **Compare** | 2 × `video` → (view) | Split-screen playback, synced scrubber | free |
| 10 | **Save video** | `video` → file | Name/folder; MP4 (H.264) for family + ProRes/FFV1 master; provenance sidecar; optional music track | free |

Rules across both chains:
- free/local nodes come first,
- the paid nodes (3/6/7 for the photo, 6 for the film) only see what I marked,
- every card shows its price before Run,
- the original stays locked at the start of the row.

---

## 5. Top 10 requirements (ranked)

| Rank | Level | Requirement | Evidence today |
|---|---|---|---|
| 1 | **MUST** | **The original is never modified.** Import keeps the full-resolution master with a visible 🔒 badge. Every step writes a *new* file with lineage. No processing happens on a silent downscaled copy without saying so. | Card shows no size or protection info. Expand/Import notes mention a 2048 px workshop copy (`restorer-05`, `restorer-02`). |
| 2 | **MUST** | **Price before every paid run**, on the card and next to the button, in dollars. Multiply for batches/frames ("3,200 frames × $0.05 = $160"). A per-run **spend cap**. | Upscale shows "≈ $0.05" (`restorer-08`). Fix flaws and Color Grade show **no price** (`restorer-07`). |
| 3 | **MUST** | **No fake "done".** Nodes that can't process (Stabilize, Interpolate today) must say "plan only — does not change the video" or be disabled. A node with no input must refuse to run. | Stabilize with no video → "done · Stabilize spec" (`restorer-10`). |
| 4 | **MUST** | **Repair only where I marked.** Mask/regions with Repair / Protect / Leave, "protect faces" on by default, and a check that pixels outside the mask are unchanged. | Fix flaws has no mask in its mode, only a sentence (`restorer-07`). |
| 5 | **MUST** | **Before/after Compare** (slider + 100 % zoom) on every restore result, for photos and video. | None found. |
| 6 | **MUST** | **A real video path**: decode, show fps/duration/frames, frame-rate conform, stabilise, deflicker, dust cleaning. Local and free where possible, with a short **preview** before the full run. AI only on picked frames. | All motion nodes are text specs (code + `restorer-10`). |
| 7 | **SHOULD** | **Findable in my words**: "restore", "old photo", "scratch", "dust", "film", "8 mm", "faded" in Add node and Workflows. Starter workflows "Restore an old photo" and "Restore a home movie". | "Nothing matches that search." (`restorer-03`). Add-node search empty for restore/scratch. |
| 8 | **SHOULD** | **Faithful colour restoration separate from creative grading**: remove cast, recover fade, keep B&W. **Colourise as its own node, labelled as an interpretation.** | Color Grade offers only moods; the default instruction is "…: . Overall melancholic mood." |
| 9 | **SHOULD** | **Output naming, folder and archive formats**: `{original}_restored_v{n}` beside the original, TIFF 16-bit / ProRes, keep dates/EXIF, **provenance sidecar** (steps, model, date). Batch over a folder with a total price. | Naming/folder only exists on Resize (DRAFT "Today"). |
| 10 | **SHOULD** | **Plain language and honest model labels**: no "banana2/NB3", one consistent model name per tool, card title = my file name, size shown as print size at dpi, and warnings such as "AI detail may redraw faces" on the card itself. | "Instruction sent to banana2" under a "Banana 3" tool. Card title "Import .webp" (`restorer-07`). |

Minor: in this headless walk, a mouse click on **Import 1 picture** in the import chooser didn't start the upload (three tries). A DOM `click()` did. Check whether something intercepts pointer events on that button.
