/**
 * Create/Edit Project draft (components/dashboard/create, H1-B extraction): the pure parts that decide what is stored.
 * Covers the W2 designer proofs as unit tests — multi-select formats/frames, legacy records, ghost suggestions,
 * "Start empty" exclusivity, radio clear-on-reclick, pending tag kept on save — and the no-orphan row balancer.
 */
import { describe, expect, it } from 'vitest';
import {
  EMPTY_DRAFT, draftFromProject, draftReducer, draftSnapshot, projectDataFromDraft, suggestedAspectsOf, type ProjectDraft,
} from '../../../../components/dashboard/create/useProjectDraft';
import { formatChips, formatsOf, aspectsOf } from '../../../../components/dashboard/create/projectFields';
import { balancedRows } from '../../../../components/dashboard/create/ChipGroup';

const ctx = { defaultName: 'Untitled Project 2', creator: 'local', hardware: 'MacIntel · 8 cores' };

function apply(draft: ProjectDraft, ...actions: Parameters<typeof draftReducer>[1][]) {
  return actions.reduce(draftReducer, draft);
}

describe('create draft → stored record', () => {
  it('keeps every chosen format and frame in click order; the first is the main type/aspect', () => {
    const draft = apply(EMPTY_DRAFT,
      { type: 'toggle', field: 'formats', value: 'comic' },
      { type: 'toggle', field: 'formats', value: 'storyboard' },
      { type: 'toggle', field: 'aspects', value: '4:3' },
      { type: 'toggle', field: 'aspects', value: '1:1' },
      { type: 'toggle', field: 'aspects', value: 'A4' },
    );
    const data = projectDataFromDraft(draft, ctx);
    expect(data.formats).toEqual(['comic', 'storyboard']);
    expect(data.aspectRatios).toEqual(['4:3', '1:1', 'A4']);
    expect(data.type).toBe('comic');
    expect(data.aspectRatio).toBe('4:3');
    expect(data.name).toBe('Untitled Project 2');
  });

  it('a format never sets a frame; with no frame the first suggestion becomes aspectRatio', () => {
    const draft = apply(EMPTY_DRAFT, { type: 'toggle', field: 'formats', value: 'comic' }, { type: 'toggle', field: 'formats', value: 'storyboard' });
    expect(draft.aspects).toEqual([]);
    expect(suggestedAspectsOf(draft.formats, draft.aspects)).toEqual(['4:3', '16:9']);
    const data = projectDataFromDraft(draft, ctx);
    expect(data.aspectRatios).toEqual([]);
    expect(data.aspectRatio).toBe('4:3');
  });

  it('“Start empty” stands alone and sources are stored as source: tags with a pending typed tag', () => {
    let draft = apply(EMPTY_DRAFT, { type: 'source', value: 'import' }, { type: 'source', value: 'draw' });
    expect(draft.sources).toEqual(['import', 'draw']);
    draft = draftReducer(draft, { type: 'source', value: 'empty' });
    expect(draft.sources).toEqual(['empty']);
    draft = apply(draft, { type: 'source', value: 'draw' }, { type: 'text', field: 'tagDraft', value: ' normandy ' });
    expect(draft.sources).toEqual(['draw']);
    expect(projectDataFromDraft(draft, ctx).tags).toEqual(['normandy', 'source:draw']);
  });

  it('radio groups clear on re-click and length joins runtime · pages', () => {
    let draft = apply(EMPTY_DRAFT, { type: 'pick', field: 'runtime', value: '60s' }, { type: 'pick', field: 'pages', value: '8 pages' });
    expect(projectDataFromDraft(draft, ctx).length).toBe('60s · 8 pages');
    draft = draftReducer(draft, { type: 'pick', field: 'runtime', value: '60s' });
    expect(draft.runtime).toBe('');
  });

  it('commitTag ignores duplicates, internal and source: tags', () => {
    let draft = apply(EMPTY_DRAFT, { type: 'text', field: 'tagDraft', value: 'ww2' }, { type: 'commitTag' });
    expect(draft.tags).toEqual(['ww2']);
    expect(draft.tagDraft).toBe('');
    draft = apply(draft, { type: 'text', field: 'tagDraft', value: 'ww2' }, { type: 'commitTag' });
    expect(draft.tags).toEqual(['ww2']);
    draft = apply(draft, { type: 'text', field: 'tagDraft', value: 'source:x' }, { type: 'commitTag' });
    expect(draft.tags).toEqual(['ww2']);
  });

  it('a typing action that changes nothing returns the same state (no re-render)', () => {
    const draft = draftReducer(EMPTY_DRAFT, { type: 'text', field: 'name', value: '' });
    expect(draft).toBe(EMPTY_DRAFT);
  });
});

describe('edit reopen', () => {
  it('round-trips a multi-select record and keeps the creator', () => {
    const stored = {
      id: 'p1', name: 'Normandy', description: 'A courier crosses the line.', tags: ['normandy', 'source:import', 'source:draw'],
      length: '60s · 8 pages', style: 'Noir, Ligne claire', genre: 'War', formats: ['comic', 'storyboard'],
      aspectRatios: ['4:3', '1:1', 'A4'], type: 'comic', aspectRatio: '4:3', platforms: ['instagram'], createdBy: 'ana', createdOn: 'Mac',
    };
    const draft = draftFromProject(stored);
    expect(draft.formats).toEqual(['comic', 'storyboard']);
    expect(draft.aspects).toEqual(['4:3', '1:1', 'A4']);
    expect(draft.runtime).toBe('60s');
    expect(draft.pages).toBe('8 pages');
    expect(draft.styles).toEqual(['Noir']);
    expect(draft.drawingStyles).toEqual(['Ligne claire']);
    expect(draft.sources).toEqual(['import', 'draw']);
    expect(draft.tags).toEqual(['normandy']);
    expect(draft.openSections).toEqual(['sources', 'direction', 'distribution', 'tags']);
    const data = projectDataFromDraft(draft, { ...ctx, existing: stored });
    expect(data).toMatchObject({
      name: 'Normandy', formats: stored.formats, aspectRatios: stored.aspectRatios, type: 'comic', aspectRatio: '4:3',
      length: '60s · 8 pages', tags: ['normandy', 'source:import', 'source:draw'], createdBy: 'ana', createdOn: 'Mac',
    });
  });

  it('a legacy storyboard + 9:16 keeps type storyboard (exact type match before formatIdOf)', () => {
    const legacy = { id: 'p2', name: 'Old', tags: [], type: 'storyboard', aspectRatio: '9:16' };
    expect(formatsOf(legacy)).toEqual(['storyboard']);
    expect(aspectsOf(legacy)).toEqual(['9:16']);
    const data = projectDataFromDraft(draftFromProject(legacy), { ...ctx, existing: legacy });
    expect(data.type).toBe('storyboard');
    expect(data.formats).toEqual(['storyboard']);
    expect(data.aspectRatio).toBe('9:16');
  });

  it('an empty name on edit keeps the stored name; the dirty snapshot ignores open sections', () => {
    const draft = draftFromProject({ id: 'p3', name: 'Keep me', tags: [] });
    const cleared = draftReducer(draft, { type: 'text', field: 'name', value: '   ' });
    expect(projectDataFromDraft(cleared, { ...ctx, existing: { name: 'Keep me' } }).name).toBe('Keep me');
    expect(draftSnapshot(draftReducer(draft, { type: 'toggle', field: 'openSections', value: 'models' }))).toBe(draftSnapshot(draft));
  });
});

describe('card chips + chip rows', () => {
  it('formatChips lists formats then frames for multi-select records', () => {
    const chips = formatChips({ formats: ['comic', 'storyboard'], aspectRatios: ['4:3'], tags: ['source:draw'] }, []);
    expect(chips.map((chip) => chip.label)).toEqual(['Comic', 'Storyboard', '4:3', 'Draw']);
  });

  it('balancedRows never leaves a single chip on a wrapped last row', () => {
    for (let n = 2; n <= 12; n += 1) {
      for (let fit = 2; fit <= 10; fit += 1) {
        const rows = balancedRows(n, fit);
        expect(rows.reduce((a, b) => a + b, 0)).toBe(n);
        expect(Math.max(...rows)).toBeLessThanOrEqual(fit);
        // A 1-chip last row is only allowed when it cannot be avoided (odd count, 2 per line).
        if (rows.length > 1 && !(fit === 2 && n % 2 === 1)) expect(Math.min(...rows)).toBeGreaterThanOrEqual(2);
        expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1);
      }
    }
    expect(balancedRows(8, 7)).toEqual([4, 4]);
    expect(balancedRows(7, 3)).toEqual([3, 2, 2]);
    expect(balancedRows(8, 8)).toEqual([8]);
  });
});
