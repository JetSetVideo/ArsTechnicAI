# W7 — Nodes & right panels: expert swarm (frozen brief)

Repo: `~/Desktop/ArsTechnicAI` (Next 14 + Deno). Read `~/.hermes/skills/software-development/arstechnicai/SKILL.md` first.
Dev server for agents: **http://localhost:3010** (read/drive only). **Never touch :3002** (the user's server). Never run
`next build`, `npm install`, a second `next dev`, `git commit/stash/checkout/reset/add -A`.
Host quirks: macOS has **no `timeout`** command; zsh aborts a `&&` chain on an unmatched glob; the terminal rejects `&`.

## 0. Measured facts (parent, 2026-12-08)
- HEAD `07a3280`; vitest 58 files / 982 tests green; `tsc` baseline **492** errors (ratchet: never raise).
- Expand on the user's portrait (`public/generated/imp-9692c39d2841cc76-Portrait_Louis_Robert_Pelletier.webp`, **156×210**)
  produced `Portrait_Louis_Robert_Pelletier_expanded_158x210.png`: output stayed **158×210**, the face was shrunk into the
  top third, the rest is a mottled backdrop, **no body**. Causes: output size = source size (no quality/upscale choice);
  the default fill sentence ("continue exactly what the edges suggest … nothing new") asks for background only.
- Character Sheet (`character-sheet-gen`) outputs `image`; Storyboard Frames (`storyboard-frame`) inputs are
  `shotlist | character | location | style` only — `portsCompatible('image','character')` is false (lib/pipeline/catalog.ts:1254).
- "Add layer" appears in `components/workshop/LayerTree.tsx` lines ~780-790 AND ~820 (two buttons, same place).
- Nano Banana 3 ops exist only as an inspector tab (`components/workshop/Nb3Panel.tsx`, `lib/nb3/*`, store `nb3Run`).
- A real Google key is saved in the headless browser profile: **any AI run costs real money**. Agents in the audit
  wave run NO generation; builders verify with mocked fetch only. Parent runs the paid live checks.

## 1. The user's asks, decoded (U-numbers are binding)
| # | Ask | Acceptance |
|---|-----|-----------|
| U1 | Expand → **Resize** node: choose ratio **and** quality (1K/2K/4K/8K output), choose **where to save** and **how to name** the new version | Node titled Resize (Expand kept as an alias for old projects); inspector has ratio, output quality, folder picker/field, file-name template with preview; a 156×210 source can come out at 2K |
| U2 | Two identical "Add layer" buttons in the same place | exactly one "Add layer" control per layer panel |
| U3 | Linked assets: child → parent works, parent → child missing | every derived version (resize/expand/edit/NB3/retouch…) appears under the parent's Linked assets and vice versa, both clickable |
| U4 | Nano Banana 3 options must be **nodes** in Add node **and** the quick wheel | NB3 Edit, Split layers, Cut out, Upscale, Layered SVG, Depth & maps as node types (image in → image/out), listed in both menus |
| U5 | Wheel submenus badly placed | a submenu opens anchored around ITS parent slice (arc/fan next to it), never covering other slices or leaving the viewport |
| U6 | Expanding a head portrait without prompt only adds a backdrop | default "Extend the subject" mode: a cropped person continues (shoulders, torso, clothes) in the same photo style; background-only mode remains an option |
| U7 | Marquee multi-select then drag one node: all selected must move together | dragging any selected node translates every selected node by the same delta, one undo step |
| U8 | **Light Room** node | image in; drag light sources onto the picture (add / move / edit colour-intensity-softness / delete); Apply relights via NB3; new version out |
| U9 | **Camera Angle** node | image in; pick angles (orbit yaw/pitch, distance, lens, presets like low/high/over-shoulder/profile/3-4); generate N angles of the same scene as versions |
| U10 | Can't wire Character Sheet output → Storyboard Frames input | an image (sheet / reference) can be wired into Storyboard Frames (new `refs` image input, multi) and is sent as a reference picture |
| U11 | Agents audit **all nodes and their right panels**: list options, find new ones, find redundancy, screenshot, compare, decide | per-node inventory + findings with screenshots; decisions voted; top findings built |
| U12 | Update the md files, push to GitHub, keys never exposed | docs updated; `git diff --cached` grep for key patterns empty; push |

## 2. Interpretation table (choices made, not asked)
| Word | Reading |
|------|---------|
| "resize node" | Rename Expand Image to **Resize** (canvas ratio + output resolution + fit: extend/crop/fit). Existing `expand-image` type id kept so saved projects still open. |
| "quality of image" | output resolution tier (1K/2K/4K/8K) + format (PNG/JPEG/WebP quality) — not the model choice |
| "where to save" | folder: project library (default) / a local folder (owner only, existing `saveTo` path rules) |
| "light room" | a relighting node (light sources placed on the image), not Adobe Lightroom grading |
| "nodes for NB3 options" | real catalog node types, sharing `lib/nb3` and the `/api/nb3/run` route |

## 3. Waves
- **Wave A — expert audit (read + browser + vision, NO source edits).** Six experts, each a lens, cover every node type and
  every right-panel tab, screenshot what they judge, and talk through boards. Output: inventories, findings, proposals,
  and a vote. → parent writes `DECISIONS.md`.
- **Wave B — build.** Disjoint file ownership per lane (table in `DECISIONS.md`), ring review.
- **Wave C — verify.** Browser walk of every U-item with screenshots + vote; parent runs gates, live paid checks, docs, push.

## 3b. Wave A lanes (each covers its nodes' cards AND their right panel: every tab — Params/Pictures, Retouch,
Banana 3, Layers, Info, options menu)
Node list: `docs/w7-nodes/NODE_INVENTORY.md` (generated, 45 types / 9 stages).
| Lane | Expert | Nodes owned for inventory | Cross-cutting lens + U-items to own |
|------|--------|---------------------------|-------------------------------------|
| photo | Photographer & retoucher | stage `visual` (7) + image nodes of `world` | image quality options, Expand→Resize spec (U1, U6), Retouch/Banana 3 tabs, Layers tab (U2) |
| director | Film director & storyboard artist | `concept`, `script`, `storyboard`, rest of `world` | does a film flow chain end to end; every wire a director wants (U10) |
| ux | Interaction designer | `motion` (5) | Add-node menu, quick wheel + submenus (U5), marquee multi-drag (U7), selection bar, inspector layout, redundant controls (U2) |
| graph | Data/graph engineer | `audio`, `assembly`, `delivery` | full port matrix in code, lineage + Linked assets both ways (U3), save folder + naming (U1), duplicate node types |
| dp | Director of photography (light & camera) | — (designs new nodes) | specs for **Light Room** (U8), **Camera Angle** (U9), **NB3 nodes** (U4); compare with existing Retouch Lighting/Camera ops |
| critic | QA skeptic + accessibility | — | re-checks other lanes' findings with its own screenshots (+1/-1), keyboard/aria, finds what everyone missed |

Each lane ends with `artifacts/w7-nodes/PROPOSALS-<lane>.md`: ranked proposals (P-<lane>-n · U-item or new · files
likely touched · effort S/M/L · evidence) — and in its board `## Votes`, a 1-5 score + one-line reason for the TOP 5
proposals of EVERY other lane (read their PROPOSALS files at the end; re-read until all six exist or ~20 polls of
`sleep 60`).

## 3c. Browser rules (every lane)
- `browser_exec(session='w7-<lane>')` — your own session; spare name `w7-<lane>-b`.
- After `new_tab(url)` call `cdp('Page.bringToFront')`, then wait for content (a blank dark screenshot = hidden tab).
  `cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)`.
- Work ONLY in your own sandbox project: home → "+ New Project" → name it `W7 <lane> sandbox`. Never open or edit other
  projects (they are the user's). Add nodes with the toolbar "Add node" menu / workflows. For a picture, add an
  "Import Image" node and import `public/generated/gen_detailed-character-portrait-*.png` (any `gen_*` file) through
  `Page.setInterceptFileChooserDialog` + `DOM.setFileInputFiles` on `input[data-import-input=files]`.
- NEVER press Run / Generate / Apply / Regenerate on an AI node (real money). Inspect forms, menus, wires only.
- Workshop canvas: CDP mouse events are slow (~1 s each) — drive drags with JS `PointerEvent`s.
- Selectors: cards `[data-node][data-node-id]`; canvas `[class*=WorkshopFlow_canvas]`; inspector tabs are buttons.

## 4. Board protocol (Wave A)
- Folder: `artifacts/w7-nodes/`. Your board: `artifacts/w7-nodes/board-<lane>.md` (only you write it).
- Each finding: `F-<lane>-<n> · node/panel · WHAT · WHERE (file:line or screenshot path) · WHY it matters · PROPOSAL ·
  OBSERVED|INFERRED · severity (blocker/major/minor/idea)`.
- Sections: `## Inventory`, `## Findings`, `## Questions for other lanes` (`@lane`), `## Answers`, `## Votes`.
- Re-read ALL boards after ~15, ~35 and ~60 tool calls; answer what is addressed to you; confirm or refute other lanes'
  findings you can check (`+1 F-x-n (evidence)` / `-1 F-x-n (evidence)`).
- Screenshots: `artifacts/w7-nodes/<lane>/NN-<what>.png` (copy from the harness path with `cp`).
- Write early: first board write within ~10 tool calls, then after every 3-4 findings.
