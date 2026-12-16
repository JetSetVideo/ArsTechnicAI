# R13 Film — JUDGE · Legacy data + code steward (prefix ST-J)

Judge: steward (read-only on source). Date 2026-12-16. Server :3010 (NEXT_DIST_DIR=.next-r13).
Instruments: Playwright **own browser per call** (`browserType().launch`, so no other agent could close it), store dumps via
`window.__arsPipeline`, `curl` on `/api/video/create`, `ffprobe` on outputs, a scratch vitest config running the pure
`migrateFilm`/`filmLayoutOf` on hand-made graphs (`~/.hermes/cache/scratch/r13steward/mig.test.ts`), plus greps over the
diff. No user project was opened. Sandboxes "R13 steward sandbox" (3 ids) and all test media are deleted (0 files left).
Screenshots: `artifacts/r13-film/shots/steward/{legacy-disk,after-delete,export-missing}.png`.

## 1. Scorecard

| ID | Check | Verdict | Measured |
|---|---|---|---|
| F-08 (disk) | R12-shape draft (`scenes` ×3 pinned to real variants + `sequence` with `clips` (video) + `mix` (audio) wires), localStorage key removed, opened from /home | **MET** | 1 Film, id `st-SEQ` kept, @1400,120, width 560; entries in order green 60 f (2.5 s) dissolve · blue 96 f (4.0 s) cut + note "hold on blue" · red 36 f (1.5 s) fade-black · + the sequence's video wire as a 4th block (auto, 2.0 s). Band `4 clips · 10.0 s`. `clips`→`media`, `mix` kept, image/image-set wires added. `scenes` = 0. undoDepth 0, History "Nothing yet" (no "Updated the film strip"). |
| F-08 (localStorage) | same payload written into `ars:pipeline-workshop:<id>` | **MET** | identical dump; undoDepth 0, History empty. |
| F-08 (loadSnapshot) | same payload POSTed as a Saved version, `loadSnapshot()` | **MET** (1 step by design) | same Film/entries; restore = 1 undo step, labelled **"Added Film"** (see ST-J-7). |
| D1 | Film never paid, never re-versions when unchanged | **PARTLY** | quote: Film `skip · done, nothing changed`, usd 0, paid false, 0 paid fetches; 2nd Run on unchanged Film: variants stay 1 ✔ but +1 undo step "Updated Film" (ST-J-5). **Group-linked Film goes stale under Run All** (ST-J-1). |
| D3 | group link to a deleted group | **MET** | ungroup → group entry gone in the same step ("Ungrouped Blues"), ribbon 0, 0 page errors. |
| D11 | deleted source card | **MET** | `removeNode('st-B')` → its entry removed, band 4→3 clips, 0 page errors (after-delete.png). |
| D9 safety | `/api/video/create` paths | **MET** | 10 bad `src` (`..`, `%2e%2e%2f`, `..%2F`, `/etc/passwd`, `http://…`, `data:`, `file://`, dot-sidecar, `sub/dir`, empty) → 400; bad `mix` → 400. |
| D9 no overwrite | pre-existing `film-st13-probe-1.mp4` ("KEEP") | **MET** | two exports → `-2`, `-3`; `-1` still "KEEP". |
| D9 owner | sidecar | **MET** | `.film-st13-probe-2.mp4.owner.json` = sandbox project id. |
| D9 exactness | 2 + 1.5 (video in/out) + 2 + 1 s, 9:16, mix | **MET** | ffprobe 6.500 s, 156 frames, 1080×1920, audio 6.500 s; `wipe` listed in `degraded`. |
| D9 missing file | clip file gone (route) / missing picture (UI) | **MET** | route 404 `File not found for clip 3 (blue).`; card shows `error · File not found for clip 1 (imp-…-st-green.webp).` (export-missing.png). |
| F-12 (film suites) | `tests/lib/film-*.test.ts`, r13-wiring, sceneReorder | **MET** | 10 files, 99 tests green. tsc not re-run by me. |

## 2. Findings

### ST-J-1 [P1] Run All skips a group-linked Film after its group changes — `meta.film` goes stale
What: Film wired + group link "Blues" (1 member), Run → version with 5 clips. A 2nd card joins the plate → the band
shows 6 clips live, but `runAll` quotes the Film `skip · done, nothing changed` and `variants[0].meta.film.clips` keeps 5
(downstream Edit notes / subtitles read the old cut). Same for re-ordering group members by moving cards, or a member
getting a new version.
Evidence: walk S `layoutAfterMember` (6 keys) vs `runAll2.film = {action:'skip'}` and `metaClips` (5).
Where: lib/pipeline/runQuote.ts:62 `nodeFingerprint` (params + incoming wires only; group members are not wires) used by
:79 `isUpToDate`; the runner already knows the real key (lib/pipeline/runners/film.ts:52 `meta.filmKey`).
Fix: for `film`, up-to-date = `variants[0].meta.filmKey === layoutKey(filmLayoutOf(node, nodes, edges))` (a runner
option such as `upToDate(node, nodes, edges)` in `registerRunner`, read by `isUpToDate`). Add a quoteRun test with a group entry.

### ST-J-2 [P1] Films with data-URL pictures (older cards) cannot be exported
What: the band accepts any picture `src`; the export route accepts only `/generated/<file>`. Legacy `image-import` cards
and older transform results keep `variant.image = data:image/…` (e.g. drafts of W7C sandbox). Export then fails with
`clip N (label): src must be a /generated/<file> picture or video` — a technical message about an old project the user
did nothing wrong with.
Evidence: curl `src:"data:image/png;base64,AAAA"` → 400 with that text; lib/film/entries.ts:109 `src: … (picture as string)`.
Where: components/workshop/film/export/filmExport.ts:21 `exportRequest` sends `c.src` as is.
Fix: before POST, upload any `data:` clip through `/api/import/picture` (same as ingest) and send the returned
`/generated/…` URL; or flag such clips on the band ("re-import to export").

### ST-J-3 [P1] Export frame and preview frame read different project fields
What: Export size = `doc.format ?? project.aspectRatio` with the project from `useUserStore.currentProject.id`
(FilmExportButton.tsx:35-39); the viewer uses `doc.format ?? (aspectRatios[0] ?? aspectRatio)` filtered to the 4 Film
formats, with the project from `pipelineStore.currentProjectId` (player/projectFilm.ts:24-31). A project whose
`aspectRatios[0]` differs from `aspectRatio`, or an aspect outside the 4 (e.g. 4:3 → export 1440×1080, preview default),
previews one frame and renders another. The owner sidecar also follows the userStore id, not the pipeline's.
Fix: Export uses `useProjectFilmDefaults()` (one source) and `currentProjectId` from the pipeline store.

### ST-J-4 [P2] Migration drops data silently
What (pure probe, mig.test.ts): (a) a `shotlist` wire into a `sequence` is removed with no toast (lib/film/migrate.ts:77);
(b) sequence params `orderMode`, `transitionDuration`, `pacingCurve`, `holdFirst/Last` are dropped and `defaultTransition`
is kept in `params` but read by nothing (migrate.ts:46; 0 readers in components/lib) — so a sequence wire's block gets `cut`
instead of the old default `dissolve`; (c) a scene on a text card (no media output) becomes an `unwired` entry that
layoutFilm draws as a *missing* block of 0 clips — its 3 s vanish from the total; (d) a scene pinned to a deleted
version shows as a missing block (OK, but not explained in UI).
Fix: announce dropped wires in `loadedGraph`'s notice; apply `defaultTransition`/`transitionDuration` to the migrated
wire entries and delete the param; label unwired/missing blocks ("text card — no picture").

### ST-J-5 [P2] Re-running an unchanged Film adds a history step "Updated Film"
What: 2nd `runNode` on an unchanged Film: variants 1→1 (correct) but undoDepth 1→2, label "Updated Film" (the runKey
re-stamp / status write). Run itself and Export are also labelled only "Updated Film" (generic describeEdit path,
stores/pipelineStore.ts:568) — COMMON-B asks for a specific label per action ("Exported Film to film-x-2.mp4").
Where: stores/pipelineStore.ts:1965-1972 (stamp); FilmExportButton.tsx:62 `addVariant` without `pendingEditLabel`.
Fix: skip the stamp when the meta already equals it; give export/run a label via `pendingEditLabel`.

### ST-J-6 [P2] Leftover "scenes" wording in Saved versions
What: Workflows › Saved versions rows read `5 nodes · 3 scenes · …` for an old snapshot and `· 0 scenes` for every
new one. Where: components/workshop/WorkflowPicker.tsx:468; pages/api/workspace/pipelines.ts:75,102,130 (`sceneCount`).
Fix: count Film clips (or drop the field) — "5 cards · 1 film".

### ST-J-7 [P2] Saved-version restore is labelled by its diff ("Added Film")
What: loadSnapshot of a legacy version → History "Added Film" (it restored a whole canvas). Pre-existing describeEdit
behaviour, more visible now that the load adds a card. Fix: `pendingEditLabel = 'Restored “<version name>”'` in loadSnapshot.

### ST-J-8 [P2] Duplicated helpers across lanes
- `fitPxPerSec` twice, same name, different signatures: components/workshop/film/band/bandModel.ts:52 `(widthPx, totalF, fps)`
  vs components/workshop/film/player/ruler.ts:40 `(totalSec, widthPx, padPx)`.
- Fit to target twice with different labels: FilmEditorDock.tsx:70-74 ("Fitted <title> to …", no announce) vs
  band/FilmCardFace.tsx:38-42 `fitFilmToTarget` ("Fitted Film to …", announces); target derivation twice
  (FilmEditorDock.tsx:50 vs FilmCardFace.tsx:31-35 `useFilmTarget`); total/target header twice (FilmCardFace.tsx:45 `FilmTotal`
  vs FilmEditorDock.tsx:220-232).
- `Math.round(sec * fps)` re-implemented instead of `secToFrames` (FilmCardFace.tsx:39,46,182).
- Plural "N clip(s)" string built in 9 places (bandModel.ts:189, FilmBand.tsx:171/174/343/365, filmActions.ts:64,
  filmExport.ts:41, runners/film.ts:41/54).
Fix: dock imports `useFilmTarget`/`fitFilmToTarget`/`FilmTotal`; rename one `fitPxPerSec`; add `clipCount(n)` to timecode.ts.

### ST-J-9 [P2] Dead exports
`framesOf` lib/film/timing.ts:324, `framesToSec` lib/film/timecode.ts:12 (listed in CONTRACT, never used),
`BORDER_VISUAL_PX` components/workshop/film/band/bandModel.ts:14, `filmClockState` components/workshop/film/player/useFilmPlayer.ts:69
— each defined and referenced nowhere (repo-wide grep incl. tests). No TODO/stub left; old strip actions are gone.

### ST-J-10 [P2] Contract §5 drift (reads/writes outside the slots)
- Writes outside `filmEdit/addToFilm/addGroupToFilm/removeFilmEntry`: FilmExportButton.tsx:62 `addVariant` (needs a
  contract line or a store action `addFilmExport` with a label).
- Whole-node reads in UI: FilmCardFace.tsx:101 and FilmPanel.tsx:146 `getState().nodes` (on click — acceptable, but not in §5);
  title selectors in FilmBand.tsx:60, FilmEditorDock.tsx:306, FilmExportButton.tsx:33.
- No store write per pointermove found: FilmBand commits on pointerup (FilmBand.tsx:288-312), useFilmDrop only tracks a local
  target; dock resize/ruler scrub write the UI store / clock only (allowed).

### ST-J-11 [P2] Render error leaks absolute paths
`detail` of the 500 returns ffmpeg stderr: `Error opening input file /Users/macmax/Desktop/ArsTechnicAI/public/generated/generations.json`
(any non-media `/generated` file passes `checkFilmBody`). Where: pages/api/video/create.ts:230. Fix: check the extension
against picture/video kinds in `checkFilmBody`; strip the base dir from `detail`. Also no cap on total length
(400 clips × 3600 s accepted).

### ST-J-12 [P2] Smaller notes
- CSS modules: only `:global([data-inspector='open']) .dock` (FilmEditorDock.module.css:22) — scoped, OK; no bare selectors.
- aria: icon-less buttons all have text names; the dock ruler is `role="slider"` with `tabIndex={-1}` (player/DockRuler.tsx:44-51)
  — a slider nobody can focus; make it `role="presentation"` or focusable with arrows.
- Tests: no suite mocks anything (0 `vi.mock/fn/spyOn`), good; missing coverage for loadSnapshot conversion,
  quoteRun on a Film with a group entry (ST-J-1), and the route itself (only the pure plan is tested).
- Legacy durations round to frames (1.2 s → 29 f = 1.208 s): within ±1 frame, fine.

## 3. Path counts (steward view)
Open an R12 project with a film strip: before = strip shown, 0 clicks; today = Film card shown with the same cut, 0 clicks,
0 undo steps. Export an old project's cut: before = no export from the strip; today = 1 click (Export MP4) — but fails for
data-URL pictures (ST-J-2).

## 4. Vote
**FIX-FIRST** — migration and export safety are solid, but ST-J-1 (Run All leaves a group-linked Film's cut stale) and
ST-J-2 (old data-URL pictures cannot export) break the "legacy data just works" promise; both are small fixes.
