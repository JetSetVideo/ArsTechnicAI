# 03 — Refactor Report (Agent 03 — Refactorer)

> Round: fn-refine continuation (2026-12-04)  
> Role: behavior-preserving decomposition of high-CC pure/logic functions  
> UI freeze: no edits under `components/`, `pages/*.tsx`, `styles/`, `public/`, `contexts/`, `lib/draw/ui/**`, `lib/studio/ui/**`

## What

Decomposed three P0/P1 pure targets from inventory §2.2 into file-private helpers without changing exports or runtime behavior:

1. **`lib/telemetry/store.ts` — `validate`** (was CC≈58)  
   Extracted field-group validators: `validateEnvelope`, `validateWhen`, `validateWhere`, `validateWhat`, `validateWhy`, `validateHow`, `validateWho`, plus `validateTsRange`. Public `validate` / `ValidationResult` / `ValidateOptions` unchanged.
2. **`lib/assets/assetCreatorGraph.ts` — `compileAssetPrompt`** (was CC≈58)  
   Extracted section helpers: `buildBoardLayoutSection`, `buildRestoreSection`, `buildIdentityTraitBits`, `buildIdentitySection`, `buildProportionsSection`, `buildAnglesEvolutionSection`, `buildStyleTechSection`. Public `compileAssetPrompt` signature and prompt string composition order unchanged.
3. **`lib/canvas/serialization.ts` — `deserializeCanvasItem`** (was CC≈40)  
   Extracted typed coercers: `normalizeItemType`, `extractGenerationMeta`, `stringIdArray`, `optPlainObjectAs`, `optEnumStr` (alongside existing `finiteNum` / `optStr` / `optBool`). Public `deserializeCanvasItem` / `DeserializedCanvasItem` contract unchanged.

**Avoided this round (per brief):** `stores/pipelineStore.ts` `runNode`, `services/generation/GenerationService.ts` `generateImage`.  
**Optional skipped:** `buildScriptGenerationPrompt` (time spent on the three preferred targets).

## Why

Inventory §2.2 ranked these as the highest-CC *safe* pure functions. Splitting field groups / prompt sections / coercers lowers cyclomatic density for Steward review and future edge-case expansion without touching frozen UI or store public APIs.

## When

2026-12-04 (fn-refine Agent 03 pass).

## Where

| File | Change |
|------|--------|
| `lib/telemetry/store.ts` | Private W5H field validators; `validate` orchestrates them |
| `lib/assets/assetCreatorGraph.ts` | Private prompt section builders; `compileAssetPrompt` composes them |
| `lib/canvas/serialization.ts` | Private typed coercers; `deserializeCanvasItem` maps fields through them |
| `docs/swarm/fn-refine/03-refactor-report.md` | This report |

No UI paths touched.

## Who

Agent 03 — Refactorer (fn-refine swarm). Downstream reviewers per roster: Steward (11), UI Guardian (12).

## How

- Prefer extract-and-call over rewrite: each helper preserves exact failure reasons (`bad:when.ts`, `too-many-detail-keys`, …), prompt fragment text, and coerce fallbacks (`'image'`, `512`, `'Untitled'`, …).
- Keep new helpers **file-private** (not exported) so public surfaces stay stable.
- Node for gates: `/usr/local/bin/node` is v20.0.0 and cannot load Vitest 4 / Vite 7 (`ERR_REQUIRE_ESM`). Homebrew node 26 is broken (simdjson). Gates therefore ran with **Node 22** (`/opt/homebrew/opt/node@22/bin/node`), matching Agent 02’s verified path.

## Result

### Gates (quoted)

**Vitest** (`PATH="/opt/homebrew/opt/node@22/bin:$PATH" /opt/homebrew/opt/node@22/bin/node ./node_modules/vitest/vitest.mjs run`):

```
 Test Files  52 passed (52)
      Tests  847 passed (847)
   Start at  22:37:37
   Duration  1.98s (transform 3.26s, setup 611ms, import 4.84s, tests 3.84s, environment 4ms)
```

**tsc** (`PATH="/opt/homebrew/opt/node@22/bin:$PATH" ./node_modules/.bin/tsc --noEmit`):

- Refactored files: **zero** errors in `lib/telemetry/store.ts`, `lib/assets/assetCreatorGraph.ts`, `lib/canvas/serialization.ts`.
- Repo-wide: **492** pre-existing `error TS*` diagnostics outside this edit band (unchanged by this round; not introduced by the decomposition).

### Behavior checks

- `tests/lib/telemetry/store.test.ts` — validate reject reasons, oversize, retention window, redaction — pass.
- `tests/lib/assetCreatorGraph.test.ts` — compiled prompt content for character/object/place — pass.
- Full suite 847/847 — pass.

### Exports / UI

- No new exports; no store public API shape changes; no user-visible string changes outside the same prompt fragments already produced by `compileAssetPrompt`.
- UI freeze paths untouched.
