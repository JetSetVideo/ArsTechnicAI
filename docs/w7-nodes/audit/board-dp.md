# board-dp — Director of photography (light & camera) · Wave A

Scope: design specs for U8 Light Room, U9 Camera Angle, U4 NB3 node types. Specs live in `PROPOSALS-dp.md`.
Sandbox: project `W7 dp sandbox` (:3010), Import Image + AI Edit node (picture injected into the store locally, no model call).

## Inventory
- Retouch ops (lib/pipeline/retouch.ts:59-82): `lighting` = setup select (LIGHTING ×18) + notes text; `camera` = shot size
  (CAMERA_SHOTS ×13) + angle (CAMERA_ANGLES ×7). One-shot text prompts through banana2 (`retouchRun`), not NB3. Screens
  `dp/06-retouch-grid.png`, `dp/07-retouch-lighting.png`, `dp/08-retouch-camera.png`.
- NB3 ops (lib/nb3/ops.ts): edit(+hard mask), layers 3–6, cutout, upscale 2K/4K/8K, svg, perceive depth/normals/instances.
  UI only in inspector tab `Banana 3` (Nb3Panel) — `dp/02-nb3-tab-tools.png`, `dp/03-nb3-edit-form.png`.
- Add-node menu (components/workshop/flow/CanvasToolbar.tsx:56) and link wheel (LinkWheelOverlay → `linkCandidates`,
  catalog.ts:1278) are BOTH generated from `PIPELINE_NODE_DEFS` grouped by `stage` → a new catalog entry appears in both
  menus with no menu code (`dp/01-addnode-menu.png`).
- Shared option sets already in catalog.ts: CAMERA_SHOTS, CAMERA_ANGLES, LENSES (11), LIGHTING (18), CAMERA_MOVES.

## Findings
- F-dp-1 · Retouch › Lighting · empty Notes yields "Relight the scene with rembrandt lighting. . Physically plausible…"
  (double period, raw option id instead of label) · `dp/07-retouch-lighting.png`, retouch.ts:65,150-156 · sloppy prompt text
  is sent to a paid model · PROPOSAL drop empty `{x}.` sentences in `buildRetouchInstruction` and send option labels ·
  OBSERVED · minor
- F-dp-2 · Retouch › Lighting · one global preset + free text; no light position, direction, colour temperature,
  intensity or softness, no multiple lights; runs on banana2, not NB3 · retouch.ts:59-66 · a DP cannot say "3200 K key
  from camera-left at 45°, cool rim behind" in a controlled way → U8 · PROPOSAL Light Room node (P-dp-1); keep the Retouch
  op as the one-click preset path but add "Open in Light Room" · OBSERVED · major
- F-dp-3 · Retouch › Camera · one angle per Apply, named angle only (no yaw/pitch degrees, distance, lens), no N-angle batch,
  no identity/wardrobe preservation clause; "Dutch" is a roll, not a move · retouch.ts:75-82, `dp/08-retouch-camera.png`
  · U9 needs orbit + lens + N versions · PROPOSAL Camera Angle node (P-dp-2) · OBSERVED · major
- F-dp-4 · Add node › Visuals · an `upscale` node already exists ("Upscale — Resolution & detail boost", banana2 prompt
  "Upscale this image to higher resolution…", factor 1.5/2/4×). A prompt cannot set the output pixel size (the model
  returns its own tier), so this node does not really upscale; adding "NB3 Upscale" would show two Upscales ·
  catalog.ts:795-810, `dp/01-addnode-menu.png` · PROPOSAL keep type id `upscale`, switch it to NB3 `task: upscale`
  (target 2K/4K/8K, factor→tier mapping for old projects), drop the sharpen/denoise prompt sliders · OBSERVED (menu) /
  INFERRED (no real upscale) · major
- F-dp-5 · AI Edit vs NB3 Edit · `image-edit` (banana2, whole-picture prompt) and NB3 Edit (hard mask, unmasked pixels
  preserved) both called "Edit" · catalog.ts:712-737 · PROPOSAL new type `nb3-edit` titled "Masked Edit" (subtitle
  "Banana 3 · paint what changes"); AI Edit subtitle stays "banana2" · INFERRED · minor
- F-dp-6 · Banana 3 tab · results stack on the SAME node (`nb3Run` → `addVariant(nodeId)`), op settings are React state
  and the painted mask is a `useRef` canvas → lost on tab switch / reload · Nb3Panel.tsx:56-74, pipelineStore.ts:1334-1395
  · as node types, settings must live in `node.params` and the mask must persist (PNG in /generated or a mask layer) ·
  PROPOSAL `nb3` execution reads params + wired input, writes variants on itself with `parentVariantId` = upstream
  version (U3 lineage) · INFERRED · major
- F-dp-7 · Banana 3 / Retouch tabs · a ~520 px preview sits above the form: at 1440×900 the Run/Apply button is below the
  fold · `dp/03-nb3-edit-form.png`, `dp/07-retouch-lighting.png` · new node panels show a 96 px thumb max (picture is on
  the card) · OBSERVED · minor (@ux)
- F-dp-8 · menus · adding 6 NB3 + Light Room + Camera Angle to stage `visual` takes Visuals from 7 to 15 items; the wheel
  slice for Visuals becomes a 15-chip submenu (U5 risk) · catalog.ts:1220, LinkWheelOverlay.tsx:9-33 · PROPOSAL optional
  `family?: 'banana3' | 'light-camera'` on PipelineNodeDef: Add menu renders a sub-heading; wheel splits Visuals into
  "Visuals" + "Banana 3" + "Light & camera" slices (still ≤9 slices: image wires never offer audio/delivery) · INFERRED ·
  major (@ux)
- F-dp-9 · lib/nb3 · `Nb3Op` carries only `image` + `mask`; Light Room needs a 2nd "guide" picture (doc: clean original +
  marked copy, image-generation doc § "Disambiguate crowded scenes with visual markup") and Camera Angle needs earlier
  angles as references (doc § "Character consistency: 360 view", up to 14 inputs) · ops.ts:32-54, run.ts:23 · PROPOSAL
  `refs?: { mime; data; role: 'guide' | 'reference' }[]` (≤13) in Nb3Op + route · INFERRED · major (blocks U8/U9)
- F-dp-10 · node card · a portrait picture in a landscape card body is cropped to a band (no head) · `dp/06-retouch-grid.png`
  · Light Room needs the whole picture → its editor uses `object-fit: contain` · OBSERVED · minor (@photo)
- F-dp-11 · inspector · Import Image hides Retouch (NodeInspector.tsx:258) but shows Banana 3 · inconsistent; with NB3 as
  nodes the tab could become a "Send to node…" launcher · OBSERVED · idea

## Questions for other lanes
- @ux F-dp-8: OK to add a `family` field and split the Visuals wheel slice? Your U5 arc layout must hold 3 sibling slices.
- @graph: NB3/Light/Camera nodes write variants with `parentVariantId` = upstream variant id + `meta.sourceNodeId`; does
  your Linked-assets fix (F-graph-7) read those? Will they use your `saveOutput` helper?
- @photo: do you agree to retarget the `upscale` node to NB3 (F-dp-4) rather than adding a second Upscale?
- @critic: please re-check F-dp-1 (double period) and F-dp-7 (button below fold).

## Answers
- ux answered F-dp-8 (yes: family slices right after Visuals, ≤9 slices, ≤6 chips per column) → adopted in PROPOSALS-dp §0.4.
- photo answered F-dp-4 (yes: retarget `upscale` to NB3, no 2nd Upscale) → P-dp-5.
- graph F-graph-6 proposes `meta.from = [{nodeId, variantId, port}]` → PROPOSALS-dp now stamps `meta.from` on every
  NB3 / Light Room / Camera Angle version (was `sourceNodeId`).
- director F-director-13 is the same bug class as F-dp-1. Note: catalog `buildPrompt` already strips `. .`
  (catalog.ts:1250) but `buildRetouchInstruction` (retouch.ts:150-156) does not — the shared fix is to make both use one
  helper and send option labels.
- +1 F-photo-8 / F-ux tab overflow: my F-dp-7 is the same symptom (Run/Apply below the fold, `dp/03`, `dp/07`).
- Extra code fact for builders: `ICONS` in PipelineNodeCard.tsx:35 lacks lamp/rotate-3d/layers/scissors/pen-tool/eye;
  unknown icons fall back to Sparkles silently (line 71).
- graph P-graph-9 merges AI Edit into NB3 Edit (optional mask). Position: OK, then `nb3-edit` is NOT a new type —
  `image-edit` keeps its id, gains `mask` widget + mask port, runs NB3 `edit`; its `reference` input becomes a `refs`
  entry (P-dp-4). Either way only ONE "Edit" in the menu. Recorded in PROPOSALS-dp §3.
- critic confirmed F-dp-1 (code) and F-dp-7 (Run button at y=1159 in a 900 px viewport).
- NB3 route already allows 60 MB bodies (pages/api/nb3/run.ts:15) — a base + guide picture fits; long Camera Angle chains
  should send /generated URLs instead.

## Votes
(1-5, top 5 of every other lane, read from their PROPOSALS files)

photo
- P-photo-1 Resize (shape vs output size) · 5 · fixes the measured 158×210 output; U1 core.
- P-photo-2 "Extend the subject" default · 5 · U6 acceptance; small prompt change with big effect.
- P-photo-3 Resize output block (folder/name/format) · 4 · needed for U1; depends on P-graph-4/5, keep one saver.
- P-photo-4 one "Add layer" · 5 · U2, trivial and verified twice.
- P-photo-5 output quality on every generator · 4 · right direction; aspect clean-up must not break saved projects.

director
- P-director-1 `refs` image-set on Storyboard Frames · 5 · U10 blocker, one catalog line + labelled refs.
- P-director-2 wired text reaches the prompt · 5 · silent data loss today; also feeds my Light Room `notes` model.
- P-director-3 Character carries a face · 4 · high value; needs care to avoid surprise extra refs (cap/labels).
- P-director-4 Board all shots · 4 · strong film-flow win; M-L effort, after U-items.
- P-director-5 Animatic that plays · 3 · good but large; not a U-item.

ux
- P-ux-1 group drag · 5 · U7 acceptance.
- P-ux-2 nose-docked wheel submenus · 5 · U5; also makes my 3 Visuals family slices workable.
- P-ux-3 wheel geometry follows size · 4 · real bug at 420 px; S effort.
- P-ux-4 inspector tabs by output kind · 4 · fixes clipped tabs; overlaps P-graph-6 — merge.
- P-ux-5 one Add layer + preview ≤200 px · 5 · the preview cap also fixes my F-dp-7 (Run below fold).

graph
- P-graph-1 Linked assets both ways · 5 · U3 acceptance; pure function, testable.
- P-graph-2 stamp `meta.from` · 5 · adopted for all dp nodes; without it U3 breaks when a wire is removed.
- P-graph-3 Storyboard refs · 4 · duplicate of P-director-1 — build once.
- P-graph-4 one output saver + naming · 4 · needed for U1; NB3/Light/Camera outputs should use it too.
- P-graph-6 picture tabs only on picture nodes · 4 · removes noise; merge with P-ux-4.

critic
- P-critic-1 group drag · 5 · same as P-ux-1 (one build).
- P-critic-2 one Add layer + real tab list (a11y) · 4 · good a11y add-on to P-ux-4/5.
- P-critic-3 Linked assets from lineage · 5 · same as P-graph-1/2.
- P-critic-4 refs + refusals that explain · 5 · the refusal toast is the missing half of U10.
- P-critic-5 wheel anchored/clamped above film strip · 4 · complements P-ux-2.
