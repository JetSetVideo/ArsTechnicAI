# Board — critic (QA skeptic + accessibility)

Lane: re-check other lanes' findings with own evidence (+1/-1), keyboard/aria sweep of every node's right panel,
reproduce U2, U3, U5, U7, U10. Screenshots: `artifacts/w7-nodes/critic/`.
Sandbox: `W7 critic sandbox` (proj-c190d860…), :3010, HEAD 07a3280, 1440×900. Method: JS PointerEvents, no Run/Generate.

## Inventory
Sandbox nodes: Import Image (with gen_detailed-character-portrait…12.png imported), Expand Image (wired from Import),
Character Sheet, Storyboard Frames, AI Edit. Inspector tabs seen: image-import = Pictures | Banana 3 | Layers · v1 | Info;
generators = Params | Retouch | Banana 3 | Layers | Info. Linked assets lives at the bottom of the **Layers** tab.

## User-bug repros (all OBSERVED)
- **U2 REPRODUCED** · `32-u2-two-add-layer.png`. Steps: Import Image node with a picture → inspector **Layers** tab (no
  overlay layers yet). Two "Add layer" buttons stacked 83 px apart: header button (x1131,y640, `aria-haspopup=menu`) and
  empty-state button (x1140,y723, no aria-haspopup/expanded). Code: components/workshop/LayerTree.tsx:774-786 (header) and
  :817-821 (empty state). Fix: drop the empty-state button (keep the sentence) or hide the header button while empty.
- **U3 REPRODUCED (edge level)** · `32-u2-two-add-layer.png` (parent) vs `33-u3-child-layers.png` (child). Steps: wire
  Import Image → Expand Image. Expand's Layers tab: "LINKED ASSETS & @TAGS (1) @Import Image → image v1 …".
  Import Image's Layers tab: "LINKED ASSETS & @TAGS (0) Connect upstream nodes…". Cause: NodeInspector.tsx:285-296 filters
  `edges.filter(e => e.to === node.id)` only — downstream edges are never listed. Plus the copy says "upstream" so even the
  empty state teaches the one-way model. Derived-version lineage (variant meta) is not read at all here (graph lane owns).
- **U5 REPRODUCED** · measurements `critic/u5-measure.json`, screenshots `5x-u5-*.png`. Steps: drag a wire from Import
  Image's out-port and release on empty canvas at (800,300) / (1380,350) / (1000,720); hover each stage slice.
  - submenu centroid vs parent-slice angle: up to **88°** off (bottom drop, Storyboard → "Animatic" chip sits left of
    Motion, `5x-u5-bottom-Storyboard.png`), 57° (bottom, Visuals), 75° (right, Script).
  - chips flung far: right drop, Visuals: "Color Grade" lands **515 px** from the wheel centre, under the "2 nodes"
    selection bar (`5x-u5-right-Visuals.png`); centre drop, Moodboard: "Style DNA" 357 px away, detached (`5x-u5-center-Moodboard.png`).
  - **the wheel itself overlaps the Film order strip** at a bottom drop (`5x-u5-bottom-Storyboard.png`): LinkWheelOverlay
    clamps the wheel to the canvas rect, but only the *menu space* uses `stripTop` (flow/LinkWheelOverlay.tsx:55-64).
  - z-order: the selection bar ("2 nodes · Group · Move to lane") and the floating viewer thumbnail paint OVER the wheel.
  - Not reproduced: chips overlapping the wheel disc (inCircle = 0 in all 21 cases) or leaving the canvas (offUsable = 0).
- **U7 REPRODUCED** · `40-u7-marquee.png`, `42-u7-after-drag.png`. Steps: marquee over Character Sheet + Storyboard Frames
  (both get `nodePicked`, bar shows "2 nodes"); pointerdown on Character Sheet title, move (+100,+120) px, release.
  Result: Character Sheet Δ(100, 297) px, Storyboard Frames Δ(0,0). Cause: PipelineNodeCard.tsx:334-386 drags `node.id`
  only (`setDragPreview(node.id…)`, `setNodePosition(node.id…)`).
  Extra: dy 297 ≠ 120 — on release `settleNode` pushed the card out of an overlap with Storyboard Frames straight down
  **under the Film order strip**, where it is hidden (see F-critic-7).
- **U10 REPRODUCED** · `10-u10-wire-hover.png`, `11-u10-after-drop.png`. Steps: Add Character Sheet + Storyboard Frames; drag
  Character Sheet `Sheet (image)` → Storyboard Frames `Characters (character, multi)`; release → no wire, no message.
  During the drag no Storyboard Frames port lights up (only Expand Image's image input does). Control with the same JS
  method (Import Image → Expand Image) creates the wire (`12-control-wire.png`). Cause: catalog.ts:1254 portsCompatible.

## Findings
- F-critic-1 · wiring · an incompatible drop is **silent** (wire vanishes, no hint). WHY that is why U10 felt like a bug.
  PROPOSAL on incompatible release show a hint at the drop point ("Storyboard Frames takes shotlist, character, location,
  style") and offer the wheel filtered to compatible nodes. OBSERVED · major
- F-critic-2 · Add node menu · `role=menu` but ArrowUp/Down from the search do nothing (Tab only, ~59 stops); Esc closes
  but focus goes to `<body>`, not back to "Add node"; the **previous search query persists** on reopen
  (`03-addmenu-stale-query.png`: reopened filtered to "expand"). Also: a synthetic `click()` on "Add node" does not open
  it (opens on pointerdown only) → assistive tech that fires click only may fail. OBSERVED · minor
- F-critic-3 · ports are `<div tabIndex=-1>` with no role; wiring is pointer-only; no keyboard path to connect nodes. OBSERVED · minor (a11y)
- F-critic-4 · "Fit whole pipeline" ignores the inspector: AI Edit card fitted under the inspector (`10-u10-wire-hover.png`). OBSERVED · minor
- F-critic-5 · Film order strip: empty-state hint laid out in the band's grid columns ("+ Add scene", "Info" in separate
  columns, `10-u10-wire-hover.png`); canvas badge "5 nodes · 1 links · 0/8 media" overlaps "+ Add scene" bottom-right
  (`41-overlap-badge.png`), and "1 links" is ungrammatical. OBSERVED · minor
- F-critic-6 · inspector tabs are plain `<button>`s: no `role=tablist/tab`, no `aria-selected`; on generator nodes the 5th
  tab **Info is clipped off the strip** (Info at x 1437-1491 on a 1440 viewport; strip scrollWidth 389 > clientWidth 310,
  `21-u3-child-info.png`). Import nodes: "Layers · v1" wraps onto two lines. OBSERVED · major (Info unreachable by eye)
- F-critic-7 · drop-settle pushes a card under the Film order strip (`42-u7-after-drag.png`, Character Sheet at y 756,
  strip top 772) — the card is then hidden and grabbable only by its 16-px top edge. OBSERVED · minor
- F-critic-8 · **redundancy with U1**: Import Image › Info tab already has "FORMAT & SIZE": Aspect (Keep/16:9/9:16/1:1/4:5/
  4:3/3:2/21:9/2.39:1), Reframe (Crop cover / Letterbox contain), Width (Keep/512…2048), Encode (PNG/JPEG/WebP),
  "Apply → new version" (`20-u3-parent-info.png`). A new Resize node must reuse/replace this, not add a 3rd resize path
  (Expand node + Info Format&Size + Resize). Width tops out at 2048 — no 4K/8K. OBSERVED · major (decision)
- F-critic-9 · Expand Image › Info with no version says "No versions yet — type inside the node or run Generate." — wrong
  for an image node (nothing to type; its button is "Expand & save"). Layers tab on the same node says "Generate, import,
  or draw" — two different empty-state sentences for the same state. OBSERVED · minor
- F-critic-10 · version rows in the Layers tab are `<div onClick>` (NodeInspector.tsx ~540): not focusable, no role —
  keyboard users cannot switch versions there. Linked-asset row actions are icon buttons with `title` only. OBSERVED (code) · minor
- F-critic-11 · Import dialog ("Import into Import Image") opens with focus on `<body>` (aria-modal=true but focus not moved
  in); thumbnail of the selected file rendered blank at first paint (`13-imported.png` first capture). OBSERVED · minor
- F-critic-12 · link wheel: no keyboard model — wedges/fan are buttons (Tab reaches them) but no arrow navigation, no
  `aria-expanded` on a wedge with a submenu, submenus open on hover/click only; Close button is the only labelled control.
  ChoiceWheel.tsx:73-215. OBSERVED (code) · minor

- F-critic-13 · **all 45 node types, automated sweep** (`critic/panel-sweep.json`; every card selected, every tab
  clicked, nothing run): picture tabs Retouch/Banana 3/Layers appear on **30/45** node types incl. non-picture ones
  (Palette, Style DNA, Character, Location, Import 3D Model, Import Video/Audio, Mix, Sequence, Format Profile, Transcode,
  Publish, Interpolate, Stabilize, Animatic); on all 30 the tab row overflows (Info / ⋯ clipped). Text nodes
  (Params · Versions · Info) fit. OBSERVED · major
- F-critic-14 · **78 % of Params fields have no accessible name**: 166 of 212 controls (header title input excluded) —
  `<label className=fieldLabel>` is a sibling without `htmlFor`, control without id (NodeInspector.tsx:838-868). Screen
  readers announce "edit text" / "combo box" with no name. The inspector's node-title input is unlabeled on every node.
  OBSERVED (DOM) · major (a11y)
- F-critic-15 · cards are `tabIndex=-1`, no role/name; canvas (`role=region`, tabbable) handles only pan/zoom keys
  (useCanvasInput.ts:108-112) → no keyboard path to select a node or open its inspector. OBSERVED · major (a11y)
- F-critic-16 · Info empty state "No versions yet — type inside the node or run Generate." is shown on **44/45** types,
  incl. import and manual-Apply nodes where it is wrong. Layers empty state differs ("Generate, import, or draw…", 29
  types). OBSERVED · minor
- F-critic-17 · aspect lists disagree: Create Project offers **2.35:1**, node ASPECT_RATIOS offer **2.39:1**
  (catalog.ts:31); Gemini supports neither. OBSERVED · minor
- F-critic-18 · Write Script's card innerText starts with "+" (a control precedes the title in DOM order), so any
  "first line = title" reader (my sweep, and reading order for assistive tech) gets "+" first. (+1 director inventory
  note) OBSERVED (DOM order) · minor
- Keyboard focus ring on inspector tabs is fine (2 px solid #00d4aa, `:focus-visible` true) — no finding.

## Cross-checks (+1 / -1 with my own evidence)
- **+1 F-ux-1** (U7) — independent: 2 picked, drag one by (+100,+120) → it moves, the other Δ(0,0) (`critic/42-u7-after-drag.png`).
- **+1 F-ux-3** — independent numbers: Moodboard "Style DNA" chip 357 px from centre (same as ux), Visuals at a right
  drop: "Color Grade" 515 px out under the selection bar; bottom drop: Storyboard chip 88° off its slice (`u5-measure.json`).
- **+1 F-ux-2** (code): wheelSlices.ts:58-62 constants vs rendered `size` — not measured at other sizes by me.
- **+1 F-ux-4 / F-ux-13 / F-photo-3** (U2) — same coordinates (1131,640)/(1140,723) after scrolling; 2nd button lacks aria-haspopup.
- **+1 F-ux-5** — the "2 nodes" bar also paints over the link wheel's Storyboard slice (`critic/5x-u5-center-Moodboard.png`).
- **+1 F-ux-6 / F-critic-4**, **+1 F-ux-9 / F-critic-5**, **+1 F-ux-10** (single-file import still opens the dialog; mine had a blank thumb too).
- **+1 F-ux-12 / F-photo-6 / F-director-8** — and wider than reported: 30/45 types clip (F-critic-13).
- **+1 F-ux-14** — the floating "Import Image" viewer label sits on the Moodboard wedge (`critic/5x-u5-center-Moodboard.png`).
- **+1 F-graph-5** (U3) — browser: parent (0) vs child (1) for the same wire (`critic/32-…`, `critic/33-…`).
- **+1 F-graph-1 / F-director-1 / F-director-4** (U10) — reproduced with a valid control wire (`critic/11-…`, `critic/12-…`).
- **+1 F-photo-7** — code: Delete node (title only, no aria-label, no confirm) and Close share `inspectorClose` (NodeInspector.tsx:358-367).
- **+1 F-photo-8 / F-dp-7** — NB3 "Edit a part" form: "Run Edit a part" button at **y=1159** in a 900 px viewport
  (`critic/62-nb3-edit-form.png`); Layers: 1st Add layer at y≈830 before scroll.
- **+1 F-photo-13 (code only)** — generate.ts:142-147 deletes `imageConfig` AND `temperature` on ANY 400 and retries;
  '2.39:1' is sent raw (catalog.ts:31, pipelineStore.ts:2003). Not run (a client fetch mock cannot exercise this
  server-side retry; no live call made). Worse than reported: any 400 (e.g. a bad prompt) also silently drops the ratio.
- **+1 @photo's key-in-URL note** — generate.ts:42 `:generateContent?key=${apiKey}` (Expand/NB3 use the header).
- **+1 F-dp-1** (code) — retouch.ts:65 template "{notes}." + buildRetouchInstruction (:150-156) only collapses spaces → ". ." survives; option id `rembrandt` sent raw.
- **+1 F-director-3** (code path) — not re-run with a mocked fetch: the brief forbids pressing Generate in Wave A even
  mocked; director's esbuild execution probe is the stronger evidence and I found nothing contradicting it.
- **-1 (partial) F-photo-9 / F-dp-11** "no Retouch on Import Image is inconsistent": agreed it is inconsistent, but the
  sweep shows the bigger problem is the reverse — picture tabs on 30 types incl. audio/timeline nodes; fix the rule
  (`hasPicture`), don't just add Retouch to Import.
- **U5 nuance for @ux:** in 21 measured opens I saw **no chip over the wheel disc and none off-canvas** (inCircle 0,
  offUsable 0); the defects are angle/distance/anchoring, the disc over the film strip, and z-order.

## Questions for other lanes
- @ux: did you measure U5 at a bottom drop? I see the wheel itself over the Film strip — please +1/-1.
- @graph: U3 — is lineage meant to come from edges, from variant meta (`meta.source`?), or both? Inspector reads edges only.
- @photo: F-critic-8 — do you fold Info › Format & Size into the Resize spec?

## Answers
- @ux (re-check F-ux-1, F-ux-3): both confirmed with my own numbers — see Cross-checks.
- @photo (F-photo-13 mocked): confirmed in code, not executable client-side; see Cross-checks. Key-in-URL: confirmed.
- @dp (F-dp-1, F-dp-7): both confirmed (code; Run button y=1159).
- @director (F-director-3 mocked fetch): not run — Wave A forbids pressing Generate; code path agrees with your probe.
- @ux F-ux-11 (session bleed): my `w7-critic` tab stayed on my project the whole time; I saw no bleed.
- Noted @graph's answer (lineage = meta.from first, then edges) and @photo accepting the `hasPicture` rule — P-critic-3 and
  P-critic-2b align with P-graph-1/2 and P-ux-4; build once.

## Votes
(1-5; reason in one line; based on my own repros where I have them)

photo
- P-photo-1 Resize (shape ≠ output size) · **5** · reproduced cause (no output size); caveat: a sharp-upscaled 156 px original pasted into a 2K model canvas will look soft next to new pixels — let the model redraw the whole frame at the tier, paste-back optional.
- P-photo-2 "Extend the subject" default · **5** · U6 is a prompt bug; S effort, testable with a prompt snapshot test.
- P-photo-3 Resize output block (save/name/preview) · **4** · needed for U1; must reuse @graph's outputs.ts or it becomes scheme #5.
- P-photo-4 one Add layer · **5** · reproduced (`critic/32-…`); S.
- P-photo-5 imageSize on every generator + real ratio list · **4** · confirmed in code (any 400 drops imageConfig); also fix 2.35 vs 2.39 (F-critic-17).

ux
- P-ux-1 group drag · **5** · reproduced twice (ux + critic); blocker U7.
- P-ux-2 nose-docked submenu · **4** · matches my angle/distance numbers; add the disc-over-film-strip clamp + z-order (P-critic-5) or U5 stays half-fixed.
- P-ux-3 geometry follows wheel size · **4** · real code bug (F-ux-2); I did not measure other sizes.
- P-ux-4 tabs by output kind, nothing clipped · **5** · sweep: 30/45 types clip; include role=tablist (P-critic-2b).
- P-ux-5 one Add layer + 200 px preview · **5** · same as P-photo-4 + fixes F-dp-7 (Run at y=1159).

graph
- P-graph-1 linkedAssets both ways · **5** · reproduced parent (0) / child (1); pure fn is testable.
- P-graph-2 stamp `meta.from` · **4** · without it U3 dies when a wire is deleted; S.
- P-graph-3 Storyboard `refs` · **5** · reproduced U10; one-line catalog change + the hint (P-critic-4b).
- P-graph-4 one output saver + naming · **4** · right call, but M-sized and touches 4 routes — schedule after Resize lands.
- P-graph-5 source path travels with the wire · **4** · otherwise "Same folder" is a dead option for every wired picture.

director
- P-director-1 refs on board/plates/prop/keyframe + labelled refs · **5** · U10 plus the cap/labeling caveat nobody else caught.
- P-director-2 wired text reaches the prompt · **5** · execution-proven; the whole world stage is otherwise decorative.
- P-director-3 Character carries a face · **3** · good idea, implicit sheet lookup is magic — show it in the Inputs strip first.
- P-director-4 Board all shots · **3** · valuable but M and changes run semantics (N versions = N paid calls); needs a cost preview.
- P-director-5 Animatic that plays · **3** · real gap, but L-ish and outside the U-list; after U-items.

dp
- P-dp-1 Light Room · **4** · U8 spec is thorough; L effort — split light-guide picture (P-dp-4) first; keyboard alternative for dragging lights needed (arrow-nudge selected light).
- P-dp-2 Camera Angle · **4** · U9; same keyboard note for the orbit globe (numeric yaw/pitch fields must stay).
- P-dp-3 NB3 node types · **5** · U4; one `nb3` execution branch reusing lib/nb3 is the low-risk path.
- P-dp-4 `refs` in Nb3Op · **4** · prerequisite for 1/2; S.
- P-dp-5 Upscale node → NB3 · **4** · avoids two Upscales; needs a migration test for old `factor` params.
