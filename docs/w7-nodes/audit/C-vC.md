# W7 Wave C — verifier vC (DP + critic) · commit 316f23c

Browser: own headless Chrome for Testing 145 (:9343, `--headless=new --disable-gpu-vsync --disable-frame-rate-limit`), 1440×900, DPR 1,
driven by `artifacts/w7-nodes/C/vC-probes/cdp.ts` (probes p01…p22 beside it). App http://localhost:3010.
Project **"W7C vC sandbox"** (`proj-4167f5a6-7366-4b0d-9c8d-00f727cebf79`), created through Home › New Project.
Picture: `Portrait_Louis_Robert_Pelletier.webp` (156×210) imported through the real Import path (inspector "Pictures…" → file input →
chooser "Import 1 picture" → `POST /api/import/picture`).
Paid routes: `vC-probes/mock.js` wraps `window.fetch`; `/api/nb3/run|pipeline/generate|expand/run` return a fixture
(`gen_detailed-character-portrait-po_2026-07-01T12-45-13.png`, 1080×1920) only while `__mockOn`, and get a 503 otherwise.
Result: 3 mocked calls in total, **0 blocked, 0 real calls**. Nodes were added with the Add-node menu (search "light room" / "camera").
Drags use JS PointerEvents, as the lane walks do. No source code was edited.

## Verdict table

| Item | PASS/FAIL | Evidence | Defect file:line |
|---|---|---|---|
| **U8 Light Room** | | | |
| Drag a light from the palette onto the picture | PASS | Key dropped at (0.30, 0.35): stored x 0.300 / y 0.350. Fill dropped at (0.75, 0.40): stored 0.750 / 0.400. Palette has 12 types. vC-06 | — |
| Move a light | PASS | Key disc dragged (⌥, no snap) from (0.30, 0.35) to (0.20, 0.25): stored 0.200 / 0.250 | — |
| Edit colour and power | PASS | Stage props: Power slider 8 → `power: 8`. Colour → Hex, `#FF8800` typed → `{mode:'hex', hex:'#FF8800'}`. The disc turns orange and the preview turns warm. vC-06 | — |
| Delete a light | PASS | Fill selected ("Selected: 2 · Fill"), Delete → lights `[key]`. The node is still there. | — |
| Undo | PASS | ⌘Z inside the stage → `[key, fill]`; fill back at (0.75, 0.40), power 3 | — |
| Esc closes the stage | PASS | `[data-light-stage]` is gone after Escape | — |
| Rig preset | PASS | 10 rigs listed. Rembrandt → key@0.12,0.15 p8 + fill@0.60,0.50 p2. vC-08 | — |
| Free preview (Preview / Light Plan / Original) | PASS | Both views render (vC-06 warm preview, vC-07 numbered plan with aim arrows and spread rings). 0 calls to `/api/nb3/run` while the stage was in use. | — |
| Button shows cost | PASS | Relight is disabled with "Add at least one light" when there are 0 lights. With 2 lights: "Relight · ≈ $0.09" (title "1 Banana 3 call · 2 lights") | (see N1: the card's Run shows no cost) |
| Reload keeps the rig | PASS | Page reloaded on the project URL → `key@0.12,0.15 p8 4300K, fill@0.60,0.50 p2 5600K`. The version and the wire are kept too. | — |
| Mocked Relight → version with `meta.from` | PASS | 1 POST, `op.kind=edit`, size 2K, refs `[["light plan","data:image/png…"]]`. Version "Relight · 2 lights" has `meta.from=[{nodeId: Import, variantId: Import v1, port:'image'}]` and `meta.lights` = 2. Status done. vC-09 | — |
| **U9 Camera Angle** | | | |
| Presets | PASS | Clicking Low and then Profile R gives 3 angles ("¾ R" default + Low y0/p−30 + Profile R y90). Count 3/8. 15 chips. vC-13 | (N3: the default angle is not stored until the first edit) |
| Orbit drag | PASS | Dot 3 dragged around the ring from yaw 90 to the left side → `yaw −90` (aria "90 degrees left"). ArrowRight → −85. vC-14 | N2 (the label stays "Profile R") |
| Numeric yaw | PASS | Angle 2 selected, "Yaw (degrees, + right)" field set to 135 + Enter → `Low:y135` | — |
| Turnaround, 8 angles | PASS | 8/8, yaws `[0,45,90,135,180,−135,−90,−45]`, labels Front…Front ¾ L. 14 append chips are disabled; Turnaround stays enabled. vC-15 | N4 (angle #1 is a paid re-shoot of the original) |
| Cost label | PASS | "Generate 3 angles · ≈ $0.26", "Generate 8 angles · ≈ $0.74", "Generate 2 angles · ≈ $0.17" + breakdown "2 × 2K image + high thinking · reference pictures per call 0/1" | — |
| Mocked chained run of 2 angles → 2 versions | PASS | Panel Generate (consistency `chain`): 2 POSTs run one after the other (the 2nd starts 998 ms after the 1st, mock delay 600 ms). Refs `[]` then `["angle 1: Front"]`. Stop button shown during the run: "0/2 angles — stop after this one". Result: 2 versions, "#1 Front · 0° · 50mm" (from IMP:image) and "#2 Front ¾ R · 45° R · 50mm" (from IMP:image + SELF:angle), `meta.camera` set, status done. vC-16 | — |
| **U3 Linked assets (Import → Light Room)** | | | |
| Import shows "Used by" | PASS | Import › Info: "MADE FROM (0) / USED BY (1)", row "Light Room · v1 · Relight · 2 lights · uses v1 · Portrait…webp · into image". With all nodes wired: USED BY (9), listing LR v1, Camera v2, the 6 NB3 nodes and a 2nd LR. vC-10, vC-19 | — |
| Result shows "Made from" | PASS | Light Room › Info: "MADE FROM (1)", row "Import Image · v1 · Portrait_Louis_Robert_Pelletier.webp · → image". Camera › Info: MADE FROM (1) + "IN THIS NODE · Version of v1". vC-11 | — |
| Rows clickable both ways | PASS | Clicking the Made-from row selects the Import node. Clicking the Used-by row (`data-lineage-node` = LR) selects Light Room; the LR card lands clear of the inspector (card right edge 1106 < inspector left edge 1122). vC-12 | — |
| **Inspector layout (D11)** | | | |
| Info tab and ⋯ fully visible | PASS | On every new type (light-room, camera-angle, nb3-edit/layers/cutout/svg/depth, upscale, image-import): tablist `scrollWidth 277 = clientWidth 277`, every tab inside it (Info at x 1345–1377), ⋯ "Node options" at x 1408–1427 inside the panel (1122–1434). vC-05, vC-17 | — |
| Only ONE run button (no generic footer) | PASS | Params tab, buttons that run the node: light-room → only "Relight · ≈ $0.09"; camera-angle → only "Generate 2 angles · ≈ $0.17"; nb3-* / upscale → exactly one "Run <op> [· ≈ $]" each. Control: image-edit still has its generic "Generate" footer. `ownsRun` is wired at NodeInspector.tsx:945 | (N1: the canvas card still has a second, cost-less "Run") |

**Score: 22 / 22 PASS.** U8, U9, U3 and the D11 layout items all PASS. The defects below are new findings, none of which blocks an item.

## NEW defects (critic)

| # | Severity | Defect | Where |
|---|---|---|---|
| N1 | **Medium** | The canvas card keeps its own **"Run"** button (title "Run on Nano Banana 3 (your Google key)"). On Light Room, Camera Angle and the NB3 nodes it is a second run entry point with a different name and **no cost**: one click on a Camera card with Turnaround spends ≈ $0.74 without showing it. On a Light Room with 0 lights it stays enabled; clicking it (mocked) sets the node to **error "Add at least one light"**. The runner guard held: 0 calls were made. vC-18 | components/workshop/PipelineNodeCard.tsx:766-770 (no `ownsRun`/cost check, unlike NodeInspector.tsx:945) |
| N2 | Low | A hand-edited preset angle keeps its preset name. After the orbit drag the row reads "#3 Profile R · 85° L" and aria reads "Profile R, 90 degrees left". That text then reaches the version label and the prompt's angle name. | lib/camera/shots.ts:203 (intentional comment, but the name now contradicts the numbers) |
| N3 | Low | New Camera Angle: `params.angles` is empty but the panel shows "1/8" and "Generate 1 angle" (default ¾ R from `readShots`). The first preset click stores default + preset (2 angles, not 1), which surprises the user. | lib/camera/shots.ts:163 |
| N4 | Low (cost) | The Turnaround's angle #1 is "Front, yaw 0" = "Camera position: the same as Image 1". That is a paid call (≈ $0.09) that re-creates the original; the original already exists. | lib/camera/shots.ts:88-111 |
| N5 | Cosmetic | The Info tab empty state says "run Generate" on nodes whose button is Relight or Run <op>. | components/workshop/NodeInspector.tsx:779 |
| N6 | Cosmetic | The orbit's "back" axis label sits under dot 5 after Turnaround ("ack" shows). vC-15 | components/workshop/camera/OrbitControl.tsx:70 |
| N7 | Info | Turnaround and rig presets replace the current list without asking. Undo is available for lights (tested); it was not tested for the camera angles. | lib/camera/shots.ts:110, components/workshop/lightroom/useRigActions.ts |

## Reproduce
```
"/Users/macmax/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" --headless=new --disable-gpu --disable-gpu-vsync --disable-frame-rate-limit --remote-debugging-port=9343 --user-data-dir=<scratch>/prof --no-first-run --window-size=1440,900 about:blank &
cd artifacts/w7-nodes/C/vC-probes && deno run -A cdp.ts p01.js http://localhost:3010/home   # then mock.js, h.js, p02 … p22 in order (SHOT=<png> for screenshots)
```
Cleanup done: Chrome killed. The imported copy `public/generated/imp-8e9df291…-Portrait_Louis_Robert_Pelletier.webp` and its `.owner.json` were removed, so the sandbox's Import card now points at a missing file.
