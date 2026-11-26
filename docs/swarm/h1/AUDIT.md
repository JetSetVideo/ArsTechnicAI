# H1 AUDIT — sibling variance (H1), equal spacing (H5), screen sizes (H6)

Lane `auditor`. Run 2026-11-26 on http://127.0.0.1:3010, sessions `h1-audit` / `h1-audit-2`. 4 surfaces × 6 sizes × 3 tools = 72 raw JSON files in `artifacts/h1/auditor/`.

## Re-run recipe (every builder, one line)
In `browser_exec` (any session, server :3010):
```python
import os; exec(open(os.path.expanduser('~/Desktop/ArsTechnicAI/tools/swarm/audit/run.py')).read()); print(audit('STUDIO', out=OUT+'/after'))   # HOME | CREATE | SHOP | STUDIO; sizes=[390,1440] to narrow
```
then `cd ~/Desktop/ArsTechnicAI && python3 tools/swarm/audit/report.py --dir artifacts/h1/auditor/after` (prints totals, writes `after/REPORT.md` + `after/totals.json`).
One tool on the current page: `measure('siblings'|'spacing'|'breakpoints', root='[role=dialog]', min_target=44)` returns the dict.
`audit('SHOP')` creates a Storyboard project if the profile has none, skips the tour, selects a node and checks the inspector is open (`inspectorOpen` is recorded in every SHOP JSON).

## Method
- **Role key** (common.js): `tag + [role] + first CSS-module class stem` (`File_stem__hash` → `stem`), e.g. `button.tbtn`, `button[radio].chip`. Visible = rect > 0.5 px, not `visibility:hidden`/`display:none`, opacity > 0.01. SVG internals skipped.
- **siblings.js** (H1): every parent with ≥ 2 visible children; per same-role group, for 28 computed properties (font-size/weight/family, line-height, letter-spacing, color, background-color, 4 border widths, border colour, 4 radii, 4 paddings, height, min-height, box-shadow, opacity, text-decoration-line, text-transform, row/column-gap) each difference is classified:
  **STATE** = uniform inside every ARIA/data state subgroup (`aria-pressed|selected|current|checked|expanded`, `data-state|active|selected|on`, `:disabled`, `:focus`) → tokensmith input;
  **VARIANT** = explained by an extra modifier class (`classState` = the modifier name looks like a state: active/on/selected/open… → state carried by a class, not an attribute);
  **DATA** = explained by a short `data-*` value or an inline style (semantic encoding, e.g. lane colour);
  **UNEXPLAINED** = differs among siblings with the same state, modifiers and data. Score = Σ unexplained props (height counts 0.5 because content can drive it).
- **spacing.js** (H5): every flex/grid container; runs of ≥ 3 DOM-adjacent same-role children (another visible sibling breaks the run), split into lines; gap = next leading edge − previous trailing edge (`getBoundingClientRect`); **FAIL = spread > 1 px on one line**; `declared` = `gap` / non-start `justify-content` / equal `fr` tracks. Same-role children separated by other siblings are reported as `grouped` (rhythm info, never FAIL).
- **breakpoints.js** (H6) at 390×844 dpr2 mobile+touch, 768×1024 dpr2 mobile+touch, 1280×800, 1440×900, 1920×1080, 2560×1440 (resize in place, surface state kept): document horizontal overflow + outermost culprits not contained by a fitting clip ancestor; clipped text (own text node, overflow clipped, scroll > client; ellipsis flagged); controls (button, a[href], inputs, select, textarea, summary, ARIA widget roles, tabindex ≥ 0) — **occluded** ones (centre hit-test lands elsewhere, e.g. behind the modal) skipped; **clipped** = < 98 % of the box visible after clip ancestors + viewport (`scrollable` flag when an ancestor scrolls); **off-screen** = 0 % visible with no scrolling ancestor (unreachable); **small** = < 24 px (< 44 px at 390) with WCAG 2.5.8 spacing exception (24/44 px circle free of other targets, centres ≥ min apart for two undersized neighbours); canvas content (`WorkshopFlow_scene`) counted apart because it scales with zoom; **order** = inversions among the first 20 on-screen controls, counted only between pairs in the same row band (LTR) or the same column (top→bottom).
- `report.py` computes every total below from the JSON; nothing is counted by hand. Crops: `Page.captureScreenshot` with `clip` (CSS px).

## Headline (Σ over 24 runs, from `artifacts/h1/auditor/totals.json`)
- **H5 spacing: 0 FAIL in 149 strict runs** — every same-role run measured is equal within 1 px and declares `gap`. Gaps are clean; what is not clean is *rhythm between groups* (SHOP toolbar 20.19 / 5.59 / 52.78 px, off any grid, no declared rule) and 6 containers without a rule (STUDIO `rowBtns`, gap 0 — buttons touching).
- **H1 siblings: 83 unexplained property differences (76 groups)**; most are content-driven container heights (explorer tree items, inspector sections, create fieldsets) and are **kept with that reason**. Real token drift: SHOP `button.WorkshopFlow_tbtn` 3 heights (26.19 / 27.19 / 28.19 px) among 8 toolbar buttons; `inspectorClose` 22 vs 23 px; `TopBar_section` gap 8 vs 16 px; STUDIO `fieldWide` 28 vs 30 px; at 390 the SHOP toolbar adds 3 backgrounds + 4 colours unexplained by any state marker.
- **State is carried two ways**: STUDIO uses ARIA (17 STATE props / size, 0 class-state); HOME + SHOP use class modifiers (`tabActive`, `active`, `deckTabActive`, `portOn`) — **210 class-carried state props, 0 ARIA-carried** on those two surfaces.
- **H6 breakpoints**: no document-level horizontal scroll anywhere (roots clip), but **STUDIO@390 is broken**: grid `56px 0px 300px` → the drawing canvas is **0 px wide** (viewport 2×746), header `scrollWidth 640` in 372 px, 9 controls unreachable (EN, FR, Add to results, Close studio, Zoom out/in, Fit, 100 %). 14 off-screen chrome controls total, 79 clipped controls (non-scroll), 157 chrome targets < 24/44 px of which 22 lack the spacing exception (CREATE@390 ×10, STUDIO@390 ×12).

## Ten worst groups — crops (`artifacts/h1/auditor/crops/`)
| crop | selector | unexplained props | verdict |
|---|---|---|---|
| studio-390-bp1.png (+ studio-390-full.png) | `header.DrawingStudio_header` @390 | overflow 640/372, canvas column 0 px | **blocker** (DOM + crop agree: "Not saved ye…" cut, actions gone) |
| shop-1440-sib4.png | `button.WorkshopFlow_tbtn___oo5i` ×8 | height 26.19/27.19/28.19 | drift — R-auditor-6 |
| shop-1440-sib1.png | `div.TopBar_section__wCTku` ×2 | row-gap, column-gap 8 vs 16 | drift or reason — R-auditor-11 |
| create-390-bp2/3.png | `button.ProjectsGrid_choice…` @390 | 32 px tall (< 44 coarse) | R-auditor-4 |
| shop-390-bp1..3.png | SHOP top bar / inspector @390 | Open search 53 %, Layers 51 %, Generate 35 %, Publish off-screen | R-auditor-5 |
| home-390-bp1/2.png | `button.searchToggle`, `panelCollapsed` icons @390 | 40 % / 90 % visible | R-auditor-9 |
| studio-1440-sib2/3.png | `div.DrawingStudio_fieldWide__id50P` | height 28 vs 30 | R-auditor-12 |
| home-1440-sib1.png | lane legend `span` ×9 (no module class) | background-color ×9, no data-* | R-auditor-13 |
| shop-1440-sib2/3.png | `div.ExplorerPanel_treeItem__CU_kT` | height 46 vs 276/414 | **kept**: content-driven (expanded folder) |
| create-1440-sib1/2.png, studio-1440-sib1.png | `label.field`, `fieldset.group`, `div.row2` | height | **kept**: content-driven (textarea vs input; 8 vs 5 chips) |

## Known limits
- HOME was measured with the agent profile's data (2–3 projects, no assets); denser grids may add groups. HOME numbers depend on that data:
  a later re-run after the headless profile lost its projects gave 5 role groups / 8 small chrome controls @1440 (vs 8 / 10) — builders
  must compare HOME before/after on the same project list (create 2 projects first, as `reach_shop()` does). SHOP = one Storyboard graph, node selected, inspector open at every size (verified flag). CREATE scoped to `[role=dialog]` for siblings/spacing; breakpoints use the whole page with occluded controls skipped.
- CREATE@1280 order inversions (2) = the `Sources` section partly under the sticky footer while scrolled — scroll artefact, not a DOM-order fault.
- Hover/focus/active states are not exercised (rest state only); tokensmith owns the state table.

<!-- REPORT:start -->
## Totals (computed by `tools/swarm/audit/report.py` from the raw JSON)

| surface@w | unexplainedGroups | unexplainedProps | classStateProps | stateProps | spacingFails | spacingNoRule | hOverflow | overflowCulprits | offscreenChrome | clippedControlsNonScroll | clippedTextNoEllipsis | smallChrome | smallNoException | orderInversions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| HOME@390 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 1 | 0 | 0 |
| HOME@768 | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 1 | 0 | 0 |
| HOME@1280 | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 |
| HOME@1440 | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 |
| HOME@1920 | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 |
| HOME@2560 | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 |
| CREATE@390 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 11 | 10 | 0 |
| CREATE@768 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 |
| CREATE@1280 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| CREATE@1440 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| CREATE@1920 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| CREATE@2560 | 2 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| SHOP@390 | 7 | 9 | 30 | 0 | 0 | 0 | 0 | 0 | 4 | 5 | 0 | 4 | 0 | 0 |
| SHOP@768 | 6 | 7 | 30 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 2 | 0 | 0 |
| SHOP@1280 | 7 | 8 | 33 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 |
| SHOP@1440 | 7 | 8 | 33 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 |
| SHOP@1920 | 7 | 8 | 33 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 |
| SHOP@2560 | 7 | 8 | 33 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 |
| STUDIO@390 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 8 | 9 | 7 | 0 | 17 | 12 | 1 |
| STUDIO@768 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 0 | 1 | 7 | 0 | 0 | 0 | 0 |
| STUDIO@1280 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| STUDIO@1440 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| STUDIO@1920 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| STUDIO@2560 | 3 | 3 | 0 | 17 | 0 | 1 | 0 | 0 | 0 | 8 | 0 | 1 | 0 | 0 |
| **Σ all 24 runs** | **76** | **83** | **210** | **102** | **0** | **6** | **0** | **8** | **14** | **79** | **0** | **157** | **22** | **3** |

## HOME

### Sibling variance — UNEXPLAINED (same role, same state, same modifiers, same data-*)

| selector (child) | parent path (tail) | primitive | n | property | values×count | examples | sizes |
|---|---|---|---|---|---|---|---|
| `span` | `main#content-grid-main-scrollable.main > div > div > div` | — | 9 | background-color | color(srgb 0.960784 0.619…×1 / color(srgb 0.388235 0.4 0…×1 / color(srgb 0.133333 0.772…×1 / color(srgb 0.054902 0.647…×1 | Moodboard: 2 nodes, Script: 4 nodes | 768,1280,1440,1920,2560 |

### State differences @1440 (for tokensmith)

| selector | carried by | state keys | properties that change |
|---|---|---|---|
| `button.DashboardLayout_tab__BVPpS` | class modifier | 'tabActive' vs '' | background-color, border-top-color, color |

### Spacing (H5) @1440 — same-role runs in flex/grid

| container | child role | primitive | axis | gaps (px) | spread | rule declared | FAIL |
|---|---|---|---|---|---|---|---|
| `bodyWrap > div.panelCollapsed > div.collapsedIcons` | `button` | Button | column | [4, 4, 4] | 0 | gap:4px | ok |
| `ontent-grid-main-scrollable.main > div > div > div` | `span` | — | row | [4, 4, 4, 4, 4, 4, 4, 4] | 0 | gap:4px | ok |
| `main#content-grid-main-scrollable.main > div > div` | `span` | — | row | [14, 14, 14] | 0 | gap:14px | ok |
| `div#faceted-filter-chips-row.filterChipsRow` | `div.filterDropWrap` | — | row | [6, 6] | 0 | gap:6px | ok |
| `id-main-scrollable.main > div.container > div.grid` | `div[button].projectCard` | Panel | row | [16, 16, 16] | 0 | gap:16px, equal-tracks:329px 329px 329px 329px | ok |

### Breakpoints (H6)

| w | h-overflow | off-screen chrome controls | clipped controls (non-scroll) | controls < target (no spacing exception) | order inversions |
|---|---|---|---|---|---|
| 390 | no | 0 | 6: Open search 40%, Expand panel 90%, Assets 90%, Asset Creator 90%, Templates 90% | 1 (<44) / **0** | 0 |
| 768 | no | 0 | 6: Open search 40%, Expand panel 90%, Assets 90%, Asset Creator 90%, Templates 90% | 1 (<24) / **0** | 0 |
| 1280 | no | 0 | 0 | 10 (<24) / **0** | 0 |
| 1440 | no | 0 | 0 | 10 (<24) / **0** | 0 |
| 1920 | no | 0 | 0 | 10 (<24) / **0** | 0 |
| 2560 | no | 0 | 0 | 10 (<24) / **0** | 0 |

## CREATE

### Sibling variance — UNEXPLAINED (same role, same state, same modifiers, same data-*)

| selector (child) | parent path (tail) | primitive | n | property | values×count | examples | sizes |
|---|---|---|---|---|---|---|---|
| `fieldset.ProjectsGrid_group__lpku5` | `div#np-outputs-body.sectionBody` | Section | 3 | height | 183.5px×1 / 99.5px×2 | Format PICK ANY T…, Frame · aspect PI… | all 6 |
| `label.ProjectsGrid_field__kWujM` | `ity-body.sectionBody > div.identityGrid > div.identityFields` | Field | 2 | height | 84px×1 / 102.5px×1 | PROJECT NAME Opti…, LOGLINE One or tw… | all 6 |

### State differences @1440 (for tokensmith)

None.

### Spacing (H5) @1440 — same-role runs in flex/grid

| container | child role | primitive | axis | gaps (px) | spread | rule declared | FAIL |
|---|---|---|---|---|---|---|---|
| `ner > div.modalOverlay > div.modal > div.modalBody` | `section.section` | Section | column | [12, 12, 12, 12, 12, 12] | 0 | gap:12px | ok |
| `div#np-outputs-body.sectionBody` | `fieldset.group` | Section | column | [14, 14] | 0 | gap:14px | ok |
| `body.sectionBody > fieldset.group > div.choiceGrid` | `button.choice` | Chip | row | [8, 8, 8, 8, 8, 8] | 0 | gap:8px | ok |
| `body.sectionBody > fieldset.group > div.choiceGrid` | `button.choice` | Chip | row | [8, 8, 8, 8, 8] | 0 | gap:8px | ok |
| `body.sectionBody > fieldset.group > div.choiceGrid` | `button[radio].choice` | Chip | row | [8, 8, 8, 8, 8] | 0 | gap:8px | ok |

### Breakpoints (H6)

| w | h-overflow | off-screen chrome controls | clipped controls (non-scroll) | controls < target (no spacing exception) | order inversions |
|---|---|---|---|---|---|
| 390 | no | 0 | 6: Open search 40%, Expand panel 90%, Assets 90%, Asset Creator 90%, Templates 90% | 11 (<44) / **10**: Still 65×32, Reel 69×32, Movie 79×32, Video 77×32, Script 78×32 | 0 |
| 768 | no | 0 | 6: Open search 40%, Expand panel 90%, Assets 90%, Asset Creator 90%, Templates 90% | 0 (<24) / **0** | 0 |
| 1280 | no | 0 | 0 | 0 (<24) / **0** | 2: [['Sources Optional', 'Cancel', 'col'], ['Sources Optional', 'Create Project', 'col']] |
| 1440 | no | 0 | 0 | 0 (<24) / **0** | 0 |
| 1920 | no | 0 | 0 | 0 (<24) / **0** | 0 |
| 2560 | no | 0 | 0 | 0 (<24) / **0** | 0 |

## SHOP

### Sibling variance — UNEXPLAINED (same role, same state, same modifiers, same data-*)

| selector (child) | parent path (tail) | primitive | n | property | values×count | examples | sizes |
|---|---|---|---|---|---|---|---|
| `div.ExplorerPanel_treeItem__CU_kT` | ` > div.treeItem > div.children > div.treeItem > div.children` | LayerRow | 2 | height | 46px×1 / 276px×1 | Exports 0, Generated 5 gen_a… | all 6 |
| `div.ExplorerPanel_treeItem__CU_kT` | `div#explorer-file-tree-virtualized.tree` | LayerRow | 4 | height | 46px×3 / 414px×1 | Imports 0, Projects 1 Untitl… | all 6 |
| `div.TopBar_section__wCTku` | `header#topbar-app-header-workspace.topBar` | Section | 2 | column-gap | 8px×1 / 16px×1 | Ars Technic AI Un…, #1 | all 6 |
| `div.TopBar_section__wCTku` | `header#topbar-app-header-workspace.topBar` | Section | 2 | row-gap | 8px×1 / 16px×1 | Ars Technic AI Un…, #1 | all 6 |
| `div.WorkshopFlow_field__0b_9K` | `div.canvas > div.inspector > div.inspectorBody > div.section` | Field | 5 | height | 73.3438px×2 / 48.3438px×1 / 46.3438px×2 | Theme / subject, Genre Drama Comed… | all 6 |
| `div.WorkshopFlow_section___KF0c` | ` > div.wrap > div.canvas > div.inspector > div.inspectorBody` | Section | 3 | height | 359.719px×1 / 44px×2 | CONCEPT 5 Theme /…, STYLE 4 | all 6 |
| `button.WorkshopFlow_inspectorClose__XCVGg` | ` div.wrap > div.canvas > div.inspector > div.inspectorHeader` | IconButton/ToolButton | 2 | height | 22px×1 / 23px×1 | Delete node, Close | 1280,1440,1920,2560 |
| `button.WorkshopFlow_tbtn___oo5i` | `ShellWorkspaceRegion > div.mainArea > div.wrap > div.toolbar` | IconButton/ToolButton | 8 | height | 26.1875px×1 / 28.1875px×1 / 27.1875px×6 | Run pipeline, Workflows | 1280,1440,1920,2560 |
| `b` | ` > div.sceneStrip > div.sceneStripBody > div.sceneStripEmpty` | — | 2 | height | 30.6875px×1 / 15.3438px×1 | + Add scene, Info | 390,768 |
| `button.WorkshopFlow_tbtn___oo5i` | `ShellWorkspaceRegion > div.mainArea > div.wrap > div.toolbar` | IconButton/ToolButton | 8 | background-color | rgba(0, 0, 0, 0)×1 / rgb(26, 26, 31)×6 / rgb(34, 34, 40)×1 | Run pipeline, Workflows | 390 |
| `button.WorkshopFlow_tbtn___oo5i` | `ShellWorkspaceRegion > div.mainArea > div.wrap > div.toolbar` | IconButton/ToolButton | 8 | color | rgb(4, 19, 26)×1 / rgb(161, 161, 170)×5 / rgb(250, 250, 250)×1 / rgb(248, 113, 113)×1 | Run pipeline, Workflows | 390 |

### State differences @1440 (for tokensmith)

| selector | carried by | state keys | properties that change |
|---|---|---|---|
| `button.SearchBar_scopeButton__253mg` | class modifier | 'active' vs '' | background-color, border-top-color, color |
| `button.ExplorerPanel_tab__7E_Go` | class modifier | 'tabActive' vs '' | border-top-color, color, opacity |
| `div.WorkshopFlow_port__5igob` | class modifier | 'portIn' vs 'portOn portOut' | background-color, border-top-color |
| `div.WorkshopFlow_port__5igob` | class modifier | 'portIn portOn' vs 'portIn' vs 'portOn portOut' | background-color, border-top-color |
| `div.WorkshopFlow_port__5igob` | class modifier | 'portIn portOn' vs 'portOut' | background-color, border-top-color |
| `div.WorkshopFlow_port__5igob` | class modifier | 'portIn portOn' vs 'portOn portOut' | background-color, border-top-color |
| `div.WorkshopFlow_port__5igob` | class modifier | 'portIn portOn' vs 'portIn' vs 'portOut' | background-color, border-top-color |
| `button.WorkshopFlow_deckTab__nYrOK` | class modifier | 'deckTabActive' vs '' | background-color, border-top-color, color |

### Spacing (H5) @1440 — same-role runs in flex/grid

| container | child role | primitive | axis | gaps (px) | spread | rule declared | FAIL |
|---|---|---|---|---|---|---|---|
| `paceRegion > div.mainArea > div.wrap > div.toolbar` | `button.tbtn` | IconButton/ToolButton | row (grouped by div.addMenuWrap,div.divider) | [20.19, 20.19, 5.59, 52.78, 5.59, 471.36, 5.59] | 465.77 | — | ok |
| `iv.wrap > div.canvas > div.inspector > div.insTabs` | `button.deckTab` | Tabs | row | [3, 3, 3] | 0 | gap:3px | ok |

### Breakpoints (H6)

| w | h-overflow | off-screen chrome controls | clipped controls (non-scroll) | controls < target (no spacing exception) | order inversions |
|---|---|---|---|---|---|
| 390 | no | 4: Publish@x400, @x111, Params@x75, Retouch@x151 | 5: Open search 53%, Audio — coming … 98%, Layers 51%, Generate 35%, Add scene 74% | 4 (<44) / **0** | 0 |
| 768 | no | 0 | 4: Open search 53%, Fold Storyboard 2%, + 60%, + 60% | 2 (<24) / **0** | 0 |
| 1280 | no | 0 | 0 | 20 (<24) / **0** | 0 |
| 1440 | no | 0 | 0 | 20 (<24) / **0** | 0 |
| 1920 | no | 0 | 0 | 20 (<24) / **0** | 0 |
| 2560 | no | 0 | 0 | 20 (<24) / **0** | 0 |

## STUDIO

### Sibling variance — UNEXPLAINED (same role, same state, same modifiers, same data-*)

| selector (child) | parent path (tail) | primitive | n | property | values×count | examples | sizes |
|---|---|---|---|---|---|---|---|
| `div.DrawingStudio_fieldWide__id50P` | `.panelBody > details.group[data-group="tip"] > div.groupBody` | Field | 2 | height | 30px×1 / 28px×1 | Round, square, fl…, Rotates the tip w… | all 6 |
| `div.DrawingStudio_fieldWide__id50P` | `nelBody > details.group[data-group="render"] > div.groupBody` | Field | 4 | height | 30px×1 / 28px×3 | How the stroke mi…, Removes pixels in… | all 6 |
| `div.DrawingStudio_row2__o7T41` | `div#draw-panel-brush.tabPanel > div.panelBody` | LayerRow | 2 | height | 19.5px×1 / 70px×1 | Studio Pen Inspir…, Reset to preset S… | all 6 |

### State differences @1440 (for tokensmith)

| selector | carried by | state keys | properties that change |
|---|---|---|---|
| `button.DrawingStudio_chip__3KXb9` | ARIA/data attr | aria-checked=true vs aria-checked=false | background-color, border-top-color, box-shadow, color, font-weight |
| `button.DrawingStudio_tool__YUxKh` | ARIA/data attr | aria-pressed=true vs aria-pressed=false | background-color, box-shadow, color |
| `button.DrawingStudio_tab__hWzBG` | ARIA/data attr | aria-selected=true vs aria-selected=false | background-color, border-top-color, color, font-weight, text-decoration-line |
| `button.DrawingStudio_rowBtn__W2CCS` | ARIA/data attr | aria-pressed=true vs aria-pressed=false vs  | border-top-color, color |
| `button.DrawingStudio_btn__ywpH1` | ARIA/data attr |  vs :disabled | color, opacity |

### Spacing (H5) @1440 — same-role runs in flex/grid

| container | child role | primitive | axis | gaps (px) | spread | rule declared | FAIL |
|---|---|---|---|---|---|---|---|
| `html > body > div.root > div.frame > nav.rail` | `span.railSep` | — | column (grouped by button.tool,button.tool) | [58, 150, 104] | 92 | — | ok |
| `.frame > div.viewportWrap > div.viewport > div.hud` | `button.iconBtn` | IconButton/ToolButton | row (grouped by span.zoomLabel) | [60, 4, 4] | 56 | — | ok |
| ` > details.group[data-group="tip"] > div.groupBody` | `div.field` | Field | column (grouped by div.fieldWide,div.fieldWide) | [8, 46, 8] | 38 | — | ok |
| `html > body > div.root > div.frame > nav.rail` | `button.tool` | IconButton/ToolButton | column (grouped by span.railSep,span.railSep) | [4, 4, 4, 4, 17, 17, 4, 4, 17, 4] | 13 | — | ok |
| `html > body > div.root > div.frame > nav.rail` | `button.tool` | IconButton/ToolButton | column | [4, 4, 4, 4] | 0 | gap:4px | ok |
| `html > body > div.root > div.frame > nav.rail` | `button.tool` | IconButton/ToolButton | column | [4, 4] | 0 | gap:4px | ok |
| `.frame > div.viewportWrap > div.viewport > div.hud` | `button.iconBtn` | IconButton/ToolButton | row | [4, 4] | 0 | gap:4px | ok |
| ` div.frame > aside.side > section.panel > div.tabs` | `button[tab].tab` | Tabs | row | [2, 2, 2, 2] | 0 | gap:2px | ok |
| `div#draw-panel-brush.tabPanel > div.panelBody` | `details.group` | Section | column | [10, 10, 10, 10, 10, 10, 10] | 0 | gap:10px | ok |
| `nel-brush.tabPanel > div.panelBody > section.group` | `div.field` | Field | column | [8, 8, 8, 8] | 0 | gap:8px | ok |
| `tails.group[data-group="dynamics"] > div.groupBody` | `div.group` | Section | column | [8, 8] | 0 | gap:8px | ok |
| `details.group[data-group="jitter"] > div.groupBody` | `div.field` | Field | column | [8, 8, 8, 8, 8, 8, 8, 8] | 0 | gap:8px | ok |
| ` > details.group[data-group="wet"] > div.groupBody` | `div.field` | Field | column | [8, 8] | 0 | gap:8px | ok |
| `details.group[data-group="render"] > div.groupBody` | `div.fieldWide` | Field | column | [8, 8, 8] | 0 | gap:8px | ok |
| `div.frame > aside.side > div.panel > div.panelHead` | `button.iconBtn` | IconButton/ToolButton | row | [6, 6] | 0 | gap:6px | ok |
| `v.panelBody > ul.layerList > li.row > span.rowBtns` | `button.rowBtn` | IconButton/ToolButton | row | [0, 0] | 0 | **none** | ok |
| `erProps > details.group > div.groupBody > div.row2` | `button[radio].swatch` | Chip | row | [6, 6, 6, 6, 6, 6, 6] | 0 | gap:6px | ok |
| `iv.frame > aside.side > div.panel > div.layerTools` | `button.btn` | Button | row | [2, 2] | 0 | gap:2px | ok |

### Breakpoints (H6)

| w | h-overflow | off-screen chrome controls | clipped controls (non-scroll) | controls < target (no spacing exception) | order inversions |
|---|---|---|---|---|---|
| 390 | no · culprits 8 | 9: EN@x444, FR@x502, Add to results@x559, Close studio@x613, Zoom out@x-175 | 7: No label 95%, red 95%, amber 95%, lime 95%, cyan 95% | 17 (<44) / **12**: 5 % 2×746, input#bp-size.r… 116×24, put#bp-opacity.… 116×24, input#bp-flow.r… 116×24, ut#bp-hardness.… 116×24 | 1: [['5 %', 'Fit to screen', 'row']] |
| 768 | no | 1: magenta@x462 | 7: No label 95%, red 95%, amber 95%, lime 95%, cyan 95% | 0 (<24) / **0** | 0 |
| 1280 | no | 0 | 8: No label 36%, red 36%, amber 36%, lime 36%, cyan 36% | 0 (<24) / **0** | 0 |
| 1440 | no | 0 | 8: No label 36%, red 36%, amber 36%, lime 36%, cyan 36% | 0 (<24) / **0** | 0 |
| 1920 | no | 0 | 8: No label 36%, red 36%, amber 36%, lime 36%, cyan 36% | 0 (<24) / **0** | 0 |
| 2560 | no | 0 | 8: No label 36%, red 36%, amber 36%, lime 36%, cyan 36% | 1 (<24) / **0** | 0 |

<!-- REPORT:end -->
