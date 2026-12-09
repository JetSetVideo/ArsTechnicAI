# W7 — Results (2026-12-09)

Process: Wave A — 6 expert lanes (photographer, director, interaction designer, graph engineer, director of
photography, critic) audited all 45 node types and every right-panel tab with screenshots, cross-checked each
other on boards and voted (`audit/board-*.md`, `audit/PROPOSALS-*.md`). Wave B — 7 build lanes with disjoint file
ownership and ring review (`audit/b-*.md`, `audit/*-HANDOFF.md`). Wave C — 3 verifiers walked every item in a real
browser (`audit/C-vA.md`, `C-vB.md`, `C-vC.md`). Decisions: `DECISIONS.md`.

## User asks → verdicts
| # | Ask | Verdict | Evidence |
|---|-----|---------|----------|
| U1 | Expand → **Resize**: ratio + output quality, save folder, renaming | PASS | 156×210 portrait at 3:4 + 2K plans 1536×2048; 1K/4K/8K = 768×1024 / 3072×4096 / 6144×8192; Save to Library / Same folder / Sub-folder / Choose folder…; name template `{name}_{w}x{h}_v{v}` with live preview (C-vA) |
| U2 | Two identical "Add layer" buttons | PASS | exactly one in the page (C-vA) |
| U3 | Linked assets both ways | PASS | "Made from" / "Used by", rows clickable, survives deleting the wire (`meta.from`) (C-vC, inspector board) |
| U4 | NB3 options as nodes in Add node + wheel | PASS | Masked Edit, Split Layers, Cut Out, Layered SVG, Depth & Maps, Upscale (NB3 2K/4K/8K) — in the Add node menu and the wheel's Visuals → "Banana 3" (C-vB) |
| U5 | Wheel submenus placement | PASS | every chip inside its own slice (−8°…+9°, allowed ±26°), 184–298 px from centre, scales with wheel size 200/280/420 (C-vB, canvas board) |
| U6 | Head portrait expanded without prompt gets no body | PASS, live | default "Extend the subject"; paid run on the portrait → 1536×2048 with suit, collar, purple tie and hands, face kept, no seam (gemini-3-pro-image, 20 s, $0.14) |
| U7 | Marquee-selected nodes move together | PASS | 3 cards Δ(120,149/150) each; one ⌘Z restores all (C-vB) |
| U8 | Light Room node | PASS | 12 light types, ≤ 6 lights, drag/move/aim/edit/delete/undo, 10 presets, free preview, labelled light-plan reference, cost on the button (C-vC) |
| U9 | Camera Angle node | PASS, live | orbit + elevation control, 15 presets, ≤ 8 angles, chained references (C-vC); paid NB3 edit with a labelled reference turned the portrait ~30° with the same identity ($0.07) |
| U10 | Character Sheet → Storyboard Frames | PASS | new "References" (image-set) input on Storyboard Frames, Location Plates, Prop Design, Key Visual; a refused wire explains why in a toast (C-vB) |
| U12 | Keys not exposed | PASS | Google key moved from the URL to the `x-goog-api-key` header in `/api/pipeline/generate`; staged diff scanned for key patterns before each commit |

Also fixed from the audit: wired Characters/Location/Style text now reaches prompts; image nodes send `imageSize`;
the aspect-ratio list is Gemini's real one (old 2.39:1 → 21:9); picture tabs only on picture nodes; Info and ⋯ never
clipped; 272/272 inspector fields labelled; Delete node moved to ⋯ with confirm; card "Run" on nodes whose panel
owns the run (Light Room, Camera, NB3) now opens that panel (cost visible) instead of spending.

Gates: vitest 70 files / 1195 tests; tsc 423 errors (baseline 492, none added).

## Open (see docs/merge/BACKLOG.md, W7 rows)
Mask painter shows small pictures at their own size (blocky masks); Resize panel does not show the prompt; node/link
counter overlaps "+ Add scene" on an empty project; turnaround angle #1 re-shoots the front; Turnaround/rig presets
replace without asking; deferred: Animatic player, board all shots, implicit face from Character, audio nodes producing
real audio, Sequence reading wired clips, Color Grade running locally, keyboard path to node cards.
