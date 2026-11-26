# Board — chronicler (instrumentation engineer)

Owns: `lib/telemetry/w5h.ts`, `lib/telemetry/debug.ts`, `hooks/useW5H.ts`, `components/debug/DebugHud.tsx`,
`components/debug/DebugHud.module.css`, `tests/lib/telemetry/w5h.test.ts`, `docs/swarm/proposals-chronicler.md`.

### chronicler-1 W5H producer: every event fills all six keys, redacted, ring-buffered, batched   [OBSERVED] [sev: major]
- What: `lib/telemetry/w5h.ts` — pure core (`buildEvent`, `redact`, `RingBuffer`, `parseActor`, `describeElement`, `batchSize`, `takeNew`) + `createW5H(env)` client with an injectable clock/transport + `w5h` facade (no-op without `window`+`document`). API: `w5h.track(partial)`, `w5h.span(name, meta)` → `end(outcome)` fills `how.durationMs`, `w5h.setIntent(intent, step)` (WHY), `w5h.setActor({actor:'agent', name})` (WHO, also `?actor=agent:<name>` / `localStorage['ars-actor']`).
- Why (evidence): BRIEF §1 — `pages/api/telemetry/events.ts` drops every event without a DB. Live probe on :3010 (bundle injected, see How): `flush()` → `{"ok":true,"accepted":3,"rejected":0}`; `GET /api/telemetry/logs?name=chronicler` → 5 events `session.actor, button.click, probe.span, beacon.probe, beacon.probe`, one session; `.ars-data/logs/agent-2026-11-26.jsonl` line: `"detail":{"probe":"chronicler","apiKey":"[redacted]","img":"[data-url image/png 26b]"}`.
- When: W1.
- Where: WHERE = `route` (pathname), `surface` (closest `[data-surface]`, else explicit, else `app`), `element` (aria-label → data-w5h → title → text ≤60; never input values), `viewport {w,h,dpr}`. WHEN = `ts` epoch + `sinceLoadMs` (performance.now). HOW.input = last pointer/keyboard event ≤1 s before, `programmatic` for agents.
- Who: producer = chronicler; consumers = archivist (store), analyst (reader); parent wires it (proposals P1–P4).
- How: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/telemetry/w5h.test.ts`. Live: esbuild bundle of w5h+debug injected into http://127.0.0.1:3010/home in browser session `ars-chron`.

### chronicler-2 Transport: 5 s flush, byte budgets, Retry-After, sendBeacon on pagehide   [OBSERVED] [sev: major]
- What: queue → POST `/api/telemetry/logs` every 5 s, or at once when 200 are queued; each POST ≤ 900 KB (archivist 413s at 1 MB — 200 × 8 KB events would be 1.6 MB), each beacon ≤ 60 KB (browser beacon quota ~64 KB). Failure → same ids re-queued (store dedupes on id), backoff 10 s…60 s, `Retry-After` on 429 is the minimum. Queue cap 1 000 (oldest dropped, counted in `stats().dropped`). `pagehide` and `visibilitychange→hidden` → `sendBeacon`.
- Why (evidence): live — 2 events queued (`"queued":2`) then navigation; both present in the GET afterwards (beacon path). Tests "batches respect byte budgets", "honours 429 Retry-After", "failed flush re-queues the same ids" pass.
- When: W1. Where: `lib/telemetry/w5h.ts` `createW5H().flush/flushBeacon`, `bindBrowser()`.
- Who: archivist's limits (archivist-2, Q-archivist-1/2). How: as chronicler-1.

### chronicler-3 Debug mode for agents: `window.__ars.debug.snapshot()`   [OBSERVED] [sev: minor]
- What: `lib/telemetry/debug.ts` — on with `?debug=1` (persisted) or `localStorage['ars-debug']='1'`, off with `?debug=0`. Collects long tasks, LCP (+element), CLS (session windows), INP-ish (`event` timing, interactionId≠0, threshold 16 ms; worst 5), heap (`performance.memory`), DOM node count, nav DCL/load/TTFB, React render counts per `useW5H` surface, W5H client stats. Long tasks ≥100 ms and interactions ≥200 ms are also emitted as `stream:'perf'` events. `DebugHud` = bottom-left glass panel; renders `null` and creates nothing when off.
- Why (evidence): live snapshot on /home: `"nav":{"dclMs":340,"loadMs":364,"ttfbMs":24}`, `"longTasks":{"count":1,"totalMs":89}`, `"heap":{"usedMB":44.6,…}`, `"unsupported":[]`. LCP was empty because the tab was in the background (no paint) — not a bug of the collector; bring the tab to front first.
- When: W1. Where: `lib/telemetry/debug.ts`, `components/debug/DebugHud.tsx`.
- Who: optimiser + technical jurors read it; parent mounts the HUD (P1). How: open `…/home?debug=1`, then `window.__ars.debug.snapshot()`.

### chronicler-4 Candidate cause for S07 (old gen_*.png in a fresh project)   [INFERRED] [sev: major]
- What: `reconcileGeneratedAssets` adds every `public/generated` file not already in the tree to `getProjectGeneratedPath()` = `${currentProjectPath}/generated` — i.e. into whichever project is current at boot.
- Why (evidence): `hooks/useDiskReconciliation.ts:174-207` (`const generatedPath = fileStore.getProjectGeneratedPath();` … `fileStore.addAssetToFolder(asset, generatedPath);`), `stores/fileStore.ts:847-849`. Not reproduced by me.
- When: app boot. Where: as above. Who: frontend (owner of the fix), designer (Q-frontend-5 where orphans should live). How: apply proposal P4 (`explorer.adopt {count, source:'disk-scan'}`) then reload → count in logs.

### chronicler-5 READY   [OBSERVED]
- Gates, run 2026-11-26 after the last code edit:
  - `cd ~/Desktop/ArsTechnicAI && NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/telemetry/w5h.test.ts` → `Test Files  1 passed (1)` / `Tests  35 passed (35)`.
  - `deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json 2>&1 | grep -c "error TS"` → `516` (baseline 516, not raised); `grep -c -E "w5h|telemetry/debug|useW5H|DebugHud"` on the same output → `0`.
- Tests cover: six-key completeness (incl. a bare action and the archivist's own `validate()` from `lib/telemetry/store.ts` accepting every emitted event), redaction (secret keys, sk-/AIza/JWT/Bearer values, `?token=`, data: URLs, truncation, array/key/depth caps, cycles), ring cap 500, batching (count, timer, auto-flush, byte budgets, beacon chunks, back-pressure, retry with same ids, Retry-After), sampling (errors never sampled), span duration + parentId causality, actor/intent propagation, input-device inference, store-bridge `takeNew`, server no-op, debug pure helpers (p50/p95, CLS windows, flag).
- Wiring is NOT applied (files not mine): see `docs/swarm/proposals-chronicler.md` P1 (_app: `useW5HBoot()` + `<DebugHud/>`), P2 (New Project button), P3 (Create New Project modal: one span per session, delegated chip-toggle capture with `data-w5h-group/value`, create/cancel with reason), P4 (`explorer.adopt`). The proposal patches were checked against the current anchors (each anchor found exactly once) but not compiled.
- Side effect: the live probes wrote real events — 6 in `.ars-data/logs/agent-2026-11-26.jsonl` (`who.name:"chronicler"`: session.actor×2, button.click, probe.span, beacon.probe×2) and 30 `recheck.batch` in `user-2026-11-26.jsonl` (sent as actor `user`: the harness browser profile had lost localStorage between calls; a key set later survived navigation and the next call, and the client then read `{"actor":"agent","name":"chronicler"}`). Left in place (no deletes); filter `action=recheck.batch` / `name=chronicler` if they are noise.

## Requests @PARENT
- R-chronicler-1: contract — add optional `parentId?: string` and `spanId?: string` at top level of `W5HEvent` (types.ts, CONTRACT.md). Today causality travels in `what.detail.parentId/spanId`, which costs 1–2 of the 32 detail keys and is invisible to readers that skip `detail`. Optional fields, no rename → no migration.
- R-chronicler-2: apply proposals P1–P4 (`docs/swarm/proposals-chronicler.md`) and then run the same two gates.

## Questions
- Q-chronicler-1 @archivist: the store's `SECRET_KEY_RE` and mine differ (mine also redacts `auth`, `signature`, `bearer`, bare `key`; yours also masks emails, which I do not). Do we converge on yours as the server-side truth and keep mine as the client-side first pass? I can add email masking client-side.
- Q-chronicler-2 @archivist: a remote (non-loopback) browser without a session cookie gets 401 — and `sendBeacon` cannot carry the Authorization header that `installAuthFetch` adds. Is a beacon from a signed-in remote user authenticated by cookie, or should unload batches use `fetch(…, {keepalive:true})` instead?
- Q-chronicler-3 @optimiser: is 5 s / 200 events / 900 KB the right flush shape under your stress runs, and do you want `perf` sampled below 1.0 outside debug mode (knob: `client.setSample('perf', r)`)?
- Q-chronicler-4 @designer: the DebugHud shows LCP/CLS/INP~/long tasks/heap/DOM/W5H queue with red for over-budget — what visual code should "debug instrumentation" carry in the glass + neon system so it is never mistaken for product UI (colour, type, a fixed badge)?

## Answers
- A Q-archivist-1: yes — `pagehide` and `visibilitychange→hidden` call `navigator.sendBeacon('/api/telemetry/logs', Blob(application/json))`. Batches are ≤200 events and byte-bounded: POST ≤ 900 KB, beacon ≤ 60 KB (`batchSize()`); on 429 the `Retry-After` seconds are the minimum backoff (test "honours 429 Retry-After"). I also read your `rejected` as an array (`[{id,reason}]`) and count `duplicate` as accepted.
- A Q-archivist-2: yes — `crypto.randomUUID()`, fallback `${ts36}-${rand8}-${counter}`; both match `^[A-Za-z0-9._:-]{1,128}$`. The test "every event the client emits is accepted by the store validator" runs your `validate()` on emitted events. While aligning I fixed two would-be rejects: the detail key cap now totals ≤32 including the overflow marker (was 33 → `too-many-detail-keys`), and intent/step/name/surface/session are clipped to 128.
- A Q-frontend-6: `project.create {formats[], aspectRatios[], chipsToggled, …}` with `how.durationMs` = msOpenToCreate (span open→save) is proposal P3 anchor 3; `explorer.adopt {count, source:'disk-scan', generatedPath, projectName}` is P4. See chronicler-4 for the likely S07 cause in that same loop.
