# R13 Film — JUDGE: Keyboard power user (Sam)

Walk: 2026-12-16, :3010, Playwright MCP own context (1440×900), project `R13 power-user judge sandbox`
(proj-99dc4858…, deleted after). 12 Import cards p1..p12 seeded with EXISTING `/generated/imp-*.webp` (no uploads,
no new files). Instrument: real `page.keyboard.press` with `document.activeElement` read after EVERY key, a
window-level `keydown` recorder (keys leaking to canvas shortcuts), store diffs (nodes/edges/entries/undoDepth),
`__arsFilmClock(id).get()`, and the History panel text. Scripts: `~/.hermes/cache/scratch/r13/puj/s*.body.js`.
Shots: `artifacts/r13-film/shots/power-user-judge/NN-*.png`. **teleport** = `.focus()` used by the script (no key).
The shared browser closed my context twice mid-walk. I reopened the project from its draft, so undo counts restart at those points.

## 1. Scorecard

| ID | Verdict | Measured | Evidence |
|---|---|---|---|
| **F-01** | **MET** | Add node: `film`, `timeline`, `montage`, `reel`, `cut`, `séquence`, `clip`, `edit` → **Film is #1 in 8/8**. The picture-wire link wheel offers Film (under the **"Montage"** slice). | s2 `rank`; s6 `wheel` = Moodboard…Motion, **Montage**, Delivery; 03-wheel-from-picture.png |
| **F-05** | **PARTLY** | Clip 1 field (Enter): `1.5`⏎ → **1.5 s** · `0:02` → 2.0 · `+1` → 3.0 · `-0.5` → 2.5 · `12f` → 0.5 (24 fps) · `0` → "A time must be longer than 0" · `abc` → "“abc” is not a time" · `-5` → refused. 0 store writes while typing, **1 undo step per commit**. **But** on clip 5 (12.0–15.0 s), `1.5`⏎ was **clamped and committed as 0.2 s**, not refused (PU-J-2). | s10 `typed[]`; s12 `midAbs` → "Clip 5 of 9, p4.webp, 0.2 s", err null |
| **F-10** | **MET** | 8 picked cards + **F** → `entries +8`, **1 key**, **1 undo step** ("Added 8 clips to Film"), canvas reading order. `[`/`]`/⇧`]` trims ±0.1 / +1 s; Enter-typed times work. **0 BODY landings** across ~110 band/dock keys. (Picking itself needs the mouse: PU-4.) | s8 `F`, `order`; s10/s11/s12 focus log; 06-after-F.png, 07-band-typed.png |
| PU-1 Film findable | **PARTLY** | Add node: MET (above). Wheel: Film sits behind "Montage", **7 arrows + Enter = 8 keys** after the wheel opens (target ≤ 2). The slice is not named "Film". | s7 `arrowsToMontage: 7` |
| PU-2 Picture wires accepted | **MET** | Film in-port Enter → 7 Shift+Tab → p12 out Enter: **+1 edge, +1 clip, +1 undo** ("Linked p12 to Film"), **9 keys**. Refused audio←picture: 0 edges, and a role=status toast says "p12 has no audio output. It gives pictures…". (`[data-canvas-live]` still says "Wire started…", PU-J-9.) | s5 `w1`; s14 `refusal`; 09-refusal.png |
| PU-3 Selection → film in 1 key | **MET** | F: 8/8 clips, order p1,p2,p3,p4,p7,p8,p9,p10 (canvas rows), 1 step, label "Added 8 clips to Film". Selection bar shows **"Add to film (F)"**. | s8 |
| PU-4 Keyboard multi-select | **NOT MET** | On a focused card, `X`, `Shift+Space` and `Shift+Enter` pick nothing (no selection bar). The header icon is a `SPAN tabindex=-1`. F on a focused card with nothing picked does nothing; it only announces "Pick cards or a group first…". I picked the 8 cards with **8 Shift+clicks** on header icons (8/8 hit). | s6 `pickTry`, `fFocused`, `headerIcon`; 05-picked-8.png |
| PU-5 Durations typed, not streamed | **PARTLY** | Commit only on Enter (`midUndo 0` for all 8 entries). Every accepted entry = exactly 1 undo step. Exact values as in F-05. Misses: out-of-range values are clamped, not refused (PU-J-2). The field edits the clip's **end time** (clip 5 opens showing "15.0"), so a typed hold length is only right on clip 1 or with ± (PU-J-3). | s10, s12 |
| PU-6 Focus never drops to BODY | **PARTLY** | Inside the film node and dock: **0/≈110** BODY landings (8 visits, 2 moves, 3 trims, 8 typed incl. 3 refusals + Esc, 10 transport keys, ⌘G, 2 Deletes, 12 ⌘Z, 2 ⇧⌘Z, 19 dock keys, dock ⌘Z). Esc from the band → "Film card" div; Esc in the dock → Film card port. **BODY landings: 3**: ⌘Z of a wheel-spawned Film (its focused port is removed); Tab past the dock's last stop; F leaves focus where it was (BODY after a mouse pick), with no move to the Film. | s7 `afterUndo.focus: BODY`; s12 `dockTabs[-1]: BODY` |
| PU-7 Band = 1 Tab stop, arrows | **MET** | Clip 1 tabindex 0, the rest −1. **8 → visit 9 clips** (was 40 Tab stops). ⌥← ×2 moved p10 9→8→7 with focus following. Card → band = 4 Tabs. BODY (with a selection) → band = 9 Shift+Tabs. | s9 `focusables`, `shiftTabFromBody`; s10 steps |
| PU-8 No collisions | **PARTLY** | Behaviour all MET. Delete/Backspace in band: entries −1, **nodes Δ0**, focus to the next clip. Space/K in band play/pause the clock. Space on the canvas does not play and reaches the window (pan). ⌘G in band: 0 groups. F/N in band and dock: no add, no menu. Window recorder: **no band/dock key reached window listeners** (only Alt/Shift modifier downs). Missing: the "absent from the §5 table" unit test. r13-wiring.test.ts tests only the guard (`shortcutBlocked`). | s10 `leak`, `cmdG`; s11 `fnInBand`, `spaceCanvas`; s12 dock |
| PU-9 Specific undo labels | **MET** | History: "Added 8 clips to Film", "Linked p12 to Film", "Added Film", "Trimmed p12.webp to 1.5 s", "Moved p10", "Removed p1 from Film". 12/12 film steps undo one at a time. (Today: 13 × "Updated the film strip".) Nit: "Moved p10" has no destination (PU-J-10). | s11 `hist`, `undo[]` |
| PU-10 Entry points, ≤ 25 keys | **PARTLY** | **N** and **/** open Add node with the search focused (s2). The whole task after the pick takes **20 keys** (§3), meeting ≤ 25. **Missing:** Enter on the focused canvas opens no wheel; **⇧F** does nothing. The one-option "Montage" slice commits a Film on Enter with no fan or warning (the W8 pattern again). | s12 `canvasEnter.wheel:false`, `shiftF`; s7 log |

Out-of-scope checks, all observed working: dock Space/K/J/L/⇧L/Home/End/↑↓ (edit points), ⌘+ zooms (px/s 34.9→43.7), `\` fits back, S toggles snapping (aria-pressed true→false), Delete/N/F inert in the dock, ⌘Z inside the dock keeps focus on the clip.

## 2. Findings

### PU-J-1 [P1] No keyboard pick, so "selection → film" needs the mouse
What: on a focused card (port stop), `X`, `Shift+Space` and `Shift+Enter` change nothing (no selection bar, `selectedId` unchanged). The header icon is a non-focusable `SPAN`. F with a card merely focused announces "Pick cards or a group first". Sam must Shift+click 8 times.
Evidence: s6 `pickTry`, `headerIcon` {SPAN, tabIndex −1}; s8 used 8 mouse clicks.
Where: components/workshop/PipelineNodeCard.tsx:447 `togglePick` is reached only from pointer handlers (:462, :473).
Fix: add `x` to `filmShortcut` (flow/useFilmShortcuts.ts) as `'pick'`: toggle the card that holds focus (`closest('[data-node]')`) through the same `onPickedChange`, and announce "p3 picked · 4 picked". Same guard; X is free per the taken-keys table. Optional: F with nothing picked but a focused card sends that card.

### PU-J-2 [P1] A typed time that gives < 0.2 s is clamped and committed, not refused (F-05)
What: clip 5 spans 12.0–15.0 s. `Enter`, `1.5`, `Enter` gives **"Clip 5 of 9, p4.webp, 0.2 s"**, total 27.0→24.2 s, 1 undo step, no error. F-05 says such values "are rejected".
Evidence: s12 `midAbs` {after: clip 5 0.2 s, err: null}; live "Trimmed p4.webp to 0.2 s. Film is 24.2 s."
Where: FilmBand.tsx:184 `commitTimestamp` → lib/film/timing.ts:224 `setBorderTime` → `dragBorder` clamps to `minLen`. TimeField.tsx only checks `parseTime` (> 0).
Fix: give TimeField a `validate(frames) → reason|null` prop. In the band, refuse when `timeF < clip.startF + minLen` ("Ends before p4 can last 0.2 s — type 12.2 or more, or −/+ to nudge"). The field stays open, nothing is written.

### PU-J-3 [P2] The clip field edits the END time, so typed holds only work on clip 1
What: the field opens with the absolute end ("15.0" on clip 5). Sam's "hold 1.5 s" is right only on clip 1 or as a ± delta. Combined with PU-J-2, a natural `1.5` silently wrecks a clip.
Evidence: s12 `midField: "15.0"`.
Where: FilmBand.tsx `setEditing(focused)` → border field; per D5 this is by design.
Fix: keep D5, but put the clip length in the field's hint/label ("End of p4 · now 3.0 s long") and accept a length form, e.g. `=1.5` or `1.5s`, as "set this clip's length".

### PU-J-4 [P2] Film on the picture wheel is 8 keys deep and the slice commits on Enter
What: from an open wheel, Film = 7 × → to "Montage" + Enter. Enter immediately adds Film + wire (one-option slice, no fan). It is undoable ("Added Film") but unannounced.
Evidence: s7 log; 04-montage-fan.png.
Fix: for image/video/group wires put the Film slice first (or name it "Film"). Add type-ahead (`f` jumps to Film) in ChoiceWheel. A one-option slice's aria-label should say "adds Film".

### PU-J-5 [P2] Enter on the canvas and ⇧F are not wired (PU-10)
What: focused canvas + Enter → no wheel. ⇧F → nothing (focus and live region unchanged).
Evidence: s12 `canvasEnter.wheel:false`, `shiftF`.
Fix: in useFilmShortcuts, map `F` with Shift to "focus the target Film's band" (roving clip). Optional: canvas Enter opens the Add wheel at the centre.

### PU-J-6 [P2] Esc on a clip inside the dock does nothing
What: dock open, focus on a dock clip, Esc → the dock stays open and focus stays on the clip. The band's Esc looks for `closest('[data-node]')` (none in the dock) and still stops propagation, so the dock's own Esc never runs. Esc on any other dock control closes the dock (focus → Film card port, good).
Evidence: s13 `afterDockEsc` = clip {band,dock}; s12 `dockEsc1` closed when focus was on a dock button.
Where: FilmBand.tsx:229.
Fix: when there is no `[data-node]` ancestor, leave Escape unhandled (no preventDefault/stopPropagation) so FilmEditorDock closes.

### PU-J-7 [P2] Remaining BODY landings
What: (a) ⌘Z of a wheel-spawned Film removes the focused port and lands on BODY. (b) Tab after the dock's last stop (its clip) lands on BODY. (c) F does not move focus, so after a mouse pick the next key starts from BODY.
Evidence: s7 `afterUndo.focus`, s12 `dockTabs`, s8 `F.focus`.
Fix: (a) after an undo, if `document.activeElement === body`, call `focusCanvas()` (canvasAnnouncer). (b) the dock is the last element; wrap with a sentinel back to the canvas. (c) optional: F then ⇧F (PU-J-5) covers it.

### PU-J-8 [P2] Unlabelled buttons in the Film card / inspector Tab order
What: an empty Film card has a `BUTTON ""` between Run and Export. The inspector has two more `BUTTON ""` after "Target film length".
Evidence: s3 `tabFwd[9..10]`, s4 `tabBack[2]`.
Fix: aria-label + title naming action and shortcut (COMMON-B quality bar).

### PU-J-9 [P2] Canvas live region is stale after a refused wire
What: the toast (role=status) says "p12 has no audio output…", while `[data-canvas-live]` still reads "Wire started from Film · Audio mix…".
Evidence: s14.
Fix: the refusal path should also call `announce(reason)`.

### PU-J-10 [P2] "Moved p10" label lacks the destination
What: the History panel shows "Moved p10". The announcement has "to place 7 of 9", the label does not.
Where: FilmBand.tsx:158, :311.
Fix: label `Moved p10 to #7`.

### PU-J-11 [P2] JUDGE key list says dock `+`; the code binds ⌘+ / ⌘−
What: bare `+` in the dock changes nothing (px/s 34.947 → 34.947). ⌘+ zooms. The dock buttons correctly say ⌘+.
Where: player/useDockZoom.ts (requires meta/ctrl).
Fix: doc only (JUDGE.md), or accept bare +/- when focus is inside the dock and not in a text field.

### PU-J-12 [P2] Wiring far cards by keyboard is still Tab-heavy
What: 5 Tab stops per picture card (Expand, Make a film, Open, Layers, port) and 6 on the Film card before its port. Nearest card = 9 keys. Each card further away costs +5 one way.
Evidence: s4 `tabBack`.
Fix: PU-J-1 (X + F) makes this path optional; the stop count is a card-wide issue, not Film's.

## 3. Key counts: Sam's task (8 pictures → film, 2 custom holds, play)

| Step | Before (users/power-user.md) | Today (measured) |
|---|---|---|
| Open Add node + add Film | 46 Tabs + 9 = **55** | `N` `film` `Enter` = **6** (or 0: F creates a Film if none exists) |
| Find Film in the picture wheel | not present | 8 keys after the wheel opens |
| Pick 8 cards | impossible by keyboard | impossible by keyboard: **8 Shift+clicks** |
| Send 8 to film | 76 keys → 4/8 added, 4 focus losses; ≥ 150 for 8 | **F = 1** (8/8, 1 undo step) |
| Reach the band | — | 9 Shift+Tab from BODY (4 Tab from the card) |
| Visit 9 clips | 40 Tab stops | 8 arrows |
| Hold 2 s on clip 1 | wrong (1.5 → 5 s, 4 undo steps) | Enter `2` Enter = **3** |
| Hold 1.5 s on clip 2 | wrong | → Enter `3.5` Enter = **6** (end-time semantics) |
| Play | — | Space = **1** |
| **Total after pick** | **≥ 150 keys, wrong durations** | **20 keys** (1 + 9 + 3 + 6 + 1), 0 mouse, exact durations |

Overall: ≥ 150 keys before, 20 keys + 8 pointer picks now. With PU-J-1 (X) the pick becomes ~8 × (≤ 5 Tab + X), and with PU-J-5 (⇧F) the 9 Shift+Tabs become 1 key.

## 4. Vote

**FIX-FIRST.** The Film's own keyboard model ships-ready: 1 Tab stop, exact typed times, 0 focus drops in the band, no canvas collisions, specific undo labels. But two P1s block Sam: there is no keyboard pick (PU-J-1), and a typed out-of-range time is silently clamped instead of refused (PU-J-2). Both are small, local fixes.

Cleanup: Playwright context closed (navigated to about:blank first). `.ars-data/pipeline-proj-99dc4858…-draft.json` and
`held-pictures-proj-99dc4858….json` deleted. No `public/generated` files were created (seeds reused existing files; no
owner sidecar names the project). No source files touched.
