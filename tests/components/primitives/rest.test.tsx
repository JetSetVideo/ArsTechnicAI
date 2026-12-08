import * as React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Slider,
  SliderGroup,
  sliderText,
  sliderPct,
  Panel,
  Section,
  LayerRow,
  normaliseDrop,
  Menu,
  MenuItem,
  MenuGroup,
  MenuSeparator,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const rootAttrs = (m: string) => m.match(/^<[a-z0-9]+([^>]*)>/)?.[1] ?? '';
const noop = () => {};

describe('Slider', () => {
  it('label + gn-slider range + output; aria-valuetext; --pct geometry', () => {
    const m = html(<Slider label="Opacity" value={40} unit="%" onChange={noop} size="sm" cat="edit" />);
    expect(rootAttrs(m)).toMatch(/^ class="gn-slider-field [^"]+" data-size="sm" data-cat="edit" for="[^"]+"/);
    const input = m.match(/<input [^>]*>/)![0];
    for (const t of ['type="range"', 'min="0"', 'max="100"', 'step="1"', 'value="40"', 'aria-valuetext="40%"']) expect(input).toContain(t);
    expect(input).toMatch(/class="gn-slider [^"]+"/);
    expect(m).toContain('--pct:40%');
    expect(m).toMatch(/<output [^>]*aria-hidden="true">40%<\/output>/);
  });
  it('error/busy/disabled → ARIA', () => {
    const m = html(<Slider label="x" value={1} onChange={noop} invalid busy disabled />);
    expect(m).toContain('aria-invalid="true"');
    expect(m).toContain('aria-busy="true"');
    expect(m).toMatch(/<input[^>]* disabled=""/);
  });
  it('pure helpers', () => {
    expect(sliderText(12.345, 'px')).toBe('12.35 px');
    expect(sliderText(3, '°')).toBe('3°');
    expect(sliderText(3, undefined, (v) => `×${v}`)).toBe('×3');
    expect(sliderPct(5, 0, 10)).toBe(50);
    expect(sliderPct(50, 0, 10)).toBe(100);
    expect(sliderPct(1, 2, 2)).toBe(0);
  });
  it('SliderGroup wraps sliders (shared subgrid = equal tracks)', () => {
    const m = html(
      <SliderGroup size="sm">
        <Slider label="Size" value={1} onChange={noop} />
        <Slider label="Flow" value={2} onChange={noop} />
      </SliderGroup>,
    );
    expect(rootAttrs(m)).toContain('gn-slider-group');
    expect(m.match(/class="gn-slider /g)?.length).toBe(2);
  });
});

describe('Panel', () => {
  it('gn-panel, polymorphic as, glass level, pad, state fallbacks', () => {
    const m = html(<Panel as="aside" level={3} pad="md" cat="library" selected aria-label="Inspector" />);
    expect(m.startsWith('<aside')).toBe(true);
    const a = rootAttrs(m);
    expect(a).toMatch(/class="gn-panel [^"]+"/);
    expect(a).toContain('data-glass="3"');
    expect(a).toContain('data-pad="md"');
    expect(a).toContain('data-cat="library"');
    expect(a).toContain('data-state="on"');
    expect(a).toContain('aria-label="Inspector"');
  });
  it('defaults: div, glass 2, no pad attr', () => {
    const m = html(<Panel>x</Panel>);
    expect(m.startsWith('<div')).toBe(true);
    expect(rootAttrs(m)).toContain('data-glass="2"');
    expect(rootAttrs(m)).not.toContain('data-pad');
  });
});

describe('Section', () => {
  it('legend = code badge (from cat) + underlined title + summary; labelled region', () => {
    const m = html(
      <Section cat="sources" title="Sources" summary="3 refs">
        body
      </Section>,
    );
    const a = rootAttrs(m);
    expect(a).toMatch(/class="gn-section [^"]+"/);
    expect(a).toContain('data-cat="sources"');
    expect(m).toMatch(/aria-hidden="true">SR<\/span>/);
    const tid = a.match(/aria-labelledby="([^"]+)"/)![1];
    expect(m).toContain(`id="${tid}"`);
    expect(m).toContain('3 refs');
    expect(m).toContain('<h3');
    expect(m).not.toContain('aria-expanded');
  });
  it('collapsible: heading > button[aria-expanded][aria-controls]; closed body is inert + data-open=false', () => {
    const m = html(
      <Section cat="write" title="Direction" collapsible defaultOpen={false} level={2} code="WR">
        <button>inner</button>
      </Section>,
    );
    expect(m).toMatch(/<h2[^>]*><button type="button" class="gn-section-toggle [^"]+" aria-expanded="false" aria-controls="([^"]+)"/);
    const ctl = m.match(/aria-controls="([^"]+)"/)![1];
    expect(m).toMatch(new RegExp(`id="${ctl}"[^>]*data-open="false"[^>]*inert=""`));
    const open = html(<Section title="T" collapsible open onOpenChange={noop}>b</Section>);
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('data-open="true"');
    expect(open).not.toContain('inert');
  });
  it('code=false hides the badge; surface adds gn-panel', () => {
    const m = html(<Section cat="edit" code={false} surface title="T">b</Section>);
    expect(m).not.toContain('>ED<');
    expect(rootAttrs(m)).toContain('gn-panel');
  });
});

describe('LayerRow', () => {
  const row = (p: Partial<React.ComponentProps<typeof LayerRow>> = {}) =>
    html(<LayerRow name="Ink" depth={2} {...p} />);
  it('treeitem with level, selected, depth geometry, fixed columns', () => {
    const m = row({ selected: true, thumb: <img alt="" src="x.png" />, kind: 'raster' });
    const a = rootAttrs(m);
    expect(a).toContain('role="treeitem"');
    expect(a).toContain('aria-level="3"');
    expect(a).toContain('aria-selected="true"');
    expect(a).toContain('tabindex="0"');
    expect(a).toMatch(/class="gn-layer-row [^"]+"/);
    expect(a).toContain('data-depth="2"');
    expect(a).toContain('data-kind="raster"');
    expect(a).toContain('--depth:2');
    expect(m).toContain('title="Ink"');
  });
  it('states: ancestor / empty tokens, ancestor dropped when selected', () => {
    expect(rootAttrs(row({ ancestor: true }))).toContain('data-state="ancestor"');
    expect(rootAttrs(row({ empty: true }))).toContain('data-state="empty"');
    expect(rootAttrs(row({ ancestor: true, empty: true }))).toContain('data-state="ancestor empty"');
    expect(rootAttrs(row({ ancestor: true, selected: true }))).not.toContain('ancestor');
    expect(rootAttrs(row({ disabled: true }))).toContain('aria-disabled="true"');
    expect(rootAttrs(row())).toContain('aria-selected="false"');
  });
  it('leaf keeps an invisible twisty column; group gets aria-expanded + toggle', () => {
    const leaf = row();
    expect(rootAttrs(leaf)).not.toContain('aria-expanded');
    expect(leaf).toMatch(/<span class="[^"]+" aria-hidden="true"><\/span><span class="[^"]+" aria-hidden="true"><\/span>/);
    const grp = row({ expanded: true, onToggleExpand: noop });
    expect(rootAttrs(grp)).toContain('aria-expanded="true"');
    expect(grp).toMatch(/<button type="button"[^>]*aria-expanded="true" aria-label="Collapse" tabindex="-1"/);
  });
  it('all actions in ONE row, out of the tab order, toggles with aria-pressed', () => {
    const m = row({
      visible: false,
      onToggleVisible: noop,
      locked: true,
      onToggleLock: noop,
      alphaLocked: true,
      onToggleAlphaLock: noop,
      clipped: false,
      onToggleClip: noop,
      color: 'violet',
      onColorClick: noop,
      actions: <button className="gn-icon-btn" aria-label="More">⋯</button>,
    });
    const acts = m.match(/class="gn-icon-btn"/g)?.length;
    expect(acts).toBe(6);
    // constant toggle names; pressed = the exception (hidden / locked)
    expect(m).toMatch(/aria-label="Hide layer"[^>]*aria-pressed="true"/);
    expect(m).toMatch(/aria-label="Lock layer"[^>]*aria-pressed="true"/);
    expect(m).toMatch(/aria-label="Lock transparency"[^>]*aria-pressed="true"/);
    expect(m).toMatch(/aria-label="Clip to layer below"[^>]*aria-pressed="false"/);
    expect(m).toContain('data-color="violet"');
    expect(m.match(/tabindex="-1"/g)!.length).toBeGreaterThanOrEqual(6);
    expect(rootAttrs(m)).toContain('data-hidden="true"');
  });
  it('drag handle, drop normalisation, rename input, labels i18n', () => {
    const m = row({ dragHandle: true, drop: 'into', renaming: true, onToggleVisible: noop, labels: { hide: 'Masquer' } });
    expect(m).toContain('data-drag-handle=""');
    expect(rootAttrs(m)).toContain('data-drop="inside"');
    expect(m).toMatch(/<input [^>]*aria-label="Layer name"[^>]*value="Ink"/);
    expect(m).toContain('aria-label="Masquer"');
    expect(normaliseDrop('above')).toBe('before');
    expect(normaliseDrop('below')).toBe('after');
    expect(normaliseDrop(null)).toBeUndefined();
  });
  it('role override for non-tree lists', () => {
    const a = rootAttrs(html(<LayerRow name="A" role="option" />));
    expect(a).toContain('role="option"');
    expect(a).not.toContain('aria-level');
  });
});

describe('Menu', () => {
  it('menu on a glass panel; items, checkbox/radio, danger, disabled, empty, shortcut, group with code', () => {
    const m = html(
      <Menu label="Layer" anchor={{ x: 10, y: 20 }}>
        <MenuItem label="Rename" shortcut="F2" />
        <MenuItem label="Visible" checked />
        <MenuItem label="Normal" checked={false} radio />
        <MenuSeparator />
        <MenuGroup label="Generate" cat="generate">
          <MenuItem label="Run" />
        </MenuGroup>
        <MenuItem label="Nothing here" empty />
        <MenuItem label="Merge down" disabled />
        <MenuItem label="Delete" danger />
      </Menu>,
    );
    const a = rootAttrs(m);
    expect(a).toContain('role="menu"');
    expect(a).toContain('aria-label="Layer"');
    expect(a).toMatch(/class="gn-panel [^"]+"/);
    expect(a).toContain('data-glass="4"');
    expect(a).toContain('left:10px;top:20px');
    expect(m.match(/class="gn-menu-item /g)?.length).toBe(7);
    expect(m).toMatch(/role="menuitem" tabindex="-1" aria-keyshortcuts="F2"/);
    expect(m).toMatch(/role="menuitemcheckbox" tabindex="-1" aria-checked="true"/);
    expect(m).toMatch(/role="menuitemradio" tabindex="-1" aria-checked="false"/);
    expect(m).toMatch(/aria-disabled="true"[^>]*>.*Merge down/);
    expect(m).toMatch(/data-state="empty"/);
    expect(m).toMatch(/data-variant="danger"[^>]*>.*Delete/);
    expect(m).toMatch(/role="group" aria-labelledby="[^"]+" data-cat="generate"/);
    expect(m).toContain('>GN<');
  });
});

describe('Field / Input / Select / Textarea', () => {
  it('label for=id, hint + error described, aria-invalid, required', () => {
    const m = html(
      <Field label="Name" hint="Shown on the card" error="Required" required size="lg">
        <Input placeholder="Untitled" />
      </Field>,
    );
    expect(rootAttrs(m)).toMatch(/class="gn-field [^"]+" data-size="lg"/);
    const id = m.match(/<label for="([^"]+)"/)![1];
    expect(m).toMatch(new RegExp(`<input type="text" class="gn-input [^"]+" placeholder="Untitled" id="${id}" aria-invalid="true" aria-describedby="[^"]+-hint [^"]+-error" required=""`));
    expect(m).toMatch(/role="alert">Required</);
  });
  it('Select options + Textarea standalone (no Field)', () => {
    const sel = html(<Select options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B', disabled: true }]} defaultValue="a" invalid />);
    expect(sel).toMatch(/^<select class="gn-input [^"]+"/);
    expect(sel).toContain('aria-invalid="true"');
    expect(sel).toMatch(/<option value="b" disabled="">B<\/option>/);
    const ta = html(<Textarea rows={3} />);
    expect(ta).toMatch(/^<textarea class="gn-input [^"]+" rows="3"/);
    expect(ta).not.toContain('aria-invalid');
  });
  it('disabled Field disables the control', () => {
    expect(html(<Field label="x" disabled><Input /></Field>)).toMatch(/<input[^>]* disabled=""/);
  });
});

describe('contract: every primitive root carries exactly one gn family class', () => {
  const families = /gn-(btn|icon-btn|chip|tab|input|slider|panel|card|menu-item|layer-row|tool|dialog|toast)(?![-\w])/g;
  const cases: Array<[string, React.ReactElement]> = [
    ['Panel', <Panel key="p" />],
    ['LayerRow', <LayerRow key="l" name="x" />],
    ['Input', <Input key="i" />],
    ['Select', <Select key="s" />],
    ['Textarea', <Textarea key="t" />],
  ];
  for (const [name, el] of cases) {
    it(name, () => {
      expect(rootAttrs(html(el)).match(families)?.length).toBe(1);
    });
  }
});
