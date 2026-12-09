# W10 judge — `critic` (adversarial QA, money + data safety)

HEAD 3564ba6 (W10 build). Server :3010. Own Playwright context (sandbox "W10 judge critic sandbox",
proj-26c973a7…), every `/api/pipeline/generate` call fulfilled with a fake 1×1 PNG by `ctx.route` (never forwarded;
a key mismatch got a 418), `/api/(nb3/|expand/|draw/edit|generate$)` → 418. Calls counted with an init-script
`window.fetch` wrapper. **No paid call was made.** API probes: curl on :3010 (loopback = owner). Source not edited.
Scripts: `~/.hermes/cache/scratch/critic/s*.body.js` (+ `prelude.js`, `build.py`). Screenshots `J/critic-NN-*.png`.

## Checks

| # | Check | Verdict | Exact repro / evidence |
|---|---|---|---|
| 1 | Run pipeline, ONE Generate over its limit | PASS | 3 pics × 6 = 18 runs ≈ $1.22 with limit $1 → `runAll` → **0** generate calls; the card says "Not run: … over your $1.00 limit … nothing was sent or spent" (s2) |
| 2 | Run pipeline, SEVERAL Generates each under the limit | **FAIL** | 2 Generates, each 3 × 1 × 4 = 12 runs ≈ $0.81 (default limit $1) → toolbar Run pipeline → **24 generate calls ≈ $1.63, no confirm, no total price anywhere** (critic-03/04) |
| 3 | Panel Run all above the limit → confirm | PASS (with defect) | limit $0.05 → Run all opens "Spend ≈ $0.20 on 3 runs?"; double-click on Run all = 0 calls. But **focus lands on "Spend"**: one Enter after the dialog appears = 3 calls (critic-05) |
| 4 | Run first item | PASS | price on button ("Run first item · ≈ $0.07"); double-click = 1 call (approval is one-use) |
| 5 | Keyboard on Run all | PASS (narrow) | focus Run all, Enter, Enter (fast) = 0 calls; a slower second Enter hits the focused Spend (see #3) |
| 6 | Concurrent run (panel Run all, then toolbar Run pipeline while it runs) | **FAIL** | 2 pics × 2 bg = 4 runs: panel Run all, 150 ms later toolbar Run pipeline (enabled) → **12 generate calls / 12 files** for a 4-run batch (critic-07). `runNode` has no "already running" guard; the second call needs no approval because the batch is under the limit |
| 7 | Retry after an error | WARN | bg = white \| FAILME (fake 500): run 1 = 6 calls, 3 saved, card "3 of 6 saved…". Run all again = **6 calls again** (the 3 good ones are paid twice); no "retry failed only" |
| 8 | Paid call, then save refused | **FAIL** | Save to "Another folder…" = `shop` (relative) → 3 generate calls, 3 × save 400 "Use a full path", 0 files. Same with `/etc/critic` ("System folders are off limits"). The plan only checks "folder not empty", the runner does not stop on a save error → **every run of the batch is paid, nothing is kept** |
| 9 | Wheel / workflow insert then run | PASS | spawn/insert never runs; starters' Generate keeps `confirmAbove` 1; inserted Generate obeys the same runner guard (#1/#2 apply) |
| 10 | Generate name template `../`, absolute, weird tokens | PASS | stems `../../../critic_trav` → `critic_trav.txt`, `/tmp/critic_abs` → `tmp_critic_abs.txt`, `...` → `image.txt`, `format: "../x"`/`html` → `.txt`/`.webp`. All inside public/generated |
| 11 | save-output folder rules (owner) | PASS (1 WARN) | `/etc` 403-style 400, `same` + originPath `/etc/passwd` refused, sub-folder `../../../etc` → `_.._.._etc` (one segment), `url=/generated/..%2F..%2Fpackage.json` → "Not a library picture", `kind:"exe"` 400. WARN: `~/Library/Caches/x` and `/private/tmp/x` accepted (blocklist only matches root `/library/`) — owner-only, `wx` never overwrites |
| 12 | save-output non-owner | PASS (code) | `saveTo:'folder'` → 403, `same/subfolder` downgraded to library (pages/api/pipeline/save-output.ts:28-31). Cross-site `Origin`/`Sec-Fetch-Site` → 401 (requestAuth isTrustedLoopback) |
| 13 | save-output never overwrites | PASS | every clash in the walk became `_2…_6` (e.g. `…_generate_1_6.webp`) |
| 14 | /api/import/file hostile files | PASS (2 WARN) | `.svg` with script → 415, `.html` → 415, `x.txt.html` → 415, zero-byte → 400, no ext → 415, 60 MB `.txt` → 413 (declared and chunked), name `../../../pwn.txt` → `imp-<sha>-pwn.txt`. Served with `nosniff` + correct types. WARN: no content check (HTML bytes accepted as `.mp4`/`.glb`/`.gltf`/`.md`); WARN: PDF Flate bomb (see D5) |
| 15 | /api/workflows ids + validation | PASS (1 WARN) | `..%2F..%2Fpackage` / `..%2F..%2F.env.local` → 400, bad id POST 400, dup 409, NaN coords 400, empty name 400, malformed JSON 400, long name clipped to 80. WARN: unknown `moduleId`, dangling links, arbitrary extra keys (`evil`, `__proto__`), any `params` (`confirmAbove: 99999`) are stored verbatim; inserting that workflow from the picker silently adds **0 cards, no message** (critic-11) |
| 16 | retypeNode undo/redo | PASS | Generate.out→Sketch.under wired; mode image→text: toast "1 link removed", edges 3→2; undo → mode image, 3 edges; redo → text, 2; undo → image, 3 |
| 17 | Old projects with the 6 legacy import nodes | PASS (1 WARN) | all 6 render "Import · picture / pictures / video / audio / document / 3D model", survive reload. WARN: Run pipeline gives the EMPTY video/audio/script/3D ones a junk text version ("Import Video spec · Trim in (s): 0", "Import Script spec · Format: fountain") with status done — and that text flows downstream (once; not repeated when params are unchanged) |
| 18 | Authoring nodes never create versions | PASS | Run pipeline: Prompt v1 (its own) → v1, Sketch v0 → v0, Annotate v0 → v0, all idle; new `import` idle, no version |
| 19 | Reload persistence of the 5 new nodes | PASS | import(picture + 1 version), prompt(text/negative/lists version), sketch(role ink), annotate, generate(nameTemplate) + 3 wires: reload → params, titles, version counts identical, 3/3 edges (critic-09) |

## Ranked defects

| Rank | Sev | Defect | Repro | Fix suggestion (file) |
|---|---|---|---|---|
| D1 | **High** (money) | A save folder the server refuses is only discovered AFTER paying, and the batch keeps going: every run is paid, 0 files kept | Generate → Save to "Another folder…" = `shop` (or `/etc/x`, or any non-owner session) → Run all: N generate calls, N × save 400/403, card error "Run 1 … Use a full path" | Validate the folder before the first call: add a blocker in `generatePlan` for non-absolute / system paths (reuse `cleanUserPath`/`isSystemPath` rules client-side, or a `dryRun` POST to save-output) and make the runner `break` on the first save error (lib/pipeline/runners/generate.ts:189-214; lib/pipeline/generatePlan.ts:413) |
| D2 | **High** (money) | The spend limit is per Generate node; Run pipeline has no total price and no confirm | 2 Generates × 12 runs ≈ $0.81 each → Run pipeline → 24 calls ≈ $1.63 with the default $1 limit, no dialog | Price the whole run in `runAll` (sum every Generate plan + other paid nodes), show it on the toolbar button, confirm above a project-wide limit before starting (stores/pipelineStore.ts:2320 `runAll`, components/workshop/flow/CanvasToolbar.tsx:184) |
| D3 | **High** (money) | No re-entrancy guard: the same Generate can run twice at once | Panel Run all (4 runs) then toolbar Run pipeline while it runs → 12 calls / 12 files | In `runNode`, return early when `runningNodeIds.includes(id)`; disable the toolbar Run while any node runs (stores/pipelineStore.ts:1896) |
| D4 | Medium (money) | Confirm dialog focuses the **Spend** button: one Enter spends | Limit $0.05 → Run all → dialog with focus ring on "Spend ≈ $0.20" → Enter = 3 calls | Focus Cancel (or the dialog) by default; require an explicit click/Tab for Spend (components/workshop/nodePanels/GeneratePanel.tsx:113-114, 332) |
| D5 | Medium (stability) | PDF import inflates Flate streams with no output cap, synchronously | A 261 KB PDF with one 256 MB Flate stream → 282 ms, RSS 751 MB in `extractPdfText`; a 512 MB stream throws "Cannot create a string longer than 0x1fffffe8" (uncaught in the route → 500); a 50 MB upload of such streams can OOM the dev server (measured in Deno, not against :3010) | `zlib.inflateSync(data, { maxOutputLength: 8 MB })` + a total decoded budget, wrap `documentText` in try/catch → `unread` (lib/import/pdfText.ts:47-48, pages/api/import/file.ts:212) |
| D6 | Medium (function) | Generate reads a Prompt only from its VERSION text; starters put the text in `params.text` → "Prompts: “Prompt” is wired but empty" | Prompt with text only in params (what "Fix a character in panels" and "Shop pack" compile to: `variants: []`) wired to Generate → blocker, Run all disabled, though the Prompt card shows the text | Use `promptPayload(source, variant)` in `payloadOf` for prompt sources (lib/pipeline/generatePlan.ts:250-260), as `listsOf` already falls back to params |
| D7 | Medium (trust) | Card note shows a stale error/price after inputs change | After an error, changing the batch from 18 runs ≈ $1.22 to 12 runs ≈ $0.81 still shows "Not run: 3 × 1 × 6 = 18 runs ≈ $1.22…"; after giving the Prompt a version the card still said "wired but empty" (critic-03) | Show the live plan line and put the last error under it, or clear `error` when the plan inputs/params change (GeneratePanel.tsx `GenerateCardNote`, ~l.370-381) |
| D8 | Low (money) | Retry re-runs (and re-pays) the items that already succeeded | white \| FAILME → 3 of 6 saved → Run all again = 6 calls | Offer "Retry the N failed" (keep the failed item numbers on the node) (runners/generate.ts) |
| D9 | Low (data) | Legacy video/audio/script/3D import cards create a junk "… spec" text version on Run pipeline when empty, and that text flows downstream | Old project, empty "Import · document", Run pipeline → version "Import Script spec / Format: fountain" | Early-return for all `LEGACY_IMPORT_KIND` types in runNode's generic branch (stores/pipelineStore.ts generic manual branch) |
| D10 | Low (validation) | /api/workflows stores unknown card types, dangling links, arbitrary keys and params verbatim; inserting such a workflow silently does nothing | POST `{"id":"wf-x","name":"x","blueprint":{"nodes":[{"id":"n","moduleId":"nope","x":0,"y":0,"params":{"confirmAbove":99999}}],"connections":[{"from":"n","to":"ghost"}],"evil":"x"}}` → 201; picker insert → 0 cards, no toast | `validateWorkflow`: whitelist blueprint keys, refuse unknown `moduleId` and links to missing ids, cap param sizes; toast when an insert adds 0 cards (lib/pipeline/customWorkflow.ts:303-337, stores/customWorkflowStore.ts:129) |
| D11 | Low (data) | Import accepts any bytes under a known extension (HTML as `.mp4`/`.glb`/`.gltf`) | curl `x-ars-name: x.mp4` with HTML body → 200 | Magic-byte sniff per kind (ftyp/RIFF/glTF/%PDF) before keeping the file (pages/api/import/file.ts) — `nosniff` already prevents execution |
| D12 | Low (owner only) | "Another folder" accepts `~/Library/...` and `/private/tmp` (blocklist only matches root `/library/`) | save-output `folder: "~/Library/Caches/x"` → written | Add `<home>/library/` and dot-folders (`~/.ssh`, `~/.config`) to the blocklist (lib/expand/paths.ts BLOCKED_PREFIXES) |
| D13 | Low (data) | A body `projectId` that fails `cleanProjectId` silently drops the owner (the `x-ars-project` header is ignored) → unowned library file | save-output body `projectId:"../../evil"` + header → file without sidecar | Fall back to the header when the body id is invalid (pages/api/pipeline/save-output.ts:32-33) |

## Not tested / limits
- Real Gemini billing (by design). Price numbers are the app's own estimates.
- Non-owner session over LAN (needs auth/DB); covered by reading the handler + curl with a cross-site Origin (401).
- Flate bomb measured in a separate Deno process, not against :3010 (to avoid crashing the shared server).

## Cleanup
Deleted: 125 files in public/generated (every walk output + sidecar owned by proj-26c973a7… or `critic-proj`, the curl
files `critic_*`, `image.txt`, `tmp_critic_abs.txt`, `critic.owner.json`, `imp-f789279c7dc0001d-*`), the sandbox
draft + held-pictures record, `.ars-data/workflows/wf-critic-1.json` (folder removed, `GET /api/workflows` → []),
`/private/tmp/critic-w10`, `~/Library/Caches/critic-w10`, scratch PDFs/fixtures. Playwright context closed.
Other judges' files (Boards_*, Notes_restored_*, ep04_* …) left untouched.
