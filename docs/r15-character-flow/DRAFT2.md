# R15.2 — Character Sheet + Character node, second pass (decoded ask, 2026-12-17)

Follows SPEC.md (R15) and its decisions D1–D10; same process: decode → map → build lanes → blind + informed judges → fix → walk.
User scene: project "New character — Asset Graph" (proj-1ed38934…): Style DNA, Character ("New characte"), Character Sheet (done,
NB3 fallback), legacy `image-import` (data-URL picture) wired into the Character's `refs`.

## Decoded items (IDs continue R15)
- **SP-1 Hollow = not connected.** A port dot (the Sheet's `Sheet` output first, then every port of every card) is a hollow ring while
  nothing is wired to it and filled once wired — one rule for inputs and outputs, colour = port type.
- **SP-2 One header control.** On the Sheet (and every card), the card icon (`nodeIcon`) and the "Expand to fit content" button
  (`scriptHeaderBtn`) merge into ONE control, as group headers already do (group icon = fold toggle, R11): the icon IS the fit/expand
  toggle (state shown: fitted vs free size), with name + shortcut in its title/aria-label.
- **CH-8 Inputs that say what is there and what can be added.** The Character's input side merges the wired ports and the "+2 inputs"
  slot into one expandable connector: already-wired inputs listed (with their source), then the inputs that can be added (Script,
  Voice samples, …) as options you can drop a wire on or click to add (Import / Prompt created + wired). Clear "there" vs "can add".
- **CH-9 Inconsistencies (bugs).** (a) The name reads "New characte" in the field, card and Explorer list while `params.name` = "New
  character": a stored bible name lost its last letter — find how (CommitText / ADVOCATE-07 commit-on-switch / name rule / user edit) and
  make the bible name and every place that shows it agree. (b) The card header repeats the subtitle ("Character Bible — look,
  references, voice — Character Bible — look, references, voice"). (c) A legacy `image-import` (data-URL picture) wired into `refs` shows
  "0 references": R14 FIX STW-03 refuses data URLs, so the user's connected picture is ignored forever — ingest it once (library file)
  and count it, never drop it silently.
- **CH-10 Colours that show colour.** "Skin tone (Monk)" shows no swatch and the jargon "(Monk)" is unexplained; "Eyes" is a bare text
  field. Every colour field = swatch + plain name + hex code (picker), the scale explained in plain words (tooltip "Monk skin tone scale,
  1 = lightest … 10 = deepest"), eyes/hair colours the same.
- **CH-11 A Character can be anything.** Real people, fictional people, animals, creatures, objects. A kind (person · animal · creature ·
  object · vehicle · other) adapts the fields: size (height / length / width with units, scale lineup for any kind), colours/materials,
  particularities (scars, a lost hand, dents…), **states & evolutions over time** (age stages generalised: "after the battle — loses left
  hand", "winter coat"), **clothes/appearance evolutions** (looks over time, linked to states), **relations** to other characters
  (links to other Character cards/bibles: "sister of", "owner of").
- **CH-12 Character library.** A character can be saved into the current project or into the app-wide character folder; the Explorer's
  Characters section shows the ENTIRE list (canvas · this project · all projects · app library), each with where it is linked/saved
  (folders/projects), and can place a saved character on the canvas.
- **CH-13 Name + id in the header.** The Character card header shows the character's name and its short id (not the generic
  "Character"), and the same id appears in the inspector header and the Explorer row.

## Standing rules carried over
Mouse-only proofs at 1440×900 + 1280×720; vocabulary in MD before code; one undo step per action with its own label; no spend without
price + confirm; never re-pay silently; keep the workshop look; tests for success and failure; blind judges before/after; push only on
the user's word.
