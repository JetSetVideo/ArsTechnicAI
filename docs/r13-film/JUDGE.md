# R13 judge unit — rules (read after COMMON-B.md)

The Film node is built (SPEC.md D1-D12, CONTRACT.md). You JUDGE it; you do not fix code. READ-ONLY on source.
Output: artifacts/r13-film/judge/<role>.md with:
1. Scorecard: each SPEC acceptance F-01..F-12 in your scope AND each of your own earlier requirements (your users/<persona>.md
   top-10 table, if you had one) → MET / PARTLY / NOT MET, with the measured number and evidence (screenshot path, DOM/store dump).
2. Findings in this format: `### <PREFIX>-n [P0|P1|P2] title` / What (measured) / Evidence / Where (file:line if known) / Fix (proposed).
   P0 = broken or data loss; P1 = a stated requirement missed; P2 = polish.
3. Click/key counts of your ideal path today vs before (your earlier report).
4. Vote: SHIP / FIX-FIRST, one line why.

Measure with a different instrument than the builders where you can (sample whole bands/paths, real mouse via page.mouse,
real keyboard via page.keyboard, ffprobe on exports, elementFromPoint at every control). A builder's PASS is not evidence.
Debug handles: `window.__arsPipeline`, `window.__arsFilmEditor`, `window.__arsFilmClock(id).get()`.
Data attributes: [data-film-band] [data-film-block] [data-film-clip] [data-film-border] [data-film-timestamp] [data-film-playhead]
[data-film-play] [data-film-editor] [data-film-total] [data-film-bracket] [data-film-ribbon] [data-film-chip] [data-add-node-toggle].
Keys: F (selection → film), N or / (Add node); band: ←/→ ⌥←/⌥→ [ ] Enter Esc Delete Space K J L; dock: + \ S Home End.
Final answer ≤ 25 lines: path, vote, top findings with IDs.
