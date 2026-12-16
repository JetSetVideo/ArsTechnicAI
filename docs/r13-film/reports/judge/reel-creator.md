# R13 JUDGE — Social reel creator (Malik) · prefix RC-J

Walked on :3010 on 2026-12-16 in my own Playwright context (1440×900), sandbox **R13 reel-judge sandbox**
(`proj-27ea1f9f…`, Reel, 9:16, runtime 0:15). Real Import of 3 PNG photos (540×960) + a 2 s `clip.mp4` (ffmpeg lavfi
testsrc, 24 fps). Generate was answered by a `ctx.route` fake (1 call, 1 save-output) and Edit a part (NB3) by a fake
(1 call). No money was spent. Two real local exports were made with `/api/video/create`, measured with ffprobe and a
frame-by-frame decode, then deleted.
Instruments: real mouse (`page.mouse`) for wires, borders, Fit, Play and Export; real keyboard (`page.keyboard`) for N,
typed times, Delete, Space and ⌘Z; `elementFromPoint` at every control I pressed; the clock subscription for play wall
time; ffprobe `-count_frames` plus a 1×1 RGB decode of all 360 frames for cut positions.
Screenshots: `artifacts/r13-film/shots/reel-creator/J01…J13-*.png`.

## 1. Scorecard

| ID | Verdict | Measured | Evidence |
|---|---|---|---|
| **F-02** | **MET** | Wiring the 3-picture Import gave 3 clips: `photo1.png`, `photo2.png`, `photo3.png`, in file order, **9.0 s**. Each wire was one undo step (8→9→10→11→12, labelled "Linked Edit a part to Film"). Removing the wire took the entries from 4 to 3, total 8.0 s, as 1 step ("Removed a link"). ⌘Z put back 4 entries in the same order. | J05-wired.png; DOM `[data-film-clip]` aria-labels |
| **F-05** | **PARTLY** | In the dock timestamp: `3.5`→3.5 s, `+1`→4.5, `-0.5`→4.0, `12f`→0.5, `0:03.5`→3.5. Each was 1 step ("Rolled photo1.png / photo2.png"). `0`, `abc`, empty, and `-2` (which gives −1.8) were rejected: aria-invalid, a message, no undo step. **`0.1` was accepted and clamped to 0.2 s, not rejected** (RC-J3). | J08-dock-f05.png |
| **F-06** | **MET** | Play from 0: **15.000 s** of wall time for a 15.0 s film (`performance.now` stamped at playing true→false). During the clip entry (t 7.8–9.8 s), `<video>.currentTime` went **0.191 → 1.891**, `paused=false`. Space in the dock band played, then paused, with the viewport unchanged. Space+drag on the canvas panned (dx −120, dy 60) and the film did not play. Delete in the band removed photo3 only: nodes 5→5, focus moved to the next clip. | J07-playing-clip.png |
| **F-07** | **MET** (with the RC-J1 caveat) | 2/2/2/4.5/4.5 (photo1, photo2, clip.mp4 in 0 / out 2, Generate, Edit), with a dissolve after Generate. ffprobe: **duration 15.000000 s, 360 frames, 24/1 fps, 1080×1920 h264, 133,136 B**. The decode showed cuts at frames 48 / 96 / 144, a 12-frame dissolve at 240–251 (10.0–10.5 s), and the last frame at 359 with no trailing duplicate. The export became the Film's version "Export · 15.0 s · 1080×1920". | J12-export2.png; ffprobe output below |
| RC1 | **PARTLY** | Wiring clip.mp4 added 1 entry of **2.0 s**. The export contains its frames (48 frames). The clip cannot grow past 2.0 s (a +1.5 s drag was clamped, no step). An end-border drag trims the **out point** (1.5 s, "Trimmed clip.mp4 to 1.5 s"). **There is no UI for the in point** (RC-J2). Set through the store, the in point is honoured by export: the frame at the clip start has PSNR 35.1 dB against source@0.5 s and 20.5 dB against source@0 s. | J09-video-trim.png |
| RC2 | **PARTLY** | The card reads "6 clips · 17.0 s / 15.0 s", with the target in amber (rgb 255,196,107). The over/under amount ("2.0 s over the target") is only in a tooltip on the card. The dock shows "14.5 s / 15.0 s −0.5 s". After reopening in a fresh context, the target was gone (RC-J1). | J06-fitted.png |
| RC3 | **MET** | Fit to target is 1 real click: 17.0 → **15.0 s (360 f)**. Stills 2.6 s each, clip **2.0 s**, 1 undo step "Fitted Film to 15.0 s". With the clip trimmed to 1.0 s, Fit kept it at 1.0 s. | J06-fitted.png |
| RC4 | **MET** | Same measurement as F-07: per-entry durations were sent (request `clips[].sec` = 2, 2, 2, 4.5, 4.5) and the file is exact to the frame. | — |
| RC5 | **MET** | Same measurement as F-06: plays in the card and the dock, honours durations, and plays the clip inline. | — |
| RC6 | **MET** | `elementFromPoint` hit the control itself for: Add-node results (Film, Import, Generate, Animate Image), all 6 dock timestamps (40×24), the borders (24×72), the card Play/Fit buttons (when the Film is not selected), the dock Export button, and the Import chip. (The card buttons covered by the inspector are RC-J6.) | — |
| RC7 | **MET** | 3 entries labelled photo1/photo2/photo3, in file order. | J05-wired.png |
| RC8 | **NOT MET** (deferred) | SPEC moved the audio lane and beat snap to the R14 backlog. The `mix` port exists; there is no beat snap. | — |
| RC9 | **MET** | Add node (`N`, search focused) lists **Film first** for: film, timeline, montage, reel, sequence, animatic, export video, cut, clip. | J04-film-added.png |
| RC10 | **PARTLY** | A 9:16 project exports 1080×1920. Durations are clamped to ≥ 0.2 s: `0.1` became 0.2 s, and an empty field is rejected. But the format is only right while the browser's project record still has it: reopened from disk, the export hint reads **1920×1080** (RC-J1). | — |

ffprobe of export #2 (`film-r13-reel-judge-sandbox-2.mp4`):
`stream|width=1080|height=1920|r_frame_rate=24/1|duration=15.000000|nb_read_frames=360` · `format|duration=15.000000|size=133136`.

Export #1 was the reel as Malik wants it: 6 clips, clip in 0.5 / out 1.5, a dissolve after Generate, then Fit to target.
ffprobe gave **15.000000 s, 360 frames, 1080×1920, 85,937 B**. The decode runs were:
red 5 f · green 129 f · blue 67 f · clip 24 f · yellow 57 f · dissolve 9 f · purple 69 f.
The frame at 11.92 s is `b77280`, a blend of yellow `e0c030` and purple `a040c0`. The render took 1.8 s.

## 2. Findings

### RC-J1 [P1] The reel loses its 15 s target and its 9:16 frame when the project is opened from disk
- **What (measured):** In the creating context, the card read "… / 15.0 s" and Export said "1080×1920". After the context was closed by another agent, I reopened the same project from Home in a fresh context. It then read **"6 clips · 15.0 s"** with no target, and the Export hint said **"Export MP4 — 15.0 s, 1920×1080"**. The project record in `ars-technicai-projects` had only `id, name, createdAt, modifiedAt, assetCount, tags, isFavorite`. After I restored `aspectRatio: '9:16', length: '15s'` in that record, both came back.
- **Evidence:** run-s7b/s7c dumps, J07a-reopened.png.
- **Where:** `stores/projectsStore.ts:149-170` (`adoptDiskProjects` keeps only id/name). The Film reads them from the project: `components/workshop/film/player/projectFilm.ts:24-32` and `FilmExportButton.tsx` (`format = filmFormat ?? projectAspect`). `FilmDoc.format` and `targetSec` are never written when a Film is created.
- **Fix (proposed):** When a Film is created, or on its first layout with a project format/runtime, write `doc.format` and `doc.targetSec` into the film doc so they persist in the draft. Also show the frame on the card ("9:16 · 1080×1920"). Separately, adopt `type/aspectRatio/length` from the disk project.

### RC-J2 [P1] A video clip's in point cannot be set (or reset) from the UI
- **What (measured):** Dragging the clip's end border −0.5 s gave out 1.5 s (outF 36), 1 step, which is correct. ⌥-dragging the border BEFORE the clip +0.5 s gave **0 change, no undo step**. A plain drag of that border resizes the previous block. There is no "in" field in the inspector row (the field is "Length of clip.mp4"), and `[`/`]` trim the end. Once an in point exists (for example after an inner roll), no UI resets it.
- **Evidence:** J09-video-trim.png; s9 `afterAltIn` equals `afterOut`.
- **Where:** `lib/film/timing.ts:214-216`: an outer roll uses `minLen(b)`, which for a video-only block equals its length, so `d = 0`. `resizeBlock` on a video-only block moves the OUT point (`timing.ts:158-160`). Only `setClipFrames(..., 'roll')` reaches `growClip(side 'start')` (l.193-197), and only for inner borders.
- **Fix (proposed):** Give video clips a start handle (drag = `growClip(…, 'start')`, ripple) and/or an In/Out pair in the inspector clip row. ⌥-roll into a video block should move the next clip's in point, as SPEC says for Border/roll.

### RC-J3 [P2] A typed `0.1` is clamped to 0.2 s instead of rejected
- **What:** In the timestamp of photo1's end, `0.1` became photo1 = 0.2 s, with 1 undo step and no message. F-05 says "any value giving < 0.2 s is rejected".
- **Where:** the clamp in `timing.ts` `clampGrow`; the TimeField / dock caller does not check the result against `minF`.
- **Fix:** Reject with "Shortest clip is 0.2 s" (keep the value, no step), or amend F-05 to "clamped".

### RC-J4 [P2] The card shows the target but not the over/under amount
- **What:** The card reads "17.0 s / 15.0 s" (amber target). "2.0 s over the target" appears only in the `title` tooltip. The dock shows "−0.5 s". RC2 asked for a visible delta in a warning colour.
- **Where:** `components/workshop/film/band/FilmCardFace.tsx:45-55` (`FilmTotal`).
- **Fix:** Render the same signed delta span the dock uses.

### RC-J5 [P2] Add node → Film lands on top of the "Imported files" plate
- **What:** With nothing selected and no wire, N → "reel" → Enter put the 560 px Film at (114, −92). It covered the Import card (120, 160) and the plate header.
- **Evidence:** J04-film-added.png.
- **Where:** `newNodeSpot` (lib/pipeline/placement.ts) with the Film's `defaultWidth`.
- **Fix:** The free-spot search must use the 560 px width and avoid plates.

### RC-J6 [P2] When the Film is selected, its own inspector covers the card's Fit, Play and Export buttons
- **What:** With the Film at scene x 1150, zoom 0.5, and the Film selected, `elementFromPoint` at Fit (1248, 336) and Export (1364, 336) hit the inspector. The inspector and dock repeat these buttons, so the flow is not blocked.
- **Fix:** `view.revealNode(film)` on select, or put the face controls on the card's left side.

### RC-J7 [P2] Dragging a band border does not take focus, so ⌘Z goes to the last text field
- **What:** I typed a length in the inspector, then dragged a dock border (1 step), then pressed ⌘Z. The undo depth stayed 18, because `activeElement` was still the INPUT "Length of Import · 3 pictures · Edit". With focus on a band clip or the canvas, ⌘Z/⌘⇧Z worked (19→18→19).
- **Fix:** Focus the border, or its clip, on pointerdown.

### RC-J8 [P2] The Edit output clip is labelled "Import · 3 pictures · Edit"
- **What:** D4 says labels are file/picture labels. The Edit a part output shows the card's default title chain, not a picture name. The Edit also silently used 1 of the 3 imported pictures.
- **Fix:** Label it with the picture it was made from (e.g. "photo1.png · Edit") and use `meta.from`.

### RC-J9 [P2] New Project → "Reel" does not preselect 9:16 or a runtime
- **What:** The dialog shows 9:16 only as "SUGGESTED" and Runtime as "PICK ONE". If Malik clicks only Reel, the Film has no target and exports 1920×1080. I had to click 9:16 and 0:15 myself. (This is a pre-existing dialog, but D8/D9 depend on it.)
- **Fix:** A "Reel" pick should set 9:16 and 0:15 as chosen defaults.

## 3. Click/key counts (Malik's ideal path)

| Step | Before (R13 user walk) | Today (measured) |
|---|---|---|
| Sources onto the canvas | Import + pick | the same (Add Import, Pictures…, pick, Import = 4; drop not measured) |
| Create Film | not possible (overlay only) | **1**: N, "reel", Enter (lands on the plate, RC-J5) |
| Bring all sources in | ~20 (Info → Add to film per version; clipped menu; the video impossible) | **4** wire drags (3 photos + clip + Generate + Edit) |
| Reach exactly 15 s | 5 typed fields, own arithmetic | **1** click "Fit to target" |
| Preview | impossible | **1** click Play (or Space in the band) |
| Export MP4 9:16 15.00 s | impossible (the API gave 17.9 s) | **1** click Export (1.6–1.8 s render) |
| **Total after import** | ~30 actions + a workaround, and no play/export | **8 actions** (the target was ≤6; marquee + F would save 3, not measured here) |
| F-07 variant | — | +1 band Delete + 4 typed lengths (click, type, Enter) |

## 4. Vote
**FIX-FIRST.** Malik's whole reel now works end to end: it plays at real speed, Fit is exact, and the export is frame-exact at 15.000 s / 360 f / 1080×1920. But a reel can silently export 16:9 with no target once the project is opened from disk (RC-J1), and a clip's in point is unreachable (RC-J2). Both are small, contained fixes.

## Cleanup
- The context was navigated to about:blank and then closed.
- Deleted the drafts for `proj-27ea1f9f…` and the abandoned first sandbox `proj-8df384ea…` (it was created without 9:16/0:15), plus `held-pictures-proj-27ea1f9f…`.
- Deleted the 12 `public/generated` files owned by `proj-27ea1f9f…` and their sidecars: 3 `imp-*` webp, 3 `imp-*-original.png`, `imp-*-clip.mp4` + poster, `R13-reel-judge-sandbox_generate_1.webp`, `film-r13-reel-judge-sandbox-{1,2}.mp4`. Also the fake `nb3-r13jreel-edit-0.png` and the fixture folder.
- `public/exports/video-47684ec5….mp4` is from before this walk and was left alone.
- The first project's entry may still be listed in the shared browser profile's localStorage list; its draft is gone.
