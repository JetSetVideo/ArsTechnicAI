# W10 FIX lane `reuse` — board

Owns: catalog `character-profile` block (+ ONE line in `portsCompatible`: character → text), `lib/pipeline/nodes/editNodes.ts`
(edit-character `characters` input), NEW `components/workshop/nodePanels/CharacterPanel.tsx`, NEW `lib/pipeline/characterRefs.ts`,
NEW `lib/pipeline/runners/character.ts`, `lib/pipeline/nodePorts.ts` (var-port label only), `lib/pipeline/promptVars.ts`,
`PromptPanel.tsx`, `SketchPanel.tsx`/`SketchEditor.tsx` (+ NEW `lib/pipeline/sketchFrame.ts`), `AnnotatePanel.tsx` (UI: region
hit/cycle, card face, region character link — NOT `adoptWiredPicture`/`annotateCarry`, those are lane fidelity's),
`AuthoringPanels.module.css`, `lib/pipeline/customWorkflow.ts`, `stores/customWorkflowStore.ts`, `SaveWorkflowDialog`(+css),
`lib/pipeline/groupTree.ts` (`regroupDropped`), `GroupPlates.tsx`, NEW `flow/useDropIntoGroup.ts`, `dragPreview.ts` (GroupDrag.source),
NEW `lib/pipeline/regionHits.ts`, tests `tests/lib/w10-reuse*.test.ts`.

## → lane fidelity (AnnotatePanel.tsx shared)
I only touch `RegionSurface` (pointer down/up selection), `RegionCard` (character link), `AnnotateCard` (face layout) and
`adoptWiredPicture`'s CALLER is untouched. Your `annotateCarry` / `adoptWiredPicture` edits stay as they are.

## → lane fidelity (generatePlan.ts) — requests
1. **Character pictures**: a Character's version now has `image` = main picture and `meta.refs: string[]` = every model-sheet
   picture (`lib/pipeline/characterRefs.ts`). `payloadOf(characters)` sees only `[variant]`, so only the main picture is sent.
   Please read `meta.refs` (first 2–3) for the `characters` port: `for (const url of refs.slice(0, 2)) fixed.push({ ...pic(v, 'character', …), src: url })`.
2. Its `text` is now "Nia — short black hair; wearing a red scarf" (name + look; no Role/Age/Voice).

## → lane nb3 / edit runners (lib/pipeline/runners/nb3.ts, not mine)
3. `edit-character` has a new optional `characters` input (type character). The runner ignores it today (only lineage).
   Wanted: `wiredPrompt: [ctx.texts.prompt, ctx.texts.characters && 'Character: ' + ctx.texts.characters].filter(Boolean).join('\n')`
   and the character's main picture as an `op.refs` entry.

## → parent (index files)
4. `components/workshop/nodePanels/index.ts`: `import './CharacterPanel';` (today imported from PromptPanel.tsx).
5. `lib/pipeline/runners/index.ts`: `import './character';` (today imported from promptVars.ts).
