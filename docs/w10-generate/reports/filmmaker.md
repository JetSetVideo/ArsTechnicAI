# W10 user agent — `filmmaker` (Ana, 40, indie filmmaker)

Walk: 2026-12-09, HEAD 9b57f7f, dev server :3010, fresh Playwright context 1440×900, mouse only (Explorer drag, port
drags, toolbar clicks, typing in fields). Paid routes aborted with 418 (`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)`);
one Generate click was stopped by this block, so nothing was spent. Sandbox project "W10 user filmmaker sandbox" (proj-d3c5d071…):
its draft, held-pictures record and the one `imp-669207c5…webp` copy my drag created have been deleted; the saved graph lived only
in that context's localStorage (`ars-blueprints`) and went away when the context closed.

Screenshots (`filmmaker-NN-*.png`): 01 four nodes added · 02 wired Key Visual · 03 Key Visual inspector · 04 Generate fired with
no confirm/cost · 05 group in Column layout · 06 Workflows › Library · 07 saved graph re-added "beside" · 08 Blueprint shelf (home).

---

## 1. My story and my problems

I make low-budget shorts. For a 30-shot scene I write every shot prompt **by hand** (I don't want an AI to rewrite my words unless I ask).
Each shot is made from three things: **my prompt**, **a reference photo** (location scout, actor headshot, lens test) and **a hand
sketch** of the framing (the thumbnail I draw on set: horizon here, actor on the left third, door behind). I want **4 takes**,
named `S01_shot03_v1…v4`, saved into `MyFilm/Boards/S01/`, so my editor can drop them into the timeline without renaming anything.
I also need **text**: a one-line shot description for the shot list, 3 dialogue variants, alt captions for the deck.

My problems today, in any tool:
- I build the same little graph 30 times and change three things (prompt, ref, sketch). Copy-paste drags along old pictures
  and old settings, and I lose which copy is shot 3 and which is shot 4.
- Files come out as `gen_<first-words-of-prompt>_<timestamp>.png` in one big folder. I spend an evening renaming.
- I don't know what I'm about to pay until the invoice arrives. 30 shots × 4 takes = 120 pictures. I must see that number first.
- Tools quietly ignore an input (an empty sketch, a ref that didn't load) and still charge me for a picture that doesn't follow my
  framing.

## 2. What I tried in the workshop today, and where I got stuck

| # | What I did (mouse) | What happened | Stuck? |
|---|---|---|---|
| 1 | Add node → typed **"prompt"** | Only **Prompt Lab** ("Craft image prompts from story"). Its inputs are Script / Moodboard / Style, and it has **no text box for my own prompt**: it is an AI that writes prompts *from a script*. | **Yes**: there is no "write my prompt" node. I put my prompt into Key Visual's "Subject / action" field instead. |
| 2 | Add node → typed **"generate"** | Only **Generate Moodboard**. Key Visual (the real image generator) is not found by "generate"; only "key visual" finds it. "text" finds Layered SVG, not a text generator. | Partly. I would never have guessed the name "Key Visual". |
| 3 | Add node → **"sketch"** | **Rough Sketch** = an AI that *draws* a sketch from a prompt (has a Generate button, pencil/charcoal styles). No canvas to draw on. | **Yes**: my own composition sketch cannot be drawn. Workaround = draw elsewhere and import it as a picture. |
| 4 | Import Image → "Pictures…" → file chooser | The chooser dialog opened with a blank thumbnail; **"Import 1 picture", Cancel, ✕ and Escape did nothing**; I had to reload the page to get out. (This was the headless test browser, and `ImportPictures.tsx` has uncommitted edits from another lane, so it may be a passing state; still, a dead modal locks the whole workshop.) | Got stuck, then worked around it |
| 5 | Dragged a picture from the **Explorer Library** onto Import Image | Worked: the card turned into "Import .png" with the photo. | — |
| 6 | Dragged wires: Import→**References**, Rough Sketch→**Sketch**, Prompt Lab→**Prompt** on Key Visual | First try failed: the inspector of the selected node (right 312 px) covered Key Visual's **input ports**, so the drop hit the inspector. After I moved the Key Visual card left/down, all 3 wires connected. Port names show only on the selected card (screenshot 02 vs 04). | Slowed me down |
| 7 | Opened Key Visual inspector (03) | Prompt (Subject/Details/Avoid), Camera 5, Lighting 1, Style 4, Generation: ratio, 1K/2K/4K, seed, **"Alternatives per run" 1–6**. **No output name, no folder, no cost, no preview of the final prompt.** Info tab lists "Made from: Import Image → refs, Rough Sketch → sketch, Prompt Lab → prompt": good. | **Yes**: naming and folder are missing |
| 8 | Clicked **Generate** (04) | It fired `/api/pipeline/generate` **immediately**: no confirmation, no cost, no warning that the **Sketch and Prompt inputs were wired but EMPTY** (Rough Sketch and Prompt Lab had never run). Only my 418 block stopped the spend. | **Yes**: I would have paid for a frame that ignores my sketch |
| 9 | Shift-click the 4 cards → "Group the selection" | Group made. Running it a second time on a selection that was already grouped silently made **Group 2 around Group 1** ("1 SUB"). Layout buttons Free/Row/Column/Grid are icons only (tooltips explain them). | Confusing |
| 10 | Group 1 → **Column** (05) | Cards stacked in the order I added them: Prompt Lab, Import, Rough Sketch, **Key Visual last at y≈900**, i.e. **under the Film order strip**, off screen. Column follows insertion order, not the flow (inputs → generator). | Yes, for vertical shot blocks |
| 11 | **Workflows** toolbar (06) | Library of 23 starting graphs ("Make a picture", "Change a picture"…), "This project" = named copies of the **whole canvas**, "Saved graphs" = name + Save graph (**whole canvas**, not a group). Add beside / Replace canvas. | Partly |
| 12 | Saved the canvas as "Ana shot block (prompt+ref+sketch→key visual)", then **Add beside** (07) | A copy came in **wrapped in a group named after the graph** (nice), wires intact (3 → 6 edges). But: it landed **on top of the old group** (not beside it), the **reference photo was dropped** (Import empty again), my shot-3 **subject text was copied** verbatim, and nothing numbers it "shot 4". | Yes, for 30 shots |
| 13 | Home → **Blueprints** shelf (08) | Starter blueprints with "Open in Workshop", which **creates a new project**. Saved graphs live in browser localStorage only, so another machine or browser profile doesn't have them. The shelf is not in the workshop. | Not usable mid-project |

Not tried: real generation (paid), text generation (no text-generate node fits; Logline/Script gens are story tools, not "3 dialogue variants of this line").

## 3. Verdict on each DRAFT node

**1. Import (`import`): YES, with conditions.** One node is right: I want "Import" and to be told what it got ("Import · 1 picture").
Conditions: drag from the Explorer must keep working (it was my only way in today); the chooser modal must always be escapable;
a mixed drop of ref photo + sketch PNG should let me **tag a role per file** (ref / sketch / mask) so the right output port is used,
instead of guessing from the file type (both are pictures).

**2. Prompt (`prompt`): MUST, it is my #1 missing node.** Draft is good: main text + Avoid + `{variables}`. Add:
- **Variables become input ports automatically** (`{shot}`, `{character}`, `{lens}`), so a "Shot list" row or a typed field fills them.
- A **"Prompt list"** mode: one prompt per line or per row, so one Prompt node feeds 30 shots (see §4).
- "Improve with AI" must show a **diff** and never overwrite my text silently; it keeps my original as v1.
- Name it **Prompt**, not "Prompt Lab"; keep Prompt Lab as the AI helper ("Prompt ideas from script").

**3. Sketch (`sketch`): MUST.** I need to draw, not have an AI draw for me. Must have: brush/eraser/line, width, opacity, colour, undo;
**canvas ratio locked to the generator's ratio** (16:9 / 2.39:1) with safe-frame and rule-of-thirds guides; picture underneath to
trace (my ref). Nice: **import my paper thumbnail** into it (photo of my notebook) and keep drawing on top. Output: strokes
(transparent) + composite. Rename the current AI one **"AI Sketch"** so both can be found by "sketch".

**4. Layers / notes (`annotate`): SHOULD.** Useful for "actor here, smaller", "door stays closed". It must feed **the same
Generate node** as region instructions, and the card must show the regions as numbered pins so I can check them before paying.

**5. Generate (`generate`): MUST, and it is the node I judge the whole app by.** Detailed critique:
- *Inputs*: do not use one anonymous "any number of pictures" port. I need **role-named ports**: Prompt (text, multi, joined in
  order), **Composition / sketch** (strength slider "follow my framing 0–100"), **References** (multi, each with a role chip:
  subject / location / style / lighting), Region notes, Style, Palette. Today Key Visual has 9 ports with labels visible only on hover/selection; that is too many and too hidden.
- *Text vs image*: one node with a **Mode switch** is fine **only if the output port type changes visibly** (Image ⇄ Text) and the
  text mode has its own presets: "shot description (1 line)", "3 dialogue variants", "alt caption", count = n variants. Text output
  must be editable by hand afterwards and versioned like pictures.
- *Count*: "Alternatives per run" maxes at **6**; I need 4 per shot, fine, but per-run × number of shots must be shown.
- *Naming*: template with tokens **`{scene}_{shot}_v{n}`** (zero-padding option `{shot:02}`), plus `{project} {node} {date} {seed}`;
  **live preview of the first and last file names** under the field (`S01_shot03_v1.png … S01_shot03_v4.png`). `v{n}` must
  **continue** after existing files (re-run → v5…v8, never overwrite).
- *Folder*: default the project folder, picker = the Explorer tree (I saw my project folders there); allow **tokens in folder**
  (`Boards/{scene}/`) and create it if missing.
- *Cost preview*: **on the card, before the button**: "4 × 2K × Banana 2 ≈ $0.xx · 30 shots ≈ $x.xx". Generate on a group / Run
  pipeline must show **one confirmation with the total** (shots × takes × price). The Edit family already shows a cost (other
  agents saw it), but Key Visual shows none.
- *Trust checks before the button*: a **readiness strip** on the card: ✔ prompt (first 60 chars) · ✔ ref thumbnail · ✖ **sketch input
  wired but empty → "Run Sketch first or unplug"**. Today it silently generated without them.
- *Prompt preview*: "Show exact prompt" (expanded template + which pictures are attached, in order). The Info tab's "Made from" is
  the right seed for this.

**6. Organise / custom workflow: SHOULD → MUST for me.** Today "Saved graphs" saves the **whole canvas**, drops imported pictures,
copies stale text, and "Add beside" overlaps the existing group. What I need:
- **Right-click a group → "Save as block…"**. The block's interface = its **border ports** (W8 already draws them). I choose which inner
  fields are **exposed** (Prompt text, Ref, Sketch, shot number, output name) → those show on the folded block card as a small form.
- **Insert from Add node / the wheel** under "My blocks"; it lands in free space (never on top of something) and **auto-increments
  `{shot}`** (shot03 → shot04).
- **Linked vs detached copies**: change the block definition (e.g. switch to Banana 3, 2K) → all 30 instances update, keeping their
  own exposed values. Without this, 30 copies = 30 places to edit.
- Copies must **not** carry the previous shot's pictures/text unless I ask ("Duplicate with inputs" vs "New empty shot").
- **Layouts**: Column/Row must order cards **by flow** (sources → generator → outputs), not by insertion; the generator must never end up under the Film order strip. For 30 shots I want the **outer group in Grid** (one folded block per shot, 6 × 5) and each block inside in **Row** (inputs left, Generate right). Fold must show the shot name + 4 thumbnails.
- Saved blocks belong **with the project or my account**, not in one browser's localStorage.

## 4. My ideal node chain

Per shot (one reusable block, folded to a card "S01 · shot 03"):

```
[Prompt]  "Mara at the rain-streaked window, back to camera, {lens}, night"   ─┐ text
[Import]  ref: location_scout_03.jpg  (role: location)                       ─┤ image → References (role chip)
[Import]  ref: mara_headshot.jpg      (role: subject)                        ─┤ image → References
[Sketch]  hand-drawn framing on 16:9 guides (traced over the scout photo)    ─┤ image → Composition (strength 80)
[Annotate] (optional) pin 1 "she is small in frame", pin 2 "door closed"    ─┤ regions
                                                                               ▼
[Generate · Image]  Banana 2 · 16:9 · 2K · count 4
    name  {scene}_{shot:02}_v{n}   →  S01_shot03_v1 … v4
    folder MyFilm/Boards/{scene}/  (created if missing)
    card: readiness ✔✔✔ · "4 × 2K ≈ $…" · [Show exact prompt] · [Generate]
          │ image (4 takes)
          ├──► [Generate · Text] "shot description, 1 line" → shot list   (name {scene}_{shot}_desc.txt)
          ├──► [Generate · Text] "3 dialogue variants" (+ my script line as Prompt input)
          └──► [Generate · Text] "alt caption" per take
```

For the scene (30 shots):

```
[Shot list]  table: scene | shot | prompt | ref | sketch | notes   (import CSV or type)
     │ row i  (fills {scene} {shot} and the Prompt/Import/Sketch slots)
     ▼
[Block "Shot · prompt+refs+sketch→generate"] × 30  — linked instances, Grid layout 6×5, each folded to its 4 thumbnails
     ▼
[Run group]  → one confirm: "30 shots × 4 takes × 2K = 120 pictures ≈ $… · 90 text calls ≈ $…"  [Run] [Run first 3 only]
```

Names I would search for in Add node: **Prompt, Sketch, Import, Generate, Text, Shot list, Notes/Annotate, My blocks**.

## 5. Top 10 requirements, ranked

| Rank | Requirement | Level |
|---|---|---|
| 1 | **Plain `Prompt` node**: hand-written text + Avoid + `{variables}` that become input ports; findable by "prompt"; AI improve is opt-in with a diff. | MUST |
| 2 | **Generate: output name template + folder** (`{scene}_{shot:02}_v{n}`, folder with tokens, live preview of the first and last names, v{n} continues and never overwrites). | MUST |
| 3 | **Cost before spend**: price on the Generate card (count × size × model) and **one total confirmation** for Run group / Run pipeline; never fire a paid call from a single click without the number visible. | MUST |
| 4 | **Hand-drawn `Sketch` node**: brush/eraser/line, width, opacity, colour, undo, ratio-locked canvas with guides, trace over a picture; output feeds Generate's Composition port with a "follow framing" strength. | MUST |
| 5 | **Readiness checks on Generate**: wired-but-empty inputs (unrun sketch/prompt), unloaded refs and missing key block or warn **before** paying; a "Show exact prompt + attached pictures" preview. | MUST |
| 6 | **Group → "Save as block"** with exposed fields/ports, inserted from Add node/wheel into free space, **auto-incrementing `{shot}`**, empty inputs by default; saved with the project or account, not one browser. | MUST |
| 7 | **Generate · Text mode** with film presets (shot description, N dialogue variants, alt caption), visible output type switch, editable and versioned text, named/saved like images. | SHOULD |
| 8 | **Linked block instances**: editing the block definition updates all 30 shots, keeping each shot's own values; "detach" for one-offs. | SHOULD |
| 9 | **Flow-ordered layouts**: Row/Column sort by data flow (inputs → generator), keep the generator visible (not under Film order or the inspector); Grid for many shots; folded block shows name + takes. | SHOULD |
| 10 | **Reliable Import + role per picture**: one Import node, Explorer drag and file picker both work, the chooser is always escapable, and each picture gets a role chip (subject / location / style / sketch) that routes it to the right Generate port. | SHOULD |

Also seen (smaller): the inspector covers the right-hand canvas, so input ports of cards there cannot be wired until you move the card;
"Group the selection" on an already-grouped selection silently nests a new group; "generate" in Add node search doesn't find Key Visual.
