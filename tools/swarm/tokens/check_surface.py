#!/usr/bin/env python3
"""check_surface.py — static acceptance counts for tokensmith requirements (R-tokensmith-*).
Usage: python3 tools/swarm/tokens/check_surface.py [HOME|CREATE|SHOP|STUDIO|ALL]   (from the repo root; any cwd works)
Note: HOME keeps the H1-A prefix set (components/dashboard/ includes ProjectsGrid + create/) so before/after stay comparable.
Counts per surface: transition-all, :hover rules outside a (hover: hover) and (pointer: fine) gate, `outline: none|0`,
class-carried state names (fooActive/fooOn/fooSelected), ARIA state attributes, gn-* family uses, and state paint inside
CSS-module rules that target a gn-* element is NOT detectable statically (checked at runtime by measure.js)."""
import glob, json, os, re, sys
R = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../../../') + '/'
SURF = {
    'HOME': ['components/dashboard/', 'components/layout/DashboardLayout', 'components/layout/HomeLeft'],
    'CREATE': ['components/dashboard/ProjectsGrid', 'components/dashboard/create/'],
    'SHOP': ['components/layout/AppShell', 'components/layout/TopBar', 'components/layout/ExplorerPanel', 'components/workshop/'],
    'STUDIO': ['components/draw/', 'lib/draw/ui/'],
}
FAM = r'gn-(?:btn|icon-btn|chip|tab|input|slider|panel|card|menu-item|layer-row|tool|dialog|toast)\b'
# H1-B: JSX uses of the primitives (they emit the gn-* class at runtime), counted only in files importing ui/primitives
PRIM = r'<(?:Button|IconButton|ToolButton|Chip|ChipGroup|Tabs|TabList|Tab|Toolbar|Slider|Panel|Section|LayerRow|Menu|MenuItem|Field|Input|Select|Card|Dialog|Toast)\b'

def ungated_hover(css: str) -> int:
    n, depth, gate_stack = 0, 0, []
    for tok in re.finditer(r'@media[^{]*\{|[^{}]*\{|\}', css):
        t = tok.group(0)
        if t == '}':
            depth -= 1
            if gate_stack and gate_stack[-1][0] == depth: gate_stack.pop()
            continue
        if t.startswith('@media'):
            gated = 'hover: hover' in t.replace('hover:hover', 'hover: hover') and 'pointer: fine' in t.replace('pointer:fine', 'pointer: fine')
            gate_stack.append((depth, gated)); depth += 1; continue
        depth += 1
        if ':hover' in t and not any(g for _, g in gate_stack): n += 1
    return n

def scan(name):
    files = [f for f in glob.glob(R + 'components/**/*', recursive=True) + glob.glob(R + 'lib/draw/ui/**/*', recursive=True)
             if f.endswith(('.css', '.tsx', '.ts')) and any(f.replace(R, '').startswith(p) for p in SURF[name])]
    out = dict(files=len(files), transitionAll=0, hoverUngated=0, outlineNone=0, classState=0, ariaState=0, gnFamilyUses=0, primitiveUses=0)
    for f in files:
        s = open(f, errors='ignore').read()
        out['transitionAll'] += len(re.findall(r"transition:?\s*['\"]?all\b", s))
        out['outlineNone'] += len(re.findall(r"outline:\s*['\"]?(?:none|0)\b", s))
        if f.endswith('.css'): out['hoverUngated'] += ungated_hover(re.sub(r'/\*.*?\*/', '', s, flags=re.S))
        else:
            out['classState'] += len(re.findall(r'\.\w+(?:Active|On|Selected)\b|\[?["\'`]\w*(?:Active|On|Selected)["\'`]', s))
            out['ariaState'] += len(re.findall(r'aria-(?:pressed|selected|checked|current|invalid|busy|disabled)', s))
            out['gnFamilyUses'] += len(re.findall(FAM, s))
            if re.search(r"from ['\"](?:@/components/ui/primitives|\.\.?/(?:\.\./)*(?:ui/)?primitives)", s):
                out['primitiveUses'] += len(re.findall(PRIM, s))
    return out

which = sys.argv[1] if len(sys.argv) > 1 else 'ALL'
res = {k: scan(k) for k in (SURF if which == 'ALL' else [which])}
print(json.dumps(res, indent=1))
