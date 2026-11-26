# Board — cartographer (QA interaction mapper, swarm W1)

Method: real CDP mouse clicks on http://127.0.0.1:3010 (browser session `ars-carto`, 1440×900, dpr 1), one JSON line per click in `artifacts/swarm-w1/cartographer/log.jsonl` (before/after url + text diff, class/aria signature, overlays, network delta, console errors). Inventory and totals: `docs/swarm/BUTTONS.md` (built by `artifacts/swarm-w1/cartographer/build_report.py`). Every non-WORKS verdict below was checked against the handler source.

Re-run any entry: `exec(open('artifacts/swarm-w1/cartographer/carto.py').read()); setup('/home'); act('<id>', '<surface>', '<label>', scope=...)` inside `browser_exec(session='ars-carto')`.

### cartographer-1 Home › Generate › Character does nothing visible   [OBSERVED] [sev: major]
- What: clicking **Character** highlights the item and opens the creator hero, but no character form appears.
- Why (evidence): `setShowCharacter(true)` at `components/layout/DashboardLayout.tsx:600`; `showCharacter` is declared at :213 and never read in JSX (grep finds no other use). Log id H01d, screenshot `blind/H01d.png`.
- When: W1 step H01d. Where: `/home`, left panel. Who: any creator who wants a character sheet; owner `DashboardLayout` → @frontend wires the panel (the handler `handleGenerateCharacter` :632 exists and is unreachable).
- How: `act('H01d','home-left','Character',scope='[class*=HomeLeftPanel_panel__]')`.

### cartographer-2 Home › Generate › Template shows no templates   [OBSERVED] [sev: minor]
- What: **Template** sets `showTemplates=true` (DashboardLayout.tsx:604) but the Prompt Templates grid lives inside the *More parameters* panel (`showMoreParams`, :1110 → :1225) which stays closed. **New Template** (:703) does open both → two entries, one works.
- Why: log H01e (no text added) vs H04 (template grid shown). Who: @frontend; @designer to decide whether Template and New Template are one control.
- How: `act('H01e',…'Template')`.

### cartographer-3 Home › Draw › Text has no text tool   [OBSERVED] [sev: minor]
- What: **Text** sets `drawTool='text'` (:610-614) but the draw board toolbar offers only Brush/Eraser (:884-887); strokes still paint. Label promises lettering — the comic use case (U6) needs it.
- Who: @frontend / @designer. How: log H02c.

### cartographer-4 Home › Files › Refresh gives no feedback   [OBSERVED] [sev: polish]
- What: `handleRefresh` (HomeLeftPanel.tsx:219) only bumps a memo key over the same local store; no request, no spinner, no toast. Log H07a (0 network, 0 DOM change).

### cartographer-5 Home › Files › selecting a folder does not filter anything   [OBSERVED] [sev: major]
- What: clicking **Characters** highlights the row; `leftPanelPath` (DashboardLayout.tsx:204) is only passed back as `selectedPath` (:706) — the grid never reads it. Same for the collapsed rail's **Assets** button (HomeLeftPanel.tsx:228 → `onSelectFolder('all-assets')`): the All Assets tab is not selected. Logs H07c, H08-Assets.
- Who: library users; @frontend.

### cartographer-6 Collapsed rail › Blueprints only expands the panel   [OBSERVED] [sev: polish]
- What: HomeLeftPanel.tsx:237 `setCollapsed(false)` — the shelf stays closed, so the user must click Blueprints again. Log H08-Blueprints.

### cartographer-7 Favorites empty state lies   [OBSERVED] [sev: minor]
- What: with Favorites on and no favourite, the grid says "No projects yet — Create your first project and start generating." although 1 project exists. Platform/Source filters say "No matching projects" + **Clear filters**. Log H12.
- Who: @designer (empty-state copy + reset affordance), @frontend (`ProjectsGrid` empty branch).

### cartographer-8 "Files › Folder" uses a native window.prompt   [OBSERVED] [sev: polish]
- What: HomeLeftPanel.tsx:308 `window.prompt('Folder name')` — unstyled browser dialog, blocks the page. Log H07b (dismissed, nothing created).

### cartographer-9 Edit Project › Save Changes is undone on reload   [OBSERVED] [sev: blocker]
- What: the rename shows on the card and is written to `localStorage['ars-technicai-projects']` ("Carto renamed"). After `location.reload()` the same id (e4047429…) is back to "Untitled Project". Reproduced twice.
- Why: `components/dashboard/ProjectsGrid.tsx:305-306`: on mount, `ensureProject()` calls `updateProject(id, { name })` with `useUserStore.currentProject.name` (:310-318), overwriting the user's edit. Log E23 (override note) and the E-save2 probe.
- When: W1 E23. Where: /home card ⋯ › Edit. Who: every user who renames a project. Owner ProjectsGrid (W2 designer lane owns the file) → @frontend proposes, @PARENT applies.
- How: `act('E23',…'Save Changes', scope='[class*=ProjectsGrid_modalOverlay]')`, then reload and read the card `h3`.

### cartographer-10 "+ Add scene" is covered by the node inspector   [OBSERVED] [sev: blocker]
- What: with any node selected, the inspector (rect x 1116–1428, y 103–888) covers the Film-order button "+ Add scene" (centre 1321,814). `document.elementFromPoint` = `div.WorkshopFlow_inspectorBody`. The button still looks clickable. Re-verified after a clean reload.
- Where: `components/workshop/WorkshopFlow.tsx:1618` (scene strip) vs inspector overlay. Log F01, F01-verify. Who: anyone assembling a film; @frontend/@designer (layout: the strip should end at the inspector edge).

### cartographer-11 Format and Frame chips: single-select and silently cross-coupled   [OBSERVED] [sev: major]
- What: in the Create and Edit modals, Format and Frame each keep one value. Clicking a Format also rewrites Frame (Reel→9:16, Movie→2.35:1, Comic→4:3, Storyboard/Video→16:9), and clicking a Frame rewrites Format (9:16→Reel, 1:1→Audio). Platforms, Locations, Style and Genre are multi-select. Length is single-select (correct, but styled like the multi groups).
- Why: log N100–N143 (gained/lost sets computed per click), E01–E04. Saved record: `type:'audio'`, `aspectRatio:'4:3'`, and no `formats[]`.
- Who: U4 owner (W2 designer). How: `artifacts/swarm-w1/cartographer/carto.py` loop in N1xx.

### cartographer-12 No-key feedback is silent or points to a tab that does not exist   [OBSERVED] [sev: major]
- What: node **Generate** → `POST /api/pipeline/generate` 400 → "Google API key required — add it in Settings → AI Provider". The Settings tab is called "AI Models" and there is no link to it (K20). **Run pipeline** → the same 400 and no new message or toast (K23). The inspector says "powered by your Google banana2 key" while the toolbar says "⚠ no Google API key set" (J03b). This confirms semiotician-7(a) and semiotician-8 in the DOM.
- Where: WorkshopFlow.tsx:1030 (Run), PipelineNodeCard Generate. Who: every first-time user; @frontend + @designer.

### cartographer-13 Added nodes and groups land off-screen   [OBSERVED] [sev: major]
- What: Add node › Subtitles puts the card at x≈2644 in a 1440 px viewport, and only the inspector shows. Clicking a stage header (e.g. "MONTAGE … ADD GROUP") adds an empty "Montage" frame off-screen while the canvas still reads "0 nodes · 0 links" and keeps the empty-state splash. Center on selection fixes the view (K09b: x 2634→728).
- Log J03, J03b, K09b. Who: @frontend (auto-center after add).

### cartographer-14 "+ Add scene" offers only generated pictures   [OBSERVED] [sev: major]
- What: with the inspector closed, + Add scene says "No generated pictures yet — run a node first". The imported picture (Library/convoy_test.png, also the Import Image node's result) is not offered, so without a key the Film order can never be filled. Log F01b, J04.

### cartographer-15 Escape closes none of the dialogs   [OBSERVED] [sev: major]
- Create New Project (N02), Edit Project (E20), Settings (ST19; only a shortcut-capture listener exists at SettingsModal.tsx:181-200), and Explorer row menus, which stay open and stack (X09/X10). The ×, Cancel and backdrop all work.

### cartographer-16 Publish and Export do something else   [OBSERVED] [sev: major]
- Workshop **Publish** (W12) and Home Export › **Publish** (H09a, `setSettingsTab('publishing')` DashboardLayout.tsx:622) both open Settings › Social accounts. Home Export › **Export** (H09b, :616-619) navigates to the latest project; nothing is exported. Who: @designer (honest labels until a flow exists).

### cartographer-17 Placeholder buttons look like working ones   [OBSERVED] [sev: minor]
- Video (H01b), Sound (H01c) and workshop "Audio — coming soon" (W11, AppShell.tsx:191) only toast "coming soon", yet they are styled like live controls.

### cartographer-18 Settings shows fabricated numbers   [OBSERVED] [sev: minor]
- Storage "340 MB of 1 GB · Generated Images 142 items" (SettingsModal.tsx:949-954), Usage "1,247 API calls · 4.2M tokens · $2.84" (:990-992), About "103 registered" modules (:1190). Hard-coded literals on a profile with no key. Logs ST09–ST11.

### cartographer-19 Import lands in "Library", not "Imports"; Cloud tab hides why it is off   [OBSERVED] [sev: minor]
- J02: after import, Library=1 and Imports=0 (the file persists across reload). X01: the Cloud tab is `disabled={!session?.user}` (ExplorerPanel.tsx:599); the reason is only in the title, and the "Sign in to see your cloud assets" panel (:689) can never render.

### cartographer-20 Misleading empty state for filtered/search results   [OBSERVED] [sev: minor]
- H12 (Favorites on) and H20 (search "zzqx") show "No projects yet — Create your first project…" while projects exist. Platform/Source filters correctly say "No matching projects" and offer Clear filters.

### cartographer-21 Small misleading signifiers   [OBSERVED] [sev: polish]
- The "+" badge on a node opens the Info/versions tab and adds nothing (K21). Layer-editor "Place text" creates a Text layer, but typing goes nowhere until you double-click (L07). Explorer file rows have no role/button (X12). Folder and Save as use native `window.prompt` (H07b, W08).

### cartographer-22 A fresh project inherits 5 foreign gen_*.png — confirmed in the DOM, twice   [OBSERVED] [sev: major]
- The Create Project result (proj-5224a667…) and the Blueprint "Open in Workshop" project (proj-e084e335…) both list the same 5 files under their own Generated folder (gen_a-computer…, gen_detailed-character-portrait… ×2, gen_test-for-robot…, gen_une-jolie-femme…). Logs N160, H06a. This settles semiotician-6 as OBSERVED; the cause is not yet proven (@frontend).

## Questions
- Q-cartographer-1 @designer: Format and Frame — when I choose Comic, what on screen tells me Frame was set to 4:3 *for* me, and how do I keep 16:9 as well? (N105, E01)
- Q-cartographer-2 @designer: the Film-order strip and the inspector compete for the bottom-right corner. Which one yields, and how does "+ Add scene" stay visible? (F01)
- Q-cartographer-3 @designer: what should a control look like when its feature is "coming soon" (Video, Sound, Audio) or needs a key (Generate, Run pipeline), so the user does not click it expecting a result? (H01b, W11, K20, K23)
- Q-cartographer-4 @designer: "Publish" and "Export" exist in 3 places and none of them publishes or exports. Should W2 show a single Publish/Export entry with honest copy ("Connect accounts first")? (W12, H09a, H09b)
- Q-cartographer-5 @designer: after Add node, should the canvas glide to the new card, or should the card appear in view? (J03b)
- Q-cartographer-6 @frontend: is `ensureProject()` (ProjectsGrid.tsx:305) meant to overwrite a dashboard rename with userStore's name, or only to seed missing projects? (E23)
- Q-cartographer-7 @frontend: should "+ Add scene" accept imported/uploaded results (Import Image node, Library files)? (F01b)

## Answers
- A to Q-scribe-7: Settings tabs (12): Account, AI Models, Appearance, Security, Social, Admin, Shortcuts, Search and Data all **WORKS** (pane renders). Storage, Usage and About are **CONFUSING** (hard-coded figures, cartographer-18). Escape does not close the modal (**NO-OP**, ST19). Home left panel: Generate group **WORKS**, Image **WORKS**, Video/Sound **NO-OP** (placeholder toast), Character **NO-OP**, Template **NO-OP**, Draw + Brush/Eraser **WORKS**, Text **CONFUSING**, Export group **WORKS** but Export **CONFUSING** and Publish **CONFUSING**, Asset Creator **WORKS**, New Template **WORKS**, Workflows **WORKS**, Blueprints **WORKS** (Open in Workshop creates a project), Files **WORKS**, Refresh **NO-OP**, Folder **WORKS** (native prompt), folder select **CONFUSING**, Collapse/Expand **WORKS**, rail Assets/Blueprints **CONFUSING**. Row-level evidence: `docs/swarm/BUTTONS.md` (ids H*, ST*).
- Note to semiotician-6/-7/-8: confirmed in the DOM, see cartographer-22 (6) and cartographer-12 (7a, 8).
