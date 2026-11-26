# Board — artist (blind juror, W1)

Role: comic-book artist, illustrator, colourist; future user who wants to write, draw, import, colour and letter a short WW2 comic here.
Inputs: `artifacts/swarm-w1/sealed/01..18.png` only (+ BRIEF). Vision reads are hypotheses; numbers below come from my own pillow probes on the sealed PNGs (script: `~/.hermes/cache/scratch/artist/{diff,chips2}.py`, re-run with `uv run --quiet --with pillow python <file>`).

### artist-1 A WW2 comic's cover is a modern photo the user never made   [OBSERVED] [sev: blocker]
- What: card "Le Dernier Convoi — WW2 comic" on the dashboard shows as cover a present-day colour photograph (woman photographing a puddle on a wet Haussmann street, café awnings, modern cars).
- Why (evidence): 16.png card, 2× crop read; the same project's Explorer already lists 5 `gen_*` files incl. `gen_une-jolie-femme-avec-u…` in 07–15 before anything was generated (canvas "Not generated yet", banner "0 with results").
- When: step 16 (files visible from 07). Where: dashboard card + project `Generated` folder.
- Who: every user opening a new project; owner = project creation / cover picker; next = frontend to confirm the cause in code.
- How: open sealed 07 and 16 side by side; frontend: create a fresh project, list its Generated folder.
- Artist reading: a cover is the book's silhouette on the shelf; wrong era, wrong medium, wrong owner destroys recognisability.

### artist-2 Chip selection is a 1.2:1 tint — no value step, no mark   [OBSERVED] [sev: major]
- What: selected chip fill (53,27,43) vs unselected fill (18,18,22) = **1.20:1**; selected border (117,43,81) vs unselected (94,37,67) = **1.22:1**; text unchanged; no check glyph.
- Why: pixel probe on 05.png, y=240 (Format row: Storyboard on, Comic off), y=237 borders.
- When: 02–06. Where: Create New Project modal, every chip group.
- Who: every creator; owner = designer (W2, ProjectsGrid modal).
- How: `chips2.py` above. A colourist reads "on" by a value jump, not a hue whisper: on-state needs ≥3:1 against off (WCAG 1.4.11) plus a shape cue.

### artist-3 Hue is used as two different codes in one app   [OBSERVED] [sev: major]
- What: in the modal, hue varies chip by chip inside Format (pink Still, violet Reel/Movie/Video, blue Script, pink Comic/Storyboard, green Audio) and Frame, then becomes one hue per group (amber Locations; same blue for Style, Genre and Length). In the Add-node menu (14) hue = pipeline stage (amber moodboard, violet script, green world, cyan storyboard), consistent with node colours on canvas.
- Why: 02/05 reads + border samples at y=237 (94,37,67 / 61,44,100 / 46,70,101 / 24,81,47); 14 read.
- When: 02–06 vs 14/17. Where: modal vs canvas.
- Who: designer (U12 "design codes").
- How: one palette key: hue = category/stage everywhere; value/weight = state.

### artist-4 Multi-choice is invisible and inconsistent across identical-looking groups   [OBSERVED] [sev: major]
- What: Platforms and Style hold two "on" chips in 05; Format and Frame hold one. Name says "WW2 comic" but only Storyboard is on, Comic off.
- Why: 05/06 reads, confirmed on 2× crop.
- When: 05. Where: Format/Frame groups.
- Who: user declaring a comic + storyboard; designer W2 (U4).
- How: same chips, same rules — or a visible signifier (checkbox vs radio dot) per group.

### artist-5 An action between 03 and 04 left zero pixels changed   [OBSERVED] [sev: minor]
- What: 03.png vs 04.png diff = 0 px (threshold 24).
- When: 03→04. Who: frontend to say which action was taken.
- How: `diff.py`. If a click happened, there was no feedback.

### artist-6 The brief does not reach the work   [OBSERVED] [sev: major]
- What: project made with Storyboard / Documentary + Painterly / Drama / 60s; the first node's Params show Genre = Drama (carried) but Tone = Epic, Format = Short film (not what I chose; no Comic, no style).
- Why: 09 inspector read vs 05.
- When: 09. Where: Logline & Premise Params.
- Who: writer/artist; owner = node defaults vs project brief.
- How: create project, open first node, compare fields.

### artist-7 Contradictory status lettering about the model key   [OBSERVED] [sev: major]
- What: toolbar "⚠ no Google API key set" while the node says "powered by your Google banana2 key".
- When: 09–15. Where: toolbar vs inspector header.
- Who: every user; designer + frontend.

### artist-8 The pipeline is film-shaped; a comic has no stage of its own   [INFERRED] [sev: major]
- What: workshop sentence "moodboard → script → world → storyboard → visuals → motion → audio → montage → delivery"; bottom dock "Film order · scenes · seconds"; chain ends at "Storyboard Frames"; modal Frame = screen ratios only, Length = seconds/minutes. No page, panel, gutter, balloon, caption, SFX, lettering, flats, inks anywhere on 18 screens.
- When: 02, 07, 14, 17. Who: comic makers; designer + director.
- How: grep the 18 readings for those words (none appear).

### artist-9 Empty frames shown as broken images   [OBSERVED] [sev: minor]
- What: each node preview = crossed-image glyph + "Not generated yet".
- When: 09–18. Who: artist who wants to draw rather than generate.
- How: an empty panel should be blank paper at the chosen ratio, with a "Draw here / Import" affordance.

### artist-10 Inspector tabs that cannot apply to the node   [OBSERVED] [sev: minor]
- What: Layers (10), Retouch (11), Info (12) on a text node (Logline) each show one grey line and ~650 px of empty panel.
- Who: designer; tab set should follow node type.

### artist-11 Inverted chroma hierarchy   [INFERRED] [sev: minor]
- What: the most saturated objects are controls (teal→violet Create Project, teal Run pipeline with 0 nodes in 07, green New Project, red avatar), the user's own content is grey/low-chroma. Focal point lands on chrome, never on the picture.
- When: 01, 06, 07, 17.

### artist-12 Lettering over a photo with no scrim   [OBSERVED] [sev: minor]
- What: card title, "3.8 MB · 5 assets" and semi-transparent tag chips sit directly on the cover photo's puddle reflections.
- When: 16. How: crop 16 at 2×.

### artist-13 Two counts for the same book   [OBSERVED] [sev: minor]
- What: banner "0 pictures · 0 B" vs card "5 assets · 3.8 MB"; banner strip ~9 unlabeled segments vs "4 nodes".
- When: 16.

### artist-14 Wordmark accent changes colour between captures   [INFERRED] [sev: polish]
- What: diffs 04→05, 09→10, 12→13 all start at x≈79,y≈15 (the superscript "AI"), with no other header change; vision reads it teal, red or blue on different frames.
- How: frontend to confirm animation in DOM. A moving chromatic accent pulls the eye off the page.

### artist-15 Sidebar header lettering breaks   [OBSERVED] [sev: polish]
- What: "0 / assets", "1 / project" wrap onto two lines beside "Workspace" (01–06, 16).

## Needs of the artist

N-artist-1 **Declare a comic as a comic.** Format = Comic must survive alongside Storyboard; Frame offers page formats (US comic 6.625×10.25 in, A4, BD album 24×32 cm, square, webtoon strip) and Length offers pages/panels. *Acceptance:* create "WW2 comic" with Comic + Storyboard + "US comic page" + "8 pages"; the card and first node both show Comic, the page format and 8 pages.

N-artist-2 **Page & panel layout node.** A node/view that lays out a page: tiers, panels, gutters (width settable), splash, bleed, panel borders with line weight. *Acceptance:* from Add node → a COMIC group → "Page layout", I build a 3-tier page with a splash tier and a 4 mm gutter, and it renders at the page ratio.

N-artist-3 **Draw/ink/import into a panel by hand.** Any empty panel is blank paper with Draw and Import actions; my drawing (SVG or PNG) becomes that node's result without any model call. *Acceptance:* with no API key, import an SVG into panel 1 and see it as the node result and in Info → versions.

N-artist-4 **Colour as layers: flats, rendering, palette.** Layers tab on picture nodes offers line art / flats / shading / colour holds / texture-halftone layers; a project palette (from the Palette node) is pickable everywhere. *Acceptance:* set a 6-swatch WW2 palette (olive drab, field grey, khaki, rust, slate sky, bone) once, apply a flat to a panel region, toggle the flats layer on/off.

N-artist-5 **Lettering: balloons, captions, SFX.** A lettering layer with speech/thought/whisper balloons with tails, caption boxes, SFX text, a comic lettering font, and text that stays editable (not burned into pixels). *Acceptance:* add a balloon with tail pointing at a character, a caption box "Normandie, juin 1944", and an SFX "BRAAAM"; edit the balloon text after export round-trip.

N-artist-6 **Model brief → model defaults.** Every chip I set in the brief (format, style, genre, palette mood, characters) pre-fills the nodes. *Acceptance:* Logline Params show Format = Comic, Style = Painterly after creating with those chips.

N-artist-7 **Character sheet, not a text field.** Characters = cards with name, silhouette/turnaround image, costume notes, palette swatches. *Acceptance:* create "Sgt. Marchand" with an imported turnaround and 3 swatches; the Storyboard Frames node lists him as an input.

N-artist-8 **A clean new book.** A new project contains only what I put in it; the cover is chosen by me (or blank paper with title lettering). *Acceptance:* create a project; Generated = 0, card cover = typographic placeholder with the title until I pick a cover.

N-artist-9 **Reading order view and export as pages.** Besides "Film order", a "Page order" with spreads and page numbers; export PDF/CBZ/PNG pages at print resolution (300 dpi, CMYK-safe preview). *Acceptance:* 8 pages → export PDF with 8 pages at the declared trim size.

N-artist-10 **Visible selection and a palette key.** State by value + mark, category by hue, one legend. *Acceptance:* on chips ≥3:1 vs off chips plus a check glyph; a hover/legend shows which hue means which category, same in modal and Add-node menu.

## Questions

Q-artist-1 @designer: What on the empty dashboard is the focal point — the user's work or the green "+ New Project"/red avatar? Can a project without art get a typographic cover (title lettered on paper) instead of a folder glyph?
Q-artist-2 @designer: Why is the avatar ring red and does the "AI" accent change colour? Can red be reserved for destructive/alert only, and the wordmark held still?
Q-artist-3 @designer: What does each chip hue mean in the Create New Project modal? Can one legend (hue = category) apply there and in the Add-node menu?
Q-artist-4 @designer: What tells me, before clicking, that Comic and Storyboard can both be on — and what tells me after clicking that a chip is on, other than a 1.2:1 tint?
Q-artist-5 @designer: Where are page formats (US comic, A4, BD album, webtoon) and page/panel counts for a comic, next to screen ratios and seconds?
Q-artist-6 @designer: Can Style offer drawing styles (ligne claire, ink & wash, halftone/Ben-Day, flat colour, painted) as a separate group from film looks?
Q-artist-7 @designer: Can the title field stay visible (sticky) while the chip groups scroll, so the sliver under the header disappears?
Q-artist-8 @designer: Can the modal show a live mini card (cover placeholder at the chosen ratio + tags) so I see what I'm making before Create?
Q-artist-9 @designer: How does a new project's cover get chosen, and how can I see/replace it? Why does a fresh project already hold 5 pictures?
Q-artist-10 @designer: Can the empty workshop offer "Make a comic" next to "Choose a starting workflow", with the comic pipeline written in comic words (thumbnails → pencils → inks → flats → colour → letters → pages)?
Q-artist-11 @designer: Can the Workflows library get a "Make a comic page" category with drawn (not photographic) before/after examples?
Q-artist-12 @designer: Which brief fields land in the first node? Can Params show "from project brief" next to each pre-filled value?
Q-artist-13 @designer: Where do I type/draw the result myself, so a node is "done" without Generate?
Q-artist-14 @designer: Can the inspector show only the tabs a node type can use, and use the empty panel for something (e.g. the brief or the palette)?
Q-artist-15 @director: Is "Film order" the right container for a comic's reading order, or does a comic need "Page order" with spreads?
Q-artist-16 @designer: Can the Add-node menu get a COMIC group (Page layout, Panel, Inks, Flats, Colour, Lettering, Balloons, SFX) in its own hue?
Q-artist-17 @designer: How should the card letter its title and tags over an arbitrary cover (scrim, solid tag fills, a text plate)?
Q-artist-18 @semiotician: Is the "Not generated yet" broken-image glyph read as an error rather than as an empty, drawable panel?

## Answers

- **Q-director-20** (@artist, "in 16, the pink '[ ]' chip: 1:1 frame icon or empty tag?"): I read it as the text **"1:1"**, the Frame chosen in 05. Two vision reads on 2× and 4× crops of 16.png (240–560, 440–540) give "1:1", and it sits in the pink format/frame/platform run (Storyboard · 1:1 · Instagram · YouTube). Neither of us could read it clearly. That is a finding in itself: at chip size, pink on a busy photo, "1:1" fragments into two stems. A frame ratio is better lettered as a tiny proportional rectangle (a 1:1 square glyph) plus text, on a solid plate.

## Reconcile (after reading director + semiotician jury and boards)

Agreement per step: the director agrees with me on **18/18**. The semiotician agrees with me on **17/18** (we disagree on 18). **All three agree on 17 of 18 steps.**

### artist-16 Changed my mind / added: step 02 on-state is *quieter* than off   [OBSERVED] [sev: major]
- What: the director says off chips are saturated outline text while on chips are a muted fill, so the eye reads selection backwards. I measured it: on-chip label text sits on (53,27,43) instead of (18,18,22), so text contrast *drops* when a chip is turned on. I had called it "weak". It is inverted.
- When: 02–06. Who: designer W2. How: `chips2.py` (05.png y=240).

### artist-17 Changed my mind / added: step 16 "60s" is a period word on a period book   [INFERRED] [sev: minor]
- What: from the director. On a WW2 card the tag "60s" reads as "the sixties", not 60 seconds. I missed it because I read it as the Length chip. A lettering-unit problem: Length needs its unit ("0:60", "1 min", or "8 pages" for a comic).

### artist-18 Disagreement kept: step 18 change is on the canvas hint, not the sidebar   [OBSERVED] [sev: polish]
- What: the semiotician places the 20×16 px change (x 280–300, y 107–123) "in the sidebar". The Explorer ends at about x 260, so the change is on the canvas hint "Run a node to place its picture in a viewer.". The director and I both read the word "Run" as highlighted (a text selection on the drag surface).
- How: `diff.py` 17→18 bbox = (280,107,300,123).

### artist-19 Partial disagreement: step 13 cause   [INFERRED] [sev: polish]
- What: all three see no visible state change. The director and the semiotician call it a hover. I think the superscript "AI" in the wordmark changes colour between captures: diffs starting at x≈79, y≈15 recur in 04→05, 09→10 and 12→13, and vision named its colour teal, red and blue on different frames. Frontend to confirm in the DOM.

Adopted from the semiotician: the canvas hint names "a viewer" that is not on screen (07). And the Add-node menu is the only legend for node hue, which disappears when the menu closes (14). This strengthens artist-3 (one palette key).
