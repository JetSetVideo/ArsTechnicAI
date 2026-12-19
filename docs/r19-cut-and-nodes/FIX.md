# R19 FIX wave (findings: ~/.hermes/cache/scratch/r19/review/{advocate,breaker}.md)
Baseline 575376b (R19 71ceb19 + user's R20 snapshot 403bb00 + sandbox-file removal); tsc 417; tests/lib 175 files / 3056 green.
COMMON.md + SPEC.md (P1–P7) binding. Every fix: a test that fails before (reviewers' repros in ~/.hermes/cache/scratch/r19/breaker/,
review/adv/), mouse proof 1440×900 + 1280×720, ALL paid routes faked + counted, sandbox cleanup INCLUDING every file a walk writes to
public/generated (the user's snapshot commits capture leftovers), never the user's drafts/files, NO git writes.

## Parent decisions
- **Q1 The last spenders join the toolbar** (BRK-01, BRK-02): Character board buttons (Hero master, Re-run…) become "Run this card" /
  board items in the toolbar quote; Drawing Studio AI fill shows its price, asks above the limit like the toolbar, and refuses a second
  call while one is in flight (⌘↵ twice = 1 call).
- **Q2 Two tabs never pay twice or lose a paid version** (BRK-06): a cross-tab run lock per project (BroadcastChannel + localStorage
  lease; the second tab shows "Running in another tab" and quotes nothing); drafts carry a revision — a save from a stale tab is refused
  and that tab reloads the newer draft (never overwrites versions it has not seen); toast says why.
- **Q3 Style DNA freshness counts its reference pictures** (BRK-08) and flipping a DNA setting back is not a change; still never re-keys
  cards run before R19 (same "compare only when recorded" rule).
- **Q4 Cut is pixel for pixel** (BRK-09): cut from the version's original (`meta.masterUrl`/model copy rule like Generate), never the
  2048-px working WebP. **Q5 Cut never lies about what it saved** (BRK-03, BRK-11): no silent 1024 cap — a plan over the per-picture cap is
  refused before running with the reason; the Pieces port passes every saved piece (from the card's piece list, not only the 256 kept
  versions) or the card says how many it passes. **Q6 Cut joins the made ledger** (BRK-04, BRK-07): same picture twice = one set of
  files; undo/redo never re-saves `_2` copies; a deleted piece file is made again by Run (free). Figure-8 freehand = non-zero fill
  (BRK-05). Stop works inside a picture for big jobs (BRK-10) and progress is shown.
- **Q7 Cut is findable and readable** (ADV-01, 03, 05): every piece is its own Explorer row (tagged like Generate saves); strip says
  "Piece 3 of 9"; same picture cut again in another project never reads as "piece 1 of 4" (`…_cut_01-2.png` style or project prefix).
- **Q8 Large view has mouse Undo/Redo** (ADV-02) beside the tools; ⌘Z in a number field undoes the field text only and never saves a
  reverted value as a new step. Editor polish (ADV-07..11): lines within 1° snap level/plumb; a line dragged from the left edge is
  horizontal; a circle's numbers read "⌀ 45 %"; freehand closes on release; the card subtitle shows warnings (short form).
- **Q9 Names say which node to use** (ADV-04, ADV-06, ADV-12): Resize's "Cut the edges" → "Trim to the format"; Resize panel links "Need
  several pieces or a free shape? Use Cut"; "crop" finds Resize and Cut; Generate's sentence says "Make 9 pictures — one per piece" when
  a set feeds Subject; Light Room shows a disabled "Run this card" with its reason like the other tools.

## Lanes
| Lane | Items | Files |
|---|---|---|
| SPEND | Q1, Q2, Q3 | components/workshop/bible/{BibleBoards.tsx,bibleBoards.ts} · components/draw/** AI panel (AiPanel.tsx) + lib/draw/ai/** · stores/pipelineStore.ts · lib/pipeline/runQuote.ts · flow/RunTargetButton.tsx · pages/api/workspace/save.ts (+ load) · NEW lib/pipeline/tabLock.ts · NEW r19-fix-spend.test.ts |
| CUT | Q4, Q5, Q6, Q7 (engine/runner/naming/Explorer tags) | lib/cut/** · pages/api/cut/run.ts · lib/pipeline/runners/cut.ts · lib/pipeline/nodes/cut.ts · lib/pipeline/madeLedger.ts (Cut entry points only) · NEW r19-fix-cut.test.ts |
| CUT-UI | Q7 (strip wording), Q8 | components/workshop/cut/** · nodePanels/SentenceFace.tsx (warnings short form only) · NEW r19-fix-cut-ui.test.ts |
| WORDS | Q9 | lib/expand/** wording only (plan facts/labels) · nodePanels/ResizePanel.tsx · lib/pipeline/addMenuSearch.ts · components/workshop/nodePanels/{generateFaceModel.ts,GenerateCardFace.tsx} · nodePanels/EditNodePanels.tsx (Light Room) · NEW r19-fix-words.test.ts |
