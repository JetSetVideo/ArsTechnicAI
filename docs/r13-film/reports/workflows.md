# R13 — Workflow cartographer: what can feed a Film node, and how

Role: cartographer (read-only). Inventory generated with code, not memory:
`deno run -A --sloppy-imports --import-map=im2.json` on lib/pipeline/catalog.ts, blueprintBridge.ts and addMenuSearch.ts
(scripts + raw dump: ~/.hermes/cache/scratch/r13/carto/dump*.ts, nodes.json). 60 node types, 27 starter blueprints, 9 stages.
No browser walk was run: every claim below cites code. Click counts for current paths come from reading the code, not from a measured walk.

## 0. Findings (IDs)
- **WF1 Film entry today requires `variant.image`** (pipelineStore.ts:1743-1746 `addSceneFromNode`; SceneStrip.tsx:30-38 candidate filter).
  So **video and audio imports cannot enter the film**: non-picture imports store only `meta.url` (+ `meta.poster`) and no `image`
  (components/workshop/nodePanels/importFlow.ts:229-238). The Film node must accept `meta.kind==='video'` (clip, real duration `meta.durationSec`)
  and use `meta.poster` as the thumbnail.
- **WF2 Only the ACTIVE version enters** (pipelineStore.ts:1745 `activeVariant(node)`), one scene per click, fixed 3 s and `cut` (l.1747-1753).
  A 40-picture folder import = 40 nodes'-worth of clicks today, but it is ONE node with 40 versions → today only 1 picture can enter.
- **WF3 Motion/Audio nodes do not make media.** `image-to-video` runs as `image-edit` (catalog.ts:856 exec `banana-image-edit`;
  pipelineStore.ts:2254-2257) → it returns a STILL on a port typed `video`. `dialogue-tts`, `music-gen`, `sfx-gen` are `banana-text`
  (catalog.ts:946/969/991) → text specs. `frame-interpolate`, `stabilize`, `transcode`, `animatic` are `specOnly`. The only real moving-image
  / sound sources are **Import (kind video/audio)** and legacy `video-import`/`audio-import`.
- **WF4 No 'film' anywhere in search, wheel or starters.** rankNodeDefs: "film" → import, generate, image-to-video; "montage" → sequence;
  "timeline" → nothing (dump3.ts). The link wheel = one slice per stage (LinkWheelOverlay.tsx:15-41) + "My workflows" (wheelSlices.ts:519-552);
  there is no separate quick wheel (ChoiceWheel is only mounted by LinkWheelOverlay.tsx:91). No starter ends in sequence/film (§4).
- **WF5 No card context menu exists** (PipelineNodeCard.tsx:1108/1138 `onContextMenu={cancelWire}` only) and the SelectionBar has
  group / ungroup / move-to-stage / delete only (SelectionBar.tsx:13-27). The Info tab's "Add to film" (LayerSystem.tsx:574-577) is the only
  per-card entry → 3 clicks (select card, Info tab, Add to film) for ONE picture.
- **WF6 `outputAll` already models "send every version"** (types/pipeline.ts:308-312; runners.ts:32 "ALL of an import node's / an outputAll
  node's versions"; runQuote.ts:70 same rule). Reuse it for the Film: a wire from an import or an `outputAll` node brings all versions.

## 1. Node types → output → film-eligible (all 60, generated)
Port types: catalog.ts `PICTURE_PORT_TYPES = ['image','image-set','video']` (l.1275); `portsCompatible` (l.1401-1411) lets image ⇄ image-set.
A Film `clips` input typed `any`, or `image-set` + `video` + `audio` + `text` sockets, is needed; `any` passes everything (skill: W7 note), so
prefer explicit ports + an `accepts()` check in completeEdge.

| type | stage | exec | outputs | film-eligible? |
|---|---|---|---|---|
| `moodboard-import` (legacy) | concept | import | images:image-set | legacy; picture(s) yes |
| `moodboard-gen` | concept | banana-image | images:image-set | yes (active version; batch → all) |
| `palette-extract` | concept | local | palette:palette | no (text/data/style feeds other nodes) |
| `style-dna` | concept | manual | style:style | no (text/data/style feeds other nodes) |
| `script-import` (legacy) | script | import | script:script | legacy; no |
| `logline-gen` | script | banana-text | logline:text | no (text/data/style feeds other nodes) |
| `script-gen` (legacy) | script | banana-text | script:script | no (text/data/style feeds other nodes) |
| `dialogue-polish` | script | banana-text | script:script | no (text/data/style feeds other nodes) |
| `prompt-craft` | script | banana-text | prompts:text | no (text/data/style feeds other nodes) |
| `script-breakdown` | script | banana-text | scenes:data | no (text/data/style feeds other nodes) |
| `character-profile` | world | manual | character:character | no (text/data/style feeds other nodes) |
| `character-sheet-gen` | world | banana-image | sheet:image | yes (active version; batch → all) |
| `location-profile` | world | manual | location:location | no (text/data/style feeds other nodes) |
| `location-plate-gen` | world | banana-image | plate:image | yes (active version; batch → all) |
| `prop-design` | world | banana-image | prop:image | yes (active version; batch → all) |
| `model3d-import` (legacy) | world | import | model:3d | legacy; no |
| `shotlist-gen` | storyboard | banana-text | shotlist:shotlist | no (text/data/style feeds other nodes) |
| `storyboard-frame` | storyboard | banana-image | frame:image | yes (active version; batch → all) |
| `animatic` | storyboard | compose | animatic:video | OVERLAP — see §5 |
| `import` | visual | import | out: image/image-set/video/audio/text/3d (params.kind) | yes, by kind: picture/pictures → image clips (all versions); video → clip (meta.url+poster); audio → audio lane; document → caption text |
| `prompt` | visual | author | text:text | caption/title text only (opt-in) |
| `sketch` | visual | author | sketch:image,composite:image | yes (active version; batch → all) |
| `annotate` | visual | author | image:image | yes (active version; batch → all) |
| `generate` | visual | banana-image | out: image or text (params.mode) | yes (active version; batch → all) |
| `image-import` (legacy) | visual | import | image:image | legacy; picture(s) yes |
| `sketch-gen` | visual | banana-image | sketch:image | yes (active version; batch → all) |
| `keyframe-gen` | visual | banana-image | image:image | yes (active version; batch → all) |
| `image-edit` | visual | banana-image-edit | image:image | yes (active version; batch → all) |
| `image-expand` | visual | expand | image:image | yes (active version; batch → all) |
| `nb3-edit` | visual | nb3 | image:image | yes (active version; batch → all) |
| `light-room` | visual | nb3 | image:image | yes (active version; batch → all) |
| `camera-angle` | visual | nb3 | image:image | yes (active version; batch → all) |
| `color-grade` | visual | nb3 | image:image | yes (active version; batch → all) |
| `upscale` | visual | nb3 | image:image | yes (active version; batch → all) |
| `nb3-cutout` | visual | nb3 | image:image | yes (active version; batch → all) |
| `nb3-depth` | visual | nb3 | image:image | yes (active version; batch → all) |
| `edit-time-weather` | visual | nb3 | image:image | yes (active version; batch → all) |
| `edit-character` | visual | nb3 | image:image | yes (active version; batch → all) |
| `edit-restyle` | visual | nb3 | image:image | yes (active version; batch → all) |
| `nb3-layers` | visual | nb3 | image:image | yes (active version; batch → all) |
| `nb3-svg` | visual | nb3 | image:image | yes (active version; batch → all) |
| `video-import` (legacy) | motion | import | video:video | legacy; clip via meta.url (not addable today: no variant.image) |
| `image-to-video` | motion | banana-image-edit | video:video | yes as STILL — port says video but runs as image-edit (pipelineStore.ts:2255) → returns a picture |
| `motion-direction` | motion | banana-text | spec:data | no (text/data/style feeds other nodes) |
| `frame-interpolate` | motion | local | video:video | no (specOnly, not built) |
| `stabilize` | motion | local | video:video | no (specOnly, not built) |
| `audio-import` (legacy) | audio | import | audio:audio | legacy; audio lane only |
| `dialogue-tts` | audio | banana-text | audio:audio | no (text spec only, banana-text → variant.text); audio lane later |
| `music-gen` | audio | banana-text | audio:audio | no (text spec only, banana-text → variant.text); audio lane later |
| `sfx-gen` | audio | banana-text | audio:audio | no (text spec only, banana-text → variant.text); audio lane later |
| `audio-mix` | audio | compose | mix:audio | no (mix sheet text); future audio lane |
| `sequence` | assembly | compose | timeline:timeline | OVERLAP — see §5 |
| `montage-notes` | assembly | banana-text | notes:text | OVERLAP (reads timeline) — see §5 |
| `subtitle-gen` | assembly | banana-text | subtitles:subtitle | caption text → film caption lane (later) |
| `caption-style` | assembly | manual | subtitles:subtitle | caption text → film caption lane (later) |
| `overlay-text` | assembly | manual | overlay:data | title card text (later) |
| `format-profile` | delivery | compose | format:format | downstream of Film (export settings) |
| `transcode` | delivery | local | file:video | no (specOnly, not built) |
| `thumbnail-gen` | delivery | banana-image | thumbnail:image | yes (active version; batch → all) |
| `publish` | delivery | manual |  | no (sink) |

Summary (counted from the table): picture-producing = Import(picture/pictures), Generate(image), sketch, annotate, every edit-family node
(image-edit, image-expand, nb3-edit, light-room, camera-angle, color-grade, upscale, nb3-cutout, nb3-depth, edit-time-weather,
edit-character, edit-restyle, nb3-layers, nb3-svg), moodboard-gen, character-sheet-gen, location-plate-gen, prop-design,
storyboard-frame, sketch-gen, keyframe-gen, thumbnail-gen, image-to-video(still). Real clips: Import(video), video-import(legacy).
Real audio: Import(audio), audio-import(legacy). Caption text: subtitle-gen, caption-style, prompt, generate(mode text), Import(document).

## 2. Multi-version nodes — which versions enter a film
| Source | How versions arise | Today | Proposal (opinion) |
|---|---|---|---|
| Import kind `pictures` / folder | one version per file, added REVERSED so `variants[0]` = first file (skill: W10 Generate note) | active only (WF2) | **ALL**, in file order (reverse the variants array), one group block, equal split (DRAFT F4) |
| Import kind `video` / `audio` | one version per file, `meta.url`, `meta.durationSec` | not eligible (WF1) | all files, each clip at its real duration (trim in/out) |
| Generate batch (lists × pictures) / `variantCount` ≤ 6 (pipelineStore.ts:2253) | N versions per run | active only | **chosen**: default = the versions of the LAST run (`meta.batchRun`), else active; "All versions" toggle = `outputAll` |
| Edit-family / NB3 nodes, batch over an `outputAll` source | one version per input picture | active only | same as Generate: the last batch |
| Image Expand variants (prepend, cap 24) | many | active only | active; "all" via `outputAll` |
| `nb3-layers` | ONE version, layers inside (skill: NB3 note) | flattened picture | flattened picture (layers are not shots) |
| Any node with `outputAll=true` | the port sends every pictured version (types/pipeline.ts:308-312) | ignored by strip | **all** — reuse the flag; same rule as runners.ts:32 |
| Group / subgroup (plate) | members in canvas order | n/a | one block per group, inner order = canvas order (top→bottom, left→right), each member contributes per the rules above |

Rule to implement once (opinion): `filmItemsFrom(source, wire)` = `carriesAll(source) ? pictured(source.variants in creation order) : [front(source)]`
with `carriesAll = execution==='import' || outputAll` — same predicate as runQuote.ts:70 / generatePlan.ts:761, so Run and Film agree.

## 3. 'Send to film' entry points (proposed) with click counts
Counted from a selected/visible card; "Film" = the Film node, auto-created if none exists (opinion: create at the right of the selection,
`newNodeSpot` in lib/pipeline/placement.ts, one undo step).
| # | Entry point | Where (file) | Clicks today | Clicks proposed | Notes |
|---|---|---|---|---|---|
| E1 | Info tab "Add to film" | LayerSystem.tsx:574-577 | 3 (card, Info, button) for 1 picture | 3, but sends the node's whole entry (all versions per §2) | keep for discoverability; rename "Send to film" |
| E2 | Strip "+ Add scene" menu | SceneStrip.tsx:95-115 | 2 per picture | retired with the strip; the Film editor keeps an "Add from canvas" list (2) | |
| E3 | Card context menu (right-click) | none today (PipelineNodeCard.tsx:1108/1138) | n/a | 2 (right-click, "Send to film") | needs a new menu; also "Send to film ▸ Film A / Film B" when >1 Film |
| E4 | Selection bar button | SelectionBar.tsx:13-27 (add `onSendToFilm`) | n/a | 1 after selecting (shift-drag marquee or shift-click) → N cards in canvas order | biggest win for multi-source films |
| E5 | Keyboard shortcut `F` on selection / focused card | workshop window shortcuts | n/a | 1 key | must ignore text fields and `[data-layer-tree]` (skill pitfall) |
| E6 | Group header tools "Send group to film" | flow/GroupToolbar.tsx | n/a | 2 (select plate, button) → one group block (F4) | |
| E7 | Wire: output port → Film input | standard drag; completeEdge | n/a | 1 drag | Film input must accept image/image-set/video/audio/text; group border ports (groupPorts.ts) give whole-plate wires |
| E8 | Link wheel: drop a wire on empty canvas → Montage slice → Film | LinkWheelOverlay.tsx:15-41, linkCandidates catalog.ts:1427 | n/a | drag + 2 clicks (slice, Film) | appears automatically once `film` has a picture/video input; one-option slices commit on wedge click |
| E9 | Drag card(s) onto the Film card / editor band | useDragPreview + drop target on Film card | n/a | 1 drag; drop position = insert index | like useDropIntoGroup; Explorer Library rows dropped on Film = Import + send |
| E10 | Drop files/folder from Finder onto Film | importFlow.ts `filesFromDrop`, `importInto` | n/a | 1 drop → Import node(s) created + wired + entries added | covers "Import folder → Film" in one gesture |

## 4. Starter workflows that end in a Film node (proposal)
Starters: lib/pipeline/blueprintBridge.ts `STARTER_BLUEPRINTS` l.81-721 (27 specs, listed in dump2.ts output); groups `WORKFLOW_GROUPS`
l.723-728 (`retouch|look|create|story`, type at l.51); categories types/blueprint.ts:9. **Append new specs at the END (before l.721)** —
tests/lib/blueprintBridge.test.ts indexes [0]/[1] (skill note). Add a 5th WorkflowGroup `film` ("Make a film") at l.51 + l.723-728.
No current starter contains `sequence`/`animatic`; only `seedStarterFlow` (pipelineStore.ts:2368, `image-to-video`→`sequence` link l.2431) does.
| Proposed id | Nodes → links | Plugs into |
|---|---|---|
| bp-film-from-folder | import(kind pictures) → film | new spec appended before blueprintBridge.ts:721; group `film` |
| bp-film-storyboard | logline-gen → prompt → shotlist-gen → storyboard-frame(outputAll) → film | extends bp-starter-storyboard (l.131-156) pattern; append |
| bp-film-script-shots | import(document) → shotlist-gen → prompt(list of shots) → generate(image, batch) → film | append; Generate batch = all last-run versions (§2) |
| bp-film-mixed | import(pictures) + import(video) + import(audio) → film (audio lane) | append; proves WF1 fix |
| bp-film-board-to-cut | import(pictures) → generate(restyle, batch) → film | append; "same look across a folder" |
| seedStarterFlow | replace `sequence` with `film`, wire storyboard-frame + keyframe-gen + image-to-video into it | pipelineStore.ts:2368-2431 |
Also: "Save as workflow" (customWorkflow.ts `groupToBlueprint` l.165, `borderPortCandidates` l.356) works for free once `film` has typed ports
— a saved group whose border exposes an image-set output shows in the wheel's "My workflows" slice for a Film input (wheelSlices.ts:526).

## 5. Nodes that overlap Film — merge / keep (opinion, based on code)
| Node | What it does today (code) | Recommendation |
|---|---|---|
| `sequence` (catalog.ts:1033, stage assembly, ins clips:video, mix:audio, shotlist) | builds an EDL TEXT from the global `scenes` strip, not from its wires (pipelineStore.ts:2030-2058); errors when strip empty | **MERGE into Film**: Film = sequence with real entries; load converts `sequence` → `film` (entries from `scenes`), keep type `legacy` like script-gen; Film's text output can still emit the same EDL (meta.edl shape l.2054) |
| `animatic` (catalog.ts:684, storyboard, frames:image + shotlist + scratch:audio, specOnly) | never renders; spec text only | **MERGE**: an animatic is a Film of storyboard frames with shotlist durations. Convert on load to `film` with preset "Animatic" (durations from shotlist) |
| `montage-notes` (catalog.ts:1055, banana-text, in timeline) | AI notes on a timeline text | **KEEP**, rewire input to Film's `timeline` output |
| `subtitle-gen` / `caption-style` / `overlay-text` (catalog.ts:1070/1091/1114) | text from script + timeline | **KEEP**, take Film `timeline`; later a caption lane in Film |
| `audio-mix` (catalog.ts:1009) | mix sheet text | **KEEP**; feeds Film audio lane when real audio exists |
| `format-profile` → `transcode` → `publish` (catalog.ts:1133/1154/1201) | delivery chain on timeline | **KEEP** downstream of Film; Film's Export button = the real render (/api/video/create) |
| `image-to-video` (catalog.ts:856) | still on a `video` port (WF3) | **KEEP**, but label honestly or treat its output as a still entry |

## 6. Add-node groups / wheel facts used above
- Add node groups = the 9 stages in order (AddNodeMenu.tsx:64-75 `STAGE_ORDER.map`): Moodboard, Script, World, Storyboard, Visuals, Motion,
  Audio, Montage, Delivery; "My workflows" on top. Film belongs in **Montage** (stage `assembly`) and needs tags
  `film, montage, timeline, cut, edit, sequence, animatic` + French terms in addMenuSearch.ts:18 `FRENCH_SEARCH_TERMS` (`film`, `montage`).
- Link wheel slices = stages that have a candidate for the wire's type (LinkWheelOverlay.tsx:15-41); edit family folds under "Edit ▸"
  (wheelSlices.ts:46-48). A Film with an `image-set` input appears under Montage for any picture wire automatically.
