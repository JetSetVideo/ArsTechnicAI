# tools/swarm/audit/run.py — runner for the H1 audit tools, exec'd inside browser_exec:
#   exec(open(os.path.expanduser('~/Desktop/ArsTechnicAI/tools/swarm/audit/run.py')).read())
#   audit('HOME', sizes=[1440])            # one surface, chosen sizes -> artifacts/h1/auditor/<surface>-<w>-<tool>.json
#   measure('siblings', root='[role=dialog]')   # one tool at the current page/viewport, returns dict
# Builders re-run against their own surface with:  audit('<SURFACE>', sizes=[390,1440], out='/tmp/x')  (or default out)
import json, os, time, base64

REPO = os.path.expanduser('~/Desktop/ArsTechnicAI')
AUD = f'{REPO}/tools/swarm/audit'
OUT = f'{REPO}/artifacts/h1/auditor'
BASE = 'http://127.0.0.1:3010'
SIZES = {390: (390, 844, 2, True), 768: (768, 1024, 2, True), 1280: (1280, 800, 1, False),
         1440: (1440, 900, 1, False), 1920: (1920, 1080, 1, False), 2560: (2560, 1440, 1, False)}
TOOLS = ['siblings', 'spacing', 'breakpoints']


def _src(name):
    return open(f'{AUD}/{name}.js').read()


def set_size(w):
    W, H, dpr, mobile = SIZES[w]
    cdp('Emulation.setDeviceMetricsOverride', width=W, height=H, deviceScaleFactor=dpr, mobile=mobile)
    cdp('Emulation.setTouchEmulationEnabled', enabled=mobile, maxTouchPoints=5 if mobile else 1)
    cdp('Page.bringToFront'); cdp('Emulation.setFocusEmulationEnabled', enabled=True)
    time.sleep(0.9)


def measure(tool, root=None, min_target=None):
    js(_src('common'))
    js('window.__audRoot = %s; window.__audMinTarget = %s;' % (json.dumps(root), json.dumps(min_target)))
    r = js(_src(tool))
    return json.loads(r) if isinstance(r, str) else r


def save(d, surface, w, tool, out=OUT):
    os.makedirs(out, exist_ok=True)
    p = f'{out}/{surface.lower()}-{w}-{tool}.json'
    json.dump(d, open(p, 'w'), indent=1)
    return p


def crop(path, bbox, pad=8):
    """Element crop via Page.captureScreenshot clip (CSS px, captured at device scale)."""
    x, y, w, h = bbox
    x, y = max(0, x - pad), max(0, y - pad)
    shot = cdp('Page.captureScreenshot', format='png', clip=dict(x=x, y=y, width=max(4, w + 2 * pad), height=max(4, h + 2 * pad), scale=1),
               captureBeyondViewport=True, _response_timeout=60)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(base64.b64decode(shot['data']))
    return path


def summary(d):
    t = d.get('tool')
    if t == 'siblings':
        return dict(groups=d['roleGroups'], unexplainedGroups=d['groupsWithUnexplained'], unexplainedProps=d['unexplainedProps'], outsideCanvas=d['unexplainedPropsOutsideCanvas'],
                    state=d['stateProps'], variant=d['variantProps'], classState=d['classStateProps'], data=d['dataProps'])
    if t == 'spacing':
        return dict(sets=d['sets'], grouped=d['grouped'], fails=d['fails'], noRule=d['noRule'])
    if t == 'breakpoints':
        return dict(overflow=d['horizontalOverflow'], culprits=d['overflowCulpritCount'], clippedText=d['clippedTextCount'], clippedTextNoEllipsis=d['clippedTextNoEllipsis'],
                    smallChrome=d['smallChrome'], smallInCanvas=d['smallInCanvas'], smallNoException=d['smallNoException'], clippedCtrl=d['clippedControlNonScroll'], offscreen=d['offscreenCount'], inversions=d['order']['inversions'])
    return {}


ROOTS = {'CREATE': '[role=dialog]'}


def audit(surface, sizes=(390, 768, 1280, 1440, 1920, 2560), out=OUT, reach_each=False, crop_at=1440, ncrops=4, tools=TOOLS):
    """Reach the surface once (reach_<surface>()), then resize in place and run the tools at each size.
    At crop_at, crops the ncrops worst sibling groups and spacing FAILs into <out>/crops/; at 390 crops breakpoint failures."""
    res = {}
    reached = False
    for w in sizes:
        set_size(w)
        if reach_each or not reached:
            REACH[surface](); reached = True; set_size(w)
        if surface == 'SHOP' and not _inspector_open():
            _select_node()
        state = {'inspectorOpen': _inspector_open()} if surface == 'SHOP' else {}
        for tool in tools:
            d = measure(tool, root=ROOTS.get(surface) if tool != 'breakpoints' else None, min_target=44 if w == 390 else 24)
            d['surface'] = surface; d.update(state)
            save(d, surface, w, tool, out)
            res[f'{w}-{tool}'] = dict(summary(d), **state)
            if w == crop_at and tool == 'siblings':
                for i, g in enumerate([g for g in d['groups'] if g['unexplained']][:ncrops]):
                    g['crop'] = crop(f'{out}/crops/{surface.lower()}-{w}-sib{i + 1}.png', g['bbox'])
                save(d, surface, w, tool, out)
            if w == crop_at and tool == 'spacing':
                for i, g in enumerate([g for g in d['results'] if g['fail']][:ncrops]):
                    g['crop'] = crop(f'{out}/crops/{surface.lower()}-{w}-gap{i + 1}.png', g['bbox'])
                save(d, surface, w, tool, out)
            if w == 390 and tool == 'breakpoints':
                bad = [c['rect'] for c in d['clippedControls'] if not c['scrollable']][:2] + \
                      [[s_['rect'][0], s_['rect'][1], s_['rect'][2], s_['rect'][3]] for s_ in d['smallTargets'] if not s_['spacingException'] and not s_['inCanvas'] and 'rect' in s_][:1]
                if d['overflowCulprits'] or d['offscreenCount']:
                    bad.insert(0, [0, 0, 390, 70])  # top band, where header overflow shows
                for i, bb in enumerate(bad[:3]):
                    crop(f'{out}/crops/{surface.lower()}-390-bp{i + 1}.png', [round(v) for v in bb])
    return res


# ---- surface reachers (each leaves the page in the audited state) ----
def _settle(t=2.0):
    wait_for_load(); time.sleep(t)


def reach_home():
    goto_url(f'{BASE}/home'); _settle()


def reach_studio():
    goto_url(f'{BASE}/dev/draw?w=1600&h=1000&locale=en'); _settle(3)


def _click_text(text):
    r = js("""(() => { const t = %s.toLowerCase(); const els = [...document.querySelectorAll('button,[role=button],a,[role=menuitem],[role=option]')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
      const el = els.find(e => ((e.innerText||'').trim() || e.getAttribute('aria-label') || '').toLowerCase() === t) || els.find(e => ((e.innerText||'') + ' ' + (e.getAttribute('aria-label')||'')).toLowerCase().includes(t));
      if (!el) return null; el.scrollIntoView({block:'center'}); const b = el.getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; })()""" % json.dumps(text))
    if not r: return False
    click_at_xy(r[0], r[1]); time.sleep(0.6); return True


def reach_create():
    reach_home(); _click_text('New Project'); time.sleep(1.0)


def _inspector_open():
    return js("!!([...document.querySelectorAll('[class*=WorkshopFlow_inspector__]')].find(e => e.getBoundingClientRect().width > 100))")


def _select_node():
    r = js("""(()=>{const n=[...document.querySelectorAll('[data-node][data-node-id]')].map(e=>({e,r:e.getBoundingClientRect()})).filter(o=>o.r.left>0&&o.r.top>60&&o.r.right<innerWidth&&o.r.bottom<innerHeight-40);
      for (const o of n){const x=o.r.left+o.r.width/2,y=o.r.top+Math.min(20,o.r.height/3);const h=document.elementFromPoint(x,y);if(h&&o.e.contains(h))return [x,y];}return null})()""")
    if not r:
        _click_text('Fit whole pipeline'); time.sleep(0.8)
        r = js("""(()=>{const n=[...document.querySelectorAll('[data-node][data-node-id]')].map(e=>({e,r:e.getBoundingClientRect()})).filter(o=>o.r.right>0&&o.r.bottom>0&&o.r.left<innerWidth&&o.r.top<innerHeight);
          for (const o of n){const x=o.r.left+o.r.width/2,y=o.r.top+Math.min(12,o.r.height/3);const h=document.elementFromPoint(x,y);if(h&&o.e.contains(h))return [x,y];}return null})()""")
    if r:
        click_at_xy(r[0], r[1]); time.sleep(0.8)
    return _inspector_open()


def reach_shop():
    """Workshop with a Storyboard graph, one node selected, inspector open. Creates the project if needed."""
    if '/project/' not in js('location.pathname') or not js("document.querySelectorAll('[data-node][data-node-id]').length"):
        reach_create(); _click_text('Storyboard'); _click_text('Create Project'); time.sleep(3); _settle(1)
        _click_text('Skip tour'); time.sleep(0.5)
        _click_text('Choose a starting'); time.sleep(1); _click_text('Storyboard'); time.sleep(2)
    _click_text('Skip tour')
    if not _inspector_open():
        _select_node()


REACH = {'HOME': reach_home, 'STUDIO': reach_studio, 'CREATE': reach_create, 'SHOP': reach_shop}
