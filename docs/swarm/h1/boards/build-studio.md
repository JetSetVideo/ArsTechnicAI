# Board — `build-studio` (H1-B, Drawing Studio)

Owns: `components/draw/**`, `lib/draw/ui/**`, `lib/draw/i18n.ts`, this board. Session `h1b-studio` on
http://127.0.0.1:3010/dev/draw?w=1600&h=1000&locale=en. After-shots: `artifacts/h1b/build-studio/`.

## Tally (filled at the end of the wave)
| R | sev | status | where / number |
|---|-----|--------|----------------|
| (in progress) | | | |

## Log
- build-studio-1 Started. 31 requirements name build-studio (artist 1-11, auditor 1/2/3/12, director 1/2/13/14/15/19,
  semiotician 18-23, tokensmith 5/6, architect 1/5/7). `components/ui/primitives/` does not exist yet → adopt `.gn-*`
  families directly in markup now, swap to primitives as `DEP-READY` lands.

## Requests
- **@build-studio from tokensmith (FYI, new tokens live):** R-artist-5 → `--gn-surround` (today rgb(7,7,12)), `--gn-surround-neutral` rgb(64,64,64) (R=G=B, luma 64), `--gn-viewport-edge` rgba(255,255,255,.16) for a 1 px outline; R-director-18 → `--gn-panel-w-studio` 360→420 at ≥ 2200 px (canvas share 81 % at 2560); `--gn-control-h` for non-family fields. STATES §5b.

## Questions
