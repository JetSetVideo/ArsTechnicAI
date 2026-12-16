# R13 Film node — film-editor expert brief (editor-expert)

Role: senior picture/animatic editor (Premiere, Resolve, Final Cut, Storyboard Pro, Toon Boom Harmony).
Scope: how a professional expects a node-based film band to behave; judgement of DRAFT F1–F6; a walk of the
CURRENT strip; testable requirements. Opinions are marked **(opinion)**; app facts cite file:line or a shot.

## 0. Current code facts used below
- Strip = `components/workshop/SceneStrip.tsx` (239 l.). Duration = `<input type=number min=0.2 step=0.1>` per card
  (SceneStrip.tsx:194-204); total shown with `toFixed(1)` (l.27, 84). Cards are fixed-width, NOT proportional to time.
- Reorder = HTML5 drag (l.146-181) + Earlier/Later buttons (l.219-226); remove = ✕ (l.227).
- New scene default = 3 s, transition `cut` (stores/pipelineStore.ts:1752-1753); `updateScene` writes any number
  with no clamp (pipelineStore.ts:1783-1786) — `min=0.2` is only an input hint.
- `SceneRef` = {nodeId, variantId, label, duration, transition, note} (types/pipeline.ts:375-383): no in/out, no group
  link, no manual/equal flag, no fps.
- Render: pages/api/video/create.ts uses ONE `duration` for every frame (l.45, 97) and only `fade|none` (l.46, 108),
  fps 24/30 by preset (l.30-35). Per-clip durations and the `TRANSITIONS` list are not honoured on export.
- No playhead, no player, no timecode, no keyboard handling in SceneStrip.tsx (grep: no `onKeyDown`).

## 1. Vocabulary (use exactly these words in UI, code and docs)
| Term | Definition (one meaning only) |
|---|---|
| **film** | The ordered, timed result of one Film node: a list of entries on one band, plus fps and output size. Code: `FilmDoc`. |
| **band** (code: `track`) | The single horizontal video track of a film; x = time. The UI says "band"; code may say `track` if an audio lane ever comes (then "video band" / "audio band"). |
| **clip** | One picture or video occurrence on the band with its own duration (and in/out for video). A still is a clip too. Code: `FilmClip`. |
| **block** | A group/subgroup entry on the band: one contiguous run of clips that came from one wire to a group. Has its own length and a timing mode (`equal` / `manual`). Code: `FilmBlock`. |
| **edit point** (cut point) | The boundary between two adjacent clips; the place a trim acts on. |
| **border / trim handle** | The grab zone on either side of an edit point (≥ 8 px hit area each side). Left half trims the outgoing clip's end, right half the incoming clip's start — for stills both resolve to the same edit point. |
| **ripple trim** | Change one clip's duration; everything after it moves; the film's total length changes by the same amount. |
| **roll trim** | Move an edit point between two clips: one clip grows, its neighbour shrinks by the same amount; total length unchanged. |
| **in / out** | (a) For a video clip: the source times where the clip starts/ends inside its media. (b) For the film: a marked range (I / O) used for loop-play and partial export. Never used to mean a clip's position on the band. |
| **timestamp** | A film-time label: start or end of a clip on the band (`0:03.5`), shown at the edit point; click → inline editor. |
| **duration** | Length of a clip or block on screen, in seconds; stored as an integer number of frames at the film fps. |
| **playhead** | The vertical line marking the current film time; what the preview shows. |
| **scrub** | Dragging the playhead (in the ruler or on the card's mini band) with the preview updating live. |
| **hold** | A still clip's time on screen. "Hold 3 s" = a 3-s still clip. |
| **cut** | An edit point with no transition (instant change). Also the default transition value `cut`. |
| **transition** | An effect across an edit point (dissolve, fade-through-black, wipe…) with a duration centred on the edit point; it never changes the total length. |
| **equal split** | Block timing mode: block length L is divided equally among its N clips (each L/N, rounded to frames, remainder frames to the first clips). |
| **manual timing** | Block timing mode after the user trims inside a block or types a clip time: each clip keeps its own duration. |
| **export / render** | Producing an MP4 file from the film via `/api/video/create`. "Play" never renders; "Export" always does. |

## 2. Expected interactions (gestures + shortcuts)
Focus rule: keys act on the band only when focus is inside the Film editor or the Film card is selected;
otherwise the canvas keeps them (Delete = delete node, ⌘Z = canvas undo — the same undo stack, one step per gesture).

| Action | Gesture / key | Expected result |
|---|---|---|
| Play / pause | **Space** | Toggles playback from the playhead; at the end, Space restarts from 0 (or from In). |
| Shuttle | **J / K / L** | L play forward, L again ×2, ×4; J same in reverse; K stop. K+L / K+J held = slow forward/back (1 frame per tick). |
| Step | **← / →** | Playhead −/+ 1 frame. **Shift+← / →** = −/+ 1 s. **↑ / ↓** = previous / next edit point. |
| Start / end | **Home / End** | Playhead to 0 / to film end. |
| Mark range | **I / O**, **⌥X** clear | Sets film In/Out (loop-play and "Export range"). With a video clip selected in its trim view, I/O set the clip's source in/out. |
| Undo / redo | **⌘Z / ⇧⌘Z** | One step per completed gesture (a whole border drag = 1 step; a typed time = 1 step). |
| Delete | **Delete / ⌫** | Removes the selected clip(s) and closes the gap (ripple delete — the band has no gaps). Inside an equal block: block keeps L, re-splits over N−1. |
| Ripple trim | drag a border | Default **(opinion, argued in 2.1)**. Outgoing clip changes, total changes, later clips shift. |
| Roll trim | **⌥-drag** a border | Edit point moves, total unchanged. Cursor changes (ripple ⟦ vs roll ⟧⟦) BEFORE the press. |
| Snap | on by default; **S** toggles; **Shift** held while dragging = no snap, frame-accurate | Snaps to: playhead, other edit points, whole seconds, block edges; snap radius 8 px; a snap flashes a vertical guide. |
| Type a time | **double-click** (or click + Enter) a timestamp or the duration label | Inline field, text selected. Enter commits, Esc cancels, Tab moves to the next edit point. |
| Reorder | drag a clip body; **⌥← / ⌥→** move selected clip one slot | Insert-and-shift (no overwrite). A block moves as one unit unless the drag starts inside an expanded block. |
| Zoom band | **⌘+ / ⌘−**, pinch / ctrl-wheel over the band, **\\** (or ⇧Z) fit | Zoom is anchored on the playhead (or pointer for pinch); band zoom is independent of canvas zoom. |
| Select | click; ⇧-click range; ⌘-click toggle | Selected clip's node is also highlighted on the canvas (one click to "find source"). |

Typing formats (parser, all → frames at film fps):
`3` → 3 s · `3.5` / `3,5` → 3.5 s · `0:03.5` → 3.5 s · `1:02` → 62 s · `00:00:03:12` (SMPTE) → 3 s 12 f ·
`12f` → 12 frames · `+1` / `-0.5` → relative to the current value · `*2` / `/2` (opinion: nice-to-have).
On a **duration** label: sets that clip's duration (ripple). On a **timestamp** (edit point): moves that edit point
to the typed film time = ripple of the clip before it (⌥+Enter = roll). Invalid → field shakes, value kept, no undo step.
Values are rounded to the nearest frame; the label shows 1 decimal (`3.5 s`) and the frame count on hover.

### 2.1 Ripple by default (argument)
- Premiere's selection-tool trim leaves gaps; FCP's magnetic timeline and Storyboard Pro panel timing ripple. In a
  gapless, single-band animatic every one of my sessions means "make this shot longer and push the rest" — ripple.
  A gap has no meaning here (black? previous hold?), so a Premiere-style trim must not exist.
- Roll (⌥) is the second most used: re-balancing two shots without changing the cut's length to music/VO.
- Consequence: a border drag changes the total; the header total updates live during the drag (`12.0 s → 12.5 s`).
- Exception: **inner borders of a block roll by default** (they redistribute the block's L, which is what
  "each asset takes the same proportion… the user can change this" means); ⌥ on an inner border ripples the block.

### 2.2 Minimum clip, snapping, zoom numbers
- Minimum duration = **1 frame** in the model; the default UI floor while dragging = **0.2 s** (current input min,
  SceneStrip.tsx:197) — dragging stops there; typing `1f` can go lower. Drawn minimum width = **12 px**; below that
  the clip draws as a 12-px sliver and its label moves to a tooltip; borders keep an 8-px hit area that never overlaps
  the neighbour's.
- Zoom range: 10 px/s … 400 px/s; default fit-to-width on open; 100 px/s is the reference for tests.
- Snap: 8 px screen radius (so 0.08 s at 100 px/s); frame-quantised always (never 3.4999 s).

### 2.3 Blocks (group entries)
- Drawn as one rounded container with the group's name + colour in a header strip; its clips inside, thin inner
  borders. Outer borders = block edges: ripple the block; in **equal** mode the clips re-split; in **manual** mode
  all clips scale proportionally (frame-rounded, floored at the minimum).
- Inner border drag = roll (block length unchanged) and switches the block to **manual**; a badge "manual" with a
  one-click **Even out** (back to equal split) on the block header.
- Double-click a block header = select the source group on the canvas; ⏎ on a selected block = expand/collapse it.

## 3. DRAFT items — verdicts
| Item | Verdict | Reasons / change |
|---|---|---|
| **F1 Film node** | **Agree, change the editing surface** | A node is right (several cuts per project, wired sources). But frame-accurate trimming cannot happen on a card at 30–140 % canvas zoom. Card face = poster + mini band + play/scrub + total; the real editor = a **docked bottom timeline panel** (where the strip lives today, full canvas width, own zoom), opened by double-click / Enter on the card. Not a modal: editors keep the canvas (sources) visible while cutting. Several Film nodes allowed; the dock shows the selected one (title in the dock header). |
| **F2 Connect to order** | **Agree, with an order rule** | (1) A new wire APPENDS at the end of the band (append-edit); dropping a wire/card onto the docked band INSERTS at the drop point (insert-edit). (2) Band order is stored in the Film node (`entries[]`), never re-derived from edge order or canvas position after the first insert — otherwise moving a card on the canvas would re-cut the film. (3) Group members enter in the group's reading order (Arrange order, else left→right, top→bottom) once; afterwards the block's inner order is the band's. (4) Unwiring removes the entry (one undo step, toast "Removed 'Shot 3' from Film — Undo"). (5) The same source may appear twice (editors reuse shots): one wire = one entry; "Add again" duplicates without a 2nd wire. (6) Source choice: a multi-picture node brings ALL its pictures as a block (today only the active one is added — see W3). |
| **F3 Band / trim** | **Agree, specify** | Widths proportional to duration (W5). Ripple by default, ⌥ = roll (2.1). Timestamps on edit points + editable duration label, parser in §2. Frame-quantised. Live total in the header. |
| **F4 Equal split** | **Agree, with 3 states + edge cases below** | Block modes: `auto` (L = N × default hold, user never set L), `equal` (user set L; each L/N), `manual` (per-clip durations). |
| **F5 Play / export** | **Agree, add range + parity** | Player must honour per-clip durations and transitions; preview and export must give the same total (± 1 frame). Today export cannot: create.ts uses one duration for all frames (l.45, 97) and fade/none only (l.46,108) → server needs per-clip `durations[]` + transition list. Add I/O range loop, Export range, and a "Render…" progress with cancel. Play never spends; export is local ffmpeg (free) — still confirm before overwriting a file. |
| **F6 Few clicks** | **Agree, name the paths** | Target: any source → on the band in ≤ 2 actions: (a) drag a card/plate onto the Film card or dock (1 gesture); (b) select N cards + **"Add to film"** in the selection bar (1 click, adds in selection reading order); (c) wire output → Film (1 gesture); (d) link-wheel slice "Film" when dragging a wire into empty canvas (spawns + wires); (e) the inspector "Add to film" stays. Keyboard: selected cards + **⇧F** "add to film" (opinion; F alone is often fit-view). |

### 3.1 Equal-split edge cases (decisions)
- **Group gains an asset** — `auto`: block grows by one default hold (no existing shot changes). `equal`: L kept, all
  re-split to L/(N+1) (L is the user's contract, e.g. "this beat is 6 s"). `manual`: existing durations kept, new clip
  gets the block's mean duration and is appended at the group-order position; block grows; header badge "+1 new".
- **Group loses an asset** — `auto`: block shrinks by that clip. `equal`: L kept, re-split over N−1. `manual`: the clip's
  time is ripple-removed (block shrinks); never silently stretch neighbours. N = 0 → block stays as an empty
  placeholder 1 s with "Group is empty" (so the cut position isn't lost), removable with Delete.
- **Video clip inside a group** — videos have a natural length: they are excluded from the split. Stills share
  `L − Σvideo` equally. If that leaves < min per still, the block grows to `Σvideo + N_stills × min` and warns.
  A video can be trimmed shorter (in/out) but not extended past its media; dragging past shows a hatched stop.
  (Speed change / freeze-frame = later, opinion.)
- **Nested subgroups — flatten for timing, keep a bracket for selection** (opinion, argued): "each asset takes the
  same proportion as the others" reads per-asset across the whole group, so timing = flat (a subgroup of 5 in a group
  of 10 gives each 1/10, not ½·⅕). Nested per-level splitting gives durations nobody can predict. But the subgroup
  stays visible as a thin labelled bracket under its clips (like Storyboard Pro scene markers over panels), selectable
  as a unit (move/delete/Even out). Premiere-style nested sequences that HIDE their contents are wrong for an animatic.
- **Source changes after timing** — a clip follows its node's ACTIVE picture by default (a re-generation updates the
  cut, timings kept); a per-clip **Pin version** freezes it. Deleting the source node keeps the clip as "offline" (red,
  last thumbnail) until removed — never silently shortens the film.

## 4. Walk of the current strip (measured, :3010, project "R13 editor sandbox", 1440×900)
Setup: 3 Import nodes via the inspector file picker (node A = a/b/c PNG, B = b, C = c). Shots in
`artifacts/r13-film/shots/editor/`. Paid routes were fulfilled with 418 by `ctx.route` (none were called).
| # | Friction (measured) | Evidence |
|---|---|---|
| W1 | **"+ Add scene" menu is unusable**: it opens upward (menu y=654) but the strip is `overflow:hidden` (strip y=773, z 45), so the 3 items are clipped; `elementFromPoint` at an item centre = the canvas; Playwright click timed out (30 s). | 04-add-menu.png; probe s6 |
| W2 | Empty-state hint wraps into broken columns ("+ Add / scene", "Info" as separate cells). | 04-add-menu.png bottom |
| W3 | A 3-picture Import adds ONE scene (its active picture), labelled "Import · 3 pictures v3"; the other 2 need separate steps. 3 nodes → 3× (select, Info tab, Add to film) = 9 actions. | s7 store dump: scenes = [`Import · 3 pictures v3`, `b.png v1`, `c.png v1`] |
| W4 | **Typing "3.5" stores 5** (controlled `type=number` + `Number()` eats the "."); "0:03.5" → 5; "+1" → 1; "-2" → 2; "0" and empty → **0 s accepted**. Arrow-up steps 0.1. | s8/s9: typed35 = {store:5, shown:"05"}, formats dump |
| W5 | Cards are fixed 104 px regardless of duration (6 s and 3 s same width): no time sense. | s8 widths6 = [104,104,104] |
| W6 | Duration field 36×14.5 px, transition select 47×16 px showing "Hard c…" truncated; display uses locale comma "3,1" while the header says "9.1s". | s9 cardParts; 07b-strip-zoom.png |
| W7 | Reorder by drag did not move anything in the harness (Playwright `dragTo` on card and thumb, and a stepped mouse drag); Earlier/Later buttons work: moving the 3rd clip to 1st = 2 clicks. (HTML5 DnD may work in a real Chrome — not proven either way.) | s8/s9/s10 order dumps |
| W8 | No playhead, ruler, timecode, preview, Space/J/K/L: Space with a card clicked did nothing (focus went to the canvas). | s8 spaceEffect; SceneStrip.tsx has no key handler |
| W9 | Undo of a typed duration took 2 ⌘Z steps (5 → 5 → 3) — per-keystroke writes, not one step per commit. | s9 after1Undo=5, after2Undo=3 |
| W10 | With a node selected, the inspector (right, ~312 px) covers the strip's right end and "+ Add scene" sits under it; strip covers canvas y>718 once it has scenes (strip rect 272,718,844×174). | 04-add-menu.png; s10 stripRect |

## 5. Top-10 requirements (MUST = R1–R7, SHOULD = R8–R10)
Reference zoom 100 px/s, 24 fps, film = A 3.0 s, B 3.0 s, C 3.0 s (total 9.0 s) unless stated.
| ID | Requirement | Acceptance (measurable) |
|---|---|---|
| R1 MUST | Clip width ∝ duration | At 100 px/s a 3.0 s clip is 300 ± 1 px and a 6.0 s clip 600 ± 1 px; drawn min 12 px. |
| R2 MUST | Ripple trim on border drag | Drag A's right border +50 px → A = 3.5 s (84 f), B/C unchanged and shifted +0.5 s, total 9.5 s, header updates during the drag, ONE ⌘Z restores 9.0 s. |
| R3 MUST | Roll trim with ⌥ | ⌥-drag A|B edit point +50 px → A 3.5, B 2.5, total stays 9.0 s, one undo step. |
| R4 MUST | Exact time entry | Double-click A's duration, type `3.5`⏎ → 3.5 s; `0:03.5` → 3.5; `+1` → old+1; `12f` → 0.5 s; `0`, `-2`, `abc` → rejected, value kept, 0 undo steps; one undo step per commit. |
| R5 MUST | Group block equal split | Wire a 3-picture group with L = 6 s → one block, clips 2.0/2.0/2.0 s; drag an inner border +50 px → 2.5/1.5/2.0, L 6.0, block badge "manual"; **Even out** → 2/2/2 (1 undo step each). Add a 4th asset in `equal` → 1.5 s each, L 6.0. |
| R6 MUST | Playback parity | Space plays from the playhead; at 9.0 s total the preview reaches End in 9.0 ± 0.1 s wall time; exported MP4 duration (ffprobe) = 9.0 ± 1 frame with per-clip 3.5/2.5/3.0 honoured; transitions do not change the total. |
| R7 MUST | Keyboard transport | With focus in the Film editor: Space toggles, L/J/K shuttle, ←/→ = ±1 frame (playhead moves 1/24 s), ↑/↓ jump edit points, Home/End = 0 / total, I/O set range; none of these keys reach the canvas (no node deleted / canvas panned). |
| R8 SHOULD | Few-click assembly | From 3 picture cards on canvas: select all + "Add to film" = ≤ 2 actions to get 3 clips in selection reading order; dragging a 3-picture node onto the Film card = 1 gesture → 3 clips (W3 fixed). |
| R9 SHOULD | Snapping | With snapping on, dragging a border within 8 px of the playhead or another edit point lands exactly on it (frame-exact); Shift held = no snap, 1-frame resolution; S toggles and the state is visible. |
| R10 SHOULD | Band zoom independent of canvas | ⌘+/⌘−/pinch over the dock changes px/s (10…400) anchored on the playhead; `\` fits the film to the dock width ± 2 px; canvas zoom % unchanged. |

### Notes for implementers (opinion)
- Store durations as integer frames (`frames: number`, film `fps`), derive seconds for display; it kills W4-type
  float bugs and makes snapping/undo exact. Keep `SceneRef.duration` (seconds) readable for old drafts on load.
- Text fields for times must be `type=text inputmode=decimal` with a parser, committed on Enter/blur (fixes W4, W9).
