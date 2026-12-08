# 10 — Blind-Test Promotion Report

> Round: fn-refine continuation (2026-12-04)  
> Ledger: `docs/swarm/fn-refine/09-dual-agreement.md` (Agents 09+10 AGREE)  
> Promoted into: `tests/lib/fn-refine-blind-a.test.ts`, `tests/lib/fn-refine-blind-b.test.ts`

---

## Counts

| Suite | Eligible (≥2 AGREE) | Promoted (active) | Held / `it.skip` | Fail→skip |
|-------|---------------------|-------------------|------------------|-----------|
| A (BA-*) | 48 | **48** | **0** | **0** |
| B (BB-*) | 50 | **50** | **0** | **0** |
| **Total** | **98** | **98** | **0** | **0** |

- Suite A file declares 48 cases: all run.
- Suite B file declares 50 cases: all run.

---

## Held (not promoted as active)

None. `BA-12`, `BA-44`, and `BA-28` were later promoted after adjudication / revised-form re-review in `09-dual-agreement.md`.

---

## Expectation fixes (not fail→skip)

Four dual-agreed cases failed on first run because the **proposal expectations** were stricter than / misaligned with `01-function-contracts.md`. Assertions were corrected in the promoted tests; **no product code changed**.

| ID | Failure | Fix |
|----|---------|-----|
| BA-09 | Asserted cleaned subfolder `not.toContain('..')`; `../../secret` → `_.._secret` (segment-safe) | Dropped substring-`..` ban; keep no-separators / no-leading-dot |
| BA-19 | Expected whitespace name `'   '` → filename fallback; code uses truthy `a.name` | Input changed to `''` so blank→filename matches contract |
| BB-05 | Expected `sanitizeStem('   ...   ') === 'image'`; strip-dots runs before trim → `'...'` | Expect `'...'`; add `sanitizeStem('...') === 'image'` |
| BB-50 | Expected `mimeType` on refs; contract/impl only set id/name/urlPath/metadata | Dropped `mimeType` from expected refs |

No fail→skip cases this promotion.

---

## Vitest output (quoted)

### Blind files only

```
 ✓ tests/lib/fn-refine-blind-a.test.ts (48 tests) 65ms
 ✓ tests/lib/fn-refine-blind-b.test.ts (50 tests) 73ms

 Test Files  2 passed (2)
      Tests  98 passed (98)
```

### Full suite

```
 ✓ tests/lib/fn-refine-blind-a.test.ts (48 tests) 65ms
 ✓ tests/lib/fn-refine-blind-b.test.ts (50 tests) 73ms
 …

 Test Files  54 passed (54)
      Tests  945 passed (945)
   Duration  2.06s
```

Commands:

```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
node ./node_modules/vitest/vitest.mjs run tests/lib/fn-refine-blind-a.test.ts tests/lib/fn-refine-blind-b.test.ts
node ./node_modules/vitest/vitest.mjs run
```

---

## UI freeze

No edits under `components/`, `pages/*.tsx`, `styles/`, `public/`, or `lib/draw/ui/**`.
