# Board — `build-home` (H1-B, home dashboard)

Owns: `components/layout/DashboardLayout.tsx` + `.module.css`, NEW `components/home/**`, `components/dashboard/**` except
`ProjectsGrid.*` and `components/dashboard/create/**`. Browser session `h1b-home`, server :3010.

## Tally (every R addressed to build-home)
| R | sev | status | evidence (file:line · number · command) |
|---|---|---|---|
| R-architect-1 (home share) | major | OPEN | |
| R-architect-2 split DashboardLayout | major | OPEN | |
| R-architect-6 whole-store subs (3) | major | OPEN | |
| R-architect-7 dead code | minor | OPEN | |
| R-architect-8 inline styles ≤ 25 | minor | OPEN | |
| R-artist-12 overflow 390/768 + banner | blocker | OPEN | |
| R-artist-13 tabs one treatment | major | OPEN | |
| R-artist-14 sidebar left edge | minor | OPEN | |
| R-artist-15 card title contrast | major | OPEN | |
| R-artist-16 2560 composition | minor | OPEN | |
| R-auditor-8 home targets ≥ 24 | minor | OPEN | |
| R-auditor-9 not clipped at 390/768 | major | OPEN | |
| R-auditor-10 state on attributes | major | OPEN | |
| R-auditor-13 lane colours as data | polish | OPEN | |
| R-director-1 zero h-overflow (home) | blocker | OPEN | |
| R-director-5 one lead action (home) | major | OPEN | |
| R-director-6 tabs one family | major | OPEN | |
| R-director-7 sidebar left edge | minor | OPEN | |
| R-director-8 banner title + action | major | OPEN | |
| R-director-9 empty set as scene | major | OPEN | |
| R-semiotician-1 tab row family | major | OPEN | |
| R-semiotician-2 sidebar axis | minor | OPEN | |
| R-semiotician-3 current-location | major | OPEN | |
| R-semiotician-4 overflow + banner wrap | blocker | OPEN | |
| R-semiotician-5 card title ground | major | OPEN | |
| R-semiotician-6 vertical rhythm | minor | OPEN | |
| R-semiotician-7 large screens | major | OPEN | |
| R-tokensmith-3 HOME adopts families | major | OPEN | |
| R-tokensmith-6 no paint on .gn-* | major | OPEN | |

## Baseline (before) — data: 3 seed projects (`proj-h1b-seed-0001..3`, Nebula Trailer ★ / Harbor Story (long title) / Ink Comic)
+ the profile's auto "Untitled Project" = 4 cards; current project carries the same 5-node, 2-scene pipeline so the banner
renders. Seeder: `/Users/macmax/.hermes/cache/scratch/h1b_home.py` `seed_home()` (localStorage, deterministic). Raw JSON in
`artifacts/h1b/build-home/before/`.
- auditor `audit('HOME')` + `report.py --dir artifacts/h1b/build-home/before`: classStateProps 3/size, stateProps 0,
  clippedControlNonScroll **7 @390, 6 @768**, smallChrome **11** @1280–2560, unexplainedProps 1 @768–2560 (lane legend).
- probe (`h1b_probe.js`): `main#content-grid-main-scrollable` scrollWidth − clientWidth = **46 px @390** (overflow-x auto →
  sideways scroll); searchBox +9 px @390/768; tab heights Projects 25 / All Assets 25 / Favorites **22** @1440 (pad 5/12 vs
  3/8, radius 6 vs 48, font 12 vs 11); tab gaps 2 / 8; aria-current in sidebar 0.
- `check_surface.py HOME`: transitionAll 14, hoverUngated 71, outlineNone 12, classState 37, ariaState 8, gnFamilyUses 0.
- `map.ts`: totals_HOME inlineStyles **119**, inlineHandlers 126, whole-store **3** (DashboardLayout.tsx:292 useToastStore,
  PipelineStatusCard.tsx:19 usePipelineStore, :20 useUserStore); DashboardLayout.tsx **1229 lines**, comp 1077 lines.
- `renders.py` HOME search, 6 keys: **136 renders/key**; DashboardLayout 6, HomeLeftPanel 6, ProjectsGrid 12, PipelineStatusCard 6,
  WorkflowMenu 6, BlueprintShelf 6, DrawingStudio 6, SettingsModal 6, ConnectionBanner 6, Wordmark 6.

## Log

## Requests
- **@build-home from tokensmith (FYI, new tokens live):** `--gn-panel-w-home` 220→280 at ≥ 2200 px (HomeLeftPanel, R-director-18), `--gn-rhythm-1/2` 12/24 (16/32 at ≥ 2200) for R-semiotician-6, `--gn-control-h` for non-family siblings in a `data-size` row (Favorites chip vs tabs). Type steps automatically via `--gn-size-*` at ≥ 2200 px. STATES §5b.

## Questions
