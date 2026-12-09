# proposals — lane resize (parent applies)

## R-1 (optional cleanup) stores/pipelineStore.ts — built-in expand branch is now dead code
The runner `lib/pipeline/runners/resize.ts` is registered for 'image-expand' and replaces the branch at
`// ── Expand Image: outpaint local pictures (or the wired picture) to a new size ──` (`if (def.execution === 'expand') {` … `return;\n        }`).
Replacement: delete that whole block (and the now-unused imports `expandParamsFrom, listExpandSources, parseSourceLines, runExpandOne` from '@/lib/expand/client' — keep clearExpandStop/consumeExpandStop, the runner path uses them). Not required for correctness.

## R-2 lib/pipeline/runners.ts — partial-failure note on a 'done' node
RunContext has no way to show "3 saved, 1 problem" (old branch set node.error with status done). Proposal:
anchor `  stopped: () => boolean;\n}` → add `  /** Non-fatal note shown on the node after a successful run. */\n  warn?: (message: string) => void;` and in the store's runner block call `mark({ status: 'done', progress: undefined, error: warning })` when set. The resize runner would then call `ctx.warn?.(...)` instead of console.warn.

## R-3 lib/pipeline/runners.ts / store — all pictures of an import node
The resize runner reads an import node's whole batch through `window.__arsPipeline` (debug handle) because
`ctx.pictures` carries only the active variant. Cleaner: add `allPictures?: UpstreamPicture[]` (every imaged variant of
an `execution: 'import'` source) to RunContext.

## R-4 lib/pipeline/blueprintBridge.ts:283,301 — blueprint params for 'image-expand'
`parameters: { size: 'ratio-16-9', fillMode: 'continue', saveTo: 'library' }` → `{ ratio: '16:9', outputSize: '2K', fillMode: 'subject', saveTo: 'library' }`
and `{ size: 'ratio-16-9', saveTo: 'same' }` → `{ ratio: '16:9', outputSize: '2K', saveTo: 'same' }`. (Defaults already give 16:9/2K, so only `size` is ignored today; `continue` is mapped to `subject` at prompt time.)

## R-5 components/workshop/NodeInspector.tsx — old expand summary
With ResizePanel registered as replaceForm, NodeInspector's `def.execution === 'expand'` summary blocks inside the generic form no longer render for image-expand (the panel shows its own). No action needed; can be removed with R-1.

## R-6 Choose folder… is not remembered per node across nodes / Upscale-first original pixels (P-photo-1) not built (needs NB3 upscale).
