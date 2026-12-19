# R19 NODE AUDIT — every addable node vs the R15–R18 node language (NA-1..NA-3)

Baseline 360eed5 · read-only audit (code + one free browser walk on :3010, own headless Chrome, every paid route faked + counted,
sandbox projects deleted, :3002 and the user's drafts untouched). Evidence: `artifacts/r19-cut-and-nodes/shots/audit/<type>.png`
(card + Params panel at 1440×900, zoom 100 %), `measurements.json` (per type: card box, text sizes, subtitle, buttons, prices, ports,
panel sections/run buttons, toolbar text), `money-probes.json` (P1–P8), recipe in `shots/audit/recipe/`.

**Scope.** 61 catalog defs − 8 `legacy` (moodboard-import, script-import, script-gen, model3d-import, image-import, video-import,
audio-import, sequence) = **53 addable types** (`isAddable`, lib/pipeline/nodeDisplay.ts:58). 35 are paid by execution
(`PAID_EXECUTIONS`, lib/pipeline/runQuote.ts:60). Only **Generate** and **Resize** meet the language today; everything else falls in
four classes that share their gaps (same files), so the fixes are per class, not per node.

## 1. Money risks first (NA-3)

| # | Risk | Nodes | Proof | Where |
|---|---|---|---|---|
| **M1** | **Card Run spends with no confirm and re-pays.** A paid generic card's footer Run calls `runNode` directly whenever its price ≤ the project limit (lowest Generate `confirmAbove`, $1 even with no Generate). A done card still reads **Run** and pays again; the toolbar meanwhile says "Run again … (confirm)". | 19 generic paid (moodboard-gen, logline-gen, dialogue-polish, prompt-craft, script-breakdown, location-plate-gen, prop-design, shotlist-gen, storyboard-frame, sketch-gen, keyframe-gen, image-edit, image-to-video, motion-direction, music-gen, sfx-gen, montage-notes, subtitle-gen, thumbnail-gen) + AI-writing Prompt | P1: Logline card Run ×2 → **2 paid calls, 0 confirms**, toolbar `Run again` (state `again`). P5: Key Visual → 1 paid, 0 confirm. P8: Storyboard 6×4K = **≈ $0.91 on one card click** | flow/CardRunButton.tsx:62 (quickRun), :112-117 (runNode); runQuote.ts:278 (projectLimit) |
| **M2** | **Inspector Run buttons bypass the toolbar** (no quote, no `approvedUsd`, no Run-again confirm, `priceGrewRefusal` inert because `RUN_APPROVALS` is only set by runAll). | generic paid: footer "Generate / Regenerate (stacks a new alternative)" — no price at all; NB3 family: "Run <title> · ≈ $x"; Camera Angle "Generate N angles · ≈ $x"; Light Room "Relight · ≈ $x" (×2 buttons, quick + rig); Dialogue "Run" | P2: Regenerate → 1 paid, 0 confirm. P3: Upscale panel Run ×2 → 2 paid, 0 confirm. P4: Camera → 1 paid, 0 confirm | NodeInspector.tsx:936-946; nodePanels/Nb3NodePanels.tsx:321-331; CameraAnglePanel.tsx:253-258; LightRoomPanel.tsx:139-154 (confirms only a matrix above the limit); EditNodePanels.tsx:63-75; voice/DialoguePanel.tsx:57 (confirms only above the card's own limit); stores/pipelineStore.ts:466-473, 2338 |
| **M3** | **Panel price under-quotes batches.** NB3 panel estimate ignores the store's per-picture batch loop (`outputAll` source): panel "≈ $0.07 · 1 call", button "Run Restyle · ≈ $0.07", **3 calls sent**. Toolbar is honest (≈ $0.20). | 12 NB3 edit types (+ any BATCHED execution run from a panel) | P6: 3 pictures, outputAll → panel $0.07, toolbar $0.20, **3 paid calls, 0 confirm** | Nb3NodePanels.tsx:318 vs runQuote.ts:154-163 (batchFactor) + pipelineStore.ts:2352-2377 |
| M4 | No made ledger outside Generate/Resize: freshness is one card stamp (`runKey`/`ranKey`), so a folder batch re-run, a Stop/resume or one changed picture re-pays every picture; versions are not per-item keyed. | NB3 ×12, generic paid ×19, Sheet, Dialogue | code read | pipelineStore.ts:2311-2329; runQuote.ts:103-151 |
| M5 | Toolbar price honest-ish but not exact: generic cards priced as NB2 1K with a fixed 800-char prompt (`runUsd(call, 800, pics)`), whatever the real prompt / model fallback; NB3 cards priced with `hasPicture: true`, so an Upscale with **no picture wired** shows "Run selection · 1 card ≈ $0.05" instead of blocked (no spend: the runner refuses, but the toolbar lies). | generic paid, NB3 ×12 | measurements: upscale/nb3-* toolbar priced with nothing wired; Generate/Dialogue show "Nothing can run …" | runQuote.ts:182-195 (187), 207-213 |
| M6 | **Seed is fake** on 10 generic picture cards (field + lock shown, value never sent — the route has no `seed`). R16 DIG-01 / R17 do-not-add list. | moodboard-gen, character-sheet-gen (runners/characterSheet.ts:249-256, label only), location-plate-gen, prop-design, storyboard-frame, sketch-gen, keyframe-gen, image-edit, image-to-video, thumbnail-gen | `seed` absent from pages/api/pipeline/generate.ts; runner computes it only for the version label | catalog.ts:229-230 (seedParam); pipelineStore.ts:2702-2714 |
| M7 | Save preflight: only Generate, Sheet (characterSheet.ts:235) and Resize save to user folders and check first. NB3 (library `nb3-*`) and generic cards (data URL in the draft → ingested `imp-*`) have no folder, so no preflight is needed — but they also have **no file name/Output** (NA-2 gap, not money). | — | code read | runners/characterSheet.ts:235; lib/nb3/server.ts |

Safe today: Generate (`approveGenerateRun`, item ledger, preflight), Resize (resizeQuote = runner, ledger, preflight, cardRun:false),
Character Sheet (cardRun:false, no panel run, priced by `sheetPlan`), Character (free), toolbar runAll (approval per card,
price-grew guard, Run again confirm). Light Room matrix + Dialogue above-limit confirms exist but only above a limit.

## 2. Node × checklist

Card (NA-1): **S** sentence face (words open fields) · **Sub** facts subtitle (not the catalog tagline) · **$** no price on card ·
**R** no card Run on a paid card (and no fake Run on a free one) · **M** model chip · **F** fold icon · **P** fit/whole picture ·
**V** results strip · **E** plain failure sentence · **11** smallest card text ≥ 11 px. Panel (NA-2): **O** made → inputs → settings →
output → results · **K** folds remembered per type · **D** no duplicate run button · **B** shared Output block. Money (NA-3):
**Q** honest toolbar price · **L** per-item made ledger · **Sv** save preflight · **A** approval covers every spending click.
✓ pass · ✗ gap · ~ partial · – n/a. Columns "card $ seen" / "min px" / "panel run buttons" are measured (measurements.json).
Ports/colours/hollow-filled pass for every type (shared `PORT_COLORS`/typeFamily; measured hollow rgb(16,16,30) unwired) and the
fold icon is present on all 53, so those are not repeated as gaps.

| Node (type) | class | S | Sub | $ | R | M | F | P | V | E | 11 | O | K | D | B | Q | L | Sv | A | card $ seen | min px | panel run buttons |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Generate (`generate`) | reference | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | 11 | — |
| Resize (`image-expand`) | reference | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | 11 | — |
| Character (`character-profile`) | own face | ~ | ✓ | ✓ | ✓ | – | ✓ | ~ | ✗ | ✓ | ✗ | ~ | ~ | ✓ | – | ✓ | – | – | – | — | 9.6 | — |
| Character Sheet (`character-sheet-gen`) | own face | ✗ | ✓ | ✓ | ✓ | ~ | ✓ | ✗ | ✗ | ✓ | ✗ | ✓ | ~ | ✓ | ~ | ✓ | ✗ | ✓ | ✓ | — | 9.92 | — |
| Import (`import`) | own face | ~ | ~ | ✓ | ✓ | – | ✓ | ✓ | ~ | – | ✗ | ~ | ✗ | ✓ | – | ✓ | – | – | – | — | 9.92 | — |
| Prompt (`prompt`) | own face | ✓ | – | ✓ | ~ | ✗ | ✓ | – | – | ~ | ✗ | ~ | ✗ | ✓ | – | ✓ | ✗ | – | ✗ | — | 9.28 | — |
| Sketch (`sketch`) | own face | ~ | ✗ | ✓ | ✓ | – | ✓ | ✗ | ~ | – | ✗ | ~ | ✗ | ✓ | – | ✓ | – | – | – | — | 9.92 | — |
| Annotate (`annotate`) | own face | ~ | ✗ | ✓ | ✓ | – | ✓ | ✗ | ~ | – | ✗ | ~ | ✗ | ✓ | – | ✓ | – | – | – | — | 9.92 | — |
| Dialogue / VO (`dialogue-tts`) | own face | ~ | ✗ | ~ | ✗ | ✗ | ✓ | – | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | – | ~ | — | 9.92 | Run · free (this Mac) |
| Film (`film`) | own face | ✓ | ✗ | ✓ | ✓ | – | ✓ | – | – | – | ✓ | ~ | ✗ | ✗ | – | ✓ | – | – | – | — | 11 | Apply |
| Edit a part (`nb3-edit`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Edit a part |
| Light Room (`light-room`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ~ | ≈$0.09 | 9.92 | — |
| Camera Angle (`camera-angle`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.09 | 9.92 | Generate 1 angle · ≈ $0.09 |
| Color Grade (`color-grade`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Color Grade |
| Upscale & enhance (`upscale`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.05 | 9.92 | Run Upscale & enhance |
| Cut out & background (`nb3-cutout`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Cut out & background |
| Depth & focus (`nb3-depth`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.09 | 9.92 | Run Depth & focus |
| Time & weather (`edit-time-weather`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Time & weather |
| Character & expression (`edit-character`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Character & expression |
| Restyle (`edit-restyle`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Restyle |
| Split Layers (`nb3-layers`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.24 | 9.92 | Run Split Layers |
| Layered SVG (`nb3-svg`) | NB3 edit | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Run Layered SVG |
| Generate Moodboard (`moodboard-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Logline & Premise (`logline-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Polish Dialogue (`dialogue-polish`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Prompt Lab (AI) (`prompt-craft`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Scene Breakdown (`script-breakdown`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Location Plates (`location-plate-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Prop Design (`prop-design`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Shot List (`shotlist-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Storyboard Frames (`storyboard-frame`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| AI rough sketch (`sketch-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Key Visual (`keyframe-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| AI Edit (`image-edit`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Animate Image (`image-to-video`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Motion Direction (`motion-direction`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Music (`music-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| SFX & Ambience (`sfx-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Edit Notes (`montage-notes`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Subtitles (`subtitle-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.0024 | 9.92 | Generate |
| Thumbnail (`thumbnail-gen`) | generic paid | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ~ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✗ | – | ✗ | ≈$0.07 | 9.92 | Generate |
| Palette (`palette-extract`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Style DNA (`style-dna`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Location (`location-profile`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Animatic (`animatic`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Interpolate (`frame-interpolate`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Stabilize (`stabilize`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Mix (`audio-mix`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Caption Style (`caption-style`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Titles & Overlays (`overlay-text`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Format Profile (`format-profile`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Transcode (`transcode`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |
| Publish (`publish`) | generic free | ✗ | ✗ | ✓ | ✗ | – | ✓ | – | – | ✗ | ✗ | ✗ | ✗ | ✗ | – | ✓ | – | – | – | — | 9.92 | Apply |

Class file:line (why each ✗):
- **NB3 edit ×12** — card = generic branch: catalog tagline subtitle (PipelineNodeCard.tsx:1323, 1526-1530), footer "Run" that only opens
  the panel + "● Nano Banana 3 · ≈ $0.07" (CardRunButton.tsx:98, 104-107, 140-145), `VersionScrubber` not the strip (:1579), raw
  `friendlyNodeError` text (:1589-1590), not in `WHOLE_PICTURE_TYPES` (:108), 9.92 px footer text. Panel = fields → estimate → Run
  (Nb3NodePanels.tsx:294-331), "Prompt sent to Banana 3" folded at the bottom (:310-315), no sections/folds, no Output/Results.
  Light Room registers twice on purpose (EditNodePanels.tsx:84 wraps LightRoomPanel → **two** Relight buttons).
- **Generic paid ×19** — same card branch; subtitle jargon "banana2 …" (catalog.ts:307, 583, 608, 673, 760, 791, 899, 1074, 1196);
  panel = generic form in catalog section order (Concept/Style/**Generation** last, no "what will be sent", no Inputs, no Output)
  + footer Generate/Regenerate (NodeInspector.tsx:936-946); runs through the store's built-in branch (pipelineStore.ts:2645-2731).
  Honesty: Animate Image (`image-to-video`) calls an **image edit** and returns a still on a `video` port; Music / SFX return a text
  brief on an `audio` port.
- **Generic free ×12** (palette-extract, style-dna, location-profile, animatic, frame-interpolate, stabilize, audio-mix, caption-style,
  overlay-text, format-profile, transcode, publish) — card "Run" + panel "Apply" only write a "<title> spec/plan" text version
  (pipelineStore.ts:2531-2551); 4 are "plan only — no video processed". Run on a card that does nothing real = noise (NA-1).
- **Own faces** — Import/Sketch/Annotate keep the catalog subtitle and 9.92 px text; Film registers `ownsRun:false`
  (FilmPanel.tsx:207) so the inspector adds a no-op **Apply** (NodeInspector.tsx:936); Dialogue card shows "Run" that opens the
  panel and the panel spends below its limit without confirm; Character Sheet has no face ("Not generated yet"), model only in the
  subtitle, its own Save-to block; Character is 9.6 px; Prompt's AI writing spends from the card (CardRunButton.tsx:62).
- **Panels**: only Generate and Resize use `usePanelSections(type)` (GeneratePanel.tsx:156-160, ResizePanel.tsx:181) and both
  **copy** the Output block (GeneratePanel.tsx:601-645 vs ResizePanel.tsx:469-513) and their own `Section` — nothing shared yet.

## 3. Ranked fix list (value / cost / risk)

| Rank | Fix | Value | Cost | Risk | Nodes |
|---|---|---|---|---|---|
| 1 | **One spender.** Every paid card `cardRun:false` (registry default for paid executions) and every panel/inspector Run button removed or turned into "Run this card" → the toolbar's `runScope({ only:[id] })` (quote + Run-again confirm + `approvedUsd`). | closes M1, M2, M3 (41 types) | S–M | low (R17/R18 did it for 3 types; w10-safety source gate reads RunTargetButton only) | all paid |
| 2 | **Store backstop**: `runNode` outer call on a paid non-Generate card with no `RUN_APPROVALS` entry refuses when `ranUnchanged` or price > limit (same rule as the Generate runner) — no future button can re-pay. | M1/M2 forever | S | low–med (tests that call runNode directly must approve) | all paid |
| 3 | Remove the fake Seed field (keep stored values so fingerprints don't move) + honest titles for Animate Image / Music / SFX ("…brief", text port) or hide them. | M6, honesty | S | low (fingerprint hashes stored params, not the def) | 10 + 3 |
| 4 | Toolbar blockers for NB3 with no picture (pass real `hasPicture`), and generic price from the real prompt length. | M5 | S | low | 12 + 19 |
| 5 | **Shared sentence face** for NB3 edit cards: verb sentence from the mode ("‹Restyle› to ‹watercolor› at ‹2K›"), facts subtitle, `ModelChip` (read-only NB3), results strip, failure line, whole picture, 11 px. | NA-1 on the 12 picture tools the Cut node sits beside | M | med (perf gate 40 ms/key) | 12 |
| 6 | **Shared panel kit**: extract `PanelSection` + `OutputBlock` + "What will be made" from Generate/Resize; NB3 panel re-ordered into it (prompt sent first, Run removed). Cut node consumes the same kit. | NA-2, Cut reuse | M | low | 12 + Cut |
| 7 | Per-item made ledger for NB3 batches (Resize pattern: item key = picture identity + sent params). | M4 | M–L | med (key shape forever) | 12 |
| 8 | Free/plan generic cards: no card Run/Apply (`cardRuns` false for manual/compose/local without a runner), "Plan only" chip; generic paid cards get the facts subtitle + no price (falls out of 1). | NA-1 noise | S | low | 12 + 19 |
| 9 | Generic paid sentence faces / panel kit for the story, audio and delivery families. | NA-1/2 | L | med | 19 |
| 10 | Text ≥ 11 px on generic/own-face cards (footer, empty state, Import/Sketch/Annotate/Character). | legibility | S | low | 50 |

## 4. Lanes (by shared files) and helpers to extract once

| Lane | Fixes | Files (one owner each) | Shared helper it publishes |
|---|---|---|---|
| **SPEND** | 1, 2, 4 | flow/CardRunButton.tsx · NodeInspector.tsx (footer) · nodePanels/registry.tsx (paid default `cardRun:false`) · stores/pipelineStore.ts (runNode backstop) · lib/pipeline/runQuote.ts · flow/RunTargetButton.tsx (`runCardFromPanel`) | `runThisCard(id)` = toolbar quote + confirm, the only panel→run path |
| **EDIT-FACE** | 5, 10 | NEW nodePanels/SentenceFace.tsx (+css) · PipelineNodeCard.tsx (generic branch, WHOLE_PICTURE_TYPES) · nodePanels/EditNodePanels.tsx (Card registrations) · lib/nb3/editModes.ts (sentence words per mode) | `SentenceFace({ words, model, facts })` + generalised `VersionStrip`, `useFailure` |
| **PANEL-KIT** | 6 | NEW nodePanels/panelKit.tsx (`PanelSection`, `OutputBlock`, `WhatWillBeMade`) · GeneratePanel.tsx · ResizePanel.tsx (switch to the kit, no behaviour change) · Nb3NodePanels.tsx · LightRoomPanel.tsx · CameraAnglePanel.tsx | `PanelSection`, `OutputBlock`, `usePanelSections` |
| **LEDGER** | 7 | lib/pipeline/runners/nb3.ts · runQuote.ts (NB3 branch) · lib/nb3/nodeOps.ts | `madeKeys/withMade` reused from generate.ts (move to lib/pipeline/madeLedger.ts) |
| **CATALOG** | 3, 8 | lib/pipeline/catalog.ts (seedParam, titles, subtitles) · runQuote.ts `cardRuns` | — |

Order: SPEND first (parent owns pipelineStore/registry/catalog as in R17/R18); PANEL-KIT before EDIT-FACE/Cut use it; LEDGER after SPEND.

## 5. Minimum R19 set

1. **SPEND 1 + 2** — no card or panel spends outside the toolbar quote/confirm; runNode refuses an unapproved re-pay (proof: P1–P6
   re-run → 0 paid calls without a confirm; P6 batch priced 3 × at the click).
2. **CATALOG 3** — fake Seed gone; Animate Image / Music / SFX say what they make.
3. **PANEL-KIT 6** — `PanelSection` + `OutputBlock` + "What will be made" extracted (Generate/Resize unchanged, then the Cut node and
   the NB3 panels use it).
4. **EDIT-FACE 5** for the 12 NB3 edit tools (the picture-processing steps the Cut node chains with) — sentence, facts, model chip,
   strip, failure line, no price/Run.
Deferred: per-item NB3 ledger (7), story/audio/delivery generic faces (9); with SPEND in place they are UI gaps, not money risks.
