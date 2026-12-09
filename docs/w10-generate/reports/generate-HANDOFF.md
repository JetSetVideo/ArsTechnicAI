# W10 lane `generate` — HANDOFF

Brief item 5 built against CONTRACT.md. One pure `generatePlan()` feeds the panel preview, the card line, the price
and the runner. No paid call was made (tests mock fetch; the walk fulfilled `/api/pipeline/generate` with a fake
512 px PNG / fake text and sent the rest of the paid routes to 418).

## Files
New (owned):
- `lib/pipeline/generatePlan.ts` — pure plan: input checks, roles, regions, batch (sets × list values × count), prompt,
  pictures attached, seeds, file names, cost; `runInputsFromGraph` (panel mirror of the store's RunInput build);
  `pictureUse`/`pictureUseText` ("Uses 1 of N" / "Runs once per picture").
- `lib/files/outputName.ts` — pure name tokens `{project} {node} {name} {n} {var} {date} {sku}` + list names, on top
  of Resize's `renderName`; `libraryStem`, `finalStem` (library = flat ASCII; sub-folder → name prefix there).
- `lib/files/saveOutput.ts` — server save: folder resolve (project library + owner sidecar / same / sub-folder / other
  folder), system-path guard, `uniqueName` + exclusive `wx` write (never overwrite), WebP/PNG/JPEG via sharp, text files,
  copy of a library picture under a new name (Nano Banana 3 results), 640-px thumb outside the library.
- `pages/api/pipeline/save-output.ts` — POST, owner-only for "another folder" (403), non-owner same/sub-folder → library.
- `components/workshop/nodePanels/GeneratePanel.module.css`.
- Tests: `tests/lib/w10-generate.test.ts` (25), `tests/lib/w10-generate-save.test.ts` (9).

Replaced stubs (owned): `lib/pipeline/nodes/generate.ts` (labels/help; Shape gets "Same as the picture" = widget
`select`, default `source`), `lib/pipeline/runners/generate.ts` (ownsBatch runner + spend guard),
`components/workshop/nodePanels/GeneratePanel.tsx` (`replaceForm` + `ownsRun`; card note).
Edited (owned): `Nb3NodePanels.tsx` (`PictureUseChip` under "from:"), `EditNodePanels.tsx` (chip in Light Room quick panel,
Camera Angle wrapped with the chip, `EditCardNote` registered for all 12 `PICTURE_EDIT_FAMILY` types).

Outside the ownership list (minimal, additive — please review):
- `components/workshop/nodePanels/registry.tsx` — `registerCardNote(type, C)` / `cardNoteFor(type)` (new map, nothing
  existing changed).
- `components/workshop/PipelineNodeCard.tsx` — 2 lines: import `cardNoteFor`; render `<CardNote node={node} />` under
  the header when not folded. Needed for "card says N runs" and the W9 "Uses 1 of N" card chip.
- `stores/pipelineStore.ts` — NOT touched: the Run-all guard lives in the runner.

## Features → evidence
| Feature | Evidence |
|---|---|
| Mode Pictures \| Text, out port follows mode | walk 09 (port label "Text"); `setParam(mode)` routes to `retypeNode` |
| Inputs + role chips (Subject/Reference/Style/Location) | walk 01/09 inputs list; test "roles…" (subject batches, others attach with role text) |
| Regions from Annotate (numbered, keep outside, move→box) + hard mask on Nano Banana 3 | test "annotate regions…" (exact lines, `masked: true`, layers ride, never pixels) |
| Sketch strength, characters, documents, style/location/palette text | test "sketch, characters, documents…" |
| Models in plain words; Nano Banana 3 needs a picture | test "Nano Banana 3 needs a picture"; panel "Nano Banana 2 · fast, text → picture" |
| Ratio / size / count / seed + "Same seed for the whole batch" | test "count multiplies; seed lock…" |
| Text presets (8) + plain/JSON, alt ≤125 | tests "text presets…", runner "text mode: JSON…"; walk 09 → `SKU101_alt.txt` with the text |
| Batch "3 × 2 × 1 = 6 runs" on panel + card, ownsBatch | walk 01/04 (card + panel), test 40 × 5 × 1 = 200 |
| Names: template tokens, first + last preview, never overwrite, project folder / other folder (owner) / sub-folder / format | walk: `SKU101_white.png … SKU103_oak.png` written in public/generated with owner sidecars (512×512 PNG), then Run first item → `SKU101_white_2.png`; save tests (_2/_3, 403, system path, sub-folder traversal) |
| Input checks block (wired-but-empty) | walk 07 (empty "Pose sketch": red blocker, both buttons disabled); runner test (0 calls) |
| Show exact prompt + pictures | walk 02 (prompt text + thumbnail "1. SKU101_front.png · subject") |
| Price on Run buttons for the whole batch; confirm above limit (default $1) | walk 03/05: "Run all · 6 runs · ≈ $0.41"; limit $0.10 → dialog "Spend ≈ $0.41 on 6 runs?"; Cancel → 0 calls |
| Run first item + Run all | walk: first item = 1 generate + 1 save call |
| Guard for toolbar Run all / store run | walk 06: "Run pipeline" with limit $0.10 → 0 calls, card shows "Not run: … over your $0.10 limit … nothing was sent or spent"; tests (refuses above limit, runs under it, grown batch refused) |
| W9 Edit family "Uses 1 of N" | walk 08: Cut out card "Uses 1 of 3 pictures" + inspector chip; source "All 3" → "Runs once per picture · 3 runs" |

Screenshots (judged with vision): `artifacts/w10-generate/generate/01…09-*.png`.

## Gates
- vitest full (after the last code edit): 91 files / 1510 tests green. Lane tests 34/34.
- tsc: 421 `error TS` (= baseline after core), 0 in my files.

## Spend guard (how it works)
Panel buttons call `approveGenerateRun(nodeId, 'first'|'all', usd)` (after the confirm dialog when the scope costs more
than `confirmAbove`), then `runNode`. The runner takes the approval (60 s TTL, one use). Without an approval (toolbar
Run pipeline, scripts) it runs only when the whole batch is ≤ `confirmAbove`, else throws before any fetch. An approval
does not cover a batch that grew by > 5 % above the limit.

## Open items
1. **Seed is not sent to Gemini**: `/api/pipeline/generate` ignores `seed` (the runner sends it; NB3 ops have no seed).
   Proposal (other owner): read `seed` in the route → `generationConfig.seed`. Until then the seed is recorded on each
   version only — the panel's help says "recorded on each version".
2. Nano Banana 3 results are written by `/api/nb3/run` as `nb3-*` first, then copied under the user's name → the
   library keeps both files. Option: let save-output delete the `nb3-*` source after the copy (needs a decision).
3. "Project folder" = public/generated + owner sidecar (what Explorer lists as `<project>/Generated`); a sub-folder
   there becomes a name prefix (`shop-…`) because library names are flat. A real per-project disk folder is W11.
4. The Generate card note shows the last error while status is error (by design, so a refused Run all is visible);
   it switches back to "N runs · ≈ $" after the next successful run.
5. Text runs cost estimate uses ~600 output tokens; JSON/alt are post-processed (pretty JSON, ≤125 chars).
6. Authoring lane's `promptVars` was not ready: Generate reads list variables from the Prompt version's `meta.lists`
   (or `params.lists`, `a | b` strings accepted) and fills `{name}` in the prompt text — matches CONTRACT §5.
