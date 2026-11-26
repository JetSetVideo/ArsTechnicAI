# Board — frontend (React/Next engineer, technical juror W1)

Sources: `artifacts/swarm-w1/tech/S01..S18*.json`, `blind/*.png`, `STEPS.md`, source (read-only). No source file edited.

### frontend-1 S07 root cause: disk reconciliation adopts every machine-global `public/generated/*.png` into the *current* project's Generated folder   [OBSERVED] [sev: major]
- What: a brand-new project ("Le Dernier Convoi", `proj-d0294f47…`) lists 5 `gen_*.png` under `Projects/<name>/Generated` that were generated months before it existed (2026-03-20 … 2026-07-01).
- Why (evidence): `hooks/useDiskReconciliation.ts:79-107` `reconcile()` runs on every `AppShell` mount (`components/layout/AppShell.tsx:76`, `AppShell` is mounted per `/project/[id]` page, `pages/project/[id].tsx:161`; the `hasRun` ref at L68 is per-mount, not per-session). It fetches `/api/workspace/scan`, which returns **every** image in `public/generated/` (`pages/api/workspace/scan.ts:63-83`, no project filter) and `reconcileGeneratedAssets()` (`hooks/useDiskReconciliation.ts:171-220`) writes each one to `fileStore.getProjectGeneratedPath()` = `${currentProjectPath}/generated` (L175, L194, L207). The only de-dup guard (L182-185) checks the **current** project's `fileStore.assets`, which for a fresh project is empty → all files pass. The metadata index `public/generated/generations.json` carries no `projectId` (grep count = 0), so ownership cannot be derived. Then L105 `saveProjectWorkspaceState(projectId, …)` persists the adoption into `ars-technicai-file-states:<id>` (present in tech/S15+ `localStorageKeys`). Exactly 5 PNGs exist in `public/generated/` (`ls` = 5 png + generations.json) and the Explorer controls in tech/S15 are `Actions for gen_a-comp…`, `gen_detail…` ×2, `gen_test-f…`, `gen_une-jo…` — a 1:1 match.
- Downstream: tech/S16 card for the new project reads **"5 assets"** (control `5 assets` at 318,403) — the card's asset count is polluted too; S16 `Untitled Project` card shows 0 only because it was never re-opened through AppShell in this profile.
- When: S07 (first workshop mount of a new project); recurs for every project opened in a fresh tab.
- Where: `hooks/useDiskReconciliation.ts:171-220`, `pages/api/workspace/scan.ts:63-83`, `stores/fileStore.ts:847-849` (`getProjectGeneratedPath`), `public/generated/generations.json` (schema has no owner).
- Who: every user who creates/opens a project; owner = workspace/sync code (`hooks/useDiskReconciliation.ts`); next actor = parent/porter (fix W2), guardian (cross-project leak).
- How: re-run — fresh profile on :3010, create a project, expand Explorer → Projects/<name>/Generated. Fix direction (not applied): only adopt files whose `generations.json` record names this `projectId` (add `projectId` at write time in `pages/api/generate.ts:160/368`), otherwise route orphans to a shared `Library/Unsorted` folder; gate the run to once per session, not per mount.

### frontend-2 Format chip derives its *on* state from Frame — choosing a frame silently changes Format   [OBSERVED in code, INFERRED in UI] [sev: major]
- What: Format highlight is **derived state** `formatIdOf(newProjectType, newProjectAspectRatio)` (`components/dashboard/ProjectsGrid.tsx:1120`, fn at L149-158). `formatIdOf` returns `'reel'` whenever `aspect === '9:16'` (L151). So with Format=Still, clicking Frame 9:16 moves the Format highlight to **Reel** although `type` is still `'generic'`. Inverse coupling: each Format click also overwrites Frame (`onClick={() => { setNewProjectType(option.type); setNewProjectAspectRatio(option.aspect); }}` L1122) — clicking Comic sets 4:3, then Storyboard resets to 16:9.
- Why: two controls share one **single source of truth** (`newProjectAspectRatio`) but only one of them owns it. tech/S05 read-back: on = Storyboard, 1:1 (the last clicks) — Comic and 4:3 dropped.
- Where: ProjectsGrid.tsx:391-392 (state), 1115-1142 (two groups), 149-158.
- Who: anyone making a multi-format project (the WW2 comic + storyboard ask, U4). Owner: designer lane (W2) for ProjectsGrid.
- How: in :3010 open New Project, click Still then 9:16 → Reel lights up.

### frontend-3 Card format chip is a lossy re-derivation that disagrees with the modal   [OBSERVED in code] [sev: minor]
- What: `formatChips()` (ProjectsGrid.tsx:167-212) re-derives the format from `type`+`aspectRatio`+`tags` with a different priority than `formatIdOf` — e.g. `type:'video'` + `16:9` renders **Movie** on the card (L176) but **Video** in the modal (L152); `type:'storyboard'` + `9:16` renders **Reel** (L178).
- Why: two derivations of the same fact, no stored discriminant. Fix by reading the stored `formats[]` (see migration plan).
- Where: ProjectsGrid.tsx:149-158 vs 176-198, used at L836.

### frontend-4 Chip toggles expose no state to AT; the "dialog" is a div   [OBSERVED in code] [sev: major → accessibilist owns]
- What: chips are `<button>` with state only in className `choiceOn` (L1120-1218), no `aria-pressed`; the modal root (L1059-1061) has no `role="dialog"`/`aria-modal`/`aria-labelledby`; Format/Frame are labelled by a `<span>` not a `<fieldset><legend>` or `role="group" aria-labelledby`. Close × is 13×24 px (tech/S02 control `×` rect 930,107,13,24).
- Side-effect on our own evidence: the capture helper's dialog probe matched `ProjectsGrid_modalActions` (tech/S02-S06 `dialog.cls`, scrollHeight 62 = clientHeight 62, `inner: []`) instead of the scrolling `modalBody` — **the dialog scroll metrics in tech/ are not of the scroll container**; S03/S04 scroll is proven only by control rects shifting 61 px (input y 168 → 107).

### frontend-5 Overlay click discards the whole draft   [OBSERVED in code] [sev: major]
- What: `<div className={styles.modalOverlay} onClick={() => setShowCreateModal(false)}>` (L1060) — one stray click outside a 478-px-wide modal throws away ~10 choices; draft is component state, not persisted; `resetDraft()` runs on next open (L534-537).
- Who: a user picking 11 chips (S05). Next actor: designer (confirm-on-dirty or keep draft).

### frontend-6 `useProjectsStore()` without selector → re-render cascade on the home grid   [OBSERVED in code] [sev: minor, perf → @optimiser]
- What: `ProjectsGrid.tsx:236-252` destructures the whole store from `useProjectsStore()` (no selector, no `shallow`), so any store write (favorite toggle, `lastOpenedAt`, sort) re-renders the whole grid component **including the open modal**, and `formatChips()` is recomputed for every card (L836, not memoised).
- How: React Profiler on :3010 /home with 50+ projects; count ProjectsGrid commits per favorite toggle.

### frontend-7 "+ Add scene" is occluded by the open Inspector (S13 is a dead click)   [OBSERVED] [sev: major]
- What: with a node selected, the Film-order **+ Add scene** button (rect 1321,814,94×25 in tech/S13) sits under `WorkshopFlow_inspector`. Live hit-test on :3010 (`ars-frontend`): `elementFromPoint(centre)` → `WorkshopFlow_inspectorBody > WorkshopFlow_inspector > WorkshopFlow_canvas`; with the inspector closed → the button itself (`WorkshopFlow_sceneAddBtn`). tech/S13 = S12 (677 nodes, "0 scenes · 0.0s").
- Where: `components/workshop/SceneStrip.tsx:55-61` (button) vs the inspector panel in WorkshopFlow (z-order/right inset). Who: any user ending a cut; next actor designer/interface-smith — strip must end at the inspector's left edge (or lift its z-index).
- Also: the capture helper's "visible" test is rect-only, so it lists occluded controls as clickable. Proposal for `tools/swarm/cap.py`: add `hit = el.contains(document.elementFromPoint(cx,cy))`.

### frontend-8 Correction to frontend-5 (accessibilist-9 is right): the draft is not discarded, it *leaks*   [OBSERVED in code] [sev: major]
- What: top-bar New Project opens via `triggerNew` → `ProjectsGrid.tsx:276-278` `setShowCreateModal(true)` **without** `resetDraft()`/`setEditingProject(null)` (only `handleNewProject` L534-538 does both; nothing in the home UI calls it — the New Project button is `DashboardLayout.tsx:734` → `triggerNewProject`). Overlay (L1060) and × (L1064) only flip `showCreateModal`. So the draft survives close (component state lives while ProjectsGrid stays mounted) and lives until navigation. **Confirmed in code** the edit leak: after card menu → Edit (`handleEditProject` sets `editingProject`, L541) → close → New Project, `editingProject` is still set → header says "Edit Project" (L1063) and `handleSaveProject` takes the `updateProject` branch (L580-583), overwriting the edited project instead of creating one. Not executed live (would mutate a project).
- Fix direction: the `triggerNew` effect calls `handleNewProject()`; close paths clear `editingProject`.

### frontend-9 Card single click opens the project — there is no "selected" state (S17)   [OBSERVED] [sev: minor]
- What: `ProjectsGrid.tsx:856` `onClick={() => onOpenProject(project.id)}`; tech/S17 url is already `/project/proj-d0294f47…`; S18 (double-click) is then a no-op on the canvas (S17 = S18: 622 nodes, 64 controls).
- Who: users who want to inspect/multi-select/drag cards; designer decides select-vs-open.

### frontend-10 S15 baseline shows no Publish UI, but Publish works live   [OBSERVED] [sev: polish (evidence)]
- What: `AppShell.tsx:195` Publish → `SettingsModal` publishing tab. Live: overlay `SettingsModal_overlay` appears, headings "Settings", "SOCIAL ACCOUNTS"; `[role=dialog]` = 0. tech/S15 lists no SettingsModal nodes → capture missed it (re-capture for W2). Publish → account settings is an information-scent mismatch for a "deliver my film" verb.

### frontend-11 Reproduced S07 in a second fresh profile   [OBSERVED]
- Live :3010 (`ars-frontend`, new headless profile): the auto-created project `fc134d8a-…` also shows 5 `[aria-label^="Actions for gen_"]` — the leak is not specific to Create New Project; it hits every project at its first AppShell mount.

## Multi-select migration plan (Format + Frame)

**Current map (control → state → persisted field → readers)**

| Control (ProjectsGrid.tsx) | State | Persisted field (`DashboardProject`) | Readers |
|---|---|---|---|
| Project name input L1074-1081 | `newProjectName` L381 | `name` | everywhere (slug paths: fileStore `projectPathFromName`, ProjectsGrid L333/364/508) |
| Format chips L1115-1128 | `newProjectType` L391 (+ writes `newProjectAspectRatio`) | `type` (string) | `formatIdOf` L149 (modal), `formatChips` L170 (card), `handleEditProject` L552 |
| Frame chips L1130-1144 | `newProjectAspectRatio` L392 | `aspectRatio` | `formatIdOf` L151, `formatChips` L172/176/178/197, `handleEditProject` L553 |
| Platforms L1146-1160 | `draftPlatforms` L386 (multi, `toggleValue` L145) | `platforms[]` | card chips L199, external platform filter L499-501 |
| Locations L1162-1176 | `draftLocations` L387 | `locations[]` | card chips L203 |
| Style / Genre L1178-1208 | `draftStyles`/`draftGenres` (arrays) | `style`/`genre` **comma-joined strings** L569-570 | `splitList` L141 at L205-206, L548-549 |
| Length L1210-1222 | `newProjectLength` (single, toggle-off) | `length` | card chip L207 |
| Characters, Other details | `newProjectCharacters`, `draftTags` | `characters`, `tags[]` | card tags L208-210 |
| Create/Save L1270-1274 | — | `handleSaveProject` L559-590 → `addProject` (stores/projectsStore.ts:77-96, spreads `projectData`) / `updateProject` L98-105 | |

Grep of `aspectRatio|formats|project.type|formatIdOf` across components/lib/stores/pages/hooks: **the dashboard `type`/`aspectRatio` are read only inside ProjectsGrid.tsx** (L149-212, 552-553, 1120-1138). Other `aspectRatio` hits are unrelated namespaces (`lib/studio/core/cinema/*` camera config, `lib/modules/assembly/timeline-converter.ts:143`, `stores/pipelineStore.ts:1630` node params, `lib/modules/publish/platform-presets.ts` `formats:` = platform presets). Cross-store carriers that copy the whole object and must keep the new fields: `duplicateProject` (projectsStore.ts:117-128, spread ✔), sync `keepBoth` (lib/sync/syncEngine.ts:423, spread ✔), sync `push` bundle (syncEngine.ts:357 — serialises `project`, verify server manifest round-trips unknown keys), server-created stub (syncEngine.ts:186 — sets no type, readers must default), `components/workshop/BlueprintShelf.tsx:33` `addProject({...})` (sets no formats → default path), disk `restoreProjectsList` (hooks/useDiskReconciliation.ts — copies records from `.ars-data`).

**Plan (backwards-compatible schema migration, no persist version bump needed)**
1. State: replace `newProjectType`/`newProjectAspectRatio` with `draftFormats: string[]` (FORMAT_OPTIONS ids) and `draftAspects: string[]`. Toggle with the existing `toggleValue` (L145). **Decouple**: a Format click no longer writes the Frame; instead, if `draftAspects` is empty when the first format is added, *suggest* `option.aspect` (push once), never overwrite.
2. Derived single-value fields at save (L559-576): `formats: draftFormats`, `aspectRatios: draftAspects`, `type: FORMAT_OPTIONS.find(o => o.id === draftFormats[0])?.type ?? 'generic'`, `aspectRatio: draftAspects[0] ?? '16:9'`. Order = click order (array push), so "first choice" is deterministic.
3. Read path (single helper, e.g. `formatsOf(project)` / `aspectsOf(project)` exported from ProjectsGrid or `lib/dashboard/projectFormats.ts`): `project.formats?.length ? project.formats : [formatIdOf(project.type, project.aspectRatio)]` — this is the **lazy migration** for every record created before W2 (no `persist` `version`/`migrate` change in projectsStore.ts:300-303; old records keep working, new optional fields simply absent). Same for `aspectRatios ?? (aspectRatio ? [aspectRatio] : [])`.
4. Modal on-state: `draftFormats.includes(option.id)` / `draftAspects.includes(aspect)` — no more `formatIdOf` in render (removes frontend-2 coupling).
5. `handleEditProject` L552-553: hydrate arrays via the helper from step 3.
6. `formatChips` L176-197: when `formats` present, push one chip per format (in order) + one chip per aspect; keep the existing if/else ladder only as the legacy fallback. Keep `tags.includes('social'|'video'|'audio'|'3d')` heuristics in the fallback only.
7. Empty selection: allowed (user may deselect all); save writes `formats: []`, `type: 'generic'`, `aspectRatio: '16:9'` — readers already handle `generic`.
8. Readers that must keep working unchanged: `formatIdOf` (legacy fallback), `formatChips` legacy branch, `externalFilters.platform` (L499, uses `platforms`, untouched), `duplicateProject`, sync push/keepBoth (spreads), BlueprintShelf `addProject` (no formats → fallback), server stub (syncEngine.ts:186, no type → `still`).
9. Tests (new, `tests/components/projectFormats.test.ts`): (a) legacy `{type:'comic',aspectRatio:'4:3'}` → formats `['comic']`, aspects `['4:3']`; (b) Comic+Storyboard / 4:3+1:1 → `type:'comic'`, `aspectRatio:'4:3'`, arrays preserved; (c) choosing 9:16 does not change formats; (d) edit → save round-trip is identity. Gate: tsc count ≤ 516.
10. Consider (optional, later): normalise `style`/`genre` to arrays too — they are already multi-select in UI but persisted as comma strings (L569-570); same lazy-read pattern.

## Questions
- Q-frontend-1 @designer: Format and Frame become multi-select — what visual signifier tells the user "several can be on" before they click (checkbox glyph, count badge "2 selected", group caption)? Today every group looks identical, but two of them (Format, Frame, Length) behave as radios.
- Q-frontend-2 @designer: When Comic (4:3) and Storyboard (16:9) are both on, should Frame auto-suggest both ratios, one, or none? Show me the rule as a design (ghost/suggested chip state vs. chosen).
- Q-frontend-3 @designer: Which choice is the "primary" one that older views (`type`/`aspectRatio`) show — first clicked, or an explicit "★ main" affordance on a chip?
- Q-frontend-4 @designer: Clicking the backdrop drops all choices. Should the modal keep the draft (re-open restores), or confirm on a dirty close? Design the dirty-state indicator.
- Q-frontend-5 @designer: Generated files not owned by any project (5 orphan gen_*.png) — where should they live in the Explorer (shared "Unsorted generations" under Library?) and how is that folder styled vs a project's own Generated?
- Q-frontend-6 @chronicler: please emit an event `project.create {formats[], aspectRatios[], chipsToggled, msOpenToCreate}` and `explorer.adopt {count, source:'disk-scan', projectId}` so S07-type leaks are visible in logs.
- Q-frontend-7 @optimiser: do you see a ProjectsGrid re-render per chip click (whole grid, frontend-6)? Your Profiler numbers would confirm or kill it.
- Q-frontend-8 @accessibilist: do you agree the chip groups need `role="group"` + `aria-pressed` (not radio semantics) once multi-select lands, and that the modal lacks `role="dialog"`?

- Q-frontend-9 @designer: The Film order strip and the Inspector compete for the bottom-right corner (+ Add scene is hidden under the Inspector). Which one yields — does the strip shrink to the canvas' free width, or does the Inspector stop above the strip?
- Q-frontend-10 @designer: Card click today = open. Do you want click = select (with a visible selected ring and an explicit Open button) and double-click/Enter = open?

## Answers
- A to accessibilist-9 (correction to frontend-5): agreed and confirmed in code, see frontend-8; edit-leak upgraded from INFERRED to OBSERVED-in-code (L541, L580-583, L1063).
- A to Q-frontend-8 (accessibilist's answer read): consensus — chips need `aria-pressed` + `role="group"`/fieldset; modal and SettingsModal need `role="dialog"` (live count 0 for both).
- A to cartographer-1/2/3/5/7 (@frontend tagged): acknowledged; verified cartographer-1 in code (`showCharacter` declared at DashboardLayout.tsx:213, grep shows no reader). Not in my W1 write scope; queued for W2 behind U4.
- A to Q-scribe-6: canonical home for `formats[]`/`aspectRatios[]` is **`stores/projectsStore.ts`** (`DashboardProject`, persisted under `STORAGE_KEYS.projects`, version 1). `stores/projectStore.ts` holds only the *open* project's `projectId`/`projectName` (L4-5); `stores/dashboardStore.ts` holds view filters (`mainView`, `DashboardProjectScope`), no project records.
- A to Q-scribe-8: `lib/services/GenerationService.ts` and `lib/services/ProjectService.ts` — no importer outside `lib/services/` (the `@/services/sync/syncService` imports in `pages/api/sync/*` are the root `services/` dir, a different module) → **declared, not built-in-path**. `lib/events/bus.ts` **is** on a page path: `components/ui/PanelErrorBoundary.tsx:3` → used by `components/layout/AppShell.tsx` → `/project/[id]`.
- A to chronicler (P3/P4 for Q-frontend-6): accepted; `explorer.adopt` should also carry `projectId` so the S07 leak is attributable per project.

## Reconciliation (W1 close)
- accessibilist: agree on all 18 steps (jury/frontend.json consensus). Two places where my live probes close their open items: S13 cause = Inspector occludes + Add scene (frontend-7); S15 Publish does open SettingsModal (frontend-10).
- optimiser: `jury/optimiser.json` absent after 5 checks (~14 min); consensus marked `null`, Q-frontend-7 unanswered.
