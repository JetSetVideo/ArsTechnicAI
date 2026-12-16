# R13 FIX — lane FX-BAND result

Files: `components/workshop/film/band/{FilmBand.tsx,FilmCardFace.tsx,TimeField.tsx,bandModel.ts,FilmBand.module.css}`,
`components/workshop/nodePanels/FilmPanel.tsx`, `components/workshop/PipelineNodeCard.tsx` (Film Run/status branch only:
preview fallback + footer), `tests/lib/film-band-model.test.ts`.
Gates: tsc **417** (= baseline; 0 errors in my files) · film suites + r12-wire-fix + w10-safety **12 files / 142 tests green**
(film-band-model 14). Walk: Playwright own context, sandbox "R13 fx-band sandbox" 1440×900, scripts
`~/.hermes/cache/scratch/r13/fxband/` (s1–s5), shots `artifacts/r13-film/shots/fix-band/`. Cleaned: draft + held-pictures,
test clip `public/generated/fxband-clip.mp4`; no owned files were created.

| ID | Status | Proof (measured) |
|---|---|---|
| PU-J-2 / DF1 UI (+RC-J3) | FIXED | Band "Ends at": inner border pic2 typed `3.1` → field stays open, "pic2.png must last at least 0.2 s — type 3.2 or more", **0 undo steps**; outer `0.5` → "…type 0.8 or more", 0 steps. Length `0.1` → "pic4.png must last at least 0.2 s". `[` at 0.3 s → 0.2 s (1 step), next `[` refused, live "pic4.png must last at least 0.2 s.", 0 steps. Inspector Out `2.5` on a 2 s video → "clip.mp4 has only 2.0 s of video", 0 steps. Uses FX-CORE `trySetBorderTime`/`trySetLength`/`trySetVideoTrim`; TimeField `onCommit` returns the reason. |
| PU-J-3 / DF2 | FIXED | Enter on a clip → field captioned **"Ends at"** (`pic4.png ends at`, value 12.0); ⇧Enter or double-click the clip label → **"Length"** (value = clip length); `1.5` → "Clip 4 of 4, pic4.png, 1.5 s", history **"Trimmed pic4.png to 1.5 s"** (new `lengthEditLabel`, was "Resized Import · 4 pictures…"). Inspector rows captioned "Length". |
| RC-J2 / DF9 UI | FIXED | ⌥-drag of clip.mp4's start border +0.5 s (20 px at 40.32 px/s) → in point 12 f, clip 2.0→1.5 s, **1 step "Trimmed start of clip.mp4 to 0.5 s"**, announced. First-clip videos get a start handle (`[data-border-index=-1][data-border-mode=in]`). Inspector **In / Out** fields: In `0.5` → 1.5 s, In `0` → 2.0 s ("Trimmed start of clip.mp4 to 0.0 s"; TimeField `allowZero`). Border name says "⌥-drag trims the start of clip.mp4". |
| RC-J4 | FIXED | Card total "4 clips · 12.0 s / 10.0 s **+2.0 s**" (`[data-film-delta]`, amber #ffc46b, aria "2.0 s over the target"); header from FX-CORE `filmHeader`. |
| RC-J6 | FIXED | Face actions moved LEFT (Play, Open editor, Export, Fit, then total). Judge layout (Film at x 1150, zoom 0.5, selected): Play/Open/Export elementFromPoint **3/3 hit** (x 846/864/914). Fit still covered when far right, but the inspector carries Fit/Play/Export too. |
| RC-J7 | FIXED | Inspector "Length of pic1.png" focused → mouse drag of border 0 → activeElement = clip "Clip 1 of 5, pic1.png, 3.5 s", 1 step, **⌘Z → back to 0** (canvas undo). |
| RC-J8 | REJECTED (lane) | The label comes from `versionName`/`sourceAssets` in lib/film/entries.ts (FX-CORE); the band only shows `clip.label`. Proposal in proposals.md. |
| SB-J5 | FIXED | Group Seq 1 › {Shot A, Shot B} → clip aria "Clip 1 of 5, **Shot A › pic1.png**, 3.0 s", title "Shot A › pic1.png · 3.0 s"; inspector rows titled the same (`clipPath`). |
| SB-J8 | FIXED | Face buttons, timestamps, block row 28 px; border hit 28 px (`BORDER_HIT_PX`). At zoom **0.9** (DF7 reveal floor): Play 27.9×25.2, Open 86.6×25.2, Export 99.6×25.2, stamp 36×25.2, border **25.2**×39.6 — all ≥ 24. At 100 %: 31×28, 96×28, 111×28, 40×28, 28×44. |
| SB-J9 | FIXED | 82-px manual block → icon-only Even out 26×26, name "Even out Import · 4 pictures — every picture gets the same time", elementFromPoint hit; click = 1 step "Evened out Import · 4 pictures". (Badge hides below 96 px; worded button from 132 px.) |
| FT-J4 | PARTLY | Film's own face: Run + "Not generated yet" gone (DF8); footer "Free · plays instantly" 11 px #c4c4d4 on #17171f (≈ 10:1); clip labels on a solid rgba(0,0,0,.78) pill, 11 px white (≥ 10:1 even on a white picture) instead of a text-shadow. Generic card subtitle (9.28 px, 4.14:1) and port labels (8.64 px) are WorkshopFlow.module.css → reported to parent. |
| DF8 (FT-J10) | FIXED | Film card: `runBtn` absent, "Not generated yet" absent (innerText check), footer "Free · plays instantly" + Layers badge. Only the Film branch changed in PipelineNodeCard. |
| DF12 band part (FT-J7, PU-J-6) | FIXED | Card: clip Esc → band root (`DIV[band]`), Esc → Film card (`DIV[card] "Film card"`). Dock: clip Esc → band root, Esc on root left unhandled → dock closes (`openFilmId` null), focus on the Film card's port (FX-DOCK focusCard). Fields: Esc reverts (unchanged). |
| FT-J5 (undo announcements) | FIXED | Delete pic2 → "Removed pic2.png from Film. 3 clips left."; ⌘Z → "**Undid** Removed pic2.png from Film. Film is 7.0 s, 4 clips." (was "Added 1 clip…"); trim ⌘Z → "Undid Rolled pic1.png / pic2.png…" (was silent); ⌘⇧Z → "Redid Rolled pic1.png / pic2.png…". Read from store undo/redo depth + labels in the card band. |
| FT-J6 | FIXED | Empty Film → Add from canvas → pick "Import · 4 pictures" → activeElement **"Clip 1 of 4, pic1.png, 3.0 s"** (was the app root). |
| FT-J11 picker count | FIXED | Items: "Import · 4 pictures" (count once), "Wide \| 1 picture", groups "(group)". |
| PU-J-8 | FIXED (Film) | 0 nameless buttons on the filled card, the empty card and the Film inspector (button scan); inspector Clear/Fit got aria-label + title. Tab trail Play → Open editor → Export → Clip 1 → "+" (generic Layers badge, named by its text only — reported). |
| ST-J-8 dedupe (band side) | DONE | bandModel `relayout`/`fitPxPerSec`/`countLine` deleted → `relayoutFilm`, header `fitPxPerSec`, `filmHeader`, `clipsLabel`, `fitToTargetLabel`; `useFilmTarget` (project fallback) → `useFilmTargetSec` (DF3). Inspector gained the DF3 **Frame** select (`setFilmFormat`, label `setFilmFormatLabel`). |

Open items for other lanes / parent: see proposals.md.
