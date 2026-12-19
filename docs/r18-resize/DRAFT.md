# R18 — the Resize node (decoded ask, 2026-12-19)

User scene (real project, READ-ONLY): Generate → Resize (`image-expand`, title "Resize", id c195e7bd…). Resize ran on "Nano Banana Pro
(fallback — the card asks for Nano Banana 2)", saved `~/Library/CloudStorage/OneDrive-Personnel/LouisRobertPelletier/AI-Generated/
Louis-Robert-Car-Paris.png` (2048 × 1152, 2K 16:9, source 1344 × 756 shrunk to 90 %). The file exists in OneDrive but the card preview
(`/api/pipeline/save-output?file=…`) shows nothing.
Process as R15–R17: decode → swarm (map, ideas, evidence) → SPEC → lanes → blind + informed judges → fix → walk. Standing rules apply
(mouse-only 1440×900 + 1280×720, one labelled undo step per action, no spend without price + toolbar confirm, never re-pay silently,
user's real drafts and files read-only, no live paid call without the user's yes, push only on the user's word).

## Decoded items
- **RS-1 The result shows.** The card preview (and the panel's placement stage, `ExpandFields_clip`, empty too) show the saved result, wherever
  it was saved (OneDrive / any allowed folder). Likely cause: R16 SEC-05 preview serves only files listed in `.ars-data/saved-outputs.jsonl`,
  and the expand route writes its file without recording it. Fix the cause; keep the R16 safety (owner-only, real path, picture bytes).
- **RS-2 The facts replace the subtitle.** "2048 × 1152 px (2K, 16:9) · your picture 1344 × 756 → shrunk to 90 % · model frame 16:9 · 2K"
  (or a short form of it) replaces "Reframe, extend and set output size · saves a new version" on the card.
- **RS-3 No price, no card Run.** The card's "≈ $0.10" and its Run button go (toolbar runs and prices — as Generate R16/R17).
- **RS-4 Model + versions move up.** The model ("Nano Banana Pro (fallback)") becomes the same model chip as Generate (R17: menu, served
  first, per-model memory), placed at the top with the versions badge; no "fallback — the card asks for…" contradiction.
- **RS-5 Resize does more than extend.** One node, three ways to change a picture's frame: **Extend** (outpaint to a larger/other format),
  **Fit** (reduce/crop to another format without inventing pixels), **Zoom** (crop in on a chosen part — focus area), plus plain scale.
  Free crops cost nothing (no model call) — only Extend uses a model.
- **RS-6 No "Expand & save" button** in the inspector (toolbar runs).
- **RS-7 "Last saved: …" moves to the Versions tab.**
- **RS-8 Save section** aligned with Generate's Output (Project folder / same folder / sub-folder / another folder; name; format), fewer and
  clearer choices.
- **RS-9 Expand possibilities, stay simple and fast** (swarm to propose): e.g. several formats from one picture at once (16:9 + 9:16 + 1:1),
  subject-aware crop, safe areas for social formats, previews before paying, batch over an Import of N pictures.

## Questions for the swarm (answer in CARTO/IDEAS, decided in SPEC)
Which Google models can extend (outpaint) and at what sizes/ratios (GOOGLE-OPTIONS R17)? Does Fit/Zoom need a model at all? How do Resize
modes map to the existing `image-expand` params and runners (lib/expand/**, pages/api/expand/**, components/workshop/expand/**)?
