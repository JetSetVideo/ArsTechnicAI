# R13 FIX — lane FX-WIRE result

Walks: own headless Chrome per call (Playwright MCP `browserType().launch`), scripts `~/.hermes/cache/scratch/fxwire/walk{1,2,3}.js`,
shots `artifacts/r13-film/shots/fix-wire/`. 4 sandbox projects cleaned (drafts + held-pictures; 0 owned files).
Tests: `tests/lib/r13-fix-wire.test.ts` 20/20 (new); r13-wiring 25/25 (⇧F expectation updated); 28 related suites 504/504.
tsc: 420 total, **0 in FX-WIRE files**; the +3 over 417 are `stores/pipelineStore.ts:436` (`FilmMigration.notice`, FX-CORE mid-edit).

| ID | Status | Proof |
|---|---|---|
| SB-J3 / DF6 groups stay groups | FIXED | `pickedSources` (filmActions.ts): outermost wholly picked group → ONE group source, reading order; groups holding a Film never linked. Browser: ⌘A + F on Seq 1{Shot A, s1} + Seq 2 + loose L → entries `[group:Seq1, group:Seq2, node:L]`, **1 undo step**. Unit: 4 cases. |
| ⌘A (DF6) | FIXED | useCanvasSelection `isCanvasSelectAllKey` + effect: canvas/body only; fields, overlays, band, dialogs keep ⌘A. Browser: live "6 cards picked", bar "6 nodes · Add to film". Unit: 9 cases. |
| PU-J-1 / DF6 X | FIXED | PipelineNodeCard `pickOnXKey` (card root onKeyDown; text fields / layer tree / band excluded). Browser: port focus + X ×3, X again → 1/2/3/2 picked; F → `[group:Seq2]` (b1+b2 = whole group), 1 step, focus not on BODY. F with nothing picked sends the focused card. |
| PU-J-5 ⇧F | FIXED | `focusTargetFilmBand` (picked/selected Film > last sent > first in reading order). Browser: ⇧F from canvas → focus in `[data-film-band]` "Clip 1 of 2, b1-1.webp, 3.0 s", zoom 0.9. Unit: `filmTargetOf` 5 cases. |
| PU-J-4 wheel Enter | FIXED | ChoiceWheel: keyboard Enter on a one-choice wedge focuses the choice (films 0 → focus `film` row), Enter on the row adds (films 1, edge `media`); root Enter only adds a focused row; type-ahead `f` → focus Film row, 0 added, Enter → added (1 key + Enter vs 7 arrows). Wedge label "Montage: adds Film". Mouse click unchanged (one click adds). |
| FT-J2 / DF7 reveal zoom | FIXED | `revealViewport` (pure): never below 0.9; when the cards cannot fit at 0.9, centres the Film. Browser 1280×720, chip on 4-picture Import: zoom **0.979** (was 0.652), Play 30.4×27.4 px, hit-testable, band text 11 px CSS. F reveal: 0.9. Unit: 3 cases. |
| RC-J5 / FT-J8 placement | FIXED | AddNodeMenu routes Film to `film/links/placeFilm.ts`: real size (560 px) + plates/headers as obstacles (pending wire → generic path). Browser: Import in plate "Imported files" + Film, N "film" Enter ×2 → **0 px² overlap** with cards/plates/headers both times. |
| FT2 "video" → Film | FIXED | INTENT_FIRST `video`, `movie` (vidéo folds). Browser top 3 for "video": Film, Import, Animate Image. Unit: video/vidéo/Video/movie. |
| PU-J-9 stale live region | FIXED | `explainRefusedWire` also `announce`s. Browser: Film audio-in → Import out = 0 edges, live = "Imported files has no audio output. It gives pictures…" (was "Wire started…"). |
| FT-J9 onboarding / empty canvas | FIXED | AppShell tour opens when the PROJECT canvas stays empty 800 ms (file store no longer suppresses it); step 1 + empty-canvas text name Import → ▶ Make a film → Play. Browser (fresh context, Library full): tour shown, texts read back. |
| RC-J9 Reel preset | FIXED | Draft reducer `FORMAT_PRESETS.reel` chooses 9:16 + 15s when unset (never overrides, unpick keeps). Browser: click Reel only → pressed [Reel, 9:16, 0:15]; saved project `{aspectRatio 9:16, aspectRatios [9:16], length 15s}` → `projectFilmSeed` = `{format 9:16, targetSec 15}` (unit). Film doc seeding itself = FX-CORE store piece. |
| PU-J-10 move label | PARTLY | `filmMoveLabel` landed + tested ("Moved p10 before p4" / "to the end"); the 2 call sites are in FilmBand.tsx (FX-BAND) → proposals.md. |

Files: film/links/{filmActions.ts, revealCards.ts, placeFilm.ts (new)}, flow/{useFilmShortcuts.ts, useCanvasSelection.ts, AddNodeMenu.tsx},
PipelineNodeCard.tsx (X handler + 1 announce line), ChoiceWheel.tsx, addMenuSearch.ts, AppShell.tsx, WorkshopFlow.tsx (empty text only),
dashboard/create/useProjectDraft.ts, tests/lib/r13-fix-wire.test.ts (new), tests/lib/r13-wiring.test.ts.
Note: the X/⌘A announce text is immediately replaced by the canvas selection announcer ("N cards picked") — still correct.
