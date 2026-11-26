# Board — genfill (wave D1, generative fill / provider broker)

Owns `lib/draw/ai/**`, `pages/api/draw/**`, `tests/lib/draw/ai*.test.ts`, this board.

### genfill-1 Lane started   [OBSERVED] [sev: polish]
- What: read D1.md, CONTRACT.md §ai, lib/draw/types.ts (GenAdapter/GenRequest/GenResult/GenTarget/ModelRef frozen), pages/api/pipeline/generate.ts (Gemini route: body {kind, prompt, system, images[], aspectRatio, model, temperature, apiKey} → {text, dataUrl, model}), stores/settingsStore.ts (`settings.aiProvider.apiKeys` keyed by AIProviderID: GOOGLE_IMAGEN, OPENAI_DALLE, STABILITY, FAL, REPLICATE, CUSTOM), lib/auth/requestAuth.ts (`authenticate(req,res,{allowLocal:true})`).
- Why: studio needs `generateOnto` + `listAdapters` to wire the AI panel.
- When: D1 start. Where: `lib/draw/ai/{errors,canvas,adapters,region,place,run,selftest}.ts`, `pages/api/draw/edit.ts`. Who: genfill; next = studio after DEP-READY.
- How: gates per D1.md — vitest `tests/lib/draw/ai.test.ts`; tsc grep `lib/draw/ai|pages/api/draw|tests/lib/draw/ai`; browser /dev/draw-selftest (session d1-ai).
- Plan for key custody: keys stay in settingsStore (browser). Gemini: sent in the body to the existing /api/pipeline/generate (as the workshop already does). OpenAI / custom: sent ONLY in header `x-ars-model-key` to /api/draw/edit, which forwards it as `Authorization: Bearer` and never logs/stores/echoes it.

### genfill-2 DEP-READY adapters.ts + run.ts (+ region.ts, place.ts)   [OBSERVED] [sev: minor]
- What: `lib/draw/ai/adapters.ts` (listAdapters, getAdapter, CustomModelConfig, listCustomModels/saveCustomModel/removeCustomModel + extras `defaultModelFor(adapter)`, `customAdapterId(id)`, `__setKeyResolver` for tests/self-test only), `run.ts` (generateOnto), `region.ts` (prepareRegion + `planTarget` for a UI preview of the region), `place.ts` (placeResult, `aiLayerName`), `errors.ts` (GenError {code, message, settingsPath:'Settings › AI Models', status?}), `math.ts` (pure), `canvas.ts`, route `pages/api/draw/edit.ts`.
- Why: `Tests 34 passed (34)` (tests/lib/draw/ai.test.ts); tsc errors in `lib/draw/ai|pages/api/draw|tests/lib/draw/ai` = **0**, total **515** (baseline 516).
- When: D1. Where: lib/draw/ai/*, pages/api/draw/edit.ts. Who: studio may wire now.
- How (for studio):
  - `generateOnto(doc, surfaces, {prompt, adapterId, target, text: renderTextLayer, signal})` returns `{doc, layerId, result, pixels}` — `pixels` (PixelPatch[]) is an ADDITIVE field beyond the contract: pass it to `history.push({label: 'AI fill: '+prompt.slice(0,24), before, after, pixels})` so undo/redo restores AI pixels (new layer: before = transparent; replace-layer: before = old pixels).
  - Errors: `catch (e) { e.code, e.message, e.settingsPath }` — codes NO_KEY | UNSUPPORTED | PROVIDER | NETWORK | ABORTED | TOO_LARGE. NO_KEY / UNSUPPORTED are raised before any network call.
  - Model picker: `listAdapters()` (each has `supports` and `keyStatus()`); stubs stability/replicate/fal have `supports` all false → grey them out with "not wired yet". Custom models: `saveCustomModel({id,label,kind:'openai-compatible-images',baseUrl,model,supportsMask})`; their key lives in `settings.aiProvider.apiKeys[<config id>]` (settings UI owns writing it; it is never in 'ars-draw-models').
  - target.selection: `undefined` → doc.selection; `null` → no selection. selection-fill without a selection → UNSUPPORTED "Make a selection first".

### genfill-3 READY — gates + browser self-test   [OBSERVED] [sev: minor]
- What: all ai self-checks PASS on /dev/draw-selftest (session d1-ai, :3010), fetch mocked with a solid magenta 64×48 PNG; no real provider call anywhere.
- Why (quoted `window.__drawSelfTest`, area ai, 8/8):
  - `selection-fill: magenta only inside the circular selection | magentaInside=6948 (π·47²≈6940), paintedOutside(>r+1px)=0, antialias fringe(r..r+1)=142, painted=7374, layer 160x160@48,8`
  - `new layer above the active one, origin.by=ai | index base=0 new=1; origin={"by":"ai","model":"google-gemini/mock-gemini","fromLayerId":"base"}; name="AI · a magenta moon over the …"`
  - `gemini request: route, [source, mask], clientMasked | calls=1 url=/api/pipeline/generate kind=image images=2 aspect=1:1 clientMasked=true`
  - `openai: key only in header, white→transparent mask | url=/api/draw/edit header=set keyInBody=false mask 160x160 alpha centre=0 corner=255 size=1024x1024 clientMasked=true`
  - `replace-layer: pixels replaced inside the layer alpha only | magenta in square=1600/1600, painted outside=0, green left=0, same layer=true, patches=1, layers 2→2`
  - `abort → ABORTED fast | code=ABORTED after 51 ms, surfaces=1`
  - `NO_KEY: typed error, no provider call | code=NO_KEY settingsPath="Settings › AI Models" … providerFetches=0 … settingsKey=missing`
  - `window.fetch restored after the self-test | window.fetch is the same function as before the run`
  - Live route (curl :3010): GET → 405; `{bad` → 400 Malformed JSON; valid body without `x-ars-model-key` → 400; 9 MB body → 413; `Host: evil.example.com` → 401 UNAUTHORIZED.
- When: D1 end. Where: lib/draw/ai/selftest.ts, tests/lib/draw/ai.test.ts. Who: studio wires the AI panel; parent reviews.
- How: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/lib/draw/ai.test.ts`; tsc grep above; browser: open /dev/draw-selftest, read `window.__drawSelfTest`.
- Notes: (1) the page's effect runs twice under React strict mode → the ai self-test serialises its runs (two interleaved fetch mocks once left a mock installed: first run showed `calls=2`). (2) The app already wraps `window.fetch` (auth header attach) — the restore check compares identity, not "native code". (3) `/api/draw/edit` with `openai-compatible` forwards to any http(s) baseUrl the owner/user configured (by design: "any model"); it is guarded by loopback-or-principal, so it is not an open proxy.

### genfill-4 Which providers truly edit with a mask   [OBSERVED code, INFERRED provider behaviour] [sev: minor]
- dall-e-2 (openai adapter, model `dall-e-2`): native inpaint — alpha mask (transparent = edit), square 256/512/1024 stretch; `clientMasked:false`.
- gpt-image-1 (openai default): mask sent, but OpenAI documents it as guidance → `clientMasked:true` (client clip guarantees the edge).
- Gemini (Nano Banana): no mask input; mask sent as a 2nd reference image + system text (white = change, black = keep) → `clientMasked:true`.
- custom OpenAI-compatible: mask sent only when `supportsMask`; result always client-clipped (`clientMasked:true`, server behaviour unknown).
- stability / replicate / fal: not wired (UNSUPPORTED). In every case place.ts clips to the selection (and to the layer alpha for replace-layer) at doc resolution.

## Questions

## Answers
