# DESIGN_CODES — feature categories, codes and the glass + neon system (designer lane, D1/W2)

Sources: scribe's *Feature taxonomy draft* (docs/swarm/boards/scribe.md §57-158, 10 categories, B/D/P status) and the
cartographer's *Grouped by feature category* (docs/swarm/BUTTONS.md §354, control ids). Tokens: `styles/glass-neon.css`
(names frozen, values owned here). First consumer: Create / Edit Project (`components/dashboard/ProjectsGrid.tsx` +
`ProjectsGrid.module.css`). Every number in §6 was measured from pixels (artifacts/draw-d1/designer/contrast-*.png,
script `contrast-measured.json`), not typed.

## 1. Three rules that keep the code readable
1. **Hue = category, nothing else.** A `--gn-cat-*` hue names the *job* (Create, Sources, Write…). It never names a medium
   (image/video/audio) and never names a state. Media colours (`--t-image` pink, `--t-video` purple…, Design.md §3.1)
   stay only on asset-type badges (file icons, card asset breakdown); they are removed from chips (answers Q-scribe-1).
2. **State = value + mark, not hue.** OFF = quiet glass, grey 1.5 px edge, empty box. ON = the category's neon edge +
   glow + 45 % category fill + ✓ in a filled box + 650-weight white label. Suggested = dashed white edge + "+" + the word
   SUGGESTED (no hue: colour is spent only on chosen things). Focus = near-white 2 px ring, 2 px offset — never a
   category hue. Readable in greyscale: box filled vs empty, weight 650 vs 450, solid vs dashed edge.
3. **One group, one hue; the legend is the group header.** A section shows its code badge (mono, dark text on the hue),
   its title underlined in the hue, and a 3 px hue edge on its left. Every chip inside uses that hue when ON. No separate
   colour legend is needed: the code + title *is* the legend, in the modal, in menus and on cards.

## 2. The ten categories
| Code | Category | Token (value) | Icon family (lucide) | What lives here (scribe B/D/P · cartographer ids) |
|---|---|---|---|---|
| **CR** | Create — start or extend a project | `--gn-cat-create` #22e6d0 cyan | Plus, FolderPlus, Sparkle | New Project N01, Create/Edit modal N100-N160 / E01-E23, Duplicate C05, Save as W08, Blueprint "Open in Workshop" H06a, starting-workflow picker K31, onboarding (D), project kinds (studio B) |
| **SR** | Sources & world — bring material in, define who/where | `--gn-cat-sources` #ffd23f gold | Upload, Import, MapPin, Users | Import local files X11/J02, inspector SOURCE J06, Import Image node J05, references/moodboard/palette-extract (D), script import (D), Characters/Locations/Props (D), reference library (P in Next), **modal: Sources section** |
| **WR** | Write — words before pictures; the bible | `--gn-cat-write` #6ab8ff blue | PenLine, FileText, ScrollText | Logline, Write Script, Dialogue, Breakdown, Prompt Lab nodes (D), in-place text versions (D), screenplay editor (P), shot list (D), **modal: Identity logline field + Direction section (style, genre, locations, cast)** |
| **GN** | Generate — any model makes text, image, sound, music, video | `--gn-cat-generate` #a78bfa violet | Wand2, Cpu, KeyRound | node Generate K20, Run pipeline K23, Asset Creator H03/J08, Generate group H01, provider keys (Settings › AI Models), cost gate (P), **modal: Models per medium (read-only key status)** |
| **ED** | Edit & draw — refine without destroying | `--gn-cat-edit` #ff5fc8 magenta | Brush, Layers, Eraser, Crop | Home Draw H02-H02g, Layers/Retouch/Info tabs, layer tree (B), layer editor L01-L08, versions (D), masks (D), Drawing Studio (D1 lanes) |
| **SQ** | Sequence & montage — order, cut, pages | `--gn-cat-sequence` #ff7a45 orange | Film, Clapperboard, BookOpen, Timer | Film order + Add scene F01/F01b, Montage group J03, Subtitles node J03b, transitions (D), comic page layout (P), **modal: Outputs (format, frame, page size, runtime, pages)** |
| **SD** | Sound — voice, music, effects | `--gn-cat-sound` #a3f75c lime | AudioLines, Mic, Music | Generate › Sound H01c, "Audio — coming soon" W11, AUDIO nodes (D), TTS/music/SFX (D), mixing (P) |
| **PB** | Publish & deliver — out of the studio | `--gn-cat-publish` #5affa0 green | Send, Share2, Download | Publish W12/H09a, Export H09/H09b, Export JSON W09, Social accounts ST04, platform profiles (D), delivery nodes (D), **modal: Distribution (platforms + frame warnings)** |
| **LB** | Library & organise — find, reuse, navigate | `--gn-cat-library` #b8c4d6 steel | FolderOpen, Search, Tag, Star | Projects/All Assets tabs H10/H11, Favorites H12, filters H13-H15, search H20, Files tree H07, Explorer X06-X10, Blueprints/Workflows, history, card ☆/⋯ C01-C07, **modal: Other tags** |
| **SY** | System — accounts, sync, safety, telemetry, look | `--gn-cat-system` #9aa0b4 slate | Settings, Shield, Activity, Bug | Avatar H22, Settings ST01-ST20, sync, degraded banner, telemetry/W5H, DebugHud (see §5 debug code) |

Hue spacing (sRGB hue angle): SQ 17° · SR 47° · SD 92° · PB 145° · CR 173° · WR 209° · GN 255° · ED 321°; LB and SY are
low-chroma steels (quiet categories). D1 changed two values: SR amber #ffc24d → gold #ffd23f and SQ #ff9f5a → #ff7a45,
because amber sat 15° from orange and two adjacent modal sections (Outputs, Sources) read as one hue. Red `--gn-neon-red`
is reserved for destructive/alert only (Q-artist-2, Q-semiotician-10).

## 3. How a code appears (by surface)
| Surface | Code mark | Rule |
|---|---|---|
| Section / panel (L2) | 3 px left edge in hue + 12 px glow; mono code badge (#07070c text on hue); title 16/650 underlined 3 px in hue, offset 6 px | Implemented: `.section::before`, `.sectionCode`, `.sectionTitle` (ProjectsGrid.module.css:809-860) |
| Chip (L3) | ON only: 1.5 px hue edge + 1 px hue ring + 12 px glow + 45 % hue fill | OFF chips carry no hue. `.choiceOn` (module.css:1013) |
| Dialog / page eyebrow | code badge + category word ("CR Create") | Modal header (ProjectsGrid.tsx:1438-1441) |
| Card edge (project card, node card) | 2 px top or left edge in the card's main category | Proposal for card/node owners (deferred: card is outside the modal region; nodes = workshop lane) |
| Menu group header (Add node, left panel) | code badge before the group name; items inherit the hue only on hover/selected | Proposal (deferred: workshop/interface-smith) |
| Read-only tags on cards | **no** pill border, no hue: `#`-prefixed text on a flat steel plate | Proposal for card owner (Q-semiotician-19) |
| Status (not a category) | dot + word: Key set (lime dot) · No key (amber dot + "Set key") · Coming later (dashed ring) | Models rows (module.css:1065-1090). Always a word, so the dot colour is never the only signal |

## 4. Hierarchy tokens (final values)
**Type scale** (typeface does the first cut, size the second, weight/colour the third):
| Level | Use | Face | Size / weight | Colour |
|---|---|---|---|---|
| L0 title | dialog / page title | Instrument Serif (`--gn-font-display`) | `--gn-size-xl` 22 px (+6 in the modal = 28 px) / 400 | `--gn-text-1` #f7f7fb |
| L1 section | section title | Geist/Inter (`--gn-font-ui`) | `--gn-size-lg` 16 px / 650, underlined in hue | text-1 |
| L2 label | group title, field value | UI | `--gn-size-md` 13 px / 600 | text-1 |
| L3 control | chips, buttons, helper | UI | `--gn-size-sm` 12 px / 450 off, 650 on | text-2 #d4d4de off, #ffffff on; helper text-3 #c4c4cc |
| L4 meta | eyebrows, rules ("PICK ANY · 2 CHOSEN"), field labels | UI caps, tracking 0.08em | `--gn-size-xs` 11 px / 600 | text-2 / text-3 |
| Code | category badges, model ids | Geist Mono (`--gn-font-mono`) | 11 px / 700, tracking 0.06em | #07070c on hue |

**Bends** — bigger container, bigger bend: dialog `--gn-bend-1` 20 px · section `--gn-bend-2` 14 px · input, model row,
warn, Close `--gn-bend-3` 10 px · toggle chips + buttons `--gn-bend-pill` (999 px) · removable tags 6 px (square-ish on
purpose: a tag you can delete must not look like a toggle) · check box 4 px vs radio dot 50 % (shape = rule).

**Depth (parent outer + inner shadows)** — dialog: `--gn-shadow-out-2` + `--gn-shadow-in` (lifts) · section:
`--gn-shadow-in-deep` (carved into the dialog) · chip/input: `--gn-shadow-in` (pressed into the section) · ON chip: hue
glow on top of the inner shadow (the only thing that rises out of a section) · header/footer: 18 px drop shadow over the
scrolling body, so content visibly slides *under* them.

**Opacity ladder** — overlay scrim 0.72 + 6 px blur · glass-1 0.86 (dialog) · glass-2 0.88 (section) · glass-3 0.92
(control) · glass-4 0.96 (footer, popovers) · all with `--gn-blur` 18 px + saturate 1.4 · opaque #12121c fallback under
`@supports not (backdrop-filter)` and `prefers-reduced-transparency` · edges: off chip white 0.18, input 0.46, hover 0.50,
ghost 0.55 dashed, `--gn-edge` 0.10 / `--gn-edge-strong` 0.22 for containers.

**Focus** — `--gn-focus` #f4f4ff (D1: was #ffe066, too close to the gold SR hue): 2 px solid outline, 2 px offset on
buttons/chips; inputs get `--gn-focus-ring` (2 px page-colour gap + 2 px ring) because inputs sit on carved glass.

## 5. Special codes
- **Debug instrumentation** (Q-chronicler-4): never a category hue. Mono 11 px, black/amber diagonal-hazard 2 px top edge,
  a fixed "DEBUG" badge in `--gn-font-mono` on #07070c with an amber outline, 0.96 opaque glass (no blur), and a corner
  position the product never uses (bottom-left). It reads as tooling, not product.
- **Coming later** (feature not wired, Q-cartographer-3): the control stays visible, 0.6 opacity on its icon, a dashed
  1.5 px edge, and the words "Coming later" in its label or as a trailing meta tag; `aria-disabled="true"` + the reason
  in `aria-describedby`. Never a toast after the click.
- **Needs a key**: same shape as Coming later but amber dot + "No key" + an always-visible **Set key** action that opens
  Settings › AI Models (implemented in the modal's Models section).

## 6. Contrast of the final tokens (measured, WCAG 2.x)
Method: Chrome screenshots at 1440×900 dpr 1 (`contrast-*.png`), fills/edges sampled from chip pixels, label = max-
contrast glyph core; per-category rows computed from the measured OFF chip pixels (off fill rgb 35,35,53; off edge rgb
74,74,89) and the token values; the four measured categories (SQ, SR, WR, PB) match their computed rows exactly.

| Code | ON fill | white label on ON | ON fill vs OFF fill | **ON neon edge vs OFF edge** | ON edge vs OFF fill |
|---|---|---|---|---|---|
| CR | #1b7470 | 5.56 | 2.77 | **5.51** | 9.75 |
| SR | #7f6b2f | 5.19 *(px 5.19)* | 2.97 *(px 2.97)* | **6.02** *(px)* | 10.67 |
| WR | #3c5f85 | 6.63 *(px)* | 2.32 *(px)* | **4.10** *(px)* | 7.27 |
| GN | #574b83 | 7.67 | 2.01 | **3.20** | 5.66 |
| ED | #7f376d | 7.87 | 1.96 | **3.20** | 5.66 |
| SQ | #7f4332 | 7.63 *(px)* | 2.02 *(px)* | **3.36** *(px)* | 5.96 |
| SD | #557b3c | 4.90 | 3.14 | **6.63** | 11.75 |
| PB | #357f5b | 4.84 *(px)* | 3.18 *(px)* | **6.73** *(px)* | 11.92 |
| LB | #5f6473 | 5.90 | 2.61 | **4.93** | 8.73 |
| SY | #515464 | 7.49 | 2.06 | **3.34** | 5.91 |

- ON vs OFF state indicator (1.4.11): the neon edge is ≥ **3.20:1** against the OFF edge in every category; the fill change
  (1.96-3.18:1) is reinforcement, plus the ✓ glyph and 450→650 weight (1.4.1 not colour-only).
- OFF label #d4d4de on OFF fill: **10.47:1**. Helper #c4c4cc on section glass: **10.13:1** (W1: 2.42).
- Close ✕: 36×36 px target, glyph **14.45:1** (W1: 13×24 px, 2.42).
- Create Project: white on #0f766e → #5b21b6 gradient, **6.35:1** at the teal end, **9.09:1** at the violet end (W1: 4.02 dark-on-violet).
- Input edge vs section: **4.12:1** (W1: 1.16). Focus #f4f4ff: 14.11 vs OFF chip, 18.41 vs page, 4.43 vs the brightest ON fill (PB) — the 2 px page-colour gap of `--gn-focus-ring` separates it there.
- Code badge text #07070c on its hue: 7.39-15.55:1.
- Raw data: `artifacts/draw-d1/designer/contrast-measured.json`, `contrast-categories.md`, `contrast-rects.json`.
