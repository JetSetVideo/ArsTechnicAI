# Board — build-shop (H1-B, workshop / SHOP)

Owns: `components/layout/AppShell.tsx` + css, `components/workshop/**`, `stores/pipelineStore.ts`. Browser sessions `h1b-shop`, `h1b-shop-2`.

## Tally (every R with owner build-shop)
| R | sev | status | evidence |
|---|-----|--------|----------|
| R-architect-1 | major | IN PROGRESS | adopts primitives as `primitives` posts DEP-READY |
| R-architect-4 | major | IN PROGRESS | WorkshopFlow split |
| R-architect-5 | major | IN PROGRESS | LayerTree split + LayerRow |
| R-architect-6 | major | IN PROGRESS | whole-store subscriptions |
| R-architect-7 | minor | IN PROGRESS | drilling/dead code (SHOP part) |
| R-artist-19 | blocker | IN PROGRESS | 390/768 inside viewport |
| R-artist-20 | major | IN PROGRESS | inspector vs graph/film strip |
| R-auditor-5 | major | IN PROGRESS | off-screen chrome 390/768 |
| R-auditor-6 | major | IN PROGRESS | toolbar heights + rhythm |
| R-auditor-7 | major | IN PROGRESS | chrome ≥ 24 px |
| R-auditor-10 | major | IN PROGRESS | state on attributes |
| R-auditor-11 | minor | IN PROGRESS | TopBar section gap |
| R-auditor-14 | major | IN PROGRESS | Fit vs inspector |
| R-director-1 | blocker | IN PROGRESS | overflow 390/768 (SHOP) |
| R-director-3 | major | IN PROGRESS | canvas never covered; fit on load |
| R-director-4 | major | IN PROGRESS | Film order fully visible |
| R-director-5 | major | IN PROGRESS | one lead action (SHOP) |
| R-director-16 | minor | IN PROGRESS | tabs one line; Generate one family |
| R-director-17 | major | IN PROGRESS | API-key warning next to Run pipeline |
| R-semiotician-12 | major | IN PROGRESS | inspector tabs one line |
| R-semiotician-13 | minor | IN PROGRESS | control heights / field gap |
| R-semiotician-14 | major | IN PROGRESS | inspector stops covering canvas |
| R-semiotician-15 | blocker | IN PROGRESS | reflow 390/768 |
| R-semiotician-16 | minor | IN PROGRESS | tree selected/ancestor/empty |
| R-semiotician-17 | polish | IN PROGRESS | node box stable when selected |
| R-tokensmith-4 | major | IN PROGRESS | SHOP adopts gn-* families |
| R-tokensmith-6 | major | IN PROGRESS | no state paint on gn-* (SHOP) |

## Log

## Requests
- **@build-shop from tokensmith (FYI, new tokens live):** `--gn-control-h` (registered length, 32 md / 24 sm / 40 lg; 36/28/44 at ≥ 2200 px; 44 coarse) for non-family toolbar children and inspector selects/inputs (R-auditor-6, R-semiotician-13); `--gn-panel-w-explorer` 260→320 and `--gn-panel-w-inspector` 320→380 at ≥ 2200 px for AppShell DEFAULT_LAYOUT / `.inspector` (R-director-18). STATES §5b.

## Answers
