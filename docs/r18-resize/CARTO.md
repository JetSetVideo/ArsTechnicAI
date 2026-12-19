# R18 Resize — CARTO (root causes + change surface, HEAD 1daddb6, read-only)

Evidence = commands run on 2026-12-19 against the checkout + the user's draft (read-only, no data URLs printed) +
`curl` on :3010 and :3002 from loopback. Scratch: `~/.hermes/cache/scratch/r18/carto/`.

## RS-1 — the saved result does not show (card preview + panel stage)

### Reproduction (facts)
- User card `c195e7bd…` (`image-expand`, title Resize), params `saveTo:'folder'`, `folder:'/Users/macmax/Library/CloudStorage/
  OneDrive-Personnel/LouisRobertPelletier/AI-Generated/'`, `model:'gemini-3-pro-image'`, `outputSize:'2K'`, `ratio:'16:9'`, `fit:'extend'`,
  `anchor:'free'`, placement scale 0.8988. One version: `image = /api/pipeline/save-output?file=<url-encoded outputPath>`,
  `meta.outputPath = …/AI-Generated/Louis-Robert-Car-Paris.png`, 2048×1152, `meta.model = gemini-3-pro-image`, runKey = ranKey.
- File on disk: regular file (not a symlink), 6 552 443 B, owner uid 501 (macmax), first bytes `89 50 4E 47 0D 0A 1A 0A` (real PNG).
  `realpath` = the same path (the folder is a real dir under `~/Library/CloudStorage`; `~/OneDrive` is a symlink TO it).
- `curl http://127.0.0.1:3010/api/pipeline/save-output?file=<that path>` → **400 `{"error":"System folders are off limits"}`**
  (same on :3002). Loopback owner check passed (no 403).
- `.ars-data/saved-outputs.jsonl` **does not exist** on this checkout (no line for this file, no line for anything).

### Root cause — two independent refusals, both must go
1. **Folder guard (first refusal, the 400 the user gets).** `savedPictureFile` (lib/files/saveOutput.ts:409) runs
   `offLimits(dirname)` = `isSystemPath || isBlockedFolder(…, os.homedir(), appRoots())` (saveOutput.ts:37). `isBlockedFolder`
   (lib/files/saveFolder.ts:106-108) maps `/Users/macmax/…` to `/~home/…` and refuses every `homeRest` matching `^library\//` —
   so ALL of `~/Library/CloudStorage/**` (OneDrive, iCloud Drive via `~/Library/Mobile Documents`, Dropbox, Google Drive…) is a
   "system folder". The same rule runs again on the REAL path in `assertRealFolder` (saveOutput.ts:67-72), so a typed
   `~/OneDrive/…` (symlink) would pass the typed check and still fail on the real path. → **Yes: `~/Library/CloudStorage` must be
   allowed explicitly** (typed AND real-path checks share `isBlockedFolder`, so one allow-list entry there covers both).
2. **Ledger (second refusal, hidden behind the first).** Even with the folder allowed, saveOutput.ts:417 refuses with 404
   "Only pictures this app saved can be shown" because the file is not in `SAVED`. The Resize result was written by
   **`/api/expand/run` → `runExpand` → its own `writeExclusive`** (lib/expand/server.ts:276-292, called at :477) — a copy of the
   save logic that never calls `rememberSavedFile` (saveOutput.ts:118). Only `saveOutput()` (saveOutput.ts:331) records files.
   The runner then points the card at the preview route anyway: `image: savedPictureUrl(r) ?? r.thumb`
   (lib/pipeline/runners/resize.ts:123; `savedPictureUrl` = lib/files/saveClient.ts:62-65).
3. **Why the write was allowed at all (guard mismatch).** The expand route's guard is the OLD one: `isSystemPath`
   (lib/expand/paths.ts:47-53) blocks `/library/` only at the disk root, not `~/Library`; no `isBlockedFolder`, no realpath, no
   app-root check, no W_OK pre-check. `outputFolder` (server.ts:185-198) and `writeExclusive` (server.ts:277) use only that. So
   R16 SEC-04 (real path) / K7 (dot-folders, the app checkout, `.ars-data`) do **not** apply to Resize saves today — a Resize can
   write into `~/.claude`, `~/.ssh`… (typed), `~/Library/LaunchAgents`, or the checkout. This is a security gap in its own right,
   and the reason the save and the preview disagree.
4. Side issues seen on the way: `pages/api/expand/run.ts` has no `checkOnly` preflight, so a refused folder is discovered only
   AFTER the paid Gemini call (R16 "preflight before paying" not applied); the expand route has no `x-ars-project` owner
   sidecar for library saves (the Generate route writes one, saveOutput.ts:332-335).

### The fix (keeps R16 SEC-04/05 + K7)
- **F1 — one save path.** Resize writes through `saveOutput`'s guards, not its own: in lib/expand/server.ts replace the local
  `outputFolder` system check + `writeExclusive` with the files-lane helpers — `resolveOutputFolder`-equivalent checks
  (`offLimits` typed) → `assertRealFolder(folder)` (real path) → `assertWritableFolder` → `writeExclusive` from
  lib/files/saveOutput.ts → **`rememberSavedFile(outputPath)` when the folder is not the library**. Library saves also get the
  owner sidecar (`ownerSidecarName` + `makeOwnerRecord(projectId)`); the route reads `x-ars-project` like save-output.
  (Minimal variant if the expand lane must stay small: keep server.ts's writer but call `assertRealFolder` before writing and
  `rememberSavedFile` after it. The rest of F1 is the security half of the gap.)
- **F2 — allow cloud folders, explicitly and narrowly.** lib/files/saveFolder.ts: before the `^library\//` refusal, allow
  `homeRest` starting with `library/cloudstorage/<provider>/…` (at least one segment BELOW CloudStorage: the CloudStorage root
  itself and its dot-files stay blocked) and `library/mobile documents/com~apple~clouddocs/…` (iCloud Drive). Everything else
  in `~/Library` stays blocked. Because `assertRealFolder` and the preview both call `isBlockedFolder`, this one rule covers typed
  path, real path, save, `checkOnly` and preview. `isSystemPath` (expand/paths.ts) needs no change (it never blocked them).
- **F3 — SEC-05 unchanged.** Preview keeps: owner-only (`canUseLocalPaths`, route :53), no symlink (`lstat`), real folder check,
  ledger membership, magic bytes (saveOutput.ts:404-424). Nothing is served from CloudStorage unless THIS app wrote it.
- **F4 — the user's existing file.** It is not in the ledger and never will be retro-actively (writing it there by hand = the
  forbidden "write"). After F1+F2 the card shows it only after a re-save. Options for SPEC: (a) accept (R16 precedent: "previews
  of saves made before R16 404 until re-saved — expected"), (b) a one-time owner-only **adopt** rule: a file is servable when a
  project draft's variant `meta.outputPath` names it, the version came from a run (`meta.runKey`), and bytes sniff as a picture —
  this widens SEC-05 (a draft is client-written), so (a) + a visible "Saved file can't be shown — Re-save to show it" state is
  the safe default. A **free** re-show also exists: Fit/Zoom re-run (no model) or a "Copy into project folder" action.
- **F5 — card fallback when the preview fails.** Today `<img src=save-output?file=…>` that 400/404s shows a broken/empty box
  (PipelineNodeCard.tsx:1565-1568 renders `active.image` as is; no onError). Add an onError state: "The saved file can't be
  shown here — <reason> · Show in Finder" rather than an empty preview.

### Panel stage `ExpandFields_clip` empty
- The stage (components/workshop/expand/ExpandFields.tsx:261-291) draws the SOURCE picture (`source.src`, from
  `useExpandSources` → the wired Generate's active version `/generated/New-character---Asset-Graph_generate_1.png`, 200 on :3010),
  never the result. Layout for the user's params (computed with lib/expand/resize.ts via Deno): canvas 2048×1152, rect
  {x 33, y 288, w 1208, h 680}, inside the canvas → the `<img>` must be visible when the wired source loads.
- Empty clip = `found.sources` empty AND no "Your picture" placeholder is impossible (`noPic` renders then), so an empty clip
  means the `<img>` is present but has nothing to paint — see the live check below (section "RS-1 stage, live").

### RS-1 stage, live (free check, browser session on :3010 /home, no project opened)
- `new Image()` on the stage's source `/generated/New-character---Asset-Graph_generate_1.png` → loads, 1344×756. So
  `useExpandSources` (useExpandSources.ts:102-118) resolves and the stage gets its `<img>`; the clip is NOT empty for the
  wired source on this checkout. The same probe on the card URL `/api/pipeline/save-output?file=…` → `onerror` (the 400 above).
- Not reproduced (the user's own tab was not touched; opening "New character — Asset Graph" in the headless profile would
  autosave into the real draft). Remaining candidates for "clip empty" in the user's tab, in order: (a) the stage shows the
  SOURCE by design — the user expects the RESULT there (the only result view is the broken card preview); (b) the stage is
  inside the Shape section and the `wired` selector (useExpandSources.ts:59-70) JSON-compares the whole Generate front incl.
  `x.image`; any re-render race leaves `status:'loading'` with stale `sources` (sources only reset on 'error'). → The fix lane
  should make the stage show the result when a version exists (toggle "Source | Result", Result = active version image via the
  SAME preview URL) and give both `<img>`s an onError state. Judge with a sandbox copy of the user's scene (legacy rebuild recipe).

## RS-2 — the facts replace the card subtitle
- Today: card header subtitle = `def.subtitle` "Reframe, extend and set output size · saves a new version"
  (lib/pipeline/nodes/resize.ts:17) → `importLabels.subtitle` (components/workshop/PipelineNodeCard.tsx:1321) → plain
  `<div nodeSubtitle>` (PipelineNodeCard.tsx:1526) because image-expand has no `cardRun:false`.
- The wanted string is EXACTLY `planLine(src, settings, layout)` (lib/expand/resize.ts:291-299): Deno run on the user's params
  printed `2048 × 1152 px (2K, 16:9) · your picture 1344 × 756 → shrunk to 90 % · model frame 16:9 · 2K`.
- Change surface: with `cardRun:false` (RS-3) the header uses `NoRunSubtitle` (PipelineNodeCard.tsx:353-385) whose `base` is
  `def.subtitle`. Give Resize a registry `Card` face (like Generate) OR a `cardSubtitle` override: new pure
  `resizeCardLine(node, src)` in lib/expand/resize.ts (short form: `2048 × 1152 · 16:9 · 2K · picture → 90 %` + `· Extend (AI)` /
  `· Crop (free)`), source size from the wired front's `meta.width/height` (Generate versions carry them) — never load the image
  on the card. Selector must return a string (cheap, R16 perf rule). Path sources (`params.sources`): size unknown on the card →
  "N pictures · 16:9 · 2K".

## RS-3 — no price, no Run on the card
- Price + Run come from the generic footer: PipelineNodeCard.tsx:1624-1640 renders `<CardRunButton>` for every card without
  `cardRun:false`; the price is `usePricing` → `≈ $x for Run` (components/workshop/flow/CardRunButton.tsx:98-106).
- Fix: register Resize with `cardRun: false` (ResizePanel.tsx:208 `registerNodePanel('image-expand', {…, cardRun:false})`);
  the versions badge then moves into the preview (PipelineNodeCard.tsx:1592-1608, already generic).
- Money bug to fix in the same wave: the toolbar/card price for Resize is NB2 2K whatever the card asks
  (lib/pipeline/runQuote.ts:178-184 hard-codes `model:'nb2', imageSize:'2K'`) while the default model is Pro
  (lib/expand/prompt.ts:21; pricing.ts:62 vs :64 — Pro output images cost 2× NB2 per token) → **under-quote**. It also prices a
  FREE crop/letterbox/scale as a paid call (no `needsModel` check) and `PAID_EXECUTIONS` (runQuote.ts:56) marks every Resize as
  paid → toolbar confirm for a free crop. Fix: runner-owned `estimate` in `registerRunner('image-expand', …, { estimate })`
  (lib/pipeline/runners/resize.ts:146) using `resizeLayout` per job (wired meta sizes; unknown size → price as paid, never
  under-quote) and the card's model + `layout.tier`; runs = jobs needing the model only.

## RS-4 — model chip + versions at the top; no fake "fallback"
- The false sentence: `cardModel()` returns **NB2 for every `execution:'expand'` card** (lib/pipeline/runState.ts:176) instead
  of `params.model`; `answeredBy` (runState.ts:254-265) compares the version's `meta.model` = `gemini-3-pro-image` (what really
  ran) to that NB2 → "Nano Banana Pro (fallback — the card asks for Nano Banana 2)" (CardRunButton.tsx:105 / :143). No fallback
  happened. Fix: an `image-expand` branch in `cardModel` → `modelByApiId(params.model ?? DEFAULT_EXPAND_MODEL)`
  (lib/pipeline/generateModels.ts:218) — every EXPAND_MODELS value (lib/expand/prompt.ts:13-19) is an API id in MODEL_OPTIONS.
- Real fallback risk: `makeGeminiCaller` tries `[call.model, ...EVERY EXPAND_MODEL]` (lib/expand/gemini.ts:51) → a Lite request
  can be answered (and billed) by Pro. R16 rule = fallbacks only to models priced ≤ the asked one; R17 FIX = refused option is
  1 call + plain sentence. Align: no fallback (or cheaper-only) + `{code:'model-unavailable', tried}` so `noteModelFailure` works.
- Chip: `ModelChip` (components/workshop/nodePanels/ModelChip.tsx:72) is Generate-only in its rules — `modelMenuRows`
  (runState.ts:598), `modelSwitch` returns null for non-generate (runState.ts:697-699), menu prices via `modelMenuPrices`
  (generate only, ModelChip.tsx:92-93). Needed: `image-expand` branches — rows = models that can EXTEND (all generateContent
  picture models; GOOGLE-OPTIONS §2: Pro/NB2.5 10 ratios, others 14; Lite + NB2.5 are 1K only → greyed for 2K/4K outputs or
  snap `outputSize`), price = `estimate` for 1 picture, switch = ONE `retypeNode(id, {model, …snapped})` + label "Switched
  Resize to <Model>". Per-model memory: reuse `PER_MODEL_PARAM` idea (generateModels.ts:440-474) for `outputSize`/
  `originalPixels` only (`__perModel` stays out of keys).
- Placement: top of the card face with the versions badge (Generate face pattern, GenerateCardFace.tsx) and top of ResizePanel
  (replaces the "Model" select section, nodes/resize.ts:72-74).

## RS-5 — Extend / Fit / Zoom / scale: what exists, what is missing
- Already in lib/expand: `fit: 'extend' | 'crop' | 'fit'` (resize.ts:37-41, 66); `crop` = cover-scale crop with 9 anchors
  (resize.ts:226-243); `fit` = letterbox in `fitColour`; `ratio:'keep'` + outputSize = plain scale; per-side extend %
  (extendTop…); outputSize source/1K/2K/4K/8K/exact (resize.ts:43-50, 148-160); free placement + scale only for Extend
  (resize.ts:228-234); `needsModel = fit==='extend' && !covered` (resize.ts:257); `dryRun` (server.ts:85, 386);
  `fitModelOutput` registration + colour match (server.ts:302-367); `originalPixels` keep/redetail (resize.ts:260-265).
  **Shrink %**: free placement scale < 1 shrinks (the user's 90 %), although the Output size help says "never shrunk"
  (nodes/resize.ts:50) — wording to fix.
- Server free path (no model): server.ts:445-472 builds a canvas, lays the resized original at `rect` and crops by `visible`
  — a pure sharp crop/scale/letterbox, already exercised by "Crop/Fit (free)". **Fit and Zoom need NO model.**
- Missing for **Zoom** (focus area): crop mode ignores `placement` (`anchor:'free'` only honoured for extend, resize.ts:228).
  Add: `fit==='crop' && anchor==='free'` → rect from placement with scale ≥ cover scale, clamped so rect ⊇ canvas (no empty
  band); the stage editor (ExpandFields.tsx:182-215) then drags a crop box. Server unchanged (rect/visible already generic).
- Missing for **Fit = smaller format, no bars**: that is today's `crop` (cover). Today's `fit` (letterbox) invents bars —
  keep it as an option under Fit ("bars" toggle) or drop it per SPEC.
- UI mode switch: one `mode` chip row Extend (AI) · Fit (free) · Zoom (free) · Scale (free) mapped onto (`fit`, `anchor`, `ratio`)
  — mapping pure in lib/expand/resize.ts (`modeOf(params)`, `modePatch(mode)`), no new server params.
- Free runs still go through `/api/expand/run` with the key: fine, but runQuote must not price them (RS-3) and `cardRuns`/
  freshness should still stamp runKey (they save a file).

## RS-6 — no "Expand & save" in the inspector
- Button: components/workshop/NodeInspector.tsx:928-938 (`def.execution === 'expand'` → runNode / requestExpandStop), progress bar
  :925-927. It is outside the `!replaceForm` block, so ResizePanel (replaceForm, no `ownsRun`) still gets it. It calls
  `runNode(id, apiKey)` with no toolbar quote/confirm (only the store's own price guard).
- Also stale words: ResizePanel.tsx:144-146 "· Extend uses your Google key (Nano Banana Pro by default)" and NodeInspector.tsx:807.
- **Trap:** this button is the only per-picture **Stop** for a Resize batch. Toolbar Stop = `stopRun: () => set({ isRunning:
  false })` (stores/pipelineStore.ts:2780) — the Resize runner polls `ctx.stopped()` = `consumeExpandStop(id)`
  (pipelineStore.ts:2449), set only by `requestExpandStop`. Removing the button without making `stopRun` call
  `requestExpandStop(id)` for every `runningNodeIds` entry (hub, ~1 line) leaves a 40-picture batch unstoppable mid-card.
- Dead code note: the store's own `execution === 'expand'` branch (pipelineStore.ts:2537-…) is shadowed by
  `runnerFor('image-expand')` (pipelineStore.ts:2367, runner registered at runners/resize.ts:146). Leave it (hub), don't fix twice.

## RS-7 — "Last saved: …" moves to the Versions tab
- Today: ResizePanel.tsx:150-152 (`status==='done'` → `Last saved: <meta.outputPath>`) — and a duplicate for generic expand forms
  at NodeInspector.tsx:815-819 (not shown for Resize: replaceForm).
- Versions tab is generic: NodeInspector.tsx:595-… (`tab === 'layers'`, "Versions (n)" list of rows). No per-type slot.
- Reuse: `versionRows` / `lastSaved` (lib/pipeline/versionInfo.ts:86, :154) already read Resize variants (`meta.folder`,
  `meta.outputPath`, `url`) → `{name, where, library, path}`; words via `placeWord` (components/layout/explorerReveal.ts).
- Change: hub slot `versionsHead?: React.ComponentType<{node}>` in nodePanels/registry.tsx, rendered at the top of the layers tab
  (NodeInspector.tsx:~596); Resize registers a head "Last saved Louis-Robert-Car-Paris.png in OneDrive › AI-Generated · Show in
  Finder" (+ the preview-unavailable reason from RS-1 F5). Delete ResizePanel.tsx:150-152.

## RS-8 — Save section like Generate's Output
- Resize Save params: lib/pipeline/nodes/resize.ts:82-93 — `saveTo` library|same|subfolder|folder (label "Project library"),
  `subfolder` 'resized', `folder` text, `nameTemplate` (RESIZE_NAME_TEMPLATE), `format` same|png|jpg|webp|tif, `quality` slider.
  Panel extras: ResizePanel.tsx:98-131 (client-only name preview with `renderName`, no taken-name check), :184-196 (Choose
  folder…, name preview), :109-116 (Same folder disabled for wires; "the project library" wording).
- Generate's Output (target pattern): components/workshop/nodePanels/GeneratePanel.tsx:601-645 — folded summary
  (`outputSectionSummary`, :135), "Saved X · next Y · in <place>" line (`outputLine` + `useCheckedNames` → real next names from
  `/api/pipeline/next-names`), format ChipRadios, name + token chips, Save to (`PROJECT_PLACE` "Project folder"), Choose folder…,
  sub-folder (= name prefix in the project folder), `confirmAbove`, "Last saved to …".
- Value mismatch: Generate stores `saveTo:'project'`, Resize `'library'` (same place: expand server `outputFolder`
  server.ts:194 → `generatedDir()`). Do NOT rewrite stored values (runKey/fingerprint, R16 key rule); show `library` as
  "Project folder", accept `'project'` as an alias in `outputFolder` + the panel.
- Fewer choices: keep Save to · name · format; `quality` only under JPEG/WebP; `tif` behind "Same as original"; drop the
  separate "Sub-folder beside the original" label (Generate wording "sub-folder"). Same-folder for a wired LIBRARY picture
  (the user's case: source = public/generated) = Project folder (saveOutput K7 rule, saveOutput.ts:209-214) — expand's
  `outputFolder` would instead write INTO public/generated without the owner sidecar; F1 covers it.

## RS-9 — hooks for the swarm (not designed here)
- Multi-format from one picture: runner already loops jobs × `variantCount` (runners/resize.ts:104-135); a `ratios[]` param
  would loop ratios with the SAME layout code (each a version, {ratio} token exists in renderName).
- Batch over an Import of N: already supported (`ctx.allPictures` / import variants, runners/resize.ts:30-70).
- Previews before paying: `dryRun` (server.ts:386) returns the plan without cost; Fit/Zoom/Scale results are free to render.
- Better Extend: NB3 hard mask (GOOGLE-OPTIONS §2 "Hard mask": white = editable new area) is a true outpaint; today Extend sends
  a grey frame + prompt via generateContent and repairs with `fitModelOutput`. Pro/NB2.5 lack 1:4/4:1/1:8/8:1 (10 ratios).

## LANE SPLIT (files disjoint; parent owns the hubs)
| Lane | Files (only these) | Items |
|---|---|---|
| **HUB (parent)** | stores/pipelineStore.ts · types/pipeline.ts · lib/pipeline/catalog.ts · components/workshop/nodePanels/registry.tsx | `stopRun` → `requestExpandStop` for running ids (RS-6); registry slots `versionsHead?` (RS-7) and `cardLine?`/subtitle override (RS-2); no catalog change expected |
| L1 FOLDER | lib/files/saveFolder.ts (+ tests/lib/r18-folder.test.ts) | F2 CloudStorage + iCloud Drive allow-list (one segment below; root + dot-files stay blocked); prove typed + real path + preview |
| L2 EXPAND-SAVE | lib/expand/server.ts · pages/api/expand/run.ts (+ test) | F1 one save path (assertRealFolder, assertWritableFolder, saveOutput `writeExclusive`, `rememberSavedFile`, owner sidecar, `x-ars-project`, `saveTo:'project'` alias, checkOnly preflight before paying) |
| L3 GEMINI | lib/expand/gemini.ts | no fallback to pricier models (R16/R17), structured `model-unavailable` + `tried` |
| L4 LAYOUT | lib/expand/resize.ts · lib/pipeline/nodes/resize.ts | Zoom (crop + free placement, clamped), `modeOf/modePatch`, `resizeCardLine`, wording ("never shrunk"), Save param labels/aliases, model param options |
| L5 RUNSTATE | lib/pipeline/runState.ts · lib/pipeline/runQuote.ts | `cardModel` image-expand branch, `modelMenuRows`/`modelSwitch` expand branches + per-model memory, expand estimate uses model + tier + needsModel, free = not paid |
| L6 RUNNER | lib/pipeline/runners/resize.ts | `registerRunner` estimate + blocker (folder check), model-failure note, versions meta (`saveTo`, `library`) |
| L7 CHIP | components/workshop/nodePanels/ModelChip.tsx (+ .module.css) | expand prices/rows in the menu (no Generate-only calls) |
| L8 STAGE | components/workshop/expand/ExpandFields.tsx · ExpandFields.module.css · useExpandSources.ts | Zoom crop box, Source/Result toggle, img onError, stage-empty repro |
| L9 FACE | components/workshop/nodePanels/ResizeCardFace.tsx (new, + .module.css) | facts line, model chip + versions badge at top, preview-unavailable state |
| L10 PANEL | components/workshop/nodePanels/ResizePanel.tsx | `cardRun:false` + `Card` + `versionsHead` registration, ModelChip at top, mode chips, Save section = Generate Output, remove Last saved + stale subtitle |
| L11 INSPECTOR | components/workshop/NodeInspector.tsx | remove Expand & save + progress for image-expand, render `versionsHead`, drop :807 words |
| L12 CARD | components/workshop/PipelineNodeCard.tsx | subtitle override slot for no-run cards, `<img>` onError → reason state (all cards with save-output URLs) |

## ORDER
1. **RS-1 hotfix first, alone** (user-visible, security gap): HUB none → L1 FOLDER + L2 EXPAND-SAVE in parallel → re-save one
   picture to a scratch CloudStorage-like path (never the user's OneDrive) and curl the preview 200; prove HEAD fails (alias
   HEAD copies). The user's existing file needs a re-run/re-save (F4) — say so.
2. HUB contracts (registry slots, stopRun) committed before wave 2.
3. Wave A (pure, parallel): L3 GEMINI · L4 LAYOUT · L5 RUNSTATE — unit tests incl. "no key change" golden for runKey of the
   user's Resize card (fingerprint must not move, or the toolbar re-offers a paid run).
4. Wave B (UI, parallel): L6 RUNNER · L7 CHIP · L8 STAGE · L9 FACE · L10 PANEL · L11 INSPECTOR · L12 CARD.
5. Integrate (tsc ratchet, vitest), then blind + informed judges, then walk (1440×900 + 1280×720, faked `/api/expand/run`,
   counted calls; free modes must make 0 Gemini calls and 0 confirms).
