# Wave H1-A — harmonisation: measure, map, specify, judge (preamble every lane reads first)

Repo `~/Desktop/ArsTechnicAI`. Read: this file → `docs/swarm/H1_PLAN.md` (the user's 8 items H1–H8 with acceptance numbers)
→ `docs/swarm/BRIEF.md` §3–§4 (board form, evidence) → `styles/glass-neon.css` + `docs/swarm/DESIGN_CODES.md` (tokens, categories).
Motion/design canon: load the skill `design-lexicon` (skill_view name='design-lexicon', then its `references/lexicon-motion-core.md`
and `references/lexicon-craft.md`). Binding rules from it: name transitioned properties explicitly (never `transition: all`);
enter = ease-out, ease-in banned; UI durations ≤ 300 ms (button 100–160, dropdown 150–250, modal 200–500 perceived);
keyboard-initiated and 100+/day interactions get NO animation; prefer transform/opacity; hover effects gated by
`@media (hover: hover) and (pointer: fine)`; reduced motion = gentler, not zero (keep opacity/colour, drop movement).

## Surfaces in scope
| Id | Surface | Route / how to reach | Main files |
|----|---------|----------------------|------------|
| HOME | Home dashboard | `/home` | `components/layout/DashboardLayout.tsx`, `components/dashboard/*` |
| CREATE | Create/Edit Project modal | `/home` → New Project | `components/dashboard/ProjectsGrid.tsx` (+ .module.css) |
| SHOP | Project workshop (canvas, explorer, inspector, film order, layer editor) | `/project/<id>` | `components/layout/AppShell.tsx`, `components/workshop/*` |
| STUDIO | Drawing Studio | `/dev/draw?w=1600&h=1000&locale=en` (also home Draw › Brush) | `components/draw/*`, `lib/draw/ui/*` |

Captures already taken by the parent (1440 dpr1, 2560 dpr1, 768 dpr2, 390 dpr2):
`artifacts/h1/captures/blind/<surface>-<w>.png` + `tech/<surface>-<w>.json` (controls with rect/font/colour/bg/radius, headings,
perf, errors). Blind copies: `artifacts/h1/sealed/NN-w<width>.png` (16 files, no surface names).
A workshop project with a Storyboard graph exists in the agents' browser profile only if you create it: `/home` → New Project →
Create → (Skip tour) → ✨ Choose a starting workflow → Storyboard.

## The protocol that matters most: requirements imposed on programmers (H8)
Reviewers do not edit product code in this unit. Every need becomes a **requirement** on your board:
```
### R-<lane>-<n> <imperative title>   [sev: blocker|major|minor|polish]   → owner: build-home | build-create | build-shop | build-studio | tokensmith | architect
- Need (who suffers, where, file:line or selector)
- Acceptance: a NUMBER the owner must reach and how it is measured (script + selector), e.g. "gaps between .chip siblings in
  [data-group=format] equal within 1 px at 390/768/1440/2560 (tools/swarm/audit/spacing.js)"
- Evidence now (measured value, capture path)
```
Owners in H1-B must answer each R with DONE (file:line + re-measured number) or REFUSED (reason). Requirements may also be addressed
to other reviewers (`→ owner: auditor` etc.) when you need a measurement or a map. Ask questions freely (`## Questions`, `Q-<lane>-n @lane`).
Re-read **all** boards in `docs/swarm/h1/boards/` after ~10, ~25, ~45 tool calls; answer what is addressed to you; endorse or
contest other lanes' requirements in `## Endorse / contest` (R-id + one line), so the parent can rank them by support.

## Ownership (write ONLY these)
| Lane | Writes |
|------|--------|
| `auditor` | `tools/swarm/audit/**`, `docs/swarm/h1/AUDIT.md`, `artifacts/h1/auditor/**`, `docs/swarm/h1/boards/auditor.md` |
| `architect` | `tools/swarm/trees/**`, `docs/swarm/h1/TREES.md`, `docs/swarm/h1/boards/architect.md` |
| `tokensmith` | `styles/gn-states.css` (NEW: @property registry, state tokens, motion tokens, state classes/attributes), `docs/swarm/h1/STATES.md`, `artifacts/h1/tokensmith/**`, `docs/swarm/h1/boards/tokensmith.md`. May import it from `pages/_app.tsx`? NO — request it from PARENT. Never edit components. |
| `artist`, `director`, `semiotician` | `docs/swarm/h1/jury/<lane>.json`, `docs/swarm/h1/boards/<lane>.md` |

## Gates and rules
- Browser: `browser_exec` with your session name on **http://127.0.0.1:3010 only** (never :3002). Start each call with `new_tab(url);
  wait_for_load(); cdp('Emulation.setDeviceMetricsOverride', ...); cdp('Page.bringToFront'); cdp('Emulation.setFocusEmulationEnabled', enabled=True)`.
  First visit to a project shows an onboarding tour whose invisible footer intercepts clicks — press **Skip tour**. Check
  `document.elementFromPoint` before a real click. Capture helper: `tools/swarm/cap.py` (exec it; set `os.environ['CAP_ROOT']` first).
- Numbers come from code/DOM; vision is a hypothesis. No `npm install`, no `next build`, no deletes, no git writes, no paid calls.
- Write your first file within ~10 tool calls; write as you go (≤ 20k chars per write).
