#!/usr/bin/env python3
"""tools/swarm/audit/report.py — aggregate artifacts/h1/auditor/*.json into tables + totals.
Run:  python3 tools/swarm/audit/report.py   (from the repo root; plain python, no browser)
Writes artifacts/h1/auditor/totals.json and artifacts/h1/auditor/REPORT.md (included in docs/swarm/h1/AUDIT.md)."""
import json, os, glob, sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
D = f'{REPO}/artifacts/h1/auditor'
if '--dir' in sys.argv:  # builders: report on their own re-run, e.g. --dir artifacts/h1/auditor/after
    D = os.path.abspath(sys.argv[sys.argv.index('--dir') + 1])
SPLICE = '--no-splice' not in sys.argv and D == f'{REPO}/artifacts/h1/auditor'
SURF = ['home', 'create', 'shop', 'studio']
W = [390, 768, 1280, 1440, 1920, 2560]


def load(s, w, t):
    p = f'{D}/{s}-{w}-{t}.json'
    return json.load(open(p)) if os.path.exists(p) else None


def short(v, n=34):
    v = str(v)
    return v if len(v) <= n else v[:n - 1] + '…'


def esc(s):
    return str(s).replace('|', '\\|')


totals = {}
md = []
for s in SURF:
    t = totals[s] = {}
    for w in W:
        sib, sp, bp = load(s, w, 'siblings'), load(s, w, 'spacing'), load(s, w, 'breakpoints')
        if not (sib and sp and bp):
            continue
        off = [o for o in bp.get('offscreenControls', []) if 'scene' not in o['sel'] and 'lane' not in o['sel'] and 'node' not in o['sel']]
        t[w] = dict(
            roleGroups=sib['roleGroups'], unexplainedGroups=sib['groupsWithUnexplained'], unexplainedProps=sib['unexplainedProps'],
            stateProps=sib['stateProps'], classStateProps=sib['classStateProps'], dataProps=sib['dataProps'],
            spacingSets=sp['sets'], spacingFails=sp['fails'], spacingNoRule=sp['noRule'], grouped=sp['grouped'],
            hOverflow=bp['horizontalOverflow'], overflowCulprits=bp['overflowCulpritCount'],
            clippedText=bp['clippedTextCount'], clippedTextNoEllipsis=bp['clippedTextNoEllipsis'],
            smallChrome=bp['smallChrome'], smallInCanvas=bp['smallInCanvas'], smallNoException=bp['smallNoException'],
            clippedControlsNonScroll=bp['clippedControlNonScroll'], offscreenChrome=len(off), orderInversions=bp['order']['inversions'])

# grand totals
G = {}
for s in SURF:
    for w, r in totals[s].items():
        for k, v in r.items():
            if isinstance(v, bool):
                v = int(v)
            G[k] = G.get(k, 0) + v
totals['_grand'] = G
json.dump(totals, open(f'{D}/totals.json', 'w'), indent=1)

md.append('## Totals (computed by `tools/swarm/audit/report.py` from the raw JSON)\n')
cols = ['unexplainedGroups', 'unexplainedProps', 'classStateProps', 'stateProps', 'spacingFails', 'spacingNoRule', 'hOverflow', 'overflowCulprits',
        'offscreenChrome', 'clippedControlsNonScroll', 'clippedTextNoEllipsis', 'smallChrome', 'smallNoException', 'orderInversions']
md.append('| surface@w | ' + ' | '.join(cols) + ' |')
md.append('|' + '---|' * (len(cols) + 1))
for s in SURF:
    for w in W:
        r = totals[s].get(w)
        if r:
            md.append(f'| {s.upper()}@{w} | ' + ' | '.join(str(int(r[c]) if isinstance(r[c], bool) else r[c]) for c in cols) + ' |')
md.append(f'| **Σ all {sum(len(totals[x]) for x in SURF)} runs** | ' + ' | '.join(f'**{G.get(c, 0)}**' for c in cols) + ' |\n')

def pick(s, t):
    for w in [1440] + W:
        d = load(s, w, t)
        if d:
            return d, w
    return None, None


for s in SURF:
    if not totals[s]:
        continue
    md.append(f'## {s.upper()}\n')
    # sibling variance: union over sizes of unexplained groups, keyed by css+prop
    rows = {}
    for w in W:
        sib = load(s, w, 'siblings')
        if not sib:
            continue
        for g in sib['groups']:
            for u in g['unexplained']:
                k = (g['css'] or g['role'], g['parent'][-60:], u['prop'])
                rows.setdefault(k, dict(prim=g.get('primitive', '—'), n=g['n'], sizes=[], vals=' / '.join(f"{short(v['v'], 26)}×{v['n']}" for v in u['values'][:4]),
                                        who=', '.join(short(x, 18) for v in u['values'][:2] for x in v['who'][:1]), crop=g.get('crop')))['sizes'].append(w)
    md.append('### Sibling variance — UNEXPLAINED (same role, same state, same modifiers, same data-*)\n')
    if rows:
        md.append('| selector (child) | parent path (tail) | primitive | n | property | values×count | examples | sizes |')
        md.append('|---|---|---|---|---|---|---|---|')
        for (css, par, prop), r in sorted(rows.items(), key=lambda kv: (-len(kv[1]['sizes']), kv[0])):
            md.append(f"| `{esc(css)}` | `{esc(par)}` | {r['prim']} | {r['n']} | {prop} | {esc(r['vals'])} | {esc(r['who'])} | {','.join(map(str, r['sizes'])) if len(r['sizes']) < 6 else 'all 6'} |")
    else:
        md.append('None.')
    # class-carried state (tokensmith)
    sib, ws = pick(s, 'siblings')
    sib = sib or {'groups': []}
    cs = []
    for g in sib['groups']:
        for v in g['variant']:
            if v.get('classState'):
                cs.append((g['css'] or g['role'], v['prop'], ' vs '.join(repr(k) for k in v['keys'][:3])))
    st = [(g['css'] or g['role'], x['prop'], ' vs '.join(x['keys'][:3])) for g in sib['groups'] for x in g['state']]
    md.append(f'\n### State differences @{ws} (for tokensmith)\n')
    agg = {}
    for css, prop, keys in cs:
        agg.setdefault((css, 'class modifier', keys), []).append(prop)
    for css, prop, keys in st:
        agg.setdefault((css, 'ARIA/data attr', keys), []).append(prop)
    if agg:
        md.append('| selector | carried by | state keys | properties that change |')
        md.append('|---|---|---|---|')
        for (css, by, keys), props in sorted(agg.items(), key=lambda kv: kv[0][1]):
            md.append(f'| `{esc(css)}` | {by} | {esc(short(keys, 60))} | {", ".join(sorted(set(props)))} |')
    else:
        md.append('None.')
    # spacing
    sp, wp = pick(s, 'spacing')
    sp = sp or {'results': []}
    md.append(f'\n### Spacing (H5) @{wp} — same-role runs in flex/grid\n')
    md.append('| container | child role | primitive | axis | gaps (px) | spread | rule declared | FAIL |')
    md.append('|---|---|---|---|---|---|---|---|')
    for r in sp['results']:
        md.append(f"| `{esc(r['container'][-50:])}` | `{esc(r['role'])}` | {r.get('primitive', '—')} | {r['axis']}{' (grouped by ' + esc(','.join(r.get('separators', [])[:2])) + ')' if r.get('kind') == 'grouped' else ''} | {r['gaps']} | {r['spread']} | {esc(', '.join(r.get('declared') or [])) or ('—' if r.get('kind') == 'grouped' else '**none**')} | {'**FAIL**' if r['fail'] else 'ok'} |")
    # breakpoints
    md.append('\n### Breakpoints (H6)\n')
    md.append('| w | h-overflow | off-screen chrome controls | clipped controls (non-scroll) | controls < target (no spacing exception) | order inversions |')
    md.append('|---|---|---|---|---|---|')
    for w in W:
        bp = load(s, w, 'breakpoints')
        if not bp:
            continue
        off = [o for o in bp.get('offscreenControls', []) if 'scene' not in o['sel'] and 'lane' not in o['sel'] and 'node' not in o['sel']]
        clip = [c for c in bp['clippedControls'] if not c['scrollable']]
        sm = [x for x in bp['smallTargets'] if not x['inCanvas']]
        smx = [x for x in sm if not x['spacingException'] and not x['inline']]
        md.append(f"| {w} | {'**YES** sw=' + str(bp['scrollWidth']) if bp['horizontalOverflow'] else 'no'}{' · culprits ' + str(bp['overflowCulpritCount']) if bp['overflowCulpritCount'] else ''} | "
                  f"{len(off)}{': ' + esc(', '.join(short(o['label'], 16) + '@x' + str(round(o['rect'][0])) for o in off[:5])) if off else ''} | "
                  f"{len(clip)}{': ' + esc(', '.join(short(c['label'], 16) + ' ' + str(c['visiblePct']) + '%' for c in clip[:5])) if clip else ''} | "
                  f"{len(sm)} (<{bp['minTarget']}) / **{len(smx)}**{': ' + esc(', '.join(short(x['label'] or x['sel'][-20:], 16) + f' {x[chr(119)]:.0f}×{x[chr(104)]:.0f}' for x in smx[:5])) if smx else ''} | "
                  f"{bp['order']['inversions']}{': ' + esc(str(bp['order']['inversionPairs'][:2])) if bp['order']['inversions'] else ''} |")
    md.append('')

open(f'{D}/REPORT.md', 'w').write('\n'.join(md))
AUDIT = f'{REPO}/docs/swarm/h1/AUDIT.md'
if SPLICE and os.path.exists(AUDIT):
    a = open(AUDIT).read()
    s0, s1 = '<!-- REPORT:start -->', '<!-- REPORT:end -->'
    if s0 in a and s1 in a:
        a = a[:a.index(s0) + len(s0)] + '\n' + '\n'.join(md) + '\n' + a[a.index(s1):]
        open(AUDIT, 'w').write(a)
        print('spliced into', AUDIT)
print(json.dumps(G))
print('wrote', f'{D}/REPORT.md', len('\n'.join(md)), 'chars')
