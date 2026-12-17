# R15 — Character → Character Sheet workflow, Run pipeline, cards, inspector (draft for the analysis swarm)

Baseline: commit c92bc61 (R14 Character Bible, local, not pushed). Dev server for agents: http://localhost:3010 (NEXT_DIST_DIR=.next-r14).
The user's own server is :3002 (never touch it).

## The user's scene (2026-12-17)
Import (`Portrait_Louis_Robert_Pelletier_expanded_158x210_4`) → Character ("New character", 1 ref, 35 years old) → Character Sheet
("banana2 turnaround & expressions", done, card says "Nano Banana 3 (fallback — the card asks for Nano Banana 2) · ≈ $0.07");
Style DNA ("photorealistic, Archival Photo HD") inside the group "NEW CHARACTER — ASSET GRAPH". 4 nodes · 3 links. Run pipeline reads
"Everything is up to date … 1 up to date (skipped)" and is aria-disabled.

## The ask, decoded (voice-transcribed; DOM pointers in brackets were the user's)
- **RP-1 Run pipeline runs the whole canvas by default** [toolbar `[data-run-pipeline]`]: without selecting anything it can run every card on
  the canvas. It first checks compatibility (what can run, what is blocked and why) and says how many cards are concerned. Today an
  up-to-date canvas disables the button ("Everything is up to date"), so the user cannot re-run without editing something.
- **RP-2 Run button states + width**: the toolbar button shows by its style whether it can run (ready / nothing to run / blocked / running /
  needs confirm); its width hugs its text (today 224 px fixed).
- **CR-1 No Run button on Character and Character Sheet cards** [card footer `CardRunButton`]: the toolbar Run (selection or pipeline) already
  does it and already shows model + price. Remove the card Run button and the "≈ $0.07" price from these cards.
- **CS-1 Character Sheet card**: the model name ("Nano Banana 3 (fallback)") replaces the subtitle ("banana2 turnaround & expressions");
  the versions badge (`variantBadge` "1") moves INTO the picture preview to save space and read better.
- **PT-1 Ports**: optional/extra input ports collapse; hovering the card unrolls them; by default show as many as fit (decode: wired ports +
  the most useful, with a "+N" that unrolls on hover). [Character card: Script, Pictures, Voice samples.]
- **CH-1 Character card face fills the card** [`[data-bible-card]` 161×61 inside a 173×119 card]: expand into its parent for readability; the
  versions badge moves inside the face.
- **CH-2 Inspector sections**: dynamic, interactive titles that expand/collapse their options (Identity, Body and scale, Age, Looks, References,
  Voice, Style lock, Boards, Story notes).
- **CH-3 Full real prompt**: show the full prompt compiled from all the options, with tags (chips) the user can click to expand that part in
  the prompt space (same chip language as R12 Prompt @tags).
- **CH-4 BUG — Expand shows the old W10 panel** [card expand → inspector shows "SENT TO GENERATE · Name · Who · Look · Wearing · Prompt
  line · PICTURES 0 refs"]: that is `components/workshop/nodePanels/CharacterPanel.tsx` (W10), which also renders the old card face
  (`AuthoringPanels_charFace`), and it does not show the connected Import. Hypothesis to verify: CharacterPanel.tsx still calls
  `registerNodePanel('character-profile', …)` and is re-evaluated (HMR / import from BibleCardFace.tsx and PromptPanel.tsx), so whichever
  registers last wins. Only ONE Character panel may exist.
- **CH-5 Click the picture to add pictures**: clicking the Character's avatar/hero area creates a connected Import node (like the inspector's
  "Pictures… or drop picture files here"), wired into `refs`.
- **CH-6 Character list + names**: characters created are listed somewhere with an editable name; a name generator gives each new character
  a distinct default name (no two "New character"). The Character node centralises the info + assets of a character, its evolutions and
  variations.
- **SH-1 Character Sheet inspector**: improve the node and its options (Params / Edit / Layers / Info tabs — clean and rationalise).
- **SH-2 Edit tab → node makers**: the 12 Edit tools mostly duplicate existing nodes; keep them as buttons that CREATE the node and its wire
  (no inline run from the tab).
- **SH-3 Save as**: the Character Sheet cannot save under a new name or folder — give it the Generate "Save to" (name template + folder,
  lib/files/saveOutput.ts + /api/pipeline/save-output).
- **PROC**: review previous days' changes, GitHub pushes, the .md files, the product philosophy, and the ideas/tests of all expert agents;
  screenshot + blind analysis + informed analysis so that deductions and interactions work for every profile.

## Standing user rules (from LEDGER / memory)
Mouse-only tests at 1440×900 (and 1280×720); click paths not URLs; hates raw ids in fields, Run buttons that lie, dead buttons, internal
jargon; keeps the workshop look (`.tbtn`, gradient `.runBtn`, opaque menus); vocabulary in MD before code; screenshots + multi-agent
review; tests for success and failure; README/Design/docs updated; push only on their word.
