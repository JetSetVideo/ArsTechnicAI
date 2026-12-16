# R13 — Film node · result (2026-12-16)

Restore point before the round: `git stash apply $(git rev-parse refs/ars/pre-r13)` (ref holds the pre-R13 tree).
Process: 7 analysts (architect, editor expert, 4 persona testers, workflow cartographer) → frozen SPEC → CORE lane alone
(model + CONTRACT) → 5 build lanes (BAND, DOCK, EXPORT, WIRING, RETIRE) → 5 judges (all FIX-FIRST) → 4 fix lanes by
theme → lead integration + walk. Reports: artifacts/r13-film/{users,judge,fix-*}/.

## What the user gets
- **Film node** (`film`, Add node: film/timeline/montage/reel/video/séquence…, link wheel Montage slice). The bottom
  "Film order" strip is gone; old drafts' `scenes` and `sequence` nodes become one Film on load (no undo step).
- **Band on the card**: clips width ∝ length; drag a border = ripple trim, ⌥-drag = roll, inner group borders keep the
  block length (manual, "Even out" returns to equal split); click a timestamp → "Ends at" field, Shift+Enter / double-click
  label → "Length"; `3.5`, `0:03.5`, `+1`, `-0.5`, `12f`; < 0.2 s refused with the reason. Videos keep their length;
  ⌥-drag start border = in point, end border = out point.
- **Groups**: group toolbar / F on a fully selected group / drag a plate onto the Film = ONE block, live members,
  equal split, subgroup brackets, dashed ribbon.
- **Play**: on the card and in the docked editor (ruler, zoom ⌘+/⌘−, `\` keep-fitted, S snap, Space/K/J/L/←/→/Home/End,
  Esc ladder). Same clock everywhere.
- **Export MP4**: local ffmpeg, exact total (2/2/2/4.5/4.5 → 15.000 s, 360 frames, 1080×1920), cut/dissolve/fade,
  video in/out, inline pictures uploaded first; result = the Film's video version. The Film owns its format + target
  (Fit to target, over/under readout).
- **Few clicks**: Import chip "▶ Make a film" (2 clicks to a playing film), F (selection → film), X pick, ⌘A,
  ⇧F jump to band, N or / Add node, selection bar / Info tab "Add to film", drag a card onto the Film,
  2 starters (Import folder → Film, Storyboard → Film).

## Gates (lead, after integration)
- tsc 417 = baseline (same per-file error set as before the round).
- vitest: 123 files / 1953 tests passed (full run after integration).
- Lead walk 1280×800 (artifacts/r13-film/shots/lead/): onboarding shows the Film path; N → import → 4 files →
  "▶ Make a film" → Play = 2 clicks after import; clock 2.001 s after 2.003 s wall; 4 clips · 12.0 s; dock opens with the
  card above it; 0 error overlays.

## Backlog → R14 (not done, with source)
- Audio lane + snap cuts to beats (RC8); real image-to-video clips (WF3); transitions beyond cut/dissolve/fade.
- RC-J8: clip label for edit outputs should be "<source picture> · Edit" (lib/film/entries.ts `sourceAssets`, needs nodes).
- Generic card text (`.nodeSubtitle` 9.28 px @ 4.14:1, `.portLabel` 8.64 px) below D12 on every card (FT-J4 remainder).
- Port label collision at the Film input ("Pictures" wire label over "Pictures & clips") at 90 % zoom (lead walk 03).
- Toolbar Add node sizes new cards NODE_W×NODE_H and ignores plates for non-Film wide types (FX-WIRE note).
- Video import counted as "1 picture" in the Add-from-canvas picker; Info tab has no "Add to film" for video versions.
- Export version's clip list keeps the original `data:` src; inline-picture upload leaves an extra `-original` file.
- `Enter` on the empty canvas opening the quick wheel (PU-J-5 part).
