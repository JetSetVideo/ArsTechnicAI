# R13 persona — Social reel creator (Malik)

Walked on :3010 on 2026-12-16, using my own Playwright context and the sandbox project `R13 reel-creator sandbox`
(proj-07592ac0…). No money was spent: Generate and NB3 were answered by `p.route` fakes. There was one real local
ffmpeg export of tiny frames (180×320), and it was deleted afterwards.
Screenshots: `artifacts/r13-film/shots/reel-creator/NN-*.png`.

## Story
Malik is making a 15 s vertical reel for a product drop. He has 3 phone photos, a 2 s B-roll clip, one AI picture
from a Generate card and one retouched photo from an Edit card. He wants them in this order: photo, photo, clip,
AI picture, edit, photo, with cuts on the beat of a track. He wants to see it play before he exports.

## Walk log
| # | Action (as Malik) | Result (measured) | Shot |
|---|---|---|---|
| 1 | New Project → Reel, 9:16, 0:15 | Can be picked at creation | 02-create-reel-916-15s.png |
| 2 | Open the workshop | Film order shows "0 scenes · 0.0s". It does not show the 15 s target or the 9:16 frame. Its "Add scene" button overlaps the "0 nodes · 0 links" label | 03-empty-workshop.png |
| 3 | Add node → Import, then pick 3 PNGs + clip.mp4 together | Import worked. I got one card "Import · 3 pictures" plus a second card `clip.mp4` (kind video; the version has `meta.url`, `poster`, `durationSec:2` and **no `image`**). Both were auto-wrapped in an "Imported files" plate | 05-imported.png |
| 4 | Add Generate, type a prompt, Run all (faked) | Status done, 1 version | 07-generate-faked.png |
| 5 | Add "Edit a part", wire Import → it, run (NB3 faked) | Status done. The card says "Uses 1 of 3 pictures" | 08-edit-node.png |
| 6 | Film order → **+ Add scene** | The menu has 3 items (Import, Generate, Edit; **the video is missing**). None of the items can be clicked: `elementFromPoint` at each item's centre hits `WorkshopFlow_canvas`, so the menu is invisible. Cause: `.sceneStrip { overflow:hidden }` (WorkshopFlow.module.css:2153) clips `.sceneAddMenu { bottom: calc(100% + 6px) }` (l.2192-2194). Clicking added 0 scenes | 09-add-scene-menu-open.png |
| 7 | Workaround: Info tab → "Add to film", once per Import version (switching the active version each time), then Generate, then Edit | 5 scenes. Each Import picture needs its own select-version + Info + click: there is no "add all 3". Labels read "Import · 3 pictures v3/v2/v1", with no file name, and their order is reversed against the file order | 11-info-add-to-film.png |
| 8 | Video card → Info tab | **There is no "Add to film" button.** It only renders when `variant.image` exists (LayerSystem.tsx:566-579), and `addSceneFromNode` also returns early (pipelineStore.ts:1745-1746). Calling the store action directly: scenes 3 → 3 | 12-video-info-no-add.png |
| 9 | Type durations 2, 2, 2, 4.5, 4.5 | Header shows "5 scenes · 15.0s", so an exact 15 s can be **typed**. There is no "fit to 15 s", no lock and no warning. Clearing a field stores `duration: 0` (header 13.0s), even though the input has `min=0.2` | 13-strip-durations-15s.png |
| 10 | Look for Play / Preview / Export | None. The only button matching `/play|preview|export|render|mp4/` is an unrelated hint | — |
| 11 | Add node search | "film" → Import, Generate, Animate Image. "montage" → Sequence. "timeline", "reel" and "export video" → **0 results** | — |
| 12 | Add Sequence and Animatic, wire the sources, Run (both local, free) | Sequence: the video → `clips` wire is accepted, but the EDL is built **only from the strip** (pipelineStore.ts:2033-2057). It reads "5 scenes · 15.0s", so the clip is ignored. Generate (image) cannot wire to `clips`. Animatic: the video → `frames` wire is refused. Its output is "Plan only — no video processed", with no per-frame timing, and it took 1 of the Import's 3 pictures (Made from: "v1 · photo3.png") | 14-sequence-animatic.png |
| 13 | Real tiny export: POST /api/video/create from the page with the 5 strip frames, `duration:3`, 180×320 | 200 in 794 ms. **No client calls this route** (grep → only pages/api/video/create.ts). It takes one `duration` for every frame (l.47, 96-98), so the strip's 2/2/2/4.5/4.5 cannot be sent. The output measured **215 frames at 12 fps = 17.9 s, not 15 s**: the trailing duplicate frame (l.99-101) adds about 3 s. `fade` and `none` run the same filter (l.108-110), and the route accepts stills only (`data:image`, l.74-78). File deleted | 15-export-frame-7s.png |

## Where Malik is stuck
1. He cannot add anything with "+ Add scene" because the menu is clipped (step 6).
2. The video clip cannot enter the film in any surface: the strip, Info, Sequence and Animatic all fail, and the export route takes stills only.
3. He cannot hear or see the beat. There is no audio lane, and Sequence `beat-sync` is a label only.
4. Nothing plays and nothing exports. Even a direct API call produces a 17.9 s file for a 15 s plan.
5. One source gives three pictures, so he needs nine clicks with a version switch in between.

## Verdict on DRAFT F1–F6 (from Malik's chair)
- **F1 Film node — MUST.** Today the film is an overlay that is hard to find. Add-node searches for "timeline" and "reel" return nothing, and "film" does not find Sequence.
- **F2 Connect to order — MUST, and it must accept `video`.** A wire is the only gesture that will work for mixed sources. The Import card must also bring **all** of its pictures, not just the active one (Animatic and Edit take 1 of 3 today).
- **F3 Trim to an exact total — MUST, plus "fit to target".** Typing exact seconds works today (15.0 s reached), but Malik has to do the arithmetic himself. He needs:
  - the project runtime (0:15) shown as the band's target, with an over/under readout;
  - a one-click "Fit to 15 s" that scales unlocked clips;
  - video clips capped at their source length (2 s), with trim in/out;
  - a floor of 0.2 s (clearing a field stores 0 today).
- **F4 Group split — SHOULD.** It is useful for the "Imported files" plate: wiring the plate should bring 3 + 1 assets, with the clip counted at its own length rather than 1/N.
- **F5 Play / Export — MUST.** Both are missing today.
  - Preview must play the clip inline.
  - Export must send per-entry durations and video segments, and the file must last exactly the band total (±1 frame).
  - The current route both overshoots (17.9 s for 15 s) and ignores fade.
- **F6 Few clicks — MUST.** Today the path takes about 30 actions, plus a workaround for the clipped menu. Target: ≤6 actions (below).

## IDEAL path (≤6 actions)
1. Drop the 3 photos + clip.mp4 on the canvas, which makes an Import plate.
2. Wheel/Add → "Film" (it reads the project's 9:16 / 0:15 as the target).
3. Drag a wire from the plate border, then from Generate, then from Edit, into Film. It fills in canvas order, and the clip keeps its 2 s.
4. Drag to reorder in the band (the clip goes third).
5. Click "Fit to 0:15", or drop a track and click "Snap to beats".
6. Press Space to preview, then Export MP4 (9:16, 15.00 s).

## Top-10 requirements (measurable acceptance)
| ID | Level | Requirement | Acceptance |
|---|---|---|---|
| RC1 | MUST | Film accepts `video` inputs (Import kind video, image-to-video) as clips with in/out | Wiring clip.mp4 adds 1 entry with duration 2.0 s. The export contains its frames (ffmpeg probe: total = band ±1 frame) |
| RC2 | MUST | Exact total: band shows target = project runtime, with a delta readout | Project 0:15 → the header shows "15.0 / 15.0 s"; at 13 s it shows "−2.0 s" in a warning colour |
| RC3 | MUST | "Fit to target" in one action, which scales unlocked stills; locked entries and clips keep their length | 5 stills + 2 s clip, Fit → sum = 15.00 s ± 0.01 and the clip stays 2.0 s; one undo step |
| RC4 | MUST | Export uses per-entry durations and exact length | Durations 2/2/2/4.5/4.5 → mp4 duration 15.00 s ±1/fps; no trailing frame duplicate |
| RC5 | MUST | In-app preview player (Space play/pause, scrub) that honours durations and plays clips | Playing reaches t = 15.0 s ±0.1 s in wall time; `video.currentTime` advances during the clip entry |
| RC6 | MUST | Adding never relies on a clipped popover; every add menu item is hit-testable | `elementFromPoint` at each item centre returns the item (today: canvas) |
| RC7 | MUST | Wiring a multi-picture Import (or plate) brings every picture, in file order, labelled with the file name | 3-picture Import → 3 entries labelled photo1/photo2/photo3 in that order |
| RC8 | SHOULD | Beat: optional audio lane plus "Snap cuts to beats" (Sequence `beat-sync` made real) | A 120 bpm track gives cut points at multiples of 0.5 s ±1 frame; the audio is muxed into the export |
| RC9 | SHOULD | Discoverable: Add node finds Film for "film, timeline, reel, montage, sequence, animatic, export video" | Each query lists Film first (today: 0 results for timeline/reel/export video) |
| RC10 | SHOULD | Format comes from the project (9:16 → 1080×1920) and duration inputs clamp to ≥0.2 s | Export width×height = 1080×1920 for a Reel project; clearing a field never stores 0 |

## Cleanup done
- Context closed.
- Deleted: sandbox draft and held-pictures for proj-07592ac0; the 8 `imp-*` files of the project and their owner sidecars; the fakes `nb3-r13reel-{gen,edit}-0.png`; and the export `video-b93c071f-….mp4`.
- `public/exports/video-47684ec5….mp4` existed before this walk and was left untouched.
- An earlier context of mine disappeared mid-walk (closed from outside), so I reopened the project from its disk draft.
