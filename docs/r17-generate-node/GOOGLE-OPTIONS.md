# R17 GX-9 — Google's documented options for its image models, mapped to the Generate node

Read 2026-12-19 from Google's current docs (sources below). Repo at HEAD `e973cd8`, read-only. No paid call was made and no key was sent.
`ai.google.dev/gemini-api/docs/*` now redirects to `aistudio.google.com/docs/*`, and `ai.google.dev/api/*` redirects to `aistudio.google.com/api-reference/*`. The two hosts serve the same pages.

## Sources (cited as [tag])

| Tag | URL | What it gives |
|---|---|---|
| IG | https://ai.google.dev/gemini-api/docs/image-generation | Guide (Interactions API): model list, features, limits, thinking table, aspect/size tables per model |
| IGgc | https://aistudio.google.com/docs/image-generation.md?generate-content=true | Same guide, generateContent variant (NB 2.1 examples) |
| PR | https://ai.google.dev/gemini-api/docs/pricing | Prices for all 6 image models |
| M-NB3 | https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-3 | NB3 model card: features, 8K, field names on both APIs, Batch prices |
| M-21 | https://ai.google.dev/gemini-api/docs/models/gemini-nano-banana-2.1 | NB 2.1 model card |
| M-NB2 | https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-image | NB2 model card |
| M-LITE | https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite-image | NB2 Lite model card |
| M-PRO | https://ai.google.dev/gemini-api/docs/models/gemini-3-pro-image | Nano Banana Pro model card |
| M-25 | https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-image | Nano Banana (legacy) model card |
| REF-GC | https://ai.google.dev/api/generate-content → https://aistudio.google.com/api-reference/generate-content/generate-content | `generationConfig` / `imageConfig` / `safetySettings` / `Part.imageMetadata` |
| REF-IX | https://ai.google.dev/api/interactions-api → https://aistudio.google.com/api-reference/interactions | `generation_config`, `response_format` (ImageResponseFormat), `tools.google_search.search_types`, `safety_settings`, image `annotations` |

## 1. Models Google documents (Dec 2026)

| Marketing name | Model id | Status per [IG] | Inputs | Notes |
|---|---|---|---|---|
| Nano Banana 3 | `gemini-nano-banana-3` | latest; "Use Nano Banana 3 for new projects" | text, image, video [M-NB3] | Interactions + generateContent [M-NB3]; in: 131,072 tokens, out: 65,536 |
| Nano Banana 2.1 | `gemini-nano-banana-2.1` | update to NB2, Oct 2026 | text, image, video, PDF [M-21] | the primary workhorse in the generateContent guide [IGgc] |
| Nano Banana 2 | `gemini-3.1-flash-image` | "previous-generation" [IG] | text, image, video, PDF [M-NB2] | Feb 2026 |
| Nano Banana 2 Lite | `gemini-3.1-flash-lite-image` | fastest/cheapest; "not optimized for multiple reference inputs or multi-turn" | text, image, video, PDF [M-LITE] | out: 4,096 tokens; SynthID + C2PA |
| Nano Banana Pro | `gemini-3-pro-image` | premium, reasoning, text fidelity | image, text [M-PRO] | interleaved text+image output [IG] |
| Nano Banana | `gemini-2.5-flash-image` | legacy; "migrate to Nano Banana 2 Lite" | image, text [M-25] | `-preview` deprecated |

Imagen is shut down [IG]. There is no "Nano Banana 3 Pro" and no `gemini-3-pro-image` 8K.

## 2. Options per model (documented)

| Option | NB3 `gemini-nano-banana-3` | NB 2.1 | NB2 `gemini-3.1-flash-image` | NB2 Lite | Pro `gemini-3-pro-image` | NB 2.5 |
|---|---|---|---|---|---|---|
| Aspect ratios | 14: 1:1 2:3 3:2 3:4 4:3 4:5 5:4 9:16 16:9 21:9 + 1:4 4:1 1:8 8:1 [IG tables] | 14 (same) [IG] | 14 (same) [IG][M-NB2] | 14 [M-LITE] | 10 (no 1:4/4:1/1:8/8:1) [IG table] | 10 [IG table] |
| Image sizes | 1K (default), 2K, 4K, **8K** (v1beta, timeout ≥300 s); **no 512** [IG][M-NB3] | 1K (default), 2K, 4K; no 512 [IG][M-21] | **512 (0.5K)**, 1K (default), 2K, 4K [IG][M-NB2] | 1K only [M-LITE] | 1K, 2K, 4K [IG table] | 1024-class only (1290 tok) [IG table][M-25] |
| Size field syntax | uppercase `K` only; `1k` is rejected [IG] | same | same; `512` in API enum [REF-GC][REF-IX] | — | — | — |
| Max reference images | 14 total: ≤10 objects (high fidelity) + ≤4 characters [IG] | same [IG][M-21] | same [IG] | not stated ("not optimized for multiple references") | 14 total: ≤6 objects + ≤5 characters + ≤3 style refs; "5 with high fidelity" [IG] | "works best with up to 3" [IG] |
| Thinking | `minimal` / **`medium` (default)** / `high` [IG thinking table] | minimal / medium (default) / high | **minimal (default) / high** | minimal (default) / high | always on, not configurable (not in the levels table; "cannot be disabled" [IG]) | none [M-25] |
| Thinking field | Interactions `generation_config.thinking_level`; generateContent `generationConfig.thinkingConfig.thinkingLevel` (`MINIMAL…`) [REF-IX][REF-GC] | ← | ← | ← | — | — |
| Background / alpha | `auto` (default) / `transparent` / `opaque`; transparent + `image/jpeg` → 400 [IG][M-NB3]; Interactions `response_format.background`, generateContent `imageConfig.background` (`AUTO/TRANSPARENT/OPAQUE`) | not available ("NB3 only") | not available | not available | not available | not available |
| Output MIME | `image/png` or `image/jpeg`; unset + opaque → jpeg [IG]; `response_format.mime_type` | `image/png` / `image/jpeg` (ImageResponseFormat) [REF-IX] | ← | ← | ← | ← |
| Delivery | `inline` or `uri` [REF-IX] | ← | ← | ← | ← | ← |
| Pictures per call | 1 per request (no image-count field; "the model won't always follow the exact number of image outputs the user asks for" [IG]); layers/cutouts/upscale return several | 1 | 1 | 1 | 1 (interleaved stories: several) | 1 |
| `candidateCount` | generic generateContent field [REF-GC]; image guide silent | ← | ← | ← | ← | ← |
| Search grounding | `tools:[{type:'google_search', search_types:['web_search','image_search']}]`; no real people images from web search [IG][REF-IX] | web + image | web + image | **not supported** [IG][M-LITE] | web search [M-PRO] (image search not listed) | not supported [M-25] |
| Grounding display rule | must show `search_suggestions` from `google_search_result` when using Image Search [IG] | ← | ← | — | — | — |
| Safety settings | Interactions `safety_settings[{type: hate_speech/dangerous_content/harassment/sexually_explicit/jailbreak, threshold: block_low_and_above/block_medium_and_above/block_only_high/off}]` [REF-IX]; generateContent `safetySettings` (+ civic_integrity) [REF-GC]. Image refusals come back as `finishReason` `IMAGE_SAFETY` / `IMAGE_PROHIBITED_CONTENT` / `NO_IMAGE` … [REF-GC] | ← | ← | ← | ← | ← |
| Seed | `generation_config.seed` / `generationConfig.seed` exist as generic fields [REF-IX][REF-GC]; the image guide never documents a seed effect on pictures | ← | ← | ← | ← | ← |
| Temperature / top_p | **deprecated on NB3**: they apply to the text model, not image diffusion [IG Limitations]; generateContent: "silently ignored on Gemini 3.6 Flash and newer" [REF-GC] | not stated | not stated | not stated | not stated | not stated |
| `max_output_tokens` | **unsupported on every Nano Banana model**: omit it; it can break requests [IG] | ← | ← | ← | ← | ← |
| Multi-turn editing | `previous_interaction_id` (recommended way to iterate) [IG]; not with `svg_layering` | yes | yes | "not optimized" | yes | yes |
| Hard mask | `annotations:[{type:'image_metadata', reference_type:'base_image'|'mask'}]` (generateContent `Part.imageMetadata.referenceType BASE_IMAGE/MASK`); mask = PNG, same EXIF-oriented size, white >127 = editable, ≥1 white px; base 512×512 … 2K patch budget, ≤8:1 [IG][REF-IX][REF-GC] | — | — | — | — | — |
| Tasks | `image_config.task`: `upscale` (1–14 images, no text, no aspect ratio, 2K/4K/8K, 8K needs a ≥2K-tier input, no tools) · `svg_layering` (SVG + PNG preview, single-turn, no tools) [IG][M-NB3] | — | — | — | — | — |
| Prompt-only features | layer decomposition 3–6 layers; object segmentation; depth/normals/instance maps [IG] | — | — | — | — | — |
| Video → image | yes [IG] | yes | yes | yes | no | no |
| Text rendering languages | best in EN, ar-EG, de-DE, es-MX, fr-FR, hi-IN, id-ID, it-IT, ja-JP, ko-KR, pt-BR, ru-RU, ua-UA, vi-VN, zh-CN [IG Limitations]; tip: generate the text first, then the picture | ← | ← | ← | ← (best text: "Use Gemini 3 Pro Image for professional asset production") | ← |
| SynthID | on every generated image [IG] | ← | ← | ← + C2PA [M-LITE] | ← | ← |
| Batch API | supported, half price [M-NB3][M-21][M-LITE] | ← | ← | ← | supported | supported |
| Media resolution (input) | `mediaResolution` LOW/MEDIUM/HIGH [REF-GC] | ← | ← | ← | ← | ← |

### Prices per output picture (Standard; Batch = half where listed)

| Model | Input $/1M | 0.5K | 1K | 2K | 4K | 8K | Source |
|---|---|---|---|---|---|---|---|
| NB3 | 1.50 | — | $0.0336 (1,120 tok) | $0.0504 (1,680) | $0.113 (3,780) | $0.3402 (11,340) | [PR][M-NB3] |
| NB 2.1 | 1.50 | — | $0.0336 | $0.0504 | $0.113 (3,780 tok)* | — | [PR][M-21] |
| NB2 | 0.50 | $0.045 (747) | $0.067 (1,120) | $0.101 (1,680) | $0.151 (2,520) | — | [PR][M-NB2] |
| NB2 Lite | 0.25 | — | $0.0336 | — | — | — | [PR][M-LITE] |
| Pro | 2.00 ($0.0011/input image, 560 tok) | — | $0.134 (1,120) | $0.134 (1,120) | $0.24 (2,000) | — | [M-PRO] |
| NB 2.5 | 0.30 | — | $0.039 (1,290) | — | — | — | [M-25] |

Thinking tokens are billed at the text-output rate, and Google bills them by default [IG]. Grounding: 5,000 free searches a month (shared), then $14 per 1,000, with a cap of 1,500 a day [PR].
\* **Google contradicts itself on NB 2.1:** the pricing card says 4K = 3,780 tokens ($0.113), but the NB 2.1 aspect table in [IG] says 4K = 2,520 tokens. Bill from `usage`, not from either number.
Also: the generateContent API reference lists `imageSize` as `512/1K/2K/4K` with no 8K [REF-GC], while [M-NB3] says NB3 does 8K on both APIs. The repo sends 8K only through Interactions, so it is not affected.

## 3. Repo mapping — Generate node (lib/pipeline/generateModels.ts → generatePlan → runners/generate.ts → routes)

Legend: **EXPOSED** = in the panel and sent · **SENT-HIDDEN** = sent but the user cannot change it · **NOT SENT** = documented but absent · **FAKE** = in the UI or code but not documented.

The model select offers only `nb2` (`gemini-3.1-flash-image`, generateContent via `/api/pipeline/generate`) and `nb3` (`gemini-nano-banana-3`, Interactions via `/api/nb3/run` → `lib/nb3/ops.ts buildInteraction` kind `edit`).

| Documented option | NB2 card (generateContent) | NB3 card (Interactions) | Evidence |
|---|---|---|---|
| Model choice | EXPOSED: nb2 / nb3 only. NB 2.1, Pro, Lite and 2.5 are NOT selectable. They are only server fallbacks (`BANANA_IMAGE_MODELS`, SENT-HIDDEN) | ← | nodes/generate.ts:46, bananaModels.ts:2, generate.ts:135 |
| Aspect ratio | EXPOSED, but only **10 of the 14 documented**: 1:4/4:1/1:8/8:1 are missing (`NB2_RATIOS`), and the route snaps them to 10 (`GEMINI_ASPECT_RATIOS`) | EXPOSED, all 14 (`response_format.aspect_ratio`; dropped when masked) | generateModels.ts:51, bananaModels.ts:35, ops.ts:257 |
| "Same as the picture" | sends no ratio = documented default ("matches input, else 1:1") ✓ | ✓ | generateModels.ts:107, [IG] |
| Image size | EXPOSED 1K/2K/4K. **512 NOT SENT** (not offered, and `normalizeImageSize` drops it) | EXPOSED 1K/2K/4K/8K. With a mask, 4K/8K are **silently sent as 2K** (ops.ts:253). Not documented (see §4) | generateModels.ts:60/67, bananaModels.ts:41/73 |
| Thinking level | **NOT SENT**: docs offer minimal/high (default minimal) | EXPOSED minimal/medium/high. Generate always sends it, default `minimal` (Google default = `medium`) | runners/generate.ts:434, [IG] |
| Background | n/a (correctly absent) | EXPOSED auto/transparent/opaque; `auto` is sent as "omitted" | ops.ts:254, generatePlan.ts:604 |
| Output MIME | NOT SENT (model default) | SENT-HIDDEN: always `image/png` | ops.ts:256 |
| Save format (webp/png/jpg) | local transcode after the call. **Not a Google option.** Default `webp`; GX-6 wants PNG. JPEG drops alpha | ← | nodes/generate.ts:95 |
| Delivery inline/uri | NOT SENT (inline default) | NOT SENT | — |
| Number of pictures | EXPOSED as `variantCount` = N separate billed calls (honest: no image-count field). `candidateCount` NOT SENT | ← | generatePlan.ts |
| Reference images | EXPOSED: ≤14 (`refCap`) ✓ | EXPOSED: ≤13 (Subject + 12 refs, `ops.ts` cap 12). Docs allow 14; the "14 incl. the mask" rule is the repo's own reading | generateModels.ts:66, ops.ts:119 |
| Objects vs characters limit (10 + 4; Pro 6 + 5 + 3 style) | NOT SURFACED: the panel never warns past 4 characters or 10 objects | NOT SURFACED | [IG] |
| Search grounding (web / image) | **NOT SENT** (no `tools`). pricing.ts already prices searches (`SEARCH_PRICE_USD`) | **NOT SENT** | grep: no `google_search` in lib/pages/components |
| Safety settings | NOT SENT | NOT SENT | grep: none |
| Seed | NOT SENT. Docs have a generic `seed` field; its image effect is undocumented | NOT SENT | generateModels.ts:46 |
| Temperature | NOT EXPOSED. The route forwards `temperature` if a caller sends one (Generate doesn't). Deprecated for NB3 | not sent ✓ | generate.ts:146 |
| `max_output_tokens` | not sent ✓ | not sent ✓ | — |
| responseModalities | SENT-HIDDEN `['TEXT','IMAGE']` ✓ | `response_format.type:'image'` (image only); `['text','image']` when masked ✓ | generate.ts:145, ops.ts:258 |
| Multi-turn (`previous_interaction_id`) | NOT SENT: every run is single-turn | NOT SENT (`interactionId` is parsed but never reused) | ops.ts:274 |
| Hard mask | n/a ✓ | EXPOSED via annotated change regions → base+mask PNG ✓ | runners/generate.ts:424 |
| upscale / svg_layering / layers / cutout / perceive | n/a | NOT on Generate; EXPOSED in the inspector Edit tab (`Nb3Panel`) | ops.ts |
| Video input | NOT SUPPORTED (pictures/text only) | NOT SUPPORTED | — |
| 8K / long-run timeout | n/a | server timeout 330 s ≥ the documented 300 s ✓ | nb3/server.ts:67 |
| Batch API (−50%) | NOT USED | NOT USED | — |
| Negative ("Avoid: …") | SENT as an extra text part (Style DNA). Docs advise "semantic negative prompts" instead of "no X" | not sent | generate.ts:132, [IG] |
| "Follow the sketch" slider | prompt words only. **Not a Google option** (it does not claim to be one) | ← | generatePlan.ts:667 |

## 4. Repo claims that contradict (or go beyond) the docs

1. **NB2 ratios:** `generateModels.ts:52` ("Nano Banana 3 adds very tall / very wide strips") and `bananaModels.ts:34` ("The aspect ratios Gemini image models accept") are wrong. Google lists 1:4/4:1/1:8/8:1 for NB2, NB 2.1 and NB3, and [REF-GC] lists all 14 for `imageConfig.aspectRatio`. The route also snaps 1:4 to 9:16 for any generateContent model.
2. **NB2 sizes:** `GEMINI_IMAGE_SIZES = 1K/2K/4K` omits `512`, which NB2 documents ($0.045).
3. **"Every option a model takes is listed" / "Thinking levels (NB3 only)"** (`generateModels.ts:10/38`) is false: NB2 has minimal/high thinking, and NB 2.1 has minimal/medium/high.
4. **Thinking default:** the field says the first level is "what Generate sends by default" (`minimal`). Google's NB3 default is `medium`, and the ops.ts `edit` default is `medium`. The Generate card and the Edit tab therefore send different defaults for the same model.
5. **Masked output clamped to 2K** (`ops.ts:253`) and "masked outputs bill at 2K even when 1K is asked" (`generateModels.ts:44`, `estimate.ts`) are **not in the docs**. The docs only limit the BASE image to the 2K patch budget. The skill notes this was observed in a live run, so keep it, but label it observed and tell the user when 4K/8K becomes 2K (no warning today).
6. **Seed:** "no model takes one" (`generateModels.ts:9/46`) goes too far. Both APIs have a generic `seed` field, and Google simply does not document its effect on images. Not sending it is right; the wording should be "Google documents no seed for pictures".
7. **Default model nb2 is the expensive one:** `FALLBACK_MODEL = 'nb2'` (`gemini-3.1-flash-image`) costs $0.067/1K. NB3 and NB 2.1 cost $0.0336/1K, and Google says to use NB3 (or 2.1) for new projects. `generateModels.ts:74` calls nb2 "today's default", which contradicts [IG] "previous-generation".
8. **Error wording:** `generate.ts:286` tells an NB2 user to "use a key that can call Nano Banana 3" when the NB2 route fails.
9. **Price estimate for NB2 at 4K** (`generatePlan.ts:419`): it uses NB3's token table (4K = 3,780) × $60 = $0.227 against the documented $0.151 (2,520 tokens), so it over-quotes by about 50%. 1K and 2K match. `requestCostUsd` (`generate.ts:310`) prices every model with 1,290 tokens in and out. That is fine as a comparator but not a documented price (Pro input is 560/image).
10. **Lite reference cap 3** (`lib/bible/refs.ts:20`) is a guess: the docs give no number for Lite. The 2.5 = 3 value is documented.
11. **NB3 refs 12 + Subject = 13**: the docs allow 14. The "API: 14 images incl. the mask" (`ops.ts:58`) is the repo's reading, not a documented rule.
12. **pricing.ts table:** all six image rows match [PR] (input / text out / image out, and 2.5 at $0.039 per image) ✓. `NB3_IMAGE_TOKENS` 1,120/1,680/3,780/11,340 ✓.
13. **Labels:** model names and ids ✓ (Nano Banana 2 = `gemini-3.1-flash-image`, Pro = `gemini-3-pro-image`). 8K is NB3-only ✓. Background is NB3-only ✓.

## 5. Gaps to close (GX-9)

1. **Model menu (GX-2):** add NB 2.1, Pro, Lite and 2.5 as real choices, each with its own option set (table §2). Make NB3 (or the cheapest served model) the default for new cards. `defaultImageModel` already ranks by price.
2. **NB2 options:** add 1:4/4:1/1:8/8:1 and `512`. Send `thinkingConfig.thinkingLevel` (minimal/high). Fix `GEMINI_ASPECT_RATIOS`/`normalizeAspectRatio` so generateContent never snaps a valid ratio.
3. **Thinking default:** pick one rule for the Generate card and the Edit tab (Google: `medium`). Show the thinking-token cost in the price.
4. **Search grounding (web + image):** a toggle on NB3, 2.1, NB2 and Pro (web only on Pro, none on Lite or 2.5). Send `tools:[{type:'google_search', search_types:[…]}]`. Display `search_suggestions` (required for image search). Count searches into the quote ($14/1k after 5k free). No grounding with upscale or SVG.
5. **Safety:** an optional per-card threshold (`safety_settings` / `safetySettings`). Map `IMAGE_SAFETY`/`IMAGE_PROHIBITED_CONTENT`/`NO_IMAGE` finish reasons to plain refusal text (the route already returns 422 `no-picture`).
6. **Output MIME:** let PNG/JPEG be the model output (NB3 now forces PNG). Make the save default PNG (GX-6). Block JPEG with a transparent background in the UI (it returns a 400).
7. **Reference limits:** show "≤ 4 characters · ≤ 10 objects" (Pro: 5 · 6 · 3 style) next to Inputs and warn when they are exceeded. Raise the NB3 cap to 14 unless a live test proves the mask counts.
8. **Mask + 4K/8K:** warn "masked edits come back at 2K" instead of clamping silently. Or test whether 4K output works with a ≤2K base.
9. **Multi-turn:** keep `interactionId` on the version and offer "Edit this result" through `previous_interaction_id`. This avoids re-uploading the picture.
10. **Price fixes:** NB2 4K = 2,520 tokens; NB2 512 = 747; Pro 1K = 2K = 1,120 and 4K = 2,000; Pro input image = 560 tokens. Build a per-model token table instead of reusing `NB3_IMAGE_TOKENS`.
11. **Text rendering:** an optional "text in the picture" field plus the 15 best languages from [IG] as a hint (no API field exists; it goes in the prompt).
12. **Not to add (no doc support):** seed control, temperature, `max_output_tokens`, an image-count field, 8K on any model other than NB3, background on non-NB3 models.
13. **Later / optional:** Batch API (−50%) for big batches, video input (NB3/2.1/NB2/Lite), and `delivery: 'uri'` for 8K payloads.
