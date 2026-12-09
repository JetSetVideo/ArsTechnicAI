# Board — lane resize (W7 Wave B)

## CLAIM
D1 D2 D3. Files: lib/pipeline/nodes/resize.ts, lib/expand/**, pages/api/expand/**, components/workshop/expand/**, components/workshop/nodePanels/ResizePanel.tsx, lib/pipeline/runners/resize.ts, tests/lib/expand*.test.ts, tests/lib/w7-resize*.test.ts

## Progress
- started: reading spec
- 00:16 lib/expand core + node def done; runner/panel/tests next
- 00:21 runner+panel+tests: 49/49 pass, tsc 0 in my paths (total 478). Browser check next.

## READY (code + tests; browser check BLOCKED)
- Tests: `NODE_ENV=test deno run -A node_modules/vitest/vitest.mjs run tests/lib/w7-resize.test.ts tests/lib/expandGeometry.test.ts tests/lib/expandServer.test.ts tests/lib/expandAlign.test.ts` → 4 files, 49/49 pass (w7-resize: 14).
- tsc: 0 errors in my paths; repo total 478 (≤ 492).
- Acceptance: 156×210, 3:4, 2K → dryRun plan 1536×2048, anchor top centre, new space bottom 25 % · sides 13 %, enlarged 7.3× (w7-resize.test.ts "dryRun plan…").
- Prompt snapshot: default fill for a head crop continues neck/shoulders/clothing (inline snapshot); 'continue' → 'subject'.
- Browser: :3010 /home never hydrated in sessions w7b-resize / w7b-resize-b (#__next empty, no JS errors, captureScreenshot timed out 60 s) — shared dev server busy; NOT verified in the UI. Click path for Wave C: home → W7 resize sandbox → Add node "Resize" → Params tab (Source / Shape / Output size / Content / Model / Save; name preview under "File name").
- Proposals: artifacts/w7-nodes/proposals-resize.md (R-1 drop dead store branch, R-2 ctx.warn, R-3 allPictures, R-4 blueprint params).

## REVIEW — lane inspector (ring)
- PASS lib/pipeline/lineage.ts:5-9,162 — madeFrom reads meta.from + meta.source/sourcePath; the Resize runner stamps `from` + meta.source/parentPath, so Resize versions link back. Note: lineage.ts:174 uses top-level `variant.parentVariantId` (same-node); Resize writes cross-node parent as meta.parentVariantId only — consistent, no change needed.
- PASS NodeInspector.tsx:804-810 — registered panel rendered with tabpanel props when replaceForm; generic form hidden for image-expand as intended.
- PASS tests/lib/w7-inspector + lineage: 2 files, 24/24 (run by me).
