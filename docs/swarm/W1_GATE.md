# W1 gate (parent, 2026-11-26)

## Jury agreement (computed from docs/swarm/jury/*.json consensus arrays)
| Jury | Members | Steps | All agree | Split |
|------|---------|-------|-----------|-------|
| Blind (pixels only) | artist, director, semiotician | 18 | 17 | step 18 (where a 20×16 px change sits: canvas hint "Run" text selection vs sidebar; the semiotician later filed an erratum siding with the other two) |
| Technical | frontend, accessibilist | 18 | 18 | — (optimiser lane died: provider HTTP 401, no jury file; re-run planned) |

Mean scores (1–5): blind clarity 2.61–3.22, beauty 2.67–3.56; technical clarity 2.28–2.78.

## Claims verified before building on them
| Claim | Verified by | Status |
|-------|-------------|--------|
| Format/Frame single-select; Format rewrites Frame | parent S05 readback; cartographer; frontend live | CONFIRMED |
| New project shows 5 foreign gen_*.png | parent S07; frontend reproduced in a 2nd profile; cause `hooks/useDiskReconciliation.ts` + `/api/workspace/scan` (no project filter) + `/api/generate` placeholder writes | CONFIRMED (cause from code by 2 lanes, reproduced by 1) — fix not yet assigned |
| Edit rename reverts after reload (`ProjectsGrid.tsx:305-306`) | cartographer ×2 | CONFIRMED → designer lane |
| Modal lacks dialog semantics / aria-pressed / Escape | accessibilist live, frontend live count 0 | CONFIRMED → designer lane |
| W5H functions + log store | parent re-ran: vitest 57/57, tsc 516 | CONFIRMED, committed 51759c8 |

## Routed
- Create New Project redesign + 86 designer questions → `designer` (wave D1 unit).
- Drawing Studio (user's follow-up ask) → wave D1: brushsmith, layerwright, typesetter, genfill, studio.
- Open: S07 file-leak fix, optimiser stress re-run, analyst, comic production, W3 juries, md upgrade.
