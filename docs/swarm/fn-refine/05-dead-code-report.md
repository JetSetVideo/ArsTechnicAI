# 05 — Dead-Code Report (Agent 05)

> Round: fn-refine · 2026-12-04  
> Mode: **REPORT ONLY** — no deletions performed. Removals require explicit user yes → `surgeon` (one path/symbol at a time).  
> Source inventory: `01-function-inventory.md` §2.4  
> Contracts cross-check: `01-function-contracts.md` (none of these symbols are contract-listed)

## Method

Scopes searched (per roster): `lib/`, `stores/`, `hooks/`, `services/`, `pages/`, `components/`, `types/`, `middleware/`, `scripts/`, `tests/`.

Primary command pattern (word-boundary, text mode for binary-tainted files):

```bash
rg -n --text --glob '!**/node_modules/**' --glob '!**/.next/**' -e '\bSYMBOL\b' \
  lib stores hooks services pages components types middleware scripts tests
```

Also checked:

- Dynamic `import('…')` / string path registries for candidate modules
- Barrel re-exports (`lib/search/index.ts` defines symbols in-place; no other barrels re-export the orphans)
- Name collisions (same identifier, different binding)
- `01-function-contracts.md` for contract-listed public API

**Caveat:** `lib/storage/local.ts` contains **1 NUL byte**, so default `rg` treats it as binary and can miss `bucketUsage`. Re-verify with `--text` (done below).

---

## Summary counts by class

| Class | Count | Meaning |
|-------|------:|---------|
| **SAFE_INTERNAL** | 2 | Unexported helper, 0 callers — safest symbol-only deletes |
| **SAFE_EXPORT_ORPHAN** | 38 | Exported, 0 external callers — deletion candidates after yes |
| **KEEP_PUBLIC_API** | 9 | Leave in place (live sibling API, UI freeze, or write-side of live module) |
| **FALSE_POSITIVE** | 1 | Inventory “0 callers” claim is wrong |
| **Total re-verified** | **50** | All §2.4 candidates |

False-positive *noise* (name collisions / substring traps) that did **not** change deadness of the listed export:

| Trap | Effect |
|------|--------|
| `-F useAuth` | Matches `useAuthStore` widely; `\buseAuth\b` → definition only (still orphan) |
| `clearQueue` | Local fn in `lib/studio/ui/app.ts` ≠ `lib/sync/offlineQueue.clearQueue` (export still orphan) |
| `missingKeys` | Local const in `lib/studio/server.ts` ≠ `lib/draw/i18n.missingKeys` (export still orphan) |

No dynamic-import or string-registry reachability found for any §2.4 orphan module/symbol. No contract listing.

---

## Classification table

| Symbol | Defined at | Ext. callers | Class | Notes |
|--------|------------|-------------:|-------|-------|
| `c` | `lib/draw/brush/presets.ts:80` | 0 | **SAFE_INTERNAL** | Curve helper never invoked; presets use object literals |
| `blobToBuffer` | `lib/modules/ingest/import-file.ts:39` | 0 | **SAFE_INTERNAL** | Sibling `blobToDataUrl` **is** used; module is registered |
| `addProjectParentChildPatch` | `lib/project/hierarchy.ts:6` | 0 | **SAFE_EXPORT_ORPHAN** | Stub body; **entire file** unimported |
| `computeProjectRelations` | `lib/project/hierarchy.ts:22` | 0 | **SAFE_EXPORT_ORPHAN** | Same orphan file; depth loop can hang on cycles |
| `buildPaginatedResponse` | `lib/api/pagination.ts:35` | 0 | **SAFE_EXPORT_ORPHAN** | `parsePagination` is live |
| `requireCreator` | `lib/auth/permissions.ts:24` | 0 | **KEEP_PUBLIC_API** | Thin `hasRole` alias; kit used via `hasRole` / `isOwnerOrRole` |
| `requireAdmin` | `lib/auth/permissions.ts:28` | 0 | **KEEP_PUBLIC_API** | Same |
| `requireSuperAdmin` | `lib/auth/permissions.ts:32` | 0 | **KEEP_PUBLIC_API** | Same |
| `getAnchorCanvasPosition` | `lib/canvas/anchors.ts:66` | 0 | **SAFE_EXPORT_ORPHAN** | File live via `getAnchorColor` / `getDefaultAnchorsForItem` |
| `screenToCanvasPoint` | `lib/canvas/viewport.ts:19` | 0 | **SAFE_EXPORT_ORPHAN** | File live via `viewportToCenterItem` |
| `exceedsDragThreshold` | `lib/canvas/viewport.ts:34` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `pathErrorStatus` | `lib/expand/api.ts:107` | 0 | **SAFE_EXPORT_ORPHAN** | File live via `canUseLocalPaths` / `listPictures` |
| `getProfileById` | `lib/formats/profiles.ts:170` | 0 | **SAFE_EXPORT_ORPHAN** | **Whole file** unimported (`FORMAT_PROFILES` too) |
| `listProfilesByPlatform` | `lib/formats/profiles.ts:174` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `exportProfilesAsJson` | `lib/formats/profiles.ts:178` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `generateWaveform` | `lib/media/audio.ts:33` | 0 | **SAFE_EXPORT_ORPHAN** | `probeAudio` **is** used by `processor.ts` |
| `transcodeAudio` | `lib/media/audio.ts:54` | 0 | **SAFE_EXPORT_ORPHAN** | Same file |
| `generateVideoPreview` | `lib/media/video.ts:54` | 0 | **SAFE_EXPORT_ORPHAN** | `probeVideo` / thumbnail path used by processor |
| `transcodeVideo` | `lib/media/video.ts:76` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `startWorker` | `lib/queue/worker.ts:167` | 0 | **SAFE_EXPORT_ORPHAN** | Module never imported outside itself |
| `stopWorker` | `lib/queue/worker.ts:185` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `processNextJob` | `lib/queue/worker.ts:15` | 1 internal | **FALSE_POSITIVE** | Called by `startWorker` (line 174); not zero-ref |
| `cacheDelPattern` | `lib/redis.ts:42` | 0 | **SAFE_EXPORT_ORPHAN** | `cacheGet`/`cacheSet`/`cacheDel` live |
| `searchFullText` | `lib/search/fulltext.ts:3` | 0 | **SAFE_EXPORT_ORPHAN** | Entire module unimported |
| `indexDocument` | `lib/search/index.ts:48` | 0 | **KEEP_PUBLIC_API** | Write API for live `unifiedSearch` (empty index today) |
| `indexDocuments` | `lib/search/index.ts:53` | 0 | **KEEP_PUBLIC_API** | Same |
| `removeDocument` | `lib/search/index.ts:60` | 0 | **KEEP_PUBLIC_API** | Same |
| `clearIndex` | `lib/search/index.ts:171` | 0 | **KEEP_PUBLIC_API** | Same |
| `scheduleReindex` | `lib/search/index.ts:180` | 0 | **KEEP_PUBLIC_API** | Same |
| `updateAssetEmbedding` | `lib/search/vector.ts:45` | 0 | **SAFE_EXPORT_ORPHAN** | Entire module unimported |
| `searchByVector` | `lib/search/vector.ts:64` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `bucketUsage` | `lib/storage/local.ts:196` | 0 | **SAFE_EXPORT_ORPHAN** | Confirm with `rg --text`; file has NUL byte |
| `enqueueSync` | `lib/sync/offlineQueue.ts:57` | 0 | **SAFE_EXPORT_ORPHAN** | `flushQueue`/`hasPendingSync`/`queueSize` live |
| `clearQueue` | `lib/sync/offlineQueue.ts:130` | 0 | **SAFE_EXPORT_ORPHAN** | Not the studio local `clearQueue` |
| `getExtension` | `lib/utils/mime.ts:8` | 0 | **SAFE_EXPORT_ORPHAN** | `getMimeType`/`mimeToAssetType` live |
| `getPreset` | `lib/draw/brush/presets.ts:232` | 0 | **SAFE_EXPORT_ORPHAN** | `BRUSH_PRESETS`/`cloneBrush` live |
| `surfaceRect` | `lib/draw/doc/surfaces.ts:71` | 0 | **SAFE_EXPORT_ORPHAN** | Other surface exports live |
| `copySurfaces` | `lib/draw/doc/surfaces.ts:76` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `missingKeys` | `lib/draw/i18n.ts:527` | 0 | **SAFE_EXPORT_ORPHAN** | Not studio’s local `missingKeys` |
| `nearestWeight` | `lib/draw/text/fonts.ts:83` | 0 | **SAFE_EXPORT_ORPHAN** | Other font exports live |
| `optionalExport` | `lib/draw/ui/modules.ts:120` | 0 | **KEEP_PUBLIC_API** | Under **UI freeze** `lib/draw/ui/**`; `mods`/`moduleStatus` live |
| `useAuth` | `hooks/useAuth.ts:11` | 0 | **SAFE_EXPORT_ORPHAN** | `\buseAuth\b` = def only; UI uses `useAuthStore` |
| `useSearch` | `hooks/useSearch.ts:13` | 0 | **SAFE_EXPORT_ORPHAN** | Hook file never imported |
| `useTimelinePersistence` | `hooks/useTimeline.ts:10` | 0 | **SAFE_EXPORT_ORPHAN** | Hook file never imported |
| `clearAllWorkspaceData` | `hooks/useProjectSync.ts:199` | 0 | **SAFE_EXPORT_ORPHAN** | Destructive helper; `useProjectSync` lives |
| `getPublishingAccount` | `stores/dashboardStore.ts:187` | 0 | **SAFE_EXPORT_ORPHAN** | Store hook live; helper unused |
| `digestGatheredData` | `services/telemetry/digest.ts:21` | 0 | **SAFE_EXPORT_ORPHAN** | No importers of `services/telemetry/*` |
| `gatherStorageEstimate` | `services/telemetry/gather.ts:36` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `gatherFromStores` | `services/telemetry/gather.ts:51` | 0 | **SAFE_EXPORT_ORPHAN** | Same |
| `syncTelemetry` | `services/telemetry/sync.ts:40` | 0 | **SAFE_EXPORT_ORPHAN** | Same |

---

## Evidence snippets (commands + counts)

### SAFE_INTERNAL

```bash
# presets helper c — definition only; no c( call sites in file
rg -n 'const c = \(\.\.\.pts' lib/draw/brush/presets.ts   # 1 hit (def)
rg -n '\bc\(' lib/draw/brush/presets.ts                   # 0 call sites

# blobToBuffer — definition only; blobToDataUrl is used in execute
rg -n --text -e '\bblobToBuffer\b' lib stores hooks services pages components types middleware scripts tests
# → 1 line (definition). Module still registered in lib/modules/registry.ts.
```

### Orphan module `lib/project/hierarchy.ts`

```bash
rg -n --text -e 'lib/project/hierarchy|@/lib/project/hierarchy|addProjectParentChildPatch|computeProjectRelations' \
  lib stores hooks services pages components types middleware scripts tests
# → definition file only (do not confuse with lib/canvas/hierarchy, which IS used)
```

### `processNextJob` FALSE_POSITIVE

```bash
rg -n --text -e '\bprocessNextJob\b' lib stores hooks services pages components types middleware scripts tests
# → lib/queue/worker.ts:15 (export)
# → lib/queue/worker.ts:174 (await processNextJob() inside startWorker)
# External importers of queue/worker: 0
```

### `bucketUsage` + NUL-byte trap

```bash
file lib/storage/local.ts                    # “data” (not pure text)
# python: size 8481, nulls 1
rg -n --text -e '\bbucketUsage\b' lib stores hooks services pages components types middleware scripts tests
# → lib/storage/local.ts:196 only
# Without --text, rg may report “(no matches)” / “binary file matches”
```

### Name-collision traps (exports still orphan)

```bash
rg -n --text -e '\bclearQueue\b' lib/sync/offlineQueue.ts lib/studio/ui/app.ts
# offlineQueue: export only
# studio/ui/app.ts: local function + 3 call sites (different binding)

rg -n --text -e '\buseAuth\b' lib stores hooks services pages components types middleware scripts tests
# → hooks/useAuth.ts:11 only  (useAuthStore is separate)

rg -n --text -e '\bmissingKeys\b' lib/draw/i18n.ts lib/studio/server.ts
# i18n: export; studio: local const — no import link
```

### KEEP_PUBLIC_API rationale checks

```bash
# Search write APIs unused, but unifiedSearch is live:
rg -n -e 'unifiedSearch|indexDocument' pages/api/assets/search.ts lib/search/index.ts
# pages/api/assets/search.ts imports unifiedSearch

# Auth kit live siblings:
rg -n -e '\b(hasRole|isOwnerOrRole)\b' pages/api | head

# UI freeze path:
# optionalExport only in lib/draw/ui/modules.ts; mods()/moduleStatus() imported by components/draw/*
```

### Contracts

```bash
rg -n -e 'buildPaginatedResponse|requireCreator|getAnchorCanvasPosition|pathErrorStatus|getProfileById|generateWaveform|startWorker|cacheDelPattern|searchFullText|indexDocument|bucketUsage|enqueueSync|getExtension|getPreset|surfaceRect|missingKeys|nearestWeight|optionalExport|useAuth|blobToBuffer|addProjectParentChildPatch' \
  docs/swarm/fn-refine/01-function-contracts.md
# → (none)
```

---

## Ranked deletion queue (for user approval)

Surgeon rule: **one yes → one item**. Prefer `attic/` move over hard delete if unsure. Do **not** start items marked KEEP / FALSE_POSITIVE / UI-freeze without a separate decision.

| Rank | Action | Path / symbol | Class | What user loses if wrong |
|-----:|--------|---------------|-------|--------------------------|
| 1 | Delete symbol | `lib/draw/brush/presets.ts` → `const c` | SAFE_INTERNAL | Nothing (unused local) |
| 2 | Delete symbol | `lib/modules/ingest/import-file.ts` → `blobToBuffer` | SAFE_INTERNAL | Nothing (execute uses `blobToDataUrl`) |
| 3 | Delete **file** | `lib/project/hierarchy.ts` (both exports) | SAFE_EXPORT_ORPHAN | Planned project-tree helpers (stubbed; unused) |
| 4 | Delete symbol | `lib/utils/mime.ts` → `getExtension` | SAFE_EXPORT_ORPHAN | MIME→ext reverse map convenience |
| 5 | Delete symbol | `lib/api/pagination.ts` → `buildPaginatedResponse` | SAFE_EXPORT_ORPHAN | Standardized paginated JSON helper |
| 6 | Delete symbol | `stores/dashboardStore.ts` → `getPublishingAccount` | SAFE_EXPORT_ORPHAN | One-liner account finder |
| 7 | Delete symbol | `lib/redis.ts` → `cacheDelPattern` | SAFE_EXPORT_ORPHAN | Pattern key sweep |
| 8 | Delete symbol | `lib/expand/api.ts` → `pathErrorStatus` | SAFE_EXPORT_ORPHAN | Err→HTTP status mapper |
| 9 | Delete symbols | `lib/canvas/viewport.ts` → `screenToCanvasPoint`, `exceedsDragThreshold` | SAFE_EXPORT_ORPHAN | Gesture math helpers (ask once per symbol) |
| 10 | Delete symbol | `lib/canvas/anchors.ts` → `getAnchorCanvasPosition` | SAFE_EXPORT_ORPHAN | Anchor→canvas coordinate helper |
| 11 | Delete symbols | `lib/sync/offlineQueue.ts` → `enqueueSync`, then `clearQueue` | SAFE_EXPORT_ORPHAN | Queue producers (flush path stays) |
| 12 | Delete symbols | `lib/draw/doc/surfaces.ts` → `surfaceRect`, `copySurfaces` | SAFE_EXPORT_ORPHAN | Surface geometry/copy helpers |
| 13 | Delete symbol | `lib/draw/text/fonts.ts` → `nearestWeight` | SAFE_EXPORT_ORPHAN | Font weight snap |
| 14 | Delete symbol | `lib/draw/i18n.ts` → `missingKeys` | SAFE_EXPORT_ORPHAN | Locale missing-key lister |
| 15 | Delete symbol | `lib/draw/brush/presets.ts` → `getPreset` | SAFE_EXPORT_ORPHAN | Preset-by-id lookup (`BRUSH_PRESETS` stays) |
| 16 | Delete symbol | `lib/storage/local.ts` → `bucketUsage` | SAFE_EXPORT_ORPHAN | Admin storage byte totals; **also fix NUL byte** while open |
| 17 | Delete symbols | `lib/media/audio.ts` → `generateWaveform`, `transcodeAudio` | SAFE_EXPORT_ORPHAN | Keep `probeAudio` |
| 18 | Delete symbols | `lib/media/video.ts` → `generateVideoPreview`, `transcodeVideo` | SAFE_EXPORT_ORPHAN | Keep probe/thumbnail exports processor uses |
| 19 | Delete **file** | `lib/search/fulltext.ts` | SAFE_EXPORT_ORPHAN | Raw SQL full-text helper |
| 20 | Delete **file** | `lib/search/vector.ts` | SAFE_EXPORT_ORPHAN | Embedding update + vector search |
| 21 | Delete **file** | `lib/formats/profiles.ts` | SAFE_EXPORT_ORPHAN | Entire unused format-profile table + helpers |
| 22 | Delete symbols | `lib/queue/worker.ts` → `startWorker`, `stopWorker` | SAFE_EXPORT_ORPHAN | Background worker loop (job-queue APIs stay) |
| 23 | Re-check then maybe delete | `lib/queue/worker.ts` → `processNextJob` | was FALSE_POSITIVE | Only after 22; becomes SAFE_INTERNAL/orphan |
| 24 | Delete symbol | `hooks/useProjectSync.ts` → `clearAllWorkspaceData` | SAFE_EXPORT_ORPHAN | Destructive localStorage wipe helper |
| 25 | Delete **file** | `hooks/useAuth.ts` | SAFE_EXPORT_ORPHAN | Convenience hook (store remains) |
| 26 | Delete **file** | `hooks/useSearch.ts` | SAFE_EXPORT_ORPHAN | Search hook unused |
| 27 | Delete **file** | `hooks/useTimeline.ts` | SAFE_EXPORT_ORPHAN | Timeline persistence hook unused |
| 28 | Delete symbols/files | `services/telemetry/{gather,digest,sync}.ts` exports | SAFE_EXPORT_ORPHAN | Client telemetry pipeline (stores/APIs may still exist) |

### Explicitly **not** queued (need separate product decision)

| Item | Why |
|------|-----|
| `requireCreator` / `requireAdmin` / `requireSuperAdmin` | KEEP_PUBLIC_API — auth kit aliases |
| `indexDocument` / `indexDocuments` / `removeDocument` / `clearIndex` / `scheduleReindex` | KEEP_PUBLIC_API — write side of live `unifiedSearch` |
| `optionalExport` | KEEP_PUBLIC_API + **UI freeze** (`lib/draw/ui/**`) |
| `processNextJob` (alone) | FALSE_POSITIVE until `startWorker` removed |

---

## Recommended first approval

**Ask the user yes/no for queue item #1 only:**

> Delete unused internal `const c` in `lib/draw/brush/presets.ts` (SAFE_INTERNAL, 0 call sites)?

After that lands and is verified (`tsc` / vitest as needed), proceed to #2 with a fresh yes.

---

## Agent 05 sign-off

- Inventory §2.4: **50** symbols re-verified  
- Classes: **2** SAFE_INTERNAL · **38** SAFE_EXPORT_ORPHAN · **9** KEEP_PUBLIC_API · **1** FALSE_POSITIVE  
- Product code: **unchanged**  
- Deletions: **none** (awaiting user yes → surgeon)
