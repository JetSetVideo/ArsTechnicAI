# R14 Character Bible — CONTRACT (binding for lanes BIBLE-PANEL, SHEET+STYLE, CONSUMERS, STUDIO-BRIDGE, VOICE)

Written by lane CORE after landing the model. PROMPT.md (approved SPEC) still rules; this file fixes the code shapes.
Everything in §1-§5 exists and is tested (tests/lib/bible-*.test.ts, 47 tests). Change a signature only through
`artifacts/r14-assets/<lane>/proposals.md` → parent. Import everything from `@/lib/bible` (barrel `lib/bible/index.ts`).

## 1. Data model — `lib/bible/model.ts`
```ts
const BIBLE_PARAM = 'bible'; BIBLE_NODE_TYPE = 'character-profile'; BIBLE_REFS_PORT = 'refs'; BIBLE_VOICE_PORT = 'voice';
VIEWS: {id, yaw, label}[]        // front 0 · front-left 45 · left 90 · back-left 135 · back 180 · back-right 225 · right 270 · front-right 315
EXPRESSIONS = neutral joy sadness anger fear surprise disgust contempt   // 8 core; custom words allowed (string)
INTENSITY_WORDS {1:'subtle',2:'moderate',3:'strong'} · LIGHT_SETUPS flat three-point rembrandt butterfly split high-key low-key rim
BUILDS slim average athletic heavy muscular · BIBLE_LIMITS (all §3 ranges) · BIBLE_DEFAULTS (UI defaults; NOT sent unless set)
interface RefTags { view?: ViewId; expression?: string; look?: string /*Look id*/; light?: string /*setup id*/; age?: number }
type RefSource = 'import' | 'wired' | 'board' | 'studio';  interface BibleLink { nodeId; variantId }
interface BibleRef { id; url /*/generated/… never data URLs in drafts*/; tags: RefTags; approved?; source; link?; board?; heroKey?; width?; height?; name? }
interface Look { id; name; makeup?; hair?; wardrobe?; dirt? /*0-3*/ }
interface AgeStage { id; years; delta?; heightCm? }
interface VoiceSample { id; url; label?; durationSec?; format?; link? }
interface VoiceProfile { samples; engine?: 'say'|'gemini'; voiceId?; language?; pitchSt?; paceWpm?; energy?; timbre?: string[]; accent?; accentStrength?; loudnessLufs?; testLine?; style? }
interface Consent { subject?; scope: ('likeness'|'voice')[]; expires?; file?; recordedAt? }
interface CharacterBible { v: 1; name; gender?; identityLock: string[]; heightCm?; headsTall?; build?; ageYears?; ageStages: AgeStage[];
  skinTone? /*Monk 1-10*/; eyes?; hair?; appearance?; looks: Look[]; activeLookId?; voice: VoiceProfile; consent?; refs: BibleRef[];
  heroRefId?; notes: { role?, personality?, want?, need?, arc? } }
interface LightSpec { setup; azimuth?; elevation?; keyFill?; kelvin?; time? }
interface BibleRequest { view?; pitch?; lens?: number|'ortho'; expression?: string|{id, intensity?}; look?; light?: string|LightSpec; age?; layout?; model?; budget? }
```
- `emptyBible()` · `newBibleId(prefix)` · `viewOf(id)` · `lightSetupOf(id)` · `lookFor(bible, id?)` (asked → active → first) · `heroOf(bible)`.
- `normalizeBible(raw)` — tolerant reader: fills missing arrays, clamps numbers to BIBLE_LIMITS, drops unknown keys and a dangling `heroRefId`. JSON round-trip = identity (CB-05).
- **Stored in `node.params.bible`**. Pictures/audio are `/generated/…` URLs. Voice data is NEVER put in image prompts.

## 2. Pure functions — `lib/bible/**`
**legacy.ts** (AR-21, CB-05)
- `bibleOf(node) → CharacterBible` — THE read: `params.bible` (normalised) ?? `fromLegacy(params, title)`. Memoised per params object (same object while params unchanged). **Never writes.**
- `fromLegacy(params, title?)` — old fields → bible (deterministic ids `legacy-ref-n`, `look-a`; first ref = approved hero master). `hasStoredBible(node)` · `withBible(node, bible)` (node with params.bible; same node if same object).
- `applyLegacyPatch(bible, flatPatch)` — old flat editor patch (`name`, `gender`, `appearance`, `wardrobe`, `age`, notes, `voiceStyle`, `accent`, `refs` = ordered URLs, first = hero) applied to a bible.

**compile.ts** (CB-01) — fixed order `PHRASE_ORDER = identity → scale → look → view → expression → light → style → layout`; only SET fields are sent; a missing value drops its whole clause.
- `compileBible(bible, request?, style?) → { phrases: {key, text}[], text, negatives }` (phrases capitalised; `negatives` = style negatives, never in `text`).
- Phrase builders (lower-case, exported for UI previews): `identityPhrase` ("Character: Mara Voss, 20 years old, woman; skin tone Monk 3, green eyes, … hair; {appearance}. Identity lock (never change): a; b; c." — an age-stage request says "Same person at 70 years old: {delta}. Keep the identity lock."), `scalePhrase` ("172 cm (5′8″) tall, 7.5 heads tall, athletic build."), `lookPhrase` ("make-up: …; hair: …; wearing …; lightly dirty." — named "Look “X”:" when several looks), `viewPhrase` ("front view (0°), eye level, orthographic."), `expressionPhrase` ("moderate joy expression, same face."), `lightPhrase` ("Rembrandt lighting, key from front-right at 30°, key-to-fill 2:1, 5600 K."), `azimuthWord(deg)`.
- `bibleLine(bible)` — compact line = Character version text / Prompt `{var}` / Generate "Characters:" ("Mara Voss — 20 years old, woman; wearing yellow raincoat").

**style.ts** (CB-02) — `STYLE_DNA_TYPE = 'style-dna'`, `STYLE_REFS_PORT = 'refs'`
- `compileStyle(params) → { positive, negatives, key }` — "Style: watercolor, Kodak Portra 400 film look, soft pastel, heavy film grain." Numbers become words only away from neutral; `avoid` → `negatives` only.
- `styleFromNode(node)` (empty unless style-dna) · `styleRefsOf(styleId, nodes, edges)` (pictures wired into Style DNA refs; Import = all) · `tagList(v)` · `negativeText(list)` ("photo, harsh shadows").

**refs.ts** (CB-03)
- `refCap(model?)` — 2.5-flash/flash-lite image 3 · Gemini 3.x image / NB3 14 · unknown 6 (`REF_CAP_DEFAULT`).
- `pickRefs(bible, request?, cap?)` — hero master first, then best tag match (view 4, expression 3, look 3, age 3, light 2; approved +1, stale −2), ≤ min(cap, budget).
- `labelRefs(bible, refs, start=1) → LabelledRef[]` `{refId, url, label: "Reference n — {name} {tag}", tag, hero, stale}` · `refTagText(bible, ref)` ("hero master" | "left profile view, joy expression, look Smoky, Rembrandt light, age 45" | "reference (file.png)") · `refsLine(labelled)` ("Reference pictures, in order: …." — goes FIRST in a prompt).
- **`bibleFor(node, request?, {style?, start?}) → { bible, name, phrases, prompt, negatives, refs, refsLine, voice }`** — the ONE consumer entry point. `start` numbers after earlier pictures (two characters: second starts at 1 + first.refs.length).

**stale.ts** (CB-08) — `heroKeyOf(bible)` ('' none) · `isRefStale(bible, ref)` · `staleRefIds(bible)` · `isBoardStale(bible, versionMeta)` (`meta.heroKey` ≠ current) · `approveHero(bible, refId)` (pure; same bible if already).
Boards MUST stamp `heroKey: heroKeyOf(bible)` on refs they add and `meta.heroKey` on their versions.

**lineup.ts** (CB-07) — `cmToFtIn(cm) → {ft, inch, text:"5′8″"}` · `ftInToCm` · `formatHeight(cm)` ("172 cm (5′8″)") · `headsTallForAge(age)` · `lineupLayout(members[{id,name,heightCm}], {widthPx, heightPx, topPad?, minScaleCm?}) → {items[{…, heightPx, x, slotW, label}], maxCm, pxPerCm, baselineY, marks}` · `lineupRatioError(items)` (gate ≤ 0.02).

**edit.ts** — `addRefs(bible, NewRef[])` (unique URL) · `addVoices(bible, NewVoice[]) → {bible, refused}` (cap 5) · `wiredBibleInputs(charId, nodes, edges)` · `reconcileWired(bible, wired)` · `hasWiredBible(charId, bible, edges)`. Every op returns the SAME bible when nothing changes.
`NewRef { url; tags?; source?; board?; heroKey?; approved?; link?; name?; width?; height? }` · `NewVoice { url; label?; durationSec?; format?; link? }`.

## 3. Store actions — `stores/pipelineStore.ts` (each = ONE undo step, own label)
| Action | History label |
|---|---|
| `bibleEdit(nodeId, label, (bible) => bible): boolean` — legacy card converted on this first edit; false + no step when the same bible comes back; the Character version follows in the same step | the `label` you pass. Use: `Set <name> height to 172 cm (5′8″)`, `Renamed character to <name>`, `Added look <look>`, `Set <name> ages to 20, 45, 70`, `Tagged <file> as <tag>`, `Removed picture from <name>`, `Edited <name> identity lock`, `Recorded consent for <name>`, `Set <name> voice <param>` |
| `addRefsToBible(nodeId, NewRef[], label?) → number` | `Added N picture(s) to <name>` |
| `addVoiceToBible(nodeId, NewVoice[], label?) → {added, refused}` (≤ 5; show `refused` — nothing dropped silently) | `Added N voice sample(s) to <name>` |
| `approveHeroMaster(nodeId, refId) → boolean` | `Approved hero master of <name>` |
| Wire an Import into Character `refs` (pictures) / `voice` (audio) | existing `Linked X to Character`; the bible's wired refs/samples change in the SAME step (`installBibleSync`, lib/pipeline/bibleSync.ts) |
- **Wired sync rule**: refs with `source:'wired'` (+ samples with `link`) = exactly what the wires carry now (Import = every version, new imports join, removed wire/version leaves); tags/approval of kept ones survive; hand/board refs are never touched. Never runs on load; legacy cards without bible wires are never rewritten.
- **Drop on the card** (BIBLE-PANEL): upload with importFlow (`uploadImportPicture` / `/api/import/file`) then ONE `addRefsToBible` / `addVoiceToBible` call per drop.
- Character version (`characterRefs.ts`): stored bible → `text = bibleLine`, `image` = hero (else first ref), `meta.refs` = ALL ref URLs hero first; legacy card → the exact W10 line (nothing goes stale). `withCharacterVersion(node, newId)` = pure version sync.

## 4. Runs, ports, requests (decisions)
- **Style DNA = compiled LIVE by consumers (decision).** `wireText(styleDna)` returns `styleFromNode(src).positive` → every text consumer (generic banana branch, runner `ctx.texts.style`, Prompt) gets the current params without a Run. The generic branch also sends wired Style DNA negatives as `negative`. Runner `lib/pipeline/runners/styleDna.ts` only refreshes the card version (`text` = positive, `meta.negative`, `meta.negatives`, `meta.refs`, `meta.styleKey`; free; unchanged → nothing). **CONSUMERS**: generatePlan's style input must read `styleFromNode(i.source)` + `negatives` (today it still reads the version text) and send `styleRefsOf` pictures.
- **Negative channel**: `BananaRequest.negative?: string` (types/pipeline.ts); `/api/pipeline/generate` appends it as its own part `Avoid: … .` after the prompt. Route image cap raised 6 → 14 (callers cap with `refCap`).
- **Character Sheet runner** `lib/pipeline/runners/characterSheet.ts`: `sheetPlan(sheet, {character?, style?, face?, graph?}) → {prompt, negative, pictures[{url,label,role:'bible'|'face'|'style',refId?}], heroKey, warnings}` (pure; `SHEET_LAYOUTS` layout → request) · `sheetWires(ctx)`. Prompt = refsLine + "Character reference sheet." + compileBible(… layout last). Versions carry `meta.heroKey`, `meta.bibleRefs`, `paramsSnapshot.__prompt/__negative`. Measured request (browser, faked route): see HANDOFF.
- Sheet template (fallback `buildPrompt` only): own fields in optional clauses, no default `{artStyle} style`.
- **Ports**: Character inputs `script` (script) · `refs` "Pictures" (image-set, multi) · `voice` "Voice samples" (audio, multi); output `character` unchanged.
- **Generate labels (DR-5)**: character pictures labelled `<name> — <refTagText>` ("Mara Voss — hero master"). The 4-picture cap and everything else in generatePlan is CONSUMERS'.

## 5. UI slots + data attributes
- `components/workshop/nodePanels/CharacterBiblePanel.tsx` (STUB → BIBLE-PANEL): `registerNodePanel('character-profile', { Panel, replaceForm: true, ownsRun: true, Card })` (imported AFTER CharacterPanel in nodePanels/index.ts, so it wins). Today it re-registers the W10 panel, whose `writeCharacter` edits a stored bible via `bibleEdit(applyLegacyPatch)`.
- `components/workshop/nodePanels/StyleDnaPanel.tsx` (STUB → SHEET+STYLE): `registerNodePanel('style-dna', { Panel, replaceForm: false })` shows the live compiled style.
- `components/workshop/boards/BibleBoards.tsx` `<BibleBoards nodeId />` (STUB → SHEET+STYLE) and `components/workshop/voice/VoiceProfile.tsx` `<VoiceProfile nodeId />` (STUB → VOICE): BIBLE-PANEL mounts both inside the bible inspector; keep names + props.
- `lib/pipeline/runners/dialogueTts.ts` (STUB → VOICE), already imported by runners/index.ts.
- Board ids (refs `board`, versions `meta.board`): `hero` `face` `turnaround` `expressions` `lineup` `looks` `lighting` `ages` `style` (+ `voice` preview).
- Required data attributes: `[data-bible-card]` (card face, `data-node-id`, `data-refs`, `data-voices`) · `[data-bible-drop]` (card/panel drop zone, `data-over`) · `[data-bible-panel]` · `[data-bible-ref]` (`data-ref-id`, `data-ref-source`, `data-ref-hero`, `data-ref-stale`) · `[data-bible-ref-approve]` · `[data-bible-ref-tag]` (`data-tag=view|expression|look|light|age`) · `[data-bible-voice]` (`data-sample-id`) · `[data-bible-look]` (`data-look-id`) · `[data-bible-age]` (`data-years`) · `[data-bible-height]` (`data-cm`, shows cm + ft/in) · `[data-bible-identity-lock]` · `[data-bible-consent]` · `[data-bible-boards]` · `[data-bible-board]` (`data-board`, `data-stale`, `data-usd`) · `[data-style-dna-compiled]` / `[data-style-positive]` / `[data-style-negative]` · `[data-voice-player]` / `[data-voice-waveform]` (VOICE) · `[data-cast-dialog]` · `[data-lineup]` / `[data-lineup-item]` (`data-cm`) (STUDIO-BRIDGE) · `[data-light-matrix]` (CONSUMERS).

## 6. Ownership (exactly one lane per file; NEW = the lane creates it)
| Lane | Files |
|---|---|
| **BIBLE-PANEL** | `components/workshop/nodePanels/CharacterBiblePanel.tsx`, `components/workshop/nodePanels/CharacterPanel.tsx`, NEW `components/workshop/bible/**` (panel sections, card face, drop zone, CSS module), NEW `tests/lib/bible-panel*.test.ts` |
| **SHEET+STYLE** | `lib/pipeline/runners/characterSheet.ts`, `lib/pipeline/runners/styleDna.ts`, `components/workshop/nodePanels/StyleDnaPanel.tsx`, `components/workshop/boards/**`, NEW `lib/pipeline/bibleBoards.ts` (board specs §4 + quote), NEW `tests/lib/bible-boards*.test.ts` |
| **CONSUMERS** | `lib/pipeline/generatePlan.ts`, `components/workshop/nodePanels/GeneratePanel.tsx`, `lib/pipeline/runners/cameraAngle.ts`, `lib/pipeline/nodes/cameraAngle.ts`, `components/workshop/nodePanels/CameraAnglePanel.tsx`, `lib/pipeline/runners/lightRoom.ts`, `lib/pipeline/nodes/lightRoom.ts`, `components/workshop/nodePanels/LightRoomPanel.tsx`, `lib/pipeline/runners/nb3.ts`, `lib/nb3/editModes.ts`, NEW `tests/lib/bible-consumers*.test.ts` |
| **STUDIO-BRIDGE** | `components/home/AssetCreatorStudio.tsx`, `components/home/AssetCreatorStudio.module.css`, `components/home/assetCreatorStore.ts`, `components/home/ProportionScaleChart.tsx`, `lib/assets/assetCreatorGraph.ts`, `tests/lib/assetCreatorGraph.test.ts`, `components/workshop/flow/useProjectLifecycle.ts`, NEW `components/home/cast/**` (Cast dialog CB-11), NEW `components/workshop/lineup/**` (lineup board CB-07), NEW `lib/assets/bibleFiles.ts` + NEW `pages/api/bibles/**` (saved bibles as files CB-12), NEW `tests/lib/bible-studio*.test.ts` |
| **VOICE** | `components/workshop/voice/**`, `lib/pipeline/runners/dialogueTts.ts`, `components/workshop/nodePanels/ImportNodePanel.tsx` (audio player + waveform on the card), `lib/pipeline/nodes/film.ts` (`mix` multi), `pages/api/video/create.ts`, `lib/media/filmRender.ts`, `components/workshop/film/export/**` (mux), `lib/usage/pricing.ts` (TTS price), NEW `pages/api/voice/**` (preview: macOS `say` + ffmpeg, free; tts: Gemini TTS with the Google key, `recordUsage` + spend guard), NEW `lib/voice/**`, NEW `tests/lib/voice*.test.ts` |
| **CORE / PARENT (hub)** | `lib/bible/**`, `lib/pipeline/bibleSync.ts`, `lib/pipeline/characterRefs.ts`, `lib/pipeline/runners/character.ts`, `lib/pipeline/promptVars.ts`, `stores/pipelineStore.ts`, `lib/pipeline/catalog.ts`, `types/pipeline.ts`, `pages/api/pipeline/generate.ts`, `components/workshop/nodePanels/index.ts`, `lib/pipeline/runners/index.ts`, `tests/lib/bible-{model,compile,style,refs,legacy,store}.test.ts`, `tests/lib/bible-fixtures.ts` |

Hub anchors for proposals (parent applies): catalog.ts `'character-profile': {` inputs block and `'character-sheet-gen': {` promptTemplate; pipelineStore.ts interface anchor `// ── R14 Character Bible (docs/r14-assets/CONTRACT.md §3)` and implementation anchor `// ── R14 Character Bible ──` (after `addFilmExport`), install line `installBibleSync(usePipelineStore, …)` at the end; runners/index.ts `// R14 (lane core…)` block; nodePanels/index.ts `// R14 (stubs by lane core…)` block; types/pipeline.ts `BananaRequest.negative`; generate route `if (typeof negative === 'string'` line.
Need another store action (e.g. boards creating nodes, cast creating 3 cards in one step)? → proposals with the exact action signature + label; the parent adds it.

_Ownership check (CORE, scripted over this table): 0 files owned by two lanes; every listed existing path exists; NEW paths absent today._
