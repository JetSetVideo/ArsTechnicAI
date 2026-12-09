# W10 lane `authoring` — HANDOFF (Prompt · Sketch · Annotate)

Board: artifacts/w10-generate/b-authoring.md (stable helper signatures for lane generate). Proposals:
artifacts/w10-generate/proposals-authoring.md. Screenshots: artifacts/w10-generate/authoring/NN-*.png.

## Gates (fresh, after the last edit)
- vitest full: 91 files / 1512 tests green; `tests/lib/w10-authoring.test.ts` 26
  green + `w10-core` 25 green after them.
- tsc: 421 `error TS` (gate ≤ 421); 0 in authoring files.
- No paid call: tests mock fetch; the walk's context routed `/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)`
  to 418; the one "Improve with AI" success was a page-level route fulfilled locally (mock text).

## Files
- `lib/pipeline/promptVars.ts` (new): variables, list lines, combos (first list slowest, cap 500), fill, payload,
  `wiredPromptVars`, `expandPrompt`, `listSummary`.
- `lib/pipeline/annotateRegions.ts` (new, claimed on the board): `regionNotes`, `regionDirectives`, `paintRegionMask`
  (box/lasso/brush, keep = black on top), `makeRegionLayer`, `withRegionKind`, `renumberRegions`, `pinAt`, …
- `lib/pipeline/runners/prompt.ts`: `improvePrompt` (one text call, injectable fetch), `parseImproveAnswer`,
  `wordDiff` (words + punctuation tokens).
- `lib/pipeline/nodes/{prompt,sketch,annotate}.ts`: help constants, param help; sketch `sketchCanvasSize`,
  `ratioValue`, `coverRect`.
- `components/workshop/nodePanels/PromptPanel.tsx`, `SketchPanel.tsx`, `SketchEditor.tsx` (new), `AnnotatePanel.tsx`,
  `AuthoringPanels.module.css` (new). All three panels: `replaceForm`, `ownsRun` (no dead Run button).
  Card slots: Annotate `Card` (whole picture + outlined regions + pins + one-line list), Sketch `Card` (whole sketch over
  a faint underlay + role badge), Prompt `registerCardNote` ("3 runs · bg × 3" / "{x} empty").
- `tests/lib/w10-authoring.test.ts` (26 tests).

## Features → evidence (browser walk, Playwright own context, real mouse/keyboard)
- **Prompt** — typed main text, Avoid, `+ list` → `bg = white | marble | oak`; mouse-wired Subject.text →
  `var:subject`: store = ONE version, `params.variables=['subject']`, edge `text->var:subject`, preview "Run 1 … white
  … Run 3 … oak", card note "3 runs · bg × 3" (02, 03). Improve with AI: blocked call → "Blocked … — your prompt is
  unchanged." (04); mocked answer → word diff (05) → Accept = version 2, `meta.from → v1`, label "Improved with AI" (06).
  Snippets (this browser) row (24).
- **Sketch** — editor on the Drawing Studio ENGINE (brush rasteriser, history, IndexedDB doc): brush pose strokes (08),
  line + eraser gap (09), eyedropper from the underlay picked `#3d2d21` (hair), width slider 30, opacity 40 %, ink
  role (12); Clear → 0 ink, ⌘Z → 10 355 ink back (13); Save → two files `/generated/imp-…-sketch.webp` +
  `…-sketch-over-picture.webp`, `meta.drawDocId/role/width/height/from(under)` (10, 14); reopen keeps strokes
  (doc id); "More brushes…" opens the full Drawing Studio on the SAME doc id, "Back to the sketch" returns (21); dirty
  close asks (22). Card shows the whole sketch + role badge (20). Ratio locked once drawn ("Start over…").
- **Annotate** — large editor, mouse: box on the face "make her cry…" strength 80 %, lasso around the guitar → Keep
  exactly (maskMode exclude), brush over the hat, box on the figure → Move / scale with the dashed target dragged
  (target [16,52,41,42] %) (16). Delete key removes only the selected REGION (5 nodes stay), ⌘Z restores it. Card face:
  pins 1–4 on the outlined regions in picture coordinates + list strip (18, 19). Notes never become pixels
  (`variantCarriesMarks` false; mask layers only).
- Run on the 3 authoring nodes in the browser: versions [2,1,1,1] → [2,1,1,1] (no junk, no call).

Screens 08/09 (underlay missing) and 10/17 (card crops) are BEFORE their fixes; 11–14, 18–20 are after.

## Bugs found by the walk and fixed
Underlay canvas never painted (effect ran before the canvas mounted); keys went to the workshop after a confirm
closed (now window-capture listener + document fence: Delete never deletes the node, ⌘Z undoes the right thing);
modal stole focus from the new region's instruction on every render; trimmed controlled textarea ate spaces;
`.nodePreview img {object-fit: cover}` beat the card-face rules (prefixed selectors); "Accept" button lost its
gradient to `.tbtn`; snippet/hint rows wrapped; studio opened UNDER the sketch modal; imported-picture docs had an
extra empty layer (eraser/Clear now act on the sketch).

## Cleanup
Sandbox "W10 authoring sandbox" (proj-9f47b8e9…): draft + held-pictures deleted; the 4 sketch files + 4 owner sidecars
deleted; Playwright context closed (its IndexedDB doc + localStorage went with it).

## Open items
See proposals-authoring.md: Generate must call `wiredPromptVars` with the graph (or core adds `RunContext.graph`);
portrait pictures give tiny annotate/sketch cards (nodeSizing); the import route always writes WebP (no PNG option);
core LayerOverlay still misplaces mask boxes on other picture nodes. Not done: per-region "character" link (Malik
SHOULD — needs a character port on Annotate), onion-skin of a previous panel, safe-frame / thirds guides in the sketch
editor (Ana nice-to-have).
