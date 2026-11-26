# tools/swarm/trees/renders.py — count React component re-renders per keystroke (render cascade probe).
# Exec inside browser_exec (Browser Use helpers pre-imported): exec(open('<repo>/tools/swarm/trees/renders.py').read())
# Installs a minimal __REACT_DEVTOOLS_GLOBAL_HOOK__ before load; on each commit walks the fiber tree the way React DevTools
# does (skip subtrees whose child pointer did not change = bailed out) and counts function/class components with the
# PerformedWork flag. Server: http://127.0.0.1:3010 only.
import json, time

HOOK = r"""
(() => {
  const counts = {}; window.__rc = counts; window.__rcOn = false;
  const nameOf = (t) => t && (t.displayName || t.name || (t.render && (t.render.displayName || t.render.name)) || (t.type && nameOf(t.type)));
  const upd = (next, prev) => {
    if (window.__rcOn && typeof next.type !== 'string' && next.type && (next.flags & 1)) { const n = nameOf(next.type); if (n) counts[n] = (counts[n]||0)+1; }
    if (next.child === prev.child) return;
    for (let c = next.child; c; c = c.sibling) { if (c.alternate) upd(c, c.alternate); }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject(){ return 1; },
    onCommitFiberRoot(id, root){ try { const cur = root.current; if (cur.alternate) upd(cur, cur.alternate); } catch(e){} },
    onCommitFiberUnmount(){}, onPostCommitFiberRoot(){}, checkDCE(){}, isDisabled:false };
})();
"""
KEYS = ['DashboardLayout', 'HomeLeftPanel', 'ProjectsGrid', 'AssetsGrid', 'PipelineStatusCard', 'WorkflowMenu',
        'BlueprintShelf', 'DrawingStudio', 'SettingsModal', 'ConnectionBanner', 'Wordmark']


def type_and_count(label, text='nebula'):
    js("(() => { for (const k in window.__rc) delete window.__rc[k]; window.__rcOn = true; })()")
    for ch in text:
        cdp('Input.insertText', text=ch); time.sleep(0.3)
    time.sleep(0.8); js("window.__rcOn=false")
    rc = json.loads(js("JSON.stringify(window.__rc)"))
    res = {'label': label, 'keys': len(text), 'renders': sum(rc.values()), 'per_key': round(sum(rc.values()) / len(text), 1),
           'containers': {k: rc.get(k, 0) for k in KEYS}}
    print(json.dumps(res))
    return res


new_tab("about:blank")
cdp('Page.addScriptToEvaluateOnNewDocument', source=HOOK)
cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)
cdp('Page.bringToFront'); cdp('Emulation.setFocusEmulationEnabled', enabled=True)
goto_url("http://127.0.0.1:3010/home"); wait_for_load(); time.sleep(4)
js("document.querySelector('[class*=searchInput]').focus()")
home = type_and_count('HOME search input')
js("(() => { const b=[...document.querySelectorAll('button')].find(b=>/new project/i.test(b.textContent)); b && b.click(); })()"); time.sleep(1.5)
js("(() => { const m=document.querySelector('[class*=ProjectsGrid_modal]'); const i=m&&m.querySelector('input[type=text],input:not([type])'); i && i.focus(); })()")
create = type_and_count('CREATE modal name input')
