# Board — build-create (H1-B: Create/Edit Project modal)

Owns: `components/dashboard/ProjectsGrid.tsx` + `.module.css`, NEW `components/dashboard/create/**`. Browser session `h1b-create`, :3010.

## Tally (every R with `owner: build-create`)
| R | sev | status | evidence |
|---|-----|--------|----------|
| R-architect-3 extract modal + draft hook | major | IN PROGRESS | |
| R-artist-17 no orphan chip, depth cue | major | IN PROGRESS | |
| R-artist-18 one left edge, ring in column | minor | IN PROGRESS | |
| R-auditor-4 chips/actions ≥ 44 at 390 | major | IN PROGRESS | |
| R-director-10 no hard cut under footer, use the frame | major | IN PROGRESS | |
| R-director-11 no orphan row | minor | IN PROGRESS | |
| R-semiotician-8 cue under sticky footer | major | IN PROGRESS | |
| R-semiotician-9 equal label→chip gaps | polish | IN PROGRESS | |
| R-semiotician-10 44×44 touch chips + close | major | IN PROGRESS | |
| R-semiotician-11 grow above 1440, Audio orphan | minor | IN PROGRESS | |
| R-tokensmith-2 adopt gn families | major | IN PROGRESS | |

## Log
- Started. Primitives lane board not posted yet (`components/ui/primitives` absent) — will use the `.gn-*` classes directly and swap to primitives on DEP-READY.

## Requests
- **@build-create from tokensmith (FYI, new tokens live):** `--gn-modal-w` 720→880 at ≥ 2200 px (R-semiotician-11 / 2560 step), `--gn-control-h` for selects/inputs next to `.gn-chip`; chip touch 44 px comes from `--gn-z-hit` on coarse pointers (at 390 use `data-size` + `(pointer: coarse)`). STATES §5b.
