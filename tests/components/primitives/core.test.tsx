import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Button,
  IconButton,
  ToolButton,
  Toolbar,
  ToolbarSeparator,
  Chip,
  ChipGroup,
  RemovableChip,
  Tabs,
  TabList,
  Tab,
  TabPanel,
} from '@/components/ui/primitives';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
/** attributes of the first element with the given class/role */
function rootAttrs(markup: string): string {
  const m = markup.match(/^<[a-z]+([^>]*)>/);
  return m ? m[1] : '';
}

describe('Button', () => {
  it('renders gn-btn, secondary by default, type=button, no size/cat unless given (they inherit)', () => {
    const a = rootAttrs(html(<Button>Save</Button>));
    expect(a).toContain('class="gn-btn"');
    expect(a).toContain('data-variant="secondary"');
    expect(a).toContain('type="button"');
    expect(a).not.toContain('data-size');
    expect(a).not.toContain('data-cat');
    expect(a).not.toContain('aria-pressed');
  });
  it('emits variant/size/cat and merges className', () => {
    const a = rootAttrs(html(<Button variant="primary" size="lg" cat="generate" className="x">Go</Button>));
    expect(a).toContain('class="gn-btn x"');
    expect(a).toContain('data-variant="primary"');
    expect(a).toContain('data-size="lg"');
    expect(a).toContain('data-cat="generate"');
  });
  it('state → ARIA: on/pressed, loading, error, disabled, focusable-disabled', () => {
    expect(rootAttrs(html(<Button pressed>T</Button>))).toContain('aria-pressed="true"');
    expect(rootAttrs(html(<Button state="on">T</Button>))).toContain('aria-pressed="true"');
    expect(rootAttrs(html(<Button pressed={false}>T</Button>))).toContain('aria-pressed="false"');
    expect(rootAttrs(html(<Button busy>T</Button>))).toContain('aria-busy="true"');
    expect(rootAttrs(html(<Button state="error">T</Button>))).toContain('aria-invalid="true"');
    expect(rootAttrs(html(<Button disabled>T</Button>))).toMatch(/ disabled=""/);
    const fd = rootAttrs(html(<Button disabled focusableWhenDisabled>T</Button>));
    expect(fd).toContain('aria-disabled="true"');
    expect(fd).not.toMatch(/ disabled=""/);
  });
  it('primary/danger are never toggles (ruling 4)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(rootAttrs(html(<Button variant="primary" pressed>T</Button>))).not.toContain('aria-pressed');
    expect(rootAttrs(html(<Button variant="danger" pressed>T</Button>))).not.toContain('aria-pressed');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it('forwards rest props and refs', () => {
    const ref = React.createRef<HTMLButtonElement>();
    const a = rootAttrs(html(<Button ref={ref} data-node="x" aria-label="L">T</Button>));
    expect(a).toContain('data-node="x"');
    expect(a).toContain('aria-label="L"');
  });
  it('icon is aria-hidden and placed by iconPosition', () => {
    expect(html(<Button icon={<i>i</i>}>T</Button>)).toMatch(/<span[^>]*aria-hidden="true"><i>i<\/i><\/span>T/);
    expect(html(<Button icon={<i>i</i>} iconPosition="end">T</Button>)).toMatch(/T<span[^>]*aria-hidden="true"><i>i<\/i>/);
  });
});

describe('IconButton / ToolButton', () => {
  it('IconButton: gn-icon-btn, label → aria-label + title, toggle, danger tone', () => {
    const a = rootAttrs(html(<IconButton label="Hide layer" icon={<svg />} pressed={false} tone="danger" />));
    expect(a).toContain('class="gn-icon-btn"');
    expect(a).toContain('aria-label="Hide layer"');
    expect(a).toContain('title="Hide layer"');
    expect(a).toContain('aria-pressed="false"');
    expect(a).toContain('data-variant="danger"');
  });
  it('IconButton neutral has no data-variant (icon-btn family selector is :not(danger))', () => {
    expect(rootAttrs(html(<IconButton label="x" icon={<svg />} />))).not.toContain('data-variant');
  });
  it('ToolButton: gn-tool, shortcut in title + aria-keyshortcuts + kbd', () => {
    const m = html(<ToolButton label="Brush" shortcut="B" icon={<svg />} pressed />);
    const a = rootAttrs(m);
    expect(a).toContain('gn-tool');
    expect(a).toContain('title="Brush (B)"');
    expect(a).toContain('aria-keyshortcuts="B"');
    expect(a).toContain('aria-pressed="true"');
    expect(m).toMatch(/<kbd[^>]*aria-hidden="true">B<\/kbd>/);
  });
  it('busy/disabled states', () => {
    expect(rootAttrs(html(<ToolButton label="x" icon={<svg />} state="loading" />))).toContain('aria-busy="true"');
    expect(rootAttrs(html(<IconButton label="x" icon={<svg />} disabled focusableWhenDisabled />))).toContain('aria-disabled="true"');
  });
});

describe('Toolbar + ToolbarSeparator', () => {
  it('role toolbar, label, orientation, size on the group', () => {
    const m = html(
      <Toolbar label="Layer actions" size="sm" cat="edit">
        <IconButton label="a" icon={<svg />} />
        <ToolbarSeparator />
        <IconButton label="b" icon={<svg />} />
      </Toolbar>,
    );
    const a = rootAttrs(m);
    expect(a).toContain('role="toolbar"');
    expect(a).toContain('aria-label="Layer actions"');
    expect(a).toContain('aria-orientation="horizontal"');
    expect(a).toContain('data-size="sm"');
    expect(a).toContain('data-cat="edit"');
    expect(a).toContain('gn-toolbar');
    expect(m).toMatch(/role="separator" aria-orientation="vertical"/);
    expect(m.match(/class="gn-icon-btn"/g)?.length).toBe(2);
  });
  it('vertical toolbar', () => {
    expect(rootAttrs(html(<Toolbar label="Tools" orientation="vertical" />))).toContain('aria-orientation="vertical"');
  });
});

describe('Chip / ChipGroup', () => {
  it('standalone toggle chip: gn-chip + aria-pressed + ✓ box mark when on', () => {
    const on = html(<Chip selected cat="sound">Voice</Chip>);
    expect(rootAttrs(on)).toContain('class="gn-chip"');
    expect(rootAttrs(on)).toContain('aria-pressed="true"');
    expect(rootAttrs(on)).toContain('data-cat="sound"');
    expect(on).toContain('✓');
    const off = html(<Chip selected={false}>Voice</Chip>);
    expect(rootAttrs(off)).toContain('aria-pressed="false"');
    expect(off).not.toContain('✓');
  });
  it('plain chip (no selection) has no aria-pressed and no mark', () => {
    const m = html(<Chip>Tag</Chip>);
    expect(rootAttrs(m)).not.toContain('aria-pressed');
    expect(m).not.toContain('data-kind');
  });
  it('suggested: data-state~=suggested, "+" and the word; selected wins', () => {
    const m = html(<Chip selected={false} suggested>Noir</Chip>);
    expect(rootAttrs(m)).toContain('data-state="suggested"');
    expect(m).toContain('>+<');
    expect(m).toContain('Suggested');
    const won = html(<Chip selected suggested>Noir</Chip>);
    expect(rootAttrs(won)).not.toContain('data-state');
    expect(won).not.toContain('Suggested');
  });
  it("ChipGroup mode 'any' → fieldset group, legend, 'Pick any' hint, aria-pressed per chip", () => {
    const m = html(
      <ChipGroup legend="Platforms" cat="publish" size="sm" defaultValue={['yt']}>
        <Chip value="yt">YouTube</Chip>
        <Chip value="tt">TikTok</Chip>
      </ChipGroup>,
    );
    const a = rootAttrs(m);
    expect(a).not.toContain('role="radiogroup"');
    expect(a).toContain('data-mode="any"');
    expect(a).toContain('data-cat="publish"');
    expect(a).toContain('data-size="sm"');
    expect(m).toMatch(/<legend id="[^"]+"[^>]*>Platforms<\/legend>/);
    expect(m).toContain('Pick any');
    expect(m).toMatch(/aria-pressed="true"[^>]*data-value="yt"/);
    expect(m).toMatch(/aria-pressed="false"[^>]*data-value="tt"/);
    // legend labels the group, hint describes it
    const lid = m.match(/<legend id="([^"]+)"/)![1];
    expect(a).toContain(`aria-labelledby="${lid}"`);
    expect(a).toMatch(/aria-describedby="[^"]+-hint"/);
  });
  it("ChipGroup mode 'one' → radiogroup, role=radio + aria-checked, 'Pick one'", () => {
    const m = html(
      <ChipGroup mode="one" legend="Format" value="reel">
        <Chip value="reel">Reel</Chip>
        <Chip value="film">Film</Chip>
      </ChipGroup>,
    );
    expect(rootAttrs(m)).toContain('role="radiogroup"');
    expect(m).toContain('Pick one');
    expect(m).toMatch(/role="radio" aria-checked="true"[^>]*data-value="reel"/);
    expect(m).toMatch(/role="radio" aria-checked="false"[^>]*data-value="film"/);
    expect(m).not.toContain('aria-pressed');
    expect(m).toContain('data-kind="radio"');
  });
  it('hint override and hidden legend', () => {
    const m = html(
      <ChipGroup legend="X" hint={false} legendHidden>
        <Chip value="a">A</Chip>
      </ChipGroup>,
    );
    expect(m).not.toContain('Pick any');
    expect(rootAttrs(m)).not.toContain('aria-describedby');
  });
});

describe('RemovableChip', () => {
  it('span gn-chip (not a control) + one focusable remove button with a name', () => {
    const m = html(<RemovableChip onRemove={() => {}}>Moodboard</RemovableChip>);
    expect(m.startsWith('<span class="gn-chip"')).toBe(true);
    expect(m).toMatch(/<button type="button" class="[^"]+" aria-label="Remove Moodboard" title="Remove Moodboard"/);
    expect(m.match(/<button/g)?.length).toBe(1);
  });
});

describe('Tabs', () => {
  const tabs = (v: string) =>
    html(
      <Tabs value={v} idBase="t">
        <TabList label="Views" size="md">
          <Tab value="projects">Projects</Tab>
          <Tab value="assets">All Assets</Tab>
        </TabList>
        <TabPanel value="projects">P</TabPanel>
        <TabPanel value="assets" keepMounted>A</TabPanel>
      </Tabs>,
    );
  it('APG roles, aria-selected, aria-controls/labelledby, one tab stop', () => {
    const m = tabs('projects');
    expect(m).toMatch(/role="tablist" aria-label="Views" aria-orientation="horizontal"/);
    expect(m).toMatch(/<button type="button" role="tab" id="t-tab-projects" aria-controls="t-panel-projects" aria-selected="true"[^>]*tabindex="0"[^>]*class="gn-tab"/);
    expect(m).toMatch(/id="t-tab-assets"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
    expect(m).toMatch(/role="tabpanel" id="t-panel-projects" aria-labelledby="t-tab-projects"/);
    expect(m).toMatch(/id="t-panel-assets"[^>]*hidden=""/);
  });
  it('unmounted inactive panel by default', () => {
    const m = tabs('assets');
    expect(m).not.toContain('id="t-panel-projects"');
    expect(m).toMatch(/id="t-panel-assets"/);
  });
});
