# Swarm W1 — brief (frozen 2026-11-26)

Repo: `~/Desktop/ArsTechnicAI` (Next.js 14 + Deno, GitHub JetSetVideo/ArsTechnicAI). Read `docs/merge/PROGRAM.md`
first: its three standing rules (prove the cause, never delete by script, "done" means it ran) bind this swarm.

## 0. The user's ask, decoded (voice-transcribed; decoded, not asked)

ArsTechnicAI is a multimedia studio: people **write, draw, import, prompt and combine any source** to make visual media in
any form. Its core: the user plugs in **any AI model** to generate **text, images, sounds, music, video**, then **montages
and publishes** (the user said "plushing" = publishing).

| # | Item | Wave |
|---|------|------|
| U1 | A swarm of expert agents that speak their field's vocabulary and pass structured, complex ideas to each other at every step | all |
| U2 | Screenshots analysed by **≥3 agents that must agree** (consensus table per step) | W1, W3 |
| U3 | Agents walk the product like a real user: create a project, extend an existing one, set sources, add subtitles, draw changes… | W1 (captured by parent), W2 |
| U4 | **Focus now: Create New Project** — improve UI and design so **multiple choices can be selected** | W2 build |
| U5 | Per step, blind agents say what they understand from the screenshot alone and its place in the process; technical agents answer the same with DevTools-grade data (DOM, perf, console, debug info) | W1 |
| U6 | The agents can make a **short WW2 comic book, with text and colours, by themselves** | W2–W3 |
| U7 | One agent programs **where/when/what/why/how** event functions; one **stores** those logs and the user logs; one **processes and analyses** them; one owns **processes and performance** for every user case, especially extremes (find the limits) | W1–W2 |
| U8 | Start by reading **every .md file**, finish by **upgrading** them | W1 digest, W3 upgrade |
| U9 | Agents ask questions about their analyses; **the designer answers through design** | W1 ask, W2 answer |
| U10 | The **artist** and **director** agents must have their needs met by the end | W3 vote |
| U11 | **List every existing button, working or not**, improve them before adding new features | W1 list, W2 fix |
| U12 | All features grouped into **clear categories with design codes** | W2 |
| U13 | **Glass + neon** style with clear hierarchy: type size, typeface, colour, radius ("bends"), underline, parent inner/outer shadows, contrast, opacity | W2 |

### Interpretation table (readings chosen)
| Word | Reading |
|------|---------|
| "multiple choices can be selected" | Format and Frame become multi-select like the other chip groups (today they are single-select: clicking Comic then Storyboard keeps only Storyboard — OBSERVED step S05). New optional fields `formats[]`, `aspectRatios[]` already exist on `DashboardProject` (types/dashboard.ts); `type`/`aspectRatio` stay = first choice for older readers. |
| "by themselves" (comic) | **No provider key is set** (`.env.local` keys are empty; workshop shows "⚠ no Google API key set"). The comic is written, drawn (SVG), coloured and lettered by agents, then imported into a project through the app. No paid API call is made. |
| "bends" | border radius / curvature. |
| "pictures" | screenshots captured by the parent at 1440×900. |
| "agree" | each of the 3 blind jurors files an independent reading first, then reconciles; agreement is computed per step by the parent, not claimed. Consensus is not verification: every defect claim is checked in the DOM/code before anyone fixes it. |

## 1. Facts the parent verified (OBSERVED)
- Dev servers: **:3002 is the user's — never touch it.** Agents use **http://127.0.0.1:3010** (dist dir `.next-agents`).
- No DATABASE_URL: degraded mode is normal; `/api/health` 503, auth/search fail. Existing telemetry (`pages/api/telemetry/events.ts`) writes to Prisma only, so every event is dropped today.
- Type gate baseline: **516** `error TS` (`deno run -A node_modules/typescript/bin/tsc --noEmit -p tsconfig.json | grep -c "error TS"`). Ratchet: never raise it.
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run <file>`.
- Create New Project = `components/dashboard/ProjectsGrid.tsx` lines ~1059-1280 (modal), options at lines 112-158, save at 559-590. Opened by **New Project** in `components/layout/DashboardLayout.tsx:734`.
- A freshly created project's Explorer lists 5 `gen_*.png` files under its own `Generated` folder that were made long before it existed (S07) — candidate defect, unverified cause.

## 2. Journey captures (parent, baseline)
`artifacts/swarm-w1/` (gitignored):
- `sealed/01.png … 18.png` — pixels only, no names. **Blind jurors read only this folder.**
- `blind/<step>.png` + `tech/<step>.json` + `STEPS.md` — named steps, the action taken, DOM controls (label, rect, font, colours, radius), headings, dialog scroll metrics, perf (DCL, paints, LCP, CLS, long tasks, heap, resources), console errors, localStorage keys. **Technical jurors use these.**
- Capture helper for new shots: `tools/swarm/cap.py` (browser_exec: `exec(open(path).read())`, then `cap_install()`, `snap(step, note)`, `click_label(text)`); set `CAP_ROOT` env in Python (`os.environ['CAP_ROOT']=...` before exec) to your own folder.

## 3. How agents talk (every lane)
- Your board: `docs/swarm/boards/<lane>.md` (write_file/patch only; append, never rewrite earlier entries).
- Entry form — answer all six:
  ```
  ### <lane>-<n> <one-line subject>   [OBSERVED|INFERRED] [sev: blocker|major|minor|polish]
  - What / Why (evidence) / When (step id or wave) / Where (file:line, route, step) / Who (actor hit + owning component; who acts next) / How (method, re-run command)
  ```
- Sections at the end of your board: `## Questions` (address `@lane`, one per line, numbered `Q-<lane>-<n>`), `## Answers` (quote the Q id).
- Re-read **every** board in `docs/swarm/boards/` after ~10, ~25 and ~40 tool calls and answer what is addressed to you. (Blind jurors: only the other blind boards, see §5.)
- Speak your field's vocabulary precisely (term + the concrete thing it names: "the Format group lacks a **selection affordance** — the chips' *on* state differs only by fill, 1.2:1 against *off*"). A term without its referent is noise.
- Questions for the **designer** are the most valuable output of W1: each must be answerable *by a design change* ("What tells me Comic and Storyboard can both be on?").

## 4. Evidence rules
- Numbers come from code/DOM/measurement, never typed from memory. Vision readings are hypotheses: confirm text/numbers in `tech/*.json` or the DOM before calling a defect.
- Screenshots you take go under `artifacts/swarm-w1/<lane>/`. Use your own browser session name (given in your task) on :3010.
- Never: `npm install`, `next build`, touch :3002, delete anything, `git commit/add/stash/checkout`, edit files you do not own, confirm a destructive dialog, print secrets, call a paid API.
- macOS has no `timeout`; zsh does not word-split variables. If a command is denied, write "not executed" and continue (do not retry).
- Write your first file within ~10 tool calls; write as you go (≤20k chars per write).

## 5. Lanes W1 (disjoint write ownership)
| Lane | Role & vocabulary | Reads | Writes (only) |
|------|------------------|-------|---------------|
| `artist` | illustrator, colourist, comic artist (value, chroma, temperature, line weight, silhouette, gutter, panel rhythm, lettering, balloon, caption) | `sealed/` only + other blind boards after own reading | `boards/artist.md`, `jury/artist.json` |
| `director` | film director / showrunner (beat, coverage, blocking, mise-en-scène, development → pre-production → production → post → delivery, dailies, cut) | same | `boards/director.md`, `jury/director.json` |
| `semiotician` | UX & visual-design critic (affordance, signifier, gestalt, figure/ground, information scent, Fitts, Hick, progressive disclosure, visual hierarchy) | same | `boards/semiotician.md`, `jury/semiotician.json` |
| `frontend` | React/Next engineer (component tree, controlled state, store, re-render, hydration, prop drilling) | `blind/`, `tech/`, `STEPS.md`, code | `boards/frontend.md`, `jury/frontend.json` |
| `optimiser` | performance & process engineer (p50/p95, long task, INP, LCP, CLS, heap, O(n) render, back-pressure, limits) | tech data, code, own browser `ars-perf` | `boards/optimiser.md`, `jury/optimiser.json`, `tools/stress/**`, `docs/swarm/PERF.md`, `artifacts/swarm-w1/optimiser/**` |
| `accessibilist` | WCAG 2.2 AA (1.4.3 contrast, 2.4.7 focus visible, 4.1.2 name/role/value, aria-pressed for toggles, 2.5.8 target size) | tech data, code, own browser `ars-a11y` | `boards/accessibilist.md`, `jury/accessibilist.json`, `artifacts/swarm-w1/accessibilist/**` |
| `scribe` | technical writer / lexicographer (built / declared / planned; drift; canon) | **every .md** in the repo except node_modules/.next | `boards/scribe.md`, `docs/swarm/MD_DIGEST.md`, `docs/swarm/GLOSSARY.md` |
| `cartographer` | QA interaction mapper (affordance inventory, WORKS / NO-OP / BROKEN / CONFUSING) | the running app (browser `ars-carto`), code | `boards/cartographer.md`, `docs/swarm/BUTTONS.md`, `artifacts/swarm-w1/cartographer/**` |
| `chronicler` | instrumentation engineer (event schema, span, causality, sampling, PII redaction) | `lib/telemetry/types.ts` (FROZEN, parent-owned), `stores/logStore.ts`, `stores/errorStore.ts`, `stores/telemetryStore.ts` | `lib/telemetry/w5h.ts`, `lib/telemetry/debug.ts`, `hooks/useW5H.ts`, `components/debug/DebugHud.tsx`, `components/debug/DebugHud.module.css`, `tests/lib/telemetry/w5h.test.ts`, `boards/chronicler.md`, `docs/swarm/proposals-chronicler.md` |
| `archivist` | data steward (append-only JSONL, retention, rotation, schema validation, idempotency) | `lib/telemetry/types.ts` | `pages/api/telemetry/logs.ts`, `lib/telemetry/store.ts`, `tools/logs/agentlog.ts`, `tests/lib/telemetry/store.test.ts`, `boards/archivist.md` |

Blind jurors (`artist`, `director`, `semiotician`) never open `blind/`, `tech/`, `STEPS.md`, `key.txt`, code, or the technical boards, so their reading stays a pure reading of the pixels.

### Jury file shape (`docs/swarm/jury/<lane>.json`)
```json
{"lane":"artist","steps":[{"id":"01","understand":"…what I see and what it is for…","placeInProcess":"…which stage of making media this is, what came before, what comes next…","confidence":1-5,"clarity":1-5,"beauty":1-5,"defects":["…"],"questionsForDesigner":["Q-artist-3"]}],
 "consensus":[{"id":"01","agreeWith":{"director":true,"semiotician":false},"why":"…"}]}
```
Technical jurors use the same file with ids `S01…S18` and add `"evidence":["tech/S02.json dialog.inner[0].scrollHeight=…"]`.

## 6. Parent-owned (do not edit)
`lib/telemetry/types.ts`, `types/dashboard.ts`, `next.config.js`, `.gitignore`, `docs/swarm/BRIEF.md`, `components/dashboard/ProjectsGrid.*` (designer lane, W2), every file not in your row. Need a change elsewhere? Write it in your board under `## Requests @PARENT` as anchor → replacement.
