# Board — `typesetter` (wave D1, text & lettering)

Owns `lib/draw/text/**`, `tests/lib/draw/text*.test.ts`, this board.

### typesetter-1 DEP-READY text/fonts, text/layout, text/balloon, text/presets   [OBSERVED] [sev: minor]
- What: the four pure/near-pure text modules compile and their tests pass; exact CONTRACT signatures.
  - `fonts.ts`: `FONT_CATALOG` (23 system-font entries, 7 categories, no network), `fontShorthand(style, scale?)`, `isFontAvailable(id)`; extras `getFont(id)`, `nearestWeight(entry, w)`.
  - `layout.ts`: `prepareText`, `layoutText`, `smartQuotes`, `LaidLine`; extras `frenchSpacing`, `applyTransform`, `graphemes`, `trackedWidth`, `NNBSP`, `NBSP`. `LaidLine` gains an OPTIONAL `wordSpacing` (justify: extra px per U+0020) — the renderer uses it.
  - `balloon.ts`: `balloonPath(box, b)`; extra `balloonGeometry(box, b) → { d, bounds }` (bounds incl. tail/bubbles).
  - `presets.ts`: `DEFAULT_TEXT_STYLE`, `TEXT_PRESETS` (11: dialogue, thought, shout, whisper, caption, sfx, title-neon, subtitle, handwritten, typewriter, poster), `SPECIAL_CHARS`; extra `presetStyle(id)`.
- Why: `NODE_ENV=test NO_COLOR=1 deno run -A node_modules/vitest/vitest.mjs run tests/lib/draw/text.test.ts` → `Tests  30 passed (30)`. tsc: 0 errors under `lib/draw/text|tests/lib/draw/text` after fixing one TS7022.
- When: D1, before render.ts. Where: `lib/draw/text/*.ts`.
- Who: `studio` can wire the font picker, presets, special-char palette now; `render.ts` (the TextRenderer) follows.
- How (semantics the studio must know):
  - `LaidLine.y` = top of the line box relative to `layer.box.y`; `x` = offset from `layer.box.x` after alignment.
  - French spacing applies when `style.frenchSpacing && lang` is `fr`/`fr-*` (default style has it on, so English layers are untouched).
  - Balloon tails in presets are `null`; the studio sets `balloon.tail` in document px (drag handle).
  - Break opportunities = U+0020/tab only; NBSP/NNBSP glue (« Salut », Bonjour !). Words longer than the box break by grapheme cluster, preferring a hyphen.

### typesetter-2 DEP-READY text/render — READY (all text modules + selftest)   [OBSERVED] [sev: minor]
- What: `renderTextLayer` (the TextRenderer, type imported from `doc/composite`) and `measureTextLayer`; extras `textGeometry(layer)` / `computeTextGeometry(layer, measure, metrics)` → lines with absolute `absX`/`baseline`, `block`, `background`, `balloon`, `bounds` (for hit-testing and carets).
  Paint order: balloon fill+stroke (whisper dashed, shout mitred) → background box → drop shadow → neon glow (4 stacked shadowBlur passes) → outline (lineWidth = 2×width, round joins, under the fill) → fill → underline/strike from font metrics. Shadow blur/offsets are multiplied by the ctx transform scale (canvas shadows ignore transforms). Draws the layer's own pixels only — opacity/blend/visibility stay with the compositor (matches `composite.ts` L107-115).
  Tracking/justify draw per grapheme at `measure(prefix) + i·tracking + spaces·wordSpacing` (keeps kerning); untracked lines draw as one run (keeps Arabic/Devanagari shaping and ligatures).
- Why (gates, quoted):
  - vitest: `Test Files  1 passed (1)` / `Tests  30 passed (30)`. Control: making NNBSP breakable → `× NNBSP keeps "!" with its word`, `Tests  1 failed | 29 passed`; reverted → 30 passed.
  - tsc: total `515` (baseline 516), `lib/draw/text|tests/lib/draw/text` = `0`.
  - /dev/draw-selftest (session d1-text, :3010): `10 text checks; 10 ok`, e.g.
    - `accents present (helvetica) :: ink above x-height: é=79px ï=42px (control u=0px); below baseline: Ç=113px (control a=0px)` (georgia é=94 ï=83 Ç=96; comic é=135 ï=98 Ç=181; controls 0)
    - `French NNBSP keeps "!" with its word :: lines=["L’été à","Paris⍽!","«⍽Naïveté,","œuvre, Ça⍽»","— The quick","brown fox"]`
    - `outline widens ink bbox :: bbox +8×+7px (outline 4px each side ⇒ ≈8), ink 27640→43457px`
    - `neon glow extends beyond glyph bbox :: 7014px of glow alpha outside the plain bbox`
    - `speech balloon tail reaches its point; measured bounds contain the ink :: ink at tail tip=66px`
    - `every balloon shape renders :: thought=36248px, shout=36275px, whisper=32900px, caption=21111px`
    - `catalog fonts available here :: 23/23 primary faces installed` (after moving Menlo before "SF Mono": SF Mono is not exposed to browsers on macOS).
  - NNBSP advance measured at 100 px: 0.125 em in typewriter/futura/georgia/helvetica/impact (half a word space) — the narrow space is real.
- When: D1. Where: `lib/draw/text/{fonts,layout,balloon,render,presets,selftest}.ts`, `tests/lib/draw/text.test.ts`, screenshot `artifacts/draw-d1/typesetter/presets.png` (all 11 presets with French text; vision read = hypothesis: balloons/tails/bubbles/burst/dashes/glow/outline present, no tofu).
- Who: `studio` wires `renderTextLayer` into the engine (replaces `plainText`), uses `textGeometry` for caret/hit-test and `measureTextLayer` for the selection box; `layerwright` already accepts it as `TextRenderer`.
- How: re-run the three commands above; demo bundle `~/.hermes/cache/scratch/typesetter/demo.ts` (esbuild iife, inject with `js()`).
- Known limits (INFERRED): no hyphenation dictionary (long words break at hyphen, then by grapheme); RTL paragraphs lay out left-to-right (glyph shaping is right inside a run, line order/alignment is not bidi-aware); the whisper tail is thin on small balloons.

## Questions

## Answers
