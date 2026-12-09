# W10 FIX lane `reuse` — HANDOFF

Board: artifacts/w10-generate/b-reuse.md (requests to fidelity / nb3 runner / parent). Screenshots: artifacts/w10-generate/reuse/NN-*.png
(judged with vision). Walk: own Playwright context, :3010, paid routes → 418, real mouse for drags/wires/clicks; $0 spent.

## Items → evidence
1. **Character holds pictures** — panel slot "Pictures…" (+ drop) uploads to `/api/import/picture`, stored in `params.refs`, first = Main ★.
   ONE working version kept in sync: `text` = "Nia — short black bob, round glasses, freckles; wearing red scarf, yellow raincoat"
   (no Role/Age/Voice), `image` = main picture, `meta.refs` = all. Runner `runners/character.ts` (Run adds nothing when unchanged).
   Card face = avatar + name + "2 refs" + look (04). Generate inputs list shows "Characters · Character — Nia — …" with the model
   sheet thumbnail (07); unit: plan prompt has "Characters: Nia — …" and the character picture `src` = main ref.
2. **`{character}` takes a Character** — `portsCompatible(character → text)`; var ports labelled `{name}`; Prompt fill =
   "Nia (short black bob…)" — mouse wire accepted, preview "Sent as Nia (…) is crying…" (05). Refusal of a picture now reads
   "Prompt has no picture input — It accepts context, {character}." (unit). `edit-character` got a `characters` input.
3. **Drop into / out of plates** — `regroupDropped` (groupTree.ts) + `useDropIntoGroup` (mounted by GroupPlates; watches the drag
   preview end, never edits useCanvasInput/PipelineNodeCard). Mouse: Annotate dragged in → joined + toast (09); ⌘Z → position AND
   membership back in ONE step, ⇧⌘Z redo (10); Character dragged out → left, wires kept (11); a new card added inside joins.
   Plate frame grows to hold the card; folded plates never swallow cards; a lone card's own plate nests.
4. **Workflow insert** — name counter: last literal number → `{shot:NN}` at save; insert fills the next free number from the canvas
   (`shot03` → copies `shot04`, `shot05`), toast "Inserted as shot 05 · File names: …", root plate "Shot 04 · <name>"
   (12 dialog, 13 inserts). Keep values off: Imports back to "Import" (auto titles only), Prompt WORDING kept (Malik) + its version
   made on insert, "Clear prompt text too" tick (Ana), Character refs kept. Starter/inserted Prompts with text get their version
   from the Prompt card (fixes Jun's dead Shop pack: Generate no longer sees "wired but empty").
5. **Sketch frame** — paper sized in px by `fitBox` (stage measured by ResizeObserver): 1600×900 doc → 1018×572 (was 1018×769
   stretched), 718×403 after a resize; stroke lands where drawn; guides Rule of thirds + Safe frame (93 %/90 %), saved as a pref,
   never in the file (14, 15).
6. **Annotate** — picking by geometry (`regionsAt`, smallest first): region 2 picked in the list then dragged → region 2 moved,
   region 1 unchanged; fresh click on the face → region 2; click again cycles 2 → 1 → 2 (16, 18). "Who" select per region links a
   Character (instruction "Nia: tears on both cheeks", `region.character`). Portrait card: grows to 360 once (default size only),
   list BESIDE the picture one line per region, pins on the regions (19). Fixed: the card face never measured itself when it
   mounted before its first version (no outlines/pins).

## Files
New: lib/pipeline/characterRefs.ts, lib/pipeline/runners/character.ts, lib/pipeline/sketchFrame.ts, lib/pipeline/regionHits.ts,
components/workshop/nodePanels/CharacterPanel.tsx, components/workshop/flow/useDropIntoGroup.ts, tests/lib/w10-reuse.test.ts.
Edited: catalog.ts (character-profile subtitle/comment + ONE `portsCompatible` line), nodes/editNodes.ts, nodePorts.ts (var label),
promptVars.ts, PromptPanel.tsx, SketchEditor.tsx, AnnotatePanel.tsx (RegionSurface/RegionCard/AnnotateCard only),
AuthoringPanels.module.css, customWorkflow.ts, customWorkflowStore.ts, SaveWorkflowDialog.tsx(+css), groupTree.ts, GroupPlates.tsx,
dragPreview.ts (`GroupDrag.source`), tests/lib/w10-workflows.test.ts (2 assertions: prompt wording is now kept).

## Open items
- Generate sends only the Character's MAIN picture (`payloadOf` reads `[variant]`): fidelity to read `meta.refs` (b-reuse.md #1).
- `edit-character.characters` is wired-only (lineage); the nb3 runner must use its text/picture (b-reuse.md #3).
- Index files: CharacterPanel is imported from PromptPanel.tsx, the Character runner from promptVars.ts (b-reuse.md #4–5).
- Region character link travels as the instruction prefix; generatePlan could print `region.character` explicitly.
- Workflow `{shot}` counter counts from the canvas only (a new project starts at saved number + 1).
