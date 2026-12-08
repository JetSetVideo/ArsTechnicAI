/**
 * Blind Test Suite A — promoted under dual agreement.
 *
 * Source: docs/swarm/fn-refine/blind-proposals/suite-a.proposed.test.ts (Agent 07)
 * Dual agreement: docs/swarm/fn-refine/09-dual-agreement.md — Agents 09+10 AGREE on 45 BA-* IDs,
 * with BA-12 later promoted after Steward adjudication accepted Validator A's contract reading.
 * Suite A now has explicit dual agreement for all 48 BA-* cases; see `09-dual-agreement.md`.
 */

import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { CanvasItem } from '@/types';
import type { AssetLayer } from '@/types/pipeline';

import {
  UnsafePathError,
  isSafeAssetKey,
  isSafeId,
  resolveInside,
} from '@/lib/security/safePath';
import {
  ExpandPathError,
  SOURCE_EXTS,
  assertReadableImagePath,
  cleanSubfolder,
  cleanUserPath,
  isSourceImage,
  isSystemPath,
} from '@/lib/expand/paths';
import {
  OWNER_SIDECAR_VERSION,
  cleanProjectId,
  createSessionGuard,
  decideAdoption,
  makeOwnerRecord,
  ownerOf,
  ownerSidecarName,
  parseOwnerRecord,
  pictureOfSidecar,
  planAdoption,
  projectsToAdopt,
} from '@/lib/storage/reconcileRules';
import {
  SYNC_FORMAT,
  assetRefsOf,
  bundleDigestInput,
  canonicalJson,
  isStoredState,
} from '@/lib/sync/bundle';
import {
  DEFAULT_SIZE_ID,
  MAX_SCALE,
  MAX_SIDE,
  MIN_SCALE,
  MIN_SIDE,
  SIZE_PRESETS,
  autoImageSize,
  baseScale,
  coverage,
  fitPlacement,
  fitScale,
  makeOutputMatcher,
  modelFrame,
  nativePlacement,
  normalizePlacement,
  outputExtension,
  placementFromRect,
  placementRect,
  ratioLabel,
  renderName,
  resolveCanvas,
  sanitizeStem,
  sizePreset,
  snapPlacement,
  uniqueName,
  visiblePart,
} from '@/lib/expand/geometry';
import {
  alignmentHelps,
  channelStats,
  colourTransfer,
  findAlignment,
  fitError,
} from '@/lib/expand/align';
import {
  CANVAS_ZOOM_MAX,
  CANVAS_ZOOM_MIN,
  DOUBLE_CLICK_MS_DEFAULT,
  DOUBLE_CLICK_MS_MAX,
  DOUBLE_CLICK_MS_MIN,
  WHEEL_ZOOM_STEP_MAX,
  centerOnRect,
  clampDoubleClickMs,
  clampZoom,
  fitRect,
  interpolateViewport,
  isDoubleClick,
  isPinchWheel,
  panByScroll,
  pinchViewport,
  unionRects,
  wheelDeltaPixels,
  wheelIntent,
  wheelZoomFactor,
  zoomAround,
  zoomDeltaScale,
} from '@/lib/canvas/gestures';
import {
  DEFAULT_FREE_SCRIPT_H,
  DEFAULT_NODE_H,
  DEFAULT_NODE_W,
  MAX_NODE_H,
  MAX_NODE_W,
  computeOptimalNodeSize,
  computeResizedRect,
  minNodeSize,
  nodeSize,
} from '@/lib/pipeline/nodeSizing';
import {
  CLUSTER_GAP_MIN_X,
  CLUSTER_GAP_MIN_Y,
  CLUSTER_PAD_BOTTOM,
  CLUSTER_PAD_TOP,
  CLUSTER_PAD_X,
  clusterColumns,
  findClusterOrigin,
  minClusterSize,
  packCluster,
  placeCluster,
  plateAround,
  resizeClusterFrame,
} from '@/lib/pipeline/clusterLayout';
import {
  deserializeCanvasItem,
  serializeCanvasGraph,
  serializeCanvasItem,
} from '@/lib/canvas/serialization';
import {
  countScriptMetrics,
  countWords,
  estimateTargetWords,
  expandScriptReferences,
  extractReferencedScriptIds,
  makeScriptTagToken,
  parseScriptSegments,
  removeScriptTag,
  serializeScriptSegments,
  summarizeScriptSnippet,
  syncScriptTagsWithParents,
} from '@/lib/pipeline/scriptComposition';
import {
  buildLayerTree,
  descendantIds,
  duplicateLayers,
  flattenVisibleRows,
  groupLayers,
  moveLayers,
  nudgeTarget,
  outdentTarget,
  removeLayers,
  rowDropTarget,
  ungroup,
} from '@/lib/pipeline/layerTree';
import {
  detectClientPlatform,
  isDefaultProjectsRoot,
  isGlobalOsPath,
  isMobilePlatform,
  isWindowsPath,
  joinCanonicalPath,
  normalizePathInput,
  parentPathOf,
  parseBreadcrumbs,
  pathStartsWith,
  pathsEqual,
  preferredSeparator,
} from '@/lib/workspace/globalPath';
import { ancestorPaths, suggestionGroups } from '@/lib/search/fileSuggestions';

function makeLayer(
  overrides: Partial<AssetLayer> & { id: string; kind?: AssetLayer['kind'] },
): AssetLayer {
  return {
    id: overrides.id,
    name: overrides.name ?? overrides.id,
    kind: overrides.kind ?? 'image',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    opacity: overrides.opacity ?? 1,
    blendMode: overrides.blendMode ?? 'normal',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    w: overrides.w ?? 1,
    h: overrides.h ?? 1,
    parentId: overrides.parentId,
    collapsed: overrides.collapsed,
    createdAt: overrides.createdAt ?? 1000,
    updatedAt: overrides.updatedAt ?? 1000,
  };
}

function makeTexturedGray(
  w: number,
  h: number,
  offsetX = 0,
  offsetY = 0,
  brightnessBias = 0,
): { data: Float32Array; w: number; h: number } {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x + offsetX;
      const sy = y + offsetY;
      const val =
        128 +
        45 * Math.sin(sx * 0.45) * Math.cos(sy * 0.35) +
        25 * Math.cos((sx + sy) * 0.28) +
        15 * Math.sin(sx * 0.9 - sy * 0.6) +
        brightnessBias;
      data[y * w + x] = val;
    }
  }
  return { data, w, h };
}

// ============================================================================
// 1. Security Invariants — lib/security/safePath.ts
// ============================================================================
describe('Blind Suite A — lib/security/safePath', () => {
  it('[BA-01] isSafeId enforces 1..128 length bounds and leading alphanumeric character', () => {
    expect(isSafeId('a')).toBe(true);
    expect(isSafeId('0')).toBe(true);
    expect(isSafeId('A9_z-0')).toBe(true);
    expect(isSafeId('a'.repeat(128))).toBe(true);

    expect(isSafeId('')).toBe(false);
    expect(isSafeId('a'.repeat(129))).toBe(false);
    expect(isSafeId('-leading')).toBe(false);
    expect(isSafeId('_leading')).toBe(false);
  });

  it('[BA-02] isSafeId rejects traversal, separators, dots, whitespace, NUL bytes, and non-strings', () => {
    const invalid: unknown[] = [
      null,
      undefined,
      123,
      true,
      {},
      ['valid'],
      '..',
      '.',
      'a..b',
      'a.png',
      'a/b',
      'a\\b',
      'a b',
      'a\tb',
      'a\nb',
      'a\0b',
      'a\x1fb',
    ];
    for (const candidate of invalid) {
      expect(isSafeId(candidate)).toBe(false);
    }
  });

  it('[BA-03] resolveInside allows paths inside base and throws UnsafePathError on escapes, sibling prefix collisions, and NUL bytes', () => {
    const base = path.resolve('/tmp/ars-safe-base');
    expect(resolveInside(base)).toBe(base);
    expect(resolveInside(base, 'sub', 'file.png')).toBe(
      path.join(base, 'sub', 'file.png'),
    );

    const defaultErr = new UnsafePathError();
    expect(defaultErr).toBeInstanceOf(Error);
    expect(defaultErr.name).toBe('UnsafePathError');
    expect(defaultErr.message).toBe('Path escapes its base directory');

    const escapes: string[][] = [
      ['..'],
      ['..', 'etc', 'passwd'],
      ['sub', '..', '..', 'outside.png'],
      ['..', 'ars-safe-base-evil', 'secret.png'],
      ['/etc/passwd'],
      ['sub', 'bad\0file.png'],
    ];
    for (const parts of escapes) {
      expect(() => resolveInside(base, ...parts)).toThrow(UnsafePathError);
    }
  });

  it('[BA-04] resolveInside handles filesystem root base "/" without false rejections while blocking NUL injection', () => {
    expect(resolveInside('/')).toBe(path.resolve('/'));
    expect(resolveInside('/', 'var', 'tmp')).toBe(path.resolve('/var/tmp'));
    expect(() => resolveInside('/', 'var', 'bad\0name')).toThrow(
      UnsafePathError,
    );
  });

  it('[BA-05] isSafeAssetKey enforces 1..201 length, allowed chars, and strictly rejects ".." and separators', () => {
    expect(isSafeAssetKey('a')).toBe(true);
    expect(isSafeAssetKey('0_frame-1.png')).toBe(true);
    expect(isSafeAssetKey('a'.repeat(197) + '.png')).toBe(true); // 201 chars

    expect(isSafeAssetKey('')).toBe(false);
    expect(isSafeAssetKey('a'.repeat(202))).toBe(false);
    expect(isSafeAssetKey('.hidden.png')).toBe(false);
    expect(isSafeAssetKey('-dash.png')).toBe(false);
    expect(isSafeAssetKey('foo..bar.png')).toBe(false);
    expect(isSafeAssetKey('..')).toBe(false);
    expect(isSafeAssetKey('dir/file.png')).toBe(false);
    expect(isSafeAssetKey('dir\\file.png')).toBe(false);
    expect(isSafeAssetKey('has space.png')).toBe(false);
    expect(isSafeAssetKey('nul\0.png')).toBe(false);
    expect(isSafeAssetKey(null)).toBe(false);
    expect(isSafeAssetKey(42)).toBe(false);
  });
});

// ============================================================================
// 2. Security & Path Hygiene — lib/expand/paths.ts
// ============================================================================
describe('Blind Suite A — lib/expand/paths', () => {
  it('[BA-06] cleanUserPath decodes quotes, file:// URLs, and tilde while rejecting relative paths and NUL bytes with ExpandPathError(400)', () => {
    expect(cleanUserPath('  "/Users/alice/photo.png"  ')).toBe(
      '/Users/alice/photo.png',
    );
    expect(cleanUserPath("'/Users/alice/photo.png'")).toBe(
      '/Users/alice/photo.png',
    );
    expect(cleanUserPath('file:///Users/alice/my%20photo.png')).toBe(
      '/Users/alice/my photo.png',
    );
    expect(cleanUserPath('~')).toBe(path.normalize(os.homedir()));
    expect(cleanUserPath('~/Photos/shot.png')).toBe(
      path.normalize(path.join(os.homedir(), 'Photos', 'shot.png')),
    );

    for (const bad of ['', '   ', 'relative/path.png', './pic.png', '/Users/alice/bad\0.png']) {
      let caught: unknown;
      try {
        cleanUserPath(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ExpandPathError);
      expect((caught as ExpandPathError).status).toBe(400);
    }
  });

  it('[BA-07] isSystemPath blocks root and OS system directories case-insensitively without blocking user directories', () => {
    const blocked = [
      '/',
      '/etc',
      '/etc/passwd',
      '/ETC/hosts',
      '/var/log/system.log',
      '/usr/bin/env',
      '/System/Library/CoreServices',
      '/private/etc/hosts',
      '/private/var/db',
      '/Library/Preferences',
      '/Applications/Safari.app',
      'C:\\Windows\\System32\\cmd.exe',
      'c:\\program files\\app\\img.png',
      'C:\\System\\config',
    ];
    for (const p of blocked) {
      expect(isSystemPath(p)).toBe(true);
    }

    expect(isSystemPath('/Users/alice/Photos/shot.png')).toBe(false);
    expect(isSystemPath('/home/alice/art/frame.png')).toBe(false);
    expect(isSystemPath('/etcetera/art/frame.png')).toBe(false);
  });

  it('[BA-08] assertReadableImagePath allows supported source images in user folders and rejects system paths, relative paths, and unsupported extensions', () => {
    expect(SOURCE_EXTS.has('.png')).toBe(true);
    expect(isSourceImage('/Users/alice/Frame.JPEG')).toBe(true);
    expect(isSourceImage('/Users/alice/Frame.TIFF')).toBe(true);
    expect(isSourceImage('/Users/alice/notes.txt')).toBe(false);

    expect(assertReadableImagePath('/Users/alice/art/Frame.PNG')).toBe(
      '/Users/alice/art/Frame.PNG',
    );

    expect(() => assertReadableImagePath('relative/Frame.png')).toThrow(
      ExpandPathError,
    );
    expect(() => assertReadableImagePath('/etc/fake.png')).toThrow(
      ExpandPathError,
    );
    expect(() => assertReadableImagePath('/Users/alice/script.sh')).toThrow(
      ExpandPathError,
    );
  });

  it('[BA-09] cleanSubfolder neutralizes traversal, separators, leading dots, control chars, overlong inputs, and non-strings', () => {
    for (const emptyLike of ['', '   ', '...', '.', null, undefined, 123, {}]) {
      expect(cleanSubfolder(emptyLike)).toBe('expanded');
    }

    const hostile = [
      '../etc',
      '../../secret',
      'a/b\\c',
      '...hidden',
      'bad\0name:with*illegal?chars"<>|',
    ];
    for (const input of hostile) {
      const cleaned = cleanSubfolder(input);
      expect(cleaned.length).toBeGreaterThanOrEqual(1);
      expect(cleaned.length).toBeLessThanOrEqual(80);
      // Contract: single traversal-free *segment* (no separators / leading dots).
      // Separators become '_', so a '..' substring may remain (e.g. '../../secret' → '_.._secret').
      expect(cleaned.startsWith('.')).toBe(false);
      expect(cleaned).not.toMatch(/[\\/]/);
      expect(cleaned).not.toMatch(/[\x00-\x1f]/);
    }

    expect(cleanSubfolder('x'.repeat(120)).length).toBe(80);
  });
});

// ============================================================================
// 3. Security & Integrity Invariants — lib/storage/reconcileRules.ts
// ============================================================================
describe('Blind Suite A — lib/storage/reconcileRules', () => {
  it('[BA-10] cleanProjectId validates trimmed IDs up to 200 chars and rejects traversal, separators, and non-strings', () => {
    expect(cleanProjectId('  proj_1:a-b.c  ')).toBe('proj_1:a-b.c');
    expect(cleanProjectId('p'.repeat(200))).toBe('p'.repeat(200));

    const invalid: unknown[] = [
      '',
      '   ',
      'p'.repeat(201),
      '..',
      'proj..1',
      '../escape',
      'a/b',
      'a\\b',
      'has space',
      'nul\0byte',
      null,
      undefined,
      42,
      {},
    ];
    for (const val of invalid) {
      expect(cleanProjectId(val)).toBeNull();
    }
  });

  it('[BA-11] parseOwnerRecord never throws on malformed JSON or invalid records and applies safe defaults for version and createdAt', () => {
    for (const bad of [
      '{not-json',
      '',
      'null',
      '42',
      '"proj-1"',
      '[]',
      '{}',
      JSON.stringify({ projectId: '../escape' }),
      JSON.stringify({ projectId: '   ' }),
      JSON.stringify({ projectId: 123 }),
    ]) {
      expect(parseOwnerRecord(bad)).toBeNull();
    }

    const parsed = parseOwnerRecord(
      JSON.stringify({ projectId: '  proj-1  ', version: 'bad', createdAt: 'nope' }),
    );
    expect(parsed).toEqual({
      version: OWNER_SIDECAR_VERSION,
      projectId: 'proj-1',
      createdAt: 0,
    });

    const roundTrip = parseOwnerRecord(
      JSON.stringify(makeOwnerRecord('proj-2', 1700000000000)),
    );
    expect(roundTrip).toEqual({
      version: OWNER_SIDECAR_VERSION,
      projectId: 'proj-2',
      createdAt: 1700000000000,
    });
  });

  it('[BA-12] ownerSidecarName and pictureOfSidecar round-trip valid filenames and reject empty or malformed sidecar names', () => {
    expect(ownerSidecarName('shot_01.png')).toBe('.shot_01.png.owner.json');
    expect(pictureOfSidecar(ownerSidecarName('shot_01.png'))).toBe('shot_01.png');
    expect(pictureOfSidecar(ownerSidecarName('a'))).toBe('a');

    expect(pictureOfSidecar('.owner.json')).toBeNull();
    expect(pictureOfSidecar('..owner.json')).toBeNull();
    expect(pictureOfSidecar('shot_01.png.owner.json')).toBeNull();
    expect(pictureOfSidecar('shot_01.png')).toBeNull();
    expect(pictureOfSidecar('')).toBeNull();

    expect(
      ownerOf(makeOwnerRecord('sidecar-id', 1), { projectId: 'index-id' }),
    ).toBe('sidecar-id');
    expect(ownerOf(null, { projectId: 'index-id' })).toBe('index-id');
    expect(ownerOf(undefined, { projectId: '../bad' })).toBeNull();
  });

  it('[BA-13] decideAdoption and planAdoption enforce 4-step precedence, deduplicate batch filenames, and never mutate ctx.listedNames', () => {
    const listed = new Set<string>(['existing.png']);
    const ctx = {
      projectId: 'proj-A',
      projectGeneratedPath: '/projects/a/generated',
      libraryPath: '/library',
      listedNames: listed,
    };

    expect(
      decideAdoption({ filename: 'existing.png', ownerProjectId: 'proj-A' }, ctx),
    ).toEqual({ action: 'skip', reason: 'already-listed' });
    expect(
      decideAdoption({ filename: 'legacy.png', ownerProjectId: null }, ctx),
    ).toEqual({ action: 'library', folder: '/library' });
    expect(
      decideAdoption({ filename: 'mine.png', ownerProjectId: 'proj-A' }, ctx),
    ).toEqual({ action: 'adopt', folder: '/projects/a/generated' });
    expect(
      decideAdoption({ filename: 'other.png', ownerProjectId: 'proj-B' }, ctx),
    ).toEqual({ action: 'skip', reason: 'other-project' });
    expect(
      decideAdoption(
        { filename: 'owned.png', ownerProjectId: 'proj-A' },
        { ...ctx, projectId: null },
      ),
    ).toEqual({ action: 'skip', reason: 'other-project' });

    const plan = planAdoption(
      [
        { filename: 'dup.png', ownerProjectId: 'proj-A' },
        { filename: 'dup.png', ownerProjectId: 'proj-A' },
        { filename: 'legacy.png' },
        { filename: 'legacy.png' },
      ],
      ctx,
    );

    expect(plan).toEqual([
      { filename: 'dup.png', decision: { action: 'adopt', folder: '/projects/a/generated' } },
      { filename: 'dup.png', decision: { action: 'skip', reason: 'already-listed' } },
      { filename: 'legacy.png', decision: { action: 'library', folder: '/library' } },
      { filename: 'legacy.png', decision: { action: 'skip', reason: 'already-listed' } },
    ]);
    expect(Array.from(listed)).toEqual(['existing.png']);
  });

  it('[BA-14] createSessionGuard handles null and throwing storage gracefully while enforcing single-claim semantics', () => {
    const nullGuard = createSessionGuard(null, 'sync');
    expect(nullGuard.done('k1')).toBe(false);
    expect(nullGuard.done('k1')).toBe(false);
    expect(nullGuard.claim('k1')).toBe(true);
    expect(nullGuard.done('k1')).toBe(true);
    expect(nullGuard.claim('k1')).toBe(false);

    const hostileStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const hostileGuard = createSessionGuard(hostileStorage, 'sync');
    expect(hostileGuard.done('k2')).toBe(false);
    expect(hostileGuard.claim('k2')).toBe(true);
    expect(hostileGuard.done('k2')).toBe(true);
    expect(hostileGuard.claim('k2')).toBe(false);

    const backing = new Map<string, string>([['pfx:preexisting', '1']]);
    const mapGuard = createSessionGuard(
      {
        getItem: (k) => backing.get(k) ?? null,
        setItem: (k, v) => {
          backing.set(k, v);
        },
      },
      'pfx',
    );
    expect(mapGuard.done('preexisting')).toBe(true);
    expect(mapGuard.claim('fresh')).toBe(true);
    expect(backing.has('pfx:fresh')).toBe(true);
  });

  it('[BA-15] projectsToAdopt filters known, dismissed, blank, and duplicate IDs while preserving order and applying defaults', () => {
    const result = projectsToAdopt(['known'], ['dismissed'], [
      { id: '', name: 'Empty', modifiedAt: 10 },
      { id: '   ', name: 'Spaces', modifiedAt: 10 },
      { id: 'known', name: 'Known', modifiedAt: 10 },
      { id: 'dismissed', name: 'Dismissed', modifiedAt: 10 },
      { id: 'p1', name: '   ', modifiedAt: 0 },
      { id: 'p1', name: 'Duplicate First Wins', modifiedAt: 999 },
      { id: 'p2', name: 'Second', modifiedAt: Number.NaN },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      id: 'p1',
      name: 'Untitled Project',
      modifiedAt: 0,
    });
    expect(result[1]).toEqual({
      id: 'p2',
      name: 'Second',
      modifiedAt: 0,
    });
  });
});

// ============================================================================
// 4. Security & Determinism — lib/sync/bundle.ts
// ============================================================================
describe('Blind Suite A — lib/sync/bundle', () => {
  it('[BA-16] canonicalJson is invariant to nested key insertion order and normalizes undefined values', () => {
    const a = { z: 1, a: { d: 4, b: undefined, c: [1, undefined, { y: 2, x: 3 }] } };
    const b = { a: { c: [1, undefined, { x: 3, y: 2 }], d: 4 }, z: 1 };

    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(a)).toBe('{"a":{"c":[1,null,{"x":3,"y":2}],"d":4},"z":1}');
    expect(canonicalJson(undefined)).toBe('null');
  });

  it('[BA-17] bundleDigestInput ignores volatile stamps and non-content keys while reflecting real content changes', () => {
    expect(bundleDigestInput({})).toBe(
      canonicalJson({ canvas: null, pipeline: null, fileState: null }),
    );

    const base = {
      canvas: {
        viewport: { x: 0, y: 0, zoom: 1 },
        items: [{ id: 'i1' }],
        savedAt: 1000,
        projectId: 'p1',
        ephemeralUi: true,
      },
      pipeline: {
        nodes: [{ id: 'n1' }],
        edges: [],
        viewport: { x: 10, y: 20, zoom: 1 },
        collapsedStages: [],
        scenes: [],
        paramTemplates: [],
        savedAt: 1000,
        projectName: 'Draft A',
      },
      fileState: {
        projectAssets: [],
        savedAt: 1000,
        projectId: 'p1',
        projectName: 'Draft A',
      },
    };

    const restamped = {
      canvas: {
        ...base.canvas,
        savedAt: 999999,
        projectId: 'p2',
        ephemeralUi: false,
      },
      pipeline: {
        ...base.pipeline,
        savedAt: 999999,
        projectName: 'Draft B',
      },
      fileState: {
        ...base.fileState,
        savedAt: 999999,
        projectId: 'p2',
        projectName: 'Draft B',
      },
    };

    expect(bundleDigestInput(base)).toBe(bundleDigestInput(restamped));

    const mutated = {
      ...base,
      canvas: { ...base.canvas, items: [{ id: 'i2' }] },
    };
    expect(bundleDigestInput(mutated)).not.toBe(bundleDigestInput(base));
  });

  it('[BA-18] isStoredState validates StoredState envelope and rejects primitives, arrays, and wrong format or hash types', () => {
    expect(
      isStoredState({
        format: SYNC_FORMAT,
        hash: 'sha256-abc',
        bundle: {},
        pushedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toBe(true);

    const invalid: unknown[] = [
      null,
      undefined,
      SYNC_FORMAT,
      123,
      true,
      [],
      {},
      { format: 'other-format', hash: 'abc', bundle: {}, pushedAt: '' },
      { format: SYNC_FORMAT, hash: 123, bundle: {}, pushedAt: '' },
      { format: SYNC_FORMAT, bundle: {}, pushedAt: '' },
    ];
    for (const val of invalid) {
      expect(isStoredState(val)).toBe(false);
    }
  });

  it('[BA-19] assetRefsOf extracts deduplicated safe /generated/ refs, strips query/hash, and blocks traversal or sub-paths', () => {
    expect(assetRefsOf({})).toEqual([]);
    expect(assetRefsOf({ fileState: { projectAssets: 'not-an-array' } })).toEqual([]);

    const refs = assetRefsOf({
      fileState: {
        projectAssets: [
          [
            'k1',
            {
              id: 'a1',
              name: 'Hero',
              thumbnail: '/generated/hero_01.png?cache=1#frag',
              metadata: { prompt: 'sunset' },
            },
          ],
          {
            id: 'a1',
            name: 'Duplicate',
            path: '/generated/hero_02.png',
          },
          {
            id: 'a2',
            name: '',
            path: '/generated/frame_2.webp',
          },
          // Adversarial / invalid entries that must be ignored
          { id: 'bad1', path: '/generated/../etc/passwd' },
          { id: 'bad2', path: '/generated/foo..bar.png' },
          { id: 'bad3', path: '/generated/sub/nested.png' },
          { id: 'bad4', path: '/generated/.hidden.png' },
          { id: 'bad5', path: '/generated/has space.png' },
          { id: 'bad6', path: '/imports/not-generated.png' },
          { id: 123, path: '/generated/non-string-id.png' },
        ],
      },
    });

    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({
      assetId: 'a1',
      name: 'Hero',
      urlPath: '/generated/hero_01.png',
      metadata: { prompt: 'sunset' },
    });
    expect(refs[1]).toMatchObject({
      assetId: 'a2',
      name: 'frame_2.webp',
      urlPath: '/generated/frame_2.webp',
    });
  });
});

// ============================================================================
// 5. Geometric & Mathematical Invariants — lib/expand/geometry.ts
// ============================================================================
describe('Blind Suite A — lib/expand/geometry', () => {
  it('[BA-20] resolveCanvas bounds outputs to integers in [MIN_SIDE, MAX_SIDE] across preset groups and guards degenerate inputs', () => {
    expect(sizePreset('nonexistent-preset').id).toBe(DEFAULT_SIZE_ID);
    expect(sizePreset(null).id).toBe(DEFAULT_SIZE_ID);
    expect(sizePreset(42).id).toBe(DEFAULT_SIZE_ID);

    const ratioPreset = SIZE_PRESETS.find((p) => p.group === 'ratio');
    const pixelPreset = SIZE_PRESETS.find((p) => p.group === 'pixels');
    const scalePreset = SIZE_PRESETS.find((p) => p.group === 'scale');
    const customPreset = SIZE_PRESETS.find((p) => p.group === 'custom');

    const cases = [
      resolveCanvas({ w: 1000, h: 1000 }, ratioPreset?.id),
      resolveCanvas({ w: 0, h: -50 }, ratioPreset?.id),
      resolveCanvas({ w: Number.NaN, h: Number.POSITIVE_INFINITY }, ratioPreset?.id),
      resolveCanvas({ w: 100000, h: 100000 }, scalePreset?.id),
      resolveCanvas({ w: 10, h: 10 }, scalePreset?.id),
      resolveCanvas({ w: 500, h: 500 }, pixelPreset?.id),
      resolveCanvas({ w: 500, h: 500 }, customPreset?.id, { w: 1, h: 99999 }),
      resolveCanvas({ w: 500, h: 500 }, customPreset?.id, {
        w: Number.NaN,
        h: Number.NEGATIVE_INFINITY,
      }),
    ];

    for (const out of cases) {
      expect(Number.isInteger(out.w)).toBe(true);
      expect(Number.isInteger(out.h)).toBe(true);
      expect(out.w).toBeGreaterThanOrEqual(MIN_SIDE);
      expect(out.w).toBeLessThanOrEqual(MAX_SIDE);
      expect(out.h).toBeGreaterThanOrEqual(MIN_SIDE);
      expect(out.h).toBeLessThanOrEqual(MAX_SIDE);
    }

    if (customPreset) {
      expect(resolveCanvas({ w: 500, h: 500 }, customPreset.id, { w: 1, h: 99999 })).toEqual({
        w: MIN_SIDE,
        h: MAX_SIDE,
      });
      expect(
        resolveCanvas({ w: 500, h: 500 }, customPreset.id, {
          w: Number.NaN,
          h: Number.POSITIVE_INFINITY,
        }),
      ).toEqual({ w: 1920, h: 1080 });
    }
  });

  it('[BA-21] normalizePlacement clamps adversarial inputs and placementFromRect inverts placementRect without NaN on degenerate sizes', () => {
    expect(normalizePlacement(null)).toEqual({ x: 0.5, y: 0.5, scale: 1 });
    expect(normalizePlacement(undefined)).toEqual({ x: 0.5, y: 0.5, scale: 1 });
    expect(normalizePlacement('bad')).toEqual({ x: 0.5, y: 0.5, scale: 1 });
    expect(
      normalizePlacement({
        x: -10,
        y: 5,
        scale: 1000,
      }),
    ).toEqual({ x: 0, y: 1, scale: MAX_SCALE });
    expect(
      normalizePlacement({
        x: Number.NaN,
        y: Number.POSITIVE_INFINITY,
        scale: 0,
      }),
    ).toEqual({ x: 0.5, y: 0.5, scale: MIN_SCALE });

    const canvas = { w: 1920, h: 1080 };
    const src = { w: 800, h: 600 };
    const p = { x: 0.35, y: 0.65, scale: 1.25 };
    const rect = placementRect(canvas, src, p);
    expect(Number.isInteger(rect.x)).toBe(true);
    expect(Number.isInteger(rect.y)).toBe(true);
    expect(Number.isInteger(rect.w)).toBe(true);
    expect(Number.isInteger(rect.h)).toBe(true);
    expect(rect.w).toBeGreaterThanOrEqual(1);
    expect(rect.h).toBeGreaterThanOrEqual(1);

    const recovered = placementFromRect(canvas, src, rect);
    expect(recovered.x).toBeCloseTo(p.x, 2);
    expect(recovered.y).toBeCloseTo(p.y, 2);
    expect(recovered.scale).toBeCloseTo(p.scale, 1);

    const degenerate = placementFromRect(
      { w: 0, h: 0 },
      { w: 0, h: Number.NaN },
      { x: 0, y: 0, w: 0, h: 0 },
    );
    expect(Number.isFinite(degenerate.x)).toBe(true);
    expect(Number.isFinite(degenerate.y)).toBe(true);
    expect(Number.isFinite(degenerate.scale)).toBe(true);
  });

  it('[BA-22] baseScale, fitScale, fitPlacement, nativePlacement, and snapPlacement satisfy scaling and snapping invariants', () => {
    expect(baseScale({ w: 2000, h: 2000 }, { w: 500, h: 500 })).toBe(1);
    expect(baseScale({ w: 500, h: 500 }, { w: 2000, h: 1000 })).toBeCloseTo(0.25, 6);
    expect(fitScale({ w: 2000, h: 1000 }, { w: 500, h: 500 })).toBeCloseTo(2, 6);
    expect(fitScale({ w: 500, h: 500 }, { w: 2000, h: 1000 })).toBeCloseTo(0.25, 6);

    const fit = fitPlacement({ w: 2000, h: 1000 }, { w: 500, h: 500 });
    expect(fit.x).toBe(0.5);
    expect(fit.y).toBe(0.5);
    expect(fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
    expect(fit.scale).toBeLessThanOrEqual(MAX_SCALE);

    const nat = nativePlacement({ w: 500, h: 500 }, { w: 1000, h: 1000 });
    expect(nat.x).toBe(0.5);
    expect(nat.y).toBe(0.5);
    const natRect = placementRect({ w: 500, h: 500 }, { w: 1000, h: 1000 }, nat);
    expect(natRect.w).toBe(1000);
    expect(natRect.h).toBe(1000);

    const slightlyOff = { x: 0.504, y: 0.496, scale: 1 };
    const snapped = snapPlacement({ w: 1000, h: 1000 }, { w: 400, h: 400 }, slightlyOff, 10);
    expect(snapped.x).toBeCloseTo(0.5, 5);
    expect(snapped.y).toBeCloseTo(0.5, 5);
    expect(snapped.scale).toBe(1);

    const unsnapped = snapPlacement({ w: 1000, h: 1000 }, { w: 400, h: 400 }, slightlyOff, 0);
    expect(unsnapped.x).toBeCloseTo(slightlyOff.x, 5);
    expect(unsnapped.y).toBeCloseTo(slightlyOff.y, 5);
  });

  it('[BA-23] coverage and visiblePart accurately distinguish full coverage, partial overhang, edge-touching, and disjoint rects', () => {
    const canvas = { w: 1000, h: 500 };

    const full = coverage(canvas, { x: -50, y: -20, w: 1100, h: 540 });
    expect(full.covered).toBe(true);
    expect(full.newArea).toBe(0);
    expect(full.pads).toEqual({ top: -20, left: -50, right: -50, bottom: -20 });
    expect(visiblePart(canvas, { x: -50, y: -20, w: 1100, h: 540 })).toEqual({
      x: 0,
      y: 0,
      w: 1000,
      h: 500,
    });

    const touchingEdge = { x: 1000, y: 0, w: 200, h: 500 };
    expect(visiblePart(canvas, touchingEdge)).toBeNull();
    expect(coverage(canvas, touchingEdge).covered).toBe(false);
    expect(coverage(canvas, touchingEdge).newArea).toBe(1);

    const half = { x: 0, y: 0, w: 500, h: 500 };
    const halfCov = coverage(canvas, half);
    expect(halfCov.covered).toBe(false);
    expect(halfCov.newArea).toBeCloseTo(0.5, 6);
    expect(visiblePart(canvas, half)).toEqual({ x: 0, y: 0, w: 500, h: 500 });
  });

  it('[BA-24] modelFrame encloses canvas with centered non-negative offsets and autoImageSize respects tier thresholds', () => {
    const canvases = [
      { w: 64, h: 64 },
      { w: 1920, h: 1080 },
      { w: 500, h: 2000 },
      { w: 4000, h: 900 },
      { w: 8192, h: 8192 },
    ];
    for (const c of canvases) {
      const mf = modelFrame(c);
      expect(mf.frame.w).toBeGreaterThanOrEqual(c.w);
      expect(mf.frame.h).toBeGreaterThanOrEqual(c.h);
      expect(Number.isInteger(mf.frame.w)).toBe(true);
      expect(Number.isInteger(mf.frame.h)).toBe(true);
      expect(mf.offset.x).toBe(Math.floor((mf.frame.w - c.w) / 2));
      expect(mf.offset.y).toBe(Math.floor((mf.frame.h - c.h) / 2));
      expect(mf.offset.x).toBeGreaterThanOrEqual(0);
      expect(mf.offset.y).toBeGreaterThanOrEqual(0);
    }

    expect(autoImageSize({ w: 1100, h: 600 })).toBe('1K');
    expect(autoImageSize({ w: 1101, h: 600 })).toBe('2K');
    expect(autoImageSize({ w: 1000, h: 2200 })).toBe('2K');
    expect(autoImageSize({ w: 1000, h: 2201 })).toBe('4K');
  });

  it('[BA-25] ratioLabel formats clean integer and decimal filename-safe ratios and terminates safely on degenerate inputs', () => {
    expect(ratioLabel({ w: 1920, h: 1080 })).toBe('16x9');
    expect(ratioLabel({ w: 1000, h: 1000 })).toBe('1x1');
    expect(ratioLabel({ w: 1000, h: 373 })).toBe('2.68x1');
    expect(ratioLabel({ w: 373, h: 1000 })).toBe('1x2.68');

    const degenerate = [
      { w: 0, h: 0 },
      { w: -100, h: 200 },
      { w: 123.456, h: 78.9 },
      { w: Number.NaN, h: 100 },
      { w: Number.POSITIVE_INFINITY, h: Number.NEGATIVE_INFINITY },
    ];
    for (const d of degenerate) {
      const label = ratioLabel(d);
      expect(typeof label).toBe('string');
      expect(label).not.toContain(':');
    }
  });

  it('[BA-26] sanitizeStem, renderName, uniqueName, makeOutputMatcher, and outputExtension enforce filename safety and template contracts', () => {
    const cleanedStem = sanitizeStem('...a/b:c*d?e"f<g>h|i\0  j');
    expect(cleanedStem.startsWith('.')).toBe(false);
    expect(cleanedStem).not.toMatch(/[\\/:*?"<>|\x00-\x1f]/);
    expect(cleanedStem).not.toContain('  ');
    expect(sanitizeStem('...')).toBe('image');
    expect(sanitizeStem('   ')).toBe('image');
    expect(sanitizeStem('a'.repeat(300)).length).toBe(180);

    const rendered = renderName('{name}_{preset}_{model}_{ratio}_{unknown}_{n}', {
      name: 'shot',
      w: 1920,
      h: 1080,
      preset: 'ratio-16-9',
      model: 'models/banana-2',
    });
    expect(rendered).toBe('shot_16-9_banana-2_16x9_{unknown}_1');

    expect(uniqueName('shot', '.png', () => false)).toBe('shot.png');
    expect(
      uniqueName('shot', '.png', (f) => f === 'shot.png' || f === 'shot_2.png'),
    ).toBe('shot_3.png');
    expect(uniqueName('shot', 'png', () => true)).toMatch(/^shot_\d+\.png$/);

    const noNameMatcher = makeOutputMatcher('expanded_{w}x{h}');
    expect(noNameMatcher('expanded_1920x1080')).toBe(false);
    const tooShortMatcher = makeOutputMatcher('{name}_x');
    expect(tooShortMatcher('hero_x')).toBe(false);
    const validMatcher = makeOutputMatcher('{name}_expanded_{w}x{h}');
    expect(validMatcher('hero_expanded_1920x1080')).toBe(true);
    expect(validMatcher('hero_expanded_1920x1080_2')).toBe(true);
    expect(validMatcher('hero')).toBe(false);

    expect(outputExtension('webp', '.png')).toBe('webp');
    expect(outputExtension('same', '.JPEG')).toBe('jpg');
    expect(outputExtension('same', '.TIFF')).toBe('tif');
    expect(outputExtension('invalid-fmt', '.avif')).toBe('png');
  });
});

// ============================================================================
// 6. Numerical Alignment & Color Statistics — lib/expand/align.ts
// ============================================================================
describe('Blind Suite A — lib/expand/align', () => {
  it('[BA-27] fitError returns ~0 on exact/brightness-shifted matches and Infinity on out-of-bounds or invalid inputs', () => {
    const orig = makeTexturedGray(24, 24);
    const shiftedBrightness = makeTexturedGray(24, 24, 0, 0, 35);
    const rect = { x: 0, y: 0, w: 24, h: 24 };

    expect(fitError(orig, orig, rect, 1, 0, 0)).toBeLessThan(1e-5);
    expect(fitError(shiftedBrightness, orig, rect, 1, 0, 0)).toBeLessThan(1e-5);

    // Out of bounds (< 50% pixels inside model)
    expect(fitError(orig, orig, rect, 1, 1000, 1000)).toBe(Number.POSITIVE_INFINITY);
    // Degenerate / invalid inputs
    expect(fitError(orig, orig, rect, 1, 0, 0, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(fitError(orig, orig, rect, 1, 0, 0, -2)).toBe(Number.POSITIVE_INFINITY);
    expect(
      fitError(
        { data: new Float32Array(0), w: 0, h: 0 },
        orig,
        rect,
        1,
        0,
        0,
      ),
    ).toBe(Number.POSITIVE_INFINITY);
  });

  it('[BA-28] findAlignment and alignmentHelps recover identity vs shifted patches and enforce error/rounding invariants', () => {
    const identical = makeTexturedGray(28, 28);
    const idRect = { x: 0, y: 0, w: 28, h: 28 };
    const idAlign = findAlignment(identical, identical, idRect, {
      maxShift: 3,
      maxScale: 0.03,
    });
    expect(idAlign.error).toBeLessThanOrEqual(idAlign.identityError + 1e-9);
    expect(idAlign.error).toBeLessThan(1e-3);
    expect(Math.abs(idAlign.scale - 1)).toBeLessThanOrEqual(0.002);
    expect(Math.abs(idAlign.dx)).toBeLessThan(0.5);
    expect(Math.abs(idAlign.dy)).toBeLessThan(0.5);
    expect(alignmentHelps(idAlign)).toBe(false);

    // Build a 60x60 model whose patch around (16, 16) is shifted by 2px vs orig
    const model = makeTexturedGray(60, 60, -18, -14);
    const orig = makeTexturedGray(28, 28, 0, 0);
    const shiftedAlign = findAlignment(
      model,
      orig,
      { x: 16, y: 16, w: 28, h: 28 },
      { maxShift: 4, maxScale: 0.03 },
    );
    expect(shiftedAlign.error).toBeLessThanOrEqual(shiftedAlign.identityError);
    expect(Number(shiftedAlign.scale.toFixed(4))).toBe(shiftedAlign.scale);
    expect(alignmentHelps(shiftedAlign)).toBe(true);

    // Direct alignmentHelps threshold boundary checks
    expect(
      alignmentHelps({
        scale: 1,
        dx: 2,
        dy: 0,
        error: Number.POSITIVE_INFINITY,
        identityError: 100,
      }),
    ).toBe(false);
    expect(
      alignmentHelps({
        scale: 1,
        dx: 2,
        dy: 0,
        error: 90,
        identityError: 100,
      }),
    ).toBe(false);
    expect(
      alignmentHelps({
        scale: 1.001,
        dx: 0.4,
        dy: -0.4,
        error: 10,
        identityError: 100,
      }),
    ).toBe(false);
  });

  it('[BA-29] channelStats computes accurate RGB/RGBA statistics, ignores trailing partial pixels, and guards empty or invalid channels', () => {
    // Two RGB pixels: (10, 20, 30) and (30, 40, 50) plus 2 trailing junk bytes
    const rgbWithTail = new Uint8Array([10, 20, 30, 30, 40, 50, 255, 255]);
    const statsRgb = channelStats(rgbWithTail, 3);
    expect(statsRgb.mean).toEqual([20, 30, 40]);
    expect(statsRgb.std).toEqual([10, 10, 10]);

    // Two RGBA pixels with varying alpha that must not affect RGB stats
    const rgba = new Uint8Array([10, 20, 30, 0, 30, 40, 50, 255]);
    const statsRgba = channelStats(rgba, 4);
    expect(statsRgba.mean).toEqual([20, 30, 40]);
    expect(statsRgba.std).toEqual([10, 10, 10]);

    const emptyStats = channelStats(new Uint8Array(0), 3);
    expect(emptyStats).toEqual({ mean: [0, 0, 0], std: [0, 0, 0] });

    const invalidCh = channelStats(rgbWithTail, 0);
    expect(invalidCh).toEqual({ mean: [0, 0, 0], std: [0, 0, 0] });
  });

  it('[BA-30] colourTransfer clamps gains and offsets, defaults gain for flat channels, and gates needed on mean divergence <= 48', () => {
    const flatModel = { mean: [100, 100, 100], std: [0.5, 1, 20] };
    const extremeOrig = { mean: [120, 120, 120], std: [100, 100, 100] };
    const t = colourTransfer(flatModel, extremeOrig);
    expect(t.a[0]).toBe(1);
    expect(t.a[1]).toBe(1);
    expect(t.a[2]).toBe(1.25);
    for (let c = 0; c < 3; c++) {
      expect(t.a[c]).toBeGreaterThanOrEqual(0.8);
      expect(t.a[c]).toBeLessThanOrEqual(1.25);
      expect(t.b[c]).toBeGreaterThanOrEqual(-40);
      expect(t.b[c]).toBeLessThanOrEqual(40);
    }
    expect(t.needed).toBe(true);

    // Mean differs by > 48 => untrustworthy match => needed === false
    const tooFar = colourTransfer(
      { mean: [50, 100, 100], std: [20, 20, 20] },
      { mean: [100, 100, 100], std: [20, 20, 20] },
    );
    expect(tooFar.needed).toBe(false);

    // Identical stats => no transfer needed
    const same = colourTransfer(
      { mean: [100, 110, 120], std: [15, 20, 25] },
      { mean: [100, 110, 120], std: [15, 20, 25] },
    );
    expect(same.needed).toBe(false);
  });
});

// ============================================================================
// 7. Canvas Gesture & Viewport Math — lib/canvas/gestures.ts
// ============================================================================
describe('Blind Suite A — lib/canvas/gestures', () => {
  it('[BA-31] clampZoom, wheelZoomFactor, clampDoubleClickMs, wheelDeltaPixels, and zoomDeltaScale guard non-finite and boundary inputs', () => {
    expect(clampZoom(Number.NaN)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(Number.NEGATIVE_INFINITY)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(-1)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(99)).toBe(CANVAS_ZOOM_MAX);

    expect(wheelZoomFactor(0)).toBe(1);
    expect(wheelZoomFactor(Number.NaN)).toBe(1);
    expect(wheelZoomFactor(Number.POSITIVE_INFINITY)).toBe(1);
    expect(wheelZoomFactor(-10000)).toBeCloseTo(WHEEL_ZOOM_STEP_MAX, 6);
    expect(wheelZoomFactor(10000)).toBeCloseTo(1 / WHEEL_ZOOM_STEP_MAX, 6);

    expect(clampDoubleClickMs(undefined)).toBe(DOUBLE_CLICK_MS_DEFAULT);
    expect(clampDoubleClickMs('400')).toBe(DOUBLE_CLICK_MS_DEFAULT);
    expect(clampDoubleClickMs(Number.NaN)).toBe(DOUBLE_CLICK_MS_DEFAULT);
    expect(clampDoubleClickMs(10)).toBe(DOUBLE_CLICK_MS_MIN);
    expect(clampDoubleClickMs(5000)).toBe(DOUBLE_CLICK_MS_MAX);

    expect(wheelDeltaPixels({ deltaX: 2, deltaY: 3 })).toEqual({ dx: 2, dy: 3 });
    expect(wheelDeltaPixels({ deltaX: 2, deltaY: 3, deltaMode: 1 })).toEqual({
      dx: 32,
      dy: 48,
    });
    expect(wheelDeltaPixels({ deltaX: 1, deltaY: 2, deltaMode: 2 }, 600)).toEqual({
      dx: 600,
      dy: 1200,
    });

    expect(zoomDeltaScale('Mozilla/5.0 Chrome/124.0', 2)).toBe(2);
    expect(zoomDeltaScale('Mozilla/5.0 Chrome/124.0', 0)).toBe(1);
    expect(zoomDeltaScale('Mozilla/5.0 Chrome/124.0', Number.NaN)).toBe(1);
    expect(zoomDeltaScale('Mozilla/5.0 Safari/605.1', 2)).toBe(1);
  });

  it('[BA-32] zoomAround, panByScroll, and pinchViewport preserve screen-to-world anchor invariants without mutating inputs', () => {
    const start = { x: 120, y: -45, zoom: 1.2 };
    const anchorX = 430;
    const anchorY = 275;
    const zoomed = zoomAround(start, 2.0, anchorX, anchorY);
    expect(start).toEqual({ x: 120, y: -45, zoom: 1.2 });
    expect((anchorX - zoomed.x) / zoomed.zoom).toBeCloseTo(
      (anchorX - start.x) / start.zoom,
      6,
    );
    expect((anchorY - zoomed.y) / zoomed.zoom).toBeCloseTo(
      (anchorY - start.y) / start.zoom,
      6,
    );

    // Zero zoom preserves (x, y)
    const zeroZoom = zoomAround({ x: 30, y: 40, zoom: 0 }, 1.5, 100, 100);
    expect(zeroZoom.x).toBe(30);
    expect(zeroZoom.y).toBe(40);

    const panned = panByScroll(start, 15, -25);
    expect(panned).toEqual({ x: 105, y: -20, zoom: 1.2 });
    expect(start.x).toBe(120);

    const startMid = { x: 200, y: 150 };
    const nextMid = { x: 260, y: 190 };
    const pinched = pinchViewport(start, 100, startMid, 150, nextMid);
    const worldBeforeX = (startMid.x - start.x) / start.zoom;
    const worldBeforeY = (startMid.y - start.y) / start.zoom;
    const screenAfterX = worldBeforeX * pinched.zoom + pinched.x;
    const screenAfterY = worldBeforeY * pinched.zoom + pinched.y;
    expect(screenAfterX).toBeCloseTo(nextMid.x, 6);
    expect(screenAfterY).toBeCloseTo(nextMid.y, 6);

    expect(pinchViewport(start, 0, startMid, 150, nextMid)).toEqual(start);
    expect(pinchViewport(start, -10, startMid, 150, nextMid)).toEqual(start);
  });

  it('[BA-33] unionRects handles empty and 100k rects safely; centerOnRect and fitRect center and clamp cleanly', () => {
    expect(unionRects([])).toBeNull();
    expect(unionRects([{ x: 10, y: 20, w: 30, h: 40 }])).toEqual({
      x: 10,
      y: 20,
      w: 30,
      h: 40,
    });

    const huge = Array.from({ length: 100_000 }, (_, i) => ({
      x: i - 500,
      y: -i,
      w: 10,
      h: 20,
    }));
    const united = unionRects(huge);
    expect(united).toEqual({
      x: -500,
      y: -99_999,
      w: 100_009,
      h: 100_019,
    });

    const rect = { x: 100, y: 200, w: 400, h: 200 };
    const centered = centerOnRect({ x: 0, y: 0, zoom: 0 }, rect, { w: 800, h: 600 });
    expect(centered.zoom).toBe(1);
    expect((rect.x + rect.w / 2) * centered.zoom + centered.x).toBeCloseTo(400, 6);
    expect((rect.y + rect.h / 2) * centered.zoom + centered.y).toBeCloseTo(300, 6);

    // Extreme padding larger than viewport still yields finite clamped zoom
    const fitted = fitRect(rect, { w: 50, h: 50 }, 100);
    expect(fitted.zoom).toBe(CANVAS_ZOOM_MIN);
    expect((rect.x + rect.w / 2) * fitted.zoom + fitted.x).toBeCloseTo(25, 6);
    expect((rect.y + rect.h / 2) * fitted.zoom + fitted.y).toBeCloseTo(25, 6);
  });

  it('[BA-34] wheelIntent, isPinchWheel, and isDoubleClick enforce exact modifier, time-window, and Euclidean slop rules', () => {
    expect(isPinchWheel({ ctrlKey: true, metaKey: false })).toBe(true);
    expect(isPinchWheel({ ctrlKey: true, metaKey: true })).toBe(false);
    expect(isPinchWheel({ ctrlKey: false, metaKey: true })).toBe(false);

    const baseWheel = {
      ctrlKey: false,
      metaKey: false,
      deltaY: 10,
      overOverlay: false,
      innerScrollable: false,
      gestureActive: false,
      enabled: true,
      pageZoomed: false,
    };
    expect(wheelIntent(baseWheel)).toBe('canvas-pan');
    expect(wheelIntent({ ...baseWheel, innerScrollable: true })).toBe('native');
    expect(wheelIntent({ ...baseWheel, enabled: false })).toBe('block');
    expect(wheelIntent({ ...baseWheel, ctrlKey: true })).toBe('canvas-zoom');
    expect(
      wheelIntent({ ...baseWheel, ctrlKey: true, pageZoomed: true, deltaY: 1 }),
    ).toBe('native');
    expect(
      wheelIntent({ ...baseWheel, ctrlKey: true, pageZoomed: true, deltaY: -1 }),
    ).toBe('canvas-zoom');
    expect(wheelIntent({ ...baseWheel, metaKey: true, overOverlay: true })).toBe(
      'block',
    );

    const prev = { key: 'node-1', at: 1000, x: 50, y: 50 };
    expect(isDoubleClick(null, prev, 400)).toBe(false);
    expect(isDoubleClick(prev, { key: 'node-2', at: 1100, x: 50, y: 50 }, 400)).toBe(false);
    expect(isDoubleClick(prev, { key: 'node-1', at: 999, x: 50, y: 50 }, 400)).toBe(false);
    expect(isDoubleClick(prev, { key: 'node-1', at: 1400, x: 53, y: 54 }, 400)).toBe(true); // dist 5 <= 6
    expect(isDoubleClick(prev, { key: 'node-1', at: 1401, x: 50, y: 50 }, 400)).toBe(false);
    expect(isDoubleClick(prev, { key: 'node-1', at: 1100, x: 55, y: 55 }, 400)).toBe(false); // dist ~7.07 > 6
  });

  it('[BA-35] interpolateViewport clamps t, uses log-linear zoom, and guards NaN or non-positive zoom inputs', () => {
    const from = { x: 0, y: 100, zoom: 0.5 };
    const to = { x: 200, y: 300, zoom: 2.0 };

    const atNeg = interpolateViewport(from, to, -1);
    expect(atNeg.x).toBeCloseTo(from.x, 6);
    expect(atNeg.y).toBeCloseTo(from.y, 6);
    expect(atNeg.zoom).toBeCloseTo(from.zoom, 6);

    const atOver = interpolateViewport(from, to, 2);
    expect(atOver.x).toBeCloseTo(to.x, 6);
    expect(atOver.y).toBeCloseTo(to.y, 6);
    expect(atOver.zoom).toBeCloseTo(to.zoom, 6);

    const mid = interpolateViewport(from, to, 0.5);
    expect(mid.x).toBeCloseTo(100, 6);
    expect(mid.y).toBeCloseTo(200, 6);
    expect(mid.zoom).toBeCloseTo(1.0, 6); // geometric mean sqrt(0.5 * 2)

    const badT = interpolateViewport(from, to, Number.NaN);
    expect(Number.isFinite(badT.x)).toBe(true);
    expect(Number.isFinite(badT.y)).toBe(true);
    expect(Number.isFinite(badT.zoom)).toBe(true);

    const badZoom = interpolateViewport(
      { x: 0, y: 0, zoom: 0 },
      { x: 10, y: 10, zoom: -2 },
      0.5,
    );
    expect(Number.isFinite(badZoom.x)).toBe(true);
    expect(Number.isFinite(badZoom.y)).toBe(true);
    expect(Number.isFinite(badZoom.zoom)).toBe(true);
  });
});

// ============================================================================
// 8. Node Sizing & Cluster Layout Geometry
// ============================================================================
describe('Blind Suite A — lib/pipeline/nodeSizing & clusterLayout', () => {
  it('[BA-36] nodeSize falls back on non-positive/non-finite dimensions and minNodeSize stays bounded across title lengths', () => {
    expect(nodeSize({ type: 'image-gen' })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_NODE_H,
    });
    expect(nodeSize({ type: 'script-gen', inLane: false })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_FREE_SCRIPT_H,
    });
    expect(
      nodeSize({
        type: 'image-gen',
        width: 0,
        height: -100,
      }),
    ).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_NODE_H });
    expect(
      nodeSize({
        type: 'image-gen',
        width: Number.NaN,
        height: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_NODE_H });
    expect(nodeSize({ type: 'image-gen', width: 320.6, height: 240.4 })).toEqual({
      w: 321,
      h: 240,
    });

    for (const title of ['', 'A', 'Scene Script', 'Very Long Node Title Beyond Twenty Characters']) {
      const m = minNodeSize({ type: 'script-gen', title });
      expect(Number.isInteger(m.w)).toBe(true);
      expect(Number.isInteger(m.h)).toBe(true);
      expect(m.w).toBeGreaterThanOrEqual(204);
      expect(m.w).toBeLessThanOrEqual(DEFAULT_NODE_W);
      expect(m.h).toBeGreaterThan(0);
    }
  });

  it('[BA-37] computeResizedRect clamps to [minSize, MAX_NODE], anchors opposite edges, and preserves corner aspect lock', () => {
    const orig = { x: 100, y: 200, w: 400, h: 200 };
    const min = { w: 220, h: 140 };

    // Dragging west extreme rightward clamps width to min.w while anchoring right edge (x + w = 500)
    const westMin = computeResizedRect(orig, 'w', 500, 0, min);
    expect(westMin.w).toBe(min.w);
    expect(westMin.x + westMin.w).toBe(orig.x + orig.w);

    // Dragging north extreme upward clamps height to MAX_NODE_H while anchoring bottom edge (y + h = 400)
    const northMax = computeResizedRect(orig, 'n', 0, -2000, min);
    expect(northMax.h).toBe(MAX_NODE_H);
    expect(northMax.y + northMax.h).toBe(orig.y + orig.h);

    // Dragging east/south preserves top-left anchor and caps at MAX_NODE
    const seMax = computeResizedRect(orig, 'se', 5000, 5000, min);
    expect(seMax.x).toBe(orig.x);
    expect(seMax.y).toBe(orig.y);
    expect(seMax.w).toBe(MAX_NODE_W);
    expect(seMax.h).toBe(MAX_NODE_H);

    // Aspect-locked corner resize preserves 2:1 aspect ratio
    const locked = computeResizedRect(orig, 'se', 200, 10, min, true);
    expect(locked.w / locked.h).toBeCloseTo(orig.w / orig.h, 1);
  });

  it('[BA-38] computeOptimalNodeSize returns defaults when empty, fits valid image aspect ratios, and guards degenerate measures', () => {
    expect(
      computeOptimalNodeSize(
        { type: 'script-gen', title: 'Script', inLane: false },
        { hasContent: false },
      ),
    ).toEqual({ w: DEFAULT_NODE_W, h: DEFAULT_FREE_SCRIPT_H });

    const wide = computeOptimalNodeSize(
      { type: 'image-gen', title: 'Key Art' },
      { hasContent: true, imageNaturalW: 1920, imageNaturalH: 1080 },
    );
    const minWide = minNodeSize({ type: 'image-gen', title: 'Key Art' });
    expect(wide.w).toBeGreaterThanOrEqual(minWide.w);
    expect(wide.w).toBeLessThanOrEqual(MAX_NODE_W);
    expect(wide.h).toBeGreaterThanOrEqual(minWide.h);
    expect(wide.h).toBeLessThanOrEqual(MAX_NODE_H);
    expect(wide.w).toBeGreaterThan(wide.h);

    const degenerate = computeOptimalNodeSize(
      { type: 'image-gen', title: 'Key Art' },
      { hasContent: true, imageNaturalW: Number.NaN, imageNaturalH: -10 },
    );
    expect(Number.isFinite(degenerate.w)).toBe(true);
    expect(Number.isFinite(degenerate.h)).toBe(true);
  });

  it('[BA-39] clusterColumns, packCluster, minClusterSize, and placeCluster handle empty, DAG, external-edge, and cyclic graphs', () => {
    expect(clusterColumns([], [])).toEqual([]);
    const emptyPack = packCluster([], []);
    expect(emptyPack.positions.size).toBe(0);
    expect(emptyPack.width).toBe(CLUSTER_PAD_X * 2);
    expect(emptyPack.height).toBe(CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM);
    expect(placeCluster([], [], { x: 0, y: 0, w: 500, h: 400 }).size).toBe(0);

    // DAG with external edge x -> a ignored
    const dagIds = ['a', 'b', 'c', 'd'];
    const dagEdges = [
      { from: 'external', to: 'a' },
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    const cols = clusterColumns(dagIds, dagEdges);
    const colOf = (id: string) => cols.findIndex((c) => c.includes(id));
    expect(colOf('a')).toBe(0);
    expect(colOf('d')).toBe(0);
    expect(colOf('b')).toBeGreaterThan(colOf('a'));
    expect(colOf('c')).toBeGreaterThan(colOf('b'));

    const packed = packCluster(dagIds, dagEdges);
    const minSize = minClusterSize(dagIds, dagEdges);
    expect(packed.width).toBeGreaterThanOrEqual(minSize.w);
    expect(packed.height).toBeGreaterThanOrEqual(minSize.h);
    expect(packed.positions.get('b')!.x).toBeGreaterThan(packed.positions.get('a')!.x);

    // Tight frame still maintains >= CLUSTER_GAP_MIN_X / CLUSTER_GAP_MIN_Y between columns/rows
    const placed = placeCluster(dagIds, dagEdges, { x: 100, y: 200, w: 50, h: 50 });
    expect(placed.size).toBe(4);
    expect(placed.get('b')!.x - placed.get('a')!.x).toBeGreaterThanOrEqual(CLUSTER_GAP_MIN_X);
    expect(Math.abs(placed.get('d')!.y - placed.get('a')!.y)).toBeGreaterThanOrEqual(
      CLUSTER_GAP_MIN_Y,
    );

    // Cyclic graph terminates and places every unique ID exactly once
    const cycleCols = clusterColumns(
      ['a', 'b', 'c'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a' },
      ],
    );
    const flatCycle = cycleCols.flat();
    expect(new Set(flatCycle)).toEqual(new Set(['a', 'b', 'c']));
    expect(flatCycle).toHaveLength(3);
  });

  it('[BA-40] resizeClusterFrame anchors opposite edges, plateAround guards empty points, and findClusterOrigin avoids obstacles', () => {
    const start = { x: 100, y: 100, w: 400, h: 300 };
    const min = { w: 200, h: 150 };

    const west = resizeClusterFrame(start, 'w', 350, 0, min);
    expect(west.w).toBe(min.w);
    expect(west.x + west.w).toBe(start.x + start.w);

    const north = resizeClusterFrame(start, 'n', 0, 300, min);
    expect(north.h).toBe(min.h);
    expect(north.y + north.h).toBe(start.y + start.h);

    const emptyPlate = plateAround([]);
    expect(Number.isFinite(emptyPlate.x)).toBe(true);
    expect(Number.isFinite(emptyPlate.y)).toBe(true);
    expect(Number.isFinite(emptyPlate.w)).toBe(true);
    expect(Number.isFinite(emptyPlate.h)).toBe(true);

    const clearOrigin = findClusterOrigin({ x: 500, y: 400 }, 200, 100, []);
    expect(clearOrigin).toEqual({ x: 400, y: 350 });

    const obstacle = { x: 350, y: 300, w: 300, h: 200 };
    const dodged = findClusterOrigin({ x: 500, y: 400 }, 200, 100, [obstacle]);
    const overlaps =
      dodged.x < obstacle.x + obstacle.w &&
      dodged.x + 200 > obstacle.x &&
      dodged.y < obstacle.y + obstacle.h &&
      dodged.y + 100 > obstacle.y;
    expect(overlaps).toBe(false);
  });
});

// ============================================================================
// 9. Serialization, Script Composition, Layer Tree, Global Path, Search
// ============================================================================
describe('Blind Suite A — Serialization, Pipeline, Workspace & Search', () => {
  it('[BA-41] serializeCanvasItem and deserializeCanvasItem round-trip core fields, deep-clone generationMeta, and serializeCanvasGraph packages keys', () => {
    const item: CanvasItem = {
      id: 'item-1',
      type: 'generated',
      x: 40,
      y: 80,
      width: 640,
      height: 360,
      rotation: 15,
      scale: 1.5,
      zIndex: 3,
      locked: true,
      visible: false,
      src: '/generated/frame.png',
      name: 'Key Frame',
      connectionIds: ['c1'],
      createdAt: 1700000000000,
      generationMeta: {
        prompt: 'noir alley',
        model: 'banana-2',
        seed: 42,
        width: 640,
        height: 360,
        generatedAt: 1700000000000,
        parentIds: ['p1'],
      },
    };

    const wire = serializeCanvasItem(item);
    expect(wire.type).toBe('GENERATED');
    expect(wire.dataUrl).toBe('/generated/frame.png');

    // Deep clone check: mutating original generationMeta must not mutate serialized nodeData
    item.generationMeta!.parentIds!.push('mutated');
    const restored = deserializeCanvasItem(wire);
    expect(restored.type).toBe('generated');
    expect(restored.src).toBe('/generated/frame.png');
    expect(restored.x).toBe(40);
    expect(restored.y).toBe(80);
    expect(restored.width).toBe(640);
    expect(restored.height).toBe(360);
    expect(restored.rotation).toBe(15);
    expect(restored.scale).toBe(1.5);
    expect(restored.locked).toBe(true);
    expect(restored.visible).toBe(false);
    expect(restored.name).toBe('Key Frame');
    expect(restored.generationMeta?.parentIds).toEqual(['p1']);

    const graph = serializeCanvasGraph([], [], []);
    expect(graph).toEqual({ groups: [], connections: [], anchors: [] });
  });

  it('[BA-42] deserializeCanvasItem sanitizes untrusted/missing wire fields and honors scaleX, dataUrl, and nodeData fallbacks', () => {
    const empty = deserializeCanvasItem({});
    expect(empty.type).toBe('image');
    expect(empty.x).toBe(0);
    expect(empty.y).toBe(0);
    expect(empty.width).toBe(512);
    expect(empty.height).toBe(512);
    expect(empty.rotation).toBe(0);
    expect(empty.scale).toBe(1);
    expect(empty.locked).toBe(false);
    expect(empty.visible).toBe(true);
    expect(empty.src).toBe('');
    expect(empty.name).toBe('Untitled');
    expect(empty.connectionIds).toEqual([]);

    const fallback = deserializeCanvasItem({
      type: 'INVALID_KIND',
      scaleX: 2.5,
      src: '/fallback.png',
      nodeData: { prompt: 'from-nodeData', model: 'm', seed: 1, width: 100, height: 100, generatedAt: 1 },
    });
    expect(fallback.type).toBe('image');
    expect(fallback.scale).toBe(2.5);
    expect(fallback.src).toBe('/fallback.png');
    expect(fallback.generationMeta?.prompt).toBe('from-nodeData');
  });

  it('[BA-43] parseScriptSegments, serializeScriptSegments, syncScriptTagsWithParents, removeScriptTag, and extractReferencedScriptIds maintain token invariants', () => {
    const raw = `Intro ${makeScriptTagToken('n1')} middle ${makeScriptTagToken('n2')} ${makeScriptTagToken('n1')} end`;
    // Repeated calls verify statelessness (no stale regex lastIndex)
    const seg1 = parseScriptSegments(raw);
    const seg2 = parseScriptSegments(raw);
    expect(seg1).toEqual(seg2);
    expect(serializeScriptSegments(seg1)).toBe(raw);
    expect(parseScriptSegments('')).toEqual([]);
    expect(extractReferencedScriptIds(raw)).toEqual(['n1', 'n2']);

    const synced = syncScriptTagsWithParents(raw, ['n2', 'n3']);
    expect(extractReferencedScriptIds(synced)).toEqual(['n2', 'n3']);
    expect(synced).not.toContain('@{script:n1}');

    const removed = removeScriptTag('Line 1 @{script:n1}\n\n\n\nLine 2 @{script:n1}', 'n1');
    expect(removed).not.toContain('@{script:n1}');
    expect(removed).not.toContain('\n\n\n');
    expect(countWords('@{script:n1} @{script:n2}')).toBe(0);
  });

  it('[BA-44] expandScriptReferences handles DAG diamonds and mutual cycles; summarizeScriptSnippet and estimateTargetWords guard edge inputs', () => {
    const diamondParents: Record<string, { title: string; text: string }> = {
      left: { title: 'Left', text: 'L @{script:shared}' },
      right: { title: 'Right', text: 'R @{script:shared}' },
      shared: { title: 'Shared', text: 'CORE' },
      empty: { title: 'Blank Beat', text: '   ' },
    };
    const expandedDiamond = expandScriptReferences(
      '@{script:left}\n@{script:right}\n@{script:empty}\n@{script:missing}',
      (id) => diamondParents[id],
    );
    expect(expandedDiamond).toContain('L CORE');
    expect(expandedDiamond).toContain('R CORE');
    expect(expandedDiamond).toContain('[Blank Beat]');

    // True cycle must terminate cleanly without stack overflow
    const cyclicParents: Record<string, { title: string; text: string }> = {
      a: { title: 'A', text: 'Alpha @{script:b}' },
      b: { title: 'B', text: 'Beta @{script:a}' },
    };
    const expandedCycle = expandScriptReferences(
      '@{script:a}',
      (id) => cyclicParents[id],
    );
    expect(expandedCycle).toContain('Alpha');
    expect(expandedCycle).toContain('Beta');

    expect(summarizeScriptSnippet('@{script:a}   ')).toBe('Empty script draft');
    expect(summarizeScriptSnippet('Hello world', 0)).toBe('');
    expect(summarizeScriptSnippet('Hello world', -5)).toBe('');

    expect(estimateTargetWords(Number.NaN).minutes).toBe(2);
    expect(estimateTargetWords(0).minutes).toBe(0.5);
    expect(estimateTargetWords(999).minutes).toBe(60);

    const zeroMetrics = countScriptMetrics('', '');
    expect(zeroMetrics).toEqual({
      directWords: 0,
      expandedWords: 0,
      scenes: 0,
      estimatedMinutes: 0,
      estimatedPages: 0,
    });
    const sceneMetrics = countScriptMetrics(
      'INT. LAB - NIGHT\nHello',
      '  int. lab - night\nEXT. STREET - DAY\nSCENE 3\nHello world',
    );
    expect(sceneMetrics.scenes).toBe(3);
  });

  it('[BA-45] buildLayerTree, flattenVisibleRows, and descendantIds terminate cleanly on corrupt cycles, orphans, and duplicate IDs', () => {
    const corrupt: AssetLayer[] = [
      makeLayer({ id: 'g1', kind: 'group', parentId: 'g2' }),
      makeLayer({ id: 'g2', kind: 'group', parentId: 'g1' }),
      makeLayer({ id: 'self', kind: 'group', parentId: 'self' }),
      makeLayer({ id: 'orphan', kind: 'image', parentId: 'missing-group' }),
      makeLayer({ id: 'leaf', kind: 'image' }),
      makeLayer({ id: 'under-leaf', kind: 'image', parentId: 'leaf' }),
      makeLayer({ id: 'leaf', kind: 'image', name: 'duplicate-ignored' }),
    ];

    const tree = buildLayerTree(corrupt);
    const rows = flattenVisibleRows(tree);
    const ids = rows.map((r) => r.layer.id);
    // Duplicate ID must appear only once (first wins)
    expect(ids.filter((id) => id === 'leaf')).toHaveLength(1);
    expect(rows.find((r) => r.layer.id === 'leaf')?.layer.name).toBe('leaf');
    // Every unique ID must be reachable and finite
    expect(new Set(ids)).toEqual(
      new Set(['g1', 'g2', 'self', 'orphan', 'leaf', 'under-leaf']),
    );
    // Non-group layer has no descendants
    expect(descendantIds(corrupt, 'leaf').size).toBe(0);
    expect(descendantIds(corrupt, 'unknown').size).toBe(0);
  });

  it('[BA-46] layerTree mutations are pure, return identical references on refused edits, and rowDropTarget guards moving ancestors and NaN fractions', () => {
    const layers: AssetLayer[] = [
      makeLayer({ id: 'c1', kind: 'image', parentId: 'g1' }),
      makeLayer({ id: 'g1', kind: 'group', collapsed: false }),
      makeLayer({ id: 'top', kind: 'image' }),
    ];

    // Refused edits return identical array reference
    expect(moveLayers(layers, ['g1'], { parentId: 'g1', index: 0 })).toBe(layers);
    expect(moveLayers(layers, ['g1'], { parentId: 'c1', index: 0 })).toBe(layers);
    expect(moveLayers(layers, ['top'], { parentId: 'unknown', index: 0 })).toBe(layers);
    expect(removeLayers(layers, ['nonexistent'])).toBe(layers);
    expect(
      groupLayers(layers, ['top'], makeLayer({ id: 'not-group', kind: 'image' })),
    ).toBe(layers);
    expect(
      groupLayers(layers, ['top'], makeLayer({ id: 'g1', kind: 'group' })),
    ).toBe(layers);
    expect(ungroup(layers, 'top')).toBe(layers);
    expect(ungroup(layers, 'missing')).toBe(layers);

    // Duplicate creates copy above original without mutating input; only top-level copy gets " copy"
    let seq = 0;
    const dup = duplicateLayers(layers, ['g1'], () => `dup-${++seq}`, 9999);
    expect(dup.newIds).toHaveLength(1);
    expect(layers).toHaveLength(3);
    const copiedGroup = dup.layers.find((l) => l.id === dup.newIds[0]);
    const copiedChild = dup.layers.find((l) => l.parentId === dup.newIds[0]);
    expect(copiedGroup?.name).toBe('g1 copy');
    expect(copiedGroup?.createdAt).toBe(9999);
    expect(copiedGroup?.updatedAt).toBe(9999);
    expect(copiedChild?.name).toBe('c1');
    expect(copiedChild?.createdAt).toBe(9999);

    // Nudge & outdent boundaries
    expect(nudgeTarget(layers, ['top'], 'up')).toBeNull();
    expect(outdentTarget(layers, ['top'])).toBeNull();
    expect(outdentTarget(layers, ['c1'])).not.toBeNull();

    // rowDropTarget guards moving self/ancestor and non-finite pointerFraction
    const rows = flattenVisibleRows(buildLayerTree(layers));
    const groupRow = rows.find((r) => r.layer.id === 'g1')!;
    const childRow = rows.find((r) => r.layer.id === 'c1')!;
    const leafRow = rows.find((r) => r.layer.id === 'top')!;

    expect(rowDropTarget(groupRow, 0.5, rows, ['g1'])).toBeNull();
    expect(rowDropTarget(childRow, 0.5, rows, ['g1'])).toBeNull();

    const nanTarget = rowDropTarget(groupRow, Number.NaN, rows);
    expect(nanTarget).toMatchObject({
      parentId: 'g1',
      index: 0,
      zone: 'into',
      depth: groupRow.depth + 1,
    });
    expect(rowDropTarget(leafRow, -10, rows)?.zone).toBe('before');
    expect(rowDropTarget(leafRow, 10, rows)?.zone).toBe('after');
  });

  it('[BA-47] globalPath enforces normalizePathInput idempotency, segment-boundary prefix checks, root parent nulls, and platform detection', () => {
    const samples = [
      '',
      '/',
      '~',
      '~/Art\\Drafts/',
      '  "c:\\Users\\Alice\\Film\\"  ',
      'c:',
      '\\\\server\\share\\folder\\',
      'local://Studio\\Shot/',
      'local://',
      'projects/my-film/',
    ];
    for (const s of samples) {
      const n = normalizePathInput(s);
      expect(normalizePathInput(n)).toBe(n);
      const crumbs = parseBreadcrumbs(n);
      expect(crumbs.length).toBeGreaterThan(0);
      expect(crumbs[crumbs.length - 1].path).toBe(n);
    }

    expect(normalizePathInput('')).toBe('/projects');
    expect(normalizePathInput('local://')).toBe('/projects');
    expect(normalizePathInput('c:')).toBe('C:/');
    expect(isWindowsPath('  "C:\\Work"  ')).toBe(true);
    expect(isWindowsPath('\\\\nas\\media')).toBe(true);

    // Segment boundary & case sensitivity
    expect(pathStartsWith('/projects/ab', '/projects/a')).toBe(false);
    expect(pathStartsWith('/projects/a/b', '/projects/a')).toBe(true);
    expect(pathsEqual('C:\\Art\\Shot', 'c:/art/shot/')).toBe(true);
    expect(pathsEqual('/Users/Alice', '/Users/alice')).toBe(false);

    // Roots return null parent
    expect(parentPathOf('/')).toBeNull();
    expect(parentPathOf('~')).toBeNull();
    expect(parentPathOf('/projects')).toBeNull();
    expect(parentPathOf('C:/')).toBeNull();
    expect(parentPathOf('//server/share')).toBeNull();
    expect(parentPathOf('local://Root')).toBe('/projects');

    // Virtual vs global OS paths and joins
    for (const virtual of [
      '/projects',
      '/imports',
      '/library',
      '/prompts',
      '/generated',
      '/unassigned',
    ]) {
      expect(isGlobalOsPath(virtual)).toBe(false);
    }
    expect(isGlobalOsPath('/Users/alice/Art')).toBe(true);
    expect(isGlobalOsPath('local://Disk')).toBe(true);
    expect(isDefaultProjectsRoot('')).toBe(true);
    expect(joinCanonicalPath('/', 'Users', 'alice')).toBe('/Users/alice');
    expect(joinCanonicalPath('C:/', 'Art', 'Sub')).toBe('C:/Art/Sub');

    // Platform detection priority (iPadOS Mac + touch -> ios; unknown UA -> unknown)
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 'MacIntel', 5)).toBe('ios');
    expect(detectClientPlatform('Mozilla/5.0 (Linux; Android 14)', 'Linux', 5)).toBe('android');
    expect(detectClientPlatform('CustomBot/1.0', 'CustomOS', 0)).toBe('unknown');
    expect(isMobilePlatform('ios')).toBe(true);
    expect(isMobilePlatform('mac')).toBe(false);
    expect(preferredSeparator('windows')).toBe('\\');
    expect(preferredSeparator('linux')).toBe('/');
  });

  it('[BA-48] ancestorPaths and suggestionGroups enforce empty queries, zero/negative caps, deduplication, and ranking priorities', () => {
    expect(ancestorPaths('')).toEqual([]);
    expect(ancestorPaths('file.png')).toEqual([]);
    expect(ancestorPaths('/file.png')).toEqual([]);
    expect(ancestorPaths('/a/b/c.png')).toEqual(['/a', '/a/b']);

    const items = [
      { id: 'n1', label: 'Mid Sky Node', kind: 'node' },
      { id: 'n2', label: 'Sky Generator', kind: 'node' },
      { id: 'n2', label: 'Sky Generator Duplicate', kind: 'node' },
      { id: 'f1', label: 'Shots', kind: 'folder', path: '/shots' },
      { id: 'a1', label: 'sky_plain.png', kind: 'image', path: '/shots/sky_plain.png' },
      {
        id: 'a2',
        label: 'sky_thumb.png',
        kind: 'image',
        path: '/shots/sky_thumb.png',
        thumbnail: '/thumb.png',
      },
      { id: 'a2', label: 'sky_thumb.png', kind: 'image', path: '/shots/sky_thumb.png' },
    ];

    expect(suggestionGroups(items, '   ')).toEqual({
      nodes: [],
      folders: [],
      files: [],
    });

    // Zero or negative caps must return empty arrays for that group
    const zeroCapped = suggestionGroups(items, 'sky', { nodes: 0, files: -1 });
    expect(zeroCapped.nodes).toEqual([]);
    expect(zeroCapped.files).toEqual([]);

    // Prefix match outranks mid-string match; deduplicated by id; folder surfaces for matched child
    const res = suggestionGroups(items, 'sk');
    expect(res.nodes.map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(res.files.map((f) => f.id)).toEqual(['a2', 'a1']); // short query <=2 prioritizes thumbnail
    expect(res.folders.map((f) => f.id)).toContain('f1');
  });
});
