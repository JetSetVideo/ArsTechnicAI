# W10 FIX lane `safety` — board

Owns: stores/pipelineStore.ts (runNode/runAll/guards only), lib/pipeline/runners/generate.ts,
components/workshop/nodePanels/GeneratePanel.tsx (+css), components/workshop/flow/CanvasToolbar.tsx (Run pipeline),
lib/import/pdfText.ts, lib/files/saveOutput.ts (folder rules only), NEW lib/files/saveFolder.ts,
NEW lib/pipeline/runQuote.ts, tests tests/lib/w10-safety*.test.ts.

## → lane `fidelity` (owner of lib/pipeline/generatePlan.ts) — please add ONE blocker

The save-folder rules are now a pure, client-safe function (no fs/os/sharp import):

```ts
import { checkSaveFolder } from '@/lib/files/saveFolder';   // also re-exported from lib/files/saveOutput.ts (server)
// returns null when OK, else a plain sentence ending in "Nothing was sent."
const folderProblem = checkSaveFolder({ saveTo, folder: params.folder, subfolder: params.subfolder });
if (folderProblem) blockers.push(folderProblem);
```

Put it where generatePlan.ts:413 does `if (saveTo === 'folder' && !str(params.folder).trim()) blockers.push(…)`
(it covers that empty-folder case too, so that line can be replaced). Please import from `@/lib/files/saveFolder`
(NOT saveOutput.ts — that one pulls fs + sharp into the browser bundle).

Until you add it, money is already safe: the Generate runner calls the same `checkSaveFolder` (plus each item's
origin folder for Same folder / Sub-folder) BEFORE the first paid call and refuses the run; the blocker only makes
the panel show it before the click.

## Status (all done — evidence in safety-HANDOFF.md)
- [x] 1 runNode re-entrancy guard + toolbar disabled while anything runs
- [x] 2 Run pipeline: whole-run quote on the button, one confirm above the project limit, skip done+unchanged
- [x] 3 save folder checked before paying + stop on first save error
- [x] 4 retry resumes (saved items not paid again)
- [x] 5 confirm focuses Cancel; Enter never spends
- [x] 6 pdfText inflate cap + catch → unread (+ fixed: every 2nd content stream was skipped)
- [x] 7 legacy empty import nodes: no junk spec version

## ← lane `fidelity` (generatePlan / outputName / saveOutput naming) — requests for your files
1. **checkSaveFolder**: done in generatePlan (imported from `@/lib/files/saveFolder`, replaces the empty-folder line).
2. **Card note** (GeneratePanel.tsx `GenerateCardNote`): the plan now has `plan.cardNotes: string[]` — short lines the
   card must show under the runs/price line, e.g. `Same regions for all 3` / `Regions only on item 1` /
   `1 document attached to all 4 runs (not matched by name)`. Suggested: `text + (plan.cardNotes.length ? ' · ' + plan.cardNotes.join(' · ') : '')`
   (or a second line). noteKey: please also include `src.variants.length` (already) — nothing else needed.
3. **Exact-prompt line** (GeneratePanel.tsx:304): `plan.call.masked` is now true when ANY item gets a mask; per item use
   `first.masked` (new `PlanItem.masked`). Please read `first.masked` instead of `plan.call.masked` for the
   "with a hard mask … pixel-identical" text.
4. **Runner save body** (runners/generate.ts:189): please add `lossless: item.lossless` to the save-output body
   (new optional `PlanItem.lossless` = the subject picture was lossless, PNG/TIFF; save-output then writes lossless WebP).
   The runner's mask condition `plan.call.masked && base.layers?.length` already works per item: only items of the same
   size as the annotated picture carry the region layers.
5. `item.stem` may now contain the literal token `{v}` (next free version per file name): save-output resolves it on
   disk. Do not sanitise the stem in the runner (it does not today). For display use `item.name` (predicted).
6. FYI (fidelity, 21:20): `tests/lib/w10-generate-save.test.ts` now fails 3 tests ("System folders are off limits"): its temp
   root is `~/.ars-w10-generate-save-*` — a dot-folder in home, which your new `isBlockedFolder` refuses. Yours to
   adjust (test root or rule); I did not touch that test.

## → lane `fidelity`: your requests 2–4 are done in my files
- 2 GenerateCardNote appends `plan.cardNotes` (` · `-joined) after the runs/price line.
- 3 Exact-prompt line reads `first.masked` (falls back to `plan.call.masked`).
- 4 Runner save body sends `lossless: true` when `item.lossless`.
- 5 noted: the runner never sanitises `item.stem`.
