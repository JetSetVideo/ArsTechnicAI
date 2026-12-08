# 12 — UI Freeze Certificate (Agent 12 — UI Guardian / Breaker)

## Verdict

**FAIL**

Fingerprint of the hashed UI freeze trees **matches** baseline, but the zero-edits git assertion fails and the roster-hard freeze path `lib/draw/ui/**` is dirty.

---

## What

Adversarial freeze check for the fn-refine round:

1. Recomputed SHA-256 for the UI freeze trees and compared to `docs/swarm/fn-refine/00-ui-baseline-sha256.txt`.
2. Asserted `git diff --name-only` shows **zero** edits under `components/`, `styles/`, `public/`, and non-api `pages/**/*.tsx` (api allowed).
3. Spot-checked public gesture/shortcut contracts used by UI (`lib/shortcuts.ts`, `hooks/useCanvasGestures.ts`, plus `lib/canvas/gestures.ts` consumers).

## Why

Roster hard constraint: UI must not drift visually/functionally during fn-refine. Fingerprint match is necessary; dirty freeze paths and `lib/draw/ui/**` edits are sufficient to refuse certification even when the SHA list still matches.

## When

2026-12-04 22:40+01:00 (Agent 12 pass).

## Where

| Artifact | Path |
|----------|------|
| Baseline | `docs/swarm/fn-refine/00-ui-baseline-sha256.txt` |
| Roster command | `docs/swarm/fn-refine/00-ROSTER.md` § Gate commands |
| This cert | `docs/swarm/fn-refine/12-ui-freeze-cert.md` |

## Who

Agent 12 — UI Guardian / Breaker (fn-refine swarm). Docs only; no product UI files edited.

## How

### Exact fingerprint command (from roster; confirmed against baseline layout)

```bash
find components pages styles public -type f \( -name '*.tsx' -o -name '*.ts' -o -name '*.css' -o -name '*.module.css' \) \
  ! -path 'pages/api/*' | sort | xargs shasum -a 256
```

Baseline file itself has **no** embedded generation header; method inferred from listed paths and documented in `00-ROSTER.md` (193 entries: `components/**`, non-api `pages/**/*.{ts,tsx,css}`, `styles/**`; `public/` contributes no matching text assets).

Compare run:

```bash
find components pages styles public -type f \( -name '*.tsx' -o -name '*.ts' -o -name '*.css' -o -name '*.module.css' \) \
  ! -path 'pages/api/*' | sort | xargs shasum -a 256 > /tmp/fn-refine-ui-current-sha256.txt
cmp docs/swarm/fn-refine/00-ui-baseline-sha256.txt /tmp/fn-refine-ui-current-sha256.txt
```

### Git freeze-surface assertion

```bash
git diff --name-only -- components styles public pages lib/draw/ui | grep -v '^pages/api/'
```

### Gesture / shortcut spot-check

```bash
git status --short -- lib/shortcuts.ts hooks/useCanvasGestures.ts lib/canvas/gestures.ts
git diff -- lib/canvas/gestures.ts   # export list vs HEAD
```

---

## Result

### 1) Fingerprint vs baseline — **MATCH**

| Metric | Value |
|--------|-------|
| Baseline files | 193 |
| Current files | 193 |
| Hash mismatches | **0** |
| Only-in-baseline | **0** |
| Only-in-current | **0** |
| `cmp` | exit **0** (byte-identical manifest) |

### 2) `git diff` zero-edits under freeze trees — **VIOLATION**

Tracked diffs under freeze surfaces (excluding `pages/api/**`): **43 paths**.

All **41** modified tracked files that appear in the baseline still **byte-match** their baseline hashes (dirty vs `HEAD`, not drifted from freeze snapshot). Additional freeze-surface dirt:

| Kind | Paths | Notes |
|------|-------|-------|
| Modified vs HEAD, hash == baseline | 41 under `components/`, `styles/`, `pages/project/[id].tsx` | HEAD≠baseline; worktree==baseline |
| Deleted vs HEAD | `components/dashboard/PipelineStatusCard.tsx` | Not in baseline manifest (absence is correct for fingerprint) |
| Untracked trees present in baseline | e.g. `components/home/`, `components/ui/primitives/`, `components/dashboard/create/`, workshop expand/flow/import, … | Expected for a dirty-tree baseline |
| Roster freeze, **not** in SHA list | **`lib/draw/ui/engine.ts`** | Dirty vs HEAD — **FAIL criterion** |
| Allowed | `pages/api/**` (generate, workspace/*) | OK per brief |

**Flagged tracked UI / freeze diffs (excl. `pages/api/`):**

```
components/dashboard/AssetsGrid.module.css
components/dashboard/AssetsGrid.tsx
components/dashboard/HomeLeftPanel.module.css
components/dashboard/HomeLeftPanel.tsx
components/dashboard/PipelineStatusCard.tsx
components/dashboard/ProjectsGrid.module.css
components/dashboard/ProjectsGrid.tsx
components/draw/AiPanel.tsx
components/draw/BrushLibrary.tsx
components/draw/BrushPanel.tsx
components/draw/ColorPanel.tsx
components/draw/CurveEditor.tsx
components/draw/DrawingStudio.module.css
components/draw/DrawingStudio.tsx
components/draw/LayerPanel.tsx
components/draw/SelectionBar.tsx
components/draw/TextPanel.tsx
components/draw/ToolRail.tsx
components/draw/Viewport.tsx
components/layout/AppShell.tsx
components/layout/DashboardLayout.module.css
components/layout/DashboardLayout.tsx
components/layout/ExplorerPanel.tsx
components/workshop/BlueprintShelf.tsx
components/workshop/ChoiceWheel.tsx
components/workshop/LayerEditorModal.tsx
components/workshop/LayerSystem.tsx
components/workshop/LayerTree.tsx
components/workshop/NodeDeck.tsx
components/workshop/NodeInspector.tsx
components/workshop/PipelineNodeCard.tsx
components/workshop/RetouchPanel.tsx
components/workshop/SceneStrip.tsx
components/workshop/WorkflowMenu.tsx
components/workshop/WorkshopFlow.module.css
components/workshop/WorkshopFlow.tsx
components/workshop/WorkshopOverview.tsx
components/workshop/geometry.ts
components/workshop/settleNode.ts
lib/draw/ui/engine.ts
pages/project/[id].tsx
styles/glass-neon.css
styles/gn-states.css
```

Severity of this bucket vs `HEAD`: **blocks the user** from a clean “UI freeze = no git churn” claim. Content-vs-baseline for hashed trees is coherent (no fingerprint drift). `lib/draw/ui/engine.ts` is the real freeze blind spot (see below).

### 3) Gesture / shortcut public contracts — **mostly stable; one allowed harden**

| Path | Status | Assessment |
|------|--------|------------|
| `lib/shortcuts.ts` | **Untouched** | Clean vs HEAD |
| `hooks/useCanvasGestures.ts` | **Untouched** | Still imports `pinchViewport`, `panByScroll`, `wheelZoomFactor`, `zoomAround` from `@/lib/canvas/gestures` |
| `lib/canvas/gestures.ts` | **Modified** (Agent 02 expander) | Export **names/signatures unchanged** vs HEAD. Diff is NaN/non-finite / empty-rect hardening (`clampZoom`, `wheelDeltaPixels`, `unionRects`, `pinchViewport`, …). Normal gesture UX path behavior-stable; edge-case outputs change by design |

No intentional breaking rename/removal of the UI-facing gesture API. Shortcuts module untouched.

### 4) Adversarial note — `lib/draw/ui/engine.ts` freeze leak / blind spot

Roster freezes `lib/draw/ui/**`, but that tree is **outside** `00-ui-baseline-sha256.txt`. Worktree has:

- `withActive` helper + `activate()` with deprecated `setActive` alias
- `fitInset` / `setSurround` / surround persistence
- `fit()` layout math change

Baseline UI already calls `engine.activate`, `engine.fitInset`, `engine.setSurround` (e.g. `components/draw/LayerPanel.tsx`, `Viewport.tsx`) while those component files still match the SHA baseline — so the pair is internally consistent with the freeze snapshot of **components**, but **engine.ts itself remains an unhashed, dirty freeze path**. Fingerprint cannot certify it. Prefer reporting **FAIL** over editing product UI to “fix” git dirt.

Severity: **looks wrong / blocks certification** (possible visual fit/surround behavior vs committed HEAD; not a fingerprint mismatch).

---

## CLEAR VERDICT

# FAIL

**Evidence summary**

1. SHA-256 freeze trees: **MATCH** (`cmp` identical, 193/193).
2. Zero-edits git assertion: **FAIL** — 43 tracked freeze-surface paths dirty vs HEAD (incl. `pages/project/[id].tsx`, styles, many components, `lib/draw/ui/engine.ts`).
3. Gesture/shortcut UI contracts: `lib/shortcuts.ts` + `hooks/useCanvasGestures.ts` clean; `lib/canvas/gestures.ts` export-stable harden only.
4. Roster freeze `lib/draw/ui/**`: **violated** by dirty `engine.ts` (uncovered by baseline SHA list).

Do **not** treat fn-refine UI freeze as closed until either (a) freeze-surface git dirt is reconciled without changing fingerprint, and (b) `lib/draw/ui/engine.ts` is restored or explicitly re-baselined with steward/user yes.
