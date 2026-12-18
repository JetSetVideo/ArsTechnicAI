# R16 — NODE SENTENCE (proposal, digestion lane, 2026-12-18)

User: "the software uses nodes to replicate coding but in a manual user interface where each node is a part of a coding sentence that
can be run. It should show and reflect all the available and possible options to tweak."
Evidence for every claim below: `~/.hermes/cache/scratch/r16/audit/digestion.md` (DIG-nn). Status: **proposal — not built, not approved.**

## 1. The grammar

A pipeline reads left → right as one sentence. Each card is one clause; a wire is the word that joins two clauses.

| Code | Canvas | On the card |
|---|---|---|
| a value (string, file) | a **source card** — Prompt, Import, Sketch, Character | a noun phrase: *“A Renault 1910 car…”*, *portrait.png* |
| a function call | an **action card** — Generate, Edit, Upscale, Film | a verb clause: *Make 2 pictures 16:9 with Nano Banana 3* |
| an argument | a **wire into a named input** | a preposition + the source's chip: *from ‹Prompt›*, *using ‹portrait.png› as subject* |
| a keyword argument | an **option** | an underlined word inside the clause: *‹2›*, *‹16:9›*, *‹2K›* |
| return value | the **output port** | *→ ‹name›.webp in ‹folder›* |

Rules:
- **S1 — The card face IS the sentence.** The catalog subtitle ("Pictures or text from prompts, pictures and sketches") is replaced by the
  live sentence. Every underlined word is a chip; a click opens that one option in place (popover = the same field as the inspector).
- **S2 — The inspector is the same sentence, expanded.** Same order, one section per clause part; nothing in the inspector that the sentence
  does not mention, and nothing in the sentence that the request does not carry (P5).
- **S3 — Defaults are written, not hidden.** A default prints in dim type (*‹square — no picture to copy›*), so the user sees what will be sent.
- **S4 — An empty slot is a question, not an error.** *Make 1 picture from ‹what? — wire a Prompt or a picture›* in neutral grey, never red
  "Set up / 1 to fix" until the user presses Run (DIG-03).
- **S5 — Every option the model really takes is reachable; no option that the request drops** (GN-9; today Seed is fake — DIG-01).
- **S6 — Ports carry the noun.** A port label is the preposition + role (*from words*, *subject picture*, *layout sketch*), not a type name.

## 2. Sentences per family

Chips in ‹ ›. *(dim)* = default printed but not set by the user.

### 2.1 Text family — Prompt (`prompt`, execution author)
- Hand-written: **Say ‹“A Renault 1910 car in the street of Paris…”›, avoid ‹“text, watermark”›, with ‹{bg}› = ‹white | marble | oak›.**
  - ‹{var}› chip shows its filler: a wired card name or the list (= runs). An empty var is *‹{bg}: wire text or give a list›* (DIG not new; L10).
- AI writing: **Write ‹a screenplay (Fountain)› of ‹2 min› in ‹English› with ‹Gemini 3.8 Flash› from ‹logline, setting, tone…›** — one paid text call.
- Output port: *words* (+ *avoid* travels with it; today it becomes the "Avoid:" line).
- Options (all exposed today): text, negative (Avoid), variables, lists, generationMode, model, format, length, language, brief fields ×8.

### 2.2 Picture family — Import (`import`, execution import)
- **Bring ‹1 picture: portrait.png, 600 × 800, original kept› from ‹files›** · *note ‹why these: light, framing›*.
- Folder: **Bring ‹40 pictures› from ‹folder shop/›** → downstream reads *one run per picture* when it is the subject set.
- Output port: *picture* (1) or *pictures* (set) — same family colour, the count is a badge on the port (fixes DIG-02's two colours).
- Options: kind (auto from files), note. **Gap:** the note is not sent by Generate (DIG-15) — either send it as the picture's caption in the
  "Pictures attached" list (*portrait.png — borrow the light*) or drop the field.
- Same family, same grammar: Sketch (*Draw ‹layout› on ‹16:9›*), Annotate (*Mark ‹3 regions› on ‹portrait.png›*), Palette (*Hold ‹5 colours›*),
  Style DNA (*Look ‹oil, warm, grain› · avoid ‹…›*).

### 2.3 Generate — the mix (`generate`, execution banana-image)
Image mode, full sentence:

> **Make ‹2› ‹pictures› ‹16:9› at ‹2K› with ‹Nano Banana 3›**
> **from ‹Prompt: “A Renault 1910…”›**
> **using ‹portrait.png› as ‹subject› · ‹Sketch› as ‹layout, follow closely› · ‹Mara Voss› as ‹cast›**
> **avoid ‹text, watermark› · seed ‹random›**
> **→ save as ‹Paris_renault_{n}›.‹webp› in ‹Paris film/Generated›** · ≈ $0.08 · 2 runs

Text mode: **Write ‹a description› as ‹plain text› with ‹Gemini 3.8 Flash› from ‹portrait.png› + ‹spec.pdf› → save as ‹…›.txt**

Card face (collapsed) = first line + the inputs line + the save line; the price/run line is the Run target's job (toolbar, GN-4).
The picture role is part of the sentence (*as subject*), changed by clicking the role word — one chip, the same 4 values as today's inspector
chips (DIG-12). A picture dropped anywhere on the card lands as **subject** (first picture) or **reference** (next ones); Sketch and
Picture + notes are only reached by dropping on those named rows or by clicking the role word (*as ‹subject ▾›* → layout sketch / notes) (GN-1, DIG-02).

## 3. Every option per model (Generate) — what the model takes vs what the UI shows

Sources: lib/pipeline/nodes/generate.ts (def), components/workshop/nodePanels/GeneratePanel.tsx (shown), lib/pipeline/generatePlan.ts (plan),
lib/pipeline/runners/generate.ts (sent), pages/api/pipeline/generate.ts (NB2/text route), lib/nb3/ops.ts (NB3 body), lib/pipeline/bananaModels.ts.
"Exposed": **Yes** = a field; **Implicit** = derived from wires; **No** = the code/API takes it, the UI has no field; **FAKE** = a field whose value
never reaches the model; **—** = not applicable.

| Option (sentence word) | Nano Banana 2 (`gemini-3.1-flash-image`, generateContent) | Nano Banana 3 (`gemini-nano-banana-3`, Interactions `edit`) | Text (`gemini-3.x-flash`) | Exposed today | Proposal |
|---|---|---|---|---|---|
| count ‹2› | client loop, 1–6 per combination | same | same | Yes "How many each" (slider) | keep; word *Make ‹2›* |
| shape ‹16:9› | 10 ratios (`GEMINI_ASPECT_RATIOS`) | 14 ratios (+1:4 4:1 1:8 8:1) | — | Yes, 10 + "Same as the picture" | per-model list; 4 extra NB3 ratios; print *‹square — no picture›* (DIG-09) |
| size ‹2K› | 1K / 2K / 4K (`imageConfig.imageSize`; route retries without it) | 1K / 2K / 4K / **8K**; masked edit billed at 2K | — | Yes 1K/2K/4K | add 8K for NB3; say *masked → 2K* |
| model | route falls back through `BANANA_IMAGE_MODELS` | fixed id | 4 text models | Yes (nb2/nb3; textModel) | default = a model the key serves (GN-2) |
| words (prompt) | text part | `input.text` (required for edit) | text | Implicit (Prompt wire) **+ Instruction field** | one place: the Prompt card; Instruction folds into *‹+ add words›* only when nothing is wired (DIG-08) |
| avoid (negative) | route has a `negative` part — Generate does not use it; sends "Avoid: …" inside the prompt | inside the prompt | inside the prompt | Implicit (Prompt Avoid, Style DNA) | show *avoid ‹…›* on the sentence (read-only chip → opens the Prompt) |
| pictures cap | 14 (`refCap`) | source + 12 refs (`MAX_PICTURES.nb3 = 13`) | 14 | No (warning only) | print *using 3 of 14* |
| picture role | words in "Pictures attached" | first = source image, rest `refs` labelled | words | Yes (inspector chips only) | role word on the card (DIG-12) |
| sketch strength | words (`sketchPhrase`) | words | — | Yes (only when a sketch is wired) | *as ‹layout, follow closely›* |
| regions / mask | words only | hard mask when a change region fits | — | Implicit (Annotate) | *keep outside ‹pixel for pixel›* when masked |
| seed ‹random› | **not sent by the route** | not in the op | — | **FAKE** (Seed + seed lock) | remove both, or send `generationConfig.seed` only if the model honours it (probe free/no-spend first) — DIG-01 |
| thinking | — | minimal / medium / high (Generate hard-codes `minimal`) | — | No | NB3 only: *think ‹minimal›*, price follows |
| background | — | auto / transparent / opaque | — | No | NB3 only: *on ‹transparent›* |
| brand colours / font | — | `brandColors` ≤ 8 hex, `fontStyle` | — | No (Palette goes as a picture) | Palette wire → brandColors for NB3; font word |
| temperature / system | route accepts `temperature`, `system` | — | route accepts | No | leave out (not asked; say so in docs, no fake field) |
| safety settings | not in code | not in code | not in code | — | none — do not invent |
| text task / format / fields | — | — | 8 presets, plain / JSON, fields | Yes | *Write ‹a description› as ‹JSON: title, colour›* |
| NB3 from words only | — | `validateOp` refuses `edit` without image | — | blocker sentence | OPEN: whether the model can do words → picture is unverified (needs one paid probe on the user's yes) — GN-2 |
| file name / folder / format | save-output | same | .txt/.json | Yes (Save section, below the fold) | the last line of the sentence, always visible (GN-6, DIG-07) |
| spend guard | `confirmAbove` | same | same | Yes | stays in the Run confirm, not in the sentence |

## 4. Colour families (dark workshop)

One hue per FAMILY, applied to ports, wires, card accent strip, inspector chips and Add-input chips. Stage colour stops being a hue:
stages keep their name/icon in the Add menu with a neutral tint (DIG-05). Measured surfaces: canvas #0A0A0B, card #131121, inspector #171723,
opaque menu #222228. Ratios = the colour used as text/stroke on that surface (WCAG 2.x, computed).

| Family | Types (PipelinePortType) | Hex | canvas | card | inspector | menu | Port shape (colour-blind cue) |
|---|---|---|---|---|---|---|---|
| Picture | image, image-set, palette, style, mask, storyboard | **#FBBF24** | 11.85 | 11.13 | 10.63 | 9.48 | square |
| Text | text, script, shotlist, subtitle | **#38BDF8** | 9.24 | 8.68 | 8.28 | 7.38 | circle |
| Generate mix | Generate card accent + its out port in mode=image→picture / text→text | gradient **#FBBF24 → #38BDF8** (mid #9ABE8E) | ≥ 9.19 every stop | ≥ 8.63 | ≥ 8.24 | ≥ 7.35 | — |
| Character | character, location ("Characters & places") | **#FB7185** | 7.35 | 6.91 | 6.59 | 5.88 | diamond |
| Audio | audio | **#34D399** | 10.29 | 9.67 | 9.23 | 8.23 | rounded bar |
| Video | video, media (Film input), timeline | **#A78BFA** | 7.27 | 6.83 | 6.52 | 5.81 | triangle |
| Other | data, any, 3d, format | **#A1A1AA** | 7.72 | 7.25 | 6.92 | 6.17 | ring |

- Today failing: image #A855F7 (4.00 menu, 4.49 inspector), video #EC4899 (4.48), stage Script #6366F1 header text (3.54) — DIG-06.
- Chip text on a family fill must be dark (#0A0A0B ≥ 7.27 on every fill); white on these fills is 1.7–2.7 (fails).
- Rose (character) vs emerald (audio) is weak for deuteranopes → the port shape column carries the meaning, colour is the second cue.
- Single picture vs set: same amber, the set shows a count badge (*×40*) — never a different hue (DIG-02).
- Wires keep the source family colour; a wire into a Generate keeps its own family to the port (no colour change at the end).

## 5. Card + inspector order (follows the sentence)
1. Header: icon + title + short id; status chip (Ready / Waiting for words or a picture / Running / Failed — Fix model).
2. Sentence line 1 (verb + count + shape + size + model) · line 2 (inputs with roles) · line 3 (save as … in …). Preview below.
3. Inspector: "Show exact request" (prompt + N pictures, GN-7) → Make (count, shape, size, model, model-only options) → Inputs (full width, role
   word per row) → Avoid/seed → Save (name, folder, format). No run row (toolbar runs, GN-4/GN-7).

## 6. Open decisions for the SPEC
1. Seed: remove (honest) or wire `generationConfig.seed` after a no-spend probe — the user decides (DIG-01).
2. Keep Generate's Instruction field? Proposal: only as "+ add words" when no Prompt is wired (DIG-08).
3. Style/Location as picture ROLES duplicate the Style/Location PORTS — keep one (DIG-12).
4. NB3 words-only: one paid probe on the user's yes; until then the blocker sentence stays (GN-2).
5. Stage hues → neutral (reverses W7 stage colouring on cards) — say it to the user.
6. Import "Why these?" — send as picture caption, or remove (DIG-15).
