# Brush research — parameter families of famous painting software → ArsTechnicAI `BrushParams`

Lane `brushsmith`, wave D1. Purpose: decide which parameters the v1 engine exposes (`lib/draw/types.ts` → `BrushParams`, frozen)
and what each one *does*, so presets can emulate named brushes honestly. "not in v1" = no field in the frozen type; the reason is given.

Sources (retrieved 2026-11-26): Procreate Handbook — Brush Studio Settings (help.procreate.com/procreate/handbook/brushes/brush-studio-settings);
Photoshop Brush panel (dummies.com Photoshop CC Brush Panel Options; smashingmagazine.com 2009/11 Brush Tool; community.wacom.com Complete Guide to Photoshop Brushes pt 3;
gregbenzphotography.com optimal brush settings); Krita Manual 5.3 — Color Smudge Engine & sensor options (docs.krita.org);
MyPaint 0.9 manual + libmypaint setting metadata (mypaint.app, docs.drawpile.net/help/draw/mypaint.html); Clip Studio Paint tips 7226 & 17603 (tips.clip-studio.com);
Rebelle 8 manual — Watercolor tool + Visual Settings (escapemotions.com). Aseprite pixel-perfect: behaviour as documented in the Aseprite UI
("Pixel-perfect" removes the middle pixel of L-shaped corners in freehand 1-px strokes) — algorithm reproduced from that description, not from source code.

## 1. Core vocabulary (what the engine actually does)
- **Dab / stamp**: one imprint of the tip bitmap. A stroke = dabs placed along the smoothed pointer path every `spacing × diameter` px.
- **Flow vs opacity** (Photoshop, Smashing Magazine): *flow* = alpha of each dab (builds up where dabs overlap); *opacity* = ceiling for the
  whole stroke "mouse down to mouse up, regardless of any other setting". Engine: dabs are painted into a per-stroke buffer at `flow`, the buffer is composited onto the layer at `opacity` → overlapping dabs inside one stroke can never exceed `opacity`; a *new* stroke builds on top.
- **Hardness**: radial falloff of the tip; 1 = hard disc, 0 = gaussian-like airbrush. MyPaint notes hardness 0 draws nothing — we keep a minimum core.
- **Pressure curve**: monotone response curve pressure→value (Krita sensors with curves, CSP "pen pressure response curve"). Engine: `Curve` evaluated with monotone cubic Hermite (Fritsch–Carlson), no overshoot.
- **Streamline / stabilisation / pull-string**: Procreate StreamLine (exponential lag), Procreate/CSP Stabilisation (moving average, stronger at speed), Krita/MyPaint "slow tracking", Krita "lazy mouse"/Procreate-less pull-string (dab only once the string is taut).
- **Taper**: Procreate Pressure/Touch Taper — artificial thinning at stroke start/end over a length; CSP "taper" (Correction) continues the line after lift. Engine: start taper by travelled distance; end taper needs the future → a lookahead buffer flushed in `end()`.
- **Grain moving vs texturised** (Procreate): *texturised* = static texture in canvas space ("stencil", crisp, pencils/chalk); *moving* = texture locked to the dab ("roller locked", streaky). Engine: texturised = pattern anchored at layer origin; moving = pattern anchored at each dab centre.
- **Wet mix** (Procreate Dilution/Charge/Attack/Pull; Krita colour-rate/smudge-length; MyPaint smudge/smudge length; Rebelle water/length): pick up underlying colour and carry it. Engine: `sampleUnder(x,y,r)` → running mix colour, blended with the brush colour by `wet.mix`; `wet.persistence` ≈ MyPaint smudge length (how slowly the carried colour updates); `wet.dilution` lowers pigment alpha and softens the edge.
- **Porter-Duff**: eraser = `destination-out`; alpha lock = `source-atop` (paint only where alpha exists); selection clip = `destination-in` with the mask on the stroke buffer. Canvas 2D works in premultiplied alpha internally; ImageData is unpremultiplied.

## 2. Parameter map

### Adobe Photoshop — Brush Settings
| PS family / control | What it does | `BrushParams` field |
|---|---|---|
| Brush Tip Shape · Size | diameter px | `size` |
| · Angle | tip rotation | `tip.angle` |
| · Roundness | ellipse ratio | `tip.roundness` |
| · Hardness | edge falloff | `hardness` |
| · Spacing | % of diameter between dabs | `spacing` |
| · Flip X/Y | mirror tip | not in v1 (round/flat tips are symmetric; texture tips could use it later) |
| Shape Dynamics · Size Jitter + Control: Pen Pressure | random/pressure size | `jitter.size`, `dynamics.pressureSize` |
| · Minimum Diameter | floor of pressure size | `minSize` |
| · Angle Jitter, Control: Direction / Pen Tilt | random angle, follow stroke, tilt | `jitter.angle`, `tip.followStroke`, `dynamics.tiltAngle` |
| · Roundness Jitter, Minimum Roundness | random squash | `jitter.roundness` (floor = 0.05 from type range) |
| Scattering · Scatter, Both Axes | perpendicular offset (× diameter) | `jitter.scatter` (perpendicular only; "both axes" not in v1) |
| · Count, Count Jitter | dabs per step | `jitter.count` (count jitter not in v1 — scatter already randomises) |
| Texture (pattern, scale, depth, mode, "texture each tip") | paper texture modulates alpha | `grain.id`, `grain.scale`, `grain.depth`, `grain.mode` ('texturized' ≈ texture whole stroke, 'moving' ≈ texture each tip) |
| Dual Brush | second tip masks the first | not in v1 (needs a second tip spec; grain covers the main use: breaking the edge) |
| Color Dynamics · Hue/Saturation/Brightness jitter | per-dab colour variation | `jitter.hue`, `jitter.saturation`, `jitter.brightness` (HSV) |
| · Foreground/Background jitter, Purity | fg↔bg mix | not in v1 (no background colour in the planner API) |
| Transfer · Opacity Jitter (pen pressure) | per-dab alpha jitter / pressure | `jitter.opacity`, `dynamics.pressureOpacity` |
| · Flow Jitter (pen pressure) | per-dab flow | `dynamics.pressureFlow` (flow jitter folded into `jitter.opacity`) |
| · Wetness / Mix (Mixer Brush) | colour pickup | `wet.mix`, `wet.dilution` |
| Brush Pose (tilt, rotation, pressure overrides) | fixed fake pen pose for mouse | not in v1 (mouse already reports pressure 0.5; tilt 0) |
| Noise | fuzz on soft edges | `grain.id='noise'` |
| Wet Edges | lower interior alpha, keep edges | `wet.dilution` raises edge darkening in the watercolor rasteriser path |
| Build-up (airbrush) | paint while stationary, time-based | not in v1 as time dabs (planner is distance-driven, pure); airbrush presets use low flow + soft tip |
| Smoothing | removes polygonal curves | `smoothing.streamline`, `smoothing.window` |
| Options bar · Opacity / Flow / Mode | stroke ceiling, dab alpha, blend | `opacity`, `flow`, `blend` |

### Procreate — Brush Studio
| Attribute / control | What it does | field |
|---|---|---|
| Stroke path · Spacing | stamp interval | `spacing` |
| · Jitter Lateral | perpendicular offset | `jitter.scatter` |
| · Jitter Linear / Spacing jitter | along-path offset | not in v1 (lateral covers the look; linear jitter breaks the ordering of dabs) |
| · Fall off | fade along the stroke | not in v1 as its own field; emulate with `taper.end` (opacity follows taper) |
| Stabilisation · StreamLine Amount | exponential lag | `smoothing.streamline` |
| · StreamLine Pressure | smooth pressure | pressure is smoothed with the same streamline factor |
| · Stabilisation Amount (moving average) | window average | `smoothing.window` |
| · Motion filtering + Expression | removes wobble extremes | not in v1 (window + streamline approximate; outlier rejection later) |
| Taper · Pressure/Touch Taper start/end | artificial taper length | `taper.start`, `taper.end` |
| · Size / Opacity / Tip | taper severity | taper shrinks to `minSize`, opacity follows taper factor |
| · Pressure (taper) | taper respects pen pressure | `taper.pressureLinked` |
| Shape · Source, Scatter, Rotation (follow stroke), Count, Roundness, Azimuth | tip image & orientation | `tip.shape`, `jitter.angle`, `tip.followStroke`, `jitter.count`, `tip.roundness`, `dynamics.tiltAngle` |
| Grain · Moving / Texturized | texture rolled vs stencil | `grain.mode` |
| · Scale, Depth, Zoom, Blend mode, Brightness/Contrast | texture strength | `grain.scale`, `grain.depth` (others not in v1) |
| Rendering · Light glaze … Intense blending | how dabs accumulate | approximated by `flow` vs `opacity` ceiling + `wet.mix` |
| · Flow | paint per stamp | `flow` |
| · Wet edges, Burnt edges, Blend mode | edge effects, blend | `wet.dilution` (wet edges), `blend`; burnt edges not in v1 |
| Wet mix · Dilution | water, transparency | `wet.dilution` |
| · Charge | paint runs out along the stroke | `wet.persistence` (lower = runs out sooner; pickup takes over) |
| · Attack | how much paint sticks | `flow` |
| · Pull | drags existing paint | `wet.mix` |
| · Grade, Blur, Blur jitter, Wetness jitter | texture contrast / blur | not in v1 (needs per-dab convolution; too slow on Canvas2D) |
| Colour dynamics · stamp/stroke HSB jitter, pressure/tilt colour | colour variation | `jitter.hue/saturation/brightness` per dab |
| Dynamics · Speed size/opacity, Jitter size/opacity | velocity response | `dynamics.velocitySize`, `jitter.size`, `jitter.opacity` |
| Apple Pencil · Pressure → size/opacity/flow/bleed, smoothing; Tilt → angle/opacity/gradation | sensors | `dynamics.pressureSize/Opacity/Flow` curves, `dynamics.tiltAngle` |
| Properties · Max/Min size, Max/Min opacity | bounds | `size`, `minSize`, `opacity` |

### Krita (pixel engine, colour smudge engine, sensors)
| Krita option | What it does | field |
|---|---|---|
| Pixel engine · Size, Ratio, Spacing, Rotation, Fade (auto tip) | tip geometry | `size`, `tip.roundness`, `spacing`, `tip.angle`, `hardness` |
| Opacity & Flow, painting mode Build-up vs Wash | wash = stroke ceiling | `flow`, `opacity` (we always use *wash* semantics: stroke buffer) |
| Sensors (Pressure, Speed, Drawing Angle, Tilt, Fuzzy, Fade, Distance) with curves | input → parameter | Pressure → 3 curves; Speed → `dynamics.velocitySize`; Drawing angle → `tip.followStroke`; Tilt → `dynamics.tiltAngle`; Fuzzy → `jitter.*` (seeded); Fade/Distance → `taper` |
| Scatter, Mirror | random offset | `jitter.scatter`; mirror not in v1 |
| Texture (pattern, scale, strength, cutoff) | grain | `grain.*` |
| Colour smudge · Colour Rate | how much brush colour is added to the mix | `1 - wet.mix` |
| · Smudge Length (Smear vs Dulling) | how long picked colour lasts | `wet.persistence` (dulling-style: sample under dab each step) |
| · Smudge Radius | sample area | sampled at the dab radius (fixed) |
| · Paint thickness, Lightness mode (impasto) | height map | not in v1 (no height channel) |
| Hue/Saturation/Value (sensor driven) | colour dynamics | `jitter.hue/saturation/brightness` |
| Airbrush (rate) | time-based dabs | not in v1 (planner is distance-driven) |

### Clip Studio Paint
| CSP setting | What it does | field |
|---|---|---|
| G-pen / Turnip pen / Mapping pen tool property: size, pen pressure size, min size | crisp pressure ink | `size`, `minSize`, `dynamics.pressureSize` |
| Ink · Opacity (pressure/tilt/velocity/random), Brush density | stroke opacity vs per-tip density | `opacity`, `flow` (density = per-dab alpha) |
| Anti-aliasing (none/weak/medium/strong) | edge AA | `antialias` (bool) + `hardness` |
| Brush tip · Hardness, Thickness (squash), Direction | tip | `hardness`, `tip.roundness`, `tip.angle` |
| Correction · Stabilization, Adjust by speed | moving average | `smoothing.window`, `smoothing.streamline` |
| · Post correction | re-smooth after lift | not in v1 (rasteriser is incremental) |
| · Taper (start/end), Ink pooling | ends thin; ink pools at slow corners | `taper.*`; ink pooling ≈ negative `dynamics.velocitySize` (slow = thicker) |
| · Enable sharp angles | keep corners | `smoothing.window` 0 |
| Vector layers | editable strokes | not in v1 (raster only; Dab list is replayable, a future vector layer could store StrokeInput) |
| Texture, Water colour edge, Colour mixing (running colour) | grain, wet edges, pickup | `grain.*`, `wet.dilution`, `wet.mix`/`wet.persistence` |

### MyPaint (libmypaint)
| MyPaint setting | What it does | field |
|---|---|---|
| radius_logarithmic, radius_by_random | size, size jitter | `size`, `jitter.size` |
| opaque, opaque_multiply (pressure), opaque_linearize | dab alpha, pressure alpha, stroke-level correction | `flow`, `dynamics.pressureOpacity`, `opacity` (ceiling replaces linearize) |
| hardness, anti_aliasing (pixel feather) | falloff, AA | `hardness`, `antialias` |
| dabs_per_basic_radius / actual_radius | spacing (1/x) | `spacing` (we space by *actual* diameter, like dabs_per_actual_radius) |
| dabs_per_second | time dabs | not in v1 |
| offset_by_random (jitter) | gaussian offset | `jitter.scatter` |
| offset_by_speed | lead/lag | not in v1 |
| slow_tracking, slow_tracking_per_dab, tracking_noise | smoothing / noise | `smoothing.streamline`; tracking noise ≈ `jitter.scatter` |
| smudge, smudge_length, smudge_radius | pickup amount, persistence, sample radius | `wet.mix`, `wet.persistence` |
| elliptical_dab_ratio / angle, direction filter | tip ellipse, follow stroke | `tip.roundness`, `tip.angle`, `tip.followStroke` |
| change_color_h/l/hsv_s | colour dynamics | `jitter.hue/saturation/brightness` |
| lock_alpha, eraser | Porter-Duff modes | alpha lock = renderer option; `eraser` |

### Rebelle (watercolor)
| Rebelle control | What it does | field |
|---|---|---|
| Size, Opacity | as usual | `size`, `opacity` |
| Water | amount of water: low = dry brush, high = spreads/drips | `wet.dilution` |
| Length | paint runs out (100 = infinite) | `wet.persistence` |
| Modes Paint / Paint & Mix / Blend / Erase | pickup vs deposit | `wet.mix` (0 = paint, 0.5 = paint & mix, 1 = blend), `eraser` |
| Paper: absorbency, re-wet, texture influence, edge darkening, diffusion, drips, granulation | physical sim | texture influence → `grain.depth` with `grain.id='paper'`; edge darkening → wet-edge ring from `wet.dilution`; diffusion/drips/granulation not in v1 (need a fluid sim over time) |

### Aseprite (pixel art)
| Aseprite option | What it does | field |
|---|---|---|
| Pencil, 1-px, no AA | hard aliased pixels | `pixelPerfect: true`, `antialias: false`, `hardness: 1`, `tip.shape: 'square'` |
| Pixel-perfect | drop the middle pixel of each L-corner so diagonals are 1 px | planner: integer-snapped Bresenham path, L-corner removal (pure, tested) |
| Spacing | none — every pixel | planner ignores `spacing` in pixel mode (step = 1 px) |

## 3. Decisions for v1
1. **Wash semantics everywhere** (stroke buffer + opacity ceiling): matches Photoshop/Procreate/Krita "wash"; tested in selftest (max alpha ≤ opacity + 0.02).
2. **Determinism**: every random value comes from mulberry32(seed) in the planner; same input + seed → identical dabs (tested). Grain is procedural from a fixed seed too, so replaying a stroke reproduces pixels.
3. **End taper** needs a lookahead: the planner holds back dabs within `taper.end × typicalLength` px of the latest point; `end()` flushes them with the taper applied. Because the true stroke length is unknown until `end()`, taper distances use a reference length `L = max(travelled, 8 × size)` capped at 600 px (start) and the actual remaining distance (end).
4. **No time-based dabs** (airbrush build-up, dabs/second): keeps the planner a pure function of the path.
5. **Not in v1** (needs a type change or a sim): dual brush, flip, count jitter, linear jitter, fall-off as its own field, burnt edges, blur/grade, paint thickness, diffusion/drips/granulation, post-correction, vector strokes. Candidates for D2 as optional fields.
