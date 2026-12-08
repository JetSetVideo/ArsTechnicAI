# board-director — Film director & storyboard artist (Wave A)

Scope: stages `concept` (4), `script` (6), `storyboard` (3), non-image `world` nodes (character-profile, location-profile, model3d-import) + the world image generators' WIRING (character-sheet-gen, location-plate-gen, prop-design — their image options belong to @photo).
Status: audit done (code + browser + prompt probe). PROPOSALS-director.md written. Votes below once all six PROPOSALS exist.

## Inventory
Sandbox `W7 director sandbox` (proj-f51e7ff0…), Full startup pipeline + 8 added nodes (29 nodes). Screens `director/1x-insp-*.png`, `2x-insp-*.png`, `30-*`–`33-*`.
Tabs: text/data nodes = Params · Versions · Info (fits). Picture/video nodes (incl. Animatic, empty Storyboard Frames) = Params · Retouch · Banana 3 · Layers · Info · ⋯ (overflows, F-8). Footer = Generate (AI) or Apply (manual/compose).
| node | in → out | Params (sections: fields) | director verdict |
|---|---|---|---|
| Import References | — → image-set | Pictures… / Folder… / drop; (catalog note+tags not shown in panel) | ok; "Why these?" note & tags from catalog are not rendered |
| Generate Moodboard | refs:image-set* → image-set | CONCEPT theme, genre(18), era, textures, extra · STYLE art style(18), strength, mood(16), colour notes · GEN aspect(8), seed, alternatives | ok |
| Palette | image → palette | PALETTE count, mode(4) · MANUAL 6 swatches | ok; palette reaches only Style DNA/Key Visual/Color Grade (W7, W15) |
| Style DNA | refs, palette → style | IDENTITY art style, film stock(9), grain, contrast, saturation, keywords, avoid | **decorative**: its text reaches no prompt (F-3) |
| Import Script | — → script | SOURCE text, format(4) | ok (no file upload despite subtitle "Paste or upload") |
| Logline & Premise | concept:text → text | STORY premise, protagonist, stakes, genre, tone, format(7) · alternatives | concept input dropped (F-3) |
| Write Script | scripts*, logline, moodboard → script | custom panel: model, language(12), format chips(5), length+words, mode chips (New/Weave @tags/Continue/Refine), genre, tone, structure(7), dialogue(6), draft editor, Brief/Notes/Advanced | strongest node; card title renders as "+" (first line of card) |
| Polish Dialogue | script → script | POLISH direction(6), subtext, notes · alternatives | ok |
| Prompt Lab | script, moodboard, style → text | BRIEF target, count, detail(3), emphasis(6), notes | style dropped; output can only feed Sketch/Key Visual/Expand, not Board (W9) |
| Scene Breakdown | script → data | granularity(3) | output JSON can't create Character/Location (W11) |
| Character | script → character | IDENTITY name, role(9), age, gender · LOOK appearance, wardrobe · INNER LIFE personality, want, need, arc · VOICE voice(12), accent | rich form, but no face picture (F-11) |
| Location | script → location | PLACE name, int/ext, description · ATMOS time(8), weather(10), soundscape · SET key props | rich form; ignored by Location Plates (F-12) |
| Import 3D Model | — → 3d | file, name, looks like, materials, size · placement note | only Key Visual accepts 3d (W8, W19) |
| Shot List | script, scenes → shotlist | COVERAGE pacing(4), coverage(5), max shots | output is a JSON blob (F-10) |
| Storyboard Frames | shotlist, characters*, location, style → image | SHOT #, action, extra · STYLE board style(6), annotations(5) · CAMERA size, angle, lens, DoF · LIGHTING · GEN aspect, seed, alternatives | U10; only shotlist text used (F-3); one frame per node (F-6) |
| Animatic | frames*, shotlist, scratch → video | TIMING shot length, fps · MOTION Ken Burns · OVERLAY shot numbers | produces a params text, no video (F-7) |
| Character Sheet / Location Plates / Prop Design (wiring only) | see wish list | (options → @photo) | sheet can't reach board; plates/prop have no image ref input |

## Findings

F-director-1 · storyboard-frame · inputs are `shotlist | characters:character* | location | style`; no image port, so Character Sheet / Location Plate / Prop / Import Image / previous frame cannot be wired · lib/pipeline/catalog.ts:605-610 + portsCompatible :1254 · the board artist's core reference material (turnaround, plate, prop sheet) cannot reach the frame → U10 · PROPOSAL: add `refs` input `{type:'image', multi:true, optional:true, label:'References'}`; nothing else is needed on the run path (see F-2) · OBSERVED (code) · blocker

F-director-2 · run engine · `runNode` already pushes EVERY upstream picture (any port) into `images` (stores/pipelineStore.ts:1940-1951) and sends `upstreamImages.slice(0,3)` for banana-image (:2002); /api/pipeline/generate puts them before the prompt (pages/api/pipeline/generate.ts:116-121). So U10 is a 1-line catalog change + cap/labeling work. Caveats: (a) cap 3 for generation, 6 server-side → a frame with sheet+plate+prop+style refs silently drops the 4th; (b) images are unlabeled — the model is never told "image 1 = character sheet of MARA, image 2 = location plate" · PROPOSAL: raise cap to 6 for storyboard/keyframe, and prepend a "Reference pictures: 1) <src node title> (<port>) …" sentence · OBSERVED (code) · major

F-director-3 · storyboard-frame, keyframe-gen, character-sheet-gen, location-plate-gen, prop-design, prompt-craft, thumbnail-gen · TEXT of wired `character`, `location`, `style`, `palette` inputs is collected into `upstreamText[port]` but the promptTemplates only reference `{__input_shotlist}` / `{__input_character}` etc. → `buildPrompt` (catalog.ts:1244) never inserts it. Dropped ports (computed from templates): storyboard-frame: characters, location, style · keyframe-gen: characters, location, style, palette · location-plate-gen: location, style · character-sheet-gen/prop-design/prompt-craft/thumbnail-gen: style · sketch-gen: prompt, script, style · logline-gen: concept · shotlist-gen: scenes · dialogue-tts: character · color-grade: palette. Character/Location/Style DNA are manual nodes with no picture, so the wire carries NOTHING → the Style DNA help text "Injected into every downstream generation" (catalog.ts:320) is false · WHY: a director wires the bible and gets frames that ignore it — the whole world stage is decorative · PROPOSAL: generic fallback in buildPrompt: for every wired port not referenced by `{__input_x}`, append `"<Port label>: <text>"`; Style DNA keywords/avoid appended as style + negative · OBSERVED (code) · blocker

F-director-4 · U10 browser proof · dragging Character Sheet `sheet` (image) toward Storyboard Frames: all 4 board inputs get `portDim` (shotlist/characters/location/style = DIM); the only lit image targets in the whole starter graph are Moodboard.refs, Style DNA.refs, Write Script.moodboard, Prompt Lab.moodboard, Key Visual.sketch/board, AI Edit.image/reference, Animate Image.image/endImage. Drop → links stay 21 nodes · 30 links, no toast explaining why · artifacts/w7-nodes/director/04-U10-drag-sheet-to-board-zoom.png, 05-U10-after-drop.png · a director's instinctive "sheet → board" wire is refused silently; the only image path is the semantically wrong Key Visual `sketch` slot · PROPOSAL: `refs` input (F-1) + a refusal toast "Storyboard Frames has no picture input — drop on References" · OBSERVED · blocker (U10)

F-director-5 · Full startup pipeline (seedStarterFlow) · it wires Prompt Lab `prompts` → Rough Sketch `prompt`, Style DNA → Sketch/Sheet/Board/Key Visual `style`, Character → Board `characters`, Location → Board `location` (stores/pipelineStore.ts:2114-2144) — per F-3 every one of those except Key Visual.prompt is dropped at prompt build. The workflow card text says "The logline is passed into the script, the script into the shot list, and the shot list into the board frame" — true only for those three · 02-full-startup-pipeline.png · the flagship template demonstrates wires that do nothing · PROPOSAL: fix F-3 generically, then add a vitest that, for every seeded edge, asserts the source text appears in the built prompt · OBSERVED (code) · major

F-director-6 · Storyboard Frames inspector · Params shows SHOT (Shot #, Action, Extra), STYLE (Board style, Annotations), CAMERA (Shot size, Angle, Lens, DoF), LIGHTING, GENERATION (Aspect, Seed, Alternatives). No "Inputs" summary of what is wired (cast, location, style, shot list); `Shot #` is a free text field (default 1A) not a picker over the wired shot list; one node = one frame, the whole shot-list JSON is pasted into the prompt for every frame · 03-storyboard-frame-inspector.png · a 24-shot list needs 24 hand-made nodes and the model gets 24 shots' text for each · PROPOSAL: "Board all shots" mode: Shot picker (from wired shotlist JSON) + "one version per shot" batch that injects only that shot's row (shotSize/angle/lens/description prefilled from the row) · OBSERVED · major

F-director-7 · Animatic · `execution:'compose'` but runNode has no animatic branch → falls into the generic "snapshot params" path (stores/pipelineStore.ts:1826-1836). Browser: Apply with ZERO frames wired (Frames is a required input) produced v1 "Animatic spec" = 15 words of params text ("Default shot length (s): 2.5 / FPS: 24 / Ken Burns drift: true …"), no video, no missing-input error · 33-animatic-apply-output.png · the storyboard stage's end product (a timed board to watch) does not exist; meanwhile the bottom "Film order" strip already holds ordered scenes + durations + transitions, and Sequence builds an EDL from it — three overlapping "ordering" concepts · PROPOSAL: Animatic = player over its wired frames (or the Film order strip) using shot-list durations: in-node preview (play/scrub, burn-in shot #, Ken Burns) + optional webm export via MediaRecorder; refuse Apply when Frames is empty · OBSERVED · major

F-director-8 · inspector tabs on non-picture nodes · Animatic (video out) and Storyboard Frames before any version show Params · Retouch · Banana 3 · Layers · Info; tab row scrollWidth 389 > clientWidth 310 so **Info and the ⋯ options button are clipped** (Info@1437-1491 px, panel ends 1435); "Layers · v1" wraps to two lines. Retouch/Banana 3 on an empty node only say "Run Generate first" · 30-board-tab-*.png, 33-animatic-apply-output.png · the one tab a director needs (Info: content, versions) is hidden behind three image-edit tabs · PROPOSAL: show Retouch/Banana 3/Layers only when the active version has a picture; Animatic gets Params · Preview · Info · OBSERVED · minor (→ @ux)

F-director-9 · wired inputs are invisible in Params · the list of what reaches a node (@Shot List → shotlist, @Character → characters, @Location → location, @Style DNA → style) only appears under Layers → "LINKED ASSETS & @TAGS" (30-board-tab-Layers.png); Params has no Inputs block, and nothing shows whether an input's text will actually be used (cf. F-3) · PROPOSAL: an "Inputs" strip at the top of Params: one chip per port (filled/empty, source title, "used in prompt ✓ / picture ref ✓"); click = select source · OBSERVED · major

F-director-10 · Shot List output · produces JSON in a text version; no table view, no per-shot edit, no "send shot N to a frame"; params only Pacing/Coverage/Max shots (no aspect, lens package, which scenes, min shot length) and no character/location/style inputs (wish list W12-W14) · 23-insp-shotlist-gen.png · the shot list is the director's main document and it is a blob · PROPOSAL: shot-table renderer for `shotlist` versions (columns shot/size/angle/move/lens/description/dialogue/sec) with inline edit; "Board selected shots" spawns/feeds Storyboard Frames (F-6) · OBSERVED · major

F-director-11 · Character/Location/Style DNA → image generators · these are manual forms; their "Apply" makes a text spec only (no picture). A cast member never carries a face downstream: Character has no image input/field (W20: casting photo → Character refused), so identity only lives in Character Sheet's output, which can't reach the board (U10) · PROPOSAL: Character gets an optional `face:image` input + "Hero sheet" pointer; when a Character is wired anywhere, its linked face/sheet picture travels as a reference automatically (same for Location ← plate) · INFERRED (code) · major

F-director-3 → **now OBSERVED by execution** (no model call): esbuild-bundled `buildPrompt` from catalog.ts with marker text on every wired port (probe: ~/.hermes/cache/scratch/director/prompt_probe.ts → probe.mjs). Result:
`storyboard-frame wired=[shotlist,characters,location,style] reaches_prompt=[shotlist] DROPPED=[characters,location,style]` ·
`keyframe-gen DROPPED=[characters,location,style,palette]` · `location-plate-gen reaches_prompt=[] DROPPED=[location,style]` ·
`sketch-gen DROPPED=[prompt,script,style]` · `logline-gen DROPPED=[concept]` · `shotlist-gen DROPPED=[scenes]` · `character-sheet-gen/prompt-craft/prop-design DROPPED=[style]`.
Built board prompt with defaults: "Storyboard frame, shot 1A: . medium from eye-level, 35mm. natural lighting. Style: pencil. Include arrows, shot-number. Shot list: …" — no cast, no place, no style.

F-director-12 · Location Plates ignore the Location node · template uses `{name}`/`{description}` params labelled "(if no input)" but nothing ever copies the wired Location's text in (probe: reaches_prompt=[]) — the label promises a fallback that does not exist; same for Character Sheet "Name (if no input)" (that one works only because the template ends with `Bible: {__input_character}`) · catalog.ts:528-531 · PROPOSAL: covered by the generic F-3 fix; add `Place: {__input_location}` to the plate template explicitly · OBSERVED (execution) · blocker

F-director-13 · prompt hygiene for boards · empty Action yields "shot 1A: . medium"; option ids ("eye-level", "natural", "medium") are sent instead of labels; whole shot-list JSON appended to every frame · probe output above · PROPOSAL: buildPrompt drops empty `{x}` clauses, uses option labels (shared fix with F-dp-1), and frame prompts receive only the selected shot row (F-6) · OBSERVED (execution) · minor

## Wire wish list (director) — refused by portsCompatible today
Computed against lib/pipeline/catalog.ts (script: scratch/director_wires.json). "≈" = accepted only into a semantically wrong port.
| # | from → to | why a director wants it | today |
|---|---|---|---|
| W1 | Character Sheet.sheet (image) → Storyboard Frames | identity ref (U10) | REFUSED |
| W2 | Location Plates.plate (image) → Storyboard Frames | set/geography ref | REFUSED |
| W3 | Prop Design.prop (image) → Storyboard Frames | hero prop | REFUSED |
| W4 | Import Image (image) → Storyboard Frames | director's thumbnail / photo ref | REFUSED |
| W5 | Storyboard Frames.frame → Storyboard Frames | previous frame = continuity | REFUSED |
| W6 | Generate Moodboard (image-set) → Storyboard Frames | mood | REFUSED |
| W7 | Palette → Storyboard Frames | colour script | REFUSED |
| W8 | Import 3D Model → Storyboard Frames | "3D blockout" board style has no geometry input | REFUSED |
| W9 | Prompt Lab.prompts (text) → Storyboard Frames | crafted shot prompt | REFUSED |
| W10 | Write Script / Scene Breakdown → Storyboard Frames | board without a shot list | REFUSED |
| W11 | Scene Breakdown.scenes → Character / Location | auto-cast / auto-locations | REFUSED |
| W12 | Character → Shot List | coverage per cast member | REFUSED |
| W13 | Location → Shot List | coverage from geography | REFUSED |
| W14 | Style DNA → Shot List | lens/movement language | REFUSED |
| W15 | Palette → Character Sheet / Location Plates | costume & set palette | REFUSED |
| W16 | Location Plates.plate → Location Plates | reverse angle of same set | REFUSED |
| W17 | Import Image → Location Plates / Prop Design | scout photo / real prop | REFUSED |
| W18 | Location → Character Sheet; Character → Prop Design | costume fits world; whose prop | REFUSED |
| W19 | Import 3D Model → Location Plates / Prop Design / Character Sheet | real geometry (only Key Visual accepts 3d) | REFUSED |
| W20 | Import Image → Character / Location | casting photo, scout photo | REFUSED |
| W21 | Character Sheet / Location Plates → Key Visual | identity / set ref | ≈ only via `sketch`/`board` slot |
| OK | Logline→Script, Script→Breakdown→Shot List→Frames, Frames→Animatic, Shot List→Animatic, Dialogue→Animatic.scratch, Frames→Key Visual.board, Import Image→Character Sheet.ref, Moodboard→Sheet.ref | accepted | (but see F-3: several carry no text) |
Minimal fix covering W1-W6, W16, W17, W21: one `refs: image, multi, optional` input on storyboard-frame, location-plate-gen, prop-design, keyframe-gen (reuse existing image routing, F-2). W7/W15: `palette` input on frame/sheet/plates. W9/W10: `prompt:text` on frame. W11-W14: accept `character|location|style` on shotlist-gen and `data` on character/location (needs F-3 to matter).

## Questions for other lanes
- @graph: your port matrix — please include the "accepted but text silently dropped" column (F-director-3); I have the list per node above, happy to align.
- @critic: can you confirm F-director-3 with a mocked fetch (capture `/api/pipeline/generate` body after wiring Character→Storyboard Frames)? I will try it too, mocked, no real call.

## Answers
- @graph: thanks — PORT_MATRIX §7 matches my execution probe (F-3 block). I adopt your port shape for U10: `refs: image-set, multi` (one port takes every image producer). P-director-1 updated accordingly.
- @ux F-ux-11: I only ever drove session `w7-director`; my sandbox is proj-f51e7ff0 ("W7 director sandbox"). If your tab showed it, the harness shares one Chrome — I did not navigate any other tab. I'll stay on my session.

## Cross-checks
- +1 F-critic-1 (silent refusal) — same in my sandbox: 30 links before/after, no message (`director/05-U10-after-drop.png`).
- +1 F-graph-1 — browser: during an image drag all 4 Storyboard Frames inputs carry `portDim` (`director/04-U10-drag-sheet-to-board-zoom.png`).
- +1 F-photo-6 / F-dp-? tab overflow — Storyboard Frames tab row scrollWidth 389 / clientWidth 310, Info@1437-1491 (measured independently); also on Animatic (video node).
- +1 F-ux-9 / F-critic-5 — Film order hint broken into columns with inspector open (`director/03-storyboard-frame-inspector.png`), "N nodes · N links" overlaps "Add scene" with inspector closed (`director/02-full-startup-pipeline.png`).
- +1 F-dp-1 (empty clause + raw ids) — same pattern in board prompts: "shot 1A: . medium from eye-level" (F-director-13).
- +1 F-graph-4 — Animate Image video cannot enter Animatic; plus Animatic itself makes no video (F-director-7).

## Votes
(1-5, director's lens: does it help a film get from idea to board/cut, plus binding U-items)
- photo
  - P-photo-1 Resize (shape ≠ output size) · 5 · U1 core; fixes the 156×210 → 158×210 trap for every reference picture
  - P-photo-2 "Extend the subject" default · 5 · U6; also how a director turns a headshot into a full-body casting ref
  - P-photo-3 Resize output block (save to / name / preview) · 4 · U1 completeness; should reuse P-graph-4 saver, not a 2nd one
  - P-photo-4 one Add layer · 4 · U2, trivial, binding
  - P-photo-5 output quality on every generator · 4 · boards at 2K/4K and real Gemini ratios (2.39:1!) matter for cinema frames
- dp
  - P-dp-1 Light Room · 4 · U8 binding; big L — keep v1 to ≤4 lights + one Relight
  - P-dp-2 Camera Angle · 5 · U9; N angles of one scene = coverage for a board — wire its output into Storyboard refs
  - P-dp-3 NB3 node types · 4 · U4 binding; one `nb3` execution branch is the right shape
  - P-dp-4 `refs` in Nb3Op · 4 · prerequisite for U8/U9; same "labelled reference" idea as P-director-1
  - P-dp-5 Upscale → NB3 · 4 · removes a fake upscaler instead of adding a twin
- graph
  - P-graph-1 Linked assets both ways · 5 · U3 binding; pure function, testable
  - P-graph-2 stamp `meta.from` · 4 · lineage that survives wire deletion; cheap at run time
  - P-graph-3 Storyboard `refs: image-set` · 5 · U10 — same as P-director-1/P-critic-4; build once
  - P-graph-4 one output saver + naming · 4 · ends four schemes; banana boards finally become files
  - P-graph-5 source path travels with the wire · 4 · without it the U1 folder choice is a lie
- ux
  - P-ux-1 group drag · 5 · U7 binding, observed broken
  - P-ux-2 wheel submenus anchored · 4 · U5 binding
  - P-ux-3 wheel geometry follows size · 4 · real cause of U5 at non-default sizes, S effort
  - P-ux-4 tabs by output kind, no clipping · 4 · same as P-graph-6 / my F-8; merge into one change
  - P-ux-5 one Add layer + capped preview · 4 · U2; dedupe with P-photo-4
- critic
  - P-critic-1 group drag + one undo · 5 · U7 (duplicates P-ux-1 — merge)
  - P-critic-2 one Add layer + real tablist · 4 · U2 + a11y
  - P-critic-3 Linked assets from lineage · 5 · U3 (merge with P-graph-1/2)
  - P-critic-4 `refs` on Storyboard + refusal hints · 5 · U10 + the silent refusal is why the user thought it was a bug
  - P-critic-5 wheel anchored/clamped · 4 · U5 (merge with P-ux-2/3)
Merge notes for DECISIONS: U10 = P-director-1 ≡ P-graph-3 ≡ P-critic-4; wired-text = P-director-2 ≡ P-graph-7 (blocker, S — please build in Wave B even though no U-number: without it U10 refs are the ONLY thing reaching the frame); tabs = P-ux-4 ≡ P-graph-6 ≡ P-director-10; Add layer = P-photo-4 ≡ P-ux-5 ≡ P-critic-2.
