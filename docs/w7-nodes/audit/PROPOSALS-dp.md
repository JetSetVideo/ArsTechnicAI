# PROPOSALS-dp — Director of photography (light & camera) · W7 Wave A

Lane `dp`. Specs for **U8 Light Room**, **U9 Camera Angle**, **U4 Nano Banana 3 node types**. Evidence: `board-dp.md`
(F-dp-1…11), screenshots `artifacts/w7-nodes/dp/01…08`. No source was edited; no model was run.

## Ranked proposals

| # | Proposal | U | Files likely touched | Effort | Evidence |
|---|----------|---|----------------------|--------|----------|
| P-dp-1 | **Light Room node** (`light-room`): drag lights onto the picture, edit type / K or hex / power / softness / height / aim, Relight via NB3 with a numbered light-guide picture → N versions | U8 | new `lib/nb3/relight.ts`, `components/workshop/lightroom/{LightStage,LightList,LightProps}.tsx` + css, catalog.ts, types/pipeline.ts, pipelineStore.ts (runNode branch), NodeInspector.tsx (widget switch) | L | F-dp-2, `dp/07` |
| P-dp-2 | **Camera Angle node** (`camera-angle`): orbit globe (yaw/pitch/roll/distance), lens, 14 preset chips, up to 8 angles per run, chained references for consistency → one version per angle | U9 | new `lib/nb3/reangle.ts`, `components/workshop/camera/{OrbitGlobe,AngleList}.tsx` + css, catalog.ts, types, store | L | F-dp-3, `dp/08` |
| P-dp-3 | **NB3 node types**: Masked Edit, Split Layers, Cut Out, Upscale, Layered SVG, Depth & Maps as catalog nodes with execution `nb3` (one store branch, params persisted) | U4 | catalog.ts, types/pipeline.ts, new `lib/nb3/nodeOps.ts` (params→Nb3Op), pipelineStore.ts, NodeInspector.tsx (`mask` widget) | M | F-dp-6, `dp/02`, `dp/03` |
| P-dp-4 | **`refs` in Nb3Op** (extra input pictures, ≤13, role guide/reference) + route + validation — prerequisite of P-dp-1/2 | U8/U9 | lib/nb3/ops.ts, lib/nb3/client.ts, pages/api/nb3/run.ts, tests | S | F-dp-9 |
| P-dp-5 | **Retarget `upscale` to NB3** (real 2K/4K/8K) instead of adding a 2nd Upscale; old `factor` maps to a tier | U4 | catalog.ts:795-810, nodeOps.ts | S | F-dp-4, `dp/01` |
| P-dp-6 | **`family` grouping** in Add node menu (sub-headings) and wheel (Visuals → Visuals / Banana 3 / Light & camera slices) so Visuals does not grow to 15 chips | U4/U5 | types/pipeline.ts, CanvasToolbar.tsx, LinkWheelOverlay.tsx | S-M | F-dp-8 |
| P-dp-7 | **Persist the NB3 mask** (PNG via /api/import/picture → `maskUrl` param + `maskSize`), stale-mask warning when the upstream picture changes size | U4 | Nb3MaskPainter.tsx (onDone → upload), nodeOps.ts | S | F-dp-6 |
| P-dp-8 | **Retouch prompt hygiene + bridges**: drop empty `{x}.` sentences, send option labels; Lighting/Camera ops get "Open in Light Room / Camera Angle" (spawns the node wired to this one) | U8/U9 | lib/pipeline/retouch.ts, RetouchPanel | S | F-dp-1, `dp/07` |
| P-dp-9 | **Shared NB3 estimate** `lib/nb3/estimate.ts` (moved from Nb3Panel) used by every NB3 node's Run button label ("Relight · ≈ $0.09") | U4/U8/U9 | Nb3Panel.tsx, new estimate.ts, PipelineNodeCard.tsx | S | Nb3Panel.tsx:37-47 |
| P-dp-10 | **Light rigs from LIGHTING presets** (Rembrandt, Butterfly, Split, Loop, Clamshell, Rim+key, Window, Neon, Candle, Noir slash) one-click into Light Room | U8 | relight.ts (RIGS) | S | catalog.ts:116-135 |

Build order: P-dp-4 → P-dp-3 (+5, 6, 7, 9) → P-dp-1 → P-dp-2 → P-dp-8/10.

---

## 0. Shared foundation (P-dp-3/4/6/9)

### 0.1 Types (types/pipeline.ts)
```ts
export type NodeExecution = … | 'nb3';                 // Nano Banana 3 Interactions op on the wired picture
export type ParamWidget  = … | 'mask' | 'lights' | 'orbit';
export interface PipelineNodeDef {
  …
  /** Sub-group inside a stage for the Add-node menu and the quick wheel. */
  family?: 'banana3' | 'light-camera';
  /** Which NB3 op this node runs (execution === 'nb3'). */
  nb3?: 'edit' | 'layers' | 'cutout' | 'upscale' | 'svg' | 'perceive' | 'relight' | 'reangle';
}
```

Icons: the card/menu icon map `ICONS` (components/workshop/PipelineNodeCard.tsx:35) has no `lamp`, `rotate-3d`, `layers`,
`scissors`, `pen-tool`, `eye` — unknown names silently fall back to Sparkles (line 71). Add lucide `Lamp, Rotate3d,
Layers, Scissors, PenTool, Eye, Wand2` with those keys (OBSERVED in code).

### 0.2 lib/nb3/ops.ts — extra input pictures (P-dp-4)
```ts
export interface Nb3Ref { mime: string; data: string; role: 'guide' | 'reference' }
export interface Nb3Op { …; refs?: Nb3Ref[] }            // ≤ 13 (doc: up to 14 inputs incl. the base picture)
```
- `validateOp`: refs only for `edit` without mask (relight/reangle compile to `edit`); ≤13; png/jpeg/webp; reject on
  `upscale` (doc: text-free image list there means "upscale each") and `svg`.
- `buildInteraction`: input order = base image, refs in order (no annotations), text last. Text always names them
  "Image 1 … Image k" (doc pattern § "Disambiguate crowded scenes with visual markup").
- Route `pages/api/nb3/run.ts`: body `refs?: { dataUrl: string; role }[]` → `fromDataUrl` each. The route already
  allows `bodyParser.sizeLimit: '60mb'` (run.ts:15), enough for a 2K base + guide; for Camera Angle chains (up to 13 refs)
  prefer `refs: [{ url: '/generated/…', role }]` read server-side (path must resolve inside public/generated).

### 0.3 Store branch (pipelineStore.ts runNode)
```
if (def.execution === 'nb3') {
  src = first edge into port 'image' → upstream node's ACTIVE variant (pictureForGenerator)
  op  = nb3OpFromParams(def, node.params, ctx)        // pure, lib/nb3/nodeOps.ts — unit-tested
  for each job in op.jobs (variants / angles / maps):  // sequential when chain, else Promise.all with limit 2
     res = callNb3({ apiKey, op: job.op, image: src, mask, refs })
     addVariant(node.id, { image, label: job.label, layers?, meta: { nb3: kind, cost, tokens,
        from: [{ nodeId: upstream.id, variantId: upstreamVariant.id, port: 'image' }, …refs], ...job.meta } })
  progress = done/total; a failure stops the chain, keeps finished versions, sets node.error
}
```
- `meta.from = [{nodeId, variantId, port}]` (the shape @graph proposes in F-graph-6) = the cross-node lineage for Linked
  assets both ways (U3); every picture actually sent (base, reference, chained angle) is listed.
- No picture wired → card says "Wire a picture into Image"; Run disabled (no spend).
- Cost line on the card Run button and in the inspector footer: `estimateNb3Usd(kind, size, outputs, thinking, masked, refs)`
  (P-dp-9; refs add 1,120 input tokens each).

### 0.4 Menus (P-dp-6)
- Add node › Visuals renders three sub-headings: *Visuals* (existing 7), *Banana 3* (6), *Light & camera* (2).
- Link wheel from an `image` output: slices are built per `stage`, then per `family` inside `visual` → "Visuals",
  "Banana 3", "Light & camera" are sibling slices (image wires reach ~6 stages, so ≤9 slices hold). Each slice's submenu
  then has ≤7 chips (U5 arc placement from @ux applies).
- Search keywords (`tags`): relight, lights, lighting, light room, lightroom, key light; angle, orbit, camera, viewpoint,
  turnaround, 360; mask, inpaint; layers, psd; cutout, remove background; upscale, 4k, 8k; svg, vector; depth, normals,
  segmentation.

---

## 1. U8 — Light Room node (P-dp-1)

### 1.1 Catalog definition
```ts
'light-room': {
  type: 'light-room', stage: 'visual', family: 'light-camera', nb3: 'relight',
  title: 'Light Room', subtitle: 'Place lights on the picture · Banana 3 relights', icon: 'lamp',
  execution: 'nb3',
  tags: ['relight', 'lighting', 'lights', 'lightroom', 'key light', 'rim', 'gaffer'],
  inputs: [
    { id: 'image', label: 'Image', type: 'image' },
    { id: 'reference', label: 'Light reference', type: 'image', optional: true },   // "match this light"
  ],
  outputs: [{ id: 'image', label: 'Relit', type: 'image' }],
  params: [
    { id: 'lights', label: 'Lights', widget: 'lights', section: 'Lights', default: [] },            // LightSource[]
    { id: 'existing', label: 'Existing light', widget: 'select', section: 'Lights', default: 'reduce',
      options: opts(['keep', 'Keep it, add mine'], ['reduce', 'Dim it (−1 stop)'], ['kill', 'Lights out — only mine'])},
    { id: 'notes', label: 'Notes for the gaffer', widget: 'textarea', section: 'Lights', promptable: true,
      placeholder: 'haze in the air, wet street reflections, keep the neon sign as is…' },
    { id: 'guide', label: 'Send the light map as a guide picture', widget: 'toggle', section: 'Render', default: true },
    { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: opts(['1K','1K'],['2K','2K'],['4K','4K']) },
    { id: 'thinking', label: 'Thinking', widget: 'select', section: 'Render', default: 'high',
      options: opts(['medium','Medium'],['high','High (precise)']) },
    { ...variantCountParam, section: 'Render', max: 4, label: 'Versions per Relight' },
  ],
}
```
```ts
interface LightSource {
  id: string;
  type: 'key'|'fill'|'rim'|'back'|'softbox'|'spot'|'window'|'sun'|'practical'|'neon'|'candle'|'bounce';
  x: number; y: number;                  // picture coords; −0.25…1.25 (outside 0…1 = off-frame)
  aimX: number; aimY: number;            // where it points (default: picture centre / subject)
  height: 'floor'|'low'|'eye'|'high'|'overhead';
  place: 'front'|'side'|'behind';        // camera side of the subject, beside it, behind it
  color: { mode: 'kelvin'; k: number } | { mode: 'hex'; hex: string };   // 1800–10000 K or #RRGGBB
  power: number;                         // 1–10 (10 = brightest in the rig)
  softness: number;                      // 0 hard … 1 very soft
  spread?: 'narrow'|'medium'|'wide';     // spot / practical only
  visible?: boolean;                     // practical/neon/candle: the fixture is in shot (default true for those)
  on: boolean;
  label?: string;
}
```
Defaults per type (dropped from the palette): key 4300 K p8 s0.5 front/high · fill 5600 K p3 s0.9 front/eye · rim 6500 K
p6 s0.2 behind/high · back 5600 K p5 s0.5 behind/high · softbox 5600 K p7 s0.85 · spot 3200 K p8 s0.1 narrow · window
6000 K p7 s0.7 side/high · sun 5600 K p10 s0.05 high · practical 2700 K p4 s0.4 visible · neon #FF2FB3 p5 s0.6 visible ·
candle 1900 K p3 s0.3 low visible · bounce 5000 K p2 s1 low.

### 1.2 Panel layout (inspector 312 px wide)
```
┌ Light Room ───────────────────── [🗑][×] ┐
│ Params · Layers · Info                   │  ← no Retouch/Banana 3 tabs on this node
├──────────────────────────────────────────┤
│ ┌ stage thumb 288×162 (contain) ───────┐ │  source picture + light glyphs (numbered discs,
│ │   ①●→      ②○      [⤢ Open stage]    │ │  aim arrows); click = open the stage
│ └──────────────────────────────────────┘ │
│ LIGHTS (3)                  [Rig ▾][+ ▾] │  Rig = P-dp-10 presets · + = add type at centre
│ ① Key · 3200 K · 8 · soft   [◉][⋯]     │  row 288×32: swatch, summary, on/off, menu (dup/delete)
│ ② Rim · #7FB2FF · 6 · hard  [◉][⋯]     │
│ ③ Practical lamp · 2700 K   [◉][⋯]     │
│ ── selected: ① Key ───────────────────── │
│ Type        [Key ▾]                      │
│ Colour      (•K) [====|====] 3200 K  ( )Hex [#ffb46b] [■] │  K slider 1800–10000, gradient track
│ Power       [======|---] 8               │
│ Softness    hard [====|----] soft        │
│ Height      [floor|low|eye|HIGH|overhead]│  segmented 5
│ Placement   [FRONT|side|behind]          │  segmented 3
│ Beam        [narrow|medium|wide]         │  spot/practical only
│ Existing light  [Dim it (−1 stop) ▾]     │
│ Notes for the gaffer  [textarea 3 rows]  │
│ RENDER  Output [2K▾] Thinking [High▾] Versions [1]  ☑ Guide picture │
│ ▸ Prompt sent to Banana 3 (collapsed, read-only, copy button)       │
├──────────────────────────────────────────┤
│ [▶ Relight · ≈ $0.09]  (sticky footer)   │  = the node's Run; never auto-runs
└──────────────────────────────────────────┘
```
**Stage** (modal over the canvas, `data-canvas-overlay`, 1040×680, min 720×520, Esc closes, focus trapped):
```
┌ Light Room — stage ─────────────────────────────────────────── [Preview ◐ | Guide ▦ | Original ▢] [Done] ┐
│ PALETTE 96px │                PICTURE (contain, max 720×560) + 12% dashed off-frame margin    │ PROPS 220px │
│ ◎ Key        │   ┌ - - - - - - - - - - - - - - - - - - - - - - - - - ┐                        │ (same fields │
│ ◌ Fill       │   ╎  ①●───→                                            ╎                        │  as the      │
│ ◐ Rim        │   ╎        [ picture ]           ②○                    ╎                        │  inspector   │
│ ▭ Softbox    │   ╎                       ③✶ (practical)               ╎                        │  "selected") │
│ ▷ Spot       │   └ - - - - - - - - - - - - - - - - - - - - - - - - - ┘                        │              │
│ ▦ Window     │   hint: drag a light onto the picture · drag to move · drag the arrow tip to aim │ Lights list  │
│ ☀ Sun        │         · Del removes · ⌘D duplicates · arrows nudge 1% (⇧ 10%) · ⌘Z undo           │              │
│ ✶ Practical  │                                                                                     │              │
│ ≋ Neon       │                                                                                     │              │
│ 🕯 Candle    │                                                                                     │              │
│ ▱ Bounce     │                                                                                     │              │
└──────────────┴─────────────────────────────────────────────────────────────────────────────────────┴──────────────┘
```

### 1.3 Interaction details
- **Create**: drag a palette item onto the picture (or its off-frame margin) → light at the drop point, aim = picture
  centre, selected. Click a palette item = add at centre. Max 8 lights (palette disabled + tooltip at 8).
- **Move**: pointer-drag the disc (JS PointerEvents, `setPointerCapture` try/catch); snapping to thirds/edges off with Alt.
  Outside 0…1 → the disc turns hollow and the label reads "off-frame left".
- **Aim**: drag the arrow tip; Shift snaps to 15°.
- **Edit**: select (click / Tab through discs, each `role="button"` `aria-label="Light 1, key, 3200 K, power 8, camera-left, high, front"`); props panel edits it; mouse wheel over a selected disc = power ±1, ⌥wheel = softness.
- **Delete**: Del/Backspace or ⋯ › Delete; **Toggle** eye button (off lights are not sent).
- **Undo**: one `setParam('lights', …)` per gesture (drag start→end = one undo step, like Expand placement).
- **Preview ◐ (free)**: local canvas approximation — base darkened by `existing` (keep 0, reduce ×0.5, kill ×0.15
  multiply), each light = radial gradient at (x,y) in its colour (Kelvin→RGB table), radius ∝ softness, alpha ∝ power,
  composited `soft-light` + `screen`; caption "Approximate preview — Relight renders real shadows". **Guide ▦** = exactly
  the picture sent as Image 2.
- **Versions**: each Relight stacks N versions on this node with `meta.lights` (rig snapshot); ⋯ on a version →
  "Load this rig". Reopening the node restores the rig from params (persisted in the draft).
- **No spend without the button**: Relight is the node Run; the stage's Done only saves.
- Disabled states: no wired picture → stage shows "Wire a picture into Image"; 0 lights on → Relight disabled with
  "Add at least one light".

### 1.4 Guide picture (Image 2)
Rendered client-side at the base picture's size (≤2048 long side): picture desaturated + darkened to 45 %; per light a
filled disc (radius 2.2 % of the long side) in its display colour with a white 2 px outline and a black number; an arrow
(4 px) to the aim point; a dashed ring whose radius = 3 % + softness × 12 %; off-frame lights are drawn at the clamped
edge with a chevron pointing outward. Pure function `guideShapes(lights, w, h)` returns draw commands (tested in
vitest); the canvas painter only executes them.

### 1.5 Prompt template (sent to gemini-nano-banana-3, op compiled to `edit`, no mask)
Request: `kind: 'edit'`, `thinking: params.thinking ('high')`, `size: params.size`, `aspectRatio: closestAspectRatio(src)`,
`refs: [guide?, reference?]`, `mime image/png`. One call per version.
```
Relight this photograph. Image 1 is the original.
{guide ? "Image 2 is a lighting plan drawn over a darkened copy of Image 1: each numbered coloured disc is where a light
source stands, its arrow shows where it points and the dashed ring shows how soft it is. The discs, numbers, arrows and
rings are instructions only — never draw them." : ""}
{reference ? "Image {k} is a lighting reference: match its light quality, contrast and colour palette, not its content." : ""}
Keep everything that is not light exactly as in Image 1: the subjects, identity, face, pose, expression, wardrobe, props,
composition, framing, camera angle and lens. Change only the light — its direction, colour, intensity and softness, the
shadows it casts, highlights, speculars, reflections and bounce light.
Existing light: {keep: "keep the existing light and add the sources below" | reduce: "dim the existing light by about
one stop so the sources below dominate" | kill: "remove the existing light; the scene is lit only by the sources below"}.
Light sources ({n}):
({i}) {Type label} {at|outside the frame on the} {camera-left|centre|camera-right}{, upper|, lower} {part of the frame},
{height words}, {place words}, aimed at {the subject's face|the centre|the left/right side …}. Colour: {kelvin words}
({k} K) | {hex upper-case} {colour name}. Intensity: {power words}. {softness words}{beam words}{visible ? " The fixture
itself is visible in the shot and glows." : " The fixture is out of shot."}
…
Shadows fall away from each source and agree with each other; where two colours meet they mix naturally. Physically
plausible falloff. {notes}
```
Word tables (relight.ts, pure):
- x: <0 "outside the frame on the camera-left", 0–0.33 camera-left, 0.33–0.66 centre, 0.66–1 camera-right, >1 outside
  right; y: <0.33 "upper", >0.66 "lower".
- height: floor "at floor level, lighting from below (under-light)", low "low, about hip height", eye "at eye level",
  high "high, about 45° above the subject", overhead "directly overhead".
- place: front "on the camera side of the subject", side "beside the subject, about 90° to the camera axis (side light)",
  behind "behind the subject, facing the camera (rim / back light)".
- kelvin: ≤2200 "deep orange candle-flame", ≤3400 "warm tungsten", ≤4500 "warm-neutral", ≤6000 "neutral daylight",
  ≤7500 "cool shade", >7500 "deep blue".
- power: 1–2 "faint accent", 3–4 "low fill", 5–6 "medium", 7–8 "strong", 9–10 "dominant, the brightest source".
- softness: <0.2 "hard light with crisp, sharp-edged shadows (bare bulb / direct sun)", <0.5 "medium-hard, slightly
  diffused", <0.8 "soft light from a large diffused source, gentle shadow edges", else "very soft wrapping light, almost
  shadowless". beam (spot): narrow "a tight pool of light", medium "a medium beam", wide "a wide flood".
- No sentence is emitted for an empty value (fixes the F-dp-1 class of bug); output collapsed whitespace, no ". .".

### 1.6 Rigs (P-dp-10) — one click fills `lights`
Rembrandt (key high 45° camera-left soft 0.5 4300 K p8 + fill front 5600 K p2) · Butterfly (key overhead centre front
p8 s0.6 + bounce low p3) · Split (key side camera-left p8 s0.3) · Loop · Clamshell · Rim + key (key front-left p7 +
rim behind-right 6500 K p6 s0.2) · Window (window side camera-right 6000 K p8 s0.75) · Neon night (neon #FF2FB3 side-left p6 +
neon #2FE6FF side-right p6, existing=kill) · Candle (candle low front-centre 1900 K p4, existing=kill) · Noir slash
(spot narrow high camera-right 4300 K p9 s0.05, existing=kill). Retouch › Lighting's same names map to these rigs.

### 1.7 Tests
Unit (vitest, `tests/nb3/relight.test.ts`):
1. word tables: x=-0.1 → "outside the frame on the camera-left"; x=0.5,y=0.1 → "centre, upper"; 3200 K → "warm tungsten";
   1900 → "deep orange"; hex `#ff2fb3` → "#FF2FB3"; power 10 → "dominant".
2. `buildRelightPrompt` with 0 lights (or all off) → error "Add at least one light"; 9 lights → error "max 8".
3. numbering follows list order of lights that are on; off lights are absent.
4. guide sentence present iff guide=true; reference sentence iff a reference is wired; image indices correct (2 / 3).
5. `existing` three sentences; notes appended trimmed; no `undefined`, no `. .`, no double spaces (regex).
6. practical/neon/candle default `visible` → "fixture itself is visible"; key → "out of shot".
7. `guideShapes`: one disc + one arrow + one ring per light; off-frame light clamped to edge + chevron.
8. ops: `validateOp` accepts `refs` ≤13 on edit, rejects with mask, on upscale, >13, bad mime; `buildInteraction`
   order = base, refs…, text; refs carry no `annotations`.
Store (mocked fetch): Relight with 2 versions → 2 POSTs to /api/nb3/run, body.op.kind `edit`, body.refs[0].role `guide`,
2 variants with `meta.lights`, `meta.from[0].nodeId` = the import node; error on call 2 keeps version 1 and sets node.error.
Browser (no Run): node in Add node › Visuals › Light & camera and in the image wire wheel; drag Key onto picture → 1 disc
at drop ±1 %; drag disc moves it; Del removes; ⌘Z restores in one step; reload → rig persisted; Relight button shows
estimate and is disabled with 0 lights; stage passes axe "button-name" for discs.

---

## 2. U9 — Camera Angle node (P-dp-2)

### 2.1 Catalog definition
```ts
'camera-angle': {
  type: 'camera-angle', stage: 'visual', family: 'light-camera', nb3: 'reangle',
  title: 'Camera Angle', subtitle: 'Orbit the camera · N angles of the same scene', icon: 'rotate-3d',
  execution: 'nb3',
  tags: ['angle', 'orbit', 'viewpoint', 'turnaround', '360', 'reverse shot', 'over the shoulder', 'dutch'],
  inputs: [
    { id: 'image', label: 'Image', type: 'image' },
    { id: 'refs', label: 'Subject references', type: 'image', optional: true, multi: true },  // other views, sheets
    { id: 'character', label: 'Character', type: 'character', optional: true, multi: true },  // name + look text
  ],
  outputs: [
    { id: 'image', label: 'Angle', type: 'image' },          // active version
    { id: 'angles', label: 'All angles', type: 'image-set' },// every version of the last run (feeds Storyboard refs, U10)
  ],
  params: [
    { id: 'angles', label: 'Angles', widget: 'orbit', section: 'Angles', default: [PRESET.threeQuarterRight] },
    { id: 'subject', label: 'Orbit around', widget: 'text', section: 'Angles', default: 'the main subject', promptable: true },
    { id: 'otsFrom', label: 'Over-the-shoulder of', widget: 'text', section: 'Angles', default: 'a second person facing them',
      visibleWhen: { param: '__hasOts', in: [true] } },                       // derived flag, see 2.3
    { id: 'reveal', label: 'What the new view may reveal', widget: 'textarea', section: 'Angles', promptable: true,
      placeholder: 'the back of the jacket is plain grey; a door behind the camera…' },
    { id: 'lightLock', label: 'Lights stay fixed in the world', widget: 'toggle', section: 'Render', default: true },
    { id: 'consistency', label: 'Consistency', widget: 'select', section: 'Render', default: 'chain',
      options: opts(['chain', 'Chained — each angle sees the earlier ones (slower, consistent)'],
                    ['parallel', 'Parallel — each from the original only (faster)']) },
    { id: 'aspect', label: 'Aspect', widget: 'select', section: 'Render', default: 'same',
      options: [{ value: 'same', label: 'Same as the source' }, ...NB3_RATIOS] },
    { id: 'size', label: 'Output', widget: 'select', section: 'Render', default: '2K', options: opts(['1K','1K'],['2K','2K'],['4K','4K']) },
  ],
}
interface CameraShot {
  id: string; label: string;
  yaw: number;      // −180…180°, + = camera moves to camera-right (we see more of a front-facing subject's left side)
  pitch: number;    // −90…90°, + = camera above looking down, −  = below looking up
  roll: number;     // −45…45°, Dutch tilt, + = clockwise
  distance: number; // 0.25…4 × the original camera distance
  lens: string;     // LENSES ids ('same' allowed)
  shot?: string;    // CAMERA_SHOTS id or 'auto'
}
```
Presets (chips; each click appends a shot; max 8):
| Chip | yaw | pitch | roll | dist | lens |
|------|-----|-------|------|------|------|
| Front | 0 | 0 | 0 | 1 | same |
| Low | 0 | −30 | 0 | 1 | 24mm |
| High | 0 | 35 | 0 | 1 | 35mm |
| Bird's-eye | 0 | 90 | 0 | 1.6 | 24mm |
| Worm's-eye | 0 | −70 | 0 | 0.7 | 14mm |
| Profile L / R | −90 / 90 | 0 | 0 | 1 | 85mm |
| 3/4 L / R | −45 / 45 | 5 | 0 | 1 | 50mm |
| Back | 180 | 5 | 0 | 1 | 50mm |
| OTS L / R | −25 / 25 | 5 | 0 | 1.2 | 50mm (+ "over-the-shoulder" framing) |
| Dutch L / R | 0 | 0 | −20 / 20 | 1 | 35mm |
| Turnaround ×8 | 0,45,…,315 | 0 | 0 | 1 | 50mm (replaces the list) |

### 2.2 Panel layout (inspector 312 px)
```
┌ Camera Angle ─────────────────── [🗑][×] ┐
│ Params · Layers · Info                   │
├──────────────────────────────────────────┤
│ ┌ ORBIT (top view) 288×200 ────────────┐ │  ring = orbit; subject card at centre shows its facing;
│ │        ④                              │ │  numbered camera dots on/inside the ring
│ │    ⑤        ①(orig ◆)                │ │  drag dot along ring = yaw; drag radially = distance
│ │  ③     [▣ subject]      ②            │ │  ◆ = original camera (fixed)
│ └──────────────────────────────────────┘ │
│ ┌ ELEVATION 288×96 ────────────────────┐ │  side arc −90…+90; drag dot = pitch
│ │  ◟ ② ─── ◆ ──── ③ ◞                  │ │
│ └──────────────────────────────────────┘ │
│ ┌ PREVIEW 288×120 (CSS 3D card) ───────┐ │  source picture as a card rotated by −yaw/−pitch/−roll,
│ │   ⟋▱⟋  (how the view swings)         │ │  scaled by 1/distance — free, instant, approximate
│ └──────────────────────────────────────┘ │
│ PRESETS  [Front][Low][High][Bird][Worm][Prof L][Prof R][¾ L][¾ R][Back][OTS L][OTS R][Dutch L][Dutch R][Turnaround] │ wrap, 26px chips
│ ANGLES (3/8)                             │
│ ② ¾ R · 45° · 50mm            [⋯][×]   │  row 32px, click selects (dot highlights)
│ ③ Low · −30° · 24mm           [⋯][×]   │
│ ── selected ② ──────────────────────── │
│ Yaw [-180 ====|==== 180] 45°  Pitch [ 5°]│  slider + number inputs
│ Roll [ 0°]  Distance [×1.0 ▾ slider]     │
│ Lens [50mm standard ▾]  Shot [auto ▾]    │
│ Orbit around [the main subject]          │
│ What the view may reveal [textarea]      │
│ RENDER Consistency [Chained▾] Aspect [Same▾] Output [2K▾] ☑ Lights fixed in the world │
│ ▸ Prompt for ② (read-only, copy)         │
├──────────────────────────────────────────┤
│ [▶ Generate 3 angles · ≈ $0.27]          │  sticky; = node Run
└──────────────────────────────────────────┘
```

### 2.3 Interaction details
- Dots: `role="slider"` with `aria-valuetext="Angle 2, 45 degrees right, pitch 5"`; ←/→ yaw ±5° (⇧ ±15°), ↑/↓ pitch ±5°,
  `+`/`-` distance ×1.25, Del removes; drag = one undo step. The original camera ◆ is not draggable.
- Yaw wraps (270 → −90). Pitch ±90 shows "top-down" / "straight up". Roll only via the field/presets (Dutch).
- `__hasOts` is derived (any shot labelled OTS) — shows the "Over-the-shoulder of" field only then.
- Generate = node Run: N = number of shots (1–8). Chained: sequential; call k sends the source + the k−1 earlier
  results (+ wired refs), capped at 13 refs (keep source, wired refs, then most recent angles). Parallel: concurrency 2.
- Each result → a version labelled `② ¾ R · 50mm`, `meta.camera = shot`, `meta.from` (source + chained angles used). Card shows a filmstrip
  badge "3 angles"; the `angles` output port emits all versions of the last run (feeds Storyboard Frames `refs`, U10 @director).
- Progress "2/3 angles"; Stop button aborts the chain after the current call; finished angles stay.

### 2.4 Prompt template (one call per angle; op compiled to `edit`, no mask, thinking `high`)
```
Re-photograph the exact same scene from a new camera position. Image 1 is the original shot.
{chain && k>1 ? "Images 2–{k} are this same scene already re-photographed from other angles: stay consistent with them
(same people, clothes, props, set and light)." : ""}
{refs ? "Image {j} is a reference of {character name | the subject}: keep their identity and look." : ""}
Camera move, relative to Image 1: {yaw words}{; pitch words}{; roll words}{; distance words}.
Lens: {lens words}. {shot ? `Framing: ${shot label}.` : ""}{ots ? ` Over-the-shoulder: the camera is behind ${otsFrom}, whose
shoulder and the back of whose head frame the {left|right} edge of the shot, out of focus; ${subject} faces the camera.` : ""}
Keep the same moment: the same {subject}, identity, face, hair, wardrobe, props, pose and expression; the same location,
time of day, weather and colour grade. {lightLock ? "The lights stay fixed in the world, so the shading on the subject
changes naturally as the camera moves around it." : "Light the new view naturally in the same style."}
Where the new viewpoint reveals what Image 1 does not show, continue it plausibly and consistently with what is visible.
{reveal}
Correct perspective, parallax, horizon line and foreshortening for this viewpoint. One single photograph — no split
screen, no collage, no text, no borders.
```
Word tables (reangle.ts, pure):
- yaw: 0 omitted; |y|≤20 "move the camera slightly {right|left} (about {y}°)"; ≤60 "orbit {y}° to the {right|left} around
  {subject} (a three-quarter view)"; ≤120 "orbit {y}° to the {right|left}: a profile view of {subject}"; ≤160 "orbit {y}°
  to the {right|left}, mostly behind {subject}"; >160 "orbit to directly behind {subject} (reverse angle, 180°)".
  Right = "we now see more of their left side" appended for front-facing subjects.
- pitch: 0 omitted; 1…25 "raise the camera slightly, looking a little down"; 26…60 "high angle: the camera looks down
  at {pitch}°"; >60 "bird's-eye view: the camera looks straight down from above" ; −1…−25 "lower the camera slightly,
  looking a little up"; −26…−60 "low angle: the camera looks up at {|pitch|}°, the subject looms"; <−60 "worm's-eye view
  from the ground, looking steeply up".
- roll: 0 omitted; else "tilt the camera {|r|}° {clockwise|counter-clockwise} (Dutch angle) — the horizon is slanted".
- distance: 1 omitted; <1 "move the camera {1/d:0.#}× closer"; >1 "pull the camera back to {d:0.#}× the distance,
  revealing more of the surroundings".
- lens: same → "same focal length as Image 1"; 14mm "14 mm ultra-wide: strong perspective distortion, lots of
  background"; 24mm "24 mm wide"; 35mm "35 mm"; 50mm "50 mm normal perspective"; 85mm "85 mm portrait: compressed
  background, shallow depth of field"; 135/200mm "long telephoto: flattened perspective, background compressed and
  blurred"; fisheye "fisheye: strongly curved lines"; macro "macro close detail"; anamorphic "anamorphic: oval bokeh,
  horizontal flares"; tilt-shift "tilt-shift: miniature-like selective focus".

### 2.5 Tests
Unit (`tests/nb3/reangle.test.ts`):
1. yaw words for 0/15/45/90/150/180/−45 (left/right, "profile", "reverse angle"); wrap 270 → −90, −200 → 160.
2. pitch thresholds (±25, ±60, ±90) and roll sign; zero values emit nothing.
3. distance 0.5 → "2× closer", 2 → "2× the distance"; lens table complete for every LENSES id (iterate LENSES).
4. presets: each chip → expected numbers (table 2.1); Turnaround → 8 shots 45° apart; 9th add → refused.
5. prompt: chain k=1 has no "Images 2–"; k=3 says "Images 2–3"; refs sentence index right; OTS sentence only for OTS;
   no `undefined`, no `. .`.
6. ref budget: 1 source + 2 wired refs + 12 earlier angles → 13 refs = 2 wired + 11 most recent.
Store (mocked fetch): 3 shots chained → 3 sequential POSTs with refs 0,1,2; parallel → 3 POSTs with refs 0 and ≤2 in
flight; failure on #2 → version 1 kept, node.error set, #3 not sent; versions carry `meta.camera`.
Browser (no Run): chips add rows; drag dot changes yaw readout; keyboard arrows on a focused dot; 8-shot limit;
Generate label shows "Generate 3 angles · ≈ $…"; node listed in Add node and the image wire wheel.

---

## 3. U4 — Nano Banana 3 tools as node types (P-dp-3/5/6/7)

All: `stage: 'visual'`, `family: 'banana3'`, `execution: 'nb3'`, input `image` (required unless noted), subtitle starts
"Banana 3 ·". Prompts are exactly `buildInstruction()` in lib/nb3/ops.ts (already shipped and live-tested) — the node only
maps params → `Nb3Op` in `nb3OpFromParams` (pure, tested). Shared Render params: `size`, `thinking` (not on upscale).

| type id | Title / subtitle | In → Out | Params (section) | Op |
|---------|------------------|----------|------------------|----|
| `nb3-edit` | **Masked Edit** · "Banana 3 · paint what changes, the rest stays pixel-exact" | image, mask?(mask) → image | prompt (textarea, req.) · preset chips (6 EDIT_PRESETS) · mask (`mask` widget: Paint / Clear, `maskUrl`, `maskSize`) · onlyMasked toggle · background auto/transparent/opaque · brandColors (≤8 hex) · fontStyle · size · thinking | edit (+mask) |
| `nb3-layers` | **Split Layers** · "Banana 3 · background + 2–5 movable layers" | image → image (layered version), layers (image-set) | layerCount 3–6 (segmented) · names (textarea, one per line) · size · thinking=high | layers |
| `nb3-cutout` | **Cut Out** · "Banana 3 · objects on transparent PNGs" | image → image (one version per object), cutouts (image-set) | objects (textarea, ≥1 line, ≤8) · placement in-place/centred · size | cutout |
| `upscale` (retargeted) | **Upscale** · "Banana 3 · true 2K / 4K / 8K" | image → image | target 2K/4K/8K (old `factor` 1.5/2 → 2K, 4 → 4K) · note "8K needs a ≥2K source" | upscale (no text) |
| `nb3-svg` | **Layered SVG** · "Banana 3 · editable vector with live text" | image? , prompt?(text) → image (PNG preview), svg (data) | prompt (req.) · usePicture toggle · brandColors · fontStyle · size · thinking | svg |
| `nb3-maps` | **Depth & Maps** · "Banana 3 · depth, normals, segmentation" | image → depth (image), normals (image), segments (mask) | maps multiselect depth/normals/instances (default depth) · guidance text · "what to segment" (instances) | perceive × each map |

Notes
- Alternative agreed with @graph (P-graph-9): instead of a new `nb3-edit`, retarget `image-edit` (AI Edit) to NB3 edit
  with the optional mask + mask port, its `reference` input sent as a `refs` entry; then the menu has ONE Edit. Parent picks;
  the spec above applies unchanged to whichever type id carries it.
- `nb3-maps` → one call per selected map; each map a version with label "Depth" / "Normals" / "Segments" and routed to
  its own output port (store picks the latest version with `meta.perceive === port`). Depth is the natural feed for a
  future Light Room "use depth" toggle (idea, not in scope).
- `nb3-edit` mask: painted on the UPSTREAM active picture (Nb3MaskPainter reused, opened from the inspector or by
  double-click on the card), uploaded as PNG via `/api/import/picture` → `maskUrl` (persisted). Run checks
  `maskSize === upstream picture size`, else the card shows "Mask is for a different picture — repaint" and Run is
  disabled (no wasted spend). A wired `mask` input (mask port) wins over the painted mask.
- Existing inspector tab "Banana 3" stays for nodes that already hold a picture (quick in-place edits), but its tool grid
  gains "Make a node" (spawns the matching node wired to this one, with the current form values) — one engine, two doors.
- Panel layout (all six, 312 px): 96 px source thumb + "from: Import Image · v1" chip / op form (same fields as today's
  Nb3Panel per tool) / Render row / collapsed "Prompt sent" / sticky `[▶ Run Split Layers · ≈ $0.31]`.

Prompt templates (verbatim from lib/nb3/ops.ts `buildInstruction`):
- edit: `{prompt} {Use exactly this brand palette: #…} {Typography: …}` (+ hard mask image when painted)
- layers (named): `Decompose this image into {n} separate full-canvas registered layers, keeping every element at its EXACT
  original pixel coordinates and scale (do not re-center, enlarge, or crop any layer): (1) the background with ONLY the
  elements of the other layers removed and inpainted; every other element, including any text, captions or frames, stays
  exactly where it is in this layer, (2) {name} isolated at its exact original position and size on a transparent
  background, …`
- cutout (1 object): `Segment and extract only {object} onto a transparent background. {Keep each object at its original
  canvas position, scale, lighting, and edge detail.|Center each isolated object…} Remove all other objects, shadows and
  background.`
- upscale: no text, `image_config.task = 'upscale'`, `image_size` = target.
- svg: `{prompt} {brand}` with `image_config.task = 'svg_layering'`.
- perceive: DEPTH_PROMPT / NORMALS_PROMPT / `Segment {what} in a distinct solid color, the other pixels will be solid
  black. No gradients, no borders, just solid colors.`

Tests
1. `nb3OpFromParams` per type: defaults → valid op (`validateOp` ok); nb3-cutout with empty objects → error surfaced
   on the card, no fetch; upscale with legacy `factor: '4'` → size 4K; nb3-edit without prompt → error.
2. catalog: the six types exist, stage visual, family banana3, every `image` input accepts `image`
   (`portsCompatible`), `linkCandidates('image','input','visual')` includes all six + light-room + camera-angle.
3. Add-node menu groups (render test or browser): Visuals shows the three sub-headings with 7 / 6 / 2 items; the wire
   wheel from Import Image shows a "Banana 3" slice with 6 chips.
4. store (mocked fetch): nb3-layers run → ONE version with layer 0 picture + n−1 image layers (same as nb3Run today);
   nb3-maps with depth+normals → 2 POSTs, 2 versions routed to their ports; nb3-edit sends `mask` only when `onlyMasked`.
5. saved-project compatibility: an old project with `upscale` params `{factor:'2', detailBoost…}` opens, runs as NB3
   2K, unknown params ignored.
6. no regression: the inspector Banana 3 tab still runs (existing tests for nb3Run keep passing).

---

## 4. Comparison with today's Retouch "Lighting" and "Camera" (screens `dp/07`, `dp/08`)

| | Retouch › Lighting (today) | Light Room (P-dp-1) |
|-|---------------------------|---------------------|
| Model | banana2 (`retouchRun`) | Nano Banana 3, thinking high, guide picture |
| Control | 1 of 18 named setups + free note | up to 8 placed lights: type, position (incl. off-frame), aim, height, front/side/behind, K or hex, power, softness, beam |
| Prompt | "Relight the scene with rembrandt lighting. . Physically…" (F-dp-1) | numbered, structured, empty values omitted |
| Feedback | none before paying | free approximate preview + exact guide view |
| Re-use | no | rig stored per version, presets |

| | Retouch › Camera (today) | Camera Angle (P-dp-2) |
|-|-------------------------|-----------------------|
| Control | shot size + 7 named angles | yaw / pitch / roll / distance / lens / shot per angle, 15 presets incl. OTS, profile, 3/4, Dutch, turnaround |
| Output | 1 version per Apply | up to 8 versions per run, chained for consistency, `angles` image-set port |
| Identity | "same subjects…" only | identity / wardrobe / props / location clauses + subject references + character port |

Recommendation: keep both Retouch ops as the quick path, fix F-dp-1, and give each a "More control → Light Room /
Camera Angle" link (P-dp-8).

## 5. Open questions (to other lanes)
- @ux: `family` sub-slices in the wheel vs your U5 arc design (3 sibling slices for Visuals).
- @graph: lineage uses your `meta.from` (adopted); `saveOutput` naming for NB3 outputs
  (`{name}_relit_{n}`, `{name}_angle-{label}`).
- @director: Camera Angle's `angles` (image-set) → Storyboard Frames `refs` (U10) — same port type you propose?
- @photo: retarget `upscale` (P-dp-5) vs keeping the banana2 node.
