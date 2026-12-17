# R15.2 SPEC + CONTRACT (binding for the R15.2 lanes)

Inputs: DRAFT2.md (decoded ask), CARTO2.md (root causes, file:line, accept rows — follow it), BLIND.md (blind before/after scores, if
present), SPEC.md (R15 D1–D10 still binding), COMMON.md (rules, gates, browser recipe — every lane reads it FIRST).
Baseline: commit 719d7a2 + parent hub stubs (below). tsc 417; vitest tests/lib 1887 green.

## Parent decisions
- **E1 CH-9a**: no automatic repair of "New characte" (it was one Backspace in the deleted W10 panel). `withBible` mirrors
  `bible.name` → `params.name` from now on, and a source gate test forbids any other name writer. The user renames it themselves.
- **E2 Prompt text stays byte-identical** for every existing bible (CH-10 hex never sent; CH-11 fields absent = today). Golden test on
  the bible-compile fixtures + the Sheet `sheetPlan().prompt` for the user-scene shape. No re-pricing of existing cards.
- **E3 CH-9c**: data-URL pictures are promoted to library files ONCE (`/api/import/picture`, reuse an already-uploaded copy), the card
  version is rewritten to the file URL in ONE labelled undo step, and an already-accepted wired ref is never deleted because its source is a
  data URL. New canvas drops create the unified `import` card with library files (no new `image-import` data-URL cards).
- **E4 SP-1 everywhere**: every port dot of every card is a hollow ring when unwired and filled when wired (`data-port-wired`).
- **E5 SP-2 everywhere**: the card icon is the fit toggle (fit ⇄ back to free size via `node.sizeBeforeFit`); the separate
  "Expand to fit content" header button is removed; icon title/aria-label "Fit card to its content (F)"/"Back to your size" (no
  shortcut if none exists — never invent one that collides).
- **E6 Store-level writes** live in each lane's own files as functions calling existing store actions / `usePipelineStore.setState`
  (one synchronous write = one undo step; label via `usePipelineStore.getState().labelLastEdit(label)` right after the write). Only if
  impossible → proposal for stores/pipelineStore.ts.
- **E7 Blind-judge points** folded in: the Character panel's prompt block must say whose prompt it is ("What the Character Sheet
  'Sheet 1' will send"); free-text marks/particularities never drawn ON the portrait (e.g. "cicatrice" floated over the face);
  `+N` / connector labels readable without selecting the card.

## CONTRACT (freeze; code against it, optional fields everywhere)
- MODEL → `lib/bible/model.ts` `CharacterBible` gains OPTIONAL: `kind?: 'person'|'animal'|'creature'|'object'|'vehicle'|'other'`,
  `species?: string`, `lengthCm?: number`, `widthCm?: number`, `sizeUnit?: 'cm'|'m'|'in'|'ft'`,
  `colours?: { eyes?: string; hair?: string; skin?: string }` (#RRGGBB), `states?: BibleState[]`
  (`{ id; name; order: number; years?: number; delta?: string; heightCm?: number; marks?: string[]; lookId?: string }`),
  `relations?: BibleRelation[]` (`{ id; kind: string; to: { nodeId?: string; savedId?: string; name: string } }`), `savedId?: string`;
  `Look.stateId?: string`; `BibleRequest.state?: string`. NEW `lib/bible/colours.ts` (`MONK_SCALE: {step, hex, name}[]`, `EYE_COLOURS`,
  `HAIR_COLOURS`, `nearestNamed`), `lib/bible/kinds.ts` (`KIND_FIELDS`, `kindLabel`), `lib/bible/states.ts` (`statesOf(bible)`),
  all re-exported from `lib/bible/index.ts`; `normalizeBible` keeps every new field (unknown keys still dropped).
- CARD2 → `lib/pipeline/nodeDisplay.ts` `cardName(node): string`, `shortCardId(id, ids): string` ("#EBE7"); `lib/pipeline/cardFit.ts`
  `toggleCardFit(nodeId)` (store write inside, one undo step, labels "Fitted <name> to its content" / "Back to your size for <name>").
- INGEST → `lib/pipeline/legacyPictures.ts` (pure: which versions are data-URL pictures, which wired refs they feed) +
  `components/workshop/import/promotePicture.ts` `promoteLegacyPicture(nodeId, variantId): Promise<boolean>` (upload, rewrite, label
  "Saved <file> to the library").
- LIBRARY → `components/workshop/cast/libraryClient.ts` `saveCharacter(nodeId, scope: 'project'|'library')`,
  `placeCharacter(savedId, at?)` (one undo step "Placed <name> on the canvas"); `GET /api/bibles?projectId=` → `{ bibles, library,
  project }` (keep `bibles` for old callers); NEW `GET /api/workspace/characters` (read-only index of Character cards in every draft).

## Lanes (exactly one lane per file; others → artifacts/r15-character-flow/r152-<lane>/proposals.md)
| Lane | Items | Files |
|---|---|---|
| CARD2 | SP-1, SP-2, CH-8, CH-13 (card + inspector header), CH-9b (subtitle = status only), E7 (+N labels) | components/workshop/PipelineNodeCard.tsx · WorkshopFlow.module.css · lib/pipeline/cardFit.ts · lib/pipeline/adaptivePorts.ts · components/workshop/prompt/addSlot.tsx · prompt/PromptComposition.module.css · lib/pipeline/nodeDisplay.ts · components/workshop/NodeInspector.tsx (title/header block ONLY) · tests r15-ports / r15-card / NEW r152-card.test.ts |
| INGEST | CH-9c, E3 | lib/bible/edit.ts · lib/pipeline/bibleSync.ts · components/workshop/flow/useCanvasInput.ts · NEW lib/pipeline/legacyPictures.ts · NEW components/workshop/import/promotePicture.ts · hooks/useCanvasPictures.ts · tests r14-fix-bible · NEW r152-ingest.test.ts |
| MODEL | CH-9a mirror (E1), CH-10 data, CH-11 core, E2 golden | lib/bible/{model,compile,legacy,lineup,refs,index}.ts · NEW lib/bible/{colours,kinds,states}.ts · tests bible-model / bible-compile / NEW r152-model.test.ts |
| BIBLE-UI | CH-10 UI, CH-11 UI (Kind, Size, States over time, Relations, looks over time), CH-12 save buttons, E7 (prompt block title, no text over the portrait) | components/workshop/bible/** · tests bible-panel / NEW r152-bible.test.ts |
| LIBRARY | CH-12, CH-13 (Explorer row) | lib/assets/bibleFiles.ts · pages/api/bibles/** · NEW pages/api/workspace/characters.ts · components/workshop/cast/** · lib/bible/names.ts · components/home/cast/{SavedBibles.tsx,studioBridge.ts,castModel.ts} · components/layout/ExplorerPanel.tsx (mount line only) · tests bible-studio / r15-names / NEW r152-library.test.ts |
| PARENT | hub | stores/pipelineStore.ts · types/pipeline.ts · lib/pipeline/catalog.ts · nodePanels/registry.tsx · nodePanels/index.ts · docs |
Landed by parent: `PipelineNode.sizeBeforeFit?`; Character input `script` label "Prompt".

## Acceptance (parent walk, mouse-only 1440×900 + 1280×720, user-scene SANDBOX COPY, all paid routes faked) — CARTO2 "Accept" rows, plus:
user scene copy opens with the Character showing 1 reference (promoted file) and the Sheet still up to date; every unwired dot hollow;
one header icon; connector popover lists connected vs can-add and creates a wired Import/Prompt in one undo step; header "<name> ·
#XXXX" identical in card / inspector / Explorer; skin tone = 10 swatches; a vehicle Character compiles without "years old"; a state adds
one sentence; relations never reach `sheetPlan().prompt`; Explorer shows 4 groups with counts; Place on canvas = one undo step;
existing prompts byte-identical (golden).
