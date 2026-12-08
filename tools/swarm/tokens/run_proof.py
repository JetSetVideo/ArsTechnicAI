# run_proof.py — exec() inside browser_exec (session h1-tokens): runs measure.js, category.js and the real-contract checks on
# demo.html and writes measure-out.json, category-out.json, real-out.json. Then: python3 tools/swarm/tokens/measure.py
# Use: exec(open(os.path.expanduser('~/Desktop/ArsTechnicAI/tools/swarm/tokens/run_proof.py')).read())  (run gen.ts first: it writes demo.html)
import json, os, time
T = os.path.expanduser('~/Desktop/ArsTechnicAI/artifacts/h1/tokensmith/')   # outputs + demo.html
S = os.path.expanduser('~/Desktop/ArsTechnicAI/tools/swarm/tokens/')        # scripts

def run_async(expr, key):
    js(f"window.{key}=null; Promise.resolve({expr}).then(v=>window.{key}=v, e=>window.{key}='ERR '+e); 1")
    for _ in range(300):
        time.sleep(0.5)
        try: v = js(f"window.{key}")
        except Exception: continue
        if v: return v

def tab():
    for t in ('keyDown', 'keyUp'):
        cdp('Input.dispatchKeyEvent', type=t, key='Tab', code='Tab', windowsVirtualKeyCode=9)

new_tab('file://' + T + 'demo.html'); wait_for_load()
cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)
cdp('Page.bringToFront'); cdp('Emulation.setFocusEmulationEnabled', enabled=True); cdp('Emulation.setEmulatedMedia', features=[])
m = run_async(open(S + 'measure.js').read().strip().rstrip(';'), '__m'); open(T + 'measure-out.json', 'w').write(m)
c = run_async(open(S + 'category.js').read().strip().rstrip(';'), '__c'); open(T + 'category-out.json', 'w').write(c)
real = {}
real['aria-pressed'] = js("""(() => { const el=document.getElementById('r-chip'); el.getAnimations().forEach(a=>a.finish());
 const a=getComputedStyle(el).backgroundColor; el.setAttribute('aria-pressed','true');
 const an=el.getAnimations(); const props=an.map(x=>x.transitionProperty); an.forEach(x=>{x.pause(); x.currentTime=80});
 const m=getComputedStyle(el).backgroundColor; an.forEach(x=>x.finish()); const b=getComputedStyle(el).backgroundColor;
 return {props, rest:a, mid80ms:m, on:b, weight:getComputedStyle(el).fontWeight}; })()""")
cdp('DOM.enable'); cdp('CSS.enable')
doc = cdp('DOM.getDocument', depth=-1)
nid = cdp('DOM.querySelector', nodeId=doc['root']['nodeId'], selector='#r-btn')['nodeId']
rest = js("getComputedStyle(document.getElementById('r-btn')).getPropertyValue('--gn-s-bg')")
cdp('CSS.forcePseudoState', nodeId=nid, forcedPseudoClasses=['hover'])
real['hover'] = js("""(() => { const el=document.getElementById('r-btn'); const an=el.getAnimations(); const n=an.length; an.forEach(a=>a.finish());
 const cs=getComputedStyle(el); return {transitions:n, bg:cs.getPropertyValue('--gn-s-bg'), glowR:cs.getPropertyValue('--gn-s-glow-r'), matchesHoverGate: matchMedia('(hover: hover) and (pointer: fine)').matches}; })()""")
real['hover']['restBg'] = rest
cdp('CSS.forcePseudoState', nodeId=nid, forcedPseudoClasses=[])
js("document.getElementById('r-chip').focus()"); tab()
real['keyboard-focus'] = js("""(() => { const el=document.activeElement; const cs=getComputedStyle(el);
 return {id:el.id, focusVisible:el.matches(':focus-visible'), outline:cs.outlineWidth+' '+cs.outlineStyle+' '+cs.outlineColor, offset:cs.outlineOffset,
   ringAnimations: el.getAnimations().filter(a=>/ring/.test(a.transitionProperty)).length}; })()""")
tab()
real['keyboard-focus-aria-disabled'] = js("""(() => { const el=document.activeElement; const cs=getComputedStyle(el);
 return {id:el.id, focusVisible:el.matches(':focus-visible'), outline:cs.outlineWidth+' '+cs.outlineColor, edgeStyle:cs.borderTopStyle, cursor:cs.cursor, color:cs.color}; })()""")
real['input-width'] = js("""(() => { const el=document.getElementById('r-input'); const w0=el.getBoundingClientRect().width; el.focus();
 const w1=el.getBoundingClientRect().width; el.setAttribute('aria-invalid','true'); el.getAnimations().forEach(a=>a.finish()); const w2=el.getBoundingClientRect().width;
 el.removeAttribute('aria-invalid'); el.blur(); return {rest:w0, focus:w1, errorFocus:w2}; })()""")
d = json.loads(m); real['sizes'] = d['sizes']; real['soundHue'] = d['soundHue']
real['dialog'] = json.loads(run_async("""(async () => { const dl=document.getElementById('r-dialog'); dl.showModal();
 const an=dl.getAnimations(); const props=an.map(a=>a.transitionProperty); const s={};
 for (const p of [0,0.5,1]) { an.forEach(a=>{a.pause(); a.currentTime=a.effect.getComputedTiming().duration*p}); const cs=getComputedStyle(dl); s[p*100+'%']={opacity:cs.opacity, translate:cs.translate, scale:cs.scale}; }
 an.forEach(a=>a.finish()); dl.close(); const cs=getComputedStyle(dl);
 const ex=dl.getAnimations(); const exit={displayRightAfterClose:cs.display, exitTransitions:ex.map(a=>a.transitionProperty+':'+a.effect.getComputedTiming().duration)};
 ex.forEach(a=>a.finish()); exit.displayAfter=getComputedStyle(dl).display; return JSON.stringify({enterProps:props, enter:s, exit}); })()""", '__d'))
cdp('Emulation.setEmulatedMedia', features=[{'name': 'prefers-reduced-motion', 'value': 'reduce'}])
real['reduced-motion'] = js("""(() => { const q=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const c=document.getElementById('t-chip'); c.dataset.f='rest'; c.getAnimations().forEach(a=>a.finish()); c.dataset.f='active'; getComputedStyle(c).color;
 const an=c.getAnimations().map(a=>a.transitionProperty+':'+a.effect.getComputedTiming().duration); c.getAnimations().forEach(a=>a.finish());
 const card=document.getElementById('t-card'); card.dataset.f='hover'; card.getAnimations().forEach(a=>a.finish());
 const out={matches:q, chipActiveScale:getComputedStyle(c).scale, chipActiveVar:getComputedStyle(c).getPropertyValue('--gn-s-scale'), chipColourTransitions:an,
  cardHoverTranslate:getComputedStyle(card).translate, cardBg:getComputedStyle(card).backgroundColor};
 c.dataset.f='rest'; card.dataset.f='rest'; return out; })()""")
real['reduced-motion']['dialogMid'] = json.loads(run_async("""(async () => { const dl=document.getElementById('r-dialog'); dl.showModal(); const an=dl.getAnimations();
 an.forEach(a=>{a.pause(); a.currentTime=a.effect.getComputedTiming().duration*0.5}); const cs=getComputedStyle(dl);
 const o={opacityMid:cs.opacity, translate:cs.translate, scale:cs.scale}; an.forEach(a=>a.finish()); dl.close(); dl.getAnimations().forEach(a=>a.finish()); return JSON.stringify(o); })()""", '__r'))
cdp('Emulation.setEmulatedMedia', features=[])
cdp('Emulation.setDeviceMetricsOverride', width=2560, height=1440, deviceScaleFactor=1, mobile=False)
real['big-frame'] = js("""(() => { const r=[...document.getElementById('r-sm').children, ...document.getElementById('r-lg').children, document.getElementById('r-btn')];
 return r.map(e=>[e.className, Math.round(e.getBoundingClientRect().height), getComputedStyle(e).fontSize]); })()""")
cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)
open(T + 'real-out.json', 'w').write(json.dumps(real, indent=1))
print('matrix snaps', sum(v['snaps'] for v in d['matrix'].values()), 'interp', sum(v['interpolated'] for v in d['matrix'].values()), 'fails', d['failCount'])
print(json.dumps({k: real[k] for k in ('input-width', 'big-frame', 'keyboard-focus')}))
