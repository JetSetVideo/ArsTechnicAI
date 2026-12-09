# W10 core — HANDOFF

Contract: artifacts/w10-generate/CONTRACT.md (copy: docs/w10-generate/CONTRACT.md).

Gates (fresh, after the last edit): vitest 84 files / 1402 tests green (was 83 / 1377; +tests/lib/w10-core.test.ts 25,
linkCandidates.test.ts updated: image-import → import). tsc 421 error TS (baseline 423; the `'3d'` port type removed 2);
0 errors in touched files.

Browser (Playwright own context, paid routes → 418, sandbox "W10 core sandbox", cleaned):
- 01 old project with the 6 legacy import nodes, saved + reloaded: all render, "Import · picture/pictures/video/
  audio/document/3D model".
- 02 Add node "import" → only Import. 03 Visuals: Import, Prompt, Sketch, Annotate, Generate first. 04 "generate"
  → Generate, AI rough sketch, Key Visual (+ Generate Moodboard).
- 05 the 5 stubs on canvas, final ports, Generate's 9 inputs inside the card, "Open"/"Set up" buttons.
- 06 Import(picture) wired to Annotate + Generate.pictures; 07 kind → video: both wires dropped, toast
  "2 links removed", Stabilize with no input refuses ("Plan only — no video processed…"); undo restored both
  wires and kind=picture (JSON result).
Cleanup: sandbox draft + held-pictures deleted, the one `imp-*-scan.webp` the walk created deleted, context closed.

Open items: see CONTRACT §7 and for-other-agent.md (canvas drop / picker / viewer-bank title in the other agent's files;
Run all → paid Generate needs a runner-side guard by lane generate).
