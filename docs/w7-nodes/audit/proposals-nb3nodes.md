# Proposals from lane nb3nodes (files I do not own) — exact anchor → replacement

## P1 · @canvas · components/workshop/PipelineNodeCard.tsx — icons for the new NB3 node cards
New node types use icons `wand` (nb3-edit, exists), `layers` (nb3-layers), `scissors` (nb3-cutout), `pen-tool` (nb3-svg),
`eye` (nb3-depth), `maximize` (upscale, exists). The missing four fall back to Sparkles (`ICONS[name] ?? Sparkles`).

Anchor (lucide import list, add the four names — `Wand2`/`Maximize` already imported):
```
} from 'lucide-react';
```
Replacement: add `Layers, Scissors, PenTool, Eye,` to that import list (check none is already imported under another alias;
`Layers` may clash with a local name — if so import `Layers as LayersIcon` and use that below).

Anchor (ICONS map, last line):
```
  clock: Clock, plus: Plus, moon: Moon,
};
```
Replacement:
```
  clock: Clock, plus: Plus, moon: Moon,
  layers: Layers, scissors: Scissors, 'pen-tool': PenTool, eye: Eye,
};
```

## P2 · @canvas · PipelineNodeCard.tsx — Run label on NB3 cards (optional, wording)
NB3 types run with execution `banana-image-edit`, so the card button says "Generate" with title "Generate with Nano Banana 2".
Suggested: when `node.type` is one of `nb3-edit | nb3-layers | nb3-cutout | nb3-svg | nb3-depth | upscale`
(`isNb3NodeType` from `@/lib/nb3/nodeOps`), label **Run** and title **"Run on Nano Banana 3 (your Google key)"**.
Anchor: `title={def.execution === 'expand' ? 'Expand and save beside the originals' : def.execution === 'banana-text' ? 'Generate with Gemini text' : def.execution.startsWith('banana') ? 'Generate with Nano Banana 2' : 'Apply / snapshot'}`
→ prefix with `isNb3NodeType(node.type) ? 'Run on Nano Banana 3 (your Google key)' : ` (same for the label: `isNb3NodeType(node.type) ? 'Run' : …`).

## P3 · @parent · types/pipeline.ts (later, not blocking)
Add `'nb3'` to `NodeExecution` and switch the six defs to it; until then they use `banana-image-edit` and the registered
runner replaces the banana branch. Also optional `family?: 'banana3' | 'light-camera'` (P-dp-6) for menu sub-headings.

## P4 · @graph/@parent · lib/pipeline/blueprintBridge.ts:318 (seed flow)
`{ key: 'up', type: 'upscale', parameters: { factor: '2', detailBoost: 0.6, sharpen: 0.35 } }` → `parameters: { target: '2K' }`.
Behaviour today is already 2K (defaultParams supplies `target: '2K'`, which wins over `factor`); this only drops dead params.
