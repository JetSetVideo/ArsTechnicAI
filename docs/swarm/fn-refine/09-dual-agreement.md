# 09 — Dual-Agreement Ledger (Blind Tests + Refine Cross-Check)

> Round: fn-refine continuation (2026-12-04)  
> Protocol: `docs/swarm/fn-refine/00-ROSTER.md` — a case promotes only when ≥2 agents record `AGREE` on that exact ID.  
> Authors: Suite A = Agent 07; Suite B = Agent 08.  
> Validators: Agent 09 = Validator A (reviews Suite B); Agent 10 = Validator B (reviews Suite A).

Votes: `AGREE` | `REVISE` | `REJECT` + one-line reason against `01-function-contracts.md`.

---

## Validator A — Agent 09

### Suite B votes (BB-01 … BB-50)

| Test ID | Vote | Reason |
|---------|------|--------|
| BB-01 | AGREE | Fallback + ratio/pixels/scale/custom resolution stay integral, bounded, and deterministic per geometry contracts. |
| BB-02 | AGREE | base/fit scale, edge-touching fit, 1:1 native, rect↔placement round-trip, and normalizePlacement clamps match contracts. |
| BB-03 | AGREE | coverage pads/newArea/covered, visiblePart null-outside, and snapPlacement center/tol≤0 rules match contracts. |
| BB-04 | AGREE | modelFrame enclose+center offsets, autoImageSize tiers, and ratioLabel `x`/decimal safety match contracts. |
| BB-05 | AGREE | renderName tokens, matcher breadth/`{name}` gate, uniqueName collision, sanitizeStem idempotency, outputExtension map match. |
| BB-06 | AGREE | Quote/file:///~ /POSIX unescape idempotency and ExpandPathError 400 on relative/NUL match paths contracts. |
| BB-07 | AGREE | System-dir / SOURCE_EXTS composition through assertReadableImagePath matches the composed validation contract. |
| BB-08 | AGREE | Single-segment, no-separators, ≤80, idempotent, blank→`expanded` matches cleanSubfolder contract. |
| BB-09 | AGREE | Exact/brightness fitError≈0, misalign >0, OOB/stride≤0 → Infinity match align contracts. |
| BB-10 | AGREE | Near-identity no-help, deterministic shift recovery, error≤identityError, 4-decimal scale, alignmentHelps gate match. |
| BB-11 | AGREE | RGB/RGBA stats parity, empty zeros, a/b clamps, needed false on identity/>48 mean diverge match colourTransfer. |
| BB-12 | AGREE | World-anchor preservation, max-zoom no-op, pinch mid mapping, invalid startDistance identity match gestures. |
| BB-13 | AGREE | unionRects bounds, fitRect padded corners, centerOnRect zoom-preserve, panByScroll invertibility match. |
| BB-14 | AGREE | Log-linear mid zoom, endpoint clamp, double-click key/dt/slop, clamp helpers match contracts. |
| BB-15 | AGREE | wheelIntent routing table, pinch-ctrl-only, deltaMode scaling, zoom factor symmetry/clamp, Chromium DPR match. |
| BB-16 | AGREE | Serialize uppercase/type maps + deserialize core-field round-trip match serialization contracts. |
| BB-17 | AGREE | Deep-clone isolation of generationMeta and untrusted/legacy defaults (type/scaleX/src) match contracts. |
| BB-18 | AGREE | Deterministic `{ groups, connections, anchors }` packaging matches thin serializeCanvasGraph contract. |
| BB-19 | AGREE | Stateless parse↔serialize identity and first-appearance unique IDs match scriptComposition contracts. |
| BB-20 | AGREE | Idempotent sync, stale remove, append-without-leading-NL, removeScriptTag cleanup match contracts. |
| BB-21 | AGREE | Diamond dual expansion, cycle terminate, empty→`[title]`, caller visited non-mutation match expandScriptReferences. |
| BB-22 | AGREE | Tag-stripped words, maxChars≤0 non-end-slice, 5 scene forms + floors, estimateTargetWords clamp match. |
| BB-23 | AGREE | Text-only classification and continue/refine→generate / parents→merge prompt modes match contracts. |
| BB-24 | AGREE | Unique column membership, foreign-edge ignore, downstream-right, cycle terminate match clusterColumns. |
| BB-25 | AGREE | Packed≥min, pad/gap floors, west/north opposite-edge anchors at min clamp match packing/resize contracts. |
| BB-26 | AGREE | Exact pad plateAround, finite empty plate, clear center + obstacle avoidance match findClusterOrigin. |
| BB-27 | AGREE | Top-first reverse, collapse override, first-wins dup, orphan/cycle resilience match layerTree contracts. |
| BB-28 | AGREE | Group/ungroup restore, descendantIds exclude self, invalid edits `===` input without mutation match. |
| BB-29 | AGREE | Subtree move intact, self/descendant/non-group/unknown/no-op refusals return identical reference. |
| BB-30 | AGREE | Top-level `" copy"` only, child name preserve + parentId remap, removeLayers subtree delete match. |
| BB-31 | AGREE | before/into/after fractions, ancestor block, nudge/outdent boundaries compose with moveLayers. |
| BB-32 | AGREE | Free script-gen 292×256, explicit round, invalid→defaults, minNodeSize 204..292 / h>0 match. |
| BB-33 | AGREE | All 8 handles clamp+anchor, max clamp keeps W/N anchors, corner lockAspect ratio match. |
| BB-34 | AGREE | Empty defaults, landscape>portrait aspect, script reading caps ≤540×620 match computeOptimalNodeSize. |
| BB-35 | AGREE | Platform priority (iPadOS), mobile flags, separator, non-empty placeholders match globalPath contracts. |
| BB-36 | AGREE | normalizePathInput idempotency table, virtual vs OS, case/segment equality/prefix rules match. |
| BB-37 | AGREE | Join/breadcrumbs terminal, parent null at roots, local://→/projects, display separators match. |
| BB-38 | AGREE | Display path priority global>root+slug>virtual and projectMatchesPath scopes match contracts. |
| BB-39 | AGREE | Conservation, kind order, recency+title sort, subpath alpha, non-mutation match groupAssets contract. |
| BB-40 | AGREE | Strict top-down folder prefixes and [] for top-level/empty match ancestorPaths contract. |
| BB-41 | AGREE | Blank→empty, node label-only prefix>mid, file label>text>folder-child, short-query thumb boost, non-mutation. |
| BB-42 | AGREE | ID dedup, default 24/6/8 caps, custom and ≤0 → [], deterministic deep-equal match suggestionGroups. |
| BB-43 | AGREE | isSafeId / isSafeAssetKey length, charset, leading punctuation, `..`, slash, non-string boundaries match. |
| BB-44 | AGREE | Containment under base and `/`, traversal/absolute/sibling/NUL → UnsafePathError by name match. |
| BB-45 | AGREE | Sidecar inverse, parse never-throws defaults, cleanProjectId, sidecar>index ownerOf precedence match. |
| BB-46 | AGREE | projectsToAdopt defaults/dedup and 4-step decide/planAdoption without mutating listedNames match. |
| BB-47 | AGREE | done non-claiming, single-shot claim across shared prefix, null/throwing storage fallback match. |
| BB-48 | AGREE | Deep key-order independence, omit object undefined, array undefined→null, top undefined→`null` match. |
| BB-49 | AGREE | Volatile-stamp invariance, content sensitivity, isStoredState envelope accept/reject match bundle contracts. |
| BB-50 | AGREE | Tuple/object parity, query/hash strip, assetId dedup, blank-name fallback, traversal/subpath reject match. |

**Suite B tallies (Validator A):** AGREE **50** · REVISE **0** · REJECT **0**

### Refine cross-check (Expander 02 · Refactor 03 · Definer 04 · Redundancy 06)

Spot-checked claims against current `lib/**` (and API import sites). No substantive disagreements with the producers’ **code** claims.

| Producer | Claim checked | Verdict |
|----------|---------------|---------|
| 02 Expander | `resolveInside` root `'/'` via `root.endsWith(path.sep)` + NUL reject | **Confirmed** (`lib/security/safePath.ts`) |
| 02 Expander | `summarizeScriptSnippet` `maxChars <= 0` → `''` (no end-slice) | **Confirmed** (`lib/pipeline/scriptComposition.ts`) |
| 02 Expander | `cleanProjectId` rejects `'.'` / `'..'` / embedded `'..'` | **Confirmed** (`lib/storage/reconcileRules.ts`) |
| 02 Expander | `plateAround([])` finite padded empty plate; `findClusterOrigin` returns clean `{ x, y }` | **Confirmed** (`lib/pipeline/clusterLayout.ts`) |
| 02 Expander | `fitError` / `channelStats` early Infinity / zero guards | **Confirmed** (`lib/expand/align.ts`) |
| 03 Refactor | Private W5H validators orchestrated by `validate` | **Confirmed** (`lib/telemetry/store.ts`) |
| 03 Refactor | `compileAssetPrompt` composes extracted section helpers | **Confirmed** (`lib/assets/assetCreatorGraph.ts`) |
| 03 Refactor | `deserializeCanvasItem` uses `normalizeItemType` / `extractGenerationMeta` coercers | **Confirmed** (`lib/canvas/serialization.ts`) |
| 04 Definer | Explicit serialization / reconcile types + JSDoc band on safePath/geometry/bundle | **Confirmed** (touched files; no behavior dispute) |
| 06 Redundancy | `assetRefsOf` calls `isSafeAssetKey` (no inline regex) | **Confirmed** (`lib/sync/bundle.ts`) |
| 06 Redundancy | Shared `lib/storage/readJsonSafe.ts` imported by four workspace API routes | **Confirmed** (load / migrate-canvas / paths / pipelines) |
| 06 Redundancy | Path-containment merge deferred (resolveInside ≠ isInside semantics) | **Agree with deferral** — different root-equality / API shape |

**Nuances (not refine blockers):**

1. **Contracts lag expander on `ownerOf`** — code runs `cleanProjectId(sidecar?.projectId)` first; `01-function-contracts.md` still says “return `sidecar.projectId` if present.” Expander claim is true; contracts text should catch up later.
2. **tsc baseline counts differ across reports** (≈492 vs ≈498) while each claims zero errors in *their* touch paths — count drift only; no evidence of new errors in spot-checked files.
3. **Definer `deserializeCanvasItem(raw: unknown)`** vs contracts still typing `Record<string, unknown>` — code/types tightened as reported; contracts doc slightly stale.

**Refine disagreements:** none on verified implementation claims.

---

## Validator B — Agent 10

> Recovered from Agent 10’s completed Suite A write (stub was left after a concurrent overwrite; content restored for dual-agreement continuity).  
> Reviews: Suite A (Agent 07) + refine claims from Agents 04 / 05 / 06 (and Expander 02).

### Suite A votes (BA-01 … BA-48)

| ID | Vote | Reason |
|----|------|--------|
| BA-01 | AGREE | Faithfully checks `isSafeId` length `1..128` and leading `[A-Za-z0-9]` rejects. |
| BA-02 | AGREE | Covers whitelist failures (traversal, separators, dots, whitespace, NUL, non-strings). |
| BA-03 | AGREE | Containment, sibling-prefix escape, absolute escape, NUL → `UnsafePathError` with default message/`name`. |
| BA-04 | AGREE | Root base `'/'` accept + NUL reject matches resolveInside contract. |
| BA-05 | AGREE | `isSafeAssetKey` length/charset/`..`/separator/non-string invariants covered. |
| BA-06 | AGREE | Quote/`file://`/`~` normalize + relative/empty/NUL → `ExpandPathError` status 400. |
| BA-07 | AGREE | System trees blocked case-insensitively; user dirs and `/etcetera` sibling prefix stay open. |
| BA-08 | AGREE | Composes source-ext + user path accept vs relative/system/non-image rejects. |
| BA-09 | AGREE | Empty/non-string → `'expanded'`; hostile inputs lose `..`/separators/control/leading dots; 80-cap. |
| BA-10 | AGREE | Trimmed allowlist ≤200; rejects `..`, separators, spaces, NUL, non-strings with `null`. |
| BA-11 | AGREE | Never-throws parse; invalid ID → `null`; bad version/`createdAt` defaults; make/parse round-trip. |
| BA-12 | REVISE | `pictureOfSidecar('..owner.json')` must round-trip to `'.'` via `ownerSidecarName('.')`, not `null`; rest of sidecar/ownerOf checks are sound. |
| BA-13 | AGREE | Exact 4-step precedence, batch duplicate → `already-listed`, `listedNames` immutability. |
| BA-14 | AGREE | `done` vs single `claim`; null/throwing storage falls back in-memory without throw. |
| BA-15 | AGREE | Filters blank/known/dismissed/dupes; defaults name/`modifiedAt`; preserves order. |
| BA-16 | AGREE | Key-order invariance + `undefined` omit/null rules with exact canonical bytes. |
| BA-17 | AGREE | Volatile stamps/extraneous keys ignored; content mutation changes digest; falsy → `null` sections. |
| BA-18 | AGREE | Accepts valid envelope; rejects null/primitives/arrays/wrong format/non-string hash. |
| BA-19 | AGREE | Deduped `/generated/` refs, query/hash strip, blank name→filename, traversal/subpath/invalid rejected. |
| BA-20 | AGREE | Unknown preset fallback; all outputs integer in `[MIN_SIDE, MAX_SIDE]`; custom non-finite → 1920×1080. |
| BA-21 | AGREE | Placement clamp/fallback; integer rect ≥1; inverse round-trip; degenerate → finite. |
| BA-22 | AGREE | `baseScale ≤ 1`, `fitScale` may exceed 1, native 1:1 rect, snap within tol / no-op at `tol≤0`. |
| BA-23 | AGREE | Full/half/edge-touch coverage & `visiblePart` match pad/`newArea`/`covered` contract. |
| BA-24 | AGREE | Frame ≥ canvas, centered non-neg offsets; tier boundaries at 1100/2200. |
| BA-25 | AGREE | Clean `16x9` / decimal labels; never `':'`; terminates on degenerate sizes. |
| BA-26 | AGREE | Stem sanitize/cap/`image` fallback; token strip; uniqueness; weak matcher false; ext map. |
| BA-27 | AGREE | ~0 on exact/brightness match; Infinity on OOB / `stride≤0` / empty images. |
| BA-28 | REVISE | Keep identity/`alignmentHelps` threshold checks; soften synthetic shifted-patch recovery numerics (search/texture-coupled). |
| BA-29 | AGREE | Exact RGB/RGBA means/stds; ignores alpha & trailing partial bytes; empty/invalid channels → zeros. |
| BA-30 | AGREE | Gain/offset clamps, flat `std≤1` → `a=1`, mean-delta `>48` / identical → `needed:false`. |
| BA-31 | AGREE | Non-finite zoom/wheel/ms fallbacks; line×16 & page×pagePx; Chromium DPR ≤0/NaN → 1. |
| BA-32 | AGREE | Screen↔world anchor invariance; input immutability; `zoom=0` / `startDistance≤0` guards. |
| BA-33 | AGREE | Empty → null; 100k union without stack blow; center defaults zoom 0→1; extreme pad floors usable size. |
| BA-34 | AGREE | Intent matrix + pinch ctrl∧¬meta; double-click window/Euclidean slop (incl. negative dt). |
| BA-35 | AGREE | `t` clamp endpoints; mid geometric-mean zoom; NaN/`zoom≤0` stay finite. |
| BA-36 | AGREE | Non-positive/non-finite → defaults; free script-gen height; `minNodeSize` `204..292` & `h>0`. |
| BA-37 | AGREE | Opposite-edge anchors, min/max clamps, aspect-locked corner ratio. |
| BA-38 | AGREE | Empty content → defaults; wide image fits bounds; NaN/negative natural dims stay finite. |
| BA-39 | AGREE | Empty packing dims; external edges ignored; DAG order; min gaps; cycles place each ID once. |
| BA-40 | AGREE | Frame opposite-edge anchors; empty `plateAround` finite; obstacle-dodging origin. |
| BA-41 | AGREE | Uppercase wire type, core field round-trip, deep-cloned `generationMeta`, empty graph package. |
| BA-42 | AGREE | Missing/invalid defaults; `scaleX`/`src`/`nodeData` fallbacks per deserialize contract. |
| BA-43 | AGREE | Stateless parse/serialize round-trip; sync preserve/dedup/append; remove collapses 3+ newlines; tag-only words=0. |
| BA-44 | REVISE | Diamond/cycle/estimate/scene checks OK; assert `summarizeScriptSnippet(..., maxChars≤0) === ''` exactly (not `length≤1`). |
| BA-45 | AGREE | Cycles/orphans terminate; first-wins dedupe; non-group descendants empty. |
| BA-46 | AGREE | Refused mutations return same array ref; duplicate purity; ancestor/self drop null; NaN fraction → 0.5 into. |
| BA-47 | AGREE | Normalize idempotency; segment-boundary prefix; Windows case-fold; root parents null; iPadOS→ios; virtual non-global. |
| BA-48 | AGREE | Empty query → empty groups; `limits≤0` → `[]`; prefix>mid; short-q thumbnail boost; matched child surfaces folder. |

**Suite A tallies (Validator B):** AGREE **45** · REVISE **3** · REJECT **0**  
REVISE IDs: `BA-12`, `BA-28`, `BA-44`.

### Refine cross-check (Validator B — Agents 04 / 05 / 06 + Expander 02)

- **04 Definer:** AGREE on typed API/serialization/reconcile surfaces and JSDoc band.
- **05 Dead-code:** AGREE on orphan classifications; **nuance** — `\buseAuth\b` evidence omitted `contexts/` (live `AuthContext.useAuth`); `hooks/useAuth` orphan class still OK.
- **06 Redundancy:** AGREE — `isSafeAssetKey` in `assetRefsOf`, shared `readJsonSafe`, defer path-containment / filename sanitizer merges.
- **02 Expander:** AGREE with cited guards (`resolveInside` root/NUL, `summarizeScriptSnippet` ≤0 → `''`, etc.).

### Validator B adjudication update (final pass)

- **BA-12: AGREE (accepted).** I accept Steward/Validator-A adjudication: `pictureOfSidecar('..owner.json') === null` is contract-correct for empty filename stem.
- **BA-44: AGREE (promotable as active).** Revised expectation now matches exact contract form: `summarizeScriptSnippet('Hello world', 0) === ''` and same for `-5`.
- **BA-28: REVISE guidance (smallest rewrite to agree).** Keep current identity and `alignmentHelps` threshold assertions; replace only the shifted-case strict numeric recovery checks with contract gates: assert `shiftedAlign.error <= shiftedAlign.identityError`, assert `Number(shiftedAlign.scale.toFixed(4)) === shiftedAlign.scale`, and assert `alignmentHelps(shiftedAlign) === true` (drop required `|dx|/|dy|≈2` and `error < identityError * 0.5`).
- **BA-28: AGREE (accepted after rewrite).** Current BA-28 now matches the contract-aligned gates requested by both validators, so it is promotable as active.

---

## Validator B — second pass (Suite B)

> Agent 10 reviews Suite B (Agent 08) against `01-function-contracts.md`.  
> Contiguous AGREE runs grouped. Does not overwrite Validator A.

### Suite B votes (BB-01 … BB-50)

| Test IDs | Vote | Reason |
|----------|------|--------|
| BB-01 … BB-09 | AGREE | Geometry/path/align contracts: preset resolution & bounds, scale/placement round-trips, coverage/snap, modelFrame/tiers/ratioLabel, naming pipeline, path normalize/system/source/subfolder, fitError brightness/OOB/stride. |
| BB-10 … BB-15 | AGREE | Alignment recovery + helps gate; RGB/RGBA stats & colourTransfer clamps; gesture anchor/pinch/union/fit/pan; log-linear interpolate & double-click window/slop; wheel intent/delta/zoom/DPR routing. |
| BB-16 … BB-23 | AGREE | Serialize round-trip + deep-clone defaults + graph package; script parse/sync/expand/metrics/prompt mode contracts including diamond/cycle and maxChars≤0 non-end-slice. |
| BB-24 … BB-34 | AGREE | Cluster columns/pack/place/resize/plate/origin; layerTree build/group/move/dup/drop/nudge; nodeSize/resize/optimal sizing clamps and aspect lock. |
| BB-35 … BB-42 | AGREE | Platform/path algebra/display/match/groupAssets ordering; ancestorPaths; suggestionGroups ranking, caps, dedup, ≤0 limits, non-mutation. |
| BB-43 … BB-50 | AGREE | safePath id/key/resolveInside; sidecar/owner/adoption/session guard; canonicalJson/digest/isStoredState/assetRefsOf safety & stamp invariance. |

**Suite B tallies (Validator B, second pass):** AGREE **50** · REVISE **0** · REJECT **0**

---

## Validator A — second pass (Suite A)

> Agent 09 reviews Suite A (Agent 07) against `01-function-contracts.md`.  
> Independently adjudicates Agent 10’s REVISE flags on BA-12 / BA-28 / BA-44.

### Suite A votes (BA-01 … BA-48)

| Test ID(s) | Vote | Reason |
|------------|------|--------|
| BA-01 … BA-11 | AGREE | SafePath / expand-paths / reconcile ID+parse contracts covered faithfully (length, charset, containment, NUL, system dirs, SOURCE_EXTS, cleanSubfolder, cleanProjectId, parseOwnerRecord). |
| BA-12 | AGREE | **Disagree with Agent 10 REVISE.** `..owner.json` is `ownerSidecarName('')` (empty filename) → `null` is correct per “≥1 char filename”; `ownerSidecarName('.')` yields `...owner.json`. Sidecar inverse + ownerOf precedence otherwise sound. |
| BA-13 … BA-27 | AGREE | Adoption/session/projects, canonicalJson/digest/isStoredState/assetRefs, geometry+align fitError contracts match. |
| BA-28 | REVISE | **Confirm Agent 10.** Identity + explicit `alignmentHelps` threshold cases are good; shifted-patch asserts `error < identityError * 0.5` (stricter than contract `≤ identity` / helps `×0.9`) and opaque texture offsets — soften to contract-aligned gates. |
| BA-29 … BA-43 | AGREE | channelStats/colourTransfer, gestures, nodeSizing, clusterLayout, serialization, script segment/sync contracts match. |
| BA-44 | REVISE | **Confirm Agent 10.** Diamond/cycle/estimate/scene checks OK; `summarizeScriptSnippet(..., maxChars≤0)` should assert `=== ''` (must not end-slice; expander postcondition is empty), not merely `length ≤ 1`. |
| BA-45 … BA-48 | AGREE | layerTree corrupt/refusal, globalPath idempotency/prefix/platform, suggestionGroups caps/ranking match. |

**Suite A tallies (Validator A, second pass):** AGREE **46** · REVISE **2** · REJECT **0**  
Initial REVISE IDs: `BA-28`, `BA-44`.  
Adjudication vs Agent 10: **confirm** REVISE on BA-28 & BA-44; **overturn** BA-12 → AGREE.

Final adjudication update (Validator A):
- **BA-12: AGREE for promotion** — Steward resolved contract intent; counting this with Steward resolution as the second agreement for BA-12.
- **BA-44: AGREE for promotion (revised form)** — exact assertions `summarizeScriptSnippet('Hello world', 0) === ''` and `...(-5) === ''` now match the requested contract form.
- **BA-28: still REVISE** — smallest contract-aligned rewrite: keep `error <= identityError`, 4-decimal `scale`, and `alignmentHelps(...) === true`, but drop/relax `error < identityError * 0.5` to avoid implementation-coupled strictness.
- **BA-28: AGREE for promotion (revised form)** — now contract-aligned with `error <= identityError`, 4-decimal `scale`, and `alignmentHelps(shiftedAlign) === true` without over-strict recovery coupling.

---

## Promotion eligibility (≥2 distinct AGREE)

Sources: Validator A Suite B (first pass) · Validator A Suite A (second pass) · Validator B Suite A (first pass) · Validator B Suite B (second pass).

### Suite A — eligible now (Agent 09 AGREE ∩ Agent 10 AGREE, plus later adjudication updates)

**All 48 IDs:** BA-01 … BA-48.

Promotion notes:

- **BA-12** — promoted after Steward adjudication and Validator B acceptance of that resolution.
- **BA-44** — promoted after both validators explicitly agreed on the revised exact-empty-string assertions.
- **BA-28** — promoted after both validators explicitly agreed on the relaxed contract-aligned shifted-case assertions.

### Suite B — eligible now (Agent 09 AGREE ∩ Agent 10 AGREE)

**All 50 IDs:** BB-01 … BB-50.

### Summary table

| Suite | Eligible (≥2 AGREE) | Held / revise | Rejected |
|-------|---------------------|---------------|----------|
| A | **BA-01 … BA-48** (all 48) | — | — |
| B | **BB-01 … BB-50** (all 50) | — | — |

**Do not promote into `tests/` until Steward/ship step cites this ledger.**
