# Swarm W2 — plan (draft; finalised after the W1 gate)

Starts only after W1 is gated: the parent verifies every W1 claim it builds on (DOM/code), computes the blind-jury
agreement per step from `docs/swarm/jury/*.json`, and wires the telemetry lanes' proposals.

| Lane | Job | Owns |
|------|-----|------|
| `designer` | Answers every `Q-*` addressed @designer **through design**: rebuilds Create New Project as a glass/neon, multi-select form (Format + Frame multi-select via `formats[]`/`aspectRatios[]`); groups every feature into categories with design codes; fixes the BROKEN/NO-OP buttons the cartographer listed in its own surface. | `components/dashboard/ProjectsGrid.tsx` (modal region), `ProjectsGrid.module.css`, `styles/glass-neon.css` (tokens), `docs/swarm/DESIGN_CODES.md`, `boards/designer.md` |
| `analyst` | Processes the W5H logs (user + agent streams) into funnels, dwell times, errors, perf percentiles; reports per journey. | `tools/logs/analyze.ts`, tests, `docs/swarm/LOG_REPORT.md` |
| `writer` | Writes the WW2 comic: logline, beat sheet, 8–12 panel script with captions, balloons, SFX; historically grounded, non-graphic. | `artifacts/comic/script.md`, `boards/writer.md` |
| `illustrator` | Draws and colours the panels as SVG (flats, line weight, value plan), letters them from the script. | `artifacts/comic/panels/*.svg`, `boards/illustrator.md` |
| `director` (W1 juror, fresh) | Directs the comic through the app: imports panels as sources, orders them in Film order, adds captions/subtitles, logs every step through the W5H CLI. | `boards/director-w2.md` |
| `optimiser` (fresh) | Re-runs the W1 harness on the redesigned modal; same configs, before/after. | `tools/stress/**`, `docs/swarm/PERF.md` |
| `breaker` | Adversarial pass on the new modal (keyboard, 5000-char names, every chip on, legacy projects without `formats[]`). | `boards/breaker.md` |

W3: fresh blind jury (3) + technical jury (3) re-judge the after-shots; artist and director vote whether their needs are
met; scribe upgrades the .md files from `MD_DIGEST.md`'s upgrade plan.
