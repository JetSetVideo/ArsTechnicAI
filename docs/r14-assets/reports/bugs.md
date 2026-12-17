# R14 — BUG HUNTER: Style DNA · Character · Character Sheet ("not working")

Role: bughunter · read-only on source · dev server :3010 · own headless Chrome per walk · ALL paid routes faked
(`/api/pipeline/generate`, `/api/generate`, `/api/nb3/run`, `/api/expand/run` fulfilled locally, request bodies captured).
Walk scripts: `~/.hermes/cache/scratch/r14/bughunter/walk{A,B,C}.js`. Screens: `artifacts/r14-assets/shots/bughunter/`.

## Verdict in one paragraph
The three nodes are not "broken" at the UI level (panels edit, wires connect, Run produces a version). What fails is
**what reaches the model**: the Character Sheet prompt template reads the Sheet's OWN empty fields instead of the wired
Character (→ `", years old. Wearing ."`), Style DNA only reaches it as a raw param dump — and only if Style DNA was
run by hand first, stays stale after edits, and sends "Always avoid" as positive text; Character/Style reference
pictures are mostly dropped; and the Asset Creator "Open in Workshop" graph loses the reference picture completely.

## Reproductions (measured)

**(b) Manual build** (walkB/C): Add Style DNA + Character + Character Sheet + Import(picture); Style DNA = watercolor,
keywords `soft pastel, storybook ink lines`, avoid `photo, harsh shadows`; Character = Mara Voss / young woman / short
silver bob, green eyes, freckles / yellow raincoat / age 27. Wires via store `startEdge/completeEdge` (same gate as UI):

| wire | result |
|---|---|
| Style DNA.style → Sheet.style | accepted |
| Character.character → Sheet.character | accepted |
| Import.out (image) → Sheet.ref | accepted |
| Import.out → Style DNA.refs | accepted (but never used, BUG-6) |
| Import.out → Character (any port) | **refused** — Character has only a `script` input (BUG-7) |

Cards: Style DNA = "Author in inspector · Run" (no content until run); Character = "Mara Voss — young woman; …" +
"no pictures yet — drop a model sheet" (version auto-synced, OK); Sheet = "Not generated yet · Run ≈ $0.07".
Inspectors: Style DNA 11 editable controls (generic form), Character 16 (custom panel + Pictures…), Sheet 6 visible
(sections CHARACTER 2 / SHEET 1 / PERFORMANCE 3 / STYLE 4 / GENERATION 4 collapsed) — all editable, none disabled.

**Exact prompt the Character Sheet sends TODAY** (Sheet "Run" with the filled Character + Style DNA wired, Style DNA
not yet run — the normal case; body of `POST /api/pipeline/generate`, `images` = 1 (the Import picture)):
```
Reference pictures, in order: 1) Import — portrait.png (face ref). Character reference sheet: , years old. Wearing . Layout: turnaround. Dominant emotion: neutral at moderate intensity. Pose: . Neutral background, consistent identity across poses, cinematic style. Bible: Mara Voss — young woman; short silver bob, green eyes, freckles; wearing yellow raincoat
```
→ no style at all, no age, "cinematic style" although Style DNA says watercolor.
Same after running Style DNA by hand first:
```
… consistent identity across poses, cinematic style. Look: Art style: watercolor\nFilm stock / look: none\nGrain amount: 0.2\nContrast: 0.5\nSaturation: 0.5\nSignature keywords: soft pastel, storybook ink lines\nAlways avoid: photo, harsh shadows. Bible: Mara Voss — young woman; …
```

**(a) Asset Creator** (walkA): Home → Asset Creator → recipe "Turnaround · Character Multi-Angle Sheet" → upload
portrait.png → Open in Workshop → group plate "NEW CHARACTER — ASSET GRAPH" with image-import, Style DNA, Character,
Character Sheet; 3 edges (character→character, style→style, image-import.image→ref). Sheet Run body: `images: []`, prompt:
```
Character reference sheet: New character, years old. Professional multi-angle character turnaround reference board showing Front view, 3/4 left, Side profile, Back view … Visual style: Archival Photo HD, Photorealistic Studio. Neutral reference studio, Orthographic / minimal distortion, crisp reference detail, clean presentation. Wearing . Layout: turnaround. Dominant emotion: neutral at moderate intensity. Pose: . Neutral background, consistent identity across poses, cinematic style. Bible: New character
```
Run all (approvedUsd 5) then ran Style DNA (spec) + Character + Sheet; the second body had `Look: Art style: photorealistic …
Always avoid: blurry, low resolution, artifacts, watermark, … inconsistent face` and still `images: []`.

## Bugs

**BUG-1 [P0] Character Sheet ignores the wired Character for its main fields.** Measured: `"Character reference sheet: , years
old. Wearing . … Pose: ."` with a filled Character wired (age 27 never sent). Root cause: template
`lib/pipeline/catalog.ts:530` fills `{name} {age} {appearance} {wardrobe} {pose}` from the SHEET's params only
(`buildPrompt` paramValue, catalog.ts:1307-1311); the Sheet has no `age`/`wardrobe` params at all (catalog.ts:531-546), and
the "Name/Appearance (if no input)" fields (catalog.ts:532-533) are never overridden by the input; the Character only arrives
as a trailing `[[Bible: {__input_character}]]`. Fix: wrap the own-field part in optional clauses and lead with the input:
`'Character reference sheet of [[{__input_character}]][[{name}]]. [[Age: {age}.]] …'` — or in runNode, when a
`character` wire exists, fill name/appearance/wardrobe/age from the upstream Character params (characterRefs.ts helpers);
drop `{age}`/`{wardrobe}` or add them as params.

**BUG-2 [P0] Style DNA never reaches the Sheet unless it was run by hand first.** Measured: Sheet Run with Style DNA wired but
idle → no `Look:` clause at all (1st body, walkB). Root cause: Style DNA is `execution: 'manual'` (catalog.ts:347) with no
runner and no card-face sync, so it has NO version until Run (generic branch `stores/pipelineStore.ts:2175-2233`); the Sheet
reads upstream text from the front version only (`wireText` → `variant?.text`, `lib/pipeline/promptVars.ts:260`; collected at
pipelineStore.ts:2339-2347), and card/inspector Run is a bare `runNode` (`components/workshop/flow/CardRunButton.tsx:116`,
`NodeInspector.tsx:911`) that does not run manual upstreams. Fix: give Style DNA a runner + card-face sync like Character
(`registerRunner('style-dna')` + `syncStyleVersion` on param edit, cf. `components/workshop/nodePanels/CharacterPanel.tsx:30-43`),
or have wireText derive a manual node's text from its live params when it has no version.

**BUG-3 [P1] Style DNA goes stale after an edit.** Measured (walkC): ran Style DNA with keywords `KW-ONE`, edited to
`KW-TWO-EDITED`, ran Sheet → body says `Signature keywords: KW-ONE`. Root cause: same as BUG-2 — the spec version is a
snapshot written only at Run (pipelineStore.ts:2215-2233). Fix: same live sync as BUG-2 (version updated in place on edit).

**BUG-4 [P1] Style DNA text is a raw param dump; "Always avoid" is sent as POSITIVE prompt text and contradicts the Sheet's own
style.** Measured: `Look: Art style: watercolor\nFilm stock / look: none\nGrain amount: 0.2\nContrast: 0.5\nSaturation: 0.5\n…
Always avoid: photo, harsh shadows` placed right after `cinematic style` (Sheet default `artStyle`, catalog.ts:542 via
styleParams catalog.ts:252). Root cause: generic summary `pipelineStore.ts:2215-2220` joins every param `Label: value`; no
negative channel exists (`BananaRequest` types/pipeline.ts:400-411 has no negative field; request built at
pipelineStore.ts:2384-2393). Fix: a `styleLine(params)` helper (art style label + film stock if ≠ none + keywords; numbers
dropped) used as Style DNA's version text; send `avoid` as "Avoid: …" at the END (or a `negative` field the route appends),
and when a `style` wire exists skip the Sheet's own `{artStyle} style` (put it in an optional clause).

**BUG-5 [P1] Character reference pictures: only the first one is sent.** Measured (walkC): Character with 2 refs → Sheet body
`images` = 1 ("1) Character — Mara Voss (character)"). Root cause: Character version keeps `image = refs[0]`, others only in
`meta.refs` (`lib/pipeline/characterRefs.ts:76-79`); the Sheet sends `pictureForGenerator(v)` of that one image
(pipelineStore.ts:2348). Fix: in the banana-image gather loop, when `v.meta.character` push every `meta.refs` URL (cap 6,
already enforced at :2388) with labels "Character — <name> ref k".

**BUG-6 [P2] Style DNA `References` / `Palette` inputs accept wires but do nothing.** Measured: Import wired to Style DNA.refs →
Style DNA version has no image, Sheet still gets 1 picture. Root cause: ports declared at catalog.ts:348-351, generic branch
ignores inputs (pipelineStore.ts:2215-2221 reads `node.params` only). Fix: Style DNA runner stores wired pictures in
`meta.refs` (+ palette text) and the Sheet forwards them as "style reference — borrow palette/texture only".

**BUG-7 [P1] A portrait cannot be wired into Character.** Measured: Import(picture) → Character refused (only input `script`,
catalog.ts:501; `portsCompatible(image-set, script)` false, catalog.ts:1407-1418). Pictures only enter via the panel
"Pictures…" button (CharacterPanel.tsx:46-70). Fix: add an optional `refs` input (`image-set`) to character-profile; its
runner/face merges wired pictures into the version's `meta.refs` (no duplication in params).

**BUG-8 [P0] Asset Creator → Open in Workshop drops the reference picture.** Measured: uploaded portrait → workshop
image-import node has `params.file` = data URL (5 342 chars) but `variants: []`; card says "Click to choose pictures"; Sheet
body `images: []` both on Run and Run all. Root cause: `lib/assets/assetCreatorGraph.ts:636-643` emits legacy `image-import`
with `parameters: { file }`; blueprints copy params only (`lib/pipeline/blueprintBridge.ts:848` `variants: []`); runNode
returns early for image-import (pipelineStore.ts:2168-2173) so no version is ever made. (Autosave also ingested it as an
unowned `imp-…-Import-Image.webp`, still not a version.) Fix: emit the W10 `import` node (`kind: 'picture'`) and, in
applyBlueprint/useProjectLifecycle (components/workshop/flow/useProjectLifecycle.ts:43-48), upload refs via importFlow
`importInto` after insert; or put the refs into the Character's `params.refs` (that path already makes a version).

**BUG-9 [P1] Asset Creator puts the whole compiled prompt into the Sheet and leaves the Character nearly empty.** Measured:
Sheet `appearance` = 424-char compiled board prompt (style, lighting, camera…) and Character version = "New character" only;
prompt then says "Visual style: Archival Photo HD, Photorealistic Studio … cinematic style. Look: Art style: photorealistic".
Root cause: `assetCreatorGraph.ts:719` `appearance: compiledPrompt`; Sheet `artStyle` not set (:717-723 → default
cinematic); Character `appearance` only from proportions/marks (:705). Fix: Character gets look/wardrobe/age; Sheet gets
only layout/angles/emotion; style lives only in Style DNA; set Sheet `artStyle` = Style DNA's.

**BUG-10 [P2] Save Asset Pack saves a prompt, not a pack.** Measured: file store gets `character-profile/character-profile-spec.json`
(type `prompt`, localStorage `ars-technicai-files` 3.6 KB, no picture); uploaded reference not saved. Root cause:
`components/home/AssetCreatorStudio.tsx:317-331` — comment promises "voice, age, proportions, evolution stages" but metadata =
{prompt, negativePrompt, templateCategory, source}; refs (`collectReferenceUrls`, :153-163) never stored; folder named
`character-profile` when no name. Fix: store `selectAssetCreatorData(store)` JSON + refs, name from asset name.

**BUG-11 [P2] Generate Board refused with a key set in the fresh profile ("API key required").** Not fully measured: seeding
a 40-char key into the settings localStorage did not flip `keyValid` (AssetCreatorStudio.tsx:103, 171). Body by code
(:185-200): `/api/generate` {prompt: compiledPrompt, negativePrompt, width, height, referenceImages ≤5 data URLs} — i.e. a
DIFFERENT route/provider than the Workshop Sheet (`/api/pipeline/generate`). Verify with the user's real profile.

**BUG-12 [P2] Misleading run labels.** Measured: Style DNA card "Author in inspector · Run" (`components/workshop/PipelineNodeCard.tsx:1019`);
free Character card "Open the inspector to run (the price and the confirm are there)". Fix: "Saved automatically" for
synced manual nodes.

## Not bugs (checked)
Wires style→style, character→character, image→ref pass `portsCompatible`; Character version auto-syncs on edit (walkB
"before-run" already had "Mara Voss — …"); Sheet Run adds a version and status done; Run all orders Style DNA → Character →
Sheet (stage order) and quotes $0.0673 for 1 paid run.

## Cleanup
Deleted drafts + held-pictures of proj-39915216…, proj-efa24045…, proj-4d4c1218…, and ingested
`public/generated/imp-7e252858ea4ad9c8-v1.webp`, `imp-06f6a78173d16ef3-Import-Image.webp` (mine, no owner sidecar).
Fixture `imp-0785c0cb2cad8d95-v1.webp` was pre-existing (kept). `pipeline-proj-1ed38934…` ("New character — Asset Graph") is
NOT mine — left untouched.
