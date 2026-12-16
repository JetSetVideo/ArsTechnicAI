# R13 — Film node · frozen SPEC (lead decisions — apply, do not re-open)

Sources: DRAFT.md, artifacts/r13-film/architect.md, workflows.md, users/{editor-expert,storyboard-artist,reel-creator,power-user,first-timer}.md.
Requirement IDs from those reports (R*, SB*, RC*, PU-*, FT*, WF*) stay citable; this file's IDs are F-xx.

## Vocabulary (one meaning each, in UI, code and docs)
| Term | Definition |
|---|---|
| **Film** | the `film` node: an ordered cut of pictures and clips with timings. UI noun "Film". |
| **Band** | the horizontal track inside the Film card / Film editor where clips are drawn width ∝ duration. |
| **Entry** | one thing linked to the film: a card (wire) or a group (group link). Drawn as a **block**. |
| **Block** | the band span of one entry; holds 1…N **clips**. |
| **Clip** | one asset (picture or video) on the band, with a duration (stills) or in/out (video). |
| **Border** | the edge between two clips. Drag = **ripple trim** (total changes). ⌥-drag = **roll** (total kept). Borders INSIDE a block roll by default (block length kept). |
| **Timestamp** | the time label at a clip's start/end; click → type an exact time. |
| **Equal split** | a block's stills share its length equally (1/N each). |
| **Manual timing** | the block keeps per-clip times set by a drag or a typed time; "Even out" returns to equal split. |
| **Playhead / Play** | in-app preview at real speed, no server, no cost. |
| **Export** | render an MP4 locally with ffmpeg (free, "runs on this computer"). |
Retired words: "scene"(film), "Film order", "Add scene", "Sequence" (node).

## Decisions
- **D1 Node.** New type `film` (stage `assembly`, execution `compose`, never paid, never re-versions when unchanged — runner fingerprint). `sequence` becomes `legacy` and converts into `film` on load (same id/position; `clips` edges → `media`, `mix` kept). `animatic` kept. Default card width wide enough for a band (≥ 520 px).
- **D2 Ports.** Inputs: `media` (new port type `'media'`, multi) accepting `image`, `image-set`, `video` (portsCompatible rule; text/shotlist refused with a toast that names the accepted kinds); `mix` audio optional (stored, export muxes it if present; no audio lane UI this round). Output `timeline` (versions carry the layout as `meta.film` for downstream montage-notes/subtitles).
- **D3 Groups.** No group→node edges. A group link is an entry `source:{kind:'group', id}`, created by: group toolbar **Add to film**, dragging a plate onto the Film card, `F` with a selected group. Its clips = group members (subgroups flattened, reading order y then x, subgroup boundary shown as a bracket label) resolved LIVE: a member added/removed updates the block in the same undo step. Drawn on the canvas as a dashed ribbon from the plate to the Film card.
- **D4 Which pictures.** A wired card contributes ALL its pictures when it is a multi-picture Import (file order) or a batch/`outputAll` node (last batch), otherwise its active version. Video versions are clips (real length `meta.durationSec`, poster as thumb). Labels = file/picture label (+ group path), never "v3".
- **D5 Timing.** Integer frames at film `fps` (default 24); seconds shown `m:ss.f` (or `s.f` under 1 min). Still default 3 s. A block is `auto` (length = N × still default; grows/shrinks with N), `equal` (user-set length L kept, stills = L/N), or `manual` (per-clip times). Videos never stretch and are excluded from the equal split (stills share L − video lengths). Min clip 0.2 s (5 frames at 24). Parsing: `3`, `3.5`, `0:03.5`, `1:02.3`, `+1`, `-0.5` (relative), `12f`; invalid/≤0 → rejected, value kept, no undo step. Every commit (drag end, Enter/blur) = ONE undo step with a specific history label ("Trimmed <clip> to 3.5 s", "Added 3 clips to Film").
- **D6 Order.** New entries append; dropping onto the band inserts at the drop point; band drag reorders blocks (and clips within a manual-order block? NO — clip order inside a block follows the source; reorder is per block). Order stored in the film doc, never re-read from wires. "Reorder from canvas" re-sorts blocks by canvas reading order (1 action).
- **D7 Play.** Card face: Play button + mini band always visible + playhead. Full editor = docked panel at the bottom of the canvas (`data-canvas-overlay`, resizable height, opened by double-clicking the card band or "Open editor"), same Band component at larger scale with ruler, zoom (⌘+/⌘−, `\` fit), snapping (S toggles, Shift disables). Keys inside the band/editor: Space play/pause, K play/pause, J/L back/forward one clip (⇧ = 1 s), ←/→ ±1 frame, ↑/↓ prev/next edit point, Home/End, `[`/`]` trim focused clip ∓/± 0.1 s (⇧ 1 s), ⌥←/⌥→ move block, Enter edit timestamp, Esc revert/leave, Delete remove clip/block (preventDefault — never deletes the node). None leak to the canvas. Band = one Tab stop, roving focus.
- **D8 Target.** Header shows `total / target` when the project has a runtime (project format/runtime), over/under in a warning colour; **Fit to target** (1 action) scales unlocked stills, videos keep length.
- **D9 Export.** `/api/video/create` gains `clips:[{src:'/generated/…', kind, sec, inSec?, outSec?, transition?, transitionSec?}]` + `size` from the film format (project 9:16 → 1080×1920); per-clip durations, exact total (±1 frame, no duplicated last frame), cut/dissolve/fade via xfade, others degrade to cut and are listed in the response. Pure arg builder `lib/media/filmRender.ts`. Output saved to `public/generated/film-<slug>-<n>.mp4` and added as the Film node's version (video). Legacy `frames` body still works.
- **D10 Few clicks (every tester).**
  - Import card chip **"▶ Make a film"** (1 click → Film node created to the right, wired, all pictures).
  - **F** (canvas, with picked/selected cards/groups) = add selection to the target Film (selected Film > last used > only one > new beside the selection); one undo step.
  - Selection bar **Add to film**; group toolbar **Add to film**; Info tab **Add to film** (now targets a Film node); drag a card or plate onto the Film card.
  - **N** or **/** opens Add node with search focused. Add node finds Film first for: film, timeline, montage, cut, clip, edit, reel, animatic, sequence, export video, séquence.
  - Link wheel offers Film for image/image-set/video wires (Montage slice).
  - Starters: "Import folder → Film" and "Storyboard → Film" (appended at the END of STARTER_BLUEPRINTS).
- **D11 Retire the overlay.** SceneStrip and its CSS removed; strip-aware clamps (useViewGlide, PendingWireHint, LinkWheelOverlay) degrade to full height; old `scenes` migrate to ONE Film node (entries manual, exact variants kept) on load — never an undo step; `scenes` key stays readable in types/sync for old drafts. Includes `loadSnapshot` path (architect A5).
- **D12 Accessibility.** Targets ≥ 24 px (borders: 8 px visual, 24 px hit), text ≥ 11 px, contrast ≥ 4.5:1, every control named with clip context ("Trim end of photo2 (3.0 s)"), adds/removes announced via the canvas live region, focus ring visible.
- **Out of scope → backlog R14:** audio lane + beat snap (RC8), real image-to-video clips (WF3), transitions beyond cut/dissolve/fade.

## Acceptance (the judges measure these)
- F-01 Add node "film"/"timeline"/"montage"/"reel" → Film first. Wheel from a picture wire offers Film.
- F-02 3-picture Import wired → 3 clips, file order, file-name labels, 9.0 s total; wire removed → entries gone; each = 1 undo step.
- F-03 Group of 2 subgroups (6 pictures) via group toolbar → 1 block, 6 clips, 18.0 s auto; add a 7th member → 7 clips live; ⌘Z removes it.
- F-04 Drag a clip's end border +50 px at 100 px/s → +0.5 s, following clips shifted, 1 undo step; ⌥-drag keeps total; inner block border keeps block length and sets manual; Even out restores.
- F-05 Click a timestamp, type `3.5`⏎ → 3.5 s exactly; `0:03.5`, `+1`, `-0.5` (relative, D5), `12f` work; `0`, `abc`, and any value giving < 0.2 s are rejected. (Amended at the build gate: `-2` is a relative edit per D5, accepted when the result stays ≥ 0.2 s.)
- F-06 Play: from 0, wall time to end = total ± 0.1 s; video clip `currentTime` advances; Space in band plays, Space on canvas still pans; Delete in band never deletes the node.
- F-07 Export of 2/2/2/4.5/4.5 → ffprobe 15.00 s ± 1 frame, 1080×1920 for a 9:16 project; output appears as the Film's version.
- F-08 Old draft with 3 `scenes` + a `sequence` → one Film node with those 3 entries (same order/durations), sequence converted; 0 undo steps after load.
- F-09 First-timer path: 4 imported pictures → playing film in ≤ 3 clicks after the import (chip → Play).
- F-10 Keyboard path: 8 picked cards → film with `F` → 1 key; trims by `[`/`]` and Enter-typed times; no focus drop to body.
- F-11 Every film control hit-testable (elementFromPoint) at 1280×720 and 1440×900; ≥ 24 px targets; ≥ 4.5:1 contrast.
- F-12 Gates: tsc error count ≤ 417 (baseline today); all existing vitest suites green; new suites below green.
