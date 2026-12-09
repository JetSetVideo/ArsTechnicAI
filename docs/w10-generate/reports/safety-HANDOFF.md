# W10 FIX lane `safety` — HANDOFF

No paid call was made: vitest fakes `fetch`, and the browser walk answered `/api/pipeline/generate` and
`/api/pipeline/save-output` inside Playwright (`ctx.route`, never forwarded). The other paid routes returned 418, and
none of them was called.

## Items → evidence
| # | Fix | Where | Evidence |
|---|---|---|---|
| 1 | `runNode` returns early while the same node runs (covers the store's batch loop via `ACTIVE_RUNS` + `GUARDED` pick); `runAll` returns `busy` while anything runs; toolbar button disabled + "A node is running…" | stores/pipelineStore.ts runNode/runAll; CanvasToolbar.tsx `RunPipelineButton` | test "runNode while the same node runs is ignored…: 6 paid calls"; walk: panel Run all (6 runs), then runAll + runNode while it ran → `busy`, toolbar disabled, **6** calls (critic saw 12 for 4) |
| 2 | Whole-run quote (`lib/pipeline/runQuote.ts` `quoteRun`): Generate = its plan (pending items), other paid nodes = count × per-run estimate × batch; total on the button; ONE confirm above the project limit (lowest Generate `confirmAbove`, $1 default); `runAll` refuses `needs-confirm` unless `approvedUsd` covers the total (+5 %); done + unchanged nodes skipped (Generate: complete batch with the same batch key; others: `variants[0].meta.runKey === nodeFingerprint`, stamped after a clean run); downstream of a node that will run is never skipped | runQuote.ts, pipelineStore.ts runAll, CanvasToolbar.tsx | test "2 Generates under their own limit…" (needs-confirm → 0 calls; half approval → 0; approved → 12; again → 0 + `paidSkipped 2`; change one → 6, no confirm; limit change ≠ change); walk: button "Run pipeline · ≈ $1.21", dialog "Spend ≈ $1.21 on 12 runs?" listing both Generates, Spend → **12** calls/12 saves, Run again → 0 calls, no dialog (safety/01–03) |
| 3 | Pure `checkSaveFolder` (lib/files/saveFolder.ts): refuses relative paths, system roots (/etc /usr /System /private /Library /var /opt …), `~/Library`, key/config dot-folders (~/.ssh, ~/.config …), traversal normalised. Runner checks it (plus each item's origin folder) BEFORE the first paid call; server `resolveOutputFolder`/`writeExclusive` use the same rules; a refused save stops the batch | saveFolder.ts, saveOutput.ts, runners/generate.ts `saveFolderProblem` + `SaveStop`, GeneratePanel (blocker + disabled buttons) | tests: `shop`, `/etc/critic`, `~/Library/Caches/x` → 0 calls; Same folder in /etc → 0 calls; save 400 on run 1 → **1** paid call, not 6; server refuses `~/Library/Caches/…`, `/private/tmp/…` |
| 4 | Resume: every saved version gets `meta.batchKey/batchRun/batchTotal/itemKey`; `pendingRun()` gives only the unsaved items of the same batch (failed or stopped); panel says "Retry the N not saved · ≈ $", confirm says "N already saved are not paid again" | runners/generate.ts, GeneratePanel.tsx | test: 6 runs, run 3 fails → 5 saved → retry = **1** call with run 3's prompt → up to date; Stop half-way resumes; a grown set = new batch |
| 5 | Both confirms (Generate panel, Run pipeline) open on **Cancel**; Enter never spends (on Spend it does nothing, elsewhere it cancels); Escape cancels | GeneratePanel.tsx, CanvasToolbar.tsx | walk: `activeElement` = Cancel in both, Enter → dialog closed, **0** calls (safety/02, 05); source gate test |
| 6 | pdfText: `inflateSync({ maxOutputLength: 8 MB })` per stream, 20 MB decoded per file, ≤ 5000 streams, whole read wrapped → `unread` | lib/import/pdfText.ts | tests: 64 MB stream (64 KB on disk) → unread < 3 s; 4 × 6 MB → unread, 2 × 6 MB → read; garbage never throws. **Also fixed:** `/stream\r?\n/` matched `endstream\n`, so every second content stream was swallowed (3-page test now reads all 3) |
| 7 | Empty legacy video/audio/script/3D imports return early (no "Import Video spec" version); one with pasted text / a file keeps its spec | pipelineStore.ts runNode | test: 4 empty legacy imports → 0 versions, idle; pasted script → 1 version |

## Files
Changed: stores/pipelineStore.ts (imports, `RunAllOutcome`, guard, legacy early return, runAll), lib/pipeline/runners/generate.ts,
components/workshop/nodePanels/GeneratePanel.tsx, components/workshop/flow/CanvasToolbar.tsx, lib/import/pdfText.ts,
lib/files/saveOutput.ts (folder guard only; fidelity's naming edits untouched).
New: lib/files/saveFolder.ts, lib/pipeline/runQuote.ts, components/workshop/flow/RunPipeline.module.css,
tests/lib/w10-safety.test.ts (17 tests). Walk script: ~/.hermes/cache/scratch/safety/walk.js. Screenshots
artifacts/w10-generate/safety/01–05.

## Gates
- vitest full: 94 files / 1548 tests green.
- tsc: 421 (= baseline), 0 in my files.
- The runner's approval check is now strict: any run with an approval refuses a batch that grew past the approved
  ≈ $ (+5 %), not only above the node limit (runAll approves each Generate with its quoted price).

## Open items
1. "Another folder" for a **non-owner** session still fails only at save time (403). The batch now stops after the
   first paid run. A free pre-check needs a `check: true` mode on /api/pipeline/save-output, and that route is not mine.
2. A Generate fed by another node that only gets its input during the same run is quoted at $0, so the runner
   refuses it with "the batch grew…". Pressing Run pipeline again quotes it. This is deliberate: nothing outside the quote is spent.
3. Non-Generate prices are estimates (count × per-run). Light Room and Camera Angle are priced as one 2K Nano Banana 3 edit per output.
4. Nodes run before this fix have no `runKey`, so they run once more on the next Run pipeline.
5. There is no separate project-limit setting: the limit is the lowest Generate limit on the canvas, or $1 when there is no Generate.
6. The empty-import check applies only to legacy types. The new `import` node already returned early.
