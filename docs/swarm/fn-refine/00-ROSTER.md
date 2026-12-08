# FN-REFINE — 12-Agent Roster & Dual-Agreement Protocol

> Round: fn-refine continuation (2026-12-04)  
> Standing rules: `docs/merge/PROGRAM.md`  
> UI freeze baseline: `docs/swarm/fn-refine/00-ui-baseline-sha256.txt`

## Hard constraints

1. **UI freeze** — do not edit `components/`, `pages/*.tsx`, `styles/`, `public/`, or `lib/draw/ui/**` for visual/functional change. Fingerprint must still match baseline after the round.
2. **Dual agreement** — a blind test case is promoted into `tests/` only when **≥2 agents** record `AGREE` on that exact case in `docs/swarm/fn-refine/09-dual-agreement.md`. One author alone cannot validate.
3. **Dead code** — Agent 05 reports only. Deletions require explicit user yes → `surgeon`.
4. **"Done" means it ran** — quote real `vitest` and `tsc --noEmit` output.

## The twelve agents

| # | Name | Verb | Deliverable | Status |
|---|------|------|-------------|--------|
| 01 | **Lister** | list | `01-function-inventory.md` + `01-function-contracts.md` | **DONE(prior)** |
| 02 | **Expander** | expand / harden | `02-expander-report.md` + guarded pure modules | **DONE(prior)** |
| 03 | **Refactorer** | decompose | `03-refactor-report.md` + lower-CC helpers (behavior-preserving) | **DONE** |
| 04 | **Definer** | type / contract | `04-definitions-report.md` + explicit types / JSDoc (no behavior change) | **DONE** |
| 05 | **Dead-code** | hunt | `05-dead-code-report.md` (report only; no deletes) | **REPORT_ONLY** |
| 06 | **Redundancy** | consolidate | `06-redundancy-report.md` + safe shared helpers | **DONE** |
| 07 | **Blind Author A** | propose tests | `blind-proposals/suite-a.*` (contracts-only; blind to impl) | **DONE(prior)** |
| 08 | **Blind Author B** | propose tests | `blind-proposals/suite-b.*` (independent; blind to A) | **DONE(prior)** |
| 09 | **Validator A** | cross-check | Reviews B + refine diffs; votes in `09-dual-agreement.md` | **DONE** |
| 10 | **Validator B** | cross-check | Reviews A + refine diffs; votes in `09-dual-agreement.md` | **DONE** |
| 11 | **Steward** | keep clean | `11-steward-review.md` — type ratchet, duplication, correctness | **DONE** (PASS_WITH_NOTES) |
| 12 | **UI Guardian** | freeze | `12-ui-freeze-cert.md` — rehash vs baseline; no UI drift | **DONE** (fingerprint MATCH; dirty-vs-HEAD FAIL = pre-existing) |

**Round close:** all 12 agents complete — see `docs/swarm/fn-refine/13-ROUND-CLOSE.md` (2026-12-04).

## Dual-agreement protocol (blind tests)

1. Authors 07/08 write proposals under `blind-proposals/` from **contracts + types only** (no reading `lib/**` implementations or existing `tests/**`).
2. Validators 09 and 10 each review the *other* author's suite (and may review both). For every test ID they record one of: `AGREE` | `REVISE` | `REJECT` with a one-line reason.
3. A test ID is **eligible for promotion** only if **both** validators mark `AGREE`, **or** one validator + the non-author of the suite mark `AGREE` (still ≥2 distinct agents).
4. Promoted files land as `tests/lib/fn-refine-blind-*.test.ts` with the dual-agreement doc cited in the header.
5. Disagreement goes to Steward (11); unresolved cases stay as proposals.

## Validation of each other's refine work

| Producer | First reviewer | Second reviewer |
|----------|----------------|-----------------|
| 01 Lister | 02 Expander | 11 Steward |
| 02 Expander | 09 Validator A | 10 Validator B |
| 03 Refactorer | 11 Steward | 12 UI Guardian (no UI leak) |
| 04 Definer | 11 Steward | 09 Validator A |
| 05 Dead-code | 11 Steward | 06 Redundancy (overlap check) |
| 06 Redundancy | 11 Steward | 10 Validator B |
| 07 / 08 Blind | 09 + 10 (dual agreement) | — |

## Safe edit band

- Prefer: `lib/expand`, `lib/pipeline` (pure), `lib/canvas` (except gesture UX), `lib/security`, `lib/storage`, `lib/sync`, `lib/telemetry`, `lib/api`, `lib/workspace`, `lib/assets`, `utils/`, `services/` internals.
- Avoid changing exported runtime shapes consumed by frozen UI without Steward sign-off.
- Node for gates: `/usr/local/bin/node` (Homebrew node 26 is currently broken on simdjson).

## Gate commands

```bash
/usr/local/bin/node ./node_modules/vitest/vitest.mjs run
./node_modules/.bin/tsc --noEmit
# UI fingerprint (must match 00-ui-baseline-sha256.txt):
find components pages styles public -type f \( -name '*.tsx' -o -name '*.ts' -o -name '*.css' -o -name '*.module.css' \) \
  ! -path 'pages/api/*' | sort | xargs shasum -a 256
```
