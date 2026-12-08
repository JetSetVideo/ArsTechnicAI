# 04 — Definitions Report (Agent 04 · Definer)

> Round: fn-refine continuation (2026-12-04)  
> Scope: type definitions & contracts only — **zero intentional runtime behavior change**  
> UI freeze: no edits under `components/**`, `pages/**/*.tsx`, `styles/**`, `public/**`, `lib/draw/ui/**`

## What

Tightened TypeScript contracts on active non-UI modules: replaced dangerous `any` with `unknown` + narrowing, added explicit return types / named interfaces on exported API & canvas/storage helpers, and filled thin JSDoc on public contracts called out in `01-function-contracts.md` (safePath, expand/geometry, sync/bundle).

## Why

Section 2.3 of `01-function-inventory.md` flagged opaque `any`, missing return annotations, and thin docs as the Definer band. Explicit types make blind tests and Steward review possible without reading implementations, and without changing what the UI receives.

## When

2026-12-04 (fn-refine Agent 04 pass), after Lister inventory/contracts and Expander guard work.

## Where

| Area | Files |
|------|--------|
| `any` → `unknown` + narrowing | `stores/toastStore.ts` (`parseAPIError`), `lib/auth/client.ts`, `lib/events/bus.ts`, `lib/modules/intelligence/asset-evolution.ts` (`EvolutionAsset`) |
| Explicit return types / interfaces | `lib/api/errors.ts`, `lib/api/response.ts`, `lib/api/pagination.ts`, `lib/api/handler.ts`, `lib/canvas/serialization.ts`, `lib/storage/reconcileRules.ts` |
| JSDoc contracts | `lib/security/safePath.ts`, `lib/expand/geometry.ts`, `lib/sync/bundle.ts` |
| Deliverable | `docs/swarm/fn-refine/04-definitions-report.md` |

**Not touched (by design):** `pages/api/**` handlers (type-only preference; no wholesale rewrites), UI freeze paths, Deno `lib/studio/**`.

## Who

Agent 04 — Definer. Reviewers per roster: Steward (11), Validator A (09).

## How

1. **`parseAPIError`**: `errorBody?: unknown`; narrow via plain-object guard; read nested `error.message` / top-level `message` only when strings; preserve status fallbacks (incl. non-object bodies such as raw strings used in tests).
2. **`lib/api/*`**: `void` return on response writers; `PaginatedResponse<T>`; `ApiSuccessBody` / `ApiPaginatedBody` / `ApiErrorBody` via `satisfies`; `createApiHandler` → `(req, res) => Promise<void>`; brief class contracts on error hierarchy.
3. **Serialization**: exported `SerializedCanvasItem`, `SerializedCanvasGraph`, `DeserializedCanvasItem`; `deserializeCanvasItem(raw: unknown)`.
4. **Reconcile**: exported `PlannedAdoptionItem`, `SessionGuard`; typed `planAdoption` / `createSessionGuard` returns.
5. **JSDoc**: NUL / root-base / length invariants on safePath; unknown-tolerance notes on geometry (`sizePreset`, `normalizePlacement`, `outputExtension`, …); SyncBundle opacity + `canonicalJson` / `isStoredState` / `assetRefsOf` contracts.
6. **Evolution module**: `EvolutionAsset` + `asEvolutionAssets` filter (`id: string` required) replaces `any[]` / `Map<string, any>`.

## Result

### Files changed (this agent)

- `stores/toastStore.ts`
- `lib/api/errors.ts`
- `lib/api/response.ts`
- `lib/api/pagination.ts`
- `lib/api/handler.ts`
- `lib/canvas/serialization.ts`
- `lib/storage/reconcileRules.ts`
- `lib/security/safePath.ts`
- `lib/expand/geometry.ts`
- `lib/sync/bundle.ts`
- `lib/auth/client.ts`
- `lib/events/bus.ts`
- `lib/modules/intelligence/asset-evolution.ts`
- `docs/swarm/fn-refine/04-definitions-report.md`

### Gates (quoted)

**Vitest**

```text
Command: PATH="/opt/homebrew/opt/node@22/bin:$PATH" npx vitest run

 Test Files  52 passed (52)
      Tests  847 passed (847)
   Start at  22:37:28
   Duration  3.00s (transform 5.26s, setup 1.04s, import 7.94s, tests 5.42s, environment 6ms)
```

**TypeScript**

```text
Command: PATH="/opt/homebrew/opt/node@22/bin:$PATH" ./node_modules/.bin/tsc --noEmit
error TS count: 492

Touched-file filter (stores/toastStore|lib/api/*|serialization|reconcileRules|safePath|geometry|bundle|auth/client|events/bus|asset-evolution):
NO ERRORS IN TOUCHED FILES
```

(Note: roster’s `/usr/local/bin/node ./node_modules/vitest/vitest.mjs run` hits `ERR_REQUIRE_ESM` against the Deno-nested vite install on this machine; expander’s `node@22` + `npx vitest run` is the working gate. Homebrew node 26 `tsc` shim is broken on simdjson — gates run under node@22.)

### UI freeze

No edits under frozen UI paths in this pass.
