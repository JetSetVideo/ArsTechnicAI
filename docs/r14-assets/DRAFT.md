# R14 — Asset Creator / Character workflow (draft for the analysis swarm)

## The ask (verbatim, voice-transcribed, with the user's DOM pointers)
> I want to improve the Asset Creator workflow [Home left panel quick action "Asset Creator" → components/home/AssetCreatorStudio.tsx:
> "WORKFLOW RECIPES · Safe mode: keeps your existing prompt & text fields intact · Fill empty (Safe) / Replace / Reset ·
> Restore Historical Photo → HD Master · Turnaround Character Multi-Angle Sheet · Evolution Time & …"; header "Back · Asset Node
> Studio · Asset Creator · Save Asset Pack · Open in Workshop · Generate Board"; in the Workshop the group
> "NEW CHARACTER — ASSET GRAPH"]. It needs to take the import of images and voices, with parameters like height, the age
> evolution, the picture comparison of height with other characters, voices, styles, angles, make-up, etc. The Style DNA
> and Character nodes are not working [cards "Style DNA · Lock the visual identity", "Character · Name, look and
> model-sheet pictures"], and therefore the Character Sheet one ["Character Sheet · banana2 turnaround & expressions"].
> To create a media I need to have all the components for creating a character under different conditions like lighting
> [inspector of an Import: "Pictures… Folder… 1 picture gen_detailed-character-portrait-po_….png · Next: drag the round
> output on the right of the node and release it on empty canvas — pick what to do with these"].
> Improve this prompt after analysing the current state of the software.

## Deliverable of this round
An IMPROVED PROMPT (docs/r14-assets/PROMPT.md): a precise, evidence-based spec the user can approve before any build —
vocabulary, decoded items, root causes of the broken nodes, data model of a "character bible", parameters with units,
flows with click counts, acceptance numbers, scope/backlog, lane split. NO source edits in this round.

## Decoded items (to verify/expand)
- A1 Inputs: import reference PICTURES and VOICE samples into a character.
- A2 Parameters: height (cm/ft), build, age + age evolution stages, styles, angles, make-up, hair, wardrobe, voice, lighting conditions.
- A3 Height comparison lineup with other characters (ProportionScaleChart exists on Home).
- A4 Style DNA, Character, Character Sheet nodes "not working" — find out exactly what fails (UI, wiring, run, output).
- A5 "All the components for creating a character under different conditions (lighting…)" = a reusable character package that
  downstream nodes (Generate, Edit, Light Room, Camera Angle, Film) consume to render the character consistently.
- A6 The Home "Asset Creator" studio vs the Workshop asset graph: what each does today, where they disconnect.

## Known starting points (grep, not verified)
- components/home/AssetCreatorStudio.tsx (1579 l.), components/home/ProportionScaleChart.tsx, lib/assets/assetCreatorGraph.ts
  (WORKFLOW_RECIPES, BOARD_LAYOUTS, blueprint compiler), tests/lib/assetCreatorGraph.test.ts.
- catalog.ts: `style-dna` (execution manual, output style), `character-profile` (manual; refs in params.refs,
  lib/pipeline/characterRefs.ts, runner runners/character.ts), `character-sheet-gen` (banana-image, inputs character/style/ref).
- Audio: `audio-import`, `dialogue-tts` (produces text only per R13 cartographer), VOICE_STYLES; Import node kinds (lib/import/importKinds.ts).
- Lighting/angles: nodes/lightRoom.ts, nodes/cameraAngle.ts, edit family (editNodes.ts), nb3.
- R13 Film node consumes pictures/clips (docs/r13-film/).
