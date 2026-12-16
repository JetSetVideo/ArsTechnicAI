# R13 Film — Persona: Keyboard power user (Sam)

Walk: 2026-12-16, :3010, Playwright MCP own context (1440×900), project `R13 power-user sandbox`
(proj-6dc9738a…, deleted after). Paid routes fulfilled with 418 (no spend). Shots:
`artifacts/r13-film/shots/power-user/NN-*.png`. Scripts: `~/.hermes/cache/scratch/r13/power-user/s*.js`.
"Keys" = real `keyboard.press` calls counted in the script. Where the script moved focus with
`.focus()` (no user path exists) it is marked **teleport**.

## 1. Story

Sam has 20+ cards and a saved workflow. A shoot ends, eight stills come back, and Sam wants them cut into a
film in under a minute without touching the mouse: find the film node, send the eight pictures to it in one go,
order them, set 2 s / 1.5 s holds, play, and back out of anything wrong with ⌘Z. Today the canvas half of that
(wire by port + Enter, link wheel) works. The film half sits in a bottom overlay. It has no keyboard entry
point, loses focus after every add, and corrupts typed durations.

## 2. Walk log (measured)

| # | Step | Result | Keys | Evidence |
|---|---|---|---|---|
| W1 | Body → toolbar **Add node** by Tab | 46 Tabs. The Explorer tree (every project/file row) comes first. No shortcut opens Add node. | 46 | s4 trail; 02-workshop.png |
| W2 | Add node search, 8 queries | `film` → Import, Generate, Animate Image (no Sequence). `timeline` → **nothing**. `montage` → Sequence (FR alias, addMenuSearch.ts:46). `sequence`/`séquence` → Sequence, Animatic. | — | 03-addnode-film.png |
| W3 | Add an Import by keyboard (search "import", ↓, Enter) | 1 node, 1 undo step. Focus lands on the new card's **output port**. Good. | 46+1+6+2 = 55 | s4 `focusAfterAdd` |
| W4 | 8 picture cards | 1 by keyboard, 7 via store + `[data-import-pick=files]`. 8 nodes × 1 version. | — | 04-eight-cards.png |
| W5 | Enter on the focused canvas, no wire | **Nothing opens**. There is no keyboard quick wheel, only the link wheel. | 1 | s6 `wheelNoWire:false` |
| W6 | Picture out port → Enter → Shift+Tab ×5 to canvas → Enter | The link wheel opens. Live region explains the next step. Tab from a port never reaches the canvas (0/40). Shift+Tab takes 5. | 7 | s6/s8; 05-link-wheel-from-picture.png |
| W7 | Wheel slices for a **picture** wire | Moodboard, Script, World, Storyboard{Storyboard Frames, Animatic}, Visuals{7}, Motion{Animate Image, Motion Direction}, Delivery{Thumbnail, Publish}. **No Sequence, no film, no assembly slice.** | 22 to survey | s7; 06-wheel-storyboard-fan.png |
| W8 | Exploring the wheel with Enter | The **Script** slice has one option. Enter on it **committed a Prompt node + wire** with no fan (accidental add). Fixed with ⌘Z (1 step). | 1 | s8 `types` had `prompt-craft` |
| W9 | Make Animatic from card 1 via the wheel | 1 node + 1 wire. Focus lands on Animatic's Frames input. | 17 | s9; 07-animatic-spawned.png |
| W10 | Wire cards 2..8 → Animatic (out-port Enter, Tab to Frames, Enter) | 7/7 wired. The cost depends on DOM distance: **29, 25, 21, 17, 13, 9, 5** = 119 keys, plus a **teleport** to each source port (~4 Tab stops per card: Expand, Open, version badge, port). 1 undo step per wire, labelled "Linked pN.png to Animatic". | 119 | s9, s15 trail; 08-wired-into-animatic.png |
| W11 | Picture → **Sequence** `clips` | Refused: the port is `video` (catalog.ts:1038) and `portsCompatible` has no image→video rule (catalog.ts:1401-1411). By keyboard, Enter on "Clips input of Sequence" adds 0 edges. The live region **still says "Wire started…"** (silent refusal). | 3 | s15; 12-picture-to-sequence-refused.png |
| W12 | Multi-select 8 cards | Keyboard: **impossible**. Shift+Space on a focused card does nothing; pick is pointer-only (PipelineNodeCard.tsx:447-494). Shift-click on the picture centre picked **0/6**. Shift-click on the header icon picked 8/8. | — | 09/09b/09c-*.png |
| W13 | "Send selection to film" | The selection bar offers only Group / Delete / Clear (SelectionBar.tsx:70-103). **No film action** for a selection. The per-card "Add to film" sits only in Inspector › Info (LayerSystem.tsx:577). | — | 09c-picked-selection-bar.png |
| W14 | Film strip **Add scene** by keyboard | 38 Tabs from the canvas. The menu has 8 items. After each pick, focus drops to **BODY (4/4 picks)** (SceneStrip.tsx:109 closes the menu, no focus return). The next Enter does nothing, and the following Tabs walk into the Inspector textarea. Only 4 of 8 were added in 76 keys. | 76 → 4 scenes | s10 `adds`; 10-film-strip-8-scenes.png |
| W15 | Strip Tab order | 5 stops per scene: seconds, transition, Earlier, Later, Remove → 40 stops for 8 scenes. There is no roving focus and no arrow navigation between clips. The transition select is truncated to "Hard c…". | — | s13 `tabOrderPerScene`; 09b |
| W16 | Reorder: focus "Earlier" on scene 5, Enter ×3 | Works, and focus **follows** the scene (keyed). 3 keys = 3 undo steps. | 3 | s13 `moves` |
| W17 | Type `1.5` into seconds | The store went **3 → 1 → 0 → 5**. Final **5 s**, not 1.5 s. 0 s was accepted despite `min=0.2`. One undo step **per keystroke**. Cause: `onChange → updateScene(Number(value))` per key (SceneStrip.tsx:203). | 4 | s13/s14 trail |
| W18 | Type `0:02` | Stored **2** (mm:ss not parsed). ArrowUp = +0.1 works. | 5 | s13 `afterMmss` |
| W19 | Esc inside the seconds field; ⌘Z inside it | Esc does **not** leave the field. ⌘Z ×10 inside it changed **nothing** (the undo handler skips INPUT, useProjectLifecycle.ts:84-86). | 11 | s13 `undoTrail`; s14 `focusAfterEsc` |
| W20 | Undo everything (after blur) | 22 → 0. Every step reversible. The film steps are all labelled **"Updated the film strip"** (13 identical labels, pipelineStore.ts:548). Wire/add steps have specific labels. | 22 | s14, s15 trails |

**Totals for Sam's target (8 pictures → ordered film with 2 holds), keyboard only, today:**
- Film strip path: ~38 Tabs to Add scene + 8 × (Enter + ≤8 Tabs + Enter), plus re-navigation after each focus loss. Measured: 76 keys gave 4/8, so ≥150 keys for 8.
- Reorder: 1 key per position.
- Holds: cannot be typed correctly (W17).
- Animatic path (closest to "wire into a film node"): 17 + 119 + 7 teleports, and the result is plan-only (no play, no export).
- **Focus losses: 4** (W14) + 1 trapped-in-field (W19). **Silent failures: 2** (W11, W8).

## 3. Where Sam got stuck
1. There is no film node to find. Neither Add node "film"/"timeline" nor the picture wheel leads to anything that assembles a cut (W2, W7).
2. Pictures cannot be wired into the only assembly node, and the keyboard refusal is silent (W11).
3. There is no keyboard multi-select and no selection→film action (W12, W13).
4. The film strip drops focus after each add, and its seconds field corrupts typed decimals (W14, W17).
5. ⌘Z does nothing while focus sits in a strip field, and Esc does not get you out (W19).

## 4. Verdict on DRAFT F1-F6
| Item | Verdict | Power-user amendment (evidence) |
|---|---|---|
| F1 Film node in Add node + wheel | **Agree, MUST** | `film`, `timeline`, `cut`, `clip`, `edit`, `montage`, FR `film/montage/séquence` must rank Film first (W2: "timeline" = 0 hits). It must appear on the link wheel for **image, image-set, video, group** wires (W7 has no assembly slice for pictures). |
| F2 Wire to order | **Agree, MUST** | The Film input accepts image/image-set/video (W11 refuses image→video today). Each wire = 1 undo step with a specific label (W10 pattern). Add a **selection → film** path; wiring 8 cards one by one cost 119 keys. |
| F3 Band / trim / timestamp | **Agree, MUST, with keyboard spec** | Commit on Enter/blur only, parse `s`, `s.f`, `mm:ss.f`, clamp ≥0.2 s, 1 undo step per commit (W17/W18). The band needs roving focus (one Tab stop, not 5 per clip, W15). |
| F4 Group 1/N split | Agree, SHOULD | Inner borders must be keyboard-reachable ([ ] keys below). A keyboard trim must flip the block to manual exactly like a drag. |
| F5 Play (Space, J/K/L) | **Agree with a conflict fix** | Space is **taken** on the canvas for pan (useCanvasInput.ts:20-37). Space plays only while focus is inside the Film band/editor; **K** is the canvas-safe play/pause. J/L are free. |
| F6 Few clicks/shortcuts | **Agree. This is the core gap.** | The targets in §6 are measurable key counts. Today's best path is ≥150 keys and still yields wrong durations. |

## 5. Taken keys (grep components/workshop + layout)
| Key | Owner (file:line) | Scope |
|---|---|---|
| ⌘Z / ⇧⌘Z / Ctrl+Y | flow/useProjectLifecycle.ts:84-96 (undo key from `settings.shortcuts.undo`, stores/settingsStore.ts:74) | window; skipped in INPUT/TEXTAREA/contentEditable |
| ⌘G / ⇧⌘G | flow/useCanvasSelection.ts:206-224 | window; not inputs, not `[data-layer-tree]` (own ⌘G) |
| Delete / Backspace | flow/useCanvasSelection.ts:41-53, 226-237 | canvas or body; ignored in `[data-canvas-overlay]` and if `defaultPrevented` |
| Space (hold = pan) | flow/useCanvasInput.ts:11, 20-37 | window; yields to SPACE_OWNERS only when the pointer is off-canvas |
| ←↑→↓ / ⇧arrows pan, + = - _ zoom, 0 fit | flow/useCanvasInput.ts:101-116 | only when the canvas div itself is the target (WorkshopFlow.tsx:245-251) |
| Escape | flow/useCanvasActions.ts:10, flow/AddNodeMenu.tsx:47, WorkflowPicker.tsx:138, history/HistoryControl.tsx:90, RunTargetButton.tsx:164 | close |
| Enter / Space on ports, ←→↑↓ between ports | PipelineNodeCard.tsx:683-698 (portKeyDown), 1073 (add slot) | port focus |
| Arrows / Tab / Enter / Space / Esc | ChoiceWheel.tsx:149-189 | wheel open |
| ⌘K search | settingsStore.ts:75, components/ui/SearchBar.tsx:368 | global |
| ⌘1, ⌘, | components/layout/AppShell.tsx:135, 138 | global |
| Enter/Esc in rename fields | WorkflowPicker.tsx:365-504, NodeInspector.tsx:810, SaveWorkflowDialog.tsx:72 | local |
| Inspector tabs arrows | NodeInspector.tsx:319 | local |

## 6. Proposed shortcut map (no collisions with §5)
Bare letters fire only when focus is NOT in input/textarea/contentEditable/`[data-layer-tree]` (the same guard as ⌘G), and never with ⌘/Ctrl/Alt (browser zoom stays free).

| Key | Scope | Action |
|---|---|---|
| **N** or **/** | canvas/body | Open Add node with the search focused (replaces 46 Tabs, W1) |
| **Enter** | canvas focused, no pending wire | Open the quick Add wheel at the viewport centre (today: nothing, W5) |
| **F** | canvas, with a picked/selected card or focused card | **Add selection to film**: appends every picked card's front picture (group = 1 block, F4) to the target Film node (last used, or the only one). If none exists, create one beside the selection. One undo step: "Added N shots to Film". |
| **⇧F** | canvas | Jump focus to the target Film node's band (creates it if absent) |
| **X** | focused card | Toggle pick (keyboard multi-select). Shift+Space cannot be used: the Space pan handler takes Space over the canvas. |
| **⌘A** | canvas div focused | Pick all cards (only when the canvas itself is the target) |
| Band: **←/→** | Film band (roving, one Tab stop) | Previous/next clip |
| Band: **⌥←/⌥→** | band | Move clip earlier/later (focus follows, like W16) |
| Band: **[ / ]** | band | Trim focused clip −/+0.1 s (⇧ = ±1 s); on a group inner border, move the border |
| Band: **Enter** | band | Edit the focused timestamp (Enter commits, Esc reverts and returns focus to the clip) |
| Band: **Delete/Backspace** | band | Remove the clip. Must `preventDefault()`: the global Delete (useCanvasSelection.ts:41-53) skips only overlays, and a Film *node* band is not an overlay, so an unhandled Delete would delete the whole node. |
| **K** (Space inside band) | film card/editor | Play/pause; **J/L** step back/forward 1 clip (⇧ = 1 s) |
| **E** | film editor | Export (opens the confirm; never renders without it) |

## 7. Top-10 requirements (MUST/SHOULD, measurable)
| ID | Level | Requirement | Acceptance (walk-checkable) |
|---|---|---|---|
| PU-1 | MUST | Film is findable | In Add node, `film`, `timeline`, `montage`, `cut`, `séquence` each rank Film **#1**. Film is listed on the link wheel for image, image-set, video and group-port wires (survey shows it in ≤ 2 keys after the wheel opens). |
| PU-2 | MUST | Picture wires are accepted | Wiring an Import(picture) out into Film adds 1 edge + 1 band clip. Incompatible targets announce "can't connect X to Y" in `[data-canvas-live]` (today silent, W11). |
| PU-3 | MUST | Selection → film in one key | With 8 cards picked, **F** gives `film.entries.length === 8`, in canvas order, as **1 undo step**. Keys from picked state = 1. |
| PU-4 | MUST | Keyboard multi-select | **X** on focused cards picks them. Picking 8 cards with Tab+X uses ≤ 8 × (stops per card + 1) keys. The selection bar shows "8 nodes" plus an "Add to film" button. |
| PU-5 | MUST | Durations are typed, not streamed | Typing `1.5` Enter gives 1.5 s. `0:02.5` gives 2.5 s. `0` gives an error or clamps to 0.2. Exactly **1 undo step** per committed edit. No intermediate store writes (W17 shows 3 → 1 → 0 → 5 today). |
| PU-6 | MUST | Focus never drops to BODY | After every film action (add, remove, reorder, timestamp commit, undo), `document.activeElement` is inside the film node or on the control that triggered it. **0 BODY landings** in an 8-add walk (today 4/4). |
| PU-7 | MUST | Band is one Tab stop with arrow roving | From the film card, Tab reaches the band in 1 stop. Visiting all 8 clips takes ≤ 8 arrow keys (today 40 Tab stops). ⌥←/⌥→ reorders with focus following. |
| PU-8 | MUST | No new key collisions | A unit test asserts that every film shortcut is absent from the §5 table under the same scope. Delete inside the band never deletes the Film node (store node count unchanged). Space inside the band plays; Space over the empty canvas still pans. |
| PU-9 | SHOULD | Specific undo labels | Film steps read "Added 8 shots to Film", "Moved p2 to #2", "Set p1 to 1.5 s". Not 13 × "Updated the film strip" (pipelineStore.ts:548). |
| PU-10 | SHOULD | Entry points without Tab marathons | **N**/**/** opens Add node, Enter on the canvas opens the quick wheel, **⇧F** focuses the Film band. Sam's whole task (8 pictures → film, 2 custom holds, play) takes **≤ 25 keys** after the cards are picked, with 0 mouse events. One-option wheel slices need a second Enter, or announce "adds Prompt" before committing (W8). |

## 8. Notes and opinions (marked)
- Opinion: the link-wheel wiring flow (W9/W10) is good and should be reused as is for Film. The costs come from DOM order, not from the design.
- Opinion: retire the bottom strip only after PU-6/PU-7 hold in the node. The strip also covers card faces at y > 770 (skill pitfall, reconfirmed in 04/09b).
- Measured side issue: the strip header's "Add scene" sits over the "0 nodes · 0 links" counter (02-workshop.png, bottom right).

Cleanup done: project draft and held-pictures JSON deleted. 16 `imp-*` files (8 webp + 8 `-original.png`) and their owner sidecars were removed from public/generated, and the Playwright context is closed.
