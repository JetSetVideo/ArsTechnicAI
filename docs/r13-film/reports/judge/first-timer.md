# R13 Film — JUDGE: first-time user + accessibility (Inès) · prefix FT-J

Walk on 2026-12-16 on dev server :3010, using the Playwright MCP in my own context at **1280×720**, with a real `page.mouse` for every user
action. Paid routes were fulfilled with 418. The sandbox was "R13 first-timer judge sandbox" (Movie format, `proj-4eb5c61d-…`).
**Cleaned up:** the draft, held-pictures, and 4 `imp-*.webp` + 4 `imp-*-original.png` files with their 8 owner sidecars are deleted.
A grep for the project id in `.ars-data` and `public/generated` comes back empty, and the context is closed.
Screenshots are in `artifacts/r13-film/shots/judge-first-timer/` (cited as `sNN`, plus `audit-*.png`). Scripts are in
`~/.hermes/cache/scratch/r13/ftj/`.
Instruments: the builders computed styles; I did not use theirs. Contrast = the declared text colour (× ancestor opacity) against the **dominant
pixel colour sampled from a real screenshot** under each text box. Targets come from `getBoundingClientRect` at the zoom the user
actually sees. Exposure = an `elementFromPoint` grid (12×6 per control). Announcements = a MutationObserver on `[data-canvas-live]`.
Key leaks = a window `keydown` recorder.

## 1. Scorecard

| ID | Verdict | Measured | Evidence |
|---|---|---|---|
| **F-09** ≤ 3 clicks from import to a playing film | **MET** | **2 clicks** after the import: chip "▶ Make a film" (exposed 92 %), then card **Play** (exposed 82 %). Clock `{t:0.70, playing:true, total:12}` → 2.80 s two seconds later. The live region says "Added 4 clips to Film" | s05, s06, s07 |
| **F-11** every film control hit-testable at 1280×720, ≥ 24 px, ≥ 4.5:1 | **PARTLY** | At zoom 1 the card band is fine (borders 24×44, timestamps 40×24, Play 31×24). But: the chip lands the view at **65 %**, where Play is **20×15.7** and every card text is drawn at 5.6–7.8 px (FT-J2). Dock + inspector: **Export MP4 is only 15 % exposed**, clipped by the dock header (FT-J3). When the dock opens, **6 of 30** card controls sit under it, including that Film's own 4 timestamps (FT-J1). Run is 51.6×**22**, Layers "+" is 36.5×**18**, the dock resize bar is 692×**10**. Contrast failures are listed in FT-J4 | audit-z065, audit-z100, audit-dock, s14 |
| **D12** a11y (24 px, ≥ 11 px text, 4.5:1, clip-context names, announcements, focus ring) | **PARTLY** | Names ✓, announcements ✓ (add/trim/remove), ring ✓. Text: card subtitle 9.28 px at 4.14:1, Run 9.92 px at 4.3:1, port labels 8.64 px | §4 |
| FT1 no permanent film overlay; 0 card controls covered by film surfaces | **PARTLY** | Empty canvas has **0** film surfaces and the strip is gone ✓. Opening the dock covers **38.4 %** of the canvas (26.1 % with the inspector), and **6 of 30** probed card controls are under it: "End of pic1…pic4" timestamps, "Run — Film", "Open Layers & Versions" | s14, s16 |
| FT2 Add node ranks Film in the top 3 | **PARTLY (7/8)** | Film is **1st** for film, timeline, montage, cut, edit, reel, séquence and Film. For **video** the top 3 are Import, Animate Image, Motion Direction, and Film is not among them | s02 |
| FT3 a 4-picture Import adds all 4, in file order, with file names | **MET** | 1 block "Import · 4 pictures · 4" holding clips "Clip 1 of 4, pic1.png, 3.0 s" … "Clip 4 of 4, pic4.png", 12.0 s | s06 |
| FT4 Play on the card face (≥ 24, aria-label, aria-pressed, Space, time as text) | **PARTLY** | `aria-label` changes "Play film" → "Pause film", `aria-pressed` false → true, Space in the band plays (t 3.60 s). It is 31×24 at 100 % but **20×15.7 at the 65 % view the chip lands on**. The card shows only the total ("4 clips · 12.0 s"). No elapsed time on the card (only the dock shows "0.0 / 12.0 s") | s07, s09 |
| FT5 ≤ 4 clicks with no hidden control | **MET** | 2 clicks, every control ≥ 82 % exposed | §3 |
| FT6 popovers never clipped; minimap never over film controls | **MET** | "Add from canvas…" menu is portaled, its item is 230×28 and hit at its centre, `aria-expanded` = true. With the dock open, the Map button and caption sit above the dock top edge (y 407–460 < 480) | s11, s14 |
| FT7 contrast ≥ 4.5:1, text ≥ 12 px | **NOT MET** | See FT-J4: 3 text failures on the card chrome, clip labels at 2.96–4.46 raw (a text-shadow carries them), card text 11 px CSS, and **5.6–7.8 px drawn** at the landing zoom | audit-z065, audit-z100 |
| FT8 every film control ≥ 24×24 | **PARTLY** | Band, header, dock transport and the empty-state button pass at 100 %. Run (h 22), Layers "+" (h 18), dock resize separator (h 10) and ports (12×12) fail. Everything fails at the 65 % landing view | audit-z100, audit-dock |
| FT9 names, roles, states | **MET** | Band: `role=group` + roledescription "film band" + full label. Dock: `<section aria-label="Film editor — Film">` (region). Clips: "Clip 2 of 4, pic2.png, 3.0 s". Borders: "Move the cut between pic1.png and pic2.png (3.0 s)…". Timestamps: "End of pic1.png at 3.0 s — click to type a time". "Add from canvas…" has `aria-haspopup=menu` + `aria-expanded`. Every film button has `type=button`; the shared card "+" has `type=null` | audit JSON |
| FT10 roving focus ≤ 3 stops, rings, announcements, no focus drop | **PARTLY** | Tab order: Play → Open editor → Export → **Clip 1 (one stop for the whole band)** → Run ✓. Ring 2 px `#8fb4ff` on every film control (≈ 9:1 on `#14141c`) ✓. Announcements: trim "Rolled pic2.png / pic3.png. Film is 12.0 s." ✓, remove "Removed pic2.png from Film. 3 clips left." ✓, chip and Add from canvas ✓. Problems: undoing the delete announces **"Added 1 clip to Film"**, undoing the trim is **silent**, focus drops to the app root after an "Add from canvas" pick, and Esc in the dock band does not leave or close the dock | s09, §4 |

## 2. Findings

### FT-J1 [P1] The open dock covers the Film card it edits
What (measured): at 1280×720 the dock is 1016×240 (y 480–720), or **38.4 %** of the canvas. Opening it does not move the view, so 6 of 30 probed
card controls have `elementFromPoint` inside the dock: the 4 band timestamps of the same Film, "Run — Film", and "Open Layers & Versions".
Free canvas falls from 100 % to 62 %, and to 44 % with the inspector.
Evidence: s14, s16, `geoInspector.under` in the s9 run.
Where: FilmEditorDock open path (`filmEditorStore.open`). No reveal runs after open.
Fix: after open, call `revealCards([filmId], filmId)` against `filmDockTop(root)` (usableCanvasRect already honours the dock), or
fold the card band while its dock is open.

### FT-J2 [P1] The chip lands the user at 65 % zoom, where the film face is unreadable and below every target size
What: after "▶ Make a film", `revealCards` fits Import + Film at **zoom 0.652**. Drawn sizes: card text 11 px CSS → **7.2 px**, subtitle 5.6–6.1 px, Play
**20.2×15.7**, Open editor 62.7×15.7, timestamps 26×15.7, borders 15.7 wide. Contrast is fine, but Inès cannot read the band.
Evidence: s07, audit-z065.
Where: components/workshop/film/links/revealCards.ts:27-38 (zoom-out to fit both cards).
Fix: keep the Film card at ≥ 0.9 zoom and let the Import go partly off-screen (it has just been used), or fit only the Film card.
Alternative: open the dock automatically on the first Make a film, since its controls are fixed-size.

### FT-J3 [P1] With the inspector open, the dock header clips Export MP4 at 1280 px
What: the dock narrows to 692 px (ends at 956, so there is no overlap with the inspector ✓). The 40-px header has `overflow:hidden`, so **Export MP4 is 15 %
exposed** (it shows only as "Ex"), and the transport, zoom, snap and close controls take the rest.
Evidence: audit-dock.png.
Where: components/workshop/film/FilmEditorDock.module.css:62-72 (`.header { overflow: hidden }`).
Fix: let the header wrap to 2 rows under ~760 px, or collapse the zoom group into a menu. Keep Export visible.

### FT-J4 [P1] Film card text below the D12 floor (contrast or size)
What (pixel-sampled at 100 %):
- Film subtitle "Order pictures and clips into a cut · play · export": **9.28 px, 4.14:1**
- Footer status "Not generated yet": 9.92 px, 4.21:1
- "Run" (white on orange): 9.92 px, **4.3:1**
- Port labels "Pictures & clips", "Audio mix", "Timeline": **8.64 px** (contrast passes)
- Clip labels "picN.png" on the thumbnails: 11 px, **2.96–4.46:1** against the dominant picture colour. They only pass because of `text-shadow: 0 1px 2px #000, 0 0 4px #000`, which is not a reliable rule for light pictures.

All other film text passes: header 15.6:1, ruler 12.7:1, empty state 12.7–18.3:1, chip 10.6:1, dock texts.
Where: WorkshopFlow.module.css `.nodeSubtitle` (~:1016), the card footer, port labels; FilmBand.module.css:142-153 (`.clipLabel`).
Fix: raise these to ≥ 11 px with `#a3a3bd`-class greys (≥ 4.5:1), and give clip labels a 70 % black pill background instead of a shadow halo.

### FT-J5 [P2] Undo announcements are wrong or missing
What: Delete clip → "Removed pic2.png from Film. 3 clips left." ✓. ⌘Z then announces "Added 1 clip to Film. 4 clips, 12.0 seconds.", which a
screen-reader user hears as a new add. ⌘Z of the trim announces nothing. Focus also moved from clip 2 to clip 3 across the two undos.
Fix: announce "Undid: <history label>" from the shared undo, and suppress the sync "Added" text when the change comes from undo.

### FT-J6 [P2] Focus drops after an "Add from canvas…" pick
What: on an empty Film, the pick adds the block, the empty state unmounts with its button, and `document.activeElement` = the app root.
FilmCardFace.tsx:107 refocuses `buttonRef`, which no longer exists.
Fix: focus the band's first clip (or the Play button) when the film stops being empty.

### FT-J7 [P2] Esc inside the dock band does nothing
What: with clip 1 focused in the dock, Esc ×2 leaves the dock open and focus on the clip. The close button's title promises "(Esc)".
Where: FilmBand.tsx:229 focuses `closest('[data-node]')`, which is null in the dock, and the band stops propagation, so FilmEditorDock.tsx:101 never runs.
Fix: in the dock, the first Esc moves focus to the dock root and the second closes it (or Esc closes it when there is no `[data-node]` ancestor).

### FT-J8 [P2] A new Film from Add node lands on top of the existing Film
What: Add node → "film" placed Film #2 at (547,-11) over Film #1 at (595,221), covering **29 %** of Film #1 (its header and Play row).
Evidence: s10.
Where: `newNodeSpot` / `addNodeHere` placement ignores 520-px-wide Film cards (FILM_CARD_W).
Fix: run `freeSpot` with the real card size.

### FT-J9 [P2] Onboarding text never mentions Film where a first-timer will read it
What: in a fresh context the AppShell tour (step 3 is good: "Wire pictures into a Film card … then press Play and Export") **never shows**,
because `fileNodes.length > 0` (the Library already has 47 files) suppresses it (AppShell.tsx:53). The visible empty-canvas text still says "Build your film
left to right: moodboard → script → … → montage → delivery" (WorkshopFlow.tsx:392) and does not mention Import → Film.
Fix: show the tour when the PROJECT is empty, not the file store. Change the canvas empty text to "Import pictures, then press **▶ Make a film** on the card."

### FT-J10 [P2] A free Film card looks like a paid generation step
What: the Film card face has an orange **Run** button and a "Not generated yet" status, the inspector has **Apply**, and the toolbar shows "Run selection ·
1 card", all next to Play. Inès asks: "Do I have to run it before Play?" (she does not).
Fix: Film footer = "Free · plays instantly". Hide Run for `compose` nodes, or label it "Save version".

### FT-J11 [P2] Small wording issues
- The "Add from canvas" item reads "Import · 4 pictures **4 pictures**" (the count appears twice; FilmCardFace.tsx:145-146). Show "Import · 4 pictures" once.
- At 65 % zoom the Import port label "Pictures" collides with the Film's "Pictures & clips" label, which is clipped to "…ures & clips" (s07).
- The empty state says "into **Pictures & clips** ← here", but no port label is visible until hover (s10). Draw the label on the empty card.
- The first card-face "Files…" click on a just-added Import did not open the chooser; the second did. Seen once, cause unconfirmed.

## 3. Click counts — ideal path, today vs before

| Step | Before (users/first-timer.md) | Today (measured, mouse) |
|---|---|---|
| Add Import | Add node, search, pick = 2 clicks | 2 clicks (Add node, result) |
| Pick 4 files | Files… + OS dialog | 1 click + OS dialog (a 2nd was needed once, FT-J11) |
| Make the film | **≥ 12 clicks** through Info → Add to film plus hidden deck slivers (0.7 % exposed). Ended with 4 × pic1 | **1 click**: "▶ Make a film" (131×34, 92 % exposed) → 4 clips, file names, 12.0 s, announced |
| Watch it | **impossible** (no Play; Sequence produced EDL text) | **1 click**: Play (82 % exposed) |
| **After import → playing** | **∞ (gave up)** | **2** (target ≤ 3 F-09, ≤ 4 FT5) |

Keyboard check: the band is one Tab stop. `]` trims, Delete removes a clip (never the node: the window keydown recorder saw only ⌘Z), ⌘Z restores,
and Space plays.

## 4. Raw a11y numbers (100 % zoom, Film card)
Targets: Play 31×24 · Open editor 96×24 · Export 111×28 · clips 127×44 · borders 24×44 · timestamps 40×24 · Add from canvas 116×24 ·
Run 51.6×22 ✗ · "+" 36.5×18 ✗ · ports 12×12 ✗.
Dock: transport, zoom, snap and close 28×28 ✓ (icons 9.5–15:1), Play 32×28, clips 122×72, borders 24×72, ruler slider 512×24, resize separator 692×10 ✗.
Live region `[data-canvas-live]`: `role=status`, `aria-live=polite`.

## 5. Vote
**FIX-FIRST.** The first-timer path works: 2 clicks to a playing film, down from "impossible". But D12/F-11 are still missed at 1280×720 on the view the chip itself lands on: FT-J2 (65 % zoom), FT-J3 (Export clipped) and FT-J1 (the dock hides its own card). Each is a small layout fix.
