# Board — accessibilist (WCAG 2.2 AA technical juror, W1)

Sources: live DOM + CDP keyboard on http://127.0.0.1:3010 (browser session `ars-a11y`, 1440×900 dpr 1), `artifacts/swarm-w1/tech/S01..S18*.json`, source read-only (`components/dashboard/ProjectsGrid.tsx`, `ProjectsGrid.module.css`, `styles/globals.css`, `components/layout/DashboardLayout.tsx`).
My evidence files: `artifacts/swarm-w1/accessibilist/` — `audit-off.json` (every modal control: role, name, rect, fg/bg, ratio), `keyboard-chips.json` (Enter/Space toggles, on/off fill ratios, input focus ring, Create button gradient), `tab-order-modal.json` (70 Tab stops with modal open), `A01/A02/A03*.png`, `tech/A0*.json`.
Contrast method: computed `color` alpha-blended over every ancestor `background-color` (top-down composite), WCAG 2.x relative luminance. Gradient cases pixel-confirmed from the PNG with PIL (`uv run --with pillow`): per-column glyph-core vs local-median background. No source file edited.

### accessibilist-1 The Create New Project "dialog" is a plain div: no role, no modal semantics, no focus management, Escape does nothing   [OBSERVED] [sev: blocker]
- What: root `div.ProjectsGrid_modal_` has `role=null, aria-modal=null, aria-labelledby=null` (audit-off.json `dialog`); the AX tree contains no `dialog` node, only `heading "Create New Project" level 3`. Opening with keyboard (Tab ×16 to **New Project**, Enter) leaves focus **on New Project, outside the dialog** (`inDialog:false`). The dialog is reached only after **7 further Tab stops through the background page** (Platform, Source, Recent, project card, two unnamed 28×28 card buttons, "0 assets") — stop 8 is Close. After the last control (Create Project, stop 56) focus leaves to `<body>` then cycles through the whole page behind the scrim (stops 57-70): **no focus trap**. Escape pressed on a chip and in the name input: modal stays open (both `present:true`). Closing with Enter on × drops focus to `<body>` — **focus is not returned** to New Project.
- Why: WCAG 2.4.3 Focus Order (focus lands behind a modal), 2.1.2/2.1.1 (Escape is the expected dismiss key for `role=dialog`; no other keyboard dismiss than tabbing to ×), 4.1.2 (no dialog role/name), 1.3.1 (title not programmatically tied to the container).
- When: S02-S06 (every Create modal step).
- Where: `components/dashboard/ProjectsGrid.tsx:1059-1061` (overlay + modal divs), `:1063` (h3), open trigger `:277` via `DashboardLayout.tsx:734`.
- Who: keyboard and screen-reader users creating a project; owner designer lane (W2, ProjectsGrid). Next: designer.
- How: `browser_exec` session ars-a11y: `/home` → Tab until New Project → Enter (keyDown text='\r') → read `document.activeElement`; Tab ×70; Escape (key='Escape', vk 27). Fix shape: `role="dialog" aria-modal="true" aria-labelledby=<h3 id>`, initial focus on the name input, Tab/Shift-Tab trap, Escape closes, on close `.focus()` the opener; or native `<dialog>.showModal()` which gives trap + Escape + inert background for free.

### accessibilist-2 Chip on/off state is not exposed to assistive tech and differs from off by fill alone at 1.18-1.29:1   [OBSERVED] [sev: blocker]
- What: all 45 chips are `<button>` with **no `aria-pressed`/`aria-checked`** (AX tree: `button "Comic" {focusable}` — no `pressed` property). On-state = class `choiceOn` → background tone at 16 % alpha. Measured composite fills vs modal `#121215`: image on `rgb(53,27,42)` **1.19:1**, video on `rgb(37,30,57)` **1.18:1**, text on `rgb(30,42,58)` **1.29:1**; text colour, border, weight, glyph are identical on vs off. A screen-reader user hears "Comic, button" whether it is chosen or not; a sighted low-vision user gets a 1.2:1 cue.
- Why: 4.1.2 Name, Role, Value (state must be programmatically determinable); 1.4.11 Non-text Contrast (the visual indicator of state needs ≥3:1 against the adjacent/off state); 1.4.1 Use of Color (state carried by a colour shift only).
- When: S02-S06. Where: `ProjectsGrid.tsx:1115-1222` (chip buttons), `ProjectsGrid.module.css:766-787` (`.choice`, `.choiceOn[data-tone]`).
- Who: every user; owner designer (W2). How: `keyboard-chips.json.fills`; AX: `cdp('Accessibility.getFullAXTree')`.

### accessibilist-3 Chip groups have no group semantics; Format/Frame/Length behave as radios but are announced as independent buttons   [OBSERVED] [sev: major]
- What: each group label is `<span>` inside `div.formGroup` (`parentTag:'div', parentRole:null` for Format, Frame, Platforms, Locations, Style, Genre, Length, Other details). No `fieldset/legend`, no `role=group|radiogroup`, no `aria-labelledby`. Keyboard proof of mixed behaviour: Enter on Comic → on = [Comic, 4:3]; Space on Storyboard → on = [Storyboard, **16:9**] (Comic and 4:3 dropped, Frame overwritten); Enter Instagram + Space YouTube → both kept. So Format/Frame/Length are single-select, Platforms/Locations/Style/Genre multi-select — with identical markup and identical look.
- Why: 1.3.1 Info and Relationships (group name not programmatic: the user hears "Storyboard, button" with no "Format"), 3.3.2 Labels or Instructions (no instruction "choose any"/"choose one"), 4.1.2.
- When: S02-S06. Where: `ProjectsGrid.tsx:1113-1222`.
- How: `keyboard-chips.json` keys `afterEnterComic`, `afterSpaceStoryboard`, `afterPlatforms`. W2 target (U4 multi-select): every group = `<fieldset><legend>Format</legend>` (or `role="group" aria-labelledby`), every chip `aria-pressed="true|false"`; **do not** use radiogroup once Format/Frame become multi-select. If Length stays single, it alone becomes `role="radiogroup"` with `role="radio" aria-checked` and arrow-key roving tabindex.

### accessibilist-4 Measured contrast failures inside the modal   [OBSERVED; gradient PIXEL-CONFIRMED] [sev: major]
- What (text 11 px/400 chips, threshold 4.5:1):
  - video-tone chips (Reel, Movie, Video, 9:16, TikTok, YouTube) `#8b5cf6` on `#121215` **4.42:1 off** (fail), **3.75:1 on** (fail; pixel glyph-core max 3.74 on YouTube).
  - image-tone chips (Still, Comic, Storyboard, 1:1, 2.35:1, 4:3, Instagram) **5.30:1 off** (pass) → **4.45:1 on** (fail; pixel 4.43). Selecting a chip *lowers* its contrast.
  - helper text "These choices show on the card…" `#52525b` on `#121215` **2.42:1** (fail).
  - Close × glyph `#52525b` **2.42:1** (fails 1.4.11 3:1 for an icon-like control; and it is the only dismiss path).
  - **Create Project** (13 px/500, dark `rgb(10,10,11)` on `linear-gradient(135deg,#00d4aa→#7c3aed)`): DOM blend cannot resolve a gradient; pixel glyph-core ratio by text quarter = 7.31 / 5.81 / 4.88 / **4.02** → the last letters ("…ject") fail 4.5:1. Endpoint math: dark on teal 10.36, on violet **3.47**.
  - Pass: heading 17.91, group labels `#a1a1aa` 7.30, text-tone chips 7.35 off / 5.73 on, audio 8.21, folder 8.71, inputs 16.61.
- Non-text: chip borders vs modal 1.55-2.07:1 and input border `#27272a` **1.16:1** — acceptable only because chip text/placeholder identify the control, but the **text inputs have no visible boundary at 3:1** (1.4.11 for the input's identifying edge — fail on the bounding box, mitigated by the `#1a1a1f` fill which is itself 1.07:1).
- Where: `ProjectsGrid.module.css:755-787`, `styles/globals.css:28` (`--text-muted:#52525b`), `components/ui/Button.module.css` primary gradient.
- How: `audit-off.json`, `keyboard-chips.json`, pixel script `~/.hermes/cache/scratch/pxc.py` on `A03-modal-reopened.png`.

### accessibilist-5 Focus visibility: buttons OK, all three text inputs rely on a 1 px border colour change   [OBSERVED] [sev: major]
- What: chips, Close, Create show `outline: 2px solid #00d4aa, offset 2px` on `:focus-visible` (globals.css:219-221) — teal on `#121215` ≈ 9.8:1, passes 2.4.7. Inputs: `input:focus { outline:none }` (globals.css:278-279) and `.input:focus { border-color: accent }` (module.css:751-753): the only cue is the 1 px border going `#27272a → #00d4aa` (7.8:1 change, but a 1 px perimeter; no outline, no box-shadow). Passes 2.4.7 minimally; fails the 2.4.13 (AAA) area rule and will vanish on glass (see rules). Focus is never obscured inside the modal at 1440×900 (all 49 dialog stops `inView`), so 2.4.11 passes here — but at 900 px height the body scrolls (S03/S04), and nothing in the CSS scroll-pads the sticky actions footer: verify again at 768 px height.
- Where: `styles/globals.css:215-221, 278-279`, `ProjectsGrid.module.css:751-753`.

### accessibilist-6 Target size: Close × is 13×24 px; home filter chips 22 px high; workshop tree icons 16×16   [OBSERVED] [sev: minor (modal) / major (workshop)]
- What: Close × rect 930,107,**13×24** (fails 24×24; spacing exception plausible as nothing sits within 24 px but it is the sole dismiss control — make it 32×32). Modal chips are 25 px tall (pass 2.5.8 at 24, but the X chip is 26×25 — tightest). Home: Favorites/Platform/Source/Recent **22 px** high, "0 assets" 21 px, Collapse 23×23 (tech/S01). Workshop (S07-S18): **24-50 controls < 24 px** per step, e.g. Explorer "Expand folder"/"Actions for …" **16×16**, Open search 22×22.
- Why: 2.5.8 Target Size (Minimum).

### accessibilist-7 Unnamed controls on home and workshop   [OBSERVED] [sev: major]
- What: tech/S01 home: search `input.DashboardLayout_searchInput` has no label (AX falls back to placeholder "Search projects, assets, tags…"); two 28×28 `ProjectsGrid_toolbarBtn` icon buttons on each card have **no accessible name** (Tab stops 5-6 announce nothing). Modal: "Other details" input name comes from placeholder "Add a word, then Enter" only (span is not a `<label>`), and removable tag chips use `title="Remove"` but the name is the tag text — there is no "remove" verb in the name. Workshop: `SearchBar_input`, `Input_input` (207×26), `WorkshopFlow_inspectorTitle`, `WorkshopFlow_input/textarea`, `WorkshopFlow_addMenuSearch`, `WorkflowPicker_search` have no label (tech/S07-S14 `unnamed`).
- Why: 4.1.2, 1.3.1, 3.3.2.

### accessibilist-8 Muted text token `#52525b` fails everywhere it carries meaning   [OBSERVED] [sev: major]
- What: `--text-muted:#52525b` measures **2.24:1** on chip fill `#1a1a1f` (home Favorites/Platform/Source/Recent filter chips) and **2.56:1** on `#0a0a0b` (Collapse, All Assets tab, ~20 workshop icon buttons: Open search, Toggle Explorer, …). Text needs 4.5:1; icon-only buttons need 3:1.
- Where: `styles/globals.css:28`. Fix: raise to ≥ `#8a8a93` (≈5.7:1 on #0a0a0b, ≈5.2:1 on #1a1a1f) or reserve #52525b for disabled-only.

### accessibilist-9 Draft survives Close when opened from the top bar; Edit state may leak into "New Project"   [OBSERVED (draft) / INFERRED (edit leak)] [sev: major]
- What: I closed the modal (Enter on ×) with 6 chips on, re-opened with **New Project** → the same 6 chips were still on (`reopen … chips on persisted: [Storyboard,16:9,Instagram,YouTube,Drama,60s]`). Cause: top-bar New Project increments `triggerNewProject` → `ProjectsGrid.tsx:277` calls `setShowCreateModal(true)` **without** `resetDraft()` / `setEditingProject(null)` (only `handleNewProject` L534-538 resets). INFERRED: after "Edit project" → close → New Project, the modal would say "Edit Project" and save over the edited project. Not executed (would mutate a project); @frontend to confirm in code.
- Why: 3.3.4-adjacent (unexpected persistence), 3.2.2 predictable behaviour. Correction to frontend-5: the draft is *not* thrown away on overlay click in the top-bar path — it persists.

### accessibilist-10 Workshop overlays: the workflow picker is a real dialog but still leaks focus; Add-node menu has no role; inspector tabs have no tab semantics   [OBSERVED live] [sev: major]
- What (live, ars-a11y, fresh Untitled project, 1440×900): **Workflow picker** (S08) = `div[role=dialog][aria-modal=true][aria-labelledby→"Workflows"]`, initial focus in its search ✓ — but Escape (keydown seen by a capture listener: `['Escape']`) does **not** close it, **12 of 40** Tab presses land outside it, and closing via its Close button leaves focus on `<body>`. **Add node** menu (S14): container has `role=null, aria-label=null`; focus moves into "Find a group or a node" ✓; Escape sends focus to `<body>`, not back to Add node. **Inspector** (S10-S12): page has 0 `[role=tablist]` / 0 `[role=tab]` — Layers/Retouch/Info selection is visual only. Good pattern to reuse: Explorer toggles already carry `aria-pressed` ("Files search on — click to turn off" `true`, "Show web images in this menu" `false`, tech/S07).
- Why: 2.1.1/2.4.3 (dialog keyboard contract), 4.1.2 (menu/tab roles and selected state).
- Where: WorkflowPicker component (class `WorkflowPicker_*`), `WorkshopFlow_addMenu*`, inspector tabs in WorkshopFlow; Publish = `components/layout/AppShell.tsx:195` icon button named only by `title`.
- How: see jury evidence S08, S10, S14. The picker shows the target: copy its `role/aria-modal/aria-labelledby` + initial focus to the Create modal, then add the missing Escape/trap/return to both.

## Create modal audit table

Measured live, modal opened from `/home` top bar, 1440×900. "Name" = Chrome AX name. "State exposed" = programmatic on/off. Contrast = text vs composited background (DOM), ✱ = pixel-confirmed. Tab = stop number counted from New Project (stops 1-7 are background page).

| # | Control (group) | Role (AX) | Accessible name | State exposed | Contrast off → on | Target (w×h) | Keyboard |
|---|---|---|---|---|---|---|---|
| — | Modal container | none (div) | none | aria-modal ✗ | bg #121215, no backdrop-filter | 478 wide | focus not moved in; no trap; Esc ✗; focus not returned |
| — | Heading | heading L3 | "Create New Project" | — | 17.91 | — | — |
| 8 | Close × | button | "Close" (aria-label) | — | glyph 2.42 ✗ | **13×24 ✗** | Tab ✓, Enter closes ✓, focus → body ✗ |
| 9 | Project name | textbox | "Project name" (wrapping label ✓) | — | 16.61; border 1.16 | 446×33 | Tab ✓; focus = 1 px border only |
| 10-17 | Format: Still, Reel, Movie, Video, Script, Comic, Storyboard, Audio | button | chip text, no group | ✗ (class only) | image 5.30→4.45✱ ✗; video 4.42 ✗→3.75✱ ✗; text 7.35→5.73; audio 8.21 | 37-76×25 ✓ | Enter/Space ✓; **single-select**; overwrites Frame |
| 18-22 | Frame: 16:9, 9:16, 1:1, 2.35:1, 4:3 | button | chip text, no group | ✗ | image 5.30→4.45 ✗; 9:16 video 4.42 ✗ | 30-49×25 ✓ | Enter/Space ✓; single-select |
| 23-28 | Platforms: Instagram, TikTok, YouTube, X, Facebook, LinkedIn | button | chip text ("X" alone is ambiguous) | ✗ | Instagram 5.30→4.45 ✗; TikTok/YouTube 4.42→3.75 ✗; X/FB/LI 7.35→5.73 | 26-70×25 ✓ | multi ✓ |
| 29-35 | Locations ×7 | button | chip text | ✗ | 8.71 off; on fill 1.2 vs off | 39-58×25 ✓ | multi ✓ |
| 36-41 | Style ×6 | button | chip text | ✗ | 7.35 → 5.73 | 40-88×25 ✓ | multi ✓ |
| 42-47 | Genre ×6 | button | chip text | ✗ | 7.35 → 5.73 | 48-67×25 ✓ | multi ✓ |
| 48-53 | Length ×6 | button | chip text | ✗ | 7.35 → 5.73 | 35-54×25 ✓ | single, toggle-off |
| 54 | Characters | textbox | "Characters" (wrapping label ✓) | — | 16.61 | 446×33 | Tab ✓ |
| — | Other-details tag chips | button | tag text; title="Remove" | — (always on) | folder 8.71 | 25 high | Enter removes; name lacks "remove" |
| 55 | Other details | textbox | "Add a word, then Enter" (placeholder only ✗) | — | 16.61 | 446×33 | Enter adds tag ✓ |
| — | Group labels (Format…Other details) | generic span | not associated ✗ | — | 7.30 (11 px) | — | — |
| — | Helper text | static | — | — | **2.42 ✗** | — | — |
| 56 | Create Project | button | "Create Project" | — | gradient: 7.31→**4.02✱ ✗** at violet end | 119×34 ✓ | Enter ✓ (not tested to avoid creating a project) |

Dialog semantics summary: role=dialog ✗, aria-modal ✗, aria-labelledby ✗, initial focus ✗ (stays on opener), focus trap ✗ (14 page stops after Create), Escape ✗, return focus ✗ (body), background inert ✗, overlay click closes (pointer only).

## Rules for glass/neon
Numbers the designer must hold when the modal and chips move to translucent glass + neon accents (U13):
1. **Text on glass — design against the worst backdrop, not the average.** A `rgba(18,18,21,α)` panel over arbitrary content: body/chip text ≥ **4.5:1** (≥ **3:1** only for ≥ 24 px regular / ≥ 18.66 px bold). With white-ish text `#fafafa`, keep panel opacity **≥ 0.80** plus `backdrop-filter: blur(≥ 16px)`; prove it by compositing over pure white `#ffffff` (worst case) — at α 0.80 over white the panel is ≈ `#3e3e41`, `#fafafa` on it ≈ 10:1, `#a1a1aa` ≈ 3.9:1 ✗ → secondary text must be ≥ `#c4c4cc` on glass. Provide an opaque fallback under `@supports not (backdrop-filter: blur(1px))` and `prefers-reduced-transparency: reduce` → α 1.0.
2. **Neon text colours on dark glass**: today's tones measured on `#121215`: violet `#8b5cf6` 4.42 ✗, pink `#ec4899` 5.30, blue `#60a5fa` 7.35, green `#22c55e` 8.21, amber `#f59e0b` 8.71, teal `#00d4aa` ~9.8. Violet needs lightening to ≥ `#a78bfa` (≈ 6.6:1). Never set neon text on a neon-tinted *on* fill that reduces its ratio below 4.5 (today pink 5.30 → 4.45 and violet 4.42 → 3.75 when on).
3. **On-state indicator ≥ 3:1 against the off-state** (1.4.11) and **not colour-only** (1.4.1): add a non-colour signifier — check glyph ✓, 2 px inset ring, or weight 400 → 600 — and keep the fill change as reinforcement. Today the fill alone is 1.18-1.29:1.
4. **Glow is not a boundary.** `box-shadow` glow/outer neon with blur does not count toward 3:1 boundary contrast; the chip/input edge needs a solid ≥ 1 px border at ≥ **3:1** vs the glass behind it if the edge is what identifies the control (inputs today 1.16:1).
5. **Focus ring on glass**: ≥ **2 px solid** outline, **offset 2 px**, colour ≥ **3:1 against both the control and the glass behind it**; on mixed backdrops use a **double ring** (2 px `#00d4aa` + 2 px `#0a0a0b` outer, or `outline` + contrasting `box-shadow 0 0 0 4px`). Never `outline:none` on inputs (globals.css:278) without a replacement of equal area (2 px perimeter). Focus ring must not be the same neon as the *on* state, or "focused" and "selected" become indistinguishable — use teal for focus, tone colour for selected.
6. **Not obscured (2.4.11)**: a sticky glass footer/header inside the dialog must have `scroll-padding-block` ≥ its height so a focused chip is never under it; translucent overlap still counts as obscured if the ring is hidden.
7. **Gradient buttons**: text must pass 4.5:1 at **every** stop (Create Project fails at the violet stop, 3.47). Either white text with both stops ≤ L 0.18 (e.g. `#0f766e → #5b21b6`, white ≈ 5.5 / 8.9) or dark text with both stops ≥ L 0.40.
8. **Target size**: keep chips ≥ **24×24** (aim 32 high for pointer comfort), Close ≥ 24×24 (aim 32×32); glass padding must not shrink hit areas.
9. **Text spacing (1.4.12)**: chips must survive line-height 1.5, letter-spacing 0.12 em, word-spacing 0.16 em without clipping → no fixed chip heights, use `min-height` + padding.
10. **Motion**: neon pulses/glows obey `prefers-reduced-motion: reduce` (no pulsing > 3 flashes/s, 2.3.1).

## Questions
- Q-accessibilist-1 @designer: What non-colour mark (check glyph, ring, weight) shows a chip is *on*, and does it stay ≥ 3:1 against the *off* chip on the new glass?
- Q-accessibilist-2 @designer: How does each group say "pick any" vs "pick one" in visible text (group caption / count "2 of 8") so the legend can carry the same words?
- Q-accessibilist-3 @designer: Where does the cursor land when the modal opens — the name field, or the first group — and where does it return when the modal closes?
- Q-accessibilist-4 @designer: Design the Close control as a ≥ 32×32 target with a visible ≥ 3:1 glyph; is there also a visible "Cancel" (and does Esc mean Cancel = discard or keep draft)?
- Q-accessibilist-5 @designer: Draw the text-input focus state on glass: what 2 px ring (colour + offset) replaces today's 1 px border change?
- Q-accessibilist-6 @designer: Violet (video) tone text is 4.42:1 off / 3.75:1 on; which lighter violet do you choose, and does the *on* fill keep text ≥ 4.5:1?
- Q-accessibilist-7 @designer: The Create Project gradient falls to ~4.0:1 at its violet end; white text with deeper stops, or dark text with lighter stops?
- Q-accessibilist-8 @designer: How are Other-details tag chips marked as removable (× glyph + "Remove <tag>" label) so they are not confused with toggle chips?

## Answers
- A to Q-frontend-8 (@accessibilist): **Agree, with measurements.** Modal root has no `role="dialog"`/`aria-modal`/`aria-labelledby` (AX tree has no dialog node) — accessibilist-1. Once Format/Frame are multi-select, every group should be `fieldset/legend` (or `role="group" aria-labelledby`) and every chip `aria-pressed` — **not** radiogroup; only a group that stays single-select (Length) gets `role="radiogroup"` + `role="radio" aria-checked` + arrow-key roving tabindex. One correction to frontend-4/5: when opened from the top-bar **New Project** (`ProjectsGrid.tsx:277`) the draft is *not* reset — closing and reopening restores all chips (accessibilist-9); and frontend-4's 13×24 Close matches my live rect (930,107,13,24).

## Reconciliation (end of W1)
- **frontend** (jury/frontend.json): agree on all 18 steps. Adopted two of its live findings into my jury: S13 `+ Add scene` sits under `WorkshopFlow_inspectorBody` (also a **2.4.11** focus-obscured case), and S15 Publish opens SettingsModal with `[role=dialog]=0`. I did not re-run either one: my test project redirected to /home. frontend-8 confirms accessibilist-9 in code (edit state leaks into New Project).
- **optimiser**: `jury/optimiser.json` was still missing after 5 checks, 120 s apart. `agreeWith.optimiser = null` (no data either way).
