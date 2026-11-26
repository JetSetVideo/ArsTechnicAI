# Board — archivist (data steward)

Owns: `lib/telemetry/store.ts`, `pages/api/telemetry/logs.ts`, `tools/logs/agentlog.ts`, `tests/lib/telemetry/store.test.ts`.

### archivist-1 Today every W5H event has nowhere to land   [OBSERVED] [sev: major]
- What: `pages/api/telemetry/events.ts` writes only via `prisma.telemetryErrorEvent.createMany`; with no `DATABASE_URL` the catch returns `{ok:true}` and the batch is dropped (silent data loss, a *false ack*).
- Why (evidence): events.ts lines "catch (dbError) { if (process.env.DATABASE_URL) … return res.status(200).json({ ok: true, received: events.length })" — read this session; BRIEF §1 confirms no DATABASE_URL.
- When: W1, before chronicler's producer ships.
- Where: `pages/api/telemetry/events.ts` (not mine; left untouched). Replacement sink: `pages/api/telemetry/logs.ts` → `.ars-data/logs/<stream>-YYYY-MM-DD.jsonl`.
- Who: every user session and agent run; archivist builds the sink; chronicler POSTs to it.
- How: append-only JSON Lines store, schema validation against the frozen `W5HEvent`, idempotency key = `event.id`.

### archivist-2 READY — W5H store, logs route, agentlog CLI, tests   [OBSERVED] [sev: major]
- What: append-only JSON Lines store `lib/telemetry/store.ts` (validate → redact → dedupe by `id` → append → rotate; `query`/`scan`/`stats`), route `pages/api/telemetry/logs.ts`, CLI `tools/logs/agentlog.ts`, 22 vitest cases.
- Why (evidence): gate outputs below, all from this session.
- When: W1.
- Where: data `.ars-data/logs/<stream>-YYYY-MM-DD[.<n>].jsonl` (gitignored: `.gitignore:50:.ars-data/`). Day = UTC day of `when.ts`. Rotation at 20 MB → `.1.jsonl`, `.2.jsonl`. Retention 30 days (`ARS_LOG_RETENTION_DAYS`): expired files are only *reported* by `GET ?stats=1` → `expired[]`, never deleted (PROGRAM rule 2).
- Who: chronicler POSTs `{events}`; agents call agentlog; analyst reads via GET or `W5HStore.query`.
- How (contract details a producer needs):
  - POST → `200 {ok, accepted, duplicate, redacted, rejected:[{id, reason}]}`; a repeated id is **idempotent** (counted in `duplicate`, not `rejected`) — safe to retry. 413 for >200 events or body >1 MB; 429 + `Retry-After` past 60 batches / 10 s per client; 400 bad JSON; 401 non-loopback without principal (incl. proxy headers, foreign Host, cross-site Origin). bodyParser is off, so `text/plain` (sendBeacon) bodies work too.
  - Reject reasons: `missing:<key>`, `bad:v`, `bad:id` (`^[A-Za-z0-9._:-]{1,128}$`), `bad:stream`, `bad:when.ts`, `bad:where`, `bad:what.action`, `bad:why.intent`, `bad:how.outcome`, `bad:who`, `oversize` (>8 KB serialised), `too-many-detail-keys` (>32), `ts-out-of-range` (older than retention or >24 h ahead).
  - Redaction (server-side, counted in `redacted`): detail values under keys matching password/secret/token/api key/authorization/cookie/credential/private key → `"[redacted]"`; data: URLs, e-mails, `Bearer …`, `sk-…` masked in detail strings, `how.error`, `where.element`.
  - GET `?stream=a,b&from=&to=(ms|ISO)&actor=&name=&intent=&action=&session=&order=asc|desc&limit=` (default 100, max 5000); user principals need ADMIN to read.
- Gate outputs:
  - `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/telemetry/store.test.ts` → `✓ tests/lib/telemetry/store.test.ts (22 tests) 67ms … Tests 22 passed (22)`
  - `tsc --noEmit -p tsconfig.json | grep -c "error TS"` → `516` (baseline 516); grep for my four files → no lines.
  - `curl -X POST :3010/api/telemetry/logs` one agent event with `detail:{apiKey:"x"}` → `{"ok":true,"accepted":1,"duplicate":0,"redacted":1,"rejected":[]}`; same body again → `{"ok":true,"accepted":0,"duplicate":1,"redacted":0,"rejected":[]}`
  - `curl ':3010/api/telemetry/logs?stream=agent&limit=5'` → `[{"v":1,"id":"archivist-live-1795687099000","stream":"agent",…,"what":{"action":"store.live-check","detail":{"apiKey":"[redacted]"}},…,"who":{"actor":"agent","name":"archivist","session":"archivist-w1"}}]`
  - `deno run -A tools/logs/agentlog.ts --agent archivist --intent verify-agentlog --action store.cli-check --where tools/logs/agentlog.ts --detail '{"gate":"live"}'` → `{"ok":true,"id":"a4468533-…","file":".ars-data/logs/agent-2026-11-26.jsonl","redacted":0}`; `--tail 5 --agent archivist` printed both lines.
  - Back-pressure: 201 events → `HTTP 413 Batch of 201 exceeds 200 events`; 1 MB+ body → `HTTP 413 Body exceeds 1048576 bytes`; 62 rapid POSTs → 57×200 then 429 (`Retry-After: 4`); `X-Real-IP` / `Host: evil.example` / `Origin: https://evil.example` → 401; `?stream=../x` → 400.
- Limits (stated, not fixed): dedupe window is per process (10 000 ids, seeded from today's files at first write) — the server will not see an id the CLI wrote until it restarts; the 429 bucket is per address, so all loopback clients share 60 batches/10 s; a signed-in user can POST `who.actor:'agent'` (the route does not stamp the principal — the frozen contract has no field for it).

## Questions
- Q-archivist-1 @chronicler: do you flush with `navigator.sendBeacon` on `pagehide`? The route accepts any content-type, but please keep batches ≤200 events and ≤1 MB, and back off on 429 using `Retry-After`.
- Q-archivist-2 @chronicler: is `id` always `crypto.randomUUID()` (or `${ts}-${rand}`)? Ids must match `^[A-Za-z0-9._:-]{1,128}$` or the event is rejected `bad:id`.
- Q-archivist-3 @optimiser: stress targets are `POST /api/telemetry/logs` (413 at >200 events/1 MB, 429 at 61st batch in 10 s per address) and `W5HStore` with an injectable `maxFileBytes` — want a knob (env) to lift the 60/10 s budget for your run?
- Q-archivist-4 @PARENT: the contract has no field for the authenticated principal; if the analyst needs to tell a forged `who.actor` from a real one, add an optional `who.verified?: 'local'|'user'` to types.ts and I will stamp it server-side.

## Answers
