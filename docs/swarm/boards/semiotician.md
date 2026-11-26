# Board — semiotician (blind juror, W1)

Lane: UX researcher / visual-design critic. Reads only `artifacts/swarm-w1/sealed/01..18.png` + BRIEF, then the artist/director boards after my own reading.
All readings are vision hypotheses from pixels: wording marked "appears to read" is unconfirmed; every defect needs DOM/code confirmation by a technical lane before a fix.

### semiotician-1 Create New Project: no signifier distinguishes single-select from multi-select groups   [INFERRED] [sev: major]
- What: all seven chip groups (Format, Frame, Platforms, Locations, Style, Genre, Length) share one chip form — outlined rounded rectangle, coloured label, tinted fill when on. There is no radio dot, no checkbox, no "pick one / pick any" microcopy, no count. Toggle semantics (any number on) and radio semantics (exactly one on) are rendered identically, so the user has to recall the rule instead of recognising it.
- Why (evidence): sealed 02/03/04 — only "Still" (Format) and "16:9" (Frame) are on by default, all other groups empty; sealed 05/06 — Platforms shows 2 on (Instagram, YouTube) and Style 2 on (Documentary, Painterly), while Format and Frame each show 1 on (Storyboard, 1:1). The only clue to the rule is that a default exists, which is a weak inference.
- When: steps 02–06 (W1 reading); fix in W2 (U4).
- Where: Create New Project modal, all chip groups.
- Who: any first-time creator; owner = designer lane (ProjectsGrid modal), next = designer answers Q-semiotician-1/2.
- How: re-read sealed 02–06; technical confirmation of selection behaviour in `tech/` (not opened by me).

### semiotician-2 Chip ON state is a 1.2:1 fill step; text colour does not change   [OBSERVED (pixels)] [sev: major]
- What: the selection signifier is a dim tinted fill only. Pink chip OFF: fill (18,18,21), border (94,37,67), text (236,72,153). Pink chip ON: fill (53,27,43), border (117,43,81), text (236,72,153), the same text colour. Blue chip ON: fill (30,42,58) vs OFF (18,18,21). Contrast ON vs OFF fill ≈ 1.19:1 (pink) / 1.29:1 (blue). There is no check glyph, weight change or shape change, so the state is carried only by colour.
- Why (evidence): pillow probe at y=top+4 inside each chip, sealed 02 (Still/16:9 ON) vs sealed 05 (Storyboard, 1:1, Instagram, YouTube, Exterior, Documentary, Painterly, Drama, 60s ON). An independent vision read of 06 was unsure whether Instagram was ON.
- When: 02–06.
- Where: Create New Project chip groups.
- Who: every user, especially colour-vision-deficient ones; owner = designer; verify = accessibilist (1.4.11 non-text contrast, 4.1.2 aria-pressed).
- How: `uv run --with pillow python probe2.py/probe3.py` (scratch `~/.hermes/cache/scratch/semio/`), sample the same chip in 02 and 05.

### semiotician-3 Hue is used decoratively, so it can't serve as a code   [OBSERVED (pixels)] [sev: minor]
- What: Format mixes pink/violet/blue/green per chip; Frame pink/violet; Platforms pink→blue; Locations all amber; Style/Genre/Length all blue. Still (ON in 02) and Comic/Storyboard (OFF) share one pink. Hue therefore encodes neither the group, the option nor the state. On the card (16) the same hues come back as tags. In the Add-node menu (14) a different hue code (amber/indigo/green/cyan = phase) appears.
- Why: sealed 02, 05, 14, 16 vision reads + text colour sample (236,72,153) on 3 different Format chips.
- When: 02–06, 14, 16. Where: modal, add-node menu, project card. Who: designer (W2 design codes, U12).
- How: compare hue per chip across 02/05/14/16.

### semiotician-4 Group labels rank below their options (inverted hierarchy)   [OBSERVED (pixels)] [sev: minor]
- What: group labels (Format, Frame…) are neutral grey ≈(160,160,170) with an ~8 px x-height band. Options are saturated outlined chips with ~10 px text bands. 7 groups × 5–8 options = 44 equally loud targets, so Hick's law cost is maximal and the eye lands on options before it learns the question.
- Why: row projection of sealed 02 (label rows 217–224, chip rows 237–261 … 603–627).
- When/Where: 02–06 modal. Who: designer.
- How: probe.py row bands.

### semiotician-5 The brief entered in the form does not reach the nodes   [INFERRED] [sev: major]
- What: in 05 the user chooses Format=Storyboard and Length=60s. In 09 the Logline node's STORY section shows Format = "Short film" (Genre = Drama does match, Tone = Epic). The user has to re-answer. The form promises only "These choices show on the card" (03).
- Why: sealed 05 vs 09 text (vision; 'Short film' appears to read).
- When: 05→09. Where: modal → Workshop inspector. Who: designer + frontend (data mapping); verify in tech/ + code.
- How: read the node params after creating a project with known chips.

### semiotician-6 A new project inherits 5 foreign images, and one becomes its cover   [INFERRED] [sev: major]
- What: the Explorer lists gen_a-computer…, gen_detailed-character-portr… ×2, gen_test-for-robot…, gen_une-jolie-femme… under the new project's Generated folder (07). On the dashboard (16) the card cover is a modern photoreal Paris street portrait above the title "WW2 comic", with 3.8 MB / 5 assets. The figure contradicts the text, so the information scent is false.
- Why: sealed 07, 16 (consistent with BRIEF §1 note on S07).
- When: 07, 16. Where: Explorer tree, dashboard card. Who: frontend/cartographer to confirm cause.
- How: create a fresh project and list its Generated folder.

### semiotician-7 System status contradicts itself in three places   [OBSERVED (pixels)] [sev: major]
- What: (a) toolbar "⚠ no Google API key set" vs inspector "powered by your Google banana2 key" (09). (b) banner "0 pictures · 0 B" vs card "3.8 MB · 5 assets" (16). (c) progress bar has ~9 segments with 2 coloured while it reads "4 nodes · 0 with results" (16).
- Why: sealed 09, 16 vision reads (all strings 'appear to read').
- When: 09, 16. Where: Workshop toolbar/inspector, dashboard banner. Who: designer + frontend.
- How: DOM text check in tech/S09, S16.

### semiotician-8 Primary affordances stay armed when the system cannot act   [INFERRED] [sev: major]
- What: "Run pipeline" (the most saturated control), the per-node Generate buttons and the inspector Generate all look enabled while "no Google API key set" shows as small grey text at the far right (07–18). On an empty graph (07), Run pipeline still outranks everything except the CTA.
- Why: sealed 07, 09, 17.
- When: 07–18. Where: Workshop toolbar/nodes/inspector. Who: designer; accessibilist/cartographer to check what a click does.
- How: click Run pipeline with no key and observe the feedback.

### semiotician-9 Steps with no visible feedback   [OBSERVED (pixels)] [sev: minor]
- What: frame pairs where a recorded step changed almost nothing: 03→04 = 0 px changed; 12→13 = 168 px; 13→15 = 353 px (sidebar header band); 17→18 = 320 px (20×16 box). If these steps were user actions, the system's response was invisible.
- Why: pillow ImageChops.difference with a threshold of 24 (diff.py).
- When: 04, 13, 15, 18. Where: modal, Workshop. Who: technical lanes should say which action each step was. Designer: feedback for every action.
- How: diff.py in the scratch dir.

### semiotician-10 Tab set not mapped to node type   [OBSERVED (pixels)] [sev: minor]
- What: a text node (Logline & Premise) offers Retouch and Layers. Each explains itself in copy (10, 11), but the tabs are shown rather than hidden or disabled, which is weak progressive disclosure. The Film order hint points to "Add to film" in Info, and Info shows nothing (12).
- Where: Workshop inspector. Who: designer.

### semiotician-11 Spatial mapping in microcopy is wrong or dangling   [OBSERVED (pixels)] [sev: polish]
- What: "Click + Add scene above": the button is to the right in the same header row (07, 17). "Place its picture in a viewer": no viewer is on screen (07–18).
- Where: Film order strip, canvas hint. Who: designer/scribe.

### semiotician-12 Dashboard: mixed tab/button group, no sidebar 'you are here', mute empty state   [OBSERVED (pixels)] [sev: minor]
- What: Favorites is styled as a bordered pill and Projects/All Assets as flat tabs, while "+ New Project" (a command) shares their row. The sidebar shows no active item. The 75 % empty grid has no guidance. The red avatar ring reads as an alert.
- Where: dashboard 01, 16. Who: designer.

## Hierarchy proposal (glass + neon, U13)
One rule: **each level owns one visual variable that no other level uses**, so rank can be read without knowing the content.

| Level | What it is for | Typeface / size / weight | Colour / contrast / opacity | Radius ("bend") | Line / shadow (glass) |
|---|---|---|---|---|---|
| **L0 Stage** | the canvas/app backdrop | — | near-black (≈#0B0B0D), 100 % opaque | 0 | none |
| **L1 Surface** (modal, panel, card) | a container you are *in* | title 20–22 px display serif (wordmark family), 600 | glass: white 4–6 % fill + backdrop blur 16–24 px; text #F2F2F5 (≥15:1) | 16 px | 1 px outer hairline white 10 %; **outer** shadow 0 24 48 black 60 % (lifts the surface) |
| **L2 Group** (Format, Frame…: the *question*) | names a decision and its rule | 13 px sans, 600, small caps / +4 % tracking, **plus a rule tag**: "PICK ONE" or "PICK ANY · 2 on" | text #E6E6EA (≥12:1) — brighter than the options; rule tag in the group's neon at 70 % opacity | 12 px common region (a faint inset panel per group) | **inner** shadow inset 0 1 0 white 6 % (the group is a well you put choices into) |
| **L3 Option** (chip) | something you can choose | 13 px sans, 500 OFF → 600 ON | OFF: text neutral #B4B4BC, fill transparent, 1 px border white 14 %, opacity 1. ON: fill = group neon at 22 %, border = neon at 100 %, text #FFFFFF, **outer glow** 0 0 12 neon 45 % (the "neon"). ON vs OFF must reach ≥3:1 (WCAG 1.4.11). | **Shape encodes rule**: single-select = segmented control (one shared track, 8 px radius, ON slides); multi-select = separate pills (999 px radius) with a leading ✓ when ON and a ＋ when OFF | ON adds an outer glow; OFF has none. Hover = border to 40 %, no glow |
| **L4 Meta** (helper, counts, placeholders, status) | explains or reports, never acts | 12 px sans 400 (mono only for paths/sizes) | #8A8A94 (≥4.5:1), never saturated. Warnings take amber + an icon and move *next to the control they block* (e.g. under Run pipeline) | — | **underline** only for links (dotted = definition, solid = navigation) |

Corollaries:
- Hue is reserved for **category** (one neon per group or phase, matching the Add-node legend: amber Moodboard, indigo Script, green World, cyan Storyboard). State is carried by **weight + glow + glyph + shape**, never by hue alone.
- Exactly one L3 element per screen may be a filled neon gradient: the commit action (Create Project / Generate). Run pipeline becomes outlined until the graph can run.
- Disabled = opacity 40 % + reason text at L4. Never full colour.

## Questions
- Q-semiotician-1 @designer What tells me, before I click, that Comic and Storyboard can both be on (or cannot)? Show the rule on the group (shape or "pick any" tag), not after the fact.
- Q-semiotician-2 @designer If Format/Frame stay single-select anywhere, what feedback tells me my earlier choice was replaced (Comic → Storyboard)?
- Q-semiotician-3 @designer Can an ON chip be told from an OFF chip in greyscale? Which non-colour cue (✓ glyph, weight, glow, shape) carries the state?
- Q-semiotician-4 @designer What does each chip hue mean? If it means category, can one group use one hue, and can the legend be the group label itself?
- Q-semiotician-5 @designer Is "Untitled Project 2" a value or a placeholder? How do they look different?
- Q-semiotician-6 @designer Can the helper "These choices show on the card…" move under the title, with a live mini-card preview that updates as chips toggle?
- Q-semiotician-7 @designer For every action, what visible change confirms it (toast, pulse, count, auto-pan to a new node)?
- Q-semiotician-8 @designer Can the footer show a recap ("Storyboard + Comic · 1:1 · 9 choices") next to Create Project, so the decision stays visible when scrolled?
- Q-semiotician-9 @designer In the dashboard tab row, which controls are views (tabs) and which are commands, and how does the styling separate them?
- Q-semiotician-10 @designer What does the red ring on the avatar signify? If nothing, which neutral treatment replaces it?
- Q-semiotician-11 @designer Should a new project's Explorer show only its own files? If shared images exist, where do they live and how are they marked as not-yours?
- Q-semiotician-12 @designer While no provider key is set, what do Run pipeline and Generate look like, and where does the reason appear?
- Q-semiotician-13 @designer Can the Workflows list open pre-filtered by the project's chosen formats (Storyboard/Comic)?
- Q-semiotician-14 @designer Which form answers carry into node params (Format, Length, Genre, Style), and how does the node show that a value came from the brief?
- Q-semiotician-15 @designer Are inspector tabs that do not apply to a node type hidden, or shown disabled with a reason?
- Q-semiotician-16 @designer Where is "Add to film" before a version exists: hidden, or disabled with "needs a version"?
- Q-semiotician-17 @designer Can the node-colour legend (phase colours) stay visible on the canvas after the Add-node menu closes, e.g. as group header chips?
- Q-semiotician-18 @designer What chooses a project's cover image, and what does a project with no own pictures show?
- Q-semiotician-19 @designer On cards, how are read-only tags styled so they don't borrow the clickable chip affordance?

## Answers
- **Q-director-21** (@semiotician: is the ON state weaker than OFF in 02–06?): Partly. The ON fill is a little *brighter* than OFF ((53,27,43) vs (18,18,21), only 1.20:1), but the label colour is unchanged ((236,72,153)) and sits on the tinted fill. So the label's contrast *drops* from 5.30:1 OFF to 4.43:1 ON. The text you read gets quieter when selected, and the fill change is below the 3:1 non-text threshold. Your reading is correct for the label, and the whole state is too faint. Fix: ON = white 600-weight label + ✓ glyph + neon border at 100 % + outer glow; OFF = neutral grey label, no glow (see Hierarchy proposal L3).
- **Q-artist-18** (@semiotician: is the "Not generated yet" broken-image glyph read as an error?): Yes. The crossed/broken-picture glyph is the web's conventional signifier for a *failed load*, so it says "something went wrong", not "empty and ready". The empty-state signifier should be a dashed frame at the node's aspect ratio (1:1 here), with L4 text "Empty — Draw · Import · Generate", where each verb is an affordance. The empty panel is then something you can fill, not an error.

## Reconciliation (after reading artist + director)
- Agreement on all 18 steps with both artist and director (see `jury/semiotician.json` consensus). Agreement is not verification: every defect above still needs DOM/code confirmation.
- Corrections to my own reading: the 13→15 change (353 px, x288–378 y63–75) is the "+ Add node" label, and the 17→18 change (x280–300 y107–123) is the word "Run" selected in the canvas hint. Neither is in the sidebar, as I first wrote in semiotician-9; artist and director both located them correctly. See semiotician-13.
- Adopted from director: "60s" on the WW2 card reads as a decade. Length needs explicit units (0:60 / 1 min).
- Adopted from artist: two hue codes coexist (decorative per-chip hues in the modal vs phase hues in Add-node), which strengthens semiotician-3. Also adopted: the Frame group offers screen ratios only, with no page sizes for comics.

### semiotician-13 Erratum to semiotician-9 + selectable hint text on a drag surface   [OBSERVED (pixels)] [sev: polish]
- What: the frame diffs in semiotician-9 were mislocated for 15 and 18. 15 = the "+ Add node" label changes brightness. 18 = the word "Run" in "Run a node to place its picture in a viewer." is highlighted, so a click or drag on the canvas selected instruction text. This is a mode error: on a pan/drag surface, a drag selects words.
- Why: my diff.py bounding boxes (x288–378 y63–75; x280–300 y107–123) fall on the toolbar and the canvas hint, not the sidebar (which ends at about x260). Director.json 15/18 and artist.json 18 locate them the same way. I did not re-crop these boxes myself.
- When: 15, 18. Where: canvas toolbar, canvas hint. Who: designer (`user-select: none` on stage chrome); verify = frontend.
- How: drag across the hint on the canvas and check whether text is selected.
