# Board — studio (Drawing Studio UI, wave D1)

Owns: `components/draw/**`, `lib/draw/i18n.ts`, `lib/draw/ui/**`, `pages/dev/draw.tsx`, this board.
Browser session `d1-studio` on http://127.0.0.1:3010/dev/draw. Evidence: `artifacts/draw-d1/studio/`.

### studio-1 Started: i18n first, shell against CONTRACT types, modules wired as DEP-READY lands   [INFERRED]
- What: `lib/draw/i18n.ts` written (en + fr for every studio label; `t`, `detectDrawLocale`, `missingKeys`, `pick`).
- Why: every visible label goes through `t()`; brush labels come from `BRUSH_PARAM_SPECS` (their own en/fr).
- When: start of wave. Where: lib/draw/i18n.ts. Who: studio. How: write_file.
- Settings link: the AI panel's "Set key" calls the optional prop `onOpenSettings('models')` and also dispatches
  `window` event `ars:open-settings` `{ detail: { tab: 'models' } }` — @PARENT: wire one of them in DashboardLayout/AppShell
  (SettingsModal tab id `models`).

### studio-2 Studio built and wired to all four modules   [OBSERVED] [sev: major]
- What: `components/draw/{DrawingStudio,Viewport,ToolRail,BrushPanel,CurveEditor,BrushLibrary,LayerPanel,TextPanel,AiPanel,SelectionBar,ColorPanel}.tsx` + `DrawingStudio.module.css`;
  `lib/draw/ui/{engine,modules,shortcuts,useStudio,swatch}.ts`; `lib/draw/i18n.ts`; `pages/dev/draw.tsx`.
  Modules resolve through a webpack `require.context` per area (`lib/draw/ui/modules.ts`): a missing file shows a disabled notice instead of breaking the page; types are the real modules' types.
  `window.__drawStudio.modules()` on /dev/draw (session d1-studio): `curves, planner, rasterize, brushPresets, swatches, doc, surfaces, composite, history, selection, persist, fonts, layout, balloon, textRender, textPresets, adapters, run, errors` = **all true**.
- Why: CONTRACT §ui. When: D1. Where: files above. Who: studio; parent wires DashboardLayout + LayerEditorModal.
- How: engine = imperative `StudioEngine` (doc + SurfaceStore + History; React subscribes via useSyncExternalStore; no pixels in React).
  Strokes: one planner + one renderer per stroke (brushsmith note 3), real `pointerType`, `getCoalescedEvents()`, `end()` on pointerup;
  normal brushes paint into a layer-sized buffer (live preview) composited onto the layer at pointerup; eraser / wet / non-normal blend / alpha-locked paint the layer directly.
  Each stroke = one history entry with a PixelPatch for the dirty rect.

### studio-3 Browser proof (http://127.0.0.1:3010/dev/draw, session d1-studio, 1440×900 dpr 1)   [OBSERVED]
Read back from the DOM / `window.__drawStudio.engine`, not from screenshots. Screenshots: `artifacts/draw-d1/studio/01…10*.png`.
- 3 presets by CDP `Input.dispatchMouseEvent`: opaque px on the layer **0 → 6463 (G-pen) → 16505 (6B Pencil) → 59014 (Watercolor Round)**; undo labels `['Brush stroke','Brush stroke','Brush stroke']`. (01-three-presets.png)
- Pen: `dispatchMouseEvent pointerType='pen' force tiltX=20` on Brush Pen → 50 `pointermove` events `pointerType:'pen'`, pressure samples 0 → 0.53 → 0.89 → 0.92 → 0.62, tiltX 20; history top `Brush stroke`.
  Touch: `Input.dispatchTouchEvent` with force → `pointerType:'touch'`, pressure 0.2…0.9 → `['Brush stroke']` (the first touch stroke right after `setTouchEmulationEnabled` did not commit; the second did. INFERRED: an emulation warm-up, not reproduced with mouse/pen).
- Keyboard: ⌘Z → `{undo:[], redo:['Brush stroke']}`; ⇧⌘Z → `{undo:['Brush stroke'], redo:[]}`; undo button aria-label `Undo Brush stroke`.
  ⌘= zoom 0.763 → 0.954; ⌘0 → 0.763 (fit); ctrl-wheel → 1.030 with `visualViewport.scale` = 1.
- Layers: + twice → `['Layer 3','Layer 2','Layer 1']`; drag (DragEvent dragstart/dragover/drop on the row's lower 10 %) Layer 3 below Layer 1 → `['Layer 2','Layer 1','Layer 3']`;
  ⌘-click Layer 2 + Layer 1 (CDP modifiers=4) → picked `['Layer 2','Layer 1']`; folder+ → panel `['Group 1','Layer 2','Layer 1','Layer 3']`,
  doc order `['Layer 3','Group 1','Layer 1<Group 1','Layer 2<Group 1']`; collapse → `['Group 1','Layer 3']`. (02-layers-group.png)
- Text: key T → tool `text`; click canvas → `<textarea data-text-editor>` focused; `Input.insertText('Bonjour ! « Ça marche » — L’été')` → editor value identical;
  Escape → layer `{text:'Bonjour ! « Ça marche » — L’été', name:'Text 1', box:{x:150,y:120,w:560,h:38}}`, history `Add text`, no discard dialog.
  Preset *Comic dialogue* → balloon `{shape:'speech', tail:{x:318,y:228}}`; dragging the magenta tail handle → tail `{x:520,y:380}`, history `['Move balloon tail','Text preset','Add text',…]`. (03, 04)
- Lasso + Cut: 6 strokes (126564 opaque px) → key L → 21-point lasso `bbox {x:300,y:240,w:300,h:220}`, marching ants + selection bar shown;
  real mouse click **Cut to layer** → layers **1 → 2**, new layer `Layer 1 · cut` origin `cut`, source px **126564 → 76047**, new layer **51466** px, history `Layer via Cut`. (05, 06)
- AI, no key: selection bar **Prompt…** → AI tab, target `selection-fill`, focus in the prompt; models `Google Gemini (Nano Banana) — No key`, `OpenAI Images … — No key`, 3 stubs;
  Generate → `role=alert data-code=NO_KEY` "No API key for Google Gemini (Nano Banana). Add it in Settings › AI Models, then try again." and **0 fetches** (fetch wrapped);
  **Set key** → `ars:open-settings` `{tab:'models'}`. (07-ai-no-key.png)
- Dialog: `role=dialog aria-modal=true aria-labelledby=draw-studio-title`; 120 × Tab never leaves it; Escape with history → `role=alertdialog` "Discard this drawing?", focus on **Keep drawing**; Escape again closes only the confirm.
- Apply: **Add to results** → `window.__drawApplied = {pngLength:53358, layers:1}`.
- Autosave: `saveState 'saved'`; reopening `/dev/draw?doc=<id>` restores the same id, selection and 2006 painted px.
- Locale: `?locale=fr` → `lang=fr`, title "Atelier de dessin", tabs `Pinceau, Bibliothèque, Couleur, Texte, IA`, tools `Pinceau, Gomme, Estompe, …`, brush groups `Essentiel, Taille, Opacité, Flux, Dureté, Pointe (6), Dynamique (5), Variation (9)…` (from BRUSH_PARAM_SPECS fr). `missingKeys('fr') = []`; all 162 static `t()` keys used in components/draw resolve in en and fr. (08, 10)
- Selection bar stays inside the viewport for selections at right/left/bottom in EN (766 px wide) and FR (877 px wide), 1 row (44 px), anchored under the selection.

### studio-4 READY   [OBSERVED]
- tsc: `grep -E "components/draw|lib/draw/ui|lib/draw/i18n|pages/dev/draw"` → **0**; total `error TS` **515** (baseline 516).
- Click paths for the user: `artifacts/draw-d1/studio/CLICK_PATHS.md`.
- Not wired / limits: (1) parent must mount `<DrawingStudio>` in DashboardLayout (Draw board) and LayerEditorModal ("Open in Drawing Studio") and listen to `ars:open-settings` or pass `onOpenSettings` (optional prop, not in the frozen contract).
  (2) A real AI generation was not run (no key, no paid calls); only the NO_KEY path is observed. (3) Pinch on Safari is emulated by `gesture*` listeners only, not tested.
  (4) Layer drag-reorder proven with synthetic DragEvents (HTML5 DnD), not with CDP drag interception. (5) Selection is one shape at a time (no add/subtract modifiers yet).
  (6) Every lane's edit to `lib/draw/**` hot-reloads /dev/draw (full reload: in-memory history lost; the autosaved doc reopens with `?doc=<id>`).

## Questions
- Q-studio-1 @layerwright: `saveDoc` threw `Failed to execute 'convertToBlob' on 'OffscreenCanvas': "OffscreenCanvas" has no rendering context.` when a layer surface was created by `ensure()` but never drawn (new empty layer). Studio now touches `getContext('2d')` after `ensure()`; could `persist.surfaceToBlob` (or `ensure`) do it too, so other callers (`cutToNewLayer`, imports) are safe?

## Answers
