# 06 — Redundancy consolidator report

> Round: fn-refine · Agent 06 · 2026-12-04  
> Inventory source: `01-function-inventory.md` §2.5

## What

Behavior-preserving consolidation of duplicated helpers called out in §2.5:

1. **Done** — `assetRefsOf` now calls `isSafeAssetKey` instead of an inline regex + `..` check.
2. **Done** — shared `readJsonSafe` extracted to `lib/storage/readJsonSafe.ts`; four workspace API routes import it.
3. **Deferred** — path-containment reuse between `resolveInside` and `local.isInside` (semantics differ).
4. **Deferred (documented plan)** — four filename sanitizers kept separate; future shared illegal-char strip only.

## Why

- Asset-key validation was duplicated verbatim between `lib/security/safePath.ts` and `lib/sync/bundle.ts`; one source of truth prevents future drift.
- Four identical `readJsonSafe` copies in `pages/api/workspace/*` were pure import-level duplication with no local behavior differences.
- Path guards and filename sanitizers look similar but enforce different contracts (root equality, max lengths, fallbacks, extension preservation) — merging them this round would risk silent behavior change.

## When

2026-12-04 (fn-refine continuation).

## Where

| Change | Path |
|--------|------|
| Use `isSafeAssetKey` | `lib/sync/bundle.ts` |
| New shared helper | `lib/storage/readJsonSafe.ts` |
| Import shared helper | `pages/api/workspace/load.ts` |
| Import shared helper | `pages/api/workspace/migrate-canvas.ts` |
| Import shared helper | `pages/api/workspace/paths.ts` |
| Import shared helper | `pages/api/workspace/pipelines.ts` |
| Equivalence + helper tests | `tests/lib/sync.test.ts`, `tests/lib/security.test.ts` |
| This report | `docs/swarm/fn-refine/06-redundancy-report.md` |

**Hard freeze respected** — no edits under `components/**`, `pages/**/*.tsx`, `styles/**`, `public/**`, `lib/draw/ui/**`.

## Who

Agent 06 — Redundancy consolidator (fn-refine swarm). Reviewers per roster: Steward (11), Validator B (10).

## How

### 1. Asset-key regex → `isSafeAssetKey` (HIGH VALUE / LOW RISK)

**Former inline check in `assetRefsOf`:**

```ts
!/^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/.test(file) || file.includes('..')
```

**Replacement:**

```ts
if (!isSafeAssetKey(file)) continue;
```

**Accept/reject proof:** `isSafeAssetKey` is:

```ts
typeof id === 'string' && !id.includes('\0') && SAFE_ASSET_KEY.test(id) && !id.includes('..')
```

with the same `SAFE_ASSET_KEY` regex. For `assetRefsOf`, `file` is always a `string` (from `url.slice(...)`). NUL bytes already fail the character class, so the explicit `\0` check does not change the accept set relative to the legacy inline predicate. Verified by:

- `tests/lib/security.test.ts` — table comparing `isSafeAssetKey` vs the legacy inline predicate (including `\0`).
- `tests/lib/sync.test.ts` — `assetRefsOf` accept/reject mirrors `isSafeAssetKey` for the same file names.

### 2. Shared `readJsonSafe`

Extracted identical try/read/`JSON.parse`/catch→`null` helper:

```ts
// lib/storage/readJsonSafe.ts
export async function readJsonSafe<T = unknown>(filePath: string): Promise<T | null>
```

Call sites switched to `@/lib/storage/readJsonSafe` only (no response-shape changes). `load.ts` dropped its unused `fs/promises` import. Unit coverage: missing / malformed / valid JSON → null / null / parsed.

### 3. Path-containment — DEFERRED

| | `resolveInside(base, ...parts)` | `isInside(root, target)` (local, private) |
|--|--|--|
| API | returns resolved path or throws | returns boolean |
| `target === root` | **allowed** | **rejected** (`relative === ''`) |
| Input shape | joins `parts` under `base` | assumes already-resolved paths |
| NUL | rejects `\0` in base/parts | no NUL check |

Not the same predicate. Do **not** replace one with the other without an intentional contract decision. Candidate for a later shared `isPathInside(root, target): boolean` that both could wrap — out of scope this round.

### 4. Filename sanitizers — future helper plan (NOT merged)

| Symbol | File | Fallback | Max | Notes |
|--------|------|----------|-----|-------|
| `sanitizeStem` | `lib/expand/geometry.ts` | `'image'` | 180 | illegal → `_`; collapse whitespace; strip leading `.` |
| `cleanSubfolder` | `lib/expand/paths.ts` | `'expanded'` | 80 | illegal → `_`; strip leading `.` |
| `safeFileName` | `lib/storage/oneDriveMirror.ts` | param/`'untitled'` | 180 | NFC; OneDrive-forbidden set; strip leading ` .~` and trailing `. ` |
| `safeFilename` | `lib/storage/local.ts` | `'file'+ext` | stem 120 / ext 12 | `basename`; illegal → `-`; **preserves extension** |

**Future plan (next round, if Steward agrees):** extract a tiny pure `stripIllegalFileChars(raw, illegalRe)` (or shared control-char + separator strip) that **only** replaces illegal characters. Each caller keeps its own: fallback string, max length, leading-dot/tilde policy, whitespace policy, and extension preservation. Do **not** unify into one `sanitizeFilename` until contracts are listed in tests per caller.

Optional tiny strip helper this round: **skipped** — no caller needed a new shared strip without also changing its own regex; prefer zero new abstractions for one call site.

## Result

- Redundancy removed where semantics were proven identical.
- Divergent helpers documented and left alone.
- Gates (quoted below) green for Agent 06 paths; full vitest suite green.

### Gate quotes

**vitest** (node@22 — roster `/usr/local/bin/node` is v20 and hits `ERR_REQUIRE_ESM` with vitest 4 / vite 7; same workaround as Agent 02 expander):

```text
$ PATH="/opt/homebrew/opt/node@22/bin:$PATH" /opt/homebrew/opt/node@22/bin/node ./node_modules/vitest/vitest.mjs run

 Test Files  52 passed (52)
      Tests  847 passed (847)
   Start at  22:36:58
   Duration  4.06s
```

**tsc** (same node@22; no errors in Agent 06 touch paths):

```text
$ PATH="/opt/homebrew/opt/node@22/bin:$PATH" /opt/homebrew/opt/node@22/bin/node ./node_modules/typescript/bin/tsc --noEmit
# total: 498 error TS (pre-existing repo baseline; ratchet not raised by this agent)
# grep Agent 06 paths (lib/sync/bundle|lib/storage/readJsonSafe|pages/api/workspace/{load,migrate-canvas,paths,pipelines}|tests/lib/{sync,security}):
No errors in Agent 06 paths
```

## Files changed

1. `lib/sync/bundle.ts`
2. `lib/storage/readJsonSafe.ts` *(new)*
3. `pages/api/workspace/load.ts`
4. `pages/api/workspace/migrate-canvas.ts`
5. `pages/api/workspace/paths.ts`
6. `pages/api/workspace/pipelines.ts`
7. `tests/lib/sync.test.ts`
8. `tests/lib/security.test.ts`
9. `docs/swarm/fn-refine/06-redundancy-report.md` *(new)*
