# W10 DRAFT — hand-built generation workflows (to be critiqued by user agents)

## The founder's ask (verbatim)
"Keep working on the nodes, it should have a generating node to generate text or images. You can merge all the import
nodes into one "Import" node which update to precise which type of file it is importing. The workflow is to create a node
to write a prompt another to import a picture, another to add a sketch made directly into sketch node with customizable
for the stroke/opacity/color, create layers to precise things on the picture and input all into the generator node that
will input a picture (or more) with a define name into define folder (by default the project folder). The workflow can be
organised vertically/horizontally/grid/free and grouped into custom workflow. Develop the prompt with a swarm of agents
with users explaining their problems (like restoring an old video or changing the characters size/faces/emotions by using
AIs to generate or analyse things)."

## Today (HEAD 9b57f7f) — 56 node types
- 6 separate import nodes: `moodboard-import` (image-set), `image-import` (image), `video-import`, `audio-import`,
  `script-import`, `model3d-import` (3d).
- No plain "write a prompt" node (prompt-craft is an AI node fed by a script).
- `sketch-gen` GENERATES a sketch with AI; there is no hand-drawn sketch node. A mask painter exists (`Nb3MaskPainter.tsx`)
  and a layer system on picture nodes (`LayerSystem.tsx`, inspector Layers tab).
- Generators are specialised: `keyframe-gen` (prompt+sketch+board+characters+location+style+palette+refs → image),
  `image-edit` (AI Edit), `logline-gen`/`script-gen` (text), 12 picture-edit nodes (W9 Edit family, NB3).
- Output naming/folder exists only on Resize (W7: save folder + rename).
- Groups: row/column/grid/free layouts, nesting, fold, border ports (W8). "Workflows" toolbar = named snapshots of the
  whole pipeline; a "Blueprint shelf" exists.

## Draft proposal
1. **Import** (`import`) — one node replaces the 6. Drop or pick files/folders; it detects the kind (picture, pictures,
   video, audio, text/script, 3D, palette?) and its title, icon and output port type update ("Import · 3 pictures",
   "Import · video 0:42"). Mixed drops → one output per kind. Old import nodes keep working (shown as Import).
2. **Prompt** (`prompt`) — write text by hand: main prompt, optional negative ("avoid"), named variables `{name}` filled
   from inputs; optional "Improve with AI" button; output `text`.
3. **Sketch** (`sketch`) — draw by hand on a canvas: brush, eraser, line, shapes?, stroke width, opacity, color (+ picker
   from the picture), undo; optional picture input shown underneath (trace/paint over); canvas size/ratio; output
   `image` (the strokes, transparent) and `composite`.
4. **Layers / notes** (`annotate`) — on a picture, draw regions (box, lasso, brush) each carrying an instruction ("make him
   smaller", "sad face", "remove scratch"); output the picture + a region list the generator understands.
5. **Generate** (`generate`) — the hub. Mode **Image** or **Text**. Accepts any number of prompts, pictures, sketches,
   region notes, style/palette/character; model choice (Banana 2 / Banana 3 / text model), ratio, quality, count;
   **output name** template (e.g. `{project}_{node}_{n}`) and **folder** (default the project folder, pick another);
   outputs `image` (or images) / `text`. Preview of the exact prompt sent and the cost before running.
6. **Organise** — any group can be saved as a **custom workflow** (reusable block with its exposed border ports) and
   inserted from Add node / the wheel; layouts row/column/grid/free stay.

## Questions for the user agents
Is this enough for your job? What breaks or is missing? Which node names would you look for? What would you need to
see on each node card to trust it before paying for a run?
