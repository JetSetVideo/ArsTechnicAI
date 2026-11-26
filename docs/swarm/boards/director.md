# Board — director (blind juror, W1)

Reading method: only `artifacts/swarm-w1/sealed/01..18.png` (1440×900), read with vision (full frame plus zoomed crops) and checked with pixel diffs between consecutive frames (`uv run --with pillow`, `ImageChops.difference`, threshold 20). Vision readings are hypotheses: text marked "appears to read" is unconfirmed. Jury file: `docs/swarm/jury/director.json`.

Point of view: I want to direct a short WW2 comic, "Le Dernier Convoi", and then an animatic/reel from the same material. The journey is read as a production: development (01–06) → pre-production (07–15, 17–18) → producer's overview (16). No frame reaches production (no take generated), post or delivery.

### director-1 The bible loses "Comic": Format behaves as single-select   [OBSERVED pixels] [sev: blocker]
- What: In 05 the project is named "Le Dernier Convoi — WW2 comic", but in Format only **Storyboard** is filled and **Comic** is outline (off). Two Style chips (Documentary + Painterly) and two Platforms (Instagram + YouTube) are on at the same time, so other groups accept several choices while Format holds one.
- Why: zoomed crop of 05 (x380–1060, y60–330): Storyboard and 1:1 are filled, and every other Format/Frame chip is outline. The deliverables mix of a comic adaptation (pages + board + vertical teaser) cannot be declared.
- When: step 05 (development, the greenlight form).
- Where: Create New Project modal, Format and Frame rows.
- Who: hits the director/showrunner at greenlight. Owner: the designer (W2, Create New Project). Next: frontend confirms in DOM/tech.
- How: compare chip fill in 05 with the name field. Re-run: open New Project, click Comic then Storyboard, and check both stay filled.

### director-2 Off is louder than On (inverted selection signifier)   [OBSERVED pixels] [sev: major]
- What: off chips show saturated coloured text and border on a transparent ground. On chips show a muted dark tint with paler text (crop of 05). At a glance the selected take looks dimmer than the rejected ones.
- Why: vision zoom on 05: on = "dark maroon fill, softer pale text", off = "crisp bright text + 1px border".
- When/Where: 02–06, every chip group.
- Who: everyone filling the bible. Owner: designer (glass + neon tokens, U13).
- How: sample the fill and text luma of the Storyboard chip vs the Comic chip in 05.

### director-3 Foreign dailies in a brand-new project's bin   [OBSERVED pixels, cause unknown] [sev: blocker]
- What: the new project's Explorer shows Generated 5 (gen_a-computer-with-its-bra…, gen_detailed-character-portr… ×2, gen_test-for-robot-blue-cine…, gen_une-jolie-femme-avec-u…) right after creation (07). In 16 a modern-woman-in-Paris photo from that set becomes the **key art** of the WW2 card.
- Why: 07, 16 (card cover, "3.8 MB · 5 assets").
- When: 07 onwards; visible on the slate in 16.
- Where: workshop Explorer › Projects › project › Generated; dashboard project card.
- Who: the director sees a wrong poster and a polluted bin. Owner: project storage (technical lanes prove the cause; BRIEF §1 already lists it as a candidate).
- How: re-create a project and list its Generated folder before any generation.

### director-4 The bible does not travel into pre-production (continuity break)   [OBSERVED pixels] [sev: major]
- What: declared Storyboard, 1:1, Instagram+YouTube, Exterior, Documentary+Painterly, Drama, 60s (05). In 09 the Logline node shows Genre "Drama" (carried), but Format "Short film" and Tone "Epic" (never declared), and Premise is empty. Nothing in 07/17 shows the frame or style of the project.
- Why: 05 vs 09 inspector STORY section.
- When/Where: 07, 09, 17. Logline & Premise inspector; Storyboard Frames node.
- Who: director, script supervisor. Owner: designer (where the bible is shown) + frontend (what is passed down).
- How: read the inspector fields after creating with known chips.

### director-5 Two counters for one project contradict each other   [OBSERVED pixels] [sev: major]
- What: in 16 the card says "3.8 MB · 5 assets" while the pipeline banner says "0 pictures · 0 B · 4 nodes · 0 with results".
- Why: zoomed crop of 16 (x220–1440, y60–520).
- Where: dashboard card and banner. Who: producer reading status. Owner: designer + data.
- How: compare both counters after creating an empty project.

### director-6 "60s" reads as "the sixties" on a period piece   [OBSERVED pixels] [sev: minor]
- What: the Length chip "60s" is shown as a tag on the WW2 card (16). Next to "Drama · Documentary" it reads as a decade.
- Fix direction: use time-code units ("0:60", "1 min") and group duration with deliverables, not with mood tags.

### director-7 Pipeline progress strip without stage labels   [OBSERVED pixels] [sev: major]
- What: 16 has a 9-segment bar with segments 2 and 4 lit, no labels, and "0 with results". 07 states the nine stages in a grey sentence ("moodboard → script → world → storyboard → visuals → motion → audio → montage → delivery").
- Why it matters: this strip should be the show's production board (development → delivery), and today it carries no meaning.
- Where: dashboard banner (16), workshop empty state (07).

### director-8 Actions without dailies: several frames show no visible result   [OBSERVED pixels] [sev: major]
- What: 03→04 differs only in the scrollbar track (3316 px, x 952–958). 12→13 differs by 185 px of hover. 13→15 differs by 568 px inside the "+ Add node" button. 17→18 differs only by a teal highlight on the word "Run" in the canvas hint (320 px).
- Why: pixel diffs (method above). If an action was taken at each step, it left no trace a user could see.
- Who: any user; I cannot "watch the take". Owner: designer (feedback, toasts, scroll-to-new-node). Tech lanes must say what was clicked.

### director-9 Inspector tabs ignore the node's medium   [OBSERVED pixels] [sev: minor]
- What: a text node (Logline & Premise) offers Retouch ("relight, change time of day, move the camera…") and Layers (10, 11). Those are picture/post tools.
- Where: right inspector, 09–12.

### director-10 The key warning is a footnote; the inspector promises generation anyway   [OBSERVED pixels] [sev: major]
- What: "⚠ no Google API key set" is a small top-right label (07–18), while the inspector appears to read "powered by your Google banana2 key" (09), and Generate buttons look fully enabled.
- Who: director about to start production. It blocks every take. Owner: designer.

### director-11 The workflow library and add-node menu have no comic path   [OBSERVED pixels] [sev: major]
- What: 08 lists 22 starters led by picture edits (Remove background, Change the weather). 14 groups are MOODBOARD / SCRIPT / WORLD / STORYBOARD (cut off). There is no page layout, panel grid, lettering or balloon step, and the timeline is "Film order · scenes · seconds".
- Why it matters: U6 (a WW2 comic with text and colours) has no visible home in the UI.

### director-12 Model brand baked into captions instead of a swappable slot   [OBSERVED pixels] [sev: minor]
- What: "banana2 concept frames", "banana2 draws each shot" (14, 17). The product promise is "plug in any model per medium", but the caption names one model as if it were the step itself.

### director-13 The add-node menu is clipped; post-production is out of reach at a glance   [OBSERVED pixels] [sev: minor]
- What: 14 cuts off at WORLD/STORYBOARD. Motion, audio, montage and delivery are not visible.

### director-14 The card tags flatten deliverables and mood into one row   [OBSERVED pixels] [sev: minor]
- What: 16 shows 9 chips in one row (Storyboard, a glyph that appears to read "[ ]" (probably 1:1), Instagram, YouTube, Exterior, Documentary, Painterly, Drama, 60s), with pink/red text over a dark red puddle area of the photo.

## Needs of the director

- **N-director-1 Declare several deliverables at creation.** Format and Frame are multi-select (Comic + Storyboard + Reel; 2.35:1 + 9:16 + 1:1). *Acceptance:* in Create New Project, click Comic, then Storyboard, then Reel, and all three show the on state. The card in the slate lists all three. A visible caption under the group label says "pick any".
- **N-director-2 A deliverables matrix, not loose chips.** Each Format × Frame (× Platform) pair becomes one deliverable row with its own safe area (e.g. "Reel · 9:16 · Instagram · 0:60"). *Acceptance:* after choosing 2 formats × 2 frames, a summary block shows the N deliverable rows and lets me untick any pair. Instagram + YouTube with a single 16:9 shows a warning that the vertical platform has no vertical frame.
- **N-director-3 Logline first.** A logline field (1–2 lines) sits directly under the name, and a treatment/synopsis field is multi-line. *Acceptance:* the logline typed at creation appears in the Logline & Premise node's Premise field and on the project card.
- **N-director-4 Sources at creation.** I can attach a script, references, a moodboard folder or existing assets ("start from…"), or explicitly start empty. *Acceptance:* a "Sources" section with Import script / Add references / Link folder / None. The chosen files appear in Imports, and a new project with "None" has an empty Generated folder.
- **N-director-5 Models per medium.** At creation (or in a project settings sheet reachable from the form), one slot each for Text, Image, Sound/Voice, Music and Video. Each shows the chosen model and its key status (OK / missing). *Acceptance:* the form shows 5 labelled slots. A missing key is shown on the slot in amber with a "Set key" action. Node captions say "Image model: <slot>" instead of a fixed brand.
- **N-director-6 Language and accessibility deliverables.** Dialogue language, subtitle languages, SDH toggle, and lettering language for the comic. *Acceptance:* the fields exist at creation and appear on the card. The subtitles node in the full pipeline inherits them.
- **N-director-7 Cast list, not a comma string.** Characters as rows (name, role, look reference, voice). *Acceptance:* adding "Margot — résistante courier" creates a row that later appears as a WORLD › Character node.
- **N-director-8 Review before greenlight.** A sticky summary of everything declared, next to Create Project, and the header keeps the project name visible while scrolling. *Acceptance:* with the modal scrolled to the bottom, all on chips are visible in a one-line summary per group.
- **N-director-9 A stage rail everywhere.** The nine stages from 07 (moodboard … delivery) as a labelled, clickable rail in the workshop and as a labelled progress strip on the card. *Acceptance:* each segment has a name and a state (empty / in progress / done). The lit count matches "N with results".
- **N-director-10 Comic as a first-class medium.** A Comic starter workflow (script → page breakdown → panel layout → art → colour → lettering/balloons → page export). The timeline unit switches to pages/panels when Comic is the main format. *Acceptance:* choosing Comic at creation makes the Workflows modal show "Comic pages" first, and the bottom panel reads "Page order · N pages".
- **N-director-11 Every action leaves a visible take.** Adding a node scrolls or flashes to it, and toggling a chip changes it visibly at 2:1 or more against off. *Acceptance:* in a 1440×900 capture after each action, the diff from the previous frame includes the target of the action.
- **N-director-12 Slate card tells me the show.** Card shows logline, deliverables (format·frame), stage, and key art chosen by me (or a neutral placeholder, never a foreign asset). *Acceptance:* a new project card shows the placeholder until I pick a cover, and its size reads 0 B.

## Questions

- Q-director-1 @designer What on the project card tells me which stage (development / pre-production / production / post / delivered) each production is in?
- Q-director-2 @designer Which signifier tells me that a card's key art was chosen by me and not auto-picked from the bin?
- Q-director-3 @designer What tells me, before I click, that Comic and Storyboard (and 16:9 and 9:16) can both be on?
- Q-director-4 @designer What does each chip hue mean (Format pink/purple/blue/green, Locations amber)? If it encodes the medium, where is the legend; if not, can colour be spent on the on/off state instead?
- Q-director-5 @designer Where in the creation form do I declare sources, models per medium, languages/subtitles and deliverables, or which step after creation is designed for that?
- Q-director-6 @designer Can the on state be the brightest thing in a chip group (filled neon + glow), with off as a quiet outline?
- Q-director-7 @designer Can the modal header keep the project name (and a summary of choices) visible while the body scrolls?
- Q-director-8 @designer What feedback (toast, flash, counter bump) confirms an action that does not change the layout, such as adding a node, toggling a chip, or a click on the canvas?
- Q-director-9 @designer How does the form warn me that my platforms need a frame I did not pick (Instagram vertical vs YouTube 16:9)?
- Q-director-10 @designer Where does the declared bible (formats, frames, style, genre, length) live inside the workshop, so I can check continuity while building nodes?
- Q-director-11 @designer How is "Film order" renamed or re-shaped when the main deliverable is a comic (pages / panels)?
- Q-director-12 @designer Can the missing-key state be a blocking banner with a "Set key" action, and can Generate show it is disabled for that reason?
- Q-director-13 @designer Can Workflows open on starters filtered by my declared format, with a Comic starter?
- Q-director-14 @designer Can inspector tabs depend on the node's medium (text nodes: Params / Info; picture nodes: + Retouch / Layers)?
- Q-director-15 @designer Where do I compare versions of a node side by side (dailies view) and mark a circled take?
- Q-director-16 @designer Can "Add to film" be visible but disabled in Info, with its condition ("generate first"), so the route to the cut is learnable?
- Q-director-17 @designer Can the Add-node menu show the whole pipeline (through audio, montage, delivery) without clipping, and label input ports (character, location, style)?
- Q-director-18 @designer When a node is added outside the viewport, does the canvas pan to it?
- Q-director-19 @designer Can Length be shown as time code (0:60) and grouped with deliverables, apart from mood tags?
- Q-director-20 @artist In 16, do you read the pink "[ ]" chip as the 1:1 frame icon or as an empty tag?
- Q-director-21 @semiotician In 02–06, do you also read the on state (muted fill) as weaker than the off state (saturated outline)?

## Answers

- **A to Q-artist-15** (Is "Film order" the right container for a comic's reading order?): No. A comic's assembly unit is the **page** (and the spread for print), and its timing is reading order, not seconds. When Comic is a declared deliverable, the bottom dock should become "Page order · N pages · M panels", with spreads and page numbers. "Film order" (scenes · seconds) should appear only for time-based deliverables (Reel/Movie/Video/animatic). If both are declared, use two tabs on the same dock that share the same panels/frames as source. This is the same conform idea as one edit feeding several deliverables. See N-director-10.

## Reconciliation (after reading artist + semiotician, W1)

- Agreement computed in `jury/director.json` → `consensus`: I agree with both jurors on **17/18** steps. On 18 I disagree with the semiotician about where the 320 px change is. I measured the box at x280–300 y107–123, on the canvas side of the explorer divider (≈x263), on the word "Run" of the hint, which reads as a text selection, not a sidebar hover.
- **Change of mind on director-2:** I wrote "Off is louder than On; on text is paler". The semiotician measured the label colour as **identical ON and OFF** ((236,72,153) for Still), with fills (53,27,43) ON vs (18,18,21) OFF (≈1.19:1) and the border moving (94,37,67)→(117,43,81). The defect is therefore "ON is barely distinguishable (fill-only, ~1.2:1, colour-only)", not "inverted". The severity stays major, and N-director-11's 2:1 floor stands. The artist's N-artist-10 (≥3:1 + check glyph) is stricter, and I adopt it.
- **Adopted from the artist:** page formats (US comic, A4, BD album, webtoon) and page/panel counts belong in the creation form beside screen ratios and seconds. This extends N-director-2 (deliverables matrix: Comic rows carry trim size + page count, time-based rows carry ratio + duration). I also adopt the typographic cover placeholder, which matches N-director-12.
- **Adopted from the semiotician:** read-only tags on the card must not borrow the clickable chip look (Q-semiotician-19), and the phase legend (amber/indigo/green/cyan) should persist on the canvas. A single hue code for phases is what my stage rail (N-director-9) should use.
- **Not confirmed by me:** the artist's "AI wordmark cycles colour" (13). I did not observe it; it is left for the DOM check.
- **Shared top defects (all three):** Comic lost / Format single-select (05), foreign gen_* files + cover (07, 16), brief not carried into nodes (09), contradictory counters (16), actions without visible feedback (04, 13, 15, 18).
