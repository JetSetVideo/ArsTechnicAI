import { describe, expect, it } from 'vitest';
import type { PlacedAsset } from '@/lib/pipeline/canvasPictures';
import {
  detectClientPlatform,
  formatDisplayPath,
  groupAssetsByProjectAndPath,
  isDefaultProjectsRoot,
  isGlobalOsPath,
  isMobilePlatform,
  normalizePathInput,
  parentPathOf,
  parseBreadcrumbs,
  projectMatchesPath,
} from '@/lib/workspace/globalPath';

function makeAsset(overrides: Partial<PlacedAsset>): PlacedAsset {
  return {
    id: overrides.id ?? 'a1',
    name: overrides.name ?? 'shot.png',
    type: overrides.type ?? 'image',
    path: overrides.path ?? '/projects/film-one/generated/shot.png',
    createdAt: overrides.createdAt ?? 1000,
    modifiedAt: overrides.modifiedAt ?? 2000,
    placeLabel: overrides.placeLabel ?? 'Generated',
    placeDetail: overrides.placeDetail ?? 'Film One',
    metadata: overrides.metadata,
    ...overrides,
  };
}

describe('globalPath cross-platform utilities', () => {
  it('detects Windows, macOS, Linux, iOS, and Android clients', () => {
    expect(detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 0)).toBe('windows');
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe('mac');
    expect(detectClientPlatform('Mozilla/5.0 (X11; Ubuntu; Linux x86_64)', 'Linux x86_64', 0)).toBe('linux');
    expect(detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBe('ios');
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel', 5)).toBe('ios');
    expect(detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5)).toBe('android');

    expect(isMobilePlatform('ios')).toBe(true);
    expect(isMobilePlatform('android')).toBe(true);
    expect(isMobilePlatform('windows')).toBe(false);
    expect(isMobilePlatform('mac')).toBe(false);
    expect(isMobilePlatform('linux')).toBe(false);
  });

  it('normalizes Windows, UNC, macOS, Linux, tilde, local://, and virtual paths', () => {
    expect(normalizePathInput('')).toBe('/projects');
    expect(normalizePathInput('"C:\\Users\\Alice\\ArsTechnicAI\\projects\\"')).toBe('C:/Users/Alice/ArsTechnicAI/projects');
    expect(normalizePathInput('c:')).toBe('C:/');
    expect(normalizePathInput('\\\\nas-box\\Studio\\Films\\')).toBe('//nas-box/Studio/Films');
    expect(normalizePathInput('~/Studio/Projects/')).toBe('~/Studio/Projects');
    expect(normalizePathInput('~\\Studio\\Projects\\')).toBe('~/Studio/Projects');
    expect(normalizePathInput('/Users/macmax/Desktop/ArsTechnicAI/')).toBe('/Users/macmax/Desktop/ArsTechnicAI');
    expect(normalizePathInput('/home/dev/projects//demo/')).toBe('/home/dev/projects/demo');
    expect(normalizePathInput('projects/my-film/')).toBe('/projects/my-film');
    expect(normalizePathInput('local://ClientReel/Shot1/')).toBe('local://ClientReel/Shot1');
  });

  it('formats display paths with native separators', () => {
    expect(formatDisplayPath('C:/Users/Alice/Projects', 'windows')).toBe('C:\\Users\\Alice\\Projects\\');
    expect(formatDisplayPath('C:/', 'windows')).toBe('C:\\');
    expect(formatDisplayPath('//nas/studio/projects', 'windows')).toBe('\\\\nas\\studio\\projects\\');
    expect(formatDisplayPath('/Users/macmax/Projects', 'mac')).toBe('/Users/macmax/Projects/');
    expect(formatDisplayPath('/home/alice/projects', 'linux')).toBe('/home/alice/projects/');
    expect(formatDisplayPath('/projects/demo', 'ios')).toBe('/projects/demo/');
    expect(formatDisplayPath('~/Studio', 'windows', false)).toBe('~\\Studio');
    expect(formatDisplayPath('~/Studio', 'linux', false)).toBe('~/Studio');
  });

  it('builds breadcrumbs and parent paths across all OS styles', () => {
    expect(parseBreadcrumbs('C:/Users/Alice/Studio')).toEqual([
      { label: 'C:\\', path: 'C:/' },
      { label: 'Users', path: 'C:/Users' },
      { label: 'Alice', path: 'C:/Users/Alice' },
      { label: 'Studio', path: 'C:/Users/Alice/Studio' },
    ]);
    expect(parentPathOf('C:/Users/Alice')).toBe('C:/Users');
    expect(parentPathOf('C:/Users')).toBe('C:/');
    expect(parentPathOf('C:/')).toBeNull();

    expect(parseBreadcrumbs('//nas/share/projects')).toEqual([
      { label: '\\\\nas\\share', path: '//nas/share' },
      { label: 'projects', path: '//nas/share/projects' },
    ]);
    expect(parentPathOf('//nas/share/projects')).toBe('//nas/share');
    expect(parentPathOf('//nas/share')).toBeNull();

    expect(parseBreadcrumbs('/Users/macmax/Projects')).toEqual([
      { label: '/', path: '/' },
      { label: 'Users', path: '/Users' },
      { label: 'macmax', path: '/Users/macmax' },
      { label: 'Projects', path: '/Users/macmax/Projects' },
    ]);
    expect(parentPathOf('/Users/macmax')).toBe('/Users');
    expect(parentPathOf('/')).toBeNull();

    expect(parseBreadcrumbs('/projects/my-film')).toEqual([
      { label: 'projects', path: '/projects' },
      { label: 'my-film', path: '/projects/my-film' },
    ]);
    expect(parentPathOf('/projects/my-film')).toBe('/projects');
    expect(parentPathOf('/projects')).toBeNull();

    expect(isGlobalOsPath('/projects/my-film')).toBe(false);
    expect(isGlobalOsPath('C:/Projects')).toBe(true);
    expect(isGlobalOsPath('/Users/macmax/Projects')).toBe(true);
    expect(isGlobalOsPath('~/Projects')).toBe(true);
    expect(isDefaultProjectsRoot('/projects')).toBe(true);
    expect(isDefaultProjectsRoot('/Users/macmax/app', '/Users/macmax/app')).toBe(true);
  });

  it('matches projects against virtual, Windows, macOS, Linux, and discovered paths', () => {
    const p1 = { id: 'p1', name: 'Film One' };
    const p2 = { id: 'p2', name: 'Win Reel', globalPath: 'D:\\Studio\\ClientA' };
    const p3 = { id: 'p3', name: 'Mac Cut', globalPath: '/Volumes/SSD/Studio' };

    expect(projectMatchesPath(p1, '/projects')).toBe(true);
    expect(projectMatchesPath(p2, '/projects')).toBe(false);
    expect(projectMatchesPath(p1, '/projects/film-one')).toBe(true);
    expect(projectMatchesPath(p1, '/projects/other')).toBe(false);

    // Case-insensitive Windows path matching
    expect(projectMatchesPath(p2, 'd:/studio')).toBe(true);
    expect(projectMatchesPath(p2, 'D:\\Studio\\ClientA')).toBe(true);
    expect(projectMatchesPath(p2, 'C:\\Studio')).toBe(false);

    // POSIX path matching
    expect(projectMatchesPath(p3, '/Volumes/SSD')).toBe(true);
    expect(projectMatchesPath(p3, '/Volumes/Other')).toBe(false);

    // Discovered disk id match
    expect(projectMatchesPath(p1, '/mnt/drive/projects', { discoveredIds: new Set(['p1']) })).toBe(true);
  });

  it('organizes assets by their respective projects and paths', () => {
    const projects = [
      { id: 'proj-1', name: 'Film One' },
      { id: 'proj-2', name: 'Ad Spot', globalPath: 'D:\\Work\\AdSpot' },
    ];
    const assets: PlacedAsset[] = [
      makeAsset({
        id: 'a1',
        name: 'hero.png',
        path: '/projects/film-one/generated/hero.png',
        modifiedAt: 5000,
        placeLabel: 'Generated',
        placeDetail: 'Film One',
      }),
      makeAsset({
        id: 'a2',
        name: 'board.png',
        path: 'canvas://proj-1/node-7',
        modifiedAt: 4000,
        placeLabel: 'Canvas',
        placeDetail: 'Film One',
        metadata: { projectIds: ['proj-1'] },
      }),
      makeAsset({
        id: 'a3',
        name: 'spot.webp',
        path: '/projects/ad-spot/exports/spot.webp',
        modifiedAt: 6000,
        placeLabel: 'Exports',
        placeDetail: 'Ad Spot',
      }),
      makeAsset({
        id: 'a4',
        name: 'raw.jpg',
        path: '/imports/raw.jpg',
        modifiedAt: 3000,
        placeLabel: 'Imports',
        placeDetail: '',
      }),
      makeAsset({
        id: 'a5',
        name: 'orphan.webp',
        path: '/unassigned/old-proj/node-1',
        modifiedAt: 7000,
        placeLabel: 'No project',
        placeDetail: 'Not on a current project',
      }),
    ];

    const groups = groupAssetsByProjectAndPath(assets, projects, { os: 'windows' });

    // Order: projects (newest first), then workspace folders, then unassigned last
    expect(groups.map((g) => g.title)).toEqual(['Ad Spot', 'Film One', 'Imports', 'No Project']);
    expect(groups[0].displayPath).toBe('D:\\Work\\AdSpot\\');
    expect(groups[1].subpaths.map((s) => s.label)).toEqual(['Canvas', 'Generated']);
    expect(groups[1].assets).toHaveLength(2);
    expect(groups[2].canonicalPath).toBe('/imports');
    expect(groups[3].kind).toBe('unassigned');
  });
});
