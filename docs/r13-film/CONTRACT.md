# R13 Film — CONTRACT (binding for lanes UI, EXPORT, WIRING, RETIRE)

Written by lane CORE after landing the model. SPEC.md decisions D1–D12 still rule; this file fixes the code shapes.
Everything below exists and is tested (tests/lib/film-*.test.ts). Change a signature here only through
`artifacts/r13-film/<lane>/proposals.md` → parent.

## 1. Data model — `lib/film/model.ts`
```ts
const FILM_TYPE = 'film'; const FILM_PARAM = 'film';            // node.params.film: FilmDoc
const FILM_MEDIA_PORT = 'media'; FILM_MIX_PORT = 'mix'; FILM_OUT_PORT = 'timeline';
const DEFAULT_FPS = 24; DEFAULT_STILL_SEC = 3; MIN_CLIP_SEC = 0.2; FILM_CARD_W = 560;
type FilmFormat = '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '2.35:1';   // R13 FIX: = sizeForFormat's set
type FilmSource = { kind: 'node'; id: string } | { kind: 'group'; id: string };
type BlockTiming = 'auto' | 'equal' | 'manual';
interface FilmClipTiming { frames?: number; inF?: number; outF?: number }   // stills: frames (manual); videos: in/out
interface FilmEntry {
  id: string; source: FilmSource; timing: BlockTiming;
  frames?: number;                         // equal: block length (frames, videos included)
  clips?: Record<string, FilmClipTiming>;  // keyed by clip key `${nodeId}:${variantId}`
  variantId?: string;                      // pinned exact version (migrated scenes)
  hidden?: string[];                       // clip keys deleted from a multi-clip block
  locked?: boolean;                        // kept out of Fit to target
  transition: string; transitionSec?: number; // transition OUT of the block (catalog TRANSITIONS values)
  note?: string; unwired?: boolean;        // migrated scene whose card has no media output
}
interface FilmDoc { v: 1; fps: number; stillSec: number; entries: FilmEntry[]; format?: FilmFormat; targetSec?: number }
```
Resolved (never stored, built by `layoutFilm`):
```ts
interface FilmClip { key; entryId; nodeId; variantId; media: 'image'|'video'; src; thumb?; label; groupPath: string[];
  sourceFrames?; inF?; outF?; frames; startF; endF; index }           // index into layout.clips
interface FilmBracket { label: string; from: number; to: number }     // indices into block.clips
interface FilmBlock { entryId; entry; index; label; timing; clips: FilmClip[]; brackets; startF; endF; missing: boolean }
interface FilmLayout { fps; totalF; totalSec; blocks: FilmBlock[]; clips: FilmClip[]; minF; stillF }
```
- All times are INTEGER FRAMES at `doc.fps`. Seconds only for display (`timecode.ts`) and export (`meta.film`).
- Border `i` = the edge after `layout.clips[i]`. A border is *inner* when clips i and i+1 share an entry.
- `filmDocOf(node)` returns a frozen default when unset — never mutate; `withFilmDoc(node, doc)` (same node back if same doc).
- Helpers: `clipKey(nodeId, variantId)`, `emptyFilmDoc()`, `isFilmNode(node)`, `minFrames(fps)` (=5 at 24), `stillFrames(doc)`, `newEntryId()`.

### 1.4 Film version (runner) — `lib/pipeline/runners/film.ts`
`meta.film: FilmVersionMeta = { fps, totalSec, format?, clips: [{ nodeId, variantId, entryId, media, src, label, startSec, sec, inSec?, outSec?, transition?, transitionSec? }] }`
(transition sits on the LAST clip of its block), `meta.filmKey` = fingerprint; `text` = cut list. Run on an unchanged
film adds nothing; an empty film errors "This film is empty — wire pictures or clips into it first." Free, ownsBatch.
`filmVersionMeta(layout, format?)` is exported — EXPORT builds its request from it (same shape → `clips[]` of D9).

## 2. Pure functions — `lib/film/**`
**timecode.ts**
- `parseTime(text, fps, current?) → {ok:true, frames, relative} | {ok:false, reason}` — `3`, `3.5`, `0:03.5`, `1:02.3`, `1:02:03.5`, `12f`, `3,5`, `3.5s`; relative `+1` `-0.5` `+3f` need `current` (frames). Rejects empty, garbage, `0:75`, result ≤ 0. Caller keeps the old value, NO filmEdit on reject.
- `formatTime(frames, fps)` → `3.5` / `1:02.3` (tenths) · `formatDuration(frames, fps)` → `3.5 s` / `1:02.3` · `secToFrames`. (`framesToSec` removed — dead, ST-J-9.)

**entries.ts**
- `reconcileFilmEntries(doc, filmId, nodes, edges, newId?) → FilmDoc` — media wire ⇒ one entry per card (appended); wire gone ⇒ that card's entries gone (unwired entries live while the card exists); group gone ⇒ entry gone. Same doc when consistent.
- `consistentFilmNodes(nodes, edges, newId?) → nodes` (same array when consistent).
- `resolveEntries(doc, filmId, nodes, edges, {positionOf?}) → ResolvedEntry[]` `{entry, label, assets: FilmAsset[], brackets, missing}`.
- `sourceVersions(node, pinned?, fromPort?)`, `sourceAssets(node, {pinned?, fromPort?, groupPath?})` — D4: Import (execution 'import') with >1 media versions → all, file order; `outputAll` → last batch (`meta.batchRun` of the newest), oldest first; else active version; pinned → that version. Video = `meta.kind==='video'` or a video `meta.url`; length `meta.durationSec`, thumb `meta.poster`. Unprobed video = timed like a still.
- `isVideoVariant(v)`, `versionName(v)` (meta.name → basename(meta.path/outputPath) → label unless it looks like "v3"; else card title, "+ i" when several), `carriesAllVersions(node)`.

**groupAssets.ts** — `groupCards(nodes, groupId, {positionOf?, skip?}) → {node, path, pathIds}[]` (subgroups expanded in place, reading order: rows within `ROW_TOLERANCE`=80 px, then x); `readingOrder(items)`, `groupExists`, `groupTitle`.

**timing.ts** (every op: `(doc, layout, …) → FilmDoc`, same doc when nothing changes, clamps to min 0.2 s and video source)
- `layoutFilm(doc, resolved) → FilmLayout`.
- `dragBorder(doc, layout, border, deltaF, mode = defaultBorderMode(layout, border))` — inner: roll (block length kept → manual) / ripple; outer: ripple = `resizeBlock`, roll = this block +d, next block −d.
- `defaultBorderMode(layout, border)` ('roll' inner, 'ripple' outer) · `isInnerBorder(layout, border)`.
- `setBorderTime(doc, layout, border, timeF, mode?)` — typed end timestamp (absolute film time).
- `setClipFrames(doc, layout, index, frames, mode='ripple')` — `[`/`]` trims, typed clip length.
- `resizeBlock(doc, layout, entryId, frames)` — auto/equal → equal L; manual → stills scaled; videos fixed (a video-only block trims its last video's out).
- `evenOut(doc, layout, entryId)` · `fitToTarget(doc, layout, targetF)` (unlocked stills only, exact total) · `moveEntry(doc, entryId, toIndex)` · `removeEntry(doc, entryId)` (pure; the store action also drops the wire) · `hideClip(doc, entryId, key)` · `setEntryTransition(doc, entryId, transition, sec?)` · `setEntryLocked` · `setStillSec(doc, sec)` · `setTargetSec(doc, sec?)` (undefined/≤0 = cleared, stored as 0 so a reload never re-seeds) · `reorderFromCanvas(doc, nodes, positionOf?)` · `editPoints(layout)`. (`framesOf` removed — dead.)
- **R13 FIX checked ops (DF1 refuse, never clamp — typed/stepped edits MUST use these; drags keep the clamping ops):**
  `type FilmEditResult = {ok:true, doc} | {ok:false, error}` ·
  `trySetBorderTime(doc, layout, border, timeF, mode?)` ("Ends at"; "Starts at" of clip i = border i−1) ·
  `trySetLength(doc, layout, index, frames, mode='ripple')` (DF2 "Length", `[`/`]`) · `setClipLength(doc, layout, index, frames)` (ripple, clamped) ·
  DF9 `trimVideoIn(doc, layout, index, deltaF)` (⌥-drag START border, ripple, clamped) · `trySetVideoTrim(doc, layout, index, {inF?, outF?})` (source frames) ·
  `isVideoClip(clip)` · `relayoutFilm(prev, doc)` (re-lay `doc` with the clips `prev` shows; = bandModel.relayout).
  On `{ok:false}` never call filmEdit (no undo step); show `error` in the field.

**header.ts** (R13 FIX, ST-J-8 — the ONE copy) — `clipsLabel(n)` ("1 clip"/"6 clips") · `FIT_MIN_PX_PER_SEC = 0.5` ·
`fitPxPerSec(totalSec, widthPx, padPx = 0) → number | null` (DF11 floor 0.5) · `filmHeader(layout, targetSec?) → FilmHeader`
`{clips, clipsText, totalF, totalText, targetF?, targetText?, diffF, status: 'none'|'on'|'over'|'under', diffText?, line}` ·
`fitToTargetLabel(title, targetF, fps)` ("Fitted <title> to 15.0 s").

**format.ts** (R13 FIX, DF3 — the Film owns its frame/target) — `FILM_FORMATS`, `DEFAULT_FILM_FORMAT` ('16:9'), `toFilmFormat(aspect)`,
`runtimeSecOf(length)`, `projectFilmSeed(project) → {format?, targetSec?}`, `seedFilmDoc(doc, seed)` (fills unset fields only),
`filmFormatOf(doc)` (preview, header, export read ONLY this), `filmTargetSecOf(doc)` (≤0 = none), `formatRatio(format)` ('9 / 16'),
`setFilmFormat(doc, format)` + `setFilmFormatLabel(title, format)` ("Set <title> frame to 9:16").
The store seeds format/target from the open project on `addNode('film')`, a NEW Film in `addToFilm`, and in `loadedGraph`
(migration + any Film without them) — never an undo step.

**playhead.ts** — `clipAt(layout, tSec) → {clip, index, localSec, videoSec?} | null` (`videoSec` = `<video>.currentTime`), `nextClipStart(layout, tSec)`, `prevClipStart(layout, tSec)` (J/L).

**migrate.ts** — `migrateFilm(nodes, edges, scenes, {newId?, positionOf?}) → {nodes, edges, scenes: [], changed, notice?}` (R13 FIX ST-J-4: shot-list wires dropped, text-card scenes skipped (no empty block) and non-default sequence settings are named in `notice`, toasted once by loadedGraph; the sequence `defaultTransition`/`transitionDuration` go onto its wire blocks); `mediaOutputOf(node)` (first output port that fits `media`); `LEGACY_SEQUENCE_TYPE`.

**layout.ts** — `filmLayoutOf(film, nodes, edges, positionOf?)`, `selectFilmLayout(state, filmId, positionOf?)` (memoised, SAME object while nothing visible changed), `layoutKey(layout)`.
**useFilmLayout.ts** — `useFilmLayout(filmId): FilmLayout | undefined` — THE way the UI reads a film (cheap selector, `nodePosition` for group order). R13 FIX: `useFilmFormat(filmId): FilmFormat`, `useFilmTargetSec(filmId): number | undefined` — the ONLY frame/target reads (no project fallback).

## 3. Store actions — `stores/pipelineStore.ts` (each = ONE undo step, own label)
| Action | History label |
|---|---|
| `filmEdit(filmId, label, (doc, layout) => FilmDoc): boolean` — false + no step when the op returns the same doc | the `label` you pass. Use: `Trimmed <clip> to <formatDuration>`, `Rolled <a> / <b>`, `Resized <block> to <d>`, `Evened out <block>`, `Fitted Film to <d>`, `Moved <block>`, `Removed <clip> from <film>` (hideClip), `Set <block> transition to <name>`, `Set still length to <d>`, `Reordered Film from canvas`, `Set Film target to <d>` |
| `addToFilm(sources: FilmSource[], {filmId?, index?}) → {filmId, added} \| null` | `Added N clip(s) to <Film title>` |
| `addGroupToFilm(groupId, {filmId?, index?})` | same |
| `removeFilmEntry(filmId, entryId)` (drops the card's wire when it was its last block) | `Removed <block label> from <Film title>` |
| R13 FIX `addFilmExport(filmId, variant)` — the export's video version (replaces a raw `addVariant`) | `Exported <Film title> to <file name>` |
| Film run (runner adds a version) — an unchanged Film writes nothing (no runKey stamp) | `Updated the <Film title> timeline` |
| `loadSnapshot` | `Restored saved version “<name>”` |
| wire into / out of `media` (completeEdge, removeEdge, delete card) | existing `Linked X to Film` / `Removed a link` — the entry change is in the SAME step (filmSync) |
| `addSceneFromNode(nodeId)` (Info tab "Add to film") | now = `addToFilm([{kind:'node', id}])` |
- Target rule (D10) inside addToFilm: `opts.filmId` > selected Film (`selectedId`) > last Film used (addToFilm/filmEdit/removeFilmEntry) > the only Film > NEW Film (`FILM_CARD_W` wide, `freeSpot` 120 px right of the sources). Cards without a picture/video output are skipped with an info toast; returns null if nothing fits.
- Loading (cache, disk, `loadSnapshot`) runs `migrateFilm` + reconcile inside `loadedGraph` BEFORE `set` → 0 undo steps; `scenes` stays in state/persist/sync, always `[]` after a load.
- `sequence` is `legacy` (never offered); runNode on a stray one errors. The demo seed now adds `film`.
- `PipelineNodeDef.defaultWidth` (new, types/pipeline.ts) → `addNode` / `spawnLinkedNode` set `width`.
- runNode does not flatten/fetch pictures for Film cards.
- R13 FIX DF5: `isUpToDate(film)` = `variants[0].meta.filmKey === layoutKey(filmLayoutOf(film, nodes, edges))` (group members count).
- R13 FIX SB-J1: a new Film from `addToFilm` gets `height: def.defaultHeight` too.
- R13 FIX DF10: Import pictures play by import batch (`importOrder`, entries.ts; batches split by `createdAt` gaps > 1 s), so a later import appends.

## 4. Ports
- `'media'` in `PipelinePortType`. `portsCompatible(from, 'media')` true only for `image`, `image-set`, `video` (and `'any'`/`'media'` by the generic rules). Edge `type` stays the SOURCE type (`image-set` etc.).
- `linkCandidates('image'|'image-set'|'video', 'input', …)` now include `film` (Montage slice); `sequence` never.
- Port word / colour for `media` are NOT set yet (WIRING: `wireRefusal.ts` PORT_WORDS `media: 'picture or video'`, `geometry.ts` PORT_COLORS `media`).

## 5. UI registration slots
- `components/workshop/nodePanels/FilmPanel.tsx` (STUB, owned by UI from now): `registerNodePanel('film', { Panel, replaceForm: true, ownsRun: false, Card })`. `Card` is drawn inside `.nodePreview` (position absolutely; prefix rules to beat `.nodePreview img {object-fit: cover}`). Card note chip: `registerCardNote('film', C)` (optional).
- The UI reads ONLY `useFilmLayout(id)` + `filmDocOf(node)`, writes ONLY via `filmEdit` / `addToFilm` / `addGroupToFilm` / `removeFilmEntry`. Commit on gesture END (drag end, Enter/blur) — preview during a drag with a local layout from `layoutFilm(op(doc, layout), …)` or `dragBorder` on a local copy, never a store write per move.
- Dock editor open state: keep it in a UI-owned store (`components/workshop/film/filmEditorStore.ts`), not pipelineStore.
- Required data attributes (judges/tests): `[data-film-band]` (band root, `data-film-id`), `[data-film-block]` (`data-entry-id`), `[data-film-clip]` (`data-clip-key`, `data-clip-index`), `[data-film-border]` (`data-border-index`, `data-border-mode="roll|ripple"`), `[data-film-timestamp]` (`data-border-index`), `[data-film-playhead]`, `[data-film-play]`, `[data-film-editor]` (dock, also `data-canvas-overlay`), `[data-film-total]`, `[data-film-bracket]`, `[data-film-ribbon]` (WIRING, `data-group-id`, `data-film-id`), `[data-film-chip]` (Import "▶ Make a film").

## 6. Ownership for the next unit (exactly one lane per file)
| Lane | Files |
|---|---|
| **UI** | `components/workshop/film/**` EXCEPT `film/export/**` and `film/links/**`; `components/workshop/nodePanels/FilmPanel.tsx` |
| **EXPORT** | `pages/api/video/create.ts`, `lib/media/filmRender.ts` (new), `components/workshop/film/export/**`, tests `tests/lib/film-render-plan.test.ts` |
| **WIRING** | `lib/pipeline/addMenuSearch.ts`, `lib/pipeline/wheelSlices.ts`, `components/workshop/flow/GroupToolbar.tsx` (call `usePipelineStore.getState().addGroupToFilm(id)` directly — no WorkshopFlow prop), `components/workshop/SelectionBar.tsx`, `components/workshop/LayerSystem.tsx` (Add to film → `addToFilm`), the Import chip "▶ Make a film" in a new file `components/workshop/film/links/MakeFilmChip.tsx` registered with `registerCardNote('import', …)` (Import has no card note today; ImportNodePanel.tsx untouched), `components/workshop/flow/useFilmShortcuts.ts` (new: F, N, /), `lib/pipeline/blueprintBridge.ts` (2 starters at the END), `components/workshop/film/links/**` (ribbons, drop plate/card onto Film), `components/workshop/flow/wireRefusal.ts`, `components/workshop/geometry.ts` (PORT_COLORS only), `components/workshop/flow/GroupPorts.tsx` (only if plates drag out) |
| **RETIRE** | `components/workshop/SceneStrip.tsx` (delete), `components/workshop/WorkshopFlow.module.css` (sceneStrip block only), `components/workshop/flow/useViewGlide.ts`, `components/workshop/flow/PendingWireHint.tsx`, `components/workshop/flow/LinkWheelOverlay.tsx` (strip clamps), `lib/pipeline/viewFit.ts` + `lib/pipeline/wireGesture.ts` (comments), `components/layout/AppShell.tsx` (onboarding text), `components/workshop/WorkshopOverview.tsx` (`scenes` prop), `tests/stores/sceneReorder.test.ts`, `tests/lib/r12-wire-fix.test.ts` (strip cases) |
| **PARENT (hub)** | `components/workshop/WorkshopFlow.tsx`, `stores/pipelineStore.ts`, `lib/pipeline/catalog.ts`, `types/pipeline.ts`, `components/workshop/nodePanels/index.ts`, `lib/pipeline/runners/index.ts`, `lib/film/**` + `lib/pipeline/{filmSync,nodes/film,runners/film}.ts` (CORE; changes via proposals) |
WIRING note: `registerCardNote` holds ONE note per type — the chip file must be imported once (from `useFilmShortcuts.ts` or FilmGroupLinks) since nodePanels/index.ts is hub; or ask the parent to add `import '../film/links/MakeFilmChip'` there.

### Hub hooks the parent wires (exact anchors in components/workshop/WorkshopFlow.tsx)
1. **Dock editor** — replace `{/* Film order — ordered scenes of the final video */}\n          <SceneStrip />` with `<FilmEditorDock />` (UI, `components/workshop/film/FilmEditorDock.tsx`) and drop `import { SceneStrip } from './SceneStrip';` (RETIRE deletes the file; parent swaps the mount in the same step).
2. **Ribbons** — after the `<EdgeLayer … pendingWire={wire.drawnWire}\n            />` element (scene space): `<FilmGroupLinks nodes={nodes} />` (WIRING, `components/workshop/film/links/FilmGroupLinks.tsx`).
3. **Shortcuts** — one call `useFilmShortcuts({ sel, wire })` next to the other hooks before `return (` (WIRING, `flow/useFilmShortcuts.ts`; ignore events inside `[data-film-band]`, inputs, `[data-layer-tree]`).
4. `scenes` selector at WorkshopFlow.tsx:56 → removed with RETIRE's WorkshopOverview prop change (parent edit).
5. After RETIRE: parent removes `stripOpen/toggleStrip/removeScene/moveScene/reorderScene/updateScene` from the store (only SceneStrip + sceneReorder test use them); `scenes` key stays.

_Ownership check (CORE, scripted over this table): 0 files owned by two lanes; every listed path exists except the four
new ones a lane creates (lib/media/filmRender.ts, tests/lib/film-render-plan.test.ts, film/links/MakeFilmChip.tsx,
flow/useFilmShortcuts.ts)._
