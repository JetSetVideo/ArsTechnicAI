# R13 FIX — lane FX-DOCK · RESULT

Walks: own headless Chrome per call (Playwright MCP), scripts `~/.hermes/cache/scratch/r13/fixdock/walk{1,2,3}.js`,
shots `artifacts/r13-film/shots/fix-dock/`. Sandboxes "R13 FX-DOCK sandbox" (7 ids) + every owned file deleted.

| ID | Status | Proof (measured) |
|---|---|---|
| SB-J2 / DF11 Fit always fits | FIXED | 30 clips × 3 s = 90 s: Fit = **5.4 px/s** at 1280 + inspector (last clip right 942 ≤ timeline 956, scrollW = clientW 512) and **9.4 px/s** at 1440 (1426 ≤ 1440, 870 = 870). Fit floor 0.5 (`FIT_MIN_PX_PER_SEC` from lib/film/header.ts); manual zoom stays 10..400 (unit: `setPxPerSec(3)` → 10, 9999 → 400; zoomBy refuses a zoom-out that would raise px/s — code, not walked) |
| SB-J7 Fit not re-applied after trims | FIXED | Opening fits once and freezes: ⇧] ×2 (total 1:30.0 → 1:32.0) kept **5.3778 → 5.3778 px/s**, Fit button aria-pressed=false. `\` toggles "keep fitted" (aria-pressed=true): same trims refit live 5.4 → 5.3 → 5.4, film still fits. Manual zoom turns it off |
| FT-J1 / DF7 dock covers its card | FIXED | Film card at y 422–662 (1280×720); after open the view glides (`revealCards([filmId])`, zoom 0.9): card bottom **440 < dock top 480**, **0/75** card controls under the dock (elementFromPoint); focus stays in the dock |
| FT-J3 header overflow | FIXED | Header wraps (flex-wrap, min-height 40, no overflow hidden). 1280×720 + inspector: dock 692 px, header 73 px (2 rows), **14/14 controls 100 % exposed** (5×5 elementFromPoint grid), Export MP4 whole, all buttons ≥ 28 px tall (02-dock-inspector-1280.png) |
| ST-J-2 / DF4 inline pictures export | FIXED | Film = data:image/png clip + /generated clip: Export → 1 `POST /api/import/picture` with `x-ars-project` (importFlow `uploadImportPicture`), then `/api/video/create` with `/generated/imp-8cea…-old-red.webp` + `/generated/imp-0785….webp`; state done; ffprobe **2.000 s, 48 f, 1080×1920**. One Export action; same inline source uploaded once (unit) |
| ST-J-11 path leak + input hygiene | FIXED | curl: `/generated/generations.json` → 400 "clip 1: generations.json is not a picture or video file"; 3 × 3000 s → 400 "The film is longer than 2 hours."; broken PNG → 500 detail with no path. `scrubPaths` cuts every absolute path to its file name (film + legacy route); unit-tested |
| ST-J-12 ruler slider not focusable | FIXED | `[data-film-ruler]` tabIndex 0, role slider, focus ring; → = +1 frame (0 → 0.0417 s), PageDown = +1 ruler step (→ 15.04 s), End → 90 s, focus kept on the ruler. Ruler end-label collision ("1:15.01:30.0") also removed |
| PU-J-6 / DF12 dock part | FIXED (with FX-BAND band part) | Dock clip → Esc → band root (dock open) → Esc → **dock closed, focus on the Film card** (walk3). Esc on a dock button closes + focuses the card. Contract posted in SEAMS-FIX.md |
| PU-J-7 Tab past last dock stop | FIXED | Last stop "Clip 30 of 30…" + Tab → focus "Pictures & clips input of Film" (inside the Film card), not BODY |
| DF3 / ST-J-3 preview + export read film doc | FIXED | Viewer `formatRatio(useFilmFormat(id))` = **9 / 16**; Export `sizeForFormat(useFilmFormat(id))` hint "1:30.0, 1080×1920", render 1080×1920; target from `useFilmTargetSec` only; project id/name from pipelineStore (owner sidecar = pipeline project). `player/projectFilm.ts` deleted (no readers left) |
| ST-J-8 dedupe (dock part) | FIXED | Dock uses `fitPxPerSec`/`filmHeader`/`fitToTargetLabel` (lib/film/header.ts); ruler.ts local `fitPxPerSec` deleted; filmExport.ts uses `clipsLabel`; FilmExportButton writes via store `addFilmExport` (label "Exported <Film> to <file>") |

## Files
components/workshop/film/{FilmEditorDock.tsx, FilmEditorDock.module.css, filmEditorStore.ts},
film/player/{DockRuler.tsx, DockRuler.module.css, FilmViewer.tsx, ruler.ts, projectFilm.ts (deleted)},
film/export/{FilmExportButton.tsx, filmExport.ts}, lib/media/filmRender.ts, pages/api/video/create.ts,
tests/lib/r13-fix-dock.test.ts (new, 8), tests/lib/film-player.test.ts (imports → lib/film/header + format).

## Gates
tsc **417** (= baseline). `tests/lib/` 99 files / 1556 tests green.

## Notes for parent / other lanes
- The dock header shows the full `diffText` ("30.0 s over the target"); with the inspector open it wraps to 2 rows by design.
- An Export version's `meta.film.clips[].src` still records the drawn source (data: URL for legacy clips); the request used the uploaded file.
- `uploadImportPicture` keeps the master (`-original`) like the Import node does: one extra owned file per legacy picture.
