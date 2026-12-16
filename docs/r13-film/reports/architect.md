# R13 Film node — ARCHITECT map (read-only, 2026-12-16)

All claims cite file:line in /Users/macmax/Desktop/ArsTechnicAI. "Opinion:" marks a recommendation.

## Top findings
- **A1 No group→node wire exists.** `PipelineEdge` is node→node only (types/pipeline.ts:348-355). Group border widgets are
  drawn from node→node edges that cross plates (lib/pipeline/groupPorts.ts:1-12, `crossingOf` :70) and only toggle
  bundling on click (components/workshop/flow/GroupPorts.tsx:63 pointerdown stopped, :69-72 `setGroupPortsOpen`).
  No `startEdge` caller targets a group (only cards: PipelineNodeCard.tsx:597,712; GenerateInputList.tsx:79; addSlot.tsx:79,84).
- **A2 `/api/video/create` has ZERO client callers** (grep: only pages/api/video/create.ts:2,144). It takes data-URL
  frames only (:74-77), ONE duration for all (:97), and `fade` vs `none` build the IDENTICAL filter (:108-110 → no
  transition is ever rendered). Output goes to public/exports (:65), not /generated. No video-clip input.
- **A3 Images can't wire into a video port.** `sequence.clips` is `type:'video', multi` (catalog.ts:1037-1039) and
  `portsCompatible` has no image→video rule (catalog.ts:1401-1411). Film needs a new `'media'` port type
  (types/pipeline.ts:24-29) with image|image-set|video→media rules; `'any'` would accept text/shotlists (catalog.ts:1403).
- **A4 The "quick wheel" is only the link wheel**: ChoiceWheel is mounted only by LinkWheelOverlay.tsx:91, and an empty
  canvas press opens it only with a pending wire (lib/pipeline/wireGesture.ts:56-61). Slices are one per STAGE
  (LinkWheelOverlay.tsx:15-38) → Film (stage `assembly`, catalog.ts:276) lands in the existing "Montage" slice: slice
  count (max 9, wheelSlices.ts:5) is unchanged.
- **A5 Migration has 3 load sites, one bypasses `loadedGraph`.** Cache load (pipelineStore.ts:714-721) and disk load
  (:737-744) pass nodes/edges through `loadedGraph` (:415-419) but set `scenes` raw beside it; `loadSnapshot` (:805-812)
  sets nodes+scenes with NO `loadedGraph` at all (pre-existing gap: script-gen cards also skip conversion there).

## 1. Reuse map (F1-F6)
| Item | Reuse (file:line) |
|---|---|
| F1 node def | New builder `lib/pipeline/nodes/film.ts` (`NodeDefBuilder(kit)`), merged in catalog.ts:1232-1237 `external` block. Pattern: `sequence` def catalog.ts:1033-1052 (TRANSITIONS catalog.ts:194-200 for transition select). |
| F1 add menu | flow/AddNodeMenu.tsx (211 l.) reads catalog; French terms map lib/pipeline/addMenuSearch.ts:30-47 (`montage: ['sequence']` :46 → add `'film'`; add `film`, `timeline`, `animatique`); English synonyms via def `tags`. |
| F1 wheel | `linkCandidates` catalog.ts:1427-1465 (skips `def.legacy` :1435) → `linkWheelSlices` LinkWheelOverlay.tsx:15; nothing to add if Film's input is `media`. |
| F1 run | `registerRunner('film', fn, {ownsBatch:true})` lib/pipeline/runners.ts:101; import in runners/index.ts:1-11. Without it the generic compose branch adds a spec version (pipelineStore.ts:2031). EDL text code to move: sequence branch pipelineStore.ts:2033-2060. |
| F1 panel/card | `registerNodePanel('film', {Panel, replaceForm:true, ownsRun:true, Card})` nodePanels/registry.tsx:18-33 (`Card` drawn inside `.nodePreview` :24-26); chip line `registerCardNote` :44. |
| F2 wires | `startEdge/completeEdge` pipelineStore.ts:1519-1600; multi inputs keep every edge (`input?.multi` :1578); loop guard `wouldCloseLoop` :1586; ports via nodePorts.ts:85-112 (`nodePorts/findPort`); wire order helper `moveInputWire` adaptivePorts.ts:159. |
| F2 assets per wire | `RunContext.inputs` (raw upstream node + versions per wire) runners.ts:57-79; picture of a port `portPicture` nodePorts.ts:215; active version `activeVariantIn` lineage.ts:67; video file = `meta.url`, `meta.durationSec`, `meta.poster` (importFlow.ts:229-238, ffprobe pages/api/import/file.ts:125-134). |
| F2 groups | `groupMembers` (subgroups included) groupTree.ts:52; `groupTree` :111; `foldedDeck` :437 (deck order); `groupInfo` :57; plate title `clusterTitle`. |
| F2 legacy entry point | "Add to film" LayerSystem.tsx:574-578 → `addSceneFromNode` pipelineStore.ts:1743-1756. |
| F3/F4 timing | none exists: SceneRef has one `duration` per frame (types/pipeline.ts:375-383). New pure lib/film/*. |
| F5 render | pages/api/video/create.ts (ffmpeg path lib/media/ffmpegPath via :24-27). |
| Undo | label `describeEdit` pipelineStore.ts:506-551 (param edit → "Edited Film" :545; `scenes` → "Updated the film strip" :548); grouping 160 ms :483; `graphEdited` :597-598 (scenes is undo-tracked). |
| Persistence | `buildPersistPayload` pipelineStore.ts:442-452, dirty-check :2650-2662, sync `PIPELINE_KEYS` lib/sync/bundle.ts:43 (`scenes` included). Film lives in `node.params` → persisted/synced with nodes for free. |
| Lineage | versions carry `meta.from` (lineage.ts:49 `metaFromOf`); runner `addVersion({..., from})` runners.ts:65 gives "Made from" per clip. |

## 2. Data model (proposal)
```ts
// lib/film/model.ts  (node.params.film: FilmDoc; node type 'film', stage 'assembly', execution 'compose')
type FilmSource = { kind:'node'; id:string; port?:string; edgeId?:string } | { kind:'group'; id:string };
interface FilmAsset { nodeId:string; variantId?:string; media:'image'|'video'; sec?:number; inSec?:number; outSec?:number }
interface FilmEntry { id:string; source:FilmSource; durationSec:number; manual:boolean;
  assets?: FilmAsset[];            // snapshot ONLY when manual (keys the manual times); auto = resolved live
  transition:string; transitionSec?:number; note?:string }
interface FilmDoc { v:1; entries:FilmEntry[]; fps:number; format:'16:9'|'9:16'|'1:1'; defaultStillSec:number }
```
- Inputs: `media` (type 'media', multi), `mix` (audio, optional) → 2 inputs, not adaptive (`ADAPTIVE_MIN_OPTIONAL=4`,
  adaptivePorts.ts:18). Output `timeline` (type exists, types/pipeline.ts:27).
- **Entries follow wires** in one pure `reconcileFilmEntries(doc, edgesInto, groupLinks)` (lib/film/entries.ts), applied by
  `installFilmSync(store)` = a clone of `installPromptGraphSync` (promptTagsSync.ts:50-73: same-tick setState, re-entrancy
  guard, skips while `isLoadingProject`) → wire added ⇒ entry appended; wire removed ⇒ its entry removed; both in the
  wire's own undo step (undo groups writes within 160 ms, pipelineStore.ts:483,634).
- **Group link (A1)**: Opinion: do NOT add group edges (every edge reader assumes node ids). Store the link as a Film entry
  `source:{kind:'group'}` (params only), created by dropping a plate's out-widget / group toolbar "Add to film" onto the
  Film card; drawn as a ribbon by a Film-owned overlay. Assets = `groupMembers` (groupTree.ts:52) with a picture/video
  active version, ordered by canvas position (y, then x) — resolved at read time so new members join.
- **Timing (pure, lib/film/timing.ts)**: `blockTimes(entry, assets)` = manual ? entry.assets[i].sec (missing → share of
  the rest) : `durationSec / N`. `dragOuterBorder` rescales a manual block proportionally (auto stays auto).
  `dragInnerBorder(i, t)` / `setAssetTime` ⇒ `manual=true`, snapshot assets, clamp ≥ min 0.1 s, total preserved.
  "Reset to equal" ⇒ manual=false. `layout(doc) → {start,end}` per entry/asset for band + player + render.
- **Video clips**: an asset with `media:'video'` has a real length (`meta.durationSec`); its span = `outSec-inSec`
  (trim = in/out, never stretch); a group block holding videos splits only the stills equally around the clips' fixed
  lengths (opinion). Unknown duration (no ffprobe) → treated as a still until probed.
- `timecode.ts`: parse `12`, `12.5`, `0:12.5`, `1:02.3` → seconds; format `m:ss.f`.

## 3. Migration (scenes + sequence → Film)
- Pure `migrateFilm(nodes, edges, scenes) → {nodes, edges, scenes:[]}` (lib/film/migrate.ts): one Film node per project
  from `scenes` (SceneRef → entry `{source:{kind:'node',id:nodeId}, durationSec, transition, note, assets:[{variantId}]}`,
  manual=true to keep the exact version), plus every `sequence` node converted in place (same id/position, `clips`
  edges → `media`, `mix` kept, `defaultTransition` → entries). Scenes without a wire get a `source.kind:'node'`
  entry flagged `unwired` so nothing is lost.
- Where: extend `loadedGraph(rawNodes, rawEdges, rawScenes)` (pipelineStore.ts:415) and use its result at :714-721,
  :737-744 and (fixing A5) :805-812. Load sets happen while `isLoadingProject` → the undo subscriber resets instead of
  recording (pipelineStore.ts:2663-2668), so no undo step. Mark `sequence` `legacy:true` (types/pipeline.ts:134) so it is
  never offered (catalog.ts:1435). Keep `scenes` in types/persist/sync (bundle.ts:43) read-only for old drafts.
- Opinion: merge `sequence` into Film; keep `animatic` (storyboard, spec-only plan, catalog.ts:684-700) as is.

## 4. Player + export feasibility
- Preview = client only: rAF clock + pure `clipAt(layout, t)` (lib/film/playhead.ts) → one `<img>`/`<video>` pair
  (crossfade by opacity for dissolve/fade); video: `currentTime = inSec + local` on switch. No server, no cost.
- Export gaps in /api/video/create (A2): data URLs only (:74-77), single duration (:97), fake fade (:108-110), no video
  inputs, mp3-only audio assumption (:86-87), output /exports (:65). **Smallest change**: accept
  `clips:[{src, kind:'image'|'video', sec, inSec?, outSec?, transition?}]` alongside legacy `frames`; resolve `/generated/<name>`
  to `public/generated` with the existing name guard (`isGeneratedName`, lib/storage/generatedFiles.ts:26), per-clip `duration` in the concat file for stills;
  videos pre-cut to normalised segments (`-ss/-t`, scale/pad/fps) then concat; transitions v1 = cut + dissolve/fade via
  `xfade` (others render as cut, listed in the response `degraded`). Put the arg building in a pure
  `lib/media/filmRender.ts` so vitest covers it without ffmpeg.

## 5. Risks
- Card height: band face inside `.nodePreview` (registry.tsx:24); default height = max(200, `portFloor`) nodeSizing.ts:59.
  A band needs a wide card: set default `width` in the def; check `.nodePreview img {object-fit:cover}` beats face rules (skill note).
- Wheel: no new slice (A4); Montage slice grows by one row — fine under `WHEEL_FLAT_MAX=6` (wheelSlices.ts:51) unless
  assembly already has ≥6 media-accepting types (check in test).
- Overlay retirement — every reference: mount WorkshopFlow.tsx:16,436; `scenes` selector :56 → WorkshopOverview :262
  (prop declared WorkshopOverview.tsx:15, unused); `[data-film-strip]` bottom-clamps in useViewGlide.ts:27-28,
  PendingWireHint.tsx:30-36, LinkWheelOverlay.tsx:64-72 (all `?.`-guarded → degrade to full height); comments
  viewFit.ts:3, wireGesture.ts:134; CSS WorkshopFlow.module.css:97-99,2140-~2260; onboarding text AppShell.tsx:266;
  "Add to film" LayerSystem.tsx:574-578; toolbar z-order note (strip z 45, skill).
- Tests that pin it: tests/stores/sceneReorder.test.ts (store actions — keep actions or delete test), tests/lib/r12-wire-fix.test.ts:129,183
  (strip-aware placement/fit, pure — keep passing with strip absent), tests/lib/sync.test.ts:46,52 (`scenes` in bundle — keep key).
- Run All: Film must never be paid / never re-version when unchanged (runQuote `cardRuns`, `meta.runKey`) — give the runner a fingerprint.

## 6. Lanes (disjoint ownership)
- **L1 CORE (pure)**: lib/film/{model,timing,timecode,entries,groupAssets,migrate,playhead}.ts, lib/pipeline/nodes/film.ts,
  lib/pipeline/runners/film.ts, lib/pipeline/filmSync.ts (`installFilmSync`).
- **L2 CARD+EDITOR UI**: components/workshop/film/{FilmCard,FilmBand,FilmPanel,FilmPlayer,TimeField}.tsx + Film.module.css,
  components/workshop/nodePanels/FilmPanel.tsx (registration only).
- **L3 EXPORT**: pages/api/video/create.ts, lib/media/filmRender.ts, components/workshop/film/useFilmExport.ts.
- **L4 WIRING/GROUPS/MENUS**: lib/pipeline/addMenuSearch.ts, components/workshop/flow/GroupToolbar.tsx ("Add to film"),
  components/workshop/flow/GroupPorts.tsx (drag out-widget → Film), components/workshop/film/FilmGroupLinks.tsx (ribbon overlay),
  components/workshop/LayerSystem.tsx (Add to film → nearest/new Film node).
- **L5 MIGRATION+RETIRE**: delete SceneStrip.tsx; WorkshopFlow.module.css sceneStrip block; flow/useViewGlide.ts,
  flow/PendingWireHint.tsx, flow/LinkWheelOverlay.tsx (strip clamps), viewFit.ts/wireGesture.ts comments,
  components/layout/AppShell.tsx:266, WorkshopOverview.tsx, tests sceneReorder/r12-wire-fix edits.
- **PARENT-owned hub sections**: stores/pipelineStore.ts (`loadedGraph` + 3 load sites, sequence branch removal,
  `installFilmSync` call after :2674, `addSceneFromNode` redirect), lib/pipeline/catalog.ts (merge block :1232-1237,
  `portsCompatible` media rules :1401, `sequence.legacy`), types/pipeline.ts (`'media'` in PipelinePortType :24),
  runners/index.ts, nodePanels/index.ts, components/workshop/WorkshopFlow.tsx (unmount strip + mount FilmGroupLinks),
  flow/EdgeLayer.tsx only if ribbons must share the wire layer, lib/pipeline/groupPorts.ts (untouched unless widgets drag).
- **vitest to add**: tests/lib/film-timing.test.ts, film-timecode.test.ts, film-entries.test.ts (wire add/remove, group
  block, members join/leave), film-migrate.test.ts (scenes+sequence → Film, no undo step, snapshot path),
  film-playhead.test.ts, film-render-plan.test.ts (filmRender args: per-clip durations, video cuts, /generated paths
  rejected outside public/generated), film-wiring.test.ts (store: completeEdge image/video → media, entry in same undo
  step, `portsCompatible('text','media')` false), film-catalog.test.ts (Add menu "film/montage/timeline", wheel Montage
  slice, `sequence` not offered).
