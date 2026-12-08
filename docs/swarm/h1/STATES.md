# STATES — state, motion and size tokens (lane `tokensmith`, wave H1-A, items H1/H2/H3)

**This file is the source of truth.** `tools/swarm/tokens/gen.ts` parses the tables below and emits
`styles/gn-states.css` (product), `artifacts/h1/tokensmith/demo.html` (proof page, CSS inlined) and
`artifacts/h1/tokensmith/states.json`. Edit a cell here, then run:

```
cd ~/Desktop/ArsTechnicAI && deno run --allow-read --allow-write tools/swarm/tokens/gen.ts
```

Never hand-edit `styles/gn-states.css`. Token names in `styles/glass-neon.css` are frozen; this layer only *reads* them.

## 1. How it works (one paragraph)
Every component family paints itself from 13 **registered** state variables (`@property`, `inherits: false`), e.g.
`background-color: var(--gn-s-bg)`. A state (hover, pressed, selected…) never sets `background`, `box-shadow` or
`transform` directly: it re-declares **all 15 variables** (H3: every parameter, even when equal to rest). Because the
variables are registered (`<color>`, `<length>`, `<number>`), the browser interpolates the variable itself, so a jump
from ANY state to ANY other state morphs (H2) and a transition interrupted half-way retargets from the live value (C0).
Two exceptions are deliberate and measured: the **focus ring** (`--gn-s-ring`, `--gn-s-ring-w`) is instant — a focus
ring is a state, not an animation, and keyboard-initiated changes get no motion — and the two **discrete** variables
(`--gn-s-edge-style` solid↔dashed, `--gn-s-cursor`) flip at the start.

## 2. Selector contract (what components write)
| Concern | Write this | Notes |
|---|---|---|
| Family | `class="gn-btn"` · `gn-icon-btn` · `gn-chip` · `gn-tab` · `gn-input` (input, textarea, select) · `gn-slider` (input[type=range]) · `gn-panel` · `gn-card` · `gn-menu-item` · `gn-layer-row` · `gn-tool` · `gn-dialog` · `gn-toast` | one family class per element; keep the CSS-module class for layout only |
| Button variant | `data-variant="primary\|secondary\|ghost\|danger"` | absent = secondary |
| Size | `data-size="sm\|md\|lg"` on the element **or any ancestor** (inherits) | absent = md. Put it on the parent of a sibling row: siblings then share one scale (H1) |
| Category hue | `data-cat="create\|sources\|write\|generate\|edit\|sequence\|sound\|publish\|library\|system"` on the element or any ancestor (inherits via `--gn-s-hue`) | default = create (cyan). Hue = category, never state (DESIGN_CODES §1) |
| Hover | native `:hover` — emitted only inside `@media (hover: hover) and (pointer: fine)` | never JS hover classes |
| Keyboard focus | native `:focus-visible` | ring = 2 px solid `--gn-focus`, offset 2 px (rows: −2 px inset) |
| Pressed (momentary) | native `:active` | |
| Selected / on | `aria-pressed="true"` (toggle, chip, tool) · `aria-selected="true"` (tab, option, layer row) · `aria-checked="true"` (menuitemcheckbox/radio) · `aria-current` (≠ "false": nav, current panel) · fallback `data-state~="on"` | the non-colour mark (✓, weight 650, underline) stays the component's job |
| Disabled | native `:disabled` or `aria-disabled="true"` (keeps focusable; use for "Coming later") · fallback `data-state~="disabled"` | |
| Loading | `aria-busy="true"` · fallback `data-state~="loading"` | btn / icon-btn / tool / chip draw a spinner in `::after` (reserved pseudo-element while busy) |
| Error | `aria-invalid="true"` · fallback `data-state~="error"` | |
| Empty (layer-row, menu-item) | `data-state~="empty"` | still interactive: text-3, weight 400 — distinct from disabled (dashed edge, not-allowed) and from inactive = the `rest` (off) row |
| Ancestor of selection (layer-row) | `data-state~="ancestor"` | hue tint 10 % (≤ 50 % of selected 30 %), no edge |
| Suggested (chip only) | `data-state~="suggested"` | dashed white edge; the "+" and the word SUGGESTED stay in the markup (DESIGN_CODES §1) |
| Danger icon action | `class="gn-icon-btn" data-variant="danger"` | |
| Layout-only (no state token) | panel open/closed (`aria-expanded` on the header button; body animates `grid-template-rows: 0fr→1fr` with `--gn-dur-3 --gn-ease-in-out`), layer-row drop target (`data-drop`, 2 px indicator in `var(--gn-s-hue)`) | component CSS may transition these because they are not on the `.gn-*` paint |
| Open/closed (dialog, toast) | `<dialog open>` / `[popover]:popover-open`; toast `data-open="false"` while leaving | enter via `@starting-style`, exit via `transition-behavior: allow-discrete` |

**Precedence (later wins, all state selectors have the same specificity 0,2,0 via `.gn-x.gn-x:where(…)`):**
rest < empty (rows) < ancestor (layer-row) < suggested (chip) < hover < active < selected < selected-hover < focus < selected-focus < error < error-focus < loading < loading-focus
< disabled < disabled-focus < closed. The `*-focus` rows after error/loading/disabled are **derived**: that row with the
ring variables of the family's `focus` row (an `aria-disabled` control stays focusable and must keep its ring).
Components must not set `background`, `color`, `border-color`, `box-shadow`, `outline`, `transform`, `opacity`,
`font-weight` or any `transition` on a `.gn-*` element in their own CSS (that would fight the layer).

## 3. Variables
| Variable | Syntax (registered) | Initial | Painted as | Transition |
|---|---|---|---|---|
| `--gn-s-bg` | `<color>` | transparent | `background-color` | colour dur, `--gn-ease-std` |
| `--gn-s-fg` | `<color>` | #f7f7fb | `color` (slider: `accent-color`) | colour dur |
| `--gn-s-edge` | `<color>` | transparent | `border-color` | colour dur |
| `--gn-s-edge-w` | `<length>` | 0px | `border-width` (tab: bottom only) | colour dur |
| `--gn-s-edge-style` | unregistered (discrete) | solid | `border-style` | flips (discrete) |
| `--gn-s-glow` | `<color>` | transparent | outer `box-shadow` colour | colour dur |
| `--gn-s-glow-r` | `<length>` | 0px | outer `box-shadow` blur | colour dur |
| `--gn-s-inner` | `<color>` | transparent | `inset 0 1px 0` highlight | colour dur |
| `--gn-s-lift` | `<length>` | 0px | `translateY()` | move dur, family move ease |
| `--gn-s-scale` | `<number>` | 1 | `scale()` | move dur, family move ease |
| `--gn-s-opacity` | `<number>` | 1 | `opacity` | colour dur |
| `--gn-s-ring` | `<color>` | transparent | `outline-color` | **instant** |
| `--gn-s-ring-w` | `<length>` | 0px | `outline-width` | **instant** |
| `--gn-s-weight` | `<number>` | 450 | `font-weight` | colour dur |
| `--gn-s-cursor` | unregistered (discrete) | default | `cursor` | discrete |
| `--gn-s-hue` | `<color>`, **inherits: true** | #22e6d0 | input to `hueNN/…` mixes | not transitioned (set by `data-cat`) |

## 4. Motion tokens
| Token | Value | Use |
|---|---|---|
| `--gn-dur-0` | 0ms | keyboard-initiated focus on hot rows (menu, layer, tool) |
| `--gn-dur-1` | 100ms | hot families (menu item, layer row, tool): colour only, near-imperceptible |
| `--gn-dur-2` | 160ms | press feedback, buttons, chips, tabs, inputs (lexicon: press 160 ms web) |
| `--gn-dur-3` | 220ms | cards, panels; dialog/toast **exit** (≈0.8 × enter) |
| `--gn-dur-4` | 280ms | dialog/toast **enter** (cap < 300 ms) |
| `--gn-ease-out` | cubic-bezier(0.23, 1, 0.32, 1) | enter/exit, press, lift (strong ease-out) |
| `--gn-ease-in-out` | cubic-bezier(0.77, 0, 0.175, 1) | on-screen morph/move (FLIP), busy pulse |
| `--gn-ease-std` | cubic-bezier(0.25, 0.1, 0.25, 1) | colour/hover (CSS `ease`) |
| `--gn-ease-spring` | `linear(…)` critically damped ζ = 1, settles at t = 1 | card lift (no overshoot) |
| `--gn-rhythm-1` / `--gn-rhythm-2` | 12px / 24px (≥ 2200 px: 16 / 32) | vertical rhythm between blocks of one column (R-semiotician-6): siblings use 1, section breaks use 2 |
| `--gn-stagger` | 50ms | list entrance step (`calc(var(--i) * var(--gn-stagger))`, cap 6 items) |
No `ease-in` token exists on purpose. Reduced motion (`prefers-reduced-motion: reduce`): `transform: none` on every
family (lift/scale/translate removed), dialog/toast enter by opacity only, busy spinner stops rotating and pulses opacity
(< 1 Hz); colour/opacity transitions are kept (gentler, not zero).

## 5. Size scale (sibling harmonisation, H1)
`data-size` sets six inherited tokens; every control family consumes all six, so same-level siblings under one
`data-size` share height, padding, gap, font size, bend and icon size. Coarse pointers raise the hit floor to 44 px.

| size | `--gn-z-h` | `--gn-z-px` | `--gn-z-gap` | `--gn-z-fs` | `--gn-z-bend` | `--gn-z-icon` |
|---|---|---|---|---|---|---|
| sm | 24px | 8px | 4px | 11px | 6px | 14px |
| md | 32px | 12px | 6px | 12px | 10px | 16px |
| lg | 40px | 16px | 8px | 13px | 12px | 18px |
| sm @ ≥ 2200 px | 28px | 10px | 6px | 12px | 8px | 16px |
| md @ ≥ 2200 px | 36px | 14px | 8px | 14px | 12px | 18px |
| lg @ ≥ 2200 px | 44px | 18px | 10px | 15px | 14px | 20px |

The control height token is **`--gn-z-h`** (24 / 32 / 40, big frames 28 / 36 / 44) floored by **`--gn-z-hit`** (0 fine pointer, 44 px
coarse pointer): every control family paints `min-height: max(var(--gn-z-h), var(--gn-z-hit))`. That resolved value is also published as
**`--gn-control-h`** (H1-B; requested by auditor Q-auditor-1 and semiotician Q-semiotician-1 under that name): it is declared on `:root` and on
every `[data-size]` element, so a non-family element (a native `<select>`, a module input, a toolbar divider) inside a `data-size` row writes
`height: var(--gn-control-h)` and matches its `.gn-*` siblings at every size, frame and pointer. Border width is **constant inside a
family** (the `edge-w` column never changes between states) so no state change moves layout or changes a field's outer width.

## 5b. Frame tokens (big-frame step, R-director-18 / R-tokensmith-7 / R-artist-5)
Layout tokens the builders consume for panel widths and the studio surround. The generator emits the `base` column on `:root`
and the `≥ 2200 px` column inside `@media (min-width: 2200px)`. Defaults equal today's code (AppShell DEFAULT_LAYOUT explorer 260 /
inspector 320, HomeLeftPanel 220, DrawingStudio side column 360), so adopting a token changes nothing below 2200 px. Type steps live
in `styles/glass-neon.css` (`--gn-size-*`: xs 11→12, sm 12→13, md 13→14, lg 16→18, xl 22→26 at ≥ 2200 px).

| token | base | ≥ 2200 px | consumer |
|---|---|---|---|
| `--gn-panel-w-explorer` | 260px | 320px | build-shop: AppShell explorer default width (user resize still wins) |
| `--gn-panel-w-inspector` | 320px | 380px | build-shop: AppShell inspector + WorkshopFlow `.inspector` (312 today) |
| `--gn-panel-w-home` | 220px | 280px | build-home: HomeLeftPanel width |
| `--gn-panel-w-studio` | 360px | 420px | build-studio: DrawingStudio third grid track (canvas share at 2560 = (2560−60−420)/2560 = 81 % ≥ 75 %) |
| `--gn-modal-w` | 720px | 880px | build-create: Create/Edit modal max-width |
| `--gn-surround` | rgb(7, 7, 12) | rgb(7, 7, 12) | build-studio: canvas surround (today's colour) |
| `--gn-surround-neutral` | rgb(64, 64, 64) | rgb(64, 64, 64) | build-studio: neutral grey option, R=G=B, luma 64 (R-artist-5 needs 45–128) |
| `--gn-viewport-edge` | rgba(255, 255, 255, 0.16) | rgba(255, 255, 255, 0.16) | build-studio: 1 px viewport outline, luma over surround ≈ 47 (R-artist-5 needs ≤ 60) |

## 6. Aliases used in the state tables
| Alias | Expands to |
|---|---|
| `tr` | transparent |
| `pg` | var(--gn-bg) |
| `g1` `g2` `g3` `g4` | var(--gn-glass-1) … var(--gn-glass-4) |
| `t1` `t2` `t3` `td` | var(--gn-text-1) var(--gn-text-2) var(--gn-text-3) var(--gn-text-disabled) |
| `on` | var(--gn-on-text) |
| `foc` | var(--gn-focus) |
| `hue` | var(--gn-s-hue) |
| `red` | var(--gn-neon-red) |
| `wNN` / `kNN` | rgba(255,255,255,0.NN) / rgba(0,0,0,0.NN) |
| `X NN/Y` (written `hue45/g3`, `red24/pg`, `hue80/on`) | color-mix(in srgb, X NN%, Y) |

## 7. Families
| family | class | variant | geom | bend | dur-colour | dur-move | ease-move | hot | depth | border | ring-offset | closed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| btn-primary | gn-btn | [data-variant="primary"] | ctl | pill | 2 | 2 | out | no | none | all | 2px | - |
| btn-secondary | gn-btn | :not([data-variant]),[data-variant="secondary"] | ctl | pill | 2 | 2 | out | no | none | all | 2px | - |
| btn-ghost | gn-btn | [data-variant="ghost"] | ctl | pill | 2 | 2 | out | no | none | all | 2px | - |
| btn-danger | gn-btn | [data-variant="danger"] | ctl | pill | 2 | 2 | out | no | none | all | 2px | - |
| icon-btn | gn-icon-btn | :not([data-variant="danger"]) | icon | z | 2 | 2 | out | no | none | all | 2px | - |
| icon-btn-danger | gn-icon-btn | [data-variant="danger"] | icon | z | 2 | 2 | out | no | none | all | 2px | - |
| chip | gn-chip | * | ctl | pill | 2 | 2 | out | no | in | all | 2px | - |
| tab | gn-tab | * | ctl | z | 2 | 2 | out | no | none | bottom | 2px | - |
| input | gn-input | * | field | z | 2 | 2 | out | no | in | all | 2px | - |
| slider | gn-slider | * | slider | z | 2 | 2 | out | no | none | all | 2px | - |
| panel | gn-panel | * | box | 2 | 3 | 3 | out | no | deep | all | 2px | - |
| card | gn-card | * | box | 2 | 3 | 3 | spring | no | out1 | all | 2px | - |
| menu-item | gn-menu-item | * | row | z | 1 | 1 | out | yes | none | all | -2px | - |
| layer-row | gn-layer-row | * | row | z | 1 | 1 | out | yes | none | all | -2px | - |
| tool | gn-tool | * | icon | z | 1 | 1 | out | yes | none | all | 2px | - |
| dialog | gn-dialog | * | box | 1 | 4 | 4 | out | no | out2 | all | 2px | dialog:not([open]), [popover]:not(:popover-open), [data-open="false"] |
| toast | gn-toast | * | box | 3 | 4 | 4 | out | no | out1 | all | 2px | [data-open="false"] |

`geom`: ctl = inline-flex, min-height/padding/gap/font from the size scale · icon = square `--gn-z-h` · field = min-height,
padding, font, no display change · row = flex, full width · slider = height only · box = no geometry (containers keep
their own layout). `bend`: pill = `--gn-bend-pill`, z = `--gn-z-bend`, 1/2/3 = `--gn-bend-N`. `hot` = 100+/day: colour
100 ms and keyboard focus instant (all variables). `depth`: extra shadow layer (in = `--gn-shadow-in`, deep =
`--gn-shadow-in-deep`, out1/out2 = `--gn-shadow-out-N`).

## 8. State tables (every state declares every variable)
Columns: bg · fg · edge · edge-w · edge-style · glow · glow-r · inner · lift · scale · opacity · ring · ring-w · weight · cursor.

### btn-primary
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | hue36/pg | on | hue | 1.5px | solid | tr | 0px | w12 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| hover | hue42/pg | on | hue | 1.5px | solid | hue | 14px | w16 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| active | hue30/pg | on | hue | 1.5px | solid | tr | 0px | w6 | 0px | 0.97 | 1 | tr | 0px | 600 | pointer |
| selected | hue45/pg | on | hue | 1.5px | solid | hue | 12px | w16 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue45/pg | on | hue | 1.5px | solid | hue | 20px | w20 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | hue36/pg | on | hue | 1.5px | solid | tr | 0px | w12 | 0px | 1 | 1 | foc | 2px | 600 | pointer |
| selected-focus | hue45/pg | on | hue | 1.5px | solid | hue | 12px | w16 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | red36/pg | on | red | 1.5px | solid | red | 10px | w12 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| loading | hue24/pg | t2 | hue | 1.5px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 600 | progress |
| disabled | g3 | td | w18 | 1.5px | dashed | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 600 | not-allowed |

### btn-secondary
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g3 | t1 | w20 | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| hover | g4 | t1 | w50 | 1.5px | solid | tr | 0px | w12 | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| active | g2 | t1 | w20 | 1.5px | solid | tr | 0px | w4 | 0px | 0.97 | 1 | tr | 0px | 550 | pointer |
| selected | hue42/pg | on | hue | 1.5px | solid | hue | 12px | w12 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue45/pg | on | hue | 1.5px | solid | hue | 18px | w16 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | g3 | t1 | w20 | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | foc | 2px | 550 | pointer |
| selected-focus | hue42/pg | on | hue | 1.5px | solid | hue | 12px | w12 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | g3 | t1 | red | 1.5px | solid | red | 8px | w8 | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| loading | g3 | t2 | w20 | 1.5px | solid | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 550 | progress |
| disabled | g2 | td | w18 | 1.5px | dashed | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 550 | not-allowed |

### btn-ghost
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| hover | w8 | t1 | tr | 1.5px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| active | w4 | t1 | tr | 1.5px | solid | tr | 0px | tr | 0px | 0.97 | 1 | tr | 0px | 550 | pointer |
| selected | hue24/tr | on | hue | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue30/tr | on | hue | 1.5px | solid | hue | 10px | w10 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | tr | t2 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 550 | pointer |
| selected-focus | hue24/tr | on | hue | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | tr | red70/on | red | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 550 | pointer |
| loading | tr | t3 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 550 | progress |
| disabled | tr | td | tr | 1.5px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 550 | not-allowed |

### btn-danger
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | red24/pg | on | red | 1.5px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| hover | red34/pg | on | red | 1.5px | solid | red | 12px | w14 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| active | red20/pg | on | red | 1.5px | solid | tr | 0px | w6 | 0px | 0.97 | 1 | tr | 0px | 600 | pointer |
| selected | red40/pg | on | red | 1.5px | solid | red | 12px | w14 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | red44/pg | on | red | 1.5px | solid | red | 18px | w18 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | red24/pg | on | red | 1.5px | solid | tr | 0px | w10 | 0px | 1 | 1 | foc | 2px | 600 | pointer |
| selected-focus | red40/pg | on | red | 1.5px | solid | red | 12px | w14 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | red40/pg | on | red | 1.5px | solid | red | 14px | w10 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| loading | red16/pg | t2 | red | 1.5px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 600 | progress |
| disabled | g3 | td | w18 | 1.5px | dashed | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 600 | not-allowed |

### icon-btn
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| hover | w8 | t1 | w18 | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| active | w4 | t1 | w18 | 1px | solid | tr | 0px | tr | 0px | 0.97 | 1 | tr | 0px | 500 | pointer |
| selected | hue36/pg | on | hue | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue42/pg | on | hue | 1px | solid | hue | 10px | w12 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | tr | t2 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 500 | pointer |
| selected-focus | hue36/pg | on | hue | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | tr | red70/on | red | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| loading | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | progress |
| disabled | tr | td | tr | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | not-allowed |

### icon-btn-danger
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | red70/on | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| hover | red16/tr | on | red | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| active | red12/tr | on | red | 1px | solid | tr | 0px | tr | 0px | 0.97 | 1 | tr | 0px | 500 | pointer |
| selected | red36/pg | on | red | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | red42/pg | on | red | 1px | solid | red | 10px | w12 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | tr | red70/on | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 500 | pointer |
| selected-focus | red36/pg | on | red | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | red24/pg | on | red | 1px | solid | red | 8px | w8 | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| loading | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | progress |
| disabled | tr | td | tr | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | not-allowed |

### chip
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g3 | t2 | w18 | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| suggested | g3 | t1 | w55 | 1.5px | dashed | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| hover | g4 | t1 | w50 | 1.5px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| active | g2 | t1 | w30 | 1.5px | solid | tr | 0px | w4 | 0px | 0.97 | 1 | tr | 0px | 450 | pointer |
| selected | hue42/pg | on | hue | 1.5px | solid | hue | 12px | w12 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue45/pg | on | hue | 1.5px | solid | hue | 18px | w16 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | g3 | t2 | w18 | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | foc | 2px | 450 | pointer |
| selected-focus | hue42/pg | on | hue | 1.5px | solid | hue | 12px | w12 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | g3 | t1 | red | 1.5px | solid | red | 6px | w8 | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| loading | g3 | t3 | w18 | 1.5px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 450 | progress |
| disabled | g2 | td | w18 | 1.5px | dashed | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 450 | not-allowed |

### tab
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| hover | w6 | t1 | w30 | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| active | w4 | t1 | w30 | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| selected | w8 | on | hue | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 650 | default |
| selected-hover | w10 | on | hue | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 650 | default |
| focus | tr | t2 | tr | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 500 | pointer |
| selected-focus | w8 | on | hue | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 650 | default |
| error | tr | red70/on | red | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| loading | tr | t3 | tr | 2px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | progress |
| disabled | tr | td | tr | 2px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | not-allowed |

### input
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g3 | t1 | w46 | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| hover | g3 | t1 | w60 | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| active | g3 | t1 | w60 | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| selected | g3 | t1 | hue | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| selected-hover | g3 | t1 | hue | 1px | solid | hue | 6px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| focus | g4 | t1 | w70 | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 400 | text |
| selected-focus | g4 | t1 | hue | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 400 | text |
| error | g3 | t1 | red | 1px | solid | red | 6px | tr | 0px | 1 | 1 | tr | 0px | 400 | text |
| loading | g3 | t2 | w46 | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | progress |
| disabled | g2 | td | w18 | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | not-allowed |

### slider
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | hue | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| hover | tr | hue80/on | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| active | tr | hue65/on | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | grabbing |
| selected | tr | hue | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| selected-hover | tr | hue80/on | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| focus | tr | hue | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 400 | pointer |
| selected-focus | tr | hue | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 400 | pointer |
| error | tr | red70/on | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| loading | tr | t3 | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | progress |
| disabled | tr | td | tr | 0px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | not-allowed |

### panel
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g2 | t1 | w10 | 1px | solid | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| hover | g2 | t1 | w10 | 1px | solid | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| active | g2 | t1 | w10 | 1px | solid | tr | 0px | w4 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected | g2 | t1 | hue | 1px | solid | hue | 10px | w6 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected-hover | g2 | t1 | hue | 1px | solid | hue | 10px | w6 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| focus | g2 | t1 | w10 | 1px | solid | tr | 0px | w4 | 0px | 1 | 1 | foc | 2px | 400 | auto |
| selected-focus | g2 | t1 | hue | 1px | solid | hue | 10px | w6 | 0px | 1 | 1 | foc | 2px | 400 | auto |
| error | g2 | t1 | red | 1px | solid | red | 8px | w4 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| loading | g2 | t2 | w10 | 1px | solid | tr | 0px | w4 | 0px | 1 | 0.86 | tr | 0px | 400 | progress |
| disabled | g1 | t3 | w10 | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | not-allowed |

### card
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g2 | t1 | w10 | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| hover | g3 | t1 | w22 | 1px | solid | tr | 0px | w10 | -2px | 1 | 1 | tr | 0px | 400 | pointer |
| active | g2 | t1 | w22 | 1px | solid | tr | 0px | w6 | 0px | 0.99 | 1 | tr | 0px | 400 | pointer |
| selected | hue18/g2 | t1 | hue | 1px | solid | hue | 14px | w10 | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| selected-hover | hue22/g3 | t1 | hue | 1px | solid | hue | 20px | w12 | -2px | 1 | 1 | tr | 0px | 400 | pointer |
| focus | g2 | t1 | w10 | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | foc | 2px | 400 | pointer |
| selected-focus | hue18/g2 | t1 | hue | 1px | solid | hue | 14px | w10 | 0px | 1 | 1 | foc | 2px | 400 | pointer |
| error | g2 | t1 | red | 1px | solid | red | 10px | w6 | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| loading | g2 | t2 | w10 | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 400 | progress |
| disabled | g1 | td | w10 | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | not-allowed |

### menu-item
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| empty | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| hover | w8 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| active | w12 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| selected | hue24/tr | on | hue | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| selected-hover | hue30/tr | on | hue | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| focus | w8 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 450 | pointer |
| selected-focus | hue24/tr | on | hue | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 600 | pointer |
| error | tr | red70/on | red | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| loading | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | progress |
| disabled | tr | td | tr | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | not-allowed |

### layer-row
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| empty | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 400 | pointer |
| ancestor | hue10/tr | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| hover | w6 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| active | w10 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| selected | hue30/g2 | on | hue | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| selected-hover | hue36/g2 | on | hue | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 600 | pointer |
| focus | w6 | t1 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 450 | pointer |
| selected-focus | hue30/g2 | on | hue | 1px | solid | tr | 0px | w6 | 0px | 1 | 1 | foc | 2px | 600 | pointer |
| error | tr | red70/on | red | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | pointer |
| loading | tr | t3 | tr | 1px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | progress |
| disabled | tr | td | tr | 1px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 450 | not-allowed |

### tool
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | tr | t2 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| hover | w8 | t1 | w18 | 1.5px | solid | tr | 0px | w6 | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| active | w4 | t1 | w18 | 1.5px | solid | tr | 0px | tr | 0px | 0.97 | 1 | tr | 0px | 500 | pointer |
| selected | hue42/pg | on | hue | 1.5px | solid | hue | 10px | w12 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| selected-hover | hue45/pg | on | hue | 1.5px | solid | hue | 16px | w14 | 0px | 1 | 1 | tr | 0px | 650 | pointer |
| focus | tr | t2 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | foc | 2px | 500 | pointer |
| selected-focus | hue42/pg | on | hue | 1.5px | solid | hue | 10px | w12 | 0px | 1 | 1 | foc | 2px | 650 | pointer |
| error | tr | red70/on | red | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | pointer |
| loading | tr | t3 | tr | 1.5px | solid | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | progress |
| disabled | tr | td | tr | 1.5px | dashed | tr | 0px | tr | 0px | 1 | 1 | tr | 0px | 500 | not-allowed |

### dialog
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| hover | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| active | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected-hover | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| focus | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected-focus | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| error | g1 | t1 | red | 1px | solid | red | 16px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| loading | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | progress |
| disabled | g1 | t3 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| closed | g1 | t1 | w22 | 1px | solid | tr | 0px | w8 | 8px | 0.96 | 0 | tr | 0px | 400 | auto |

Dialog `focus` keeps ring 0 on purpose: the container receives programmatic initial focus and is not itself operable;
its first control carries the ring.

### toast
| state | bg | fg | edge | edge-w | edge-style | glow | glow-r | inner | lift | scale | opacity | ring | ring-w | weight | cursor |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rest | g4 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| hover | g4 | t1 | w30 | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| active | g4 | t1 | w30 | 1px | solid | tr | 0px | w10 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected | g4 | t1 | hue | 1px | solid | hue | 10px | w10 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| selected-hover | g4 | t1 | hue | 1px | solid | hue | 14px | w10 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| focus | g4 | t1 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | foc | 2px | 400 | auto |
| selected-focus | g4 | t1 | hue | 1px | solid | hue | 10px | w10 | 0px | 1 | 1 | foc | 2px | 400 | auto |
| error | red16/g4 | t1 | red | 1px | solid | red | 12px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| loading | g4 | t2 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | progress |
| disabled | g4 | t3 | w22 | 1px | solid | tr | 0px | w8 | 0px | 1 | 1 | tr | 0px | 400 | auto |
| closed | g4 | t1 | w22 | 1px | solid | tr | 0px | w8 | 12px | 1 | 0 | tr | 0px | 400 | auto |

## 9. Proof (measured in the browser; filled by `tools/swarm/tokens/measure.py`)
<!-- PROOF:BEGIN -->
Page: `artifacts/h1/tokensmith/demo.html` via file:// in Chrome (session `h1-tokens`, 1440×900 dpr 1), stage = glass-2 over page → rgb(24, 24, 37); worst case = glass-2 over white → rgb(53, 53, 66). Raw: `artifacts/h1/tokensmith/*-out.json`.

### 9.1 Any-to-any interpolation (H2)
For each family, all 156 ordered pairs of the 13 states (10 + chip `suggested`, row `empty`, layer-row `ancestor`; families without a row fall back to rest): set state A, finish, set state B, pause every CSSTransition at 50 % of its own duration, read the 13 registered variables. A changed variable **interpolates** when its 50 % value differs from both ends. Totals: **7210 interpolated, 0 snaps**, 1408 focus-ring changes instant (by design), 230 keyboard-instant changes on hot rows (menu, layer, tool → focus; by design).

| family | pairs | changed vars | interpolated | ring instant | kbd instant | snaps |
|---|---|---|---|---|---|---|
| btn-primary | 156 | 694 | 606 | 88 | 0 | **0** |
| btn-secondary | 156 | 722 | 634 | 88 | 0 | **0** |
| btn-ghost | 156 | 514 | 426 | 88 | 0 | **0** |
| btn-danger | 156 | 660 | 572 | 88 | 0 | **0** |
| icon-btn | 156 | 582 | 494 | 88 | 0 | **0** |
| icon-btn-danger | 156 | 628 | 540 | 88 | 0 | **0** |
| chip | 156 | 770 | 682 | 88 | 0 | **0** |
| tab | 156 | 406 | 318 | 88 | 0 | **0** |
| input | 156 | 416 | 328 | 88 | 0 | **0** |
| slider | 156 | 200 | 112 | 88 | 0 | **0** |
| panel | 156 | 416 | 328 | 88 | 0 | **0** |
| card | 156 | 644 | 556 | 88 | 0 | **0** |
| menu-item | 156 | 462 | 311 | 88 | 63 | **0** |
| layer-row | 156 | 476 | 325 | 88 | 63 | **0** |
| tool | 156 | 658 | 466 | 88 | 104 | **0** |
| dialog | 156 | 96 | 96 | 0 | 0 | **0** |
| toast | 156 | 504 | 416 | 88 | 0 | **0** |

### 9.2 Samples at t = 0 / 50 / 100 % (painted properties)
| transition | 0 % | 50 % | 100 % |
|---|---|---|---|
| chip rest→selected background-color | `oklab(0.268899 0.00803085 -0.0323082 / 0.921569)` | `oklab(0.422936 -0.0587681 -0.0133256 / 0.984502)` | `color(srgb 0.0719216 0.394745 0.369882)` |
| chip selected→disabled color | `rgb(255, 255, 255)` | `rgb(162, 162, 173)` | `rgb(139, 139, 153)` |
| btn-primary rest→active scale | `1` | `0.971021` | `0.97` |
| btn-primary error→selected-hover box-shadow | `rgb(255, 90, 110) 0px 0px 10px -2px, rgba(255, 255, 255, 0.12) 0px 1px 0px 0px inset` | `rgb(78, 202, 189) 0px 0px 18.024px -3.6048px, rgba(255, 255, 255, 0.184) 0px 1px 0px 0px inset` | `rgb(34, 230, 208) 0px 0px 20px -4px, rgba(255, 255, 255, 0.2) 0px 1px 0px 0px inset` |
| card rest→hover translate | `0px` | `0px -1.8888px` | `0px -2px` |
| tab rest→selected border-bottom-color | `rgba(0, 0, 0, 0)` | `rgba(34, 230, 208, 0.804)` | `rgb(34, 230, 208)` |
| input rest→error border-top-color | `rgba(255, 255, 255, 0.46)` | `rgba(255, 107, 125, 0.894)` | `rgb(255, 90, 110)` |
| toast rest→closed opacity | `1` | `0.0340174` | `0` |
| chip rest→focus outline-width (instant) | `2px` | `2px` | `2px` |

Interruption (chip rest→selected stopped at 40 %, sent back to rest): live value `oklab(0.401189 -0.0493375 -0.0160056 / 0.975101)` = new transition's t=0 value `oklab(0.401189 -0.0493375 -0.0160056 / 0.975101)` → retargets from the presentation value, no jump.

### 9.3 Contrast per state (create hue; text = fg over bg composited on the stage; WCAG 2.x)
| family | min text (states ≠ disabled) | min text over white backdrop | disabled text | selected edge vs rest edge | focus ring vs stage / vs control |
|---|---|---|---|---|---|
| btn-primary | 6.31 (selected) | 6.31 (selected) | 4.59 | 1 | 16.12 / 5.77 |
| btn-secondary | 6.31 (selected-hover) | 6.31 (selected-hover) | 5.13 | 5.9 | 16.12 / 6.33 |
| btn-ghost | 7.91 (error) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 9.1 |
| btn-danger | 9.75 (selected-hover) | 9.75 (selected-hover) | 4.59 | 1 | 16.12 / 9.76 |
| icon-btn | 6.91 (selected-hover) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 7.63 |
| icon-btn-danger | 7.91 (rest) | 5.39 (rest) | 5.24 | 5.82 | 16.12 / 10.65 |
| chip | 6.31 (selected-hover) | 6.31 (selected-hover) | 5.13 | 6.35 | 16.12 / 6.33 |
| tab | 7.91 (error) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 16.12 |
| input | 10.47 (loading) | 10.16 (loading) | 5.13 | 2.41 | 16.12 / 12.59 |
| slider | 7.91 (error) | 5.39 (error) | 5.24 | 1 | 16.12 / 16.12 |
| panel | 11.71 (loading) | 11.27 (loading) | 10.65 | 8.38 | 16.12 / 15.78 |
| card | 8.56 (selected-hover) | 8.33 (selected-hover) | 5.5 | 8.38 | 16.12 / 10.48 |
| menu-item | 7.91 (error) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 9.1 |
| layer-row | 6.93 (selected-hover) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 7.51 |
| tool | 6.31 (selected-hover) | 5.39 (error) | 5.24 | 11.15 | 16.12 / 6.33 |
| dialog | 17.28 (rest) | 16.64 (rest) | 10.65 | 1 | none (dialog container, by design) |
| toast | 9.34 (loading) | 9.19 (loading) | 7.93 | 5.49 | 16.12 / 12.59 |

All 10 category hues (`data-cat`), white label on the fill — min over rest/hover/selected/selected-hover/selected-focus, and the ON edge vs the OFF edge (1.4.11, need ≥ 3):

| family | min text (hue) | min ON-vs-OFF edge (hue) |
|---|---|---|
| chip | 5.44 (publish) | 3.68 (edit) |
| btn-primary | 5.44 (publish) | 1 (create) — rest edge is already the hue: primary/danger are **actions, not toggles** (use chip / secondary / ghost / tool for on/off) |
| btn-secondary | 5.44 (publish) | 3.43 (edit) |
| btn-ghost | 7.52 (sound) | 6.47 (generate) |
| btn-danger | 9.73 (create) | 1 (create) — rest edge is already the hue: primary/danger are **actions, not toggles** (use chip / secondary / ghost / tool for on/off) |
| icon-btn | 6.05 (publish) | 6.47 (generate) |
| tool | 5.44 (publish) | 6.47 (generate) |
| tab | 11.97 (create) | 6.47 (generate) |
| menu-item | 7.52 (sound) | 6.47 (generate) |
| layer-row | 6.19 (publish) | 6.47 (generate) |
| card | 7.97 (publish) | 4.83 (generate) |
| panel | 16.13 (create) | 4.83 (generate) |
| toast | 12.86 (create) | 3.19 (edit) |

Fixes made because of these numbers: error text `red` → `red70/on` (3.96 → ≥ 5.39 over the white backdrop); selected fills `hue45/g3` → `hue42/pg` (publish 4.13 → 5.44, sound 4.16 → ≥ 5.5); secondary rest edge `w30` → `w20` (generate ON/OFF 2.37 → ≥ 3.43); border width made constant per family (input error 1 → 1.5 px used to widen the field).

### 9.4 Real selector contract (no forced states)
- `aria-pressed` false→true on `.gn-chip`: CSSTransitions on `--gn-s-weight`, `--gn-s-glow`, `--gn-s-inner`, `--gn-s-bg`, `--gn-s-edge`, `--gn-s-fg`, `--gn-s-glow-r`; background rgba(36, 36, 54, 0.92) → at 80 ms `oklab(0.422936 -0.0587681 -0.0133256 / 0.984502)` → `color(srgb 0.0719216 0.394745 0.369882)`; weight → 650.
- Native `:hover` (CDP `CSS.forcePseudoState`), gate `(hover: hover) and (pointer: fine)` matches = True: 4 transitions, `--gn-s-bg` color(srgb 0.0655686 0.342275 0.323765) → color(srgb 0.0719216 0.394745 0.369882), glow radius → 14px.
- Keyboard Tab → `#r-btn` `:focus-visible`=True: outline `2px solid rgb(244, 244, 255)`, offset 2px, ring transitions = **0** (instant).
- Tab → `#r-btn2` (`aria-disabled="true"`, stays focusable): focus-visible=True, ring `2px rgb(244, 244, 255)` kept (derived `disabled-focus` row), edge dashed, cursor not-allowed, text rgb(139, 139, 153).
- `<dialog class="gn-dialog">.showModal()` (`@starting-style`): transitions ['--gn-s-scale', '--gn-s-opacity', '--gn-s-lift']; t0 {'opacity': '0', 'translate': '0px 8px', 'scale': '0.96'} · 50 % {'opacity': '0.965983', 'translate': '0px 0.27214px', 'scale': '0.998639'} · 100 % {'opacity': '1', 'translate': '0px', 'scale': '1'}. `.close()`: display stays `block` during exit (allow-discrete), exit transitions display:220 overlay:220 --gn-s-lift:220 --gn-s-opacity:220 --gn-s-scale:220 ms (≈ 0.8 × 280), then display `none`.
- Size scale: `data-size=sm` siblings chip/btn/icon-btn heights [24, 24, 24] px, font 11px; `lg` [40, 40, 40] px, font 13px; md row [32, 32, 32] px. `data-cat=sound` → `--gn-s-hue` rgb(163, 247, 92).
- Field width (R-director-12): input rest 171 px · focused 171 px · invalid+focused 171 px (ring is an outline, border width constant).
- Big frame 2560×1440 (R-director-18 step): gn-chip 28px/12px, gn-btn 28px/12px, gn-icon-btn 28px/12px, gn-chip 44px/15px, gn-btn 44px/15px, gn-icon-btn 44px/15px, gn-btn 36px/14px.

### 9.5 Reduced motion (CDP `Emulation.setEmulatedMedia` prefers-reduced-motion: reduce)
- matches = True. Chip pressed: `--gn-s-scale` still 0.97 but painted `scale: none` (no movement); colour transitions still run: --gn-s-bg:160, --gn-s-edge:160, --gn-s-fg:160, --gn-s-scale:160 ms.
- Card hover: `translate: none` (lift removed), background still changes to rgba(36, 36, 54, 0.92).
- Dialog enter at 50 %: opacity 0.965983 (fade kept), translate `none`, scale `none` (movement removed).

### 9.6 Static checks
- `styles/gn-states.css`: 144721 chars, 15 `@property`, `transition: all` count **0**, `ease-in` (not in-out) count **0**, rows emitted 229 (each with all 15 variables: `--gn-s-bg:` count 229).
<!-- PROOF:END -->
