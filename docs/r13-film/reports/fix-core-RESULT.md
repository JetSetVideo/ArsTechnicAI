# R13 FIX — lane FX-CORE result

Gates: tsc **417** (= baseline, 0 errors in film/store/runQuote files) · `vitest run tests` **123 files / 1952 tests green**
(new: tests/lib/film-fix-core.test.ts 17, tests/lib/film-fix-core-store.test.ts 9). Seams: artifacts/r13-film/SEAMS-FIX.md (posted first, READY).
Browser walk (own Chrome, :3010, sandbox "R13 FX-CORE sandbox", cleaned: draft + held-pictures deleted, no files created):
~/.hermes/cache/scratch/fxcore/walk.js, shots artifacts/r13-film/shots/fix-core/01-film-made.png, 02-reopened.png.

| ID | Status | Proof |
|---|---|---|
| SB-J1 | FIXED | addToFilm new Film `height: want.h` → walk: Film h **340** (was 200), card band timestamps elementFromPoint **3/3** hit at 1440×900; test `SB-J1` |
| SB-J4 / DF10 | FIXED | entries.ts `importOrder`: Import versions play by import batch (split on `createdAt` gaps > 1 s), file order inside → [p10, p4, p5, p6] stack plays **p4 p5 p6 p10**; test `DF10` |
| SB-J6 | FIXED | describeEdit: title change + new imported variants → **"Imported 1 picture into Import · 4 pictures"** (was "Renamed …"); test |
| ST-J-1 / DF5 | FIXED | runQuote `isUpToDate(film)` = `meta.filmKey === layoutKey(filmLayoutOf(...))`; test: group gains a card → quote **skip → run**, re-run → 2 versions, `meta.film.clips` 1 → **2** |
| ST-J-5 / DF5 | FIXED | runNode no runKey stamp for Films → unchanged re-run **undoDepth +0** (was +1 "Updated Film"); run label **"Updated the Film timeline"**; store `addFilmExport` → **"Exported Film to film-reel-2.mp4"** (tests) |
| ST-J-3 + RC-J1 / DF3 | FIXED (core) | `lib/film/format.ts` + `useFilmFormat`/`useFilmTargetSec`; store seeds `format`/`targetSec` on addNode('film'), new Film in addToFilm, and in loadedGraph. Walk: 9:16 project → Film doc `format: '9:16'`; reopened in a FRESH context whose project record has only `id,name,…` → doc still **9:16**, on disk too, undoDepth 0. Target seeding proven in test (9:16 / 15 s); the walk's project had `length: ""` (see open items). UI lanes must read the selectors (SEAMS). |
| ST-J-4 | FIXED | migrate.ts `notice` toasted by loadedGraph: shot-list wire drop, text-card scenes **skipped (no empty block)**, dropped sequence settings named; `defaultTransition`+`transitionDuration` → its wire blocks (`dissolve`, 0.5 s), param removed; tests |
| ST-J-6 | FIXED | WorkflowPicker saved-version row: "5 cards · 2 h ago" (no "scenes") |
| ST-J-7 | FIXED | loadSnapshot `pendingEditLabel` → **"Restored saved version “Before notes”"**, 1 step; test |
| DF1 (PU-J-2, RC-J3) | FIXED (pure API) | `trySetBorderTime` / `trySetLength` return `{ok:false,error}` — clip 5 (12–15 s) typed 1.5 → **"e.png must last at least 0.2 s — type 12.2 or more"**; 0.1 refused, 0.2 exact; `[` under 0.2 s refused; roll squeezing next refused. BAND/DOCK wire the field. |
| DF2 (PU-J-3) | FIXED (pure API) | `trySetLength` / `setClipLength`: clip 5 Length 1.5 → exactly **36 f**, earlier clips unchanged |
| DF9 (RC-J2) | FIXED (pure API) | `trimVideoIn` (+12 f → in 12, len 84; never before 0) · `trySetVideoTrim` (In/Out exact; out > source / In ≥ Out / < 0.2 s refused) |
| ST-J-8 dedupe | FIXED (helpers) | ONE `clipsLabel`, `fitPxPerSec` (floor 0.5, DF11), `filmHeader`, `fitToTargetLabel` in lib/film/header.ts; runner + store use `clipsLabel`. Other lanes switch (SEAMS). |
| ST-J-9 (lib part) | FIXED | dead `framesOf`, `framesToSec` removed (0 references) |

Open items for other lanes / parent
- BAND/DOCK: call `trySet*` on Enter/`[`/`]` and show `error`; read `useFilmTargetSec`/`useFilmFormat` only — `setTargetSec(doc, undefined)` now stores **0** ("cleared, never re-seeded"): `useFilmTarget`'s `own ?? runtimeSec` shows "/ 0.0 s" until switched (`filmTargetSecOf` treats ≤ 0 as none).
- DOCK: FilmExportButton → `addFilmExport(filmId, exportVersion(...))`; export size `sizeForFormat(useFilmFormat(id))`; viewer `formatRatio(...)` (FilmFormat now also 4:3, 2.35:1).
- WIRE (RC-J9): in the walk, Reel showed "Reel | 9:16 | 0:15" pressed but the saved record had `length: ""` after clicking 0:15 → the suggestion is not stored / the click toggles it off.
- projectsStore not changed: the disk listing carries only id/name/modifiedAt, so DF3 persistence lives in the film doc (draft) instead.
- Films created before this fix in a browser that lost the project fields stay 16:9 / no target (nothing to seed from).
