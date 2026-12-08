# 11 — Steward Review (fn-refine)

> Agent 11 · Steward · 2026-12-04  
> Sources: `03`–`06` reports, `02` expander report, `09-dual-agreement.md`, product diffs under `lib/` / `stores/` / `services/` / `pages/api/` / `tests/`  
> Node gate: `PATH="/opt/homebrew/opt/node@22/bin:$PATH"`

## Overall verdict

**PASS_WITH_NOTES**

Producer refine work in the safe band is coherent, type-clean on touched paths, and test-backed. Notes are workspace UI-freeze contamination from *other* rounds, one scope-mixed API file, and intentional Expander hardening layered under Refactor/Definer claims — none of which fail the fn-refine producers on their stated rows.

---

## Type-error ratchet

| Measure | Count |
|---------|------:|
| `tsc --noEmit` with tracked edits stashed (HEAD + untracked stay) | **547** |
| `tsc --noEmit` with working tree restored | **492** |
| Errors in Expander + 03/04/06 touch paths | **0** |

Ratchet: **not raised** (547 → 492). Untracked files remain during `git stash` (noted). Producer/expander band grep on the after log: no `error TS` hits.

Quoted producer-related vitest spot-check (node@22):

```text
✓ tests/lib/assetCreatorGraph.test.ts (6)
✓ tests/lib/telemetry/store.test.ts (22)
✓ tests/lib/security.test.ts (47)
✓ tests/lib/sync.test.ts (34)
Test Files  4 passed · Tests  109 passed
```

---

## Per-producer

### 02 Expander — **PASS** (with note)

Hardening across safePath / expand / gestures / serialization / sync / pipeline / workspace is consistent with contracts and validator spot-checks. Behavior *does* change on previously undefined edges (null raw, non-finite numbers, circular `canonicalJson`, tighter `isStoredState`) — that is the expander job, not a stealth break of happy paths. Full suite was reported green at 844 then 847 as later agents landed.

**Note:** Contracts doc lags on `ownerOf` (sidecar cleaned via `cleanProjectId`) and `deserializeCanvasItem(raw: unknown)` — document debt, not a code fail.

### 03 Refactorer — **PASS**

| Target | Review |
|--------|--------|
| `lib/telemetry/store.ts` `validate` | Extract-and-call field validators; same fail reasons; public API unchanged. Clean. |
| `lib/assets/assetCreatorGraph.ts` `compileAssetPrompt` | Private section builders; tests pass; no new exports. |
| `lib/canvas/serialization.ts` | Helpers match report; file also carries Expander coercers/`cloneJsonSafe` — not a pure move-only diff vs HEAD. Decomposition itself is sound. |

No UI freeze paths in this agent’s claimed set. Helpers stay file-private.

**Fragile (minor):** `optEnumStr` is a cast wrapper over `optStr` with no enum membership check — name overclaims. Smallest fix: rename to `optStrAs` or validate against a set.

### 04 Definer — **PASS**

`any` → `unknown` + narrowing (`parseAPIError`, auth client, bus, asset-evolution), explicit return types on `lib/api/*`, exported serialization/reconcile types, JSDoc on safePath/geometry/bundle — type-only intent holds. Vitest green; zero tsc errors in touched files.

**Notes:**

1. `lib/api/response.ts` helpers now return `void` instead of the `NextApiResponse` chain value. Call sites still `return ok(...)` — harmless at runtime; type of those returns is now `void`.
2. Pagination meta shape is duplicated as `PaginatedResponse<T>['meta']` and `ApiPaginatedBody<T>['meta']` — smallest fix later: share one `PaginationMeta` type (not blocking).

### 05 Dead-code — **PASS**

Report-only. No deletes under `lib/` / `hooks/` / `services/` / `stores/` from this agent. Classifications are usable; KEEP / FALSE_POSITIVE / UI-freeze items correctly held out of the queue.

**Note (Validator B nuance stands):** `\buseAuth\b` may live under `contexts/`; orphan class for `hooks/useAuth` still OK if that hook file is unused. Surgeon must re-verify with `--text` and contexts before any delete.

Working-tree `D components/dashboard/PipelineStatusCard.tsx` is **not** Agent 05 — other-round UI churn. Do not treat as approved dead-code removal.

### 06 Redundancy — **PASS** (with note)

1. `assetRefsOf` → `isSafeAssetKey`: same regex + `..`; NUL covered by charset / explicit check. Security/sync tests cover equivalence.
2. Shared `lib/storage/readJsonSafe.ts` wired into four workspace routes — real duplication removed.
3. Path-containment and filename sanitizers correctly deferred.

**Scope note (not a 06 fail of the consolidation itself):** `pages/api/workspace/load.ts` also gains a `req.query.meta === '1'` early-return branch that is **not** described in `06-redundancy-report.md`. Treat as mixed-round edit in the same file; conductor should ledger it separately if not already owned elsewhere. `readJsonSafe` extract itself is fine.

### 01 Lister / 07–10 Blind+Validators — **PASS** (process)

Inventory/contracts fed the round. Dual-agreement ledger is complete enough to score promotion eligibility (see below).

---

## Cross-checks

### Correctness / behavior preservation

- Telemetry validate: reason strings and order of checks preserved after extract.
- Prompt compile: section helpers + existing assetCreatorGraph tests.
- Deserialize: stricter than pre-expander HEAD (string widths → numeric fallback; array `generationMeta` no longer accepted as plain object — falls through to `nodeData`). Intentional harden; happy-path round-trips remain.
- Sync: `isSafeAssetKey` accept set matches prior inline predicate for string filenames used by `assetRefsOf`.

### Duplication introduced vs removed

- **Removed:** four local `readJsonSafe` copies; inline asset-key regex in `assetRefsOf`.
- **Introduced (mild):** duplicate pagination meta interfaces (Definer). No new parallel zoom/gesture math.

### UI freeze

**Producer 03 / 04 / 05 / 06 edit bands:** no `components/`, `pages/*.tsx`, `styles/`, `public/`, or `lib/draw/ui/**` in their claimed changes.

**Workspace reality:** large dirty set under `components/`, `styles/`, `pages/project/[id].tsx`, `lib/draw/ui/engine.ts`, plus deletion of `PipelineStatusCard.tsx`. That **violates the round UI freeze for the tree as a whole** but is attributed to parallel (non–fn-refine) work. Agent 12 must certify fingerprint vs `00-ui-baseline-sha256.txt` on a clean freeze band; Steward does **not** fail 03–06 for those foreign edits.

### Dead-code deletes

**Confirmed:** Agent 05 performed no product deletes. No unapproved surgeon deletes in the fn-refine dead-code band.

---

## Blind-test promotion recommendation

Per `09-dual-agreement.md` (≥2 AGREE):

### Promote (AGREE ∩ AGREE only)

| Suite | IDs | Action |
|-------|-----|--------|
| **A** | BA-01…BA-11, BA-13…BA-27, BA-29…BA-43, BA-45…BA-48 (**45**) | Eligible → promote into `tests/lib/fn-refine-blind-a.test.ts` |
| **B** | BB-01…BB-50 (**50**) | Eligible → promote into `tests/lib/fn-refine-blind-b.test.ts` |

Cite `docs/swarm/fn-refine/09-dual-agreement.md` in both file headers.

### Hold (do not promote)

| ID | Why |
|----|-----|
| **BA-28** | Both validators REVISE — soften shifted-patch numerics to contract gates |
| **BA-44** | Both validators REVISE — assert `summarizeScriptSnippet(..., maxChars≤0) === ''` exactly |

### Steward adjudication — **BA-12**

Validators split (09 AGREE / 10 REVISE). Steward resolves with **Validator A**: `pictureOfSidecar('..owner.json')` → empty stem → `null` matches “filename ≥ 1 char”; `ownerSidecarName('.')` is a different input (`...owner.json`). **BA-12 may be promoted after Agent 10 flips to AGREE or accepts this adjudication in the ledger.** Until the ledger shows ≥2 AGREE (or an explicit Steward-resolution line signed into `09`), leave BA-12 out of the promoted file.

### Promotion execution this turn

**Not executed here.** Adapting ~95 proposed cases from `blind-proposals/` into runnable vitest (imports, fixtures, overlap with existing tests) is a ship step; Steward **recommends** the AGREE-only sets above rather than a risky bulk lift. Prefer a follow-on pass that promotes AGREE IDs in batches and runs vitest after each batch.

---

## Pass/fail summary

| Producer | Verdict |
|----------|---------|
| 02 Expander | **PASS** |
| 03 Refactorer | **PASS** |
| 04 Definer | **PASS** |
| 05 Dead-code | **PASS** |
| 06 Redundancy | **PASS** (note: `load.ts` meta branch out of row) |
| Blind dual-agreement | **PASS** — 45+50 eligible; hold BA-12/28/44 as above |
| UI freeze (workspace) | **NOTE** — foreign drift; producers clean |
| Type ratchet | **PASS** (547 → 492; 0 in touch paths) |

### Overall: **PASS_WITH_NOTES**
