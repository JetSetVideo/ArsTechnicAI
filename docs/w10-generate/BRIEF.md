# W10 — Hand-built generation workflows (frozen brief)

Source: founder ask (DRAFT.md) + 4 user agents (Claire restorer, Malik comic, Ana filmmaker, Jun e-commerce) + architect
feasibility map — all in `artifacts/w10-generate/users/*.md` (read the ones your lane cites). HEAD 9b57f7f.

## Rules (all lanes)
Repo `~/Desktop/ArsTechnicAI`. Read `~/.hermes/skills/software-development/arstechnicai/SKILL.md` first (W7 node
architecture, W8 groups, W9 edit family, browser recipe + pitfalls). Gates: full vitest green; tsc 423 (never raise,
0 errors in your files). Dev server :3010 only (never :3002, never next build, never npm install). No `timeout` on macOS.
Never git commit/stash/checkout/reset/add. NO PAID CALLS: tests mock fetch; browser walks block
`/api/(pipeline/generate|nb3/|expand/|draw/edit|generate)` with 418. Another agent has uncommitted edits — never edit:
`components/workshop/WorkshopOverview.tsx`, `components/workshop/flow/useCanvasInput.ts`,
`components/workshop/import/ImportPictures.tsx`, `lib/pipeline/clusterLayout.ts`, `lib/pipeline/nodeGroups.ts`,
`docs/merge/BACKLOG.md`, `tools/workshop_picture_probe.ts` (import their exports freely; write wanted one-line changes
to `artifacts/w10-generate/for-other-agent.md`). Boards `artifacts/w10-generate/b-<lane>.md`, HANDOFF
`artifacts/w10-generate/<lane>-HANDOFF.md`, screenshots `artifacts/w10-generate/<lane>/NN-*.png` judged with vision.
Sandbox project `W10 <lane> sandbox`; delete its drafts, held-pictures records and imported files at the end.
Plain language on every card/panel: no "banana2 / NB3" jargon alone (say "Nano Banana 2 · fast" etc.).

## Scope W10 (MUST)
1. **Import** (`import`) — ONE node for every file kind; replaces the 6 old import nodes in Add node + wheel + starters
   (old types keep working, hidden, displayed "Import · <kind>"). Pick files or a folder (mixed kinds OK) or drop.
   Detects kind: picture(s) / video / audio / document (txt, md, csv, pdf → text extracted; pdf text best-effort,
   else listed as unread) / 3D. Card title = file name (or "Import · 40 pictures"), kind icon + kind chip, counts per
   kind and a "skipped N (why)" line. Output port `out`, type resolved from `params.kind` (picture→image, pictures→
   image-set... keep `allPictures` batch semantics); a mixed folder creates one Import per kind, grouped. Shows px size
   and a 🔒 "original kept" badge for pictures (imports are copies; original never modified).
2. **Prompt** (`prompt`) — hand-written text: main text, "Avoid" text, `{variables}` that become text input ports, a
   **list variable** `bg = white | marble | oak` that multiplies runs downstream; saved snippets optional (SHOULD).
   "Improve with AI" only on request, shown as a diff to accept. Out `text`. Running it never creates junk versions.
3. **Sketch** (`sketch`) — draw by hand: brush, eraser, line, stroke width 1–64, opacity, colour (+ eyedropper from the
   underlay), undo/redo, clear; optional `under` picture input with underlay opacity; canvas ratio locked to the
   underlay or a chosen ratio; stroke **role**: guide (pose/composition, not ink — default) or ink (keep).
   Out `sketch` (transparent PNG, saved as a file, not a data URL) + `composite`. Reuse DrawingStudio.
4. **Annotate** (`annotate`) — on a picture: any number of numbered regions (box, lasso, brush) each with an instruction,
   a kind (change / keep exact / move-scale to target box) and strength; notes never become pixels. Reuse layer
   system mask layers + `layerDirectives` + `paintMaskLayers`. Out: the picture with its regions (image port, regions in
   meta) — Generate must read them.
5. **Generate** (`generate`) — the hub. **Mode Image | Text** (output port type follows the mode).
   - Inputs: prompts (many), pictures/sets (role chip per picture: subject / reference / style / location), sketch
     (strength), annotated picture (regions → per-region instructions; outside regions kept), style, palette,
     characters (character port — Malik's must-have), documents (text).
   - Image: model (Nano Banana 2 · text→image; Nano Banana 3 · editing, needs a picture), ratio, size, count, seed lock.
     Text: analyse pictures/docs → presets (describe, read label, list defects, alt text ≤125, product copy, shot
     description, dialogue variants) or free; output plain or JSON fields.
   - **Batch**: a wired set runs once per item; list variables multiply; card says "40 × 5 × 1 = 200 runs". Any node that
     uses only 1 of N wired pictures says so on its card (fix at least Generate + the W9 Edit family cards).
   - **Name template + folder**: tokens `{project} {node} {name} {n} {var} {date}` + list-variable names (`{bg}`, `{sku}`
     from file-name prefix); live preview of first + last names; never overwrite; folder default = project folder
     (`<project>/Generated`), pick another (owner only), sub-folder text allowed (`shop/`). Format webp/png/jpg.
   - **Before paying**: input checks (wired-but-empty inputs block with a message), "Show exact prompt" (+ attached
     pictures), price on the Run button multiplied for the batch, confirm dialog above a user limit (default $1),
     "Run first item" next to "Run all".
6. **Custom workflows** — a group's tools get **Save as workflow** (name, which border ports to expose); saved to disk
   (`.ars-data/workflows`), listed under "My workflows" in Add node, the wheel and the Workflows picker; inserting
   places it in free space with its group, layout and nesting, empty of per-shot values; the old toolbar "Workflows"
   whole-canvas snapshots are relabelled "Saved versions". Starters: **Restore an old photo**, **Fix a character in
   panels**, **Shot from prompt + ref + sketch**, **Shop pack** (built from the new nodes).
7. **Names & search** — rename `sketch-gen` → "AI rough sketch", `prompt-craft` → "Prompt Lab (AI)", "Key Visual"
   findable by "generate"; Add-node search synonyms (restore, old photo, scratch, faded, film, product, background,
   alt text, pdf, folder, batch, describe, pose, face, emotion, character).

## Out of scope (backlog W11, record in RESULTS)
Real video processing (decode, conform fps, stabilize, deflicker, frame repair — today they are spec-only: at least make
them say "plan only, no video processed" and refuse with no input — lane core does this tiny fix), Compare/contact
sheet, linked block copies, CSV/JSON save node, colourise node, TIFF/ProRes.

## Lanes & ownership
| Lane | Runs | Owns |
|---|---|---|
| **core** (graph architect) | FIRST, alone | `types/pipeline.ts`, `lib/pipeline/runners.ts` (`RunContext.inputs` raw upstream nodes+edges), `stores/pipelineStore.ts` (skip version creation for `execution:'manual'|'author'` nodes; `retypeNode`; `applyBlueprint` keeps groups), new `lib/pipeline/nodePorts.ts` (resolved port types from params; '3d' type), new `lib/pipeline/nodeDisplay.ts`, every port reader (PipelineNodeCard, EdgeLayer/edge refusal, lanes, geometry, sizing, inspector tabs, makeNode, link wheel), `lib/pipeline/catalog.ts` + `lib/pipeline/nodes/index` merge (register EMPTY stub defs for import/prompt/sketch/annotate/generate with final ports + params skeleton so lanes only fill their files), registries index files, spec-only video nodes say "plan only", renames + search synonyms (item 7). |
| **import** (data engineer) | after core | `lib/pipeline/nodes/import.ts`, `lib/import/importKinds.ts`, `components/workshop/nodePanels/ImportNodePanel.tsx`, `pages/api/import/file.ts`, tests `w10-import*` |
| **authoring** (illustration-tools designer) | after core | `lib/pipeline/nodes/{prompt,sketch,annotate}.ts`, `lib/pipeline/promptVars.ts`, `lib/pipeline/runners/prompt.ts`, `components/workshop/nodePanels/{Prompt,Sketch,Annotate}Panel.tsx` (+ css), tests `w10-authoring*` |
| **generate** (AI pipeline engineer) | after core | `lib/pipeline/nodes/generate.ts`, `lib/pipeline/generatePlan.ts`, `lib/pipeline/runners/generate.ts`, `lib/files/saveOutput.ts`, `pages/api/pipeline/save-output.ts`, `components/workshop/nodePanels/GeneratePanel.tsx` (+ css), the "uses 1 of N" chip on W9 cards (`components/workshop/nodePanels/Nb3NodePanels.tsx`, `EditNodePanels.tsx`), tests `w10-generate*` |
| **workflows** (product designer) | after core | `lib/pipeline/customWorkflow.ts`, `pages/api/workflows/*`, Blueprint types/store (`lib/pipeline/blueprint*`, `stores/blueprint*` if any), `components/workshop/WorkflowPicker.tsx`, `WorkflowMenu.tsx` labels, `BlueprintShelf.tsx` labels, `components/workshop/flow/GroupToolbar.tsx` (Save as workflow), `lib/pipeline/wheelSlices.ts` (My workflows), starters, tests `w10-workflows*` |
Then: judges (3 user agents re-walk their job + 1 critic), fixes, push.
