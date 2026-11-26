// tools/swarm/audit/common.js — shared helpers, prepended by run.py to every tool (defines window.__aud).
// Role key = tag + [role] + first semantic class stem (CSS-module hash stripped: File_stem__hash -> stem).
(() => {
  const STEM = /^[A-Za-z0-9]+_(.+?)__[A-Za-z0-9_-]{5}$/;
  const classes = el => String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '')
    .split(/\s+/).filter(Boolean);
  const stems = el => classes(el).map(c => { const m = c.match(STEM); return m ? m[1] : (c.startsWith('lucide') ? 'lucide' : c); });
  const role = el => {
    const s = stems(el);
    return el.tagName.toLowerCase() + (el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : '') + (s[0] ? '.' + s[0] : '');
  };
  const modifiers = el => stems(el).slice(1).filter(x => x !== 'lucide' && !x.startsWith('lucide-')).sort().join(' ');
  // Semantic data encoding: short data-* values (not ids) + presence of an inline style (e.g. --lane-color).
  const dataSig = el => [...el.attributes].filter(a => a.name.startsWith('data-') && !/id$|-id-|^data-state$|^data-active$|^data-selected$|^data-on$/.test(a.name)
      && a.value.length <= 24 && !/^[0-9a-f-]{8,}$/i.test(a.value)).map(a => a.name + '=' + a.value).sort().join(' ')
    + (el.getAttribute('style') ? ' style:' + el.getAttribute('style').replace(/\s+/g, '').slice(0, 60) : '');
  const STATEY = /(^|[A-Z_-])(active|selected|on|current|open|pressed|checked|disabled|focus|hover|expanded|collapsed|busy|loading|error|dim|muted|hidden|visible)/i;
  const STATE_ATTRS = ['aria-pressed', 'aria-selected', 'aria-current', 'aria-checked', 'aria-expanded', 'data-state', 'data-active', 'data-selected', 'data-on'];
  const stateSig = el => {
    const p = STATE_ATTRS.filter(a => el.hasAttribute(a)).map(a => a + '=' + el.getAttribute(a));
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') p.push(':disabled');
    if (document.activeElement === el) p.push(':focus');
    return p.join(' ');
  };
  const visible = el => {
    if (!(el instanceof Element)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.01;
  };
  const inSvg = el => el.closest('svg') && el.tagName.toLowerCase() !== 'svg';
  const sel = el => {
    const parts = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 5; e = e.parentElement, i++) {
      const s = stems(e)[0];
      let p = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (s ? '.' + s : '');
      if (e.getAttribute('data-group')) p += `[data-group="${e.getAttribute('data-group')}"]`;
      parts.unshift(p);
      if (e.id) break;
    }
    return parts.join(' > ');
  };
  const label = el => ((el.innerText || '').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').slice(0, 40);
  const rect = el => { const r = el.getBoundingClientRect(); return [+r.x.toFixed(1), +r.y.toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)]; };
  // Real (module) class selector for the group, usable with querySelectorAll by builders.
  const cssOf = el => { const c = classes(el).find(c => STEM.test(c)); return c ? el.tagName.toLowerCase() + '.' + CSS.escape(c) : null; };
  // Primitive the role will become (architect R-architect-1 names) — keys gap/variance rows for re-verification after extraction.
  const PRIM = [[/chip|choice|swatch|pill|filterChip|radioChip/i, 'Chip'], [/tab|deckTab/i, 'Tabs'],
    [/tbtn|iconBtn|tool|toolBtn|editorToolBtn|layerIconBtn|selectionBtn|rowBtn|quickAction|expandBtn|searchToggle|close/i, 'IconButton/ToolButton'],
    [/btn|button|action/i, 'Button'], [/menuItem|addMenuItem|option/i, 'MenuItem'], [/section|group|fieldset|legend/i, 'Section'],
    [/panel|inspector|card/i, 'Panel'], [/row|treeItem|layer/i, 'LayerRow'], [/range|slider/i, 'Slider'], [/field/i, 'Field']];
  const primitive = role => { const stem = (role.split('.')[1] || role.split('[')[0]); const m = PRIM.find(([re]) => re.test(stem)); return m ? m[1] : '—'; };
  window.__aud = { classes, stems, role, modifiers, dataSig, STATEY, stateSig, visible, inSvg, sel, label, rect, cssOf, STEM, primitive,
    inCanvas: el => !!el.closest('[class*=WorkshopFlow_scene__]') };
})();
