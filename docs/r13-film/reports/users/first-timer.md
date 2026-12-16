# R13 Film — First-time user + accessibility (persona: Inès)

Inès opens ArsTechnicAI for the first time on a 1280×720 laptop. She uses the mouse only, and she also checks screen-reader and
keyboard basics. Her goal: **make a short film from 4 pictures she already has**, without reading any docs.
Walk: 2026-12-16, dev server :3010, Playwright MCP, own context at viewport 1280×720, paid routes fulfilled 418.
Sandbox project "R13 first-timer sandbox" (format Movie) = `proj-50068413-…`. **Cleaned up:** draft, held-pictures and 8
`imp-*` files plus their owner sidecars were deleted, and a grep for the project id comes back empty (the project list itself
lived only in the closed context's localStorage).
Screenshots: `artifacts/r13-film/shots/first-timer/NN-*.png` (cited as `sNN` below).
Source read: components/workshop/SceneStrip.tsx, WorkshopFlow.module.css:2139-2300, LayerSystem.tsx:571-577,
catalog.ts:684-700 and :1033-1050, pipelineStore.ts:2031-2060.

---

## 1. Story (short)
1. Home → **New Project** → named it and picked **Movie**. It opened on an empty canvas with "Workshop — Creation Pipeline …
   montage → delivery" and a big **Choose a starting workflow** button (s04). At the bottom: **Film order · 0 scenes · 0.0s · Add
   scene** plus a long grey hint. *Inès: "OK, the film is at the bottom. Let me get pictures first."*
2. **Add node** → typed "film". The results were Import, Generate and Animate Image. **No film or montage node came up** (s06).
   "timeline" returned **0 results**. Only "montage" or "sequence" found **Sequence** ("Order clips into a cut").
3. Import → **Files…** → picked 4 PNGs. The card read "Import · 4 pictures" with "1/4 · pic1.png" (s09). This step was fine.
4. Clicked **+ Add scene** in the strip. **Nothing appeared.** The menu opens upward but gets clipped by the strip (walk row 5,
   s10). *Inès: "Is it broken?"*
5. Re-read the hint, opened the inspector **Info** tab and pressed **Add to film**. One scene was added, with no
   announcement. Then she tried to get pic2: she clicked the "pic2.png" row in Params, then Info → Add to film, and did the
   same for pic3 and pic4. After **12 clicks the film was 4 copies of pic1** (s14: four identical frames all labelled "Import ·
   4 pictures v4"). The file rows in Params do not change the front picture.
6. Found by probing (a first-timer would not): the only way to change the front picture is to click the 2–4 px slivers of the
   stacked cards behind ("Bring pic2.png to front"). Only 92 of 13,741 probe points (~0.7 %) of that button are exposed. After
   that, 4 different pictures were in the film (s15). Their labels read **v4, v3, v2, v1** for pic1…pic4.
7. Wanted to *watch* it. The strip has **no play button and no export**. She added Sequence and tried to wire Import →
   Sequence "Clips". It was refused with the toast *"Sequence has no pictures input — It accepts clips, audio mix, shot list.
   Drop the wire on empty canvas to add a node that takes a pictures."* (s22). The toast also sits on top of the strip.
   Import → Animatic "Frames" connects, but Animatic says "Plan only — no video processed".
8. Pressed **Run** on Sequence without any wire. It still produced text: "EDL — 4 scenes · 12.0s … 001 0.0s → 3.0s Import · 4
   pictures v4 [cut → next]" (s22). The wires are ignored and the order comes from the strip (pipelineStore.ts:2033-2040).
   *Inès: "I have a text file, not a film."* **She gave up on playing it.**

## 2. Walk log (measured)
| # | Step | Result | Evidence |
|---|---|---|---|
| 1 | Empty workshop | Strip rect x272 y593 **998×119** inside a 1016×625 canvas = **19 % of canvas height** | s04 |
| 2 | "Add scene" hit test, empty canvas | **44 %** of the button area hits the button (110/248 probes). The centre lands on the minimap caption "0 nodes · 0 links" (`mapCaption`) | s04 |
| 3 | Same test with 3 nodes on canvas | **0 %**: the minimap panel covers the whole button and the collapse chevron | s22 |
| 4 | Add node search | film → Import/Generate/Animate Image · montage → Sequence first · timeline → ∅ · sequence → Sequence, Animatic | s05, s06 |
| 5 | "+ Add scene" menu | `.sceneAddMenu` uses `bottom: calc(100% + 6px)` (css:2194) inside `.sceneStrip { overflow: hidden }` (css:2151). The menu box is y542 h46, above the strip top (593), so it is clipped and invisible. elementFromPoint on its only item = canvas. A real click timed out after 30 s | s10 |
| 6 | Info → "Add to film" | Button **82×22**. Name comes from visible text. Title: "Append this picture to the film order (bottom strip)". Adds the FRONT picture. No toast and no live-region message | s11, s12 |
| 7 | Params file rows | Clicking pic2/pic3/pic4 rows leaves the active picture at pic1 (store `activeVariantId` unchanged) | s14 |
| 8 | Change front picture | Only through the hidden deck slivers, `aria-label="Bring picN to front"`: ~0.7 % exposed | s15 |
| 9 | Scene labels | "Import · 4 pictures v4" for pic1.png; the Info tab says "Version v4 of 4" for the first file. The file name never shows in the strip | s14, s15 |
| 10 | Strip with 4 scenes + inspector open | Strip **684×174 = 118,989 px² = 18.7 % of canvas area, 27.8 % of its height**. With inspector, strip, minimap and viewer bank, **73 %** of the canvas is free (8-px grid probe) | s14 |
| 11 | Card buttons under the strip (view panned) | **8/8 dead**: This one, All 4, Open, layer "4", Run ×2, "+" ×2 | s18 |
| 12 | Ports under the strip (+70 px pan) | **9/9 ports unclickable**, elementFromPoint = film strip: "Pictures output of Import", Sequence Clips / Audio mix / Shot list / Timeline, Animatic Frames / Shot list / Scratch audio / Animatic out | s19 |
| 13 | Import → Sequence Clips | Refused (Clips is `video`, catalog.ts:1037). Import → Animatic Frames is accepted (image, multi) | s21, s22 |
| 14 | Sequence Run | EDL text built from the strip, wires ignored. No player | s22 |
| 15 | Sequence and Animatic inspector | Shows "No versions yet — type inside the node or run Generate." Wrong for both nodes: there is nothing to type and no Generate | s16 |
| 16 | Collapse strip | 197×27 at the bottom-left. The toggle has no `aria-expanded` | s24 |

## 3. Where she got stuck
- **S1 (blocker): "+ Add scene" does nothing visible.** Two causes: the menu is clipped (walk row 5), and the minimap covers 56–100 % of
  the button (walk rows 2–3).
- **S2: a multi-picture Import adds only its front picture.** The control that changes the front picture is a near-invisible
  sliver, so the film ended up as 4 copies of pic1.
- **S3: nothing plays.** There is no Play or Export anywhere on the strip. Sequence rejects pictures and produces text.
  Animatic is "plan only".
- **S4: she could not find a "film" node.** The search words film and timeline do not lead to Sequence or Animatic.

## 4. Wording problems → proposed replacements
| Where | Current (verbatim) | Problem | Proposed |
|---|---|---|---|
| Strip empty state (SceneStrip.tsx:129-130) | "Drag picture/media frames into a film band: click **+ Add scene**, or use a node's **Info** tab ("Add to film"). Canvas wires (output→input) still connect nodes; this strip sets the montage order." | Says "drag" but nothing can be dragged in. Points to a hidden tab. Jargon (output→input, montage) | "Your film is empty. Wire any picture or clip into this Film node, or right-click a card → **Add to film**." |
| Strip header | "Film order · 0 scenes · 0.0s" | "scenes" vs "frames" vs "pictures" are used for the same thing | "Film · 0 shots · 0:00" |
| Add-scene empty menu (:101) | "No generated pictures yet — run a node first, then add its result here." | False for imports (imports need no run) | "No pictures yet — import or generate some first." |
| Scene label | "Import · 4 pictures v4" | Shows the reversed version number instead of the file | "pic1.png · Import" (file or variant label first) |
| Info button title | "Append this picture to the film order (bottom strip)" | Tells you where the strip is, not what happens | "Add this picture to the end of the film" + toast "Added to film · shot 2 of 2" |
| Sequence subtitle | "Order clips into a cut" | Accepts only `video`; refuses pictures | "Film: order pictures & clips, then play" (or merge into the Film node, F1) |
| Wire refusal toast | "…add a node that takes a pictures." | Grammar; no direct fix offered | "Sequence takes clips, not pictures. **Add an Animate Image step** · **Use a Film node instead**" |
| Sequence/Animatic inspector | "No versions yet — type inside the node or run Generate." | Generic copy, wrong for both nodes | "Nothing assembled yet — wire pictures or clips in, then press Play." |
| Animatic card | "Plan only — no video processed" | First-timers read it as "this does nothing" | "Preview only — Export renders a video" (once F5 exists) |
| Transition select | "Hard c…" (truncated at 46 px) | Clipped | Wider control or an icon plus a tooltip |

## 5. Verdict on DRAFT F1-F6 (first-timer view)
- **F1 Film node — YES, MUST.** It fixes S1 and S4 at once: the strip stops covering the canvas (rows 10–12) and "film" finds
  it. It must also come up for "timeline", "video", "edit" and "cut" (today "timeline" returns 0 results).
- **F2 Connect to order — YES, MUST.** Wiring Import → Film has to bring **all N pictures** (not only the front one, S2), in
  file order, labelled with file names.
- **F3 Band/trim — SHOULD.** Useful, but each border and timestamp needs a ≥24 px target plus a typed fallback. Today the
  number inputs are 36×15 px.
- **F4 Group split — SHOULD.** Fine. Show the split in words on the block ("4 pictures · 3.0s each").
- **F5 Play — MUST, highest value for her.** The whole walk ended because nothing plays. A Play button on the card face,
  visible without opening anything. Export stays a separate, clearly priced or free action.
- **F6 Few clicks — MUST, with a number:** 4 imported pictures → a playing film in **≤ 4 clicks after the import**. Today the
  best case is ≥ 12 clicks and needs a hidden control.

## 6. Ideal discoverable path (mouse, 1280×720)
1. Import 4 files (1 click plus the OS dialog).
2. The Import card shows a suggestion chip **"▶ Make a film"**. Pressing it creates a Film node to the right, already wired,
   with all 4 pictures at 3 s each (1 click). Fallbacks: drag a wire from "Pictures" into empty canvas → the wheel offers
   "Film", or Add node → type "film".
3. Press **Play** on the Film card face (1 click). Space toggles play/pause.
4. Optional: **Export MP4** (1 click), which says "free · runs on this computer".

**Film node empty-state text (proposal):**
> **Your film is empty**
> Drag a wire from any picture, clip or group into **Clips** ← here.
> Each picture plays for 3 s; drag a border or click a time to change it.
> [ Add from canvas… ] (opens a picker listing every picture-bearing card, N pictures each)

The empty state needs contrast ≥ 4.5:1, body text ≥ 12 px, and the button ≥ 24 px tall.

## 7. Accessibility findings (strip as it is today)
- **Contrast:** computed against the strip background blended over the canvas. The background is estimated because of the
  backdrop blur, ±0.2. Empty-state text `#71718a` at 9.92 px = **4.16:1 FAIL**. Unit "s" `#71718a` at 8.32 px = **3.92:1
  FAIL**. Earlier/Later/Remove icons `#71718a` = **3.92:1** (passes the 3:1 non-text rule, weak). Passing: meta 5.74:1 at 9.6
  px, "Add scene" 8.73:1, label 11.4:1, duration 13.6:1.
- **Text size:** label 8.64 px, transition 8.32 px, unit 8.32 px, meta 9.6 px. All under 10 px, too small at 1280×720.
- **Targets (WCAG 2.5.8, 24 px):** duration input **36×15**, transition select **46–47×16**, Earlier/Later/Remove **22×22**,
  Info "Add to film" **82×22**, card ports **17×17**. All FAIL. Header toggle 578×25 passes.
- **Names and roles:** the strip has no role and no aria-label (not a region or landmark). The header toggle has no
  `aria-expanded`/`aria-controls`. Buttons have no `type` (they default to submit). The icon buttons are named only by
  `title` ("Earlier", "Later", "Remove from film"), so the name is ×4 identical with no scene number. Every duration input is
  "Seconds on screen" and every select is "Transition to next scene", with no scene context. Scene cards are `div draggable`
  with tabIndex -1, and the "click to select its node" thumbnail is a div, so neither is reachable by keyboard.
- **Focus order (Tab from the header, 26 stops):** Film order → Add scene → [Seconds, Transition, Earlier, Later, Remove] ×4 →
  inspector. The order is logical, but it takes **20 stops** to cross 4 scenes and there is no roving tabindex. Disabled
  Earlier/Later buttons are skipped. **Duration and transition show no focus ring** (`outline-style: none`, no box-shadow
  while focused).
- **No announcement** when "Add to film" or "Remove" happens (live region `[data-canvas-live]` unchanged).
- **Overlays:** the toast (s22), minimap and inspector stack over the strip's right end, so the toolbar of the strip is the
  first thing to be covered.

## 8. Top-10 requirements (measurable)
| ID | Level | Requirement | Acceptance |
|---|---|---|---|
| FT1 | MUST | The film is a canvas node (F1). No permanent bottom overlay | At 1280×720, **0** card ports or buttons on canvas have elementFromPoint ≠ themselves because of a film surface (probe every `[data-node] [data-port]`, `[data-node] button`) |
| FT2 | MUST | Add node finds it | Queries film, montage, timeline, video, cut, edit, Film (FR) rank the Film node in the **top 3** |
| FT3 | MUST | Wiring a multi-picture card adds every picture | Import(4) → Film = **4 entries** in file order, labelled with file names; Sequence-style refusals impossible for picture, clip or group outputs |
| FT4 | MUST | Play on the card face | One visible Play button ≥ 24×24 with `aria-label="Play film"` and `aria-pressed`; Space toggles when the card is focused; elapsed/total time shown as text |
| FT5 | MUST | ≤ 4 clicks from "4 pictures imported" to "film playing" | Scripted mouse walk counts ≤ 4 clicks with no hidden control (every control used is ≥ 50 % exposed to elementFromPoint) |
| FT6 | MUST | Popovers are never clipped or covered | Every menu item opened from a film surface has elementFromPoint at its centre = itself (fixes walk row 5). The minimap never overlaps film controls (0 % overlap) |
| FT7 | MUST | Contrast | All film-surface text ≥ **4.5:1** (≥ 3:1 for icons and borders), computed against the real background; text ≥ 12 px |
| FT8 | MUST | Targets | Every film control (trim handle, timestamp, duration, transition, reorder, remove, play) has a hit area ≥ **24×24 px** |
| FT9 | SHOULD | Names, roles, states | Film editor is `role=region aria-label="Film"`. Each clip has a focusable item named "Shot 2 of 4, pic2.png, 3.0 s". Controls are named with the shot ("Move shot 2 earlier"). Collapse toggles expose `aria-expanded`. Every button has `type=button` |
| FT10 | SHOULD | Keyboard and feedback | Roving tabindex across clips (≤ 3 Tab stops to cross the band). Alt+←/→ reorders. Visible focus ring (≥ 2 px, ≥ 3:1) on every control including inputs and selects. Add, remove and reorder are announced in a polite live region ("Added pic2.png · shot 2 of 4") |

Also SHOULD (wording, §4): file-name labels instead of "v4", fix "a pictures", and node-specific empty states for Sequence and
Animatic (replace "type inside the node or run Generate").
