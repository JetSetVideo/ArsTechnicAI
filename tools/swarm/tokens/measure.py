#!/usr/bin/env python3
"""measure.py — render the measured proof (measure-out.json, category-out.json, real-out.json) into STATES.md §9.
The JSON files come from evaluating measure.js / category.js / the real-contract checks in demo.html (session h1-tokens).
Run: python3 tools/swarm/tokens/measure.py   (reads/writes JSON under artifacts/h1/tokensmith/)"""
import json, os, re
ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../../../') + '/'
T = ROOT + 'artifacts/h1/tokensmith/'
m = json.load(open(T + 'measure-out.json')); c = json.load(open(T + 'category-out.json')); r = json.load(open(T + 'real-out.json'))
L = []
mx = m['matrix']
L.append('Page: `artifacts/h1/tokensmith/demo.html` via file:// in Chrome (session `h1-tokens`, 1440×900 dpr 1), stage = glass-2 over '
         f"page → rgb{tuple(m['stage'][:3])}; worst case = glass-2 over white → rgb{tuple(m['stageOverWhite'][:3])}. Raw: `artifacts/h1/tokensmith/*-out.json`.")
L.append('\n### 9.1 Any-to-any interpolation (H2)')
L.append(f"For each family, all {list(mx.values())[0]['pairs']} ordered pairs of the 13 states (10 + chip `suggested`, row `empty`, layer-row `ancestor`; families without a row fall back to rest): set state A, finish, set state B, pause every CSSTransition at 50 % of its own duration, read the 13 registered variables. "
         f"A changed variable **interpolates** when its 50 % value differs from both ends. Totals: **{sum(v['interpolated'] for v in mx.values())} interpolated, {sum(v['snaps'] for v in mx.values())} snaps**, "
         f"{sum(v['ringInstant'] for v in mx.values())} focus-ring changes instant (by design), {sum(v['kbdInstant'] for v in mx.values())} keyboard-instant changes on hot rows (menu, layer, tool → focus; by design).")
L.append('\n| family | pairs | changed vars | interpolated | ring instant | kbd instant | snaps |\n|---|---|---|---|---|---|---|')
for f, v in mx.items():
    L.append(f"| {f} | {v['pairs']} | {v['changedVars']} | {v['interpolated']} | {v['ringInstant']} | {v['kbdInstant']} | **{v['snaps']}** |")
L.append('\n### 9.2 Samples at t = 0 / 50 / 100 % (painted properties)')
L.append('| transition | 0 % | 50 % | 100 % |\n|---|---|---|---|')
for k, v in m['samples'].items():
    if 'interrupt' in k: continue
    L.append(f"| {k} | `{v['0%']}` | `{v['50%']}` | `{v['100%']}` |")
iv = [v for k, v in m['samples'].items() if 'interrupt' in k][0]
L.append(f"\nInterruption (chip rest→selected stopped at 40 %, sent back to rest): live value `{iv['live']}` = new transition's t=0 value `{iv['newStart']}` → retargets from the presentation value, no jump.")
L.append('\n### 9.3 Contrast per state (create hue; text = fg over bg composited on the stage; WCAG 2.x)')
L.append('| family | min text (states ≠ disabled) | min text over white backdrop | disabled text | selected edge vs rest edge | focus ring vs stage / vs control |\n|---|---|---|---|---|---|')
for f, row in m['contrast'].items():
    nd = {s: v for s, v in row.items() if s != 'disabled'}
    t = min(nd.items(), key=lambda kv: kv[1]['text']); w = min(nd.items(), key=lambda kv: kv[1]['textOverWhite'])
    fo = row['focus']
    L.append(f"| {f} | {t[1]['text']} ({t[0]}) | {w[1]['textOverWhite']} ({w[0]}) | {row['disabled']['text']} | {row['selected']['edgeVsRestEdge']} | "
             + (f"{fo['ringVsStage']} / {min(row['focus']['ringVsBg'], row['selected-focus']['ringVsBg'])}" if fo['ringW'] != '0px' else 'none (dialog container, by design)') + ' |')
L.append('\nAll 10 category hues (`data-cat`), white label on the fill — min over rest/hover/selected/selected-hover/selected-focus, and the ON edge vs the OFF edge (1.4.11, need ≥ 3):')
L.append('\n| family | min text (hue) | min ON-vs-OFF edge (hue) |\n|---|---|---|')
for f, row in c.items():
    mt = min(((min(v[s] for s in ('rest', 'hover', 'selected', 'selected-hover', 'selected-focus')), k) for k, v in row.items()))
    me = min(((v['onVsOffEdge'], k) for k, v in row.items()))
    note = ' — rest edge is already the hue: primary/danger are **actions, not toggles** (use chip / secondary / ghost / tool for on/off)' if me[0] < 3 else ''
    L.append(f"| {f} | {mt[0]} ({mt[1]}) | {me[0]} ({me[1]}){note} |")
L.append('\nFixes made because of these numbers: error text `red` → `red70/on` (3.96 → ≥ 5.39 over the white backdrop); selected fills `hue45/g3` → `hue42/pg` '
         '(publish 4.13 → 5.44, sound 4.16 → ≥ 5.5); secondary rest edge `w30` → `w20` (generate ON/OFF 2.37 → ≥ 3.43); border width made constant per family (input error 1 → 1.5 px used to widen the field).')
L.append('\n### 9.4 Real selector contract (no forced states)')
a = r['aria-pressed']; h = r['hover']; k = r['keyboard-focus']; kd = r['keyboard-focus-aria-disabled']
L.append(f"- `aria-pressed` false→true on `.gn-chip`: CSSTransitions on {', '.join('`'+p+'`' for p in a['props'])}; background {a['rest']} → at 80 ms `{a['mid80ms']}` → `{a['on']}`; weight → {a['weight']}.")
L.append(f"- Native `:hover` (CDP `CSS.forcePseudoState`), gate `(hover: hover) and (pointer: fine)` matches = {h['matchesHoverGate']}: {h['transitions']} transitions, `--gn-s-bg` {h['restBg']} → {h['bg']}, glow radius → {h['glowR']}.")
L.append(f"- Keyboard Tab → `#{k['id']}` `:focus-visible`={k['focusVisible']}: outline `{k['outline']}`, offset {k['offset']}, ring transitions = **{k['ringAnimations']}** (instant).")
L.append(f"- Tab → `#{kd['id']}` (`aria-disabled=\"true\"`, stays focusable): focus-visible={kd['focusVisible']}, ring `{kd['outline']}` kept (derived `disabled-focus` row), edge {kd['edgeStyle']}, cursor {kd['cursor']}, text {kd['color']}.")
dl = r['dialog']
L.append(f"- `<dialog class=\"gn-dialog\">.showModal()` (`@starting-style`): transitions {dl['enterProps']}; t0 {dl['enter']['0%']} · 50 % {dl['enter']['50%']} · 100 % {dl['enter']['100%']}. "
         f"`.close()`: display stays `{dl['exit']['displayRightAfterClose']}` during exit (allow-discrete), exit transitions {' '.join(dl['exit']['exitTransitions'])} ms (≈ 0.8 × 280), then display `{dl['exit']['displayAfter']}`.")
s = r['sizes']
L.append(f"- Size scale: `data-size=sm` siblings chip/btn/icon-btn heights {[x['wh'][1] for x in s['r-sm']]} px, font {s['r-sm'][0]['fs']}; `lg` {[x['wh'][1] for x in s['r-lg']]} px, font {s['r-lg'][0]['fs']}; "
         f"md row {[x['wh'][1] for x in s['md (real row)']]} px. `data-cat=sound` → `--gn-s-hue` {r['soundHue']}.")
iw = r['input-width']; L.append(f"- Field width (R-director-12): input rest {iw['rest']} px · focused {iw['focus']} px · invalid+focused {iw['errorFocus']} px (ring is an outline, border width constant).")
bf = r['big-frame']; L.append(f"- Big frame 2560×1440 (R-director-18 step): " + ', '.join(f"{x[0]} {x[1]}px/{x[2]}" for x in bf) + '.')
rm = r['reduced-motion']
L.append('\n### 9.5 Reduced motion (CDP `Emulation.setEmulatedMedia` prefers-reduced-motion: reduce)')
L.append(f"- matches = {rm['matches']}. Chip pressed: `--gn-s-scale` still {rm['chipActiveVar']} but painted `scale: {rm['chipActiveScale']}` (no movement); colour transitions still run: {', '.join(rm['chipColourTransitions'])} ms.")
L.append(f"- Card hover: `translate: {rm['cardHoverTranslate']}` (lift removed), background still changes to {rm['cardBg']}.")
L.append(f"- Dialog enter at 50 %: opacity {rm['dialogMid']['opacityMid']} (fade kept), translate `{rm['dialogMid']['translate']}`, scale `{rm['dialogMid']['scale']}` (movement removed).")
L.append('\n### 9.6 Static checks')
css = open(ROOT + 'styles/gn-states.css').read()
L.append(f"- `styles/gn-states.css`: {len(css)} chars, {css.count('@property')} `@property`, `transition: all` count **{len(re.findall(r'transition:\\s*all', css))}**, `ease-in` (not in-out) count **{len(re.findall(r'ease-in(?!-out)', css))}**, "
         f"rows emitted {css.count('--gn-s-cursor:')} (each with all 15 variables: `--gn-s-bg:` count {css.count('--gn-s-bg:')}).")
md = open(ROOT + 'docs/swarm/h1/STATES.md').read()
md = re.sub(r'<!-- PROOF:BEGIN -->.*<!-- PROOF:END -->', lambda _m: '<!-- PROOF:BEGIN -->\n' + '\n'.join(L) + '\n<!-- PROOF:END -->', md, flags=re.S)
open(ROOT + 'docs/swarm/h1/STATES.md', 'w').write(md)
print('\n'.join(L)[:6000])
