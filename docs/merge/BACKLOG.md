# Merge backlog

Ordered. A row moves to **done** only when `conductor` has quoted the gates for it, per
`PROGRAM.md`. States: `open` · `in round <n>` · `done` · `accepted gap` (deliberately not doing it,
with the reason).

Evidence column names the run, screenshot directory or command output that established the row —
not a plan, not an intention.

## Blocking the gates

| # | Row | Why it blocks | Donor source | Destination target | State | Evidence |
|---|-----|---------------|--------------|--------------------|-------|----------|
| B1 | `@types/bcryptjs@3` is a deprecated stub (`main: ""`, no `.d.ts`) while `bcryptjs@2.4.3` ships no types, so `tsc --noEmit` fails repo-wide | no type gate = no safe merges | — | `package.json` | done | R0.3, R1.1 |
| B2 | `vitest.config.ts` and `tests/` exist, but no test runner is installed or declared | the test gate cannot run at all | donor `deno task verify` (285 tests) | `package.json`, `tests/` | done | R2.6 — `npm test`: 288 passed, 2 pre-existing failures (B6) |
| B6 | `tests/stores/settingsStore.test.ts`: 2 assertions on the default `aiProvider.apiKey` fail on unmodified `main` | a red test gate hides new failures | — | `stores/settingsStore.ts` or the test | done | R4.1 — tests were stale; 371/371 |
| B3 | `lib/storage/local.ts` was imported by six files and had never been committed, so `next build` failed outright | nothing ships from a repository that cannot build | — | `lib/storage/local.ts` | done | R1.2 — `✓ Compiled successfully`, 40 routes |
| B4 | 498 type errors across 158 files, revealed once B1 stopped masking them; `next.config.js` sets `typescript.ignoreBuildErrors: true` | they block nothing at build time and everything at review time | — | repo-wide | open | R1.1 |
| B5 | The data volume is 100% full (1.7 GiB free after cleanup); `next build` needs ~400 MB | the build gate may fail for space, not for code | — | the machine | open | R1.4 |

## The interface the user asked for

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| U1 | Degraded-mode banner overlays the brand mark and top bar, its text overlapping itself and unreadable | first thing anyone sees; hides the product's own name | — | top-bar status strip | open | R0.5 shot `home` |
| U2 | Home: the donor's brand mark, **New/Create** button and project cards (thumbnail, id line, meta, tags) — the user's stated reference | the user judges the donor's home cleaner and wants it here | `ui/home/` | `pages/home.tsx`, `components/dashboard/ProjectsGrid` | open | R0.5 both shots |
| U3 | Left panel counts (Projects, Assets, Workflows, Characters & places, Media references) | tells you what a project contains before you open it | `ui/home/home.js` | `components/dashboard/HomeLeftPanel` | open | R0.5 |
| U4 | Right panel shows the **decision tree of connected nodes** and the loops driving them, not only flat parameters | the user's stated model of the inspector | donor Inspector `Wiring`/`Loop` | `components/layout/InspectorPanel.tsx` | open | — |
| U5 | Bottom panel as the place for long programmes — sequences, loops, progress per iteration | where a 600-frame run is watched | donor console + depth strip | `components/layout/Timeline.tsx` | open | — |
| U6 | Workflows drag from the left panel onto the canvas (insert beside, not replace) | asked for explicitly; node types and files already drag | donor `insertFlow` | `AppShell` → `Canvas` | open | R0.6 (node/file drag exists) |
| U7 | Blueprint graphs open inside the workshop, from the home page, with one wordmark | the blueprint store had no page; the donor's workshop *is* the blueprint | `stores/blueprintStore.ts`, donor `/blueprint/` | `BlueprintShelf`, `lib/pipeline/blueprintBridge.ts`, `Wordmark` | in round 5 | R5.2 tests; R5.3 on 3010. Build gate not run |
| U8 | `canvasStore` is still written by generation and project sync after the canvas UI was retired | a second graph beside the workshop | — | `stores/canvasStore.ts` and its API routes | open — surgeon, after a yes | R5.1 |
| U9 | Trackpad pinch on the workshop canvas zoomed the **whole interface** (React `onWheel` is passive, nothing called `preventDefault`), and a fixed 1.1× per event made trackpad zoom twitchy | the user's daily input device; panels must keep their size | — | `lib/canvas/gestures.ts`, `hooks/useCanvasGestures.ts`, `WorkshopFlow.tsx`, `AppShell.tsx` | in round 6 — needs a real Safari pinch from the user, build gate, breaker | R6.1, R6.2 |
| U10 | Each dashboard load in a fresh headless profile minted a new project id with an empty draft in `.ars-data/` (3 on 2026-10-28) — unconfirmed in a normal browser | if it happens in the user's browser, a project silently opens empty | — | `stores/projectsStore`, `pages/project/[id].tsx` | open — breaker to reproduce | R6.3 |
| U11 | While a wire is pending, pan and zoom are frozen (pre-existing); a far target is unreachable without Esc | trackpad users wire across a large graph | — | `WorkshopFlow.tsx` (`enabled`, wire preview `mouse`) | open — ergonomist | R6.5 breaker #1 |
| U12 | Panning or zooming during a node drag pulls the node off the cursor and can settle it in the wrong lane (pre-existing; undo restores) | changes the graph by accident | — | node drag session in `WorkshopFlow.tsx` | open — ergonomist + breaker | R6.5 breaker #3 |
| U13 | Touch pinch first deselects the node (closes the inspector); zoom changes not announced to screen readers; ⌘/Shift pressed during momentum turns a pan into a zoom; layer editor has no zoom | tablet, screen-reader and trackpad polish | — | `WorkshopFlow.tsx`, `useCanvasGestures.ts`, `LayerEditorModal.tsx` | open | R6.5 |
| U14 | The editor blocks pinch page-zoom; on an iPad with no keyboard nothing is left to enlarge panel text (WCAG 1.4.4) | accessibility vs. the requested behaviour | — | `usePreventPageZoom` | open — **decision for the user** | R6.5 accessibilist F4 |

## The graph

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| G1 | **Loop node** — iterate a declared range of a sequence, run the body once per item, collect results, and carry the previous result forward | 115 modules and no loop; this is the user's flagship workflow | `flow.stack` + `flow.collect` | `graph-executor.ts`, new `lib/modules/flow/` | open | R0.7 |
| G2 | Pre-run cost gate: paths, iterations, calls, unit price, total, confirm before spending | a 600-frame loop on a paid model must not start by accident | `core/diagnostics.ts` | before any run that spends | open | R0.8 (no gate found) |
| G3 | Typed port compatibility refused at connect time, with the reason named | prevents graphs that cannot run | `core/ports.ts` | `types/module.ts`, canvas wiring | open | — |
| G4 | Versioned, non-destructive outputs: a re-run makes a child, never an overwrite | the user's data guarantee from the donor | `core/hybrid.ts`, `assets/v{N}` | `lib/project/bundle.ts` | open | — |

## The models

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| M1 | "Nanobanana" in the interface sends `imagen-3.0-generate-002`; Nano Banana is Google's Gemini image model, and only an image-conditioned model can keep consecutive frames coherent | the flagship workflow depends on image+prompt → image | — | `lib/ai/`, `services/generation.ts` | open | R0.9 |
| M2 | `gen.image.execute` returns `{ note: 'Call /api/generate with these params' }` — the graph cannot generate | the canvas looks functional and is not | donor `generate` compile step | `lib/modules/generate/image.ts` | open | R0.10 |
| M3 | Provider keys and per-model subscription notes, key never returned to the browser | asked for in the donor and already missed here ("No API key — add one in Settings") | `bridge/key_store.ts` | `lib/ai/`, Settings modal | open | R0.5 shot |

## The library the donor already has

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| L1 | Characters & places (subjects): draw, write, traits, attached media; a Subject node that grants its traits verbatim | the app has a "Character Creator" entry and `intelligence/character-consistent`; the donor has the whole system | `core/entities.ts`, `bridge/entity_store.ts` | `lib/`, explorer, a module | open | — |
| L2 | Reference library (160 cards) and the 63 cinema rules | turns a prompt into a photographable specification | `core/library.ts`, `core/cinema/` | `lib/` | open | — |
| L3 | Fast frame extraction (×6.2, byte-identical) and windowed analysis (×5.0) | the user called import "way too slow"; the donor's engine solved it with proof | `../ArchiveRestorer/backend/project.py` | `lib/media/video.ts`, ingest modules | open | — |
| L4 | Workflow library shipped as data, validated by a test that loads every file | eight donor workflows exist and are checked on every run | `tools/make_workflows.ts` | `lib/modules/assembly/workflow-templates.ts` | open | — |

## Accounts and sign-in

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| A1 | Merge ArsTechnicAI-Server (persisted JWT session, typed auth client, Google OAuth landing) and repair the auth consumers broken by `dda6eb0` / `a63d587` | nothing signed-in worked in the GitHub version | `~/Desktop/ArsTechnicAI-Server` (not a git repo) | `stores/authStore.ts`, `lib/auth/client.ts`, `pages/auth/callback.tsx` | done | R2.3–R2.6 |
| A2 | Cross-tab sign-out: another tab stays signed in until reload | looks wrong; no work lost | — | `stores/authStore.ts` (`storage` event → `persist.rehydrate()`) | open | R2.5 |
| A3 | Two sign-in systems: NextAuth pages (`/auth/signin`, `[...nextauth]`) do not populate the JWT session the UI uses | a user who reaches `/auth/signin` "signs in" and is still signed out | — | `lib/auth/options.ts`, `pages/auth/*` | open — decision for the user | R2.2 |
| A4 | Device sync (Mac offline ↔ Ubuntu home server ↔ OneDrive mirror) | the user's daily workflow | — | `lib/sync`, `services/sync`, `/api/sync/*` | done | R3.4, R3.5 |
| A5 | HTTPS for `arstechnicai.freeboxos.fr` (plain HTTP today) | tokens cross the internet in clear | — | nginx + certbot | open — the user accepts certbot's terms | R3.6 |
| A6 | Ubuntu home server not running: port 3002 is a Cursor port forward; `pm2 start ecosystem.config.cjs` once it is freed | the Mac has nothing to sync with | — | PM2, `ecosystem.config.cjs` (cwd fixed) | open — the user's call | R3.6 |

## Security

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| S1 | ~20 Prisma models used by `createApiHandler` routes do not exist — they now answer 500 instead of 401 | half the API is a façade | — | `prisma/schema.prisma` vs `pages/api/**` | open | R3.1 |
| S2 | Settings → Data "Data Integrity ✓ Verified" rows are static text, not checks | a green tick that checks nothing | — | `components/layout/SettingsModal.tsx` | done | R4.5 |
| S3 | `public/generated/` is served to anyone with the URL | generated media are private work | — | serve via an authenticated route | open | R3.1 |
| S4 | Settings → Data "Delete All Data" only logs; nothing is deleted | a destructive-looking button that does nothing | — | `components/layout/SettingsModal.tsx` | open | R4.5 |
| A7 | The Mac cannot reach :3002 on the LAN (no UFW rule) | sync over the home network | — | `sudo ufw allow from 192.168.1.0/24 to any port 3002 proto tcp` | open — the user's firewall | R4.6 |
| A8 | Files over 500 MB cannot sync through nginx; raising it needs `proxy_request_buffering off` with this app (not a forward) on 3002 | large video over the internet | — | nginx | open — after A6 | R4.4 |

## W7 — nodes and right panels (2026-12-09)

| # | Row | Why | Donor source | Destination target | State | Evidence |
|---|-----|-----|--------------|--------------------|-------|----------|
| W7-1 | Mask painter shows small pictures at native size; masks come out blocky | precise masks on old portraits | — | `components/workshop/Nb3MaskPainter.tsx`, `Nb3Panel.module.css:53` | open | C-vA D1 |
| W7-2 | Resize panel does not show the prompt that will be sent (only dryRun returns it) | trust before paying | — | `components/workshop/nodePanels/ResizePanel.tsx` | open | C-vA |
| W7-3 | "N nodes · M links" caption overlaps "+ Add scene" on an empty project | unreadable, maybe unclickable | — | `WorkshopFlow.module.css .mapDock` vs `SceneStrip.tsx:95` | open | C-vB D-1 |
| W7-4 | Turnaround angle #1 (Front, yaw 0) re-shoots the original — a paid call for nothing | cost | — | `lib/camera/shots.ts:88-111` | open | C-vC |
| W7-5 | Turnaround / rig presets replace the list without asking (undo works for lights) | lost work | — | `CameraAnglePanel.tsx`, `LightRoomPanel.tsx` | open | C-vC |
| W7-6 | Animatic player, board all shots, implicit face from a Character | director flow | — | storyboard nodes | deferred | PROPOSALS-director P3-P5 |
| W7-7 | Audio nodes return text but promise audio; Sequence ignores wired clips | dead promises | — | audio/assembly nodes | deferred | PROPOSALS-graph |
| W7-8 | Keyboard path to node cards and ports | accessibility | — | canvas | open | PROPOSALS-critic |
