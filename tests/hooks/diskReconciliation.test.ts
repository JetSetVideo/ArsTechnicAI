import { describe, expect, it } from 'vitest';
import {
  cleanProjectId,
  createSessionGuard,
  decideAdoption,
  makeOwnerRecord,
  ownerOf,
  ownerSidecarName,
  parseOwnerRecord,
  pictureOfSidecar,
  planAdoption,
  type AdoptionContext,
} from '@/lib/storage/reconcileRules';
import { isGeneratedName } from '@/lib/storage/generatedFiles';

// S07 / frontend-1: the five machine-global files that leaked into every new project.
const LEGACY = [
  'gen_a-computer-with-its-brand-from_2026-03-20T02-47-18.png',
  'gen_detailed-character-portrait-po_2026-07-01T12-45-12.png',
  'gen_detailed-character-portrait-po_2026-07-01T12-45-13.png',
  'gen_test-for-robot-blue-cinematic-_2026-06-30T16-18-08.png',
  'gen_une-jolie-femme-avec-un-smartp_2026-03-24T15-28-16.png',
];

const ctx = (over: Partial<AdoptionContext> = {}): AdoptionContext => ({
  projectId: 'proj-new',
  projectGeneratedPath: '/projects/new-book/generated',
  libraryPath: '/library',
  listedNames: new Set(),
  ...over,
});

describe('adoption rule (decideAdoption)', () => {
  it('a fresh project adopts none of the legacy (owner-less) files: they go to Library', () => {
    const plan = planAdoption(LEGACY.map((filename) => ({ filename, ownerProjectId: null })), ctx());
    expect(plan.filter((p) => p.decision.action === 'adopt')).toHaveLength(0);
    expect(plan.every((p) => p.decision.action === 'library' && p.decision.folder === '/library')).toBe(true);
  });

  it('adopts a file into the open project only when that project owns it', () => {
    expect(decideAdoption({ filename: 'gen_mine.png', ownerProjectId: 'proj-new' }, ctx())).toEqual({
      action: 'adopt',
      folder: '/projects/new-book/generated',
    });
  });

  it("never lists another project's file (not in this project, not in Library)", () => {
    expect(decideAdoption({ filename: 'gen_theirs.png', ownerProjectId: 'proj-old' }, ctx())).toEqual({
      action: 'skip',
      reason: 'other-project',
    });
  });

  it('with no open project, owned files are skipped and legacy files still go to Library', () => {
    const c = ctx({ projectId: null });
    expect(decideAdoption({ filename: 'a.png', ownerProjectId: 'proj-new' }, c).action).toBe('skip');
    expect(decideAdoption({ filename: 'b.png' }, c).action).toBe('library');
  });

  it('a project that already lists a legacy file keeps it: already-listed is a no-op, never a move', () => {
    const c = ctx({ projectId: 'proj-old', listedNames: new Set([LEGACY[0]!]) });
    expect(decideAdoption({ filename: LEGACY[0]!, ownerProjectId: null }, c)).toEqual({
      action: 'skip',
      reason: 'already-listed',
    });
  });

  it('is idempotent: a second pass over the same scan adds nothing', () => {
    const scan = [...LEGACY.map((filename) => ({ filename })), { filename: 'gen_mine.png', ownerProjectId: 'proj-new' }];
    const first = planAdoption(scan, ctx());
    const listed = new Set(first.filter((p) => p.decision.action !== 'skip').map((p) => p.filename));
    expect(listed.size).toBe(6);
    const second = planAdoption(scan, ctx({ listedNames: listed }));
    expect(second.every((p) => p.decision.action === 'skip')).toBe(true);
  });

  it('a duplicate name inside one scan is listed once', () => {
    const plan = planAdoption([{ filename: 'x.png' }, { filename: 'x.png' }], ctx());
    expect(plan.map((p) => p.decision.action)).toEqual(['library', 'skip']);
  });
});

describe('ownership record (sidecar)', () => {
  it('round-trips through its sidecar name and JSON', () => {
    const name = 'gen_cover_2026-11-26T10-00-00.png';
    expect(ownerSidecarName(name)).toBe('.gen_cover_2026-11-26T10-00-00.png.owner.json');
    expect(pictureOfSidecar(ownerSidecarName(name))).toBe(name);
    const rec = parseOwnerRecord(JSON.stringify(makeOwnerRecord('proj-683006db', 42)));
    expect(rec).toEqual({ version: 1, projectId: 'proj-683006db', createdAt: 42 });
  });

  it('the sidecar is invisible to device sync and integrity (not a generated media name)', () => {
    expect(isGeneratedName(ownerSidecarName('gen_a.png'))).toBe(false);
    expect(isGeneratedName('gen_a.png')).toBe(true);
  });

  it('rejects unreadable or unsafe owners', () => {
    expect(parseOwnerRecord('{not json')).toBeNull();
    expect(parseOwnerRecord(JSON.stringify({ projectId: '' }))).toBeNull();
    expect(cleanProjectId('../etc')).toBeNull();
    expect(cleanProjectId('a/b')).toBeNull();
    expect(cleanProjectId('x'.repeat(201))).toBeNull();
    expect(cleanProjectId(' proj-1 ')).toBe('proj-1');
    expect(cleanProjectId('ckq1x2y3z0000abcd')).toBe('ckq1x2y3z0000abcd');
  });

  it('owner: sidecar wins, then generations.json projectId, else null (legacy)', () => {
    expect(ownerOf(makeOwnerRecord('a'), { projectId: 'b' })).toBe('a');
    expect(ownerOf(null, { projectId: 'b' })).toBe('b');
    expect(ownerOf(null, {})).toBeNull();
    expect(ownerOf(undefined, undefined)).toBeNull();
  });
});

describe('once-per-session guard', () => {
  const memoryStorage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it('claims a key once; remounts (same storage, new guard) do not run it again', () => {
    const storage = memoryStorage();
    const g1 = createSessionGuard(storage, 'ars:disk-reconciled');
    expect(g1.done('workspace')).toBe(false);
    expect(g1.claim('workspace')).toBe(true);
    expect(g1.claim('workspace')).toBe(false);
    const g2 = createSessionGuard(storage, 'ars:disk-reconciled'); // module re-evaluated, same tab
    expect(g2.done('workspace')).toBe(true);
    expect(g2.claim('workspace')).toBe(false);
  });

  it('each project gets its own pass; done() never claims', () => {
    const g = createSessionGuard(memoryStorage(), 'p');
    expect(g.done('project:a')).toBe(false);
    expect(g.done('project:a')).toBe(false);
    expect(g.claim('project:a')).toBe(true);
    expect(g.claim('project:b')).toBe(true);
    expect(g.claim('project:a')).toBe(false);
  });

  it('works without storage (in-memory) and with throwing storage', () => {
    const g = createSessionGuard(null, 'p');
    expect(g.claim('k')).toBe(true);
    expect(g.claim('k')).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    const h = createSessionGuard(broken, 'p');
    expect(h.claim('k')).toBe(true);
    expect(h.claim('k')).toBe(false);
  });
});
