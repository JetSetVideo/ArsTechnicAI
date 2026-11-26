# TREES — component trees, call graphs and structural requirements (H1-A, lane `architect`, item H4)

Generators: `tools/swarm/trees/map.ts` + `tools/swarm/trees/analyze.ts` (static) and `tools/swarm/trees/renders.py` (runtime render counts, exec inside browser_exec) (TypeScript 5.5 compiler API from `node_modules/typescript`,
read-only). Re-run: `cd ~/Desktop/ArsTechnicAI && deno run -A tools/swarm/trees/map.ts --json /tmp/trees.json > /tmp/trees.md`.
The generated part (§1-§7) is pasted verbatim at the end of this file; sections A-E are the reading of it.
Requirements live on `docs/swarm/h1/boards/architect.md` (R-architect-1..8).

What the script measures, per component (a capitalised function/arrow/memo/forwardRef that returns JSX): lines; useState/useReducer,
useEffect/useLayoutEffect, useMemo/useCallback/useRef counts; props received / used / **passed through untouched** (every reference
is a JSX attribute value or spread = drilling); `use*Store` calls and whether they subscribe to the **whole store** (no selector,
identity selector, or object/array selector without `shallow`); inline `style={{…}}` objects; inline `on*={() => …}` handlers;
inner `renderX` helpers; the JSX children it renders (resolved through imports, barrels and `next/dynamic`). Per file: every named
function's lines + cyclomatic estimate (1 + if/?:/&&/||/??/case/loops/catch) and its intra-file call edges. Across files: intrinsic
JSX classified by tag + CSS-module class into primitive families, identical JSX shapes, dead locals/exports/files, unused CSS
classes. Limits: static only (no runtime render counts); CC counts JSX `&&`, so component CCs are high by construction — compare
like with like.

## A. Headline numbers
| | HOME | CREATE | SHOP | STUDIO |
|---|--:|--:|--:|--:|
| components in surface files | 14 | 1 | 21 | 15 |
| component nodes in rendered tree / max depth | 54 / 6 | 13 / 3 | 93 / 8 | 16 / 5 |
| components > 400 lines | DashboardLayout 1077, AssetsGrid 690 | ProjectsGrid 1382 | WorkshopFlow 1536, LayerTree 690 | none (largest Viewport 276) |
| useState total | 80 | 29 | 77 | 25 |
| whole-store subscriptions | 3 | 2 | 11 | **0** |
| inline style objects | **119** | 3 | 64 | 36 |
| inline `on*` arrow handlers | 126 | 32 | 255 | 119 |
| props drilled (forwarded untouched) | 1 | 0 | 5 | 9 |

Shared outside the four surfaces but rendered by all of them: `SettingsModal` (layout/SettingsModal.tsx, **1128 lines, 18 useState,
1 whole-store**) and `SearchBar` (469 lines) — oversize too; no builder lane owns them in H1 → flagged for the parent.
STUDIO is the healthy reference: one `useSyncExternalStore` on the engine via `StudioContext`, no zustand, no component > 300 lines.
"DrawingStudio?" in the plan: **no split needed** (DrawingStudio 6 lines, StudioFrame 172).

## B. Ranked structural improvements

### 1. Shared primitives → `components/ui/primitives/` (R-architect-1)
Duplication measured (§6): ToolButton/IconButton **37** separate class implementations over 116 sites, Panel 23, Chip 21,
Section/legend 15, Tabs 11, MenuItem 11, Slider 2 raw-range families over 10 sites, LayerRow 2 trees. Identical JSX shapes repeat
across files: `button(className,onClick)` ×22, `button[type=button](className,onClick,type)` ×16 in 8 files,
`button(onClick,style)` ×13 in 5 HOME files, `input[type=range](…)` ×6 in 4 files, `label>[span,input]` ×4.

All primitives: `forwardRef`, spread rest props, `className` merge (CSS-module class = layout only), no inline styles except one
geometry custom property. **Aligned to tokensmith's selector contract (docs/swarm/h1/STATES.md §2):** each primitive root carries
exactly one family class (`gn-btn`, `gn-icon-btn`, `gn-tool`, `gn-chip`, `gn-tab`, `gn-input`, `gn-slider`, `gn-panel`, `gn-card`,
`gn-menu-item`, `gn-layer-row`); state is written as **ARIA first** (`aria-pressed` / `aria-selected` / `aria-checked` /
`aria-current` / `aria-disabled` / `aria-busy` / `aria-invalid`), with the `data-state` token list (`on`, `disabled`, `loading`,
`error`) emitted as the fallback for roots without a matching role; `data-variant`, `data-size` (`sm|md|lg`, inherits — put it on
the group parent) and `data-cat` (inherits) as tokensmith defines them. Hover/active/focus-visible stay native pseudo-classes;
components never set background/colour/border-colour/shadow/outline/transform/opacity/weight/transition on a `.gn-*` element.
Each primitive's `state` prop maps 1:1 to those attributes (`state?: 'rest'|'on'|'loading'|'error'|'disabled'`, convenience
booleans `selected`/`busy`/`invalid`/`disabled` win over it).

```ts
type Cat = 'create'|'sources'|'write'|'generate'|'edit'|'sequence'|'sound'|'publish'|'library'|'system'; // = --gn-cat-*
type Size = 'sm'|'md'|'lg';                       // tokensmith size scale (24/32/40 px; 44 px floor on coarse pointers)
type State = 'rest'|'on'|'loading'|'error'|'disabled';

// Button — supersedes components/ui/Button.tsx (used by 5 files; keep a re-export there)
<Button variant?: 'primary'|'secondary'|'ghost'|'danger' size?: Size state?: State busy? icon? iconPosition?: 'start'|'end' cat?: Cat />
//  <button class="gn-btn" data-variant data-size? data-cat? aria-busy? aria-disabled?|disabled data-state?>

// IconButton (gn-icon-btn) — label REQUIRED (aria-label + title); `pressed` makes it a toggle
<IconButton icon label: string pressed?: boolean size?: Size tone?: 'neutral'|'danger' state?: State />
//  <button class="gn-icon-btn" aria-label title aria-pressed? data-variant="danger"?>
// ToolButton (gn-tool, the "hot" 100 ms family) = IconButton API + shortcut?: string (rendered <kbd>, added to title)
// Toolbar: <div role="toolbar" aria-label aria-orientation data-size> + roving tabindex (arrows/Home/End); owns spacing:
//  flex gap = var(--gn-z-gap); groups split only by <ToolbarSeparator/> (role=separator, 1 px, no margin) → gaps ∈ {G, 2G+1};
//  menu triggers are direct toolbar children (no margin wrappers; else wrapper display:contents).
//  Replaces editorToolBtn (LayerEditorModal:184), toolBtn (LayerTree:798), tool (draw/ToolRail), tbtn/layerIconBtn (NodeDeck),
//  selectionBtn (workshop/SelectionBar), iconBtn (LayerTree, draw/LayerPanel), inspectorClose/bannerClose (→ IconButton).

// Chip / ToggleChip (gn-chip) and ChipGroup — CREATE radioChip/radioGroup/group, HOME filterChip/chipBtn/referenceChip, SHOP chip
<Chip selected?: boolean suggested?: boolean cat?: Cat count?: number onRemove?: () => void size?: Size state?: State />
//  toggle: <button class="gn-chip" aria-pressed>; inside ChipGroup rule="one": role="radio" aria-checked + roving tabindex.
//  ✓ box mark + weight are the component's job (STATES §2); `suggested` → see Q-architect-3.
<ChipGroup legend rule: 'any'|'one' cat?: Cat size?: Size value onValueChange />
//  <fieldset data-cat data-size role="radiogroup"? > <legend> — data-cat/data-size on the parent so siblings share one scale (H1)

// Tabs (compound) — gn-tab
<Tabs value onValueChange orientation?> <TabList label size?> <Tab value icon?/> … </TabList> <TabPanel value/> </Tabs>
//  Tab: <button class="gn-tab" role="tab" aria-selected aria-controls tabIndex={selected?0:-1}>; TabList role=tablist, arrows/Home/End.
//  Replaces deckTab/deckTabs (NodeDeck), insTabs (NodeInspector), tabs/tab (DashboardLayout), library/project/saved
//  (WorkflowPicker), the studio tab rail (DrawingStudio TABS).

// Slider — label + range + live readout as one unit; range gets gn-slider
<Slider label value min max step? unit? format?(v) onChange(v) onCommit?(v) disabled? size? />
//  <label data-size><span/><input class="gn-slider" type="range" style={{'--pct': pct}}/><output/></label>
//  Replaces LayerSystem/NodeInspector/RetouchPanel `slider` and draw/AiPanel `range`; BrushPanel ParamControl wraps it.

// Panel (gn-panel) / Card (gn-card) and Section — DESIGN_CODES §3: code badge + hue edge + underlined title = the legend
<Panel as?: 'div'|'section'|'aside' cat? header? />                    // class="gn-panel" data-cat
<Section code? cat? title summary? collapsible? open? onOpenChange? />  // <section data-cat> header <button aria-expanded>
//  Replaces ProjectsGrid section() helper, DashboardLayout advancedSection/Header, AiPanel groupLabel, SourcesGrid sectionHeader.

// LayerRow (gn-layer-row, hot family) — shared by workshop LayerTree and draw LayerPanel
<LayerRow id depth kind name thumb? visible locked selected expanded? drop?: 'before'|'after'|'inside'|null actions?
  onSelect onToggleVisible onToggleLock onToggleExpand? onRename(name) />
//  <div class="gn-layer-row" role="treeitem" aria-level aria-selected aria-expanded? tabIndex style={{'--depth': depth}}>
//  drop indicator = layout-only CSS-module class on data-drop (not a state token)

// Menu + MenuItem (gn-menu-item, hot family) — LayerTree Menu, draw LayerMenu, AssetsGrid cardMenu, WorkshopFlow addMenuItem
<Menu label anchor onClose> <MenuItem icon? label shortcut? danger? disabled? checked?: boolean onSelect /> </Menu>
//  <button class="gn-menu-item" role="menuitem|menuitemcheckbox" aria-checked? aria-disabled? data-variant="danger"?>
//  roving focus moves real focus, so keyboard highlight = :focus-visible (no data-highlighted needed).
```
Acceptance (board): IconButton family ≤ 6 implementations (from 37) and the primitive used by ≥ 3 surfaces; Chip ≤ 5 (from 21);
Tabs ≤ 3 (from 11); 0 raw `input[type=range]` outside `primitives/Slider.tsx`; ≥ 12 files import `ui/primitives`.

### 2. Components to split (R-architect-2..5)
| Rank | Component | Now | Proposed boundaries | Acceptance |
|--:|---|---|---|---|
| 1 | `WorkshopFlow` (SHOP) | 1536 L, 14 st, **16 fx**, CC≈395 | hooks `useMarquee` (handlePointerDown/Move/Up, nodesInSceneRect, touches) · `useViewGlide` (glideTo, focusElements, fitView, sceneBoundsOf) · `useCanvasShortcuts` (onKey, group/ungroupSelection) · `useCanvasDrop` (handleDrop 65 L) · `useWireDrag` (trackWire, linkWheelSlices); views `CanvasAddMenu`, `GroupPlates` | file < 800, component < 500 L, fx ≤ 6 |
| 2 | `ProjectsGrid` (CREATE) | 1382 L, 29 st, 9 fx, CC≈285; modal inline 1426-1687 | `project-editor/ProjectEditorModal.tsx` + `useProjectDraft.ts` + pure `formatChips.ts`; render-helpers (radioChip 1319, radioGroup 1348, group 1356, section 1374) → ChipGroup/Section primitives; `ProjectCard` out of the grid | file < 700, modal < 450, st ≤ 12 |
| 3 | `DashboardLayout` (HOME) | 1077 L, **49 st**, CC≈180, 60 inline on* | `HomeTopBar` 609-635 · `HomeFilterBar` 650-775 · `GenerationResultsStrip` 775-820 · `QuickCreateHero` 837-1025 · `AdvancedCinematicPanel` 1026-1131 · `PromptTemplates` 1132-1172 · `ModuleCategories` 1185- · `useQuickGenerate()` (handleGenerate 105 L CC 31, buildFullPrompt, resolveGenerationSettings, getReferenceImageUrl) | file < 600, st ≤ 15, inline on* ≤ 15 |
| 4 | `LayerTree` (SHOP) | 690 L, CC≈222; renderRow 128 L CC 42; onTreeKeyDown 87 L **CC 50** | `LayerRow` primitive · `useLayerTreeKeyboard` · `useLayerDrag` (onListPointerMove, autoScroll, finishDrag, computeTarget, paint) · `Menu` primitive | file < 450, no fn CC > 25 |
| 5 | `AssetsGrid` (HOME) | 690 L, 13 st | `AssetCard` · pure `lib/assets/folderOps.ts` (transferAssets CC 12, openFolder CC 12, placeCopy, copyAssets, deleteAssets, unusedName) with tests | file < 450 (rides on R-architect-2, build-home) |

### 3. Store selector fixes (R-architect-6) — 16 whole-store subscriptions, all zustand 4.5 (`useX()` = re-render on every `set`)
Highest cost first: the action-only destructures of `usePipelineStore()` in `LayersPanelBody` (LayerSystem.tsx:192),
`VariantInfoBody` (:430), `RetouchPanel` (:24), `LayerEditorModal` (:42), `SceneStrip` (:16). `PipelineNodeCard.handlePointerMove`
calls `setNodePosition` on **every pointermove** (PipelineNodeCard.tsx:146), so during a node drag every mounted one of these
re-renders per frame although it only needs stable action references → `usePipelineStore((s) => s.addLayer)` per action (actions are
stable; zero re-renders). `ProjectsGrid` destructures 17 fields from `useProjectsStore()` (:342) → per-field selectors or `useShallow`.
`PipelineStatusCard` (:19-20) reads `nodes, scenes, currentProjectId` from the whole pipeline store on the HOME page.
`useToastStore()` ×3 (DashboardLayout:292, ProjectsGrid:344, AppShell:65) → select the push action only.
Acceptance: map.ts `wholeStore` = [] for all four surfaces.

### 4. Drilling and dead code (R-architect-7)
Drilling is shallow everywhere (max 1 hop) — the real smell is the opposite: **state hoarding** in three god components (49/29/14
useState) instead of colocation. Only `StudioShell → StudioFrame` forwards 4 props untouched (same file: merge them or move into
`StudioContext`). Dead: `handleGenerateCharacter` (DashboardLayout.tsx:571) never referenced. No surface file is imported only by
tests; no exported symbol is unreferenced; the CSS-module scan found **0** classes unreferenced by their importers (permissive match
— a lower bound).

### 5. Inline styles in HOME side views (R-architect-8)
`StoryboardView` 30, `IllustrationReviewBoard` 28, `StoryEditor` 20, `HomeLeftToolbar` 13, `PipelineStatusCard` 11, `ThreeDViewer` 11
inline style objects (HOME 119 total). State tokens cannot reach them. Target ≤ 25 (dynamic geometry via CSS custom properties only).

### 6. Runtime confirmation of the render cascade (`tools/swarm/trees/renders.py`, :3010 /home, 1440×900)
A minimal `__REACT_DEVTOOLS_GLOBAL_HOOK__` injected before load counts components that performed work per commit (DevTools-style
walk, bailed-out subtrees skipped). Typing 6 characters:
| Input | renders / keystroke | containers re-rendered per key |
|---|--:|---|
| HOME search (DashboardLayout state) | **80** | DashboardLayout, HomeLeftPanel, WorkflowMenu, BlueprintShelf, PipelineStatusCard, ConnectionBanner, Wordmark, SettingsModal (closed), DrawingStudio (closed) ×1 each; ProjectsGrid ×2 |
| CREATE modal name (ProjectsGrid state) | 16 | the whole ProjectsGrid body (1382 lines) + icons |
Targets (R-architect-2/3): HOME ≤ 25/key with those containers at 0; CREATE ProjectsGrid = 0.

## C. Generated output (verbatim, `deno run -A tools/swarm/trees/map.ts`)

<!-- generated by tools/swarm/trees/map.ts on 2026-11-26T15:28:35.996Z -->
## 1. Component trees (rendered-by, from JSX; flags: L=lines of the component function, st=useState/useReducer, fx=useEffect/useLayoutEffect, drill=props only forwarded, ↺=cycle/already shown)

### HOME — root `DashboardLayout` · 54 component nodes · max depth 6
```
DashboardLayout (1077L 49st 4fx WHOLE-STORE×1 OVERSIZE)  [layout/DashboardLayout.tsx]
├─ Wordmark (18L drill:title)  [ui/Wordmark.tsx]
│     · +1 icon/lib leaves
├─ ConnectionBanner (137L 3st 2fx)  [ui/ConnectionBanner.tsx]
│  └─ Icon ?
│     · +1 icon/lib leaves
├─ SettingsModal (1128L 18st 5fx WHOLE-STORE×1 OVERSIZE)  [layout/SettingsModal.tsx]
│  ├─ AuthModal (374L 13st)  [auth/AuthModal.tsx]
│  │  ├─ FaGoogle ‹react-icons/fa›
│  │  └─ Field (44L drill:type,value,placeholder,autoComplete)
│  │     · +9 icon/lib leaves
│  ├─ Button (42L)  [ui/Button.tsx]
│  ├─ DoubleClickTester (33L 1st)
│  ├─ SyncPanel (71L 1st WHOLE-STORE×1)  [settings/SyncPanel.tsx]
│  │  └─ Button (42L)  [ui/Button.tsx]
│  │     · +7 icon/lib leaves
│  └─ IntegrityPanel (54L 3st 1fx)  [settings/IntegrityPanel.tsx]
│     ├─ Line (10L drill:title)
│     │     · +2 icon/lib leaves
│     └─ Button (42L)  [ui/Button.tsx]
│        · +1 icon/lib leaves
│     · +29 icon/lib leaves
├─ HomeLeftPanel (165L 5st 1fx)  [dashboard/HomeLeftPanel.tsx]
│  ├─ WorkflowMenu (220L 9st 2fx)  [workshop/WorkflowMenu.tsx]
│  │     · +8 icon/lib leaves
│  ├─ BlueprintShelf (90L 2st)  [workshop/BlueprintShelf.tsx]
│  │     · +3 icon/lib leaves
│  └─ FolderItem (55L 1st)
│     └─ FolderItem (55L 1st) ↺
│        · +9 icon/lib leaves
│     · +13 icon/lib leaves
├─ Button (42L)  [ui/Button.tsx]
├─ PipelineStatusCard (79L 1fx WHOLE-STORE×2)  [dashboard/PipelineStatusCard.tsx]
│     · +5 icon/lib leaves
├─ ProjectsGrid (1382L 29st 9fx WHOLE-STORE×2 OVERSIZE)  [dashboard/ProjectsGrid.tsx]
│  ├─ SkeletonProjectCard (14L)  [ui/Skeleton.tsx]
│  ├─ EmptyState (13L)  [ui/EmptyState.tsx]
│  └─ SettingsModal (1128L 18st 5fx WHOLE-STORE×1 OVERSIZE)  [layout/SettingsModal.tsx]
│     ├─ AuthModal (374L 13st)  [auth/AuthModal.tsx]
│     │  ├─ FaGoogle ‹react-icons/fa›
│     │  └─ Field (44L drill:type,value,placeholder,autoComplete)
│     │     · +9 icon/lib leaves
│     ├─ Button (42L)  [ui/Button.tsx]
│     ├─ DoubleClickTester (33L 1st)
│     ├─ SyncPanel (71L 1st WHOLE-STORE×1)  [settings/SyncPanel.tsx]
│     │  └─ Button (42L)  [ui/Button.tsx]
│     │     · +7 icon/lib leaves
│     └─ IntegrityPanel (54L 3st 1fx)  [settings/IntegrityPanel.tsx]
│        ├─ Line (10L drill:title)
│        │     · +2 icon/lib leaves
│        └─ Button (42L)  [ui/Button.tsx]
│           · +1 icon/lib leaves
│        · +29 icon/lib leaves
│     · +25 icon/lib leaves
├─ AssetsGrid (690L 13st 3fx OVERSIZE)  [dashboard/AssetsGrid.tsx]
│     · +20 icon/lib leaves
├─ DrawingStudio (6L 1st 1fx)  [draw/DrawingStudio.tsx]
│  └─ StudioShell (23L 1st 1fx drill:onClose,onApply,applyLabel,onOpenSettings)
│     ├─ StudioContext.Provider
│     └─ StudioFrame (172L 4st 4fx)
│        ├─ ToolRail (30L drill:onColor)  [draw/ToolRail.tsx]
│        │  └─ React.Fragment ‹react›
│        ├─ Viewport (276L 2st 6fx drill:onPromptSelection)  [draw/Viewport.tsx]
│        │  └─ SelectionBar (42L 1st 1fx drill:onPrompt)  [draw/SelectionBar.tsx]
│        │        · +5 icon/lib leaves
│        │     · +4 icon/lib leaves
│        ├─ BrushPanel (51L 1fx)  [draw/BrushPanel.tsx]
│        │  └─ ParamControl (51L)
│        │     └─ CurveEditor (65L 1st)  [draw/CurveEditor.tsx]
│        │     · +2 icon/lib leaves
│        ├─ BrushLibrary (49L 1st)  [draw/BrushLibrary.tsx]
│        │     · +3 icon/lib leaves
│        ├─ ColorPanel (38L 1st 1fx)  [draw/ColorPanel.tsx]
│        ├─ TextPanel (208L 1fx)  [draw/TextPanel.tsx]
│        │     · +4 icon/lib leaves
│        ├─ AiPanel (145L 9st 4fx drill:onOpenSettings)  [draw/AiPanel.tsx]
│        │     · +3 icon/lib leaves
│        └─ LayerPanel (189L 4st 1fx drill:onPromptLayer)  [draw/LayerPanel.tsx]
│           └─ LayerMenu (51L 1fx)
│              · +15 icon/lib leaves
│           · +5 icon/lib leaves
└─ ThreeDViewer (346L 4st 3fx)  [dashboard/ThreeDViewer.tsx]
      · +1 icon/lib leaves
   · +25 icon/lib leaves
```

### CREATE — root `ProjectsGrid` · 13 component nodes · max depth 3
```
ProjectsGrid (1382L 29st 9fx WHOLE-STORE×2 OVERSIZE)  [dashboard/ProjectsGrid.tsx]
├─ SkeletonProjectCard (14L)  [ui/Skeleton.tsx]
├─ EmptyState (13L)  [ui/EmptyState.tsx]
└─ SettingsModal (1128L 18st 5fx WHOLE-STORE×1 OVERSIZE)  [layout/SettingsModal.tsx]
   ├─ AuthModal (374L 13st)  [auth/AuthModal.tsx]
   │  ├─ FaGoogle ‹react-icons/fa›
   │  └─ Field (44L drill:type,value,placeholder,autoComplete)
   │     · +9 icon/lib leaves
   ├─ Button (42L)  [ui/Button.tsx]
   ├─ DoubleClickTester (33L 1st)
   ├─ SyncPanel (71L 1st WHOLE-STORE×1)  [settings/SyncPanel.tsx]
   │  └─ Button (42L)  [ui/Button.tsx]
   │     · +7 icon/lib leaves
   └─ IntegrityPanel (54L 3st 1fx)  [settings/IntegrityPanel.tsx]
      ├─ Line (10L drill:title)
      │     · +2 icon/lib leaves
      └─ Button (42L)  [ui/Button.tsx]
         · +1 icon/lib leaves
      · +29 icon/lib leaves
   · +25 icon/lib leaves
```

### SHOP — root `AppShell` · 93 component nodes · max depth 8
```
AppShell (253L 4st 5fx WHOLE-STORE×3)  [layout/AppShell.tsx]
├─ TopBar (215L 4st 3fx WHOLE-STORE×2 drill:onOpenSettings)  [layout/TopBar.tsx]
│  ├─ Wordmark (18L drill:title)  [ui/Wordmark.tsx]
│  │     · +1 icon/lib leaves
│  └─ SearchBar (469L 10st 6fx OVERSIZE)  [ui/SearchBar.tsx]
│        · +5 icon/lib leaves
│     · +8 icon/lib leaves
├─ PanelErrorBoundary
├─ ExplorerPanel (229L 5st 1fx WHOLE-STORE×1 drill:onToggle)  [layout/ExplorerPanel.tsx]
│  ├─ Button (42L)  [ui/Button.tsx]
│  ├─ Input (20L)  [ui/Input.tsx]
│  ├─ FileTreeItemWrapper (89L 2st WHOLE-STORE×1 drill:depth,parentHighlighted)
│  │  └─ FileTreeItem (169L 1st 1fx drill:editingName)
│  │     └─ FileTreeItemWrapper (89L 2st WHOLE-STORE×1 drill:depth,parentHighlighted) ↺
│  │        · +5 icon/lib leaves
│  └─ CloudAssetCard (58L)
│        · +2 icon/lib leaves
│     · +9 icon/lib leaves
├─ WorkshopFlow (1536L 14st 16fx WHOLE-STORE×2 OVERSIZE)  [workshop/WorkshopFlow.tsx]
│  ├─ WorkshopOverview (357L 1st 1fx)  [workshop/WorkshopOverview.tsx]
│  ├─ PipelineNodeCard (341L 1st)  [workshop/PipelineNodeCard.tsx]
│  │  ├─ LayerOverlay (86L)  [workshop/LayerSystem.tsx]
│  │  └─ NodeDeck (128L 2st WHOLE-STORE×1)  [workshop/NodeDeck.tsx]
│  │     ├─ RetouchPanel (113L 2st WHOLE-STORE×1)  [workshop/RetouchPanel.tsx]
│  │     │  └─ Icon ?
│  │     │     · +3 icon/lib leaves
│  │     ├─ LayersPanelBody (219L 1st 1fx WHOLE-STORE×1)  [workshop/LayerSystem.tsx]
│  │     │  ├─ PaintStage (52L 1st)
│  │     │  │  └─ LayerOverlay (86L)
│  │     │  └─ LayerTree (690L 7st 5fx OVERSIZE)  [workshop/LayerTree.tsx]
│  │     │     └─ Menu (49L 2fx drill:label,style)
│  │     │        · +17 icon/lib leaves
│  │     │     · +1 icon/lib leaves
│  │     └─ VariantInfoBody (152L 6st WHOLE-STORE×1)  [workshop/LayerSystem.tsx]
│  │           · +5 icon/lib leaves
│  │        · +9 icon/lib leaves
│  │     · +4 icon/lib leaves
│  ├─ ChoiceWheel (193L 2st 1fx drill:style,onCancel)  [workshop/ChoiceWheel.tsx]
│  │     · +2 icon/lib leaves
│  ├─ SelectionBar (98L 2st 2fx drill:onClear)  [workshop/SelectionBar.tsx]
│  │     · +7 icon/lib leaves
│  ├─ WorkflowPicker (363L 11st 2fx)  [workshop/WorkflowPicker.tsx]
│  │     · +4 icon/lib leaves
│  ├─ NodeInspector (270L 5st)  [workshop/NodeInspector.tsx]
│  │  ├─ RetouchPanel (113L 2st WHOLE-STORE×1)  [workshop/RetouchPanel.tsx]
│  │  │  └─ Icon ?
│  │  │     · +3 icon/lib leaves
│  │  ├─ LayerOverlay (86L)  [workshop/LayerSystem.tsx]
│  │  ├─ LayersPanelBody (219L 1st 1fx WHOLE-STORE×1)  [workshop/LayerSystem.tsx]
│  │  │  ├─ PaintStage (52L 1st)
│  │  │  │  └─ LayerOverlay (86L)
│  │  │  └─ LayerTree (690L 7st 5fx OVERSIZE)  [workshop/LayerTree.tsx]
│  │  │     └─ Menu (49L 2fx drill:label,style)
│  │  │        · +17 icon/lib leaves
│  │  │     · +1 icon/lib leaves
│  │  ├─ DrawingStudio (6L 1st 1fx)  [draw/DrawingStudio.tsx]
│  │  │  └─ StudioShell (23L 1st 1fx drill:onClose,onApply,applyLabel,onOpenSettings)
│  │  │     ├─ StudioContext.Provider
│  │  │     └─ StudioFrame (172L 4st 4fx)
│  │  │        ├─ ToolRail (30L drill:onColor)  [draw/ToolRail.tsx]
│  │  │        │  └─ React.Fragment ‹react›
│  │  │        ├─ Viewport (276L 2st 6fx drill:onPromptSelection)  [draw/Viewport.tsx]
│  │  │        │  └─ SelectionBar (42L 1st 1fx drill:onPrompt)  [draw/SelectionBar.tsx]
│  │  │        │        · +5 icon/lib leaves
│  │  │        │     · +4 icon/lib leaves
│  │  │        ├─ BrushPanel (51L 1fx)  [draw/BrushPanel.tsx]
│  │  │        │  └─ ParamControl (51L)
│  │  │        │     └─ CurveEditor (65L 1st)  [draw/CurveEditor.tsx]
│  │  │        │     · +2 icon/lib leaves
│  │  │        ├─ BrushLibrary (49L 1st)  [draw/BrushLibrary.tsx]
│  │  │        │     · +3 icon/lib leaves
│  │  │        ├─ ColorPanel (38L 1st 1fx)  [draw/ColorPanel.tsx]
│  │  │        ├─ TextPanel (208L 1fx)  [draw/TextPanel.tsx]
│  │  │        │     · +4 icon/lib leaves
│  │  │        ├─ AiPanel (145L 9st 4fx drill:onOpenSettings)  [draw/AiPanel.tsx]
│  │  │        │     · +3 icon/lib leaves
│  │  │        └─ LayerPanel (189L 4st 1fx drill:onPromptLayer)  [draw/LayerPanel.tsx]
│  │  │           └─ LayerMenu (51L 1fx)
│  │  │              · +15 icon/lib leaves
│  │  │           · +5 icon/lib leaves
│  │  ├─ VariantInfoBody (152L 6st WHOLE-STORE×1)  [workshop/LayerSystem.tsx]
│  │  │     · +5 icon/lib leaves
│  │  └─ FieldWidget (166L)
│  │        · +2 icon/lib leaves
│  │     · +11 icon/lib leaves
│  ├─ LayerEditorModal (376L 6st 1fx WHOLE-STORE×1)  [workshop/LayerEditorModal.tsx]
│  │  ├─ LayersPanelBody (219L 1st 1fx WHOLE-STORE×1)  [workshop/LayerSystem.tsx]
│  │  │  ├─ PaintStage (52L 1st)
│  │  │  │  └─ LayerOverlay (86L)
│  │  │  └─ LayerTree (690L 7st 5fx OVERSIZE)  [workshop/LayerTree.tsx]
│  │  │     └─ Menu (49L 2fx drill:label,style)
│  │  │        · +17 icon/lib leaves
│  │  │     · +1 icon/lib leaves
│  │  └─ DrawingStudio (6L 1st 1fx)  [draw/DrawingStudio.tsx]
│  │     └─ StudioShell (23L 1st 1fx drill:onClose,onApply,applyLabel,onOpenSettings)
│  │        ├─ StudioContext.Provider
│  │        └─ StudioFrame (172L 4st 4fx)
│  │           ├─ ToolRail (30L drill:onColor)  [draw/ToolRail.tsx]
│  │           │  └─ React.Fragment ‹react›
│  │           ├─ Viewport (276L 2st 6fx drill:onPromptSelection)  [draw/Viewport.tsx]
│  │           │  └─ SelectionBar (42L 1st 1fx drill:onPrompt)  [draw/SelectionBar.tsx]
│  │           │        · +5 icon/lib leaves
│  │           │     · +4 icon/lib leaves
│  │           ├─ BrushPanel (51L 1fx)  [draw/BrushPanel.tsx]
│  │           │  └─ ParamControl (51L)
│  │           │     └─ CurveEditor (65L 1st)  [draw/CurveEditor.tsx]
│  │           │     · +2 icon/lib leaves
│  │           ├─ BrushLibrary (49L 1st)  [draw/BrushLibrary.tsx]
│  │           │     · +3 icon/lib leaves
│  │           ├─ ColorPanel (38L 1st 1fx)  [draw/ColorPanel.tsx]
│  │           ├─ TextPanel (208L 1fx)  [draw/TextPanel.tsx]
│  │           │     · +4 icon/lib leaves
│  │           ├─ AiPanel (145L 9st 4fx drill:onOpenSettings)  [draw/AiPanel.tsx]
│  │           │     · +3 icon/lib leaves
│  │           └─ LayerPanel (189L 4st 1fx drill:onPromptLayer)  [draw/LayerPanel.tsx]
│  │              └─ LayerMenu (51L 1fx)
│  │                 · +15 icon/lib leaves
│  │              · +5 icon/lib leaves
│  │     · +12 icon/lib leaves
│  └─ SceneStrip (141L 1st 1fx WHOLE-STORE×1)  [workshop/SceneStrip.tsx]
│        · +8 icon/lib leaves
│     · +14 icon/lib leaves
├─ ActionLog (90L 2st WHOLE-STORE×1)  [layout/ActionLog.tsx]
│  ├─ Button (42L)  [ui/Button.tsx]
│  └─ ActionEntry (52L)
│        · +1 icon/lib leaves
│     · +5 icon/lib leaves
└─ SettingsModal (1128L 18st 5fx WHOLE-STORE×1 OVERSIZE)  [layout/SettingsModal.tsx]
   ├─ AuthModal (374L 13st)  [auth/AuthModal.tsx]
   │  ├─ FaGoogle ‹react-icons/fa›
   │  └─ Field (44L drill:type,value,placeholder,autoComplete)
   │     · +9 icon/lib leaves
   ├─ Button (42L)  [ui/Button.tsx]
   ├─ DoubleClickTester (33L 1st)
   ├─ SyncPanel (71L 1st WHOLE-STORE×1)  [settings/SyncPanel.tsx]
   │  └─ Button (42L)  [ui/Button.tsx]
   │     · +7 icon/lib leaves
   └─ IntegrityPanel (54L 3st 1fx)  [settings/IntegrityPanel.tsx]
      ├─ Line (10L drill:title)
      │     · +2 icon/lib leaves
      └─ Button (42L)  [ui/Button.tsx]
         · +1 icon/lib leaves
      · +29 icon/lib leaves
   · +3 icon/lib leaves
```

### STUDIO — root `DrawingStudio` · 16 component nodes · max depth 5
```
DrawingStudio (6L 1st 1fx)  [draw/DrawingStudio.tsx]
└─ StudioShell (23L 1st 1fx drill:onClose,onApply,applyLabel,onOpenSettings)
   ├─ StudioContext.Provider
   └─ StudioFrame (172L 4st 4fx)
      ├─ ToolRail (30L drill:onColor)  [draw/ToolRail.tsx]
      │  └─ React.Fragment ‹react›
      ├─ Viewport (276L 2st 6fx drill:onPromptSelection)  [draw/Viewport.tsx]
      │  └─ SelectionBar (42L 1st 1fx drill:onPrompt)  [draw/SelectionBar.tsx]
      │        · +5 icon/lib leaves
      │     · +4 icon/lib leaves
      ├─ BrushPanel (51L 1fx)  [draw/BrushPanel.tsx]
      │  └─ ParamControl (51L)
      │     └─ CurveEditor (65L 1st)  [draw/CurveEditor.tsx]
      │     · +2 icon/lib leaves
      ├─ BrushLibrary (49L 1st)  [draw/BrushLibrary.tsx]
      │     · +3 icon/lib leaves
      ├─ ColorPanel (38L 1st 1fx)  [draw/ColorPanel.tsx]
      ├─ TextPanel (208L 1fx)  [draw/TextPanel.tsx]
      │     · +4 icon/lib leaves
      ├─ AiPanel (145L 9st 4fx drill:onOpenSettings)  [draw/AiPanel.tsx]
      │     · +3 icon/lib leaves
      └─ LayerPanel (189L 4st 1fx drill:onPromptLayer)  [draw/LayerPanel.tsx]
         └─ LayerMenu (51L 1fx)
            · +15 icon/lib leaves
         · +5 icon/lib leaves
```

### CREATE — the modal is inline JSX inside `ProjectsGrid` (not a component)
`<div className={styles.modal}>` lines 1426–1687 = **262 lines**, 70 JSX elements, JSX depth 6, 7 <button>, 4 inputs, 1 inline style objects, 9 inline handlers; components used: X, Check, KeyRound.

## 2. Per-component metrics (all components in the surface files)

### HOME
| component | file:line | lines | st | fx | memo/cb/ref | props recv/used/drilled | stores (whole) | inline style | inline on* | renderX() |
|---|---|--:|--:|--:|--:|---|---|--:|--:|---|
| DashboardLayout **>400** | layout/DashboardLayout.tsx:151 | 1077 | 49 | 4 | 3/6/5 | 0/0/0 | 9 (1) | 2 | 60 |  |
| AssetsGrid **>400** | dashboard/AssetsGrid.tsx:161 | 690 | 13 | 3 | 8/9/1 | 1/1/0 | 7 (0) | 3 | 23 |  |
| ThreeDViewer | dashboard/ThreeDViewer.tsx:37 | 346 | 4 | 3 | 0/2/8 | 8/7/0 | 0 | 11 | 2 |  |
| StoryboardView | dashboard/StoryboardView.tsx:33 | 205 | 2 | 0 | 0/0/1 | 5/5/0 | 0 | 30 | 8 |  |
| IllustrationReviewBoard | dashboard/IllustrationReviewBoard.tsx:29 | 198 | 2 | 0 | 0/0/0 | 7/5/0 | 0 | 28 | 6 |  |
| HomeLeftPanel | dashboard/HomeLeftPanel.tsx:164 | 165 | 5 | 1 | 1/1/0 | 9/9/0 | 4 (0) | 0 | 10 |  |
| SourcesGrid | dashboard/SourcesGrid.tsx:42 | 165 | 0 | 1 | 2/4/2 | 1/1/0 | 12 (0) | 0 | 3 |  |
| HomeLeftToolbar | dashboard/HomeLeftToolbar.tsx:34 | 147 | 2 | 0 | 0/0/0 | 2/2/0 | 0 | 13 | 5 |  |
| AssetCardsGrid | dashboard/AssetCardsGrid.tsx:14 | 126 | 0 | 0 | 2/0/0 | 0/0/0 | 4 (0) | 0 | 0 |  |
| StoryEditor | dashboard/StoryEditor.tsx:38 | 124 | 2 | 0 | 0/0/0 | 7/5/1 `onAddChapter` | 0 | 20 | 5 |  |
| PipelineStatusCard | dashboard/PipelineStatusCard.tsx:17 | 79 | 0 | 1 | 0/0/0 | 0/0/0 | 2 (2) | 11 | 0 |  |
| ServicesUsagePanel | dashboard/ServicesUsagePanel.tsx:15 | 75 | 0 | 0 | 1/0/0 | 0/0/0 | 6 (0) | 0 | 0 |  |
| AssetFilterBar | dashboard/AssetFilterBar.tsx:26 | 60 | 0 | 0 | 1/0/0 | 0/0/0 | 4 (0) | 0 | 3 |  |
| FolderItem | dashboard/HomeLeftPanel.tsx:89 | 55 | 1 | 0 | 0/0/0 | 4/4/0 | 0 | 1 | 1 |  |
| **total 14** | | 3512 | 80 | 13 | | drilled 1 | whole 3 | 119 | 126 | |

### CREATE
| component | file:line | lines | st | fx | memo/cb/ref | props recv/used/drilled | stores (whole) | inline style | inline on* | renderX() |
|---|---|--:|--:|--:|--:|---|---|--:|--:|---|
| ProjectsGrid **>400** | dashboard/ProjectsGrid.tsx:315 | 1382 | 29 | 9 | 4/2/6 | 4/4/0 | 10 (2) | 3 | 32 |  |
| **total 1** | | 1382 | 29 | 9 | | drilled 0 | whole 2 | 3 | 32 | |

### SHOP
| component | file:line | lines | st | fx | memo/cb/ref | props recv/used/drilled | stores (whole) | inline style | inline on* | renderX() |
|---|---|--:|--:|--:|--:|---|---|--:|--:|---|
| WorkshopFlow **>400** | workshop/WorkshopFlow.tsx:88 | 1536 | 14 | 16 | 8/19/11 | 0/0/0 | 18 (2) | 11 | 44 |  |
| LayerTree **>400** | workshop/LayerTree.tsx:179 | 690 | 7 | 5 | 3/0/13 | 12/12/0 | 0 | 2 | 26 | 1 |
| LayerEditorModal | workshop/LayerEditorModal.tsx:41 | 376 | 6 | 1 | 0/6/5 | 0/0/0 | 1 (1) | 8 | 11 |  |
| WorkflowPicker | workshop/WorkflowPicker.tsx:89 | 363 | 11 | 2 | 1/0/0 | 8/8/0 | 1 (0) | 0 | 25 |  |
| WorkshopOverview | workshop/WorkshopOverview.tsx:173 | 357 | 1 | 1 | 4/0/0 | 4/4/0 | 19 (0) | 12 | 3 |  |
| PipelineNodeCard | workshop/PipelineNodeCard.tsx:104 | 341 | 1 | 0 | 0/7/2 | 11/11/0 | 2 (0) | 4 | 5 |  |
| NodeInspector | workshop/NodeInspector.tsx:194 | 270 | 5 | 0 | 0/1/0 | 2/2/0 | 1 (0) | 6 | 24 |  |
| AppShell | layout/AppShell.tsx:37 | 253 | 4 | 5 | 0/3/3 | 0/0/0 | 6 (3) | 0 | 8 |  |
| WorkflowMenu | workshop/WorkflowMenu.tsx:47 | 220 | 9 | 2 | 0/2/2 | 5/5/0 | 0 | 1 | 12 |  |
| LayersPanelBody | workshop/LayerSystem.tsx:191 | 219 | 1 | 1 | 0/0/1 | 6/6/0 | 1 (1) | 3 | 23 |  |
| ChoiceWheel | workshop/ChoiceWheel.tsx:25 | 193 | 2 | 1 | 0/0/1 | 5/3/2 `style,onCancel` | 0 | 6 | 7 |  |
| FieldWidget | workshop/NodeInspector.tsx:27 | 166 | 0 | 0 | 0/0/1 | 4/4/0 | 0 | 1 | 13 |  |
| VariantInfoBody | workshop/LayerSystem.tsx:429 | 152 | 6 | 0 | 0/0/0 | 2/2/0 | 1 (1) | 2 | 10 |  |
| SceneStrip | workshop/SceneStrip.tsx:15 | 141 | 1 | 1 | 0/0/1 | 0/0/0 | 1 (1) | 0 | 8 |  |
| NodeDeck | workshop/NodeDeck.tsx:16 | 128 | 2 | 0 | 0/0/0 | 2/2/0 | 1 (1) | 1 | 12 |  |
| RetouchPanel | workshop/RetouchPanel.tsx:23 | 113 | 2 | 0 | 0/0/0 | 2/2/0 | 1 (1) | 0 | 7 |  |
| SelectionBar | workshop/SelectionBar.tsx:32 | 98 | 2 | 2 | 0/0/1 | 12/11/1 `onClear` | 0 | 1 | 6 |  |
| BlueprintShelf | workshop/BlueprintShelf.tsx:53 | 90 | 2 | 0 | 0/0/0 | 1/1/0 | 1 (0) | 0 | 5 |  |
| LayerOverlay | workshop/LayerSystem.tsx:39 | 86 | 0 | 0 | 0/0/0 | 2/2/0 | 0 | 5 | 0 |  |
| PaintStage | workshop/LayerSystem.tsx:130 | 52 | 1 | 0 | 0/0/1 | 3/3/0 | 1 (0) | 1 | 5 |  |
| Menu | workshop/LayerTree.tsx:91 | 49 | 0 | 2 | 0/0/2 | 5/3/2 `label,style` | 0 | 0 | 1 |  |
| **total 21** | | 5893 | 77 | 39 | | drilled 5 | whole 11 | 64 | 255 | |

### STUDIO
| component | file:line | lines | st | fx | memo/cb/ref | props recv/used/drilled | stores (whole) | inline style | inline on* | renderX() |
|---|---|--:|--:|--:|--:|---|---|--:|--:|---|
| Viewport | draw/Viewport.tsx:46 | 276 | 2 | 6 | 0/2/8 | 1/0/1 `onPromptSelection` | 0 | 6 | 10 |  |
| TextPanel | draw/TextPanel.tsx:23 | 208 | 0 | 1 | 0/0/1 | 0/0/0 | 0 | 3 | 25 |  |
| LayerPanel | draw/LayerPanel.tsx:31 | 189 | 4 | 1 | 0/0/1 | 1/0/1 `onPromptLayer` | 0 | 10 | 32 |  |
| StudioFrame | draw/DrawingStudio.tsx:71 | 172 | 4 | 4 | 0/3/1 | 5/5/0 | 0 | 5 | 11 |  |
| AiPanel | draw/AiPanel.tsx:16 | 145 | 9 | 4 | 0/0/3 | 2/1/1 `onOpenSettings` | 0 | 3 | 9 |  |
| CurveEditor | draw/CurveEditor.tsx:17 | 65 | 1 | 0 | 0/0/1 | 3/3/0 | 0 | 1 | 8 |  |
| ParamControl | draw/BrushPanel.tsx:25 | 51 | 0 | 0 | 0/0/0 | 2/2/0 | 0 | 0 | 4 |  |
| BrushPanel | draw/BrushPanel.tsx:77 | 51 | 0 | 1 | 0/0/1 | 0/0/0 | 0 | 1 | 1 |  |
| LayerMenu | draw/LayerPanel.tsx:221 | 51 | 0 | 1 | 0/0/1 | 5/5/0 | 0 | 1 | 2 |  |
| BrushLibrary | draw/BrushLibrary.tsx:10 | 49 | 1 | 0 | 1/0/0 | 0/0/0 | 0 | 2 | 5 |  |
| SelectionBar | draw/SelectionBar.tsx:8 | 42 | 1 | 1 | 0/0/1 | 3/2/1 `onPrompt` | 0 | 2 | 6 |  |
| ColorPanel | draw/ColorPanel.tsx:13 | 38 | 1 | 1 | 0/0/0 | 0/0/0 | 0 | 1 | 5 |  |
| ToolRail | draw/ToolRail.tsx:15 | 30 | 0 | 0 | 0/0/0 | 1/0/1 `onColor` | 0 | 1 | 1 |  |
| StudioShell | draw/DrawingStudio.tsx:47 | 23 | 1 | 1 | 1/0/2 | 5/1/4 `onClose,onApply,applyLabel,onOpenSettings` | 0 | 0 | 0 |  |
| DrawingStudio | draw/DrawingStudio.tsx:40 | 6 | 1 | 1 | 0/0/0 | 1/1/0 | 0 | 0 | 0 |  |
| **total 15** | | 1396 | 25 | 22 | | drilled 9 | whole 0 | 36 | 119 | |

## 3. Store subscriptions that re-render on ANY store change (no selector / identity / object selector without shallow — zustand 4.5)
| surface | component | file:line | hook | kind |
|---|---|---|---|---|
| HOME | DashboardLayout | layout/DashboardLayout.tsx:292 | useToastStore | no selector |
| HOME | PipelineStatusCard | dashboard/PipelineStatusCard.tsx:19 | usePipelineStore | no selector + destructure {nodes,scenes,currentProjectId} |
| HOME | PipelineStatusCard | dashboard/PipelineStatusCard.tsx:20 | useUserStore | no selector + destructure {currentProject} |
| CREATE | ProjectsGrid | dashboard/ProjectsGrid.tsx:342 | useProjectsStore | no selector + destructure {getSortedProjects,addProject,updateProject,toggleFavorite,deleteProject,duplicateProject,getAllTags,getNextDefaultName,filterTags,setFilterTags,showFavoritesOnly,toggleShowFavoritesOnly,sortBy,sortOrder,setSortBy,setSortOrder,deduplicateProjects} |
| CREATE | ProjectsGrid | dashboard/ProjectsGrid.tsx:344 | useToastStore | no selector |
| SHOP | WorkshopFlow | workshop/WorkshopFlow.tsx:114 | useSettingsStore | no selector + destructure {settings} |
| SHOP | WorkshopFlow | workshop/WorkshopFlow.tsx:115 | useUserStore | no selector + destructure {currentProject} |
| SHOP | LayerEditorModal | workshop/LayerEditorModal.tsx:42 | usePipelineStore | no selector + destructure {editorNodeId,closeEditor,nodes,addLayer,updateLayer} |
| SHOP | AppShell | layout/AppShell.tsx:65 | useToastStore | no selector |
| SHOP | AppShell | layout/AppShell.tsx:68 | useUserStore | no selector + destructure {currentProject,updateProject,refreshDeviceInfo,deviceInfo} |
| SHOP | AppShell | layout/AppShell.tsx:69 | useFileStore | no selector + destructure {setCurrentProject} |
| SHOP | LayersPanelBody | workshop/LayerSystem.tsx:192 | usePipelineStore | no selector + destructure {addLayer,updateLayer,flattenVariant,setVariantLayers} |
| SHOP | VariantInfoBody | workshop/LayerSystem.tsx:430 | usePipelineStore | no selector + destructure {updateVariant,transformVariant,duplicateVariant,setVariantText,addSceneFromNode} |
| SHOP | SceneStrip | workshop/SceneStrip.tsx:16 | usePipelineStore | no selector + destructure {scenes,stripOpen,toggleStrip,nodes,removeScene,moveScene,updateScene,select,addSceneFromNode} |
| SHOP | NodeDeck | workshop/NodeDeck.tsx:20 | useSettingsStore | no selector + destructure {settings} |
| SHOP | RetouchPanel | workshop/RetouchPanel.tsx:24 | usePipelineStore | no selector + destructure {retouchVariant} |

Total whole-store subscriptions: **16** (selector subscriptions: 97).

## 4. Functions > 60 lines (cyclomatic estimate = 1 + if/?:/&&/||/??/case/loops/catch)
| surface | function | owner | file:lines | lines | CC |
|---|---|---|---|--:|--:|
| SHOP | WorkshopFlow | WorkshopFlow | workshop/WorkshopFlow.tsx:88-1623 | 1536 | 395 |
| CREATE | ProjectsGrid | ProjectsGrid | dashboard/ProjectsGrid.tsx:315-1696 | 1382 | 285 |
| HOME | DashboardLayout | DashboardLayout | layout/DashboardLayout.tsx:151-1227 | 1077 | 180 |
| HOME | AssetsGrid | AssetsGrid | dashboard/AssetsGrid.tsx:161-850 | 690 | 160 |
| SHOP | LayerTree | LayerTree | workshop/LayerTree.tsx:179-868 | 690 | 222 |
| SHOP | LayerEditorModal | LayerEditorModal | workshop/LayerEditorModal.tsx:41-416 | 376 | 104 |
| SHOP | WorkflowPicker | WorkflowPicker | workshop/WorkflowPicker.tsx:89-451 | 363 | 51 |
| SHOP | WorkshopOverview | WorkshopOverview | workshop/WorkshopOverview.tsx:173-529 | 357 | 64 |
| HOME | ThreeDViewer | ThreeDViewer | dashboard/ThreeDViewer.tsx:37-382 | 346 | 35 |
| SHOP | PipelineNodeCard | PipelineNodeCard | workshop/PipelineNodeCard.tsx:104-444 | 341 | 77 |
| STUDIO | Viewport | Viewport | draw/Viewport.tsx:46-321 | 276 | 122 |
| SHOP | NodeInspector | NodeInspector | workshop/NodeInspector.tsx:194-463 | 270 | 37 |
| SHOP | AppShell | AppShell | layout/AppShell.tsx:37-289 | 253 | 25 |
| SHOP | WorkflowMenu | WorkflowMenu | workshop/WorkflowMenu.tsx:47-266 | 220 | 41 |
| SHOP | LayersPanelBody | LayersPanelBody | workshop/LayerSystem.tsx:191-409 | 219 | 47 |
| STUDIO | TextPanel | TextPanel | draw/TextPanel.tsx:23-230 | 208 | 56 |
| HOME | StoryboardView | StoryboardView | dashboard/StoryboardView.tsx:33-237 | 205 | 18 |
| HOME | IllustrationReviewBoard | IllustrationReviewBoard | dashboard/IllustrationReviewBoard.tsx:29-226 | 198 | 13 |
| SHOP | ChoiceWheel | ChoiceWheel | workshop/ChoiceWheel.tsx:25-217 | 193 | 26 |
| STUDIO | LayerPanel | LayerPanel | draw/LayerPanel.tsx:31-219 | 189 | 95 |
| STUDIO | StudioFrame | StudioFrame | draw/DrawingStudio.tsx:71-242 | 172 | 89 |
| SHOP | FieldWidget | FieldWidget | workshop/NodeInspector.tsx:27-192 | 166 | 41 |
| HOME | HomeLeftPanel | HomeLeftPanel | dashboard/HomeLeftPanel.tsx:164-328 | 165 | 28 |
| HOME | SourcesGrid | SourcesGrid | dashboard/SourcesGrid.tsx:42-206 | 165 | 12 |
| SHOP | VariantInfoBody | VariantInfoBody | workshop/LayerSystem.tsx:429-580 | 152 | 25 |
| HOME | HomeLeftToolbar | HomeLeftToolbar | dashboard/HomeLeftToolbar.tsx:34-180 | 147 | 16 |
| STUDIO | AiPanel | AiPanel | draw/AiPanel.tsx:16-160 | 145 | 74 |
| SHOP | SceneStrip | SceneStrip | workshop/SceneStrip.tsx:15-155 | 141 | 19 |
| SHOP | renderRow | LayerTree | workshop/LayerTree.tsx:635-762 | 128 | 42 |
| SHOP | NodeDeck | NodeDeck | workshop/NodeDeck.tsx:16-143 | 128 | 30 |
| HOME | AssetCardsGrid | AssetCardsGrid | dashboard/AssetCardsGrid.tsx:14-139 | 126 | 13 |
| HOME | StoryEditor | StoryEditor | dashboard/StoryEditor.tsx:38-161 | 124 | 8 |
| SHOP | layout | WorkshopOverview | workshop/WorkshopOverview.tsx:219-334 | 116 | 30 |
| SHOP | RetouchPanel | RetouchPanel | workshop/RetouchPanel.tsx:23-135 | 113 | 27 |
| HOME | handleGenerate | DashboardLayout | layout/DashboardLayout.tsx:403-507 | 105 | 31 |
| HOME | createMannequinMesh | (module) | dashboard/ThreeDViewer.tsx:386-484 | 99 | 1 |
| SHOP | SelectionBar | SelectionBar | workshop/SelectionBar.tsx:32-129 | 98 | 28 |
| SHOP | BlueprintShelf | BlueprintShelf | workshop/BlueprintShelf.tsx:53-142 | 90 | 12 |
| SHOP | renderPanelBody | WorkflowMenu | workshop/WorkflowMenu.tsx:158-247 | 90 | 16 |
| SHOP | onTreeKeyDown | LayerTree | workshop/LayerTree.tsx:390-476 | 87 | 50 |
| SHOP | LayerOverlay | LayerOverlay | workshop/LayerSystem.tsx:39-124 | 86 | 32 |
| HOME | PipelineStatusCard | PipelineStatusCard | dashboard/PipelineStatusCard.tsx:17-95 | 79 | 9 |
| HOME | ServicesUsagePanel | ServicesUsagePanel | dashboard/ServicesUsagePanel.tsx:15-89 | 75 | 2 |
| SHOP | handleDrop | WorkshopFlow | workshop/WorkshopFlow.tsx:462-526 | 65 | 11 |
| STUDIO | CurveEditor | CurveEditor | draw/CurveEditor.tsx:17-81 | 65 | 20 |
| CREATE | formatChips | (module) | dashboard/ProjectsGrid.tsx:242-302 | 61 | 42 |

## 5. Call graphs inside the biggest files (named functions/handlers → named functions they call or bind as handlers)

### dashboard/ProjectsGrid.tsx (1699 lines, 47 named functions, 9 with CC ≥ 10)
```
ProjectsGrid [1382L cc285] → handleNewProject, ensureProject, findNodeByPath, refreshCloudSyncStatus, resetDraft, splitList, splitLength, formatsOf, aspectsOf, closeModal, hardwareLabel, useMeasuredBytes, formatDate, getProjectAssets …+24
handleEditProject [31L cc14] → resetDraft, splitList, splitLength, formatsOf, aspectsOf
bytesOf [6L cc4] → storedBytes, assetFileUrl
useMeasuredBytes [25L cc10] → storedBytes, assetFileUrl
formatChips [61L cc42] → aspectsOf, splitList
handleSaveProject [49L cc17] → hardwareLabel, closeModal
radioGroup [7L cc4] → withExtras, radioChip
formatsOf [7L cc5] → formatIdOf
handleNewProject [5L cc1] → resetDraft
closeModal [6L cc1] → resetDraft
handleModalKeyDown [23L cc12] → closeModal
group [17L cc5] → radioKeys
section [30L cc7] → toggleValue
ratioGlyph [3L cc1] → ratioOf
fan-in top: resetDraft×4, aspectsOf×3, splitList×3, closeModal×3, storedBytes×2, assetFileUrl×2, splitLength×2, formatsOf×2
```

### workshop/WorkshopFlow.tsx (1624 lines, 54 named functions, 9 with CC ≥ 10)
```
WorkshopFlow [1536L cc395] → applyPending, capture, toScene, touches, nodesInSceneRect, esc, selectionElements, sceneBoundsOf, glideTo, focusElements, ungroupSelection, groupSelection, doubleClickTarget, fitView …+22
onCanvasPointerUpCapture [25L cc12] → doubleClickTarget, esc, focusElements
handlePointerDown [26L cc14] → capture, toScene
handlePointerMove [26L cc5] → toScene, nodesInSceneRect
focusElements [9L cc4] → sceneBoundsOf, glideTo
centerSelection [1L cc1] → focusElements, selectionElements
onKey [16L cc15] → ungroupSelection, groupSelection
linkWheelSlices [32L cc6] → colorOf
nodesInSceneRect [24L cc12] → touches
handlePointerUp [21L cc6] → nodesInSceneRect
handleDrop [65L cc11] → toScene
selectionElements [8L cc6] → esc
groupSelection [18L cc11] → focusElements
trackWire [3L cc1] → toScene
fan-in top: toScene×5, focusElements×4, nodesInSceneRect×3, esc×3, capture×2, touches×2, selectionElements×2, sceneBoundsOf×2
```

### layout/DashboardLayout.tsx (1230 lines, 18 named functions, 4 with CC ≥ 10)
```
DashboardLayout [1077L cc180] → resolveGenerationSettings, buildFullPrompt, getReferenceImageUrl, handleGenerate, handleToolbarAction, handleOpenProject, handleImgDragStart, handleImgDragOver, handleImgDrop, handleKeyDown, toggleReferenceAsset, toggleComposition
handleGenerate [105L cc31] → buildFullPrompt, getReferenceImageUrl
handleGenerateCharacter [16L cc7] → handleGenerate
handleKeyDown [6L cc4] → handleGenerate
fan-in top: handleGenerate×3, buildFullPrompt×2, getReferenceImageUrl×2, resolveGenerationSettings×1, handleToolbarAction×1, handleOpenProject×1, handleImgDragStart×1, handleImgDragOver×1
```

### workshop/LayerTree.tsx (871 lines, 43 named functions, 9 with CC ≥ 10)
```
LayerTree [690L cc222] → focusRow, plural, keyboardInList, displayName, layerById, setRenaming, openRowMenu, startRename, back, doDuplicate, doGroup, doUngroup, doMove, doDelete …+17
rowMenuItems [24L cc10] → layerById, focusRow, startRename, back, doDuplicate, doGroup, doUngroup, doMove, doDelete
onTreeKeyDown [87L cc50] → focusRow, select, handled, actionIds, doMove, go, startRename, doDelete, openRowMenuAtRow
renderRow [128L cc42] → displayName, onRowPointerDown, select, openRowMenu, kindIcon, setRenaming, commitRename, cancelRename, startRename
onListPointerMove [30L cc11] → layerById, plural, displayName, findScroller, computeTarget, paint
onRootKeyDown [12L cc10] → actionIds, doDuplicate, doUngroup, doGroup
Menu [49L cc12] → enabled, focus, onKeyDown
commitRename [10L cc6] → setRenaming, layerById, focusRow
onKeyDown [12L cc7] → enabled, focus
doDuplicate [6L cc2] → keyboardInList, plural
doGroup [6L cc2] → keyboardInList, plural
doUngroup [7L cc2] → keyboardInList, displayName
startRename [6L cc2] → layerById, setRenaming
cancelRename [5L cc2] → setRenaming, focusRow
go [9L cc6] → focusRow, select
autoScroll [17L cc6] → computeTarget, paint
finishDrag [10L cc5] → doMove, plural
doDelete [7L cc4] → plural
fan-in top: focusRow×7, plural×6, layerById×5, setRenaming×5, keyboardInList×4, displayName×4, startRename×4, doMove×4
```

### dashboard/AssetsGrid.tsx (851 lines, 31 named functions, 5 with CC ≥ 10)
```
AssetsGrid [690L cc160] → readDismissed, listFolders, writeDismissed, parentFolder, projectIdForFolder, unusedName, placeCopy, hideFromLibrary, handleFilesSelected, handleImportClick, folderTitle, toggleSelected, getIconForType, formatDuration …+7
transferAssets [35L cc12] → projectIdForFolder, placeCopy, hideFromLibrary
openFolder [21L cc12] → parentFolder, projectIdForFolder
placeCopy [22L cc3] → unusedName, projectIdForFolder
copyAssets [13L cc10] → parentFolder, placeCopy
folders [1L cc1] → listFolders
hideFromLibrary [7L cc1] → writeDismissed
deleteAssets [27L cc9] → hideFromLibrary
fan-in top: projectIdForFolder×4, parentFolder×3, placeCopy×3, hideFromLibrary×3, listFolders×2, writeDismissed×2, unusedName×2, readDismissed×1
```

### draw-ui/engine.ts (676 lines, 81 named functions, 8 with CC ≥ 10)
```
endStroke [16L cc11] → unionRect, ctxOf, clipRect, cropImageData
fillAt [31L cc27] → ctxOf, parseColor, cropImageData
beginStroke [18L cc12] → makeCanvas, ctxOf
init [34L cc22] → ctxOf
saveCustomBrush [7L cc2] → uid
layerMask [8L cc5] → makeCanvas
pushStroke [8L cc4] → unionRect
addRaster [10L cc7] → ctxOf
duplicate [10L cc6] → ctxOf
descendants [5L cc5] → walk
parseColor [12L cc4] → makeCanvas
fan-in top: ctxOf×6, makeCanvas×3, unionRect×2, cropImageData×2, uid×1, clipRect×1, parseColor×1, walk×1
```

## 6. Duplicated sub-trees across surfaces (intrinsic JSX classified by tag + CSS-module class; each row = a separate implementation)

### LayerRow: 7 JSX sites, 3 distinct class implementations, surfaces: SHOP/STUDIO
implementations per surface → HOME:0 CREATE:0 SHOP:1 STUDIO:3
`row`×3 (SHOP/STUDIO, workshop/LayerTree.tsx:645) · `rowMain`×2 (STUDIO, draw/LayerPanel.tsx:134) · `row2`×2 (STUDIO, draw/LayerPanel.tsx:191)

### Slider: 10 JSX sites, 2 distinct class implementations, surfaces: SHOP/STUDIO
implementations per surface → HOME:0 CREATE:0 SHOP:1 STUDIO:1
`slider`×5 (SHOP, workshop/LayerSystem.tsx:293) · `range`×5 (STUDIO, draw/AiPanel.tsx:130)

### Tabs: 22 JSX sites, 11 distinct class implementations, surfaces: HOME/SHOP/STUDIO
implementations per surface → HOME:4 CREATE:0 SHOP:7 STUDIO:3
`deckTab`×8 (SHOP, workshop/NodeDeck.tsx:34) · `tabs`×3 (HOME/SHOP/STUDIO, layout/DashboardLayout.tsx:653) · `tab`×3 (HOME/STUDIO, layout/DashboardLayout.tsx:654) · `platformTabsCompact`×1 (HOME, layout/DashboardLayout.tsx:861) · `platformTabCompact`×1 (HOME, layout/DashboardLayout.tsx:863) · `deckTabs`×1 (SHOP, workshop/NodeDeck.tsx:33) · `insTabs`×1 (SHOP, workshop/NodeInspector.tsx:266) · `library`×1 (SHOP, workshop/WorkflowPicker.tsx:192) · `project`×1 (SHOP, workshop/WorkflowPicker.tsx:195) · `saved`×1 (SHOP, workshop/WorkflowPicker.tsx:198) · `tabPanel`×1 (STUDIO, draw/DrawingStudio.tsx:214)

### Chip/ToggleChip: 57 JSX sites, 21 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:13 CREATE:3 SHOP:7 STUDIO:1
`chip`×20 (SHOP/STUDIO, workshop/WorkflowPicker.tsx:229) · `sectionToggle`×5 (HOME/CREATE/SHOP, layout/DashboardLayout.tsx:1020) · `metaChip`×5 (HOME, dashboard/AssetsGrid.tsx:756) · `filterChip`×4 (HOME, layout/DashboardLayout.tsx:666) · `advancedChips`×4 (HOME, layout/DashboardLayout.tsx:1070) · `chipBtn`×4 (HOME, layout/DashboardLayout.tsx:1072) · `searchToggle`×1 (HOME, layout/DashboardLayout.tsx:613) · `filterChipsRow`×1 (HOME, layout/DashboardLayout.tsx:680) · `referenceChips`×1 (HOME, layout/DashboardLayout.tsx:964) · `referenceChip`×1 (HOME, layout/DashboardLayout.tsx:968) · `referenceChipLabel`×1 (HOME, layout/DashboardLayout.tsx:974) · `referenceChipRemove`×1 (HOME, layout/DashboardLayout.tsx:975) · `advancedToggle`×1 (HOME, layout/DashboardLayout.tsx:1056) · `sourceChip`×1 (HOME, dashboard/AssetsGrid.tsx:700) · `menuInfoToggle`×1 (CREATE, dashboard/ProjectsGrid.tsx:1113) · `tag`×1 (CREATE, dashboard/ProjectsGrid.tsx:1239) · `toggle`×1 (SHOP, workshop/NodeInspector.tsx:106) · `toggleKnob`×1 (SHOP, workshop/NodeInspector.tsx:112)

### ToolButton/IconButton: 116 JSX sites, 37 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:11 CREATE:4 SHOP:18 STUDIO:5
`iconBtn`×25 (SHOP/STUDIO, workshop/LayerTree.tsx:681) · `btn`×13 (STUDIO, draw/AiPanel.tsx:106) · `tbtn`×11 (SHOP, workshop/NodeDeck.tsx:130) · `layerIconBtn`×7 (SHOP, workshop/NodeDeck.tsx:47) · `selectionBtn`×6 (SHOP, workshop/SelectionBar.tsx:80) · `rowBtn`×6 (STUDIO, draw/BrushLibrary.tsx:42) · `layerAddBtn`×4 (SHOP, workshop/LayerSystem.tsx:487) · `inspectorClose`×3 (SHOP, workshop/LayerEditorModal.tsx:212) · `flattenBtn`×3 (SHOP, workshop/LayerSystem.tsx:399) · `toolBtn`×3 (SHOP, workshop/LayerTree.tsx:798) · `smallBtn`×3 (SHOP, workshop/WorkflowMenu.tsx:165) · `bannerClose`×2 (HOME, dashboard/AssetsGrid.tsx:520) · `toolbarBtn`×2 (CREATE, dashboard/ProjectsGrid.tsx:1084) · `editorToolBtn`×2 (SHOP, workshop/LayerEditorModal.tsx:184) · `addBtn`×2 (SHOP, workshop/LayerTree.tsx:774) · `variantIconBtn`×2 (SHOP, workshop/NodeDeck.tsx:80) · `groupFoldBtn`×2 (SHOP, workshop/WorkshopFlow.tsx:1255) · `avatarBtn`×1 (HOME, layout/DashboardLayout.tsx:625)

### MenuItem: 13 JSX sites, 11 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:7 CREATE:1 SHOP:3 STUDIO:1
`menuItem`×2 (SHOP/STUDIO, workshop/LayerTree.tsx:124) · `addMenuItemSub`×2 (SHOP, workshop/WorkshopFlow.tsx:1002) · `styleOption`×1 (HOME, layout/DashboardLayout.tsx:883) · `genOptionsRow`×1 (HOME, layout/DashboardLayout.tsx:940) · `referenceOption`×1 (HOME, layout/DashboardLayout.tsx:997) · `referenceOptionThumb`×1 (HOME, layout/DashboardLayout.tsx:1004) · `referenceOptionPlaceholder`×1 (HOME, layout/DashboardLayout.tsx:1006) · `referenceOptionLabel`×1 (HOME, layout/DashboardLayout.tsx:1008) · `referenceOptionCheck`×1 (HOME, layout/DashboardLayout.tsx:1009) · `coverOption`×1 (CREATE, dashboard/ProjectsGrid.tsx:1502) · `addMenuItem`×1 (SHOP, workshop/WorkshopFlow.tsx:1007)

### Section/legend: 54 JSX sites, 15 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:7 CREATE:9 SHOP:4 STUDIO:1
`groupLabel`×14 (STUDIO, draw/AiPanel.tsx:95) · `sectionTitle`×9 (HOME/CREATE/SHOP, dashboard/AssetCardsGrid.tsx:52) · `section`×8 (HOME/CREATE/SHOP, dashboard/AssetCardsGrid.tsx:51) · `advancedSection`×4 (HOME, layout/DashboardLayout.tsx:1064) · `advancedSectionHeader`×4 (HOME, layout/DashboardLayout.tsx:1065) · `sectionCount`×3 (HOME/SHOP, dashboard/AssetCardsGrid.tsx:54) · `sectionHead`×2 (CREATE/SHOP, dashboard/ProjectsGrid.tsx:1379) · `sectionCode`×2 (CREATE, dashboard/ProjectsGrid.tsx:1380) · `sectionSummary`×2 (CREATE, dashboard/ProjectsGrid.tsx:1390) · `sectionHeader`×1 (HOME, dashboard/SourcesGrid.tsx:123) · `sectionSubtitle`×1 (HOME, dashboard/SourcesGrid.tsx:127) · `group`×1 (CREATE, dashboard/ProjectsGrid.tsx:1357) · `groupLegend`×1 (CREATE, dashboard/ProjectsGrid.tsx:1358) · `groupTitle`×1 (CREATE, dashboard/ProjectsGrid.tsx:1359) · `sectionBody`×1 (CREATE, dashboard/ProjectsGrid.tsx:1400)

### Panel/GlassPanel: 46 JSX sites, 23 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:12 CREATE:2 SHOP:9 STUDIO:4
`panelBody`×12 (HOME/STUDIO, dashboard/HomeLeftPanel.tsx:256) · `panel`×6 (HOME/SHOP/STUDIO, dashboard/HomeLeftPanel.tsx:246) · `statCard`×4 (HOME, dashboard/ServicesUsagePanel.tsx:47) · `panelHeader`×3 (HOME/SHOP, dashboard/HomeLeftPanel.tsx:247) · `templatePanel`×2 (HOME, layout/DashboardLayout.tsx:1139) · `card`×2 (HOME, dashboard/AssetCardsGrid.tsx:63) · `genResultCard`×1 (HOME, layout/DashboardLayout.tsx:787) · `heroAdvancedPanel`×1 (HOME, layout/DashboardLayout.tsx:1024) · `advancedPanel`×1 (HOME, layout/DashboardLayout.tsx:1063) · `assetCard`×1 (HOME, dashboard/AssetsGrid.tsx:667) · `cardMenu`×1 (HOME, dashboard/AssetsGrid.tsx:731) · `panelCollapsed`×1 (HOME, dashboard/HomeLeftPanel.tsx:223) · `projectCard`×1 (CREATE, dashboard/ProjectsGrid.tsx:1048) · `cardToolbar`×1 (CREATE, dashboard/ProjectsGrid.tsx:1082) · `onboardingCard`×1 (SHOP, layout/AppShell.tsx:234) · `deckPanel`×1 (SHOP, workshop/NodeDeck.tsx:27) · `sceneCard`×1 (SHOP, workshop/SceneStrip.tsx:102) · `inlinePanel`×1 (SHOP, workshop/WorkflowMenu.tsx:260)

### Button: 142 JSX sites, 62 distinct class implementations, surfaces: HOME/CREATE/SHOP/STUDIO
implementations per surface → HOME:21 CREATE:9 SHOP:33 STUDIO:5
`(no class) button`×39 (HOME/CREATE/SHOP, dashboard/HomeLeftPanel.tsx:228) · `filterButton`×8 (HOME/CREATE, dashboard/AssetsGrid.tsx:536) · `(no class) button[type=button]`×7 (HOME/SHOP, dashboard/AssetsGrid.tsx:809) · `btn`×6 (STUDIO, draw/AiPanel.tsx:143) · `filterDropItem`×5 (HOME, layout/DashboardLayout.tsx:695) · `quickAction`×5 (HOME, dashboard/HomeLeftPanel.tsx:260) · `(no class) button[type=button][role=menuitem]`×4 (HOME, dashboard/AssetsGrid.tsx:732) · `menuDanger`×3 (HOME/CREATE, dashboard/AssetsGrid.tsx:741) · `actionButton`×3 (HOME, dashboard/SourcesGrid.tsx:133) · `swatch`×3 (STUDIO, draw/ColorPanel.tsx:21) · `card`×2 (HOME/SHOP, dashboard/SourcesGrid.tsx:173) · `choice`×2 (CREATE, dashboard/ProjectsGrid.tsx:1300) · `onboardingNext`×2 (SHOP, layout/AppShell.tsx:278) · `trigger`×2 (SHOP, workshop/BlueprintShelf.tsx:129) · `fanItem`×2 (SHOP, workshop/ChoiceWheel.tsx:151) · `paintSwatch`×2 (SHOP, workshop/LayerEditorModal.tsx:228) · `savedMain`×2 (SHOP, workshop/WorkflowPicker.tsx:372) · `countBtn`×1 (HOME, layout/DashboardLayout.tsx:897) · `generateBtn`×1 (HOME, layout/DashboardLayout.tsx:902) · `apiKeyWarning`×1 (HOME, layout/DashboardLayout.tsx:930) · `templateCard`×1 (HOME, layout/DashboardLayout.tsx:1149) · `moduleCatHeader`×1 (HOME, layout/DashboardLayout.tsx:1197) · `moduleBadge`×1 (HOME, layout/DashboardLayout.tsx:1206) · `filterBarQuick`×1 (HOME, dashboard/AssetFilterBar.tsx:74) · `importCard`×1 (HOME, dashboard/AssetsGrid.tsx:622)

### Identical JSX shapes (tag + behavioural attrs + child tags) repeated in ≥ 2 files
- `label(className)>[]` ×31 in workshop/LayerSystem.tsx, workshop/NodeInspector.tsx, workshop/RetouchPanel.tsx, draw/AiPanel.tsx, draw/BrushPanel.tsx, draw/LayerPanel.tsx, draw/TextPanel.tsx
- `button(className,onClick)>[]` ×22 in layout/DashboardLayout.tsx, dashboard/HomeLeftPanel.tsx, dashboard/ProjectsGrid.tsx, layout/AppShell.tsx
- `button[type=button](className,onClick,type)>[]` ×16 in layout/DashboardLayout.tsx, dashboard/ProjectsGrid.tsx, workshop/WorkflowPicker.tsx, workshop/WorkshopOverview.tsx, draw/AiPanel.tsx, draw/CurveEditor.tsx, draw/DrawingStudio.tsx, draw/TextPanel.tsx
- `button(onClick,style)>[]` ×13 in dashboard/HomeLeftToolbar.tsx, dashboard/IllustrationReviewBoard.tsx, dashboard/StoryEditor.tsx, dashboard/StoryboardView.tsx, dashboard/ThreeDViewer.tsx
- `select(className,onChange,value)>[]` ×8 in dashboard/AssetFilterBar.tsx, workshop/LayerSystem.tsx, workshop/NodeInspector.tsx, workshop/RetouchPanel.tsx, draw/TextPanel.tsx
- `input(className,onChange,value)>[]` ×8 in workshop/LayerSystem.tsx, workshop/NodeInspector.tsx, workshop/RetouchPanel.tsx, workshop/WorkflowPicker.tsx, workshop/WorkshopFlow.tsx, draw/AiPanel.tsx
- `button[type=button](aria-pressed,className,onClick,type)>[]` ×7 in draw/BrushLibrary.tsx, draw/LayerPanel.tsx, draw/TextPanel.tsx
- `input[type=range](className,max,min,onChange,step,type,value)>[]` ×6 in workshop/LayerSystem.tsx, workshop/NodeInspector.tsx, workshop/RetouchPanel.tsx, draw/AiPanel.tsx
- `button(className,onClick,title)>[X]` ×5 in workshop/LayerEditorModal.tsx, workshop/NodeDeck.tsx, workshop/NodeInspector.tsx, workshop/SceneStrip.tsx, workshop/WorkflowMenu.tsx
- `button[type=button](aria-label,className,onClick,type)>[X]` ×4 in layout/DashboardLayout.tsx, dashboard/ProjectsGrid.tsx, workshop/ChoiceWheel.tsx, workshop/WorkflowPicker.tsx
- `input[type=file](onChange,style,type)>[]` ×4 in dashboard/AssetsGrid.tsx, workshop/LayerEditorModal.tsx, workshop/LayerSystem.tsx, workshop/NodeInspector.tsx
- `input[type=color](className,onChange,type,value)>[]` ×4 in workshop/LayerSystem.tsx, workshop/NodeInspector.tsx
- `input(className,onChange,onKeyDown,value)>[]` ×4 in workshop/NodeInspector.tsx, workshop/WorkflowMenu.tsx, workshop/WorkflowPicker.tsx
- `button(className,disabled,onClick,title)>[]` ×4 in workshop/NodeInspector.tsx, workshop/PipelineNodeCard.tsx, workshop/RetouchPanel.tsx, workshop/WorkshopFlow.tsx
- `label(className)>[span,input]` ×4 in draw/ColorPanel.tsx, draw/TextPanel.tsx

## 7. Dead-code candidates
- LOCAL `handleGenerateCharacter` (layout/DashboardLayout.tsx:571, 16L) declared, never referenced
