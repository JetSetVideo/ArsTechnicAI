# Proposals — lane lightroom (parent-owned files)

## L-1 · types/pipeline.ts — `lights` ParamWidget
Anchor: `  | 'paths';` (end of `ParamWidget`)
Replace with:
```ts
  | 'paths'
  /** Light Room: the rig (LightSource[], lib/lightroom/lights.ts) — edited by LightRoomPanel. */
  | 'lights';
```
Then lib/pipeline/nodes/lightRoom.ts drops `const LIGHTS_WIDGET = 'lights' as ParamWidget` (lane can do it after).

## L-2 · NodeInspector.tsx footer — no second, differently-labelled Run for panels that own their run button
Light Room's panel has "Relight · ≈ $0.09" (+ Stop). The generic footer still shows "Generate" (banana-image-edit label)
under it — same action, two names (camera reports the same as C-2). Suggest: `NodePanelEntry.ownsRun?: true` in
`nodePanels/registry.tsx`, and in NodeInspector hide the footer run button when `customPanel?.ownsRun`. Lane then registers
`registerNodePanel('light-room', { Panel, replaceForm: true, ownsRun: true })`.

## L-3 · inspector tabs — no Retouch / Banana 3 tabs on `light-room`
P-dp-1 §1.2 wanted Params · Layers · Info only (relighting a relight belongs in the node, not the Retouch tab).
`components/workshop/inspector/tabs.ts` (inspector lane): exclude `retouch`/`nb3` when `node.type === 'light-room'`. Optional.

## L-4 · `execution: 'nb3'` + `family: 'light-camera'` (P-dp-0.1)
When the parent adds `nb3` to `NodeExecution` (nb3nodes C-1 / camera C-1), switch Light Room from `banana-image-edit` to it so
card/inspector labels stop saying "Nano Banana 2". Same for `family` grouping in Add node / wheel (canvas lane D8).
