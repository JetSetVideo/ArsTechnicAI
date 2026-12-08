# leakfix board (H1-B) — S07 / frontend-1: foreign gen_*.png adopted by every new project

The lane's subagent died (provider unresponsive ×5) after writing the code and tests; the parent verified and closed it.

## Tally
| Item | Status | Evidence |
|------|--------|----------|
| Ownership recorded at generation | DONE | `pages/api/generate.ts` `saveGeneratedFile(..., projectId)` writes sidecar `.<file>.owner.json` (`wx`, never overwritten) |
| No-key placeholder no longer writes into `public/generated` | DONE | `pages/api/generate.ts` generatePlaceholder: `filePath = ''`, the data URL is returned |
| Scan reports the owner | DONE | `pages/api/workspace/scan.ts` `ownerProjectId` (sidecar, else `generations.json` projectId, else null) |
| Adoption rule: own → project Generated, legacy → Library, others' → nowhere; never delete/move/un-list | DONE | `lib/storage/reconcileRules.ts` `planAdoption`; `hooks/useDiskReconciliation.ts` |
| Once per session (workspace) and once per project (sessionStorage guard) | DONE | `createSessionGuard('ars:disk-reconciled')` |
| Tests | DONE | `tests/hooks/diskReconciliation.test.ts`: 14/14 passed (parent re-run) |
| Live proof | DONE (parent) | Fresh profile on :3010, new project "Leak proof": the 5 legacy `gen_*.png` are listed under `/library/…`, **0 under the project** (store paths read from `ars-technicai-files`). |

## OBSERVED (parent, 2026-11-26)
- What: a new project no longer adopts the machine's older generated pictures; they are visible in Library instead.
- Who: every user creating a project (cover + Explorer); owner = `lib/storage/reconcileRules.ts`.
- How: browser session `leak-proof`, `/home` → New Project → "Leak proof" → Create; read `ars-technicai-files` asset paths.
- Open: `/api/pipeline/generate` (workshop) returns data URLs only and writes no file — nothing to record there.
