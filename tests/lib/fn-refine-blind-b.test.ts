/**
 * Blind Test Suite B — promoted under dual agreement.
 *
 * Source: docs/swarm/fn-refine/blind-proposals/suite-b.proposed.test.ts (Agent 08)
 * Dual agreement: docs/swarm/fn-refine/09-dual-agreement.md — Agents 09+10 AGREE on BB-01..BB-50 (all 50 eligible).
 * Authored from `docs/swarm/fn-refine/01-function-contracts.md` and `types/` only.
 */

import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_NAME_TEMPLATE,
  DEFAULT_PLACEMENT,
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
  ExpandPathError,
  SOURCE_EXTS,
  assertReadableImagePath,
  cleanSubfolder,
  cleanUserPath,
  isSourceImage,
  isSystemPath,
} from '@/lib/expand/paths';

import {
  alignmentHelps,
  channelStats,
  colourTransfer,
  findAlignment,
  fitError,
  type Gray,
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
  type CanvasViewport,
  type SceneRect,
} from '@/lib/canvas/gestures';

import {
  deserializeCanvasItem,
  serializeCanvasGraph,
  serializeCanvasItem,
} from '@/lib/canvas/serialization';

import {
  SCRIPT_LANGUAGE_NAMES,
  buildScriptGenerationPrompt,
  countScriptMetrics,
  countWords,
  estimateTargetWords,
  expandScriptReferences,
  extractReferencedScriptIds,
  isTextOnlyNode,
  makeScriptTagToken,
  parseScriptSegments,
  removeScriptTag,
  serializeScriptSegments,
  summarizeScriptSnippet,
  syncScriptTagsWithParents,
} from '@/lib/pipeline/scriptComposition';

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
  type ClusterRect,
} from '@/lib/pipeline/clusterLayout';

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
  DEFAULT_FREE_SCRIPT_H,
  DEFAULT_NODE_H,
  DEFAULT_NODE_W,
  MAX_NODE_H,
  MAX_NODE_W,
  computeOptimalNodeSize,
  computeResizedRect,
  minNodeSize,
  nodeSize,
  type ResizeHandle,
} from '@/lib/pipeline/nodeSizing';

import {
  detectClientPlatform,
  formatDisplayPath,
  groupAssetsByProjectAndPath,
  isDefaultProjectsRoot,
  isGlobalOsPath,
  isMobilePlatform,
  isWindowsPath,
  joinCanonicalPath,
  normalizePathInput,
  parentPathOf,
  parseBreadcrumbs,
  pathPlaceholderForPlatform,
  pathStartsWith,
  pathsEqual,
  preferredSeparator,
  projectMatchesPath,
  resolveProjectDisplayPath,
  virtualProjectPath,
  type ClientPlatform,
  type PathProjectRef,
} from '@/lib/workspace/globalPath';

import {
  ancestorPaths,
  suggestionGroups,
  type FileSearchInput,
} from '@/lib/search/fileSuggestions';

import {
  UnsafePathError,
  isSafeAssetKey,
  isSafeId,
  resolveInside,
} from '@/lib/security/safePath';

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
  type AdoptionContext,
  type ListedProject,
  type ScannedPicture,
} from '@/lib/storage/reconcileRules';

import {
  SYNC_FORMAT,
  assetRefsOf,
  bundleDigestInput,
  canonicalJson,
  isStoredState,
  type SyncBundle,
} from '@/lib/sync/bundle';

import type {
  CanvasAnchor,
  CanvasConnection,
  CanvasGroup,
  CanvasItem,
} from '@/types';
import type { AssetLayer, PipelineNodeDef } from '@/types/pipeline';

// ── Shared Test Fixtures & Helpers ───────────────────────────────────────────

function makeLayer(
  id: string,
  overrides: Partial<AssetLayer> = {},
): AssetLayer {
  return {
    id,
    name: overrides.name ?? `Layer ${id}`,
    kind: overrides.kind ?? 'image',
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeGroupLayer(
  id: string,
  overrides: Partial<AssetLayer> = {},
): AssetLayer {
  return makeLayer(id, { kind: 'group', name: `Group ${id}`, ...overrides });
}

function makeSyntheticField(
  w: number,
  h: number,
  fn: (x: number, y: number) => number,
): Gray {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      data[y * w + x] = fn(x, y);
    }
  }
  return { data, w, h };
}

function makeNodeDef(
  overrides: Partial<PipelineNodeDef> = {},
): PipelineNodeDef {
  return {
    type: 'custom-node',
    stage: 'script',
    title: 'Custom Node',
    subtitle: 'Test node',
    icon: 'file-text',
    execution: 'local',
    inputs: [],
    outputs: [],
    params: [],
    ...overrides,
  };
}

type PlacedAssetInput = Parameters<typeof groupAssetsByProjectAndPath>[0][number];

function makePlacedAsset(
  id: string,
  assetPath: string,
  modifiedAt: number,
  extra: Record<string, unknown> = {},
): PlacedAssetInput {
  return {
    id,
    name: `${id}.png`,
    type: 'image',
    path: assetPath,
    createdAt: modifiedAt - 100,
    modifiedAt,
    ...extra,
  } as PlacedAssetInput;
}

// ── 1. lib/expand/geometry.ts ────────────────────────────────────────────────

describe('lib/expand/geometry.ts — behavioral flows & composition invariants', () => {
  it('[BB-01] sizePreset fallback and resolveCanvas preset groups stay bounded, integral, and deterministic', () => {
    const defaultPreset = sizePreset(DEFAULT_SIZE_ID);
    expect(defaultPreset.id).toBe(DEFAULT_SIZE_ID);
    expect(sizePreset('nonexistent-preset')).toEqual(defaultPreset);
    expect(sizePreset(null)).toEqual(defaultPreset);
    expect(sizePreset(42)).toEqual(defaultPreset);

    const src = { w: 1000, h: 1000 };

    // Ratio preset expands without cropping when within MAX_SIDE
    const ratioPreset = SIZE_PRESETS.find(
      (p) => p.group === 'ratio' && Array.isArray(p.ratio) && p.ratio[0] !== p.ratio[1],
    );
    expect(ratioPreset).toBeDefined();
    if (ratioPreset && ratioPreset.ratio) {
      const r1 = resolveCanvas(src, ratioPreset.id);
      const r2 = resolveCanvas(src, ratioPreset.id);
      expect(r1).toEqual(r2);
      expect(Number.isInteger(r1.w) && Number.isInteger(r1.h)).toBe(true);
      expect(r1.w).toBeGreaterThanOrEqual(Math.max(MIN_SIDE, src.w));
      expect(r1.h).toBeGreaterThanOrEqual(Math.max(MIN_SIDE, src.h));
      expect(r1.w).toBeLessThanOrEqual(MAX_SIDE);
      expect(r1.h).toBeLessThanOrEqual(MAX_SIDE);
      expect(r1.w / r1.h).toBeCloseTo(ratioPreset.ratio[0] / ratioPreset.ratio[1], 1);
    }

    // Pixels preset returns exact bounded dimensions
    const pxPreset = SIZE_PRESETS.find(
      (p) => p.group === 'pixels' && Array.isArray(p.px),
    );
    if (pxPreset && pxPreset.px) {
      const out = resolveCanvas(src, pxPreset.id);
      expect(out.w).toBe(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(pxPreset.px[0]))));
      expect(out.h).toBe(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(pxPreset.px[1]))));
    }

    // Scale preset multiplies source by factor
    const scalePreset = SIZE_PRESETS.find(
      (p) => p.group === 'scale' && typeof p.factor === 'number',
    );
    if (scalePreset && typeof scalePreset.factor === 'number') {
      const out = resolveCanvas(src, scalePreset.id);
      expect(out.w).toBe(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(src.w * scalePreset.factor))));
      expect(out.h).toBe(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(src.h * scalePreset.factor))));
    }

    // Custom preset defaults and clamps independently
    const customPreset = SIZE_PRESETS.find((p) => p.group === 'custom');
    const customId = customPreset?.id ?? 'custom';
    expect(resolveCanvas(src, customId)).toEqual({ w: 1920, h: 1080 });
    expect(resolveCanvas(src, customId, { w: 10, h: 99999 })).toEqual({
      w: MIN_SIDE,
      h: MAX_SIDE,
    });
  });

  it('[BB-02] fitPlacement, nativePlacement, placementRect, and placementFromRect satisfy scaling and round-trip invariants', () => {
    const canvas = { w: 1600, h: 900 };
    const smallSrc = { w: 800, h: 600 };
    const largeSrc = { w: 3200, h: 1800 };

    // baseScale never exceeds 1; fitScale can exceed 1 for smaller sources
    expect(baseScale(canvas, smallSrc)).toBe(1);
    expect(baseScale(canvas, largeSrc)).toBeCloseTo(0.5, 6);
    expect(fitScale(canvas, smallSrc)).toBeCloseTo(1.5, 6);
    expect(fitScale(canvas, largeSrc)).toBeCloseTo(0.5, 6);

    // fitPlacement centers source and touches two opposite sides of canvas
    const fitP = fitPlacement(canvas, smallSrc);
    expect(fitP.x).toBe(0.5);
    expect(fitP.y).toBe(0.5);
    const fitR = placementRect(canvas, smallSrc, fitP);
    expect(Math.abs(fitR.w - canvas.w) <= 1 || Math.abs(fitR.h - canvas.h) <= 1).toBe(true);
    expect(fitR.w).toBeLessThanOrEqual(canvas.w + 1);
    expect(fitR.h).toBeLessThanOrEqual(canvas.h + 1);

    // nativePlacement renders at 1:1 native pixel size
    const natP = nativePlacement(canvas, smallSrc);
    expect(natP.x).toBe(0.5);
    expect(natP.y).toBe(0.5);
    const natR = placementRect(canvas, smallSrc, natP);
    expect(Math.abs(natR.w - smallSrc.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(natR.h - smallSrc.h)).toBeLessThanOrEqual(1);

    // placementRect <-> placementFromRect round-trip and non-mutation
    const origPlacement = { x: 0.35, y: 0.65, scale: 1.25 };
    const origCopy = { ...origPlacement };
    const rect = placementRect(canvas, smallSrc, origPlacement);
    const recovered = placementFromRect(canvas, smallSrc, rect);
    const rectAgain = placementRect(canvas, smallSrc, recovered);

    expect(origPlacement).toEqual(origCopy);
    expect(recovered.x).toBeCloseTo(origPlacement.x, 2);
    expect(recovered.y).toBeCloseTo(origPlacement.y, 2);
    expect(recovered.scale).toBeCloseTo(origPlacement.scale, 2);
    expect(Math.abs(rectAgain.x - rect.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectAgain.y - rect.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectAgain.w - rect.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectAgain.h - rect.h)).toBeLessThanOrEqual(1);

    // normalizePlacement idempotency & clamping
    const coerced = normalizePlacement({ x: -2, y: 5, scale: 999 });
    expect(coerced).toEqual({ x: 0, y: 1, scale: MAX_SCALE });
    expect(normalizePlacement(coerced)).toEqual(coerced);
    expect(normalizePlacement(null)).toEqual(DEFAULT_PLACEMENT);
    expect(normalizePlacement({ scale: 0.0001 }).scale).toBe(MIN_SCALE);
  });

  it('[BB-03] coverage and visiblePart maintain area complementarity and snapPlacement snaps near center while preserving scale', () => {
    const canvas = { w: 1000, h: 800 };

    // Strictly inside
    const inner = { x: 100, y: 200, w: 500, h: 400 };
    const covInner = coverage(canvas, inner);
    const visInner = visiblePart(canvas, inner);
    expect(visInner).toEqual(inner);
    expect(covInner.covered).toBe(false);
    expect(covInner.pads).toEqual({ top: 200, left: 100, right: 400, bottom: 200 });
    expect(covInner.newArea).toBeCloseTo(
      1 - (visInner!.w * visInner!.h) / (canvas.w * canvas.h),
      6,
    );

    // Partially overhanging
    const partial = { x: -100, y: 200, w: 500, h: 400 };
    const covPartial = coverage(canvas, partial);
    const visPartial = visiblePart(canvas, partial);
    expect(visPartial).toEqual({ x: 0, y: 200, w: 400, h: 400 });
    expect(covPartial.covered).toBe(false);
    expect(covPartial.pads.left).toBe(-100);
    expect(covPartial.newArea).toBeCloseTo(
      1 - (visPartial!.w * visPartial!.h) / (canvas.w * canvas.h),
      6,
    );

    // Fully covering
    const full = { x: -20, y: -10, w: 1050, h: 830 };
    const covFull = coverage(canvas, full);
    expect(covFull.covered).toBe(true);
    expect(covFull.newArea).toBe(0);
    expect(visiblePart(canvas, full)).toEqual({ x: 0, y: 0, w: 1000, h: 800 });

    // Completely outside
    const outside = { x: 1200, y: 900, w: 200, h: 200 };
    expect(visiblePart(canvas, outside)).toBeNull();
    const covOut = coverage(canvas, outside);
    expect(covOut.covered).toBe(false);
    expect(covOut.newArea).toBe(1);

    // snapPlacement snaps close-to-center placement and preserves scale
    const src = { w: 400, h: 400 };
    const nearCenter = { x: 0.504, y: 0.495, scale: 1.3 };
    const snapped = snapPlacement(canvas, src, nearCenter, 12);
    expect(snapped.x).toBeCloseTo(0.5, 4);
    expect(snapped.y).toBeCloseTo(0.5, 4);
    expect(snapped.scale).toBeCloseTo(1.3, 6);

    // tol <= 0 leaves placement unchanged
    const unsnapped = snapPlacement(canvas, src, nearCenter, 0);
    expect(unsnapped.x).toBeCloseTo(nearCenter.x, 6);
    expect(unsnapped.y).toBeCloseTo(nearCenter.y, 6);
    expect(unsnapped.scale).toBeCloseTo(nearCenter.scale, 6);
  });

  it('[BB-04] modelFrame enclosing and centering invariants compose cleanly with autoImageSize and ratioLabel', () => {
    const canvases = [
      { w: 1920, h: 1080 },
      { w: 1080, h: 1920 },
      { w: 1024, h: 1024 },
      { w: 2560, h: 1080 },
    ];

    for (const c of canvases) {
      const mf1 = modelFrame(c);
      const mf2 = modelFrame(c);
      expect(mf1).toEqual(mf2);
      expect(mf1.ratio).toMatch(/^\d+:\d+$/);
      expect(Number.isInteger(mf1.frame.w) && Number.isInteger(mf1.frame.h)).toBe(true);
      expect(mf1.frame.w).toBeGreaterThanOrEqual(c.w);
      expect(mf1.frame.h).toBeGreaterThanOrEqual(c.h);
      expect(mf1.offset.x).toBe(Math.floor((mf1.frame.w - c.w) / 2));
      expect(mf1.offset.y).toBe(Math.floor((mf1.frame.h - c.h) / 2));
      expect(mf1.offset.x).toBeGreaterThanOrEqual(0);
      expect(mf1.offset.y).toBeGreaterThanOrEqual(0);
    }

    // autoImageSize tier thresholds
    expect(autoImageSize({ w: 1100, h: 900 })).toBe('1K');
    expect(autoImageSize({ w: 1101, h: 900 })).toBe('2K');
    expect(autoImageSize({ w: 2200, h: 1200 })).toBe('2K');
    expect(autoImageSize({ w: 1200, h: 2201 })).toBe('4K');

    // ratioLabel filename safety and decimal fallback
    expect(ratioLabel({ w: 1920, h: 1080 })).toBe('16x9');
    expect(ratioLabel({ w: 1000, h: 1000 })).toBe('1x1');
    expect(ratioLabel({ w: 1009, h: 500 })).toBe('2.02x1');
    expect(ratioLabel({ w: 500, h: 1009 })).toBe('1x2.02');
    expect(ratioLabel({ w: 1920, h: 1080 })).not.toContain(':');
  });

  it('[BB-05] renderName, makeOutputMatcher, uniqueName, sanitizeStem, and outputExtension compose as a naming pipeline', () => {
    const fixedDate = new Date('2026-05-09T12:05:03.000Z');
    const tokens = {
      name: 'hero_shot',
      w: 1920,
      h: 1080,
      preset: 'ratio-16-9',
      model: 'models/gemini-2.5',
      n: 3,
      now: fixedDate,
    };

    const defaultStem = renderName(DEFAULT_NAME_TEMPLATE, tokens);
    expect(defaultStem).toBe('hero_shot_expanded_1920x1080');

    // Token transformations: strips ratio-/models/, preserves unknown literal, deterministic date/time
    const customStem1 = renderName('{name}_{preset}_{model}_{ratio}_{n}_{date}_{time}_{unknown}', tokens);
    const customStem2 = renderName('{name}_{preset}_{model}_{ratio}_{n}_{date}_{time}_{unknown}', tokens);
    expect(customStem1).toBe(customStem2);
    expect(customStem1).toContain('hero_shot_16-9_gemini-2.5_16x9_3_');
    expect(customStem1).toContain('{unknown}');

    // makeOutputMatcher matches generated stems & _<digits> uniqueness suffixes, rejects overly broad templates
    const matcher = makeOutputMatcher(DEFAULT_NAME_TEMPLATE);
    expect(matcher(defaultStem)).toBe(true);
    expect(matcher(`${defaultStem}_2`)).toBe(true);
    expect(matcher('hero_shot')).toBe(false);

    const noNameMatcher = makeOutputMatcher('expanded_{w}x{h}');
    expect(noNameMatcher('expanded_1920x1080')).toBe(false);
    const tooBroadMatcher = makeOutputMatcher('{name}_a');
    expect(tooBroadMatcher('hero_a')).toBe(false);

    // uniqueName collision resolution and dot-stripping
    const taken = new Set([`${defaultStem}.jpg`, `${defaultStem}_2.jpg`]);
    expect(uniqueName(defaultStem, '.jpg', (f) => taken.has(f))).toBe(`${defaultStem}_3.jpg`);
    expect(uniqueName(defaultStem, 'webp', () => false)).toBe(`${defaultStem}.webp`);

    // sanitizeStem idempotency (strip leading dots before trim — spaced all-dots stay '...')
    const messy = '...my:bad*file   name?';
    const cleanOnce = sanitizeStem(messy);
    expect(sanitizeStem(cleanOnce)).toBe(cleanOnce);
    expect(sanitizeStem('...')).toBe('image');
    expect(sanitizeStem('   ...   ')).toBe('...');

    // outputExtension preservation and overrides
    expect(outputExtension('webp', '.jpg')).toBe('webp');
    expect(outputExtension('same', '.JPEG')).toBe('jpg');
    expect(outputExtension('same', '.TIFF')).toBe('tif');
    expect(outputExtension('same', '.WEBP')).toBe('webp');
    expect(outputExtension('same', '.avif')).toBe('png');
    expect(outputExtension('unknown-fmt', '.gif')).toBe('png');
  });
});

// ── 2. lib/expand/paths.ts ───────────────────────────────────────────────────

describe('lib/expand/paths.ts — path cleaning, safety classification & composition', () => {
  it('[BB-06] cleanUserPath normalizes quotes, file:// URLs, tilde home, and POSIX escapes idempotently', () => {
    const quoted = '  "/Users/alice/Photos/scene 01.png"  ';
    const cleanedQuoted = cleanUserPath(quoted);
    expect(cleanedQuoted).toBe('/Users/alice/Photos/scene 01.png');
    expect(cleanUserPath(cleanedQuoted)).toBe(cleanedQuoted);

    const fileUrl = 'file:///Users/alice/Photos/shot%202.png';
    expect(cleanUserPath(fileUrl)).toBe('/Users/alice/Photos/shot 2.png');

    const tildePath = cleanUserPath('~/Pictures/frame.png');
    expect(tildePath).toBe(path.join(os.homedir(), 'Pictures', 'frame.png'));
    expect(cleanUserPath(tildePath)).toBe(tildePath);

    if (process.platform !== 'win32') {
      expect(cleanUserPath('/Users/alice/My\\ Photos/clip\\ 1.png')).toBe(
        '/Users/alice/My Photos/clip 1.png',
      );
    }

    // Relative paths and NUL bytes throw ExpandPathError (status 400)
    try {
      cleanUserPath('relative/photo.png');
      expect.unreachable('Expected relative path to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ExpandPathError);
      expect((err as ExpandPathError).status).toBe(400);
    }
    expect(() => cleanUserPath('/Users/alice/bad\0.png')).toThrow(ExpandPathError);
  });

  it('[BB-07] assertReadableImagePath composes cleanUserPath, isSystemPath, and isSourceImage consistently', () => {
    // System paths blocked case-insensitively
    expect(isSystemPath('/')).toBe(true);
    expect(isSystemPath('/etc/hosts')).toBe(true);
    expect(isSystemPath('/System/Library/CoreServices/a.png')).toBe(true);
    expect(isSystemPath('/private/var/tmp/a.png')).toBe(true);
    expect(isSystemPath('/Library/Desktop/a.png')).toBe(true);
    expect(isSystemPath('/Applications/App.app/icon.png')).toBe(true);
    expect(isSystemPath('C:\\Windows\\System32\\a.png')).toBe(true);
    expect(isSystemPath('/Users/alice/Photos/img.png')).toBe(false);
    expect(isSystemPath('/home/alice/art/img.png')).toBe(false);

    // Every SOURCE_EXTS member accepted case-insensitively
    for (const ext of SOURCE_EXTS) {
      expect(isSourceImage(`/Users/alice/pic${ext}`)).toBe(true);
      expect(isSourceImage(`/Users/alice/pic${ext.toUpperCase()}`)).toBe(true);
    }
    expect(isSourceImage('/Users/alice/notes.txt')).toBe(false);
    expect(isSourceImage('/Users/alice/movie.mp4')).toBe(false);

    // Composition: valid input returns normalized path matching cleanUserPath
    const rawValid = '  "file:///Users/alice/Photos/hero%20frame.WEBP"  ';
    expect(assertReadableImagePath(rawValid)).toBe(cleanUserPath(rawValid));

    // Rejects system directory even with valid image extension
    expect(() => assertReadableImagePath('/etc/banner.png')).toThrow(ExpandPathError);
    // Rejects non-image extension in user directory
    expect(() => assertReadableImagePath('/Users/alice/Photos/readme.md')).toThrow(ExpandPathError);
    // Rejects relative image path
    expect(() => assertReadableImagePath('Photos/hero.png')).toThrow(ExpandPathError);
  });

  it('[BB-08] cleanSubfolder produces traversal-free, bounded, idempotent single path segments', () => {
    const traversal = cleanSubfolder('../../etc/passwd');
    expect(traversal).not.toContain('/');
    expect(traversal).not.toContain('\\');
    expect(traversal.startsWith('.')).toBe(false);
    expect(traversal.length).toBeGreaterThan(0);
    expect(cleanSubfolder(traversal)).toBe(traversal);

    const longName = cleanSubfolder('a'.repeat(200));
    expect(longName.length).toBeLessThanOrEqual(80);
    expect(cleanSubfolder(longName)).toBe(longName);

    expect(cleanSubfolder('   ')).toBe('expanded');
    expect(cleanSubfolder('')).toBe('expanded');
    expect(cleanSubfolder(null)).toBe('expanded');
    expect(cleanSubfolder(12345)).toBe('expanded');
  });
});

// ── 3. lib/expand/align.ts ───────────────────────────────────────────────────

describe('lib/expand/align.ts — registration search & colour transfer composition', () => {
  it('[BB-09] fitError yields 0 for exact and brightness-shifted matches and Infinity for out-of-bounds or invalid stride', () => {
    const pattern = (x: number, y: number) =>
      128 + 55 * Math.sin(x * 0.4) * Math.cos(y * 0.35) + 30 * Math.cos((x - y) * 0.25);

    const rect = { x: 10, y: 10, w: 28, h: 28 };
    const orig = makeSyntheticField(rect.w, rect.h, pattern);
    const modelExact = makeSyntheticField(48, 48, (mx, my) => pattern(mx - rect.x, my - rect.y));
    const modelBright = makeSyntheticField(
      48,
      48,
      (mx, my) => pattern(mx - rect.x, my - rect.y) + 25,
    );

    expect(fitError(modelExact, orig, rect, 1, 0, 0)).toBeCloseTo(0, 4);
    expect(fitError(modelBright, orig, rect, 1, 0, 0)).toBeCloseTo(0, 4);
    expect(fitError(modelExact, orig, rect, 1, 3, -2)).toBeGreaterThan(10);

    // Out-of-bounds shift and non-positive stride return Infinity
    expect(fitError(modelExact, orig, rect, 1, 100, 100)).toBe(Infinity);
    expect(fitError(modelExact, orig, rect, 1, 0, 0, 0)).toBe(Infinity);
    expect(fitError(modelExact, orig, rect, 1, 0, 0, -2)).toBe(Infinity);
  });

  it('[BB-10] findAlignment recovers translation shift, guarantees error <= identityError, and gates alignmentHelps', () => {
    const pattern = (x: number, y: number) =>
      128 + 60 * Math.sin(x * 0.35) * Math.cos(y * 0.35) + 40 * Math.sin((x + y) * 0.25);

    const rect = { x: 14, y: 14, w: 32, h: 32 };
    const orig = makeSyntheticField(rect.w, rect.h, pattern);

    // Identical unshifted model: near-identity alignment, alignmentHelps === false
    const modelSame = makeSyntheticField(60, 60, (mx, my) => pattern(mx - rect.x, my - rect.y));
    const sameAlign = findAlignment(modelSame, orig, rect, { maxShift: 4, maxScale: 0.02 });
    expect(sameAlign.error).toBeLessThanOrEqual(sameAlign.identityError + 1e-9);
    expect(sameAlign.scale).toBeCloseTo(1, 2);
    expect(Math.abs(sameAlign.dx)).toBeLessThan(0.5);
    expect(Math.abs(sameAlign.dy)).toBeLessThan(0.5);
    expect(alignmentHelps(sameAlign)).toBe(false);

    // Model shifted by (2, -2) pixels: alignment improves fit error substantially
    const modelShifted = makeSyntheticField(
      60,
      60,
      (mx, my) => pattern(mx - rect.x - 2, my - rect.y + 2),
    );
    const shiftAlign1 = findAlignment(modelShifted, orig, rect, { maxShift: 4, maxScale: 0.02 });
    const shiftAlign2 = findAlignment(modelShifted, orig, rect, { maxShift: 4, maxScale: 0.02 });
    expect(shiftAlign1).toEqual(shiftAlign2);
    expect(shiftAlign1.error).toBeLessThanOrEqual(shiftAlign1.identityError);
    expect(Math.round(shiftAlign1.scale * 1e4) / 1e4).toBe(shiftAlign1.scale);
    expect(Math.abs(Math.abs(shiftAlign1.dx) - 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.abs(shiftAlign1.dy) - 2)).toBeLessThanOrEqual(0.5);
    expect(alignmentHelps(shiftAlign1)).toBe(true);
  });

  it('[BB-11] channelStats and colourTransfer agree across RGB/RGBA buffers and enforce gain/offset clamps and needed gating', () => {
    const pixelCount = 100;
    const rgb = new Uint8Array(pixelCount * 3);
    const rgba = new Uint8Array(pixelCount * 4);
    for (let i = 0; i < pixelCount; i++) {
      const r = i % 2 === 0 ? 100 : 140;
      const g = i % 2 === 0 ? 50 : 90;
      const b = i % 2 === 0 ? 200 : 220;
      rgb[i * 3] = r;
      rgb[i * 3 + 1] = g;
      rgb[i * 3 + 2] = b;
      rgba[i * 4] = r;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = b;
      rgba[i * 4 + 3] = (i * 17) % 256;
    }

    const rgbStats = channelStats(rgb, 3);
    const rgbaStats = channelStats(rgba, 4);
    expect(rgbStats).toEqual(rgbaStats);
    expect(rgbStats.mean).toEqual([120, 70, 210]);
    expect(rgbStats.std[0]).toBeCloseTo(20, 0);
    expect(rgbStats.std[1]).toBeCloseTo(20, 0);
    expect(rgbStats.std[2]).toBeCloseTo(10, 0);

    // Empty buffer guard
    expect(channelStats(new Uint8Array(0), 3)).toEqual({
      mean: [0, 0, 0],
      std: [0, 0, 0],
    });

    // Identical stats => not needed
    const noop = colourTransfer(rgbStats, rgbStats);
    expect(noop.needed).toBe(false);

    // Moderate trustworthy shift => needed === true, gains & offsets within clamp bounds
    const shiftedOrig = { mean: [132, 80, 200], std: [22, 18, 12] };
    const transfer = colourTransfer(rgbStats, shiftedOrig);
    expect(transfer.needed).toBe(true);
    for (let c = 0; c < 3; c++) {
      expect(transfer.a[c]).toBeGreaterThanOrEqual(0.8);
      expect(transfer.a[c]).toBeLessThanOrEqual(1.25);
      expect(transfer.b[c]).toBeGreaterThanOrEqual(-40);
      expect(transfer.b[c]).toBeLessThanOrEqual(40);
    }

    // Extreme mean divergence (> 48) => untrustworthy, needed === false, still clamped
    const extremeOrig = { mean: [220, 10, 10], std: [80, 1, 80] };
    const untrustworthy = colourTransfer(rgbStats, extremeOrig);
    expect(untrustworthy.needed).toBe(false);
    for (let c = 0; c < 3; c++) {
      expect(untrustworthy.a[c]).toBeGreaterThanOrEqual(0.8);
      expect(untrustworthy.a[c]).toBeLessThanOrEqual(1.25);
      expect(untrustworthy.b[c]).toBeGreaterThanOrEqual(-40);
      expect(untrustworthy.b[c]).toBeLessThanOrEqual(40);
    }
  });
});

// ── 4. lib/canvas/gestures.ts ────────────────────────────────────────────────

describe('lib/canvas/gestures.ts — viewport transforms, gestures & invariants', () => {
  it('[BB-12] zoomAround and pinchViewport preserve world-space anchors across composed gestures without mutating inputs', () => {
    const start: CanvasViewport = { x: 120, y: -40, zoom: 1.0 };
    const startSnapshot = { ...start };
    const anchorX = 500;
    const anchorY = 300;
    const worldX = (anchorX - start.x) / start.zoom;
    const worldY = (anchorY - start.y) / start.zoom;

    const z1 = zoomAround(start, 1.8, anchorX, anchorY);
    const z2 = zoomAround(z1, 0.5, anchorX, anchorY);

    expect(start).toEqual(startSnapshot);
    expect((anchorX - z1.x) / z1.zoom).toBeCloseTo(worldX, 6);
    expect((anchorY - z1.y) / z1.zoom).toBeCloseTo(worldY, 6);
    expect((anchorX - z2.x) / z2.zoom).toBeCloseTo(worldX, 6);
    expect((anchorY - z2.y) / z2.zoom).toBeCloseTo(worldY, 6);

    // Clamping at max preserves (x, y) on subsequent over-zoom
    const maxed = zoomAround(start, 99, anchorX, anchorY);
    expect(maxed.zoom).toBe(CANVAS_ZOOM_MAX);
    const stillMaxed = zoomAround(maxed, 120, anchorX, anchorY);
    expect(stillMaxed).toEqual(maxed);

    // pinchViewport maps world point under startMid to new mid
    const startMid = { x: 200, y: 150 };
    const endMid = { x: 260, y: 190 };
    const pinchWorldX = (startMid.x - start.x) / start.zoom;
    const pinchWorldY = (startMid.y - start.y) / start.zoom;
    const pinched = pinchViewport(start, 100, startMid, 150, endMid);
    expect(pinched.zoom).toBeCloseTo(1.5, 6);
    expect((endMid.x - pinched.x) / pinched.zoom).toBeCloseTo(pinchWorldX, 6);
    expect((endMid.y - pinched.y) / pinched.zoom).toBeCloseTo(pinchWorldY, 6);

    // Invalid startDistance returns start unchanged
    expect(pinchViewport(start, 0, startMid, 150, endMid)).toEqual(start);
  });

  it('[BB-13] unionRects, fitRect, centerOnRect, and panByScroll satisfy screen projection invariants', () => {
    expect(unionRects([])).toBeNull();
    const rects: SceneRect[] = [
      { x: 100, y: 50, w: 200, h: 100 },
      { x: -50, y: 200, w: 120, h: 150 },
      { x: 250, y: 80, w: 100, h: 60 },
    ];
    const bounds = unionRects(rects)!;
    expect(bounds).toEqual({ x: -50, y: 50, w: 400, h: 300 });

    const view = { w: 1200, h: 800 };
    const pad = 48;
    const fitted = fitRect(bounds, view, pad);
    expect(fitted.zoom).toBeGreaterThanOrEqual(CANVAS_ZOOM_MIN);
    expect(fitted.zoom).toBeLessThanOrEqual(CANVAS_ZOOM_MAX);

    // Center of bounds projects to center of view
    const cx = bounds.x + bounds.w / 2;
    const cy = bounds.y + bounds.h / 2;
    expect(cx * fitted.zoom + fitted.x).toBeCloseTo(view.w / 2, 5);
    expect(cy * fitted.zoom + fitted.y).toBeCloseTo(view.h / 2, 5);

    // Corners fit inside padded viewport
    expect(bounds.x * fitted.zoom + fitted.x).toBeGreaterThanOrEqual(pad - 1e-6);
    expect((bounds.x + bounds.w) * fitted.zoom + fitted.x).toBeLessThanOrEqual(view.w - pad + 1e-6);
    expect(bounds.y * fitted.zoom + fitted.y).toBeGreaterThanOrEqual(pad - 1e-6);
    expect((bounds.y + bounds.h) * fitted.zoom + fitted.y).toBeLessThanOrEqual(view.h - pad + 1e-6);

    // centerOnRect preserves zoom and centers target rect
    const centered = centerOnRect({ x: 10, y: 20, zoom: 1.25 }, rects[0], view);
    expect(centered.zoom).toBe(1.25);
    expect((rects[0].x + rects[0].w / 2) * centered.zoom + centered.x).toBeCloseTo(view.w / 2, 5);
    expect((rects[0].y + rects[0].h / 2) * centered.zoom + centered.y).toBeCloseTo(view.h / 2, 5);

    // panByScroll is invertible and non-mutating
    const beforePan = { ...centered };
    const panned = panByScroll(centered, 45, -30);
    expect(centered).toEqual(beforePan);
    expect(panByScroll(panned, -45, 30)).toEqual(beforePan);
  });

  it('[BB-14] interpolateViewport uses log-linear zoom with exact endpoints, and double-click helpers enforce time/slop bounds', () => {
    const from: CanvasViewport = { x: 0, y: 100, zoom: 0.5 };
    const to: CanvasViewport = { x: 200, y: -100, zoom: 2.0 };

    expect(interpolateViewport(from, to, 0)).toEqual(from);
    expect(interpolateViewport(from, to, -1)).toEqual(from);
    expect(interpolateViewport(from, to, 1)).toEqual(to);
    expect(interpolateViewport(from, to, 2)).toEqual(to);

    // At t = 0.5, x/y are linear midpoints and zoom is geometric mean sqrt(0.5 * 2.0) = 1.0
    const mid = interpolateViewport(from, to, 0.5);
    expect(mid.x).toBeCloseTo(100, 6);
    expect(mid.y).toBeCloseTo(0, 6);
    expect(mid.zoom).toBeCloseTo(1.0, 6);

    // clampZoom and clampDoubleClickMs
    expect(clampZoom(NaN)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(0.01)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(10)).toBe(CANVAS_ZOOM_MAX);
    expect(clampDoubleClickMs(50)).toBe(DOUBLE_CLICK_MS_MIN);
    expect(clampDoubleClickMs(5000)).toBe(DOUBLE_CLICK_MS_MAX);
    expect(clampDoubleClickMs(320.6)).toBe(321);
    expect(clampDoubleClickMs('bad')).toBe(DOUBLE_CLICK_MS_DEFAULT);

    // isDoubleClick sequence checks key, time window, and Euclidean slop
    const first = { key: 'node-1', at: 1000, x: 100, y: 100 };
    expect(isDoubleClick(null, first, 400)).toBe(false);
    expect(isDoubleClick(first, { key: 'node-1', at: 1250, x: 103, y: 104 }, 400, 6)).toBe(true); // dist 5 <= 6
    expect(isDoubleClick(first, { key: 'node-1', at: 1250, x: 105, y: 105 }, 400, 6)).toBe(false); // dist ~7.07 > 6
    expect(isDoubleClick(first, { key: 'node-2', at: 1100, x: 100, y: 100 }, 400)).toBe(false);
    expect(isDoubleClick(first, { key: 'node-1', at: 1450, x: 100, y: 100 }, 400)).toBe(false);
    expect(isDoubleClick(first, { key: 'node-1', at: 999, x: 100, y: 100 }, 400)).toBe(false);
  });

  it('[BB-15] wheelIntent, isPinchWheel, wheelDeltaPixels, wheelZoomFactor, and zoomDeltaScale route and scale wheel input consistently', () => {
    const base = {
      ctrlKey: false,
      metaKey: false,
      deltaY: 20,
      overOverlay: false,
      innerScrollable: false,
      gestureActive: false,
      enabled: true,
      pageZoomed: false,
    };

    expect(wheelIntent(base)).toBe('canvas-pan');
    expect(wheelIntent({ ...base, overOverlay: true })).toBe('native');
    expect(wheelIntent({ ...base, innerScrollable: true })).toBe('native');
    expect(wheelIntent({ ...base, enabled: false })).toBe('block');

    expect(wheelIntent({ ...base, ctrlKey: true })).toBe('canvas-zoom');
    expect(wheelIntent({ ...base, metaKey: true, overOverlay: true })).toBe('block');
    expect(wheelIntent({ ...base, ctrlKey: true, gestureActive: true })).toBe('block');
    expect(wheelIntent({ ...base, ctrlKey: true, pageZoomed: true, deltaY: 15 })).toBe('native');
    expect(wheelIntent({ ...base, ctrlKey: true, pageZoomed: true, deltaY: -15 })).toBe('canvas-zoom');

    expect(isPinchWheel({ ctrlKey: true, metaKey: false })).toBe(true);
    expect(isPinchWheel({ ctrlKey: true, metaKey: true })).toBe(false);
    expect(isPinchWheel({ ctrlKey: false, metaKey: true })).toBe(false);

    expect(wheelDeltaPixels({ deltaX: 5, deltaY: 10, deltaMode: 0 })).toEqual({ dx: 5, dy: 10 });
    expect(wheelDeltaPixels({ deltaX: 2, deltaY: 3, deltaMode: 1 })).toEqual({ dx: 32, dy: 48 });
    expect(wheelDeltaPixels({ deltaX: 1, deltaY: 2, deltaMode: 2 }, 600)).toEqual({
      dx: 600,
      dy: 1200,
    });

    // wheelZoomFactor direction, symmetry, and clamping
    expect(wheelZoomFactor(0)).toBe(1);
    expect(wheelZoomFactor(NaN)).toBe(1);
    const zoomIn = wheelZoomFactor(-20);
    const zoomOut = wheelZoomFactor(20);
    expect(zoomIn).toBeGreaterThan(1);
    expect(zoomOut).toBeLessThan(1);
    expect(zoomIn * zoomOut).toBeCloseTo(1, 6);
    expect(wheelZoomFactor(-10000)).toBeCloseTo(WHEEL_ZOOM_STEP_MAX, 6);
    expect(wheelZoomFactor(10000)).toBeCloseTo(1 / WHEEL_ZOOM_STEP_MAX, 6);

    // zoomDeltaScale UA detection
    expect(zoomDeltaScale('Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36', 2)).toBe(2);
    expect(zoomDeltaScale('Mozilla/5.0 Edg/126.0.0.0', 1.5)).toBe(1.5);
    expect(zoomDeltaScale('Mozilla/5.0 Firefox/126.0', 2)).toBe(1);
    expect(zoomDeltaScale('Mozilla/5.0 Chrome/126.0.0.0', 0)).toBe(1);
  });
});

// ── 5. lib/canvas/serialization.ts ───────────────────────────────────────────

describe('lib/canvas/serialization.ts — round-trips, isolation & graph packaging', () => {
  it('[BB-16] serializeCanvasItem -> deserializeCanvasItem round-trip preserves all core fields deterministically', () => {
    const item: CanvasItem = {
      id: 'item-42',
      type: 'generated',
      x: 125.5,
      y: -80,
      width: 1024,
      height: 768,
      rotation: 15,
      scale: 1.5,
      zIndex: 7,
      locked: true,
      visible: false,
      src: '/generated/hero_01.png',
      name: 'Hero Frame',
      connectionIds: ['conn-1', 'conn-2'],
      createdAt: 1710000000000,
      generationMeta: {
        prompt: 'Cinematic neon alley in rain',
        model: 'banana-2',
        seed: 4242,
        width: 1024,
        height: 768,
        generatedAt: 1710000000000,
        parentIds: ['parent-1'],
      },
    };

    const wire1 = serializeCanvasItem(item);
    const wire2 = serializeCanvasItem(item);
    expect(wire1).toEqual(wire2);
    expect(wire1.type).toBe('GENERATED');
    expect(wire1.dataUrl).toBe('/generated/hero_01.png');
    expect(wire1.nodeData).toEqual(item.generationMeta);

    const restored = deserializeCanvasItem(wire1);
    expect(restored.id).toBe(item.id);
    expect(restored.type).toBe('generated');
    expect(restored.x).toBe(item.x);
    expect(restored.y).toBe(item.y);
    expect(restored.width).toBe(item.width);
    expect(restored.height).toBe(item.height);
    expect(restored.rotation).toBe(item.rotation);
    expect(restored.scale).toBe(item.scale);
    expect(restored.zIndex).toBe(item.zIndex);
    expect(restored.locked).toBe(item.locked);
    expect(restored.visible).toBe(item.visible);
    expect(restored.src).toBe(item.src);
    expect(restored.name).toBe(item.name);
    expect(restored.connectionIds).toEqual(item.connectionIds);
    expect(restored.generationMeta).toEqual(item.generationMeta);
  });

  it('[BB-17] serializeCanvasItem deep-clones generationMeta and deserializeCanvasItem applies safe defaults on untrusted input', () => {
    const item: CanvasItem = {
      id: 'item-clone',
      type: 'image',
      x: 0,
      y: 0,
      width: 512,
      height: 512,
      rotation: 0,
      scale: 1,
      zIndex: 0,
      locked: false,
      visible: true,
      name: 'Clone Test',
      createdAt: 100,
      generationMeta: {
        prompt: 'Original prompt',
        model: 'm1',
        seed: 7,
        width: 512,
        height: 512,
        generatedAt: 100,
        parentIds: ['p1'],
      },
    };

    const wire = serializeCanvasItem(item);
    expect(wire.dataUrl).toBeNull();
    expect(wire.connectionIds).toEqual([]);

    // Mutate source generationMeta after serialization; wire.nodeData must stay isolated
    item.generationMeta!.prompt = 'Mutated prompt';
    item.generationMeta!.parentIds!.push('p2');
    expect((wire.nodeData as { prompt: string; parentIds: string[] }).prompt).toBe(
      'Original prompt',
    );
    expect((wire.nodeData as { parentIds: string[] }).parentIds).toEqual(['p1']);

    // Minimal/untrusted wire payload defaults
    const defaulted = deserializeCanvasItem({});
    expect(defaulted.type).toBe('image');
    expect(defaulted.x).toBe(0);
    expect(defaulted.y).toBe(0);
    expect(defaulted.width).toBe(512);
    expect(defaulted.height).toBe(512);
    expect(defaulted.rotation).toBe(0);
    expect(defaulted.scale).toBe(1);
    expect(defaulted.locked).toBe(false);
    expect(defaulted.visible).toBe(true);
    expect(defaulted.src).toBe('');
    expect(defaulted.name).toBe('Untitled');
    expect(defaulted.connectionIds).toEqual([]);
    expect(defaulted.generationMeta).toBeUndefined();

    // Unknown type fallback & legacy scaleX/src fallback
    const legacy = deserializeCanvasItem({
      type: 'BOGUS_KIND',
      scaleX: 2.25,
      src: '/legacy.png',
    });
    expect(legacy.type).toBe('image');
    expect(legacy.scale).toBe(2.25);
    expect(legacy.src).toBe('/legacy.png');
  });

  it('[BB-18] serializeCanvasGraph packages groups, connections, and anchors deterministically', () => {
    const groups: CanvasGroup[] = [
      {
        id: 'g1',
        name: 'Act 1',
        itemIds: ['i1', 'i2'],
        collapsed: false,
        orbit: false,
        stackOrder: 0,
        createdAt: 1000,
      },
    ];
    const connections: CanvasConnection[] = [
      {
        id: 'c1',
        sourceItemId: 'i1',
        targetItemId: 'i2',
        kind: 'link',
        color: '#ffffff',
        createdAt: 1001,
      },
    ];
    const anchors: CanvasAnchor[] = [
      { id: 'a1', itemId: 'i1', kind: 'output', side: 'right' },
    ];

    const pkg1 = serializeCanvasGraph(groups, connections, anchors);
    const pkg2 = serializeCanvasGraph(groups, connections, anchors);
    expect(pkg1).toEqual(pkg2);
    expect(pkg1).toEqual({ groups, connections, anchors });
  });
});

// ── 6. lib/pipeline/scriptComposition.ts ─────────────────────────────────────

describe('lib/pipeline/scriptComposition.ts — segments, DAG expansion & prompt assembly', () => {
  it('[BB-19] parseScriptSegments and serializeScriptSegments form a stateless lossless round-trip', () => {
    const samples = [
      '',
      'Plain opening scene without tags.',
      `${makeScriptTagToken('act_1')}`,
      `Intro\n${makeScriptTagToken('beat-1')}${makeScriptTagToken('beat_2')}\nMiddle ${makeScriptTagToken('beat-1')} Outro`,
    ];

    expect(parseScriptSegments('')).toEqual([]);

    for (const raw of samples) {
      const segs1 = parseScriptSegments(raw);
      const segs2 = parseScriptSegments(raw);
      expect(segs1).toEqual(segs2);
      expect(serializeScriptSegments(segs1)).toBe(raw);
    }

    // Unique IDs in first-appearance order
    expect(
      extractReferencedScriptIds(
        `A ${makeScriptTagToken('n2')} B ${makeScriptTagToken('n1')} C ${makeScriptTagToken('n2')} D ${makeScriptTagToken('n3')}`,
      ),
    ).toEqual(['n2', 'n1', 'n3']);
  });

  it('[BB-20] syncScriptTagsWithParents and removeScriptTag maintain tag order, deduplication, and idempotency', () => {
    const t1 = makeScriptTagToken('p1');
    const t2 = makeScriptTagToken('p2');
    const t3 = makeScriptTagToken('p3');
    const tOld = makeScriptTagToken('stale');

    const raw = `Opening line\n${t1}\nMiddle\n${t1}\n${tOld}\nClosing`;
    const synced = syncScriptTagsWithParents(raw, ['p1', 'p2', 'p3']);

    // Idempotent when re-synced with same parents
    expect(syncScriptTagsWithParents(synced, ['p1', 'p2', 'p3'])).toBe(synced);

    // Stale removed, duplicate p1 collapsed, p2 and p3 appended, no triple newlines
    expect(extractReferencedScriptIds(synced)).toEqual(['p1', 'p2', 'p3']);
    expect(synced.indexOf(t1)).toBeLessThan(synced.indexOf('Middle'));
    expect(synced.indexOf('Closing')).toBeLessThan(synced.indexOf(t2));
    expect(synced.indexOf(t2)).toBeLessThan(synced.indexOf(t3));
    expect(synced).not.toContain('\n\n\n');

    // Empty raw appends without leading newline
    const fromEmpty = syncScriptTagsWithParents('   ', ['p1', 'p2']);
    expect(fromEmpty.startsWith('\n')).toBe(false);
    expect(extractReferencedScriptIds(fromEmpty)).toEqual(['p1', 'p2']);

    // removeScriptTag strips target tag cleanly
    const afterRemove = removeScriptTag(synced, 'p2');
    expect(extractReferencedScriptIds(afterRemove)).toEqual(['p1', 'p3']);
    expect(afterRemove).not.toContain('\n\n\n');
    expect(afterRemove).toBe(afterRemove.trim());
  });

  it('[BB-21] expandScriptReferences expands DAG diamonds across sibling branches, terminates cycles, and preserves caller visited set', () => {
    const graph: Record<string, { title: string; text: string }> = {
      shared: { title: 'Shared Motif', text: 'Thunder rolls.' },
      branchA: { title: 'Branch A', text: `Start A ${makeScriptTagToken('shared')}` },
      branchB: { title: 'Branch B', text: `Start B ${makeScriptTagToken('shared')}` },
      emptyParent: { title: 'Blank Beat', text: '   ' },
      cyc1: { title: 'Cycle 1', text: `One ${makeScriptTagToken('cyc2')}` },
      cyc2: { title: 'Cycle 2', text: `Two ${makeScriptTagToken('cyc1')}` },
    };

    const resolve = (id: string) => graph[id];
    const callerVisited = new Set<string>(['pre-existing']);

    // Diamond DAG: shared must appear in BOTH branchA and branchB
    const diamondRaw = `${makeScriptTagToken('branchA')}\n${makeScriptTagToken('branchB')}\n${makeScriptTagToken('emptyParent')}\n${makeScriptTagToken('missing')}`;
    const expanded = expandScriptReferences(diamondRaw, resolve, callerVisited);

    expect(callerVisited).toEqual(new Set(['pre-existing']));
    expect(expanded.match(/Thunder rolls\./g)?.length).toBe(2);
    expect(expanded).toContain('[Blank Beat]');
    expect(expanded).not.toContain('missing');
    expect(expanded).not.toContain('\n\n\n');

    // Cycle terminates cleanly without infinite recursion
    const cyclicExpanded = expandScriptReferences(makeScriptTagToken('cyc1'), resolve);
    expect(cyclicExpanded).toContain('One');
    expect(cyclicExpanded).toContain('Two');
  });

  it('[BB-22] countWords, summarizeScriptSnippet, countScriptMetrics, and estimateTargetWords uphold quantitative invariants', () => {
    const raw = `${makeScriptTagToken('p1')} INT. STUDIO - DAY\nAlice speaks clearly.`;
    const expanded = [
      '  INT. STUDIO - DAY',
      'Alice speaks clearly about the film.',
      'EXT. ROOFTOP - NIGHT',
      '  int/ext. CAR - DUSK',
      'I/E. TUNNEL - DAWN',
      'SCENE 12',
      'Wind howls across the skyline.',
    ].join('\n');

    expect(countWords(`${makeScriptTagToken('a')}   ${makeScriptTagToken('b')}`)).toBe(0);
    expect(countWords(raw)).toBe(7);

    expect(summarizeScriptSnippet(`${makeScriptTagToken('a')}   `)).toBe('Empty script draft');
    const longSnippet = summarizeScriptSnippet('word '.repeat(50), 25);
    expect(longSnippet.length).toBe(25);
    expect(longSnippet.endsWith('…')).toBe(true);
    // maxChars <= 0 must not slice from end of string
    const zeroMax = summarizeScriptSnippet('hello world', 0);
    expect(zeroMax).not.toContain('world');

    const emptyMetrics = countScriptMetrics('', '');
    expect(emptyMetrics).toEqual({
      directWords: 0,
      expandedWords: 0,
      scenes: 0,
      estimatedMinutes: 0,
      estimatedPages: 0,
    });

    const metrics = countScriptMetrics(raw, expanded, 'fountain');
    expect(metrics.directWords).toBe(countWords(raw));
    expect(metrics.expandedWords).toBe(countWords(expanded));
    expect(metrics.expandedWords).toBeGreaterThan(metrics.directWords);
    expect(metrics.scenes).toBe(5);
    expect(metrics.estimatedMinutes).toBeGreaterThanOrEqual(0.1);
    expect(metrics.estimatedPages).toBeGreaterThanOrEqual(0.2);

    // estimateTargetWords clamps [0.5, 60] and defaults non-finite to 2
    const minTarget = estimateTargetWords(0.1, 'fountain');
    const maxTarget = estimateTargetWords(999, 'fountain');
    const nanTarget = estimateTargetWords(NaN, 'fountain');
    const twoTarget = estimateTargetWords(2, 'fountain');

    expect(minTarget.minutes).toBe(0.5);
    expect(maxTarget.minutes).toBe(60);
    expect(nanTarget).toEqual(twoTarget);
    expect(twoTarget.words % 10).toBe(0);
    expect(minTarget.pages).toBeGreaterThanOrEqual(0.5);
  });

  it('[BB-23] isTextOnlyNode classifies node definitions and buildScriptGenerationPrompt resolves modes deterministically', () => {
    expect(isTextOnlyNode(undefined)).toBe(false);
    expect(isTextOnlyNode(makeNodeDef({ execution: 'banana-text' }))).toBe(true);
    expect(isTextOnlyNode(makeNodeDef({ type: 'script-import' }))).toBe(true);
    expect(
      isTextOnlyNode(
        makeNodeDef({
          execution: 'local',
          outputs: [
            { id: 'out1', label: 'Script', type: 'script' },
            { id: 'out2', label: 'Poster', type: 'image' },
          ],
        }),
      ),
    ).toBe(false);
    expect(
      isTextOnlyNode(
        makeNodeDef({
          execution: 'local',
          outputs: [{ id: 'out1', label: 'Beats', type: 'shotlist' }],
        }),
      ),
    ).toBe(true);
    expect(
      isTextOnlyNode(
        makeNodeDef({
          execution: 'local',
          outputs: [{ id: 'out1', label: 'Mix', type: 'audio' }],
        }),
      ),
    ).toBe(false);

    const langKey = Object.keys(SCRIPT_LANGUAGE_NAMES)[0] ?? 'en';
    const expectedLangName =
      (SCRIPT_LANGUAGE_NAMES as Record<string, string>)[langKey] ?? langKey;

    const baseOpts = {
      params: {
        format: 'fountain',
        lengthMin: 3,
        language: langKey,
        genre: 'neo-noir',
        tone: 'tense',
        setting: 'Rainy Marseille harbor',
      },
      currentRawText: '',
      expandedCurrentText: '',
      upstreamLogline: 'A cartographer uncovers a vanished island.',
      linkedParents: [] as { title: string; text: string }[],
    };

    const genPrompt1 = buildScriptGenerationPrompt(baseOpts);
    const genPrompt2 = buildScriptGenerationPrompt(baseOpts);
    expect(genPrompt1).toBe(genPrompt2);
    expect(genPrompt1).toContain(expectedLangName);
    expect(genPrompt1).toContain('A cartographer uncovers a vanished island.');
    expect(genPrompt1).toContain('Rainy Marseille harbor');

    // continue/refine with empty expandedCurrentText fall back to generate mode
    const continueFallback = buildScriptGenerationPrompt({
      ...baseOpts,
      params: { ...baseOpts.params, mode: 'continue' },
    });
    const refineFallback = buildScriptGenerationPrompt({
      ...baseOpts,
      params: { ...baseOpts.params, mode: 'refine' },
    });
    const explicitGenerate = buildScriptGenerationPrompt({
      ...baseOpts,
      params: { ...baseOpts.params, mode: 'generate' },
    });
    expect(continueFallback).toBe(explicitGenerate);
    expect(refineFallback).toBe(explicitGenerate);

    // Non-empty linkedParents defaults to merge mode and embeds parent titles & text
    const linked = [{ title: 'Act I Draft', text: 'INT. HARBOR - NIGHT' }];
    const defaultWithParents = buildScriptGenerationPrompt({
      ...baseOpts,
      linkedParents: linked,
    });
    const explicitMerge = buildScriptGenerationPrompt({
      ...baseOpts,
      params: { ...baseOpts.params, mode: 'merge' },
      linkedParents: linked,
    });
    expect(defaultWithParents).toBe(explicitMerge);
    expect(defaultWithParents).toContain('Act I Draft');
    expect(defaultWithParents).toContain('INT. HARBOR - NIGHT');
  });
});

// ── 7. lib/pipeline/clusterLayout.ts ─────────────────────────────────────────

describe('lib/pipeline/clusterLayout.ts — topological columns, packing, resizing & obstacle placement', () => {
  it('[BB-24] clusterColumns enforces topological left-to-right ordering, ignores foreign edges, and terminates on cycles', () => {
    expect(clusterColumns([], [])).toEqual([]);

    const ids = ['a', 'b', 'c', 'd', 'e'];
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'd' },
      { from: 'c', to: 'd' },
      { from: 'outside-in', to: 'a' },
      { from: 'd', to: 'outside-out' },
    ];

    const cols1 = clusterColumns(ids, edges);
    const cols2 = clusterColumns(ids, edges);
    expect(cols1).toEqual(cols2);

    const colOf = new Map<string, number>();
    cols1.forEach((col, ci) => col.forEach((id) => colOf.set(id, ci)));
    expect(colOf.size).toBe(ids.length);
    expect(cols1.flat().length).toBe(ids.length);

    // Zero-indegree (ignoring foreign edge) in column 0; downstream strictly right of upstream
    expect(colOf.get('a')).toBe(0);
    expect(colOf.get('e')).toBe(0);
    expect(colOf.get('b')!).toBeGreaterThan(colOf.get('a')!);
    expect(colOf.get('c')!).toBeGreaterThan(colOf.get('a')!);
    expect(colOf.get('d')!).toBeGreaterThan(colOf.get('b')!);
    expect(colOf.get('d')!).toBeGreaterThan(colOf.get('c')!);

    // Cyclic graph terminates and places every unique ID once
    const cyclicCols = clusterColumns(
      ['x', 'y', 'z'],
      [
        { from: 'x', to: 'y' },
        { from: 'y', to: 'z' },
        { from: 'z', to: 'x' },
      ],
    );
    expect(new Set(cyclicCols.flat())).toEqual(new Set(['x', 'y', 'z']));
    expect(cyclicCols.flat().length).toBe(3);
  });

  it('[BB-25] packCluster, minClusterSize, placeCluster, and resizeClusterFrame uphold padding, gap, and anchor invariants', () => {
    const emptyPack = packCluster([], []);
    expect(emptyPack.positions.size).toBe(0);
    expect(emptyPack.width).toBe(CLUSTER_PAD_X * 2);
    expect(emptyPack.height).toBe(CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM);
    expect(placeCluster([], [], { x: 0, y: 0, w: 500, h: 400 }).size).toBe(0);

    const ids = ['n1', 'n2', 'n3', 'n4'];
    const edges = [
      { from: 'n1', to: 'n2' },
      { from: 'n1', to: 'n3' },
      { from: 'n2', to: 'n4' },
      { from: 'n3', to: 'n4' },
    ];

    const packed = packCluster(ids, edges);
    const minSize = minClusterSize(ids, edges);
    expect(packed.positions.size).toBe(ids.length);
    expect(packed.width).toBeGreaterThanOrEqual(minSize.w);
    expect(packed.height).toBeGreaterThanOrEqual(minSize.h);

    // Derive single-node dimensions from a 1-node pack
    const single = packCluster(['solo'], []);
    const nodeW = single.width - CLUSTER_PAD_X * 2;
    const nodeH = single.height - CLUSTER_PAD_TOP - CLUSTER_PAD_BOTTOM;

    const frame: ClusterRect = { x: 100, y: 200, w: packed.width + 120, h: packed.height + 80 };
    const placed = placeCluster(ids, edges, frame);
    expect(placed.size).toBe(ids.length);

    for (const pos of placed.values()) {
      expect(pos.x).toBeGreaterThanOrEqual(frame.x + CLUSTER_PAD_X - 1e-6);
      expect(pos.y).toBeGreaterThanOrEqual(frame.y + CLUSTER_PAD_TOP - 1e-6);
      expect(pos.x + nodeW).toBeLessThanOrEqual(frame.x + frame.w - CLUSTER_PAD_X + 1e-6);
      expect(pos.y + nodeH).toBeLessThanOrEqual(frame.y + frame.h - CLUSTER_PAD_BOTTOM + 1e-6);
    }

    // Column gap and row gap meet minimum thresholds
    const gapX = placed.get('n2')!.x - (placed.get('n1')!.x + nodeW);
    expect(gapX).toBeGreaterThanOrEqual(CLUSTER_GAP_MIN_X - 1e-6);
    const rowYDiff = Math.abs(placed.get('n3')!.y - placed.get('n2')!.y) - nodeH;
    expect(rowYDiff).toBeGreaterThanOrEqual(CLUSTER_GAP_MIN_Y - 1e-6);

    // resizeClusterFrame anchors opposite edge and clamps at min
    const shrunkW = resizeClusterFrame(frame, 'w', 10000, 0, minSize);
    expect(shrunkW.w).toBe(minSize.w);
    expect(shrunkW.x + shrunkW.w).toBeCloseTo(frame.x + frame.w, 6);

    const shrunkN = resizeClusterFrame(frame, 'n', 0, 10000, minSize);
    expect(shrunkN.h).toBe(minSize.h);
    expect(shrunkN.y + shrunkN.h).toBeCloseTo(frame.y + frame.h, 6);
  });

  it('[BB-26] plateAround wraps node origins with exact padding and findClusterOrigin avoids obstacles', () => {
    // Empty points must not return Infinity or NaN
    const emptyPlate = plateAround([]);
    expect(Number.isFinite(emptyPlate.x)).toBe(true);
    expect(Number.isFinite(emptyPlate.y)).toBe(true);
    expect(Number.isFinite(emptyPlate.w)).toBe(true);
    expect(Number.isFinite(emptyPlate.h)).toBe(true);

    const single = packCluster(['solo'], []);
    const nodeW = single.width - CLUSTER_PAD_X * 2;
    const nodeH = single.height - CLUSTER_PAD_TOP - CLUSTER_PAD_BOTTOM;

    const pts = [
      { x: 100, y: 150 },
      { x: 450, y: 320 },
    ];
    const plate = plateAround(pts);
    expect(plate.x).toBe(100 - CLUSTER_PAD_X);
    expect(plate.y).toBe(150 - CLUSTER_PAD_TOP);
    expect(plate.w).toBe(450 + nodeW - 100 + CLUSTER_PAD_X * 2);
    expect(plate.h).toBe(320 + nodeH - 150 + CLUSTER_PAD_TOP + CLUSTER_PAD_BOTTOM);

    // Clear canvas places centered at requested center
    const clear = findClusterOrigin({ x: 500, y: 400 }, 300, 200, []);
    expect(clear).toEqual({ x: 350, y: 300 });

    // Obstacle at center forces non-overlapping placement
    const obstacle: ClusterRect = { x: 300, y: 250, w: 400, h: 300 };
    const placed = findClusterOrigin({ x: 500, y: 400 }, 300, 200, [obstacle]);
    const overlaps =
      placed.x < obstacle.x + obstacle.w &&
      placed.x + 300 > obstacle.x &&
      placed.y < obstacle.y + obstacle.h &&
      placed.y + 200 > obstacle.y;
    expect(overlaps).toBe(false);
  });
});

// ── 8. lib/pipeline/layerTree.ts ─────────────────────────────────────────────

describe('lib/pipeline/layerTree.ts — hierarchical tree, mutations & drag/keyboard targeting', () => {
  it('[BB-27] buildLayerTree and flattenVisibleRows reverse flat bottom-to-top order, apply collapse overrides, and break cycles', () => {
    // Bottom -> top flat order: bg, c1, c2, grp, top
    const layers: AssetLayer[] = [
      makeLayer('bg'),
      makeLayer('c1', { parentId: 'grp' }),
      makeLayer('c2', { parentId: 'grp' }),
      makeGroupLayer('grp', { collapsed: false }),
      makeLayer('top'),
    ];

    const tree = buildLayerTree(layers);
    expect(tree.map((n) => n.layer.id)).toEqual(['top', 'grp', 'bg']);
    expect(tree[1].children.map((n) => n.layer.id)).toEqual(['c2', 'c1']);
    expect(tree[1].children.every((n) => n.depth === 1)).toBe(true);

    const openRows = flattenVisibleRows(tree);
    expect(openRows.map((r) => r.layer.id)).toEqual(['top', 'grp', 'c2', 'c1', 'bg']);
    expect(openRows[1].hasChildren).toBe(true);
    expect(openRows[2].parentId).toBe('grp');
    expect(openRows[2].indexInParent).toBe(0);
    expect(openRows[2].siblingCount).toBe(2);

    const collapsedRows = flattenVisibleRows(tree, { grp: true });
    expect(collapsedRows.map((r) => r.layer.id)).toEqual(['top', 'grp', 'bg']);
    expect(collapsedRows[1].hasChildren).toBe(true);

    // Duplicate IDs (first wins), orphan parentId, and corrupt parent cycle terminate cleanly
    const corrupt: AssetLayer[] = [
      makeLayer('dup', { name: 'First' }),
      makeLayer('dup', { name: 'Second' }),
      makeLayer('orphan', { parentId: 'non-existent' }),
      makeGroupLayer('gA', { parentId: 'gB' }),
      makeGroupLayer('gB', { parentId: 'gA' }),
    ];
    const corruptTree = buildLayerTree(corrupt);
    const corruptRows = flattenVisibleRows(corruptTree);
    const dupRow = corruptRows.find((r) => r.layer.id === 'dup');
    expect(dupRow?.layer.name).toBe('First');
    expect(corruptRows.filter((r) => r.layer.id === 'dup')).toHaveLength(1);
    expect(corruptRows.find((r) => r.layer.id === 'orphan')?.depth).toBe(0);
    expect(corruptRows.some((r) => r.layer.id === 'gA')).toBe(true);
    expect(corruptRows.some((r) => r.layer.id === 'gB')).toBe(true);
  });

  it('[BB-28] groupLayers -> descendantIds -> ungroup forms a clean round-trip and refuses invalid edits by reference', () => {
    const initial: AssetLayer[] = [
      makeLayer('a'),
      makeLayer('b'),
      makeLayer('c'),
      makeLayer('d'),
    ];
    const snapshot = structuredClone(initial);

    const group = makeGroupLayer('g1');
    const grouped = groupLayers(initial, ['b', 'c'], group);

    // Caller array and items are unmutated
    expect(initial).toEqual(snapshot);

    // Descendants strictly exclude the group itself
    expect(descendantIds(grouped, 'g1')).toEqual(new Set(['b', 'c']));
    expect(descendantIds(grouped, 'a')).toEqual(new Set());
    expect(descendantIds(grouped, 'unknown')).toEqual(new Set());

    // Flat order has group immediately after its subtree
    expect(grouped.map((l) => l.id)).toEqual(['a', 'b', 'c', 'g1', 'd']);

    // Ungroup promotes children in-place and restores original flat order
    const ungrouped = ungroup(grouped, 'g1');
    expect(ungrouped.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(ungrouped.every((l) => l.parentId === undefined)).toBe(true);

    // Invalid edits return the exact original array reference
    expect(groupLayers(initial, ['a'], makeLayer('not-a-group'))).toBe(initial);
    expect(groupLayers(initial, ['a'], makeGroupLayer('a'))).toBe(initial);
    expect(groupLayers(initial, ['missing'], makeGroupLayer('g2'))).toBe(initial);
    expect(ungroup(initial, 'a')).toBe(initial);
    expect(ungroup(initial, 'missing')).toBe(initial);
  });

  it('[BB-29] moveLayers moves subtrees intact, preserves sibling draw order, and returns identical reference on refusals/no-ops', () => {
    const layers: AssetLayer[] = [
      makeLayer('a'),
      makeLayer('sub1', { parentId: 'gInner' }),
      makeGroupLayer('gInner'),
      makeGroupLayer('gTarget'),
      makeLayer('top'),
    ];
    const snapshot = structuredClone(layers);

    // Move gInner (with sub1) into gTarget
    const moved = moveLayers(layers, ['gInner'], { parentId: 'gTarget', index: 0 });
    expect(layers).toEqual(snapshot);
    expect(moved).not.toBe(layers);
    expect(descendantIds(moved, 'gTarget')).toEqual(new Set(['gInner', 'sub1']));
    expect(moved.find((l) => l.id === 'gInner')?.parentId).toBe('gTarget');
    expect(moved.find((l) => l.id === 'sub1')?.parentId).toBe('gInner');

    // Refusals return exact input reference
    expect(moveLayers(moved, ['gTarget'], { parentId: 'gTarget', index: 0 })).toBe(moved);
    expect(moveLayers(moved, ['gTarget'], { parentId: 'gInner', index: 0 })).toBe(moved);
    expect(moveLayers(moved, ['a'], { parentId: 'top', index: 0 })).toBe(moved); // non-group parent
    expect(moveLayers(moved, ['a'], { parentId: 'ghost', index: 0 })).toBe(moved);
    expect(moveLayers(moved, [], { parentId: undefined, index: 0 })).toBe(moved);

    // No-op move (top is already root display index 0) returns exact reference
    expect(moveLayers(layers, ['top'], { parentId: undefined, index: 0 })).toBe(layers);
  });

  it('[BB-30] duplicateLayers deep-copies subtrees with remapped parentIds and removeLayers removes entire subtrees', () => {
    const layers: AssetLayer[] = [
      makeLayer('bg'),
      makeLayer('child', { name: 'Subject', parentId: 'grp' }),
      makeGroupLayer('grp', { name: 'Hero Group' }),
    ];
    let seq = 1;
    const makeId = () => `copy-${seq++}`;

    // No valid IDs => identical reference and empty newIds
    const noopDup = duplicateLayers(layers, ['missing'], makeId, 5000);
    expect(noopDup.layers).toBe(layers);
    expect(noopDup.newIds).toEqual([]);

    const { layers: duped, newIds } = duplicateLayers(layers, ['grp'], makeId, 5000);
    expect(newIds).toHaveLength(1);
    const copiedGroupId = newIds[0];
    const copiedGroup = duped.find((l) => l.id === copiedGroupId)!;
    expect(copiedGroup.name).toBe('Hero Group copy');
    expect(copiedGroup.createdAt).toBe(5000);
    expect(copiedGroup.updatedAt).toBe(5000);

    const copiedDescendants = [...descendantIds(duped, copiedGroupId)];
    expect(copiedDescendants).toHaveLength(1);
    const copiedChild = duped.find((l) => l.id === copiedDescendants[0])!;
    // Nested descendant keeps original name without " copy" suffix and remaps parentId
    expect(copiedChild.name).toBe('Subject');
    expect(copiedChild.parentId).toBe(copiedGroupId);
    expect(copiedChild.createdAt).toBe(5000);

    // Display order places copy immediately above original group
    const topIds = buildLayerTree(duped).map((n) => n.layer.id);
    expect(topIds.indexOf(copiedGroupId)).toBe(topIds.indexOf('grp') - 1);

    // removeLayers removes the copied group AND its descendant
    const cleaned = removeLayers(duped, [copiedGroupId]);
    expect(cleaned.map((l) => l.id)).toEqual(layers.map((l) => l.id));
    expect(removeLayers(layers, ['missing'])).toBe(layers);
  });

  it('[BB-31] rowDropTarget, nudgeTarget, and outdentTarget compose accurately with moveLayers', () => {
    const layers: AssetLayer[] = [
      makeLayer('bottom'),
      makeLayer('c1', { parentId: 'grp' }),
      makeLayer('c2', { parentId: 'grp' }),
      makeGroupLayer('grp', { collapsed: false }),
      makeLayer('top'),
    ];
    const rows = flattenVisibleRows(buildLayerTree(layers));
    const grpRow = rows.find((r) => r.layer.id === 'grp')!;
    const c1Row = rows.find((r) => r.layer.id === 'c1')!;
    const bottomRow = rows.find((r) => r.layer.id === 'bottom')!;

    // Group drop zones
    expect(rowDropTarget(grpRow, 0.1, rows)?.zone).toBe('before');
    expect(rowDropTarget(grpRow, 0.5, rows)).toMatchObject({
      parentId: 'grp',
      index: 0,
      zone: 'into',
      depth: grpRow.depth + 1,
    });
    expect(rowDropTarget(grpRow, 0.9, rows)).toMatchObject({
      parentId: 'grp',
      index: 0,
      zone: 'after',
      depth: grpRow.depth + 1,
    });

    // Non-group drop zones & self/descendant blocking
    expect(rowDropTarget(bottomRow, 0.2, rows)?.zone).toBe('before');
    expect(rowDropTarget(bottomRow, 0.8, rows)?.zone).toBe('after');
    expect(rowDropTarget(c1Row, 0.5, rows, ['grp'])).toBeNull();

    // nudgeTarget boundary & execution via moveLayers
    expect(nudgeTarget(layers, ['top'], 'up')).toBeNull();
    expect(nudgeTarget(layers, ['bottom'], 'down')).toBeNull();
    const nudgeUp = nudgeTarget(layers, ['bottom'], 'up');
    expect(nudgeUp).not.toBeNull();
    const nudged = moveLayers(layers, ['bottom'], nudgeUp!);
    const rootOrderAfterNudge = buildLayerTree(nudged).map((n) => n.layer.id);
    expect(rootOrderAfterNudge).toEqual(['top', 'bottom', 'grp']);

    // outdentTarget lifts nested child above its enclosing group; null at root
    expect(outdentTarget(layers, ['top'])).toBeNull();
    const outdent = outdentTarget(layers, ['c1']);
    expect(outdent).not.toBeNull();
    const outdented = moveLayers(layers, ['c1'], outdent!);
    expect(outdented.find((l) => l.id === 'c1')?.parentId).toBeUndefined();
    const rootOrderAfterOutdent = buildLayerTree(outdented).map((n) => n.layer.id);
    expect(rootOrderAfterOutdent.indexOf('c1')).toBe(rootOrderAfterOutdent.indexOf('grp') - 1);
  });
});

// ── 9. lib/pipeline/nodeSizing.ts ────────────────────────────────────────────

describe('lib/pipeline/nodeSizing.ts — defaults, handle resizing & optimal sizing', () => {
  it('[BB-32] nodeSize and minNodeSize honor explicit dimensions, free-script defaults, and readability bounds', () => {
    expect(nodeSize({ type: 'script-gen', inLane: false })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_FREE_SCRIPT_H,
    });
    expect(nodeSize({ type: 'script-gen', inLane: true })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_NODE_H,
    });
    expect(nodeSize({ type: 'image-gen', width: 412.6, height: 300.2 })).toEqual({
      w: 413,
      h: 300,
    });
    expect(nodeSize({ type: 'image-gen', width: -10, height: NaN })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_NODE_H,
    });

    for (const title of ['A', 'Storyboard Frame', 'A very long node title that exceeds twenty characters']) {
      const min = minNodeSize({ type: 'script-gen', title });
      expect(Number.isInteger(min.w) && Number.isInteger(min.h)).toBe(true);
      expect(min.w).toBeGreaterThanOrEqual(204);
      expect(min.w).toBeLessThanOrEqual(DEFAULT_NODE_W);
      expect(min.h).toBeGreaterThan(0);
    }
  });

  it('[BB-33] computeResizedRect anchors opposite edges across all 8 handles, clamps bounds, and preserves aspect ratio when locked', () => {
    const orig = { x: 100, y: 200, w: 400, h: 300 };
    const origCopy = { ...orig };
    const minSize = { w: 220, h: 160 };
    const handles: ResizeHandle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

    for (const handle of handles) {
      const resized = computeResizedRect(orig, handle, 40, -30, minSize, false);
      expect(orig).toEqual(origCopy);
      expect(Number.isInteger(resized.w) && Number.isInteger(resized.h)).toBe(true);
      expect(resized.w).toBeGreaterThanOrEqual(minSize.w);
      expect(resized.w).toBeLessThanOrEqual(MAX_NODE_W);
      expect(resized.h).toBeGreaterThanOrEqual(minSize.h);
      expect(resized.h).toBeLessThanOrEqual(MAX_NODE_H);

      if (handle.includes('w')) {
        expect(resized.x + resized.w).toBe(orig.x + orig.w);
      } else {
        expect(resized.x).toBe(orig.x);
      }
      if (handle.includes('n')) {
        expect(resized.y + resized.h).toBe(orig.y + orig.h);
      } else {
        expect(resized.y).toBe(orig.y);
      }
    }

    // Clamping to MAX_NODE_W / MAX_NODE_H still preserves west/north anchors
    const maxNW = computeResizedRect(orig, 'nw', -5000, -5000, minSize, false);
    expect(maxNW.w).toBe(MAX_NODE_W);
    expect(maxNW.h).toBe(MAX_NODE_H);
    expect(maxNW.x + maxNW.w).toBe(orig.x + orig.w);
    expect(maxNW.y + maxNW.h).toBe(orig.y + orig.h);

    // Aspect lock on corner handle preserves w/h ratio while anchoring opposite corner
    const lockedSE = computeResizedRect(orig, 'se', 120, 10, minSize, true);
    expect(lockedSE.x).toBe(orig.x);
    expect(lockedSE.y).toBe(orig.y);
    expect(lockedSE.w / lockedSE.h).toBeCloseTo(orig.w / orig.h, 1);

    const lockedNW = computeResizedRect(orig, 'nw', -80, -10, minSize, true);
    expect(lockedNW.x + lockedNW.w).toBe(orig.x + orig.w);
    expect(lockedNW.y + lockedNW.h).toBe(orig.y + orig.h);
    expect(lockedNW.w / lockedNW.h).toBeCloseTo(orig.w / orig.h, 1);
  });

  it('[BB-34] computeOptimalNodeSize respects empty defaults, image orientation, and script reading bounds', () => {
    const freeScript = { type: 'script-gen', title: 'Screenplay', inLane: false };
    const laneImage = { type: 'image-gen', title: 'Key Visual', inLane: true };

    expect(computeOptimalNodeSize(freeScript, { hasContent: false })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_FREE_SCRIPT_H,
    });
    expect(computeOptimalNodeSize(laneImage, { hasContent: false })).toEqual({
      w: DEFAULT_NODE_W,
      h: DEFAULT_NODE_H,
    });

    const minImg = minNodeSize(laneImage);
    const wide = computeOptimalNodeSize(laneImage, {
      hasContent: true,
      imageNaturalW: 1920,
      imageNaturalH: 1080,
    });
    const tall = computeOptimalNodeSize(laneImage, {
      hasContent: true,
      imageNaturalW: 1080,
      imageNaturalH: 1920,
    });

    for (const s of [wide, tall]) {
      expect(s.w).toBeGreaterThanOrEqual(minImg.w);
      expect(s.w).toBeLessThanOrEqual(MAX_NODE_W);
      expect(s.h).toBeGreaterThanOrEqual(minImg.h);
      expect(s.h).toBeLessThanOrEqual(MAX_NODE_H);
    }
    expect(wide.w / wide.h).toBeGreaterThan(tall.w / tall.h);

    const minScript = minNodeSize(freeScript);
    const scriptOpt = computeOptimalNodeSize(freeScript, {
      hasContent: true,
      textMaxLinePx: 900,
      textScrollHeight: 1400,
    });
    expect(scriptOpt.w).toBeGreaterThanOrEqual(minScript.w);
    expect(scriptOpt.w).toBeLessThanOrEqual(540);
    expect(scriptOpt.h).toBeGreaterThanOrEqual(minScript.h);
    expect(scriptOpt.h).toBeLessThanOrEqual(620);
  });
});

// ── 10. lib/workspace/globalPath.ts ──────────────────────────────────────────

describe('lib/workspace/globalPath.ts — platform detection, path algebra & asset grouping', () => {
  it('[BB-35] detectClientPlatform enforces OS priority and drives mobile/separator/placeholder helpers', () => {
    expect(detectClientPlatform('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe('android');
    expect(detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 'iPhone', 5)).toBe('ios');
    // iPadOS reports Macintosh + maxTouchPoints > 1
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 'MacIntel', 5)).toBe('ios');
    expect(detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64)', 'Win32', 0)).toBe('windows');
    expect(detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', 'MacIntel', 0)).toBe('mac');
    expect(detectClientPlatform('Mozilla/5.0 (X11; Linux x86_64)', 'Linux x86_64', 0)).toBe('linux');
    expect(detectClientPlatform('', '', 0)).toBe('unknown');

    const platforms: ClientPlatform[] = ['windows', 'mac', 'linux', 'ios', 'android', 'unknown'];
    for (const p of platforms) {
      expect(isMobilePlatform(p)).toBe(p === 'ios' || p === 'android');
      expect(preferredSeparator(p)).toBe(p === 'windows' ? '\\' : '/');
      expect(pathPlaceholderForPlatform(p).trim().length).toBeGreaterThan(0);
    }
  });

  it('[BB-36] normalizePathInput is idempotent across all path forms and underpins equality/prefix/classification semantics', () => {
    const cases: Array<[string, string]> = [
      ['', '/projects'],
      ['   ', '/projects'],
      ['"\\\\server\\share\\a\\"', '//server/share/a'],
      ['c:\\foo\\bar\\', 'C:/foo/bar'],
      ['c:', 'C:/'],
      ['local://Folder\\Sub/', 'local://Folder/Sub'],
      ['local://', '/projects'],
      ['~', '~'],
      ['~/a\\b/', '~/a/b'],
      ['projects/my-film/', '/projects/my-film'],
      ['/', '/'],
    ];

    for (const [input, expected] of cases) {
      const norm = normalizePathInput(input);
      expect(norm).toBe(expected);
      expect(normalizePathInput(norm)).toBe(norm);
    }

    expect(isWindowsPath('  "C:\\Users\\Studio" ')).toBe(true);
    expect(isWindowsPath('//server/share/film')).toBe(true);
    expect(isWindowsPath('/Users/alice/film')).toBe(false);

    // Virtual workspace roots vs global OS paths
    for (const virtual of ['/projects', '/imports', '/library', '/prompts', '/generated', '/unassigned', '/projects/demo']) {
      expect(isGlobalOsPath(virtual)).toBe(false);
    }
    for (const global of ['local://Studio', 'C:/Work', '//server/share', '~', '~/Art', '/', '/Users/alice/Art']) {
      expect(isGlobalOsPath(global)).toBe(true);
    }

    expect(isDefaultProjectsRoot('', '/Users/alice/Ars')).toBe(true);
    expect(isDefaultProjectsRoot('/projects', '/Users/alice/Ars')).toBe(true);
    expect(isDefaultProjectsRoot('/Users/alice/Ars', '/Users/alice/Ars')).toBe(true);
    expect(isDefaultProjectsRoot('/Users/alice/Ars/projects', '/Users/alice/Ars')).toBe(true);
    expect(isDefaultProjectsRoot('/Users/alice/Other', '/Users/alice/Ars')).toBe(false);

    // Case sensitivity and segment-boundary prefix semantics
    expect(pathsEqual('c:\\Art\\Film\\', 'C:/art/film')).toBe(true);
    expect(pathsEqual('/Users/Alice/Film', '/Users/alice/Film')).toBe(false);
    expect(pathStartsWith('/projects/ab', '/projects/a')).toBe(false);
    expect(pathStartsWith('/projects/a/b', '/projects/a')).toBe(true);
    expect(pathStartsWith('/projects/a', '/projects/a')).toBe(true);
    expect(pathStartsWith('C:/Work/Sub/File', 'c:\\work')).toBe(true);
  });

  it('[BB-37] joinCanonicalPath, parseBreadcrumbs, parentPathOf, and formatDisplayPath compose cleanly across path families', () => {
    expect(joinCanonicalPath('/', 'Users', 'alice\\shots')).toBe('/Users/alice/shots');
    expect(joinCanonicalPath('C:/', 'Work\\Act1', 'Scene2')).toBe('C:/Work/Act1/Scene2');

    const paths = [
      '/Users/alice/Film/Shots',
      'C:/Work/Film',
      '//server/share/sub/dir',
      'local://Studio/Act1',
      '~/Projects/One',
    ];

    for (const p of paths) {
      const crumbs = parseBreadcrumbs(p);
      expect(crumbs.length).toBeGreaterThan(0);
      expect(crumbs[crumbs.length - 1].path).toBe(normalizePathInput(p));
    }

    // Parent traversal reaches null at documented roots
    expect(parentPathOf('/')).toBeNull();
    expect(parentPathOf('~')).toBeNull();
    expect(parentPathOf('/projects')).toBeNull();
    expect(parentPathOf('C:/')).toBeNull();
    expect(parentPathOf('//server/share')).toBeNull();
    expect(parentPathOf('local://Studio')).toBe('/projects');
    expect(parentPathOf('/Users/alice/Film')).toBe('/Users/alice');

    // Display formatting
    expect(formatDisplayPath('C:/Work/Film', 'mac', true)).toBe('C:\\Work\\Film\\');
    expect(formatDisplayPath('C:/Work/Film', 'mac', false)).toBe('C:\\Work\\Film');
    expect(formatDisplayPath('local://Studio/Act1', 'windows', false)).toBe('Studio\\Act1');
    expect(formatDisplayPath('local://Studio/Act1', 'mac', true)).toBe('Studio/Act1/');
    expect(formatDisplayPath('/', 'windows', true)).toBe('/');
  });

  it('[BB-38] virtualProjectPath, resolveProjectDisplayPath, and projectMatchesPath obey priority and scope matching rules', () => {
    const pNamed: PathProjectRef = { id: 'p-1', name: 'Solar Odyssey' };
    const vPath = virtualProjectPath(pNamed);
    expect(vPath).toMatch(/^\/projects\/.+$/);
    const slug = vPath.slice('/projects/'.length);

    expect(virtualProjectPath({ name: '   ' })).toBe('/projects/untitled-project');
    expect(virtualProjectPath({ name: 'Ignored', folderPath: 'projects/custom-dir/' })).toBe(
      '/projects/custom-dir',
    );

    // Priority: (1) project.globalPath > (2) activeGlobalRoot + slug > (3) virtualProjectPath
    const withGlobal: PathProjectRef = {
      id: 'p-2',
      name: 'Solar Odyssey',
      globalPath: '/Users/alice/Dedicated/Solar',
    };
    expect(resolveProjectDisplayPath(withGlobal, '/Users/alice/Root', 'mac')).toBe(
      formatDisplayPath('/Users/alice/Dedicated/Solar', 'mac', true),
    );
    expect(resolveProjectDisplayPath(pNamed, '/Users/alice/Root', 'mac')).toBe(
      formatDisplayPath(joinCanonicalPath('/Users/alice/Root', slug), 'mac', true),
    );
    expect(resolveProjectDisplayPath(pNamed, '/projects', 'mac')).toBe(
      formatDisplayPath(vPath, 'mac', true),
    );

    // projectMatchesPath across default root, virtual project path, and global OS path
    expect(
      projectMatchesPath(pNamed, '/projects', { workspaceRoot: '/Users/alice/Ars' }),
    ).toBe(true);
    expect(
      projectMatchesPath(withGlobal, '/projects', { workspaceRoot: '/Users/alice/Ars' }),
    ).toBe(false);
    expect(projectMatchesPath(pNamed, vPath)).toBe(true);
    expect(projectMatchesPath(pNamed, `/projects/${pNamed.id}`)).toBe(true);
    expect(projectMatchesPath(withGlobal, '/Users/alice/Dedicated')).toBe(true);
    expect(
      projectMatchesPath(pNamed, '/Users/alice/External', {
        discoveredIds: new Set([pNamed.id]),
      }),
    ).toBe(true);
  });

  it('[BB-39] groupAssetsByProjectAndPath conserves all assets and enforces kind, recency, title, and subpath ordering', () => {
    const projects: PathProjectRef[] = [
      { id: 'proj-alpha', name: 'Alpha Film', folderPath: '/projects/alpha-film' },
      { id: 'proj-beta', name: 'Beta Film', folderPath: '/projects/beta-film' },
      { id: 'proj-gamma', name: 'Gamma Film', folderPath: '/projects/gamma-film' },
    ];

    const assets = [
      makePlacedAsset('a1', 'canvas://proj-alpha/shots/z_frame.png', 2000),
      makePlacedAsset('a2', 'canvas://proj-alpha/boards/a_board.png', 1500),
      makePlacedAsset('a3', '/projects/beta-film/renders/r1.png', 3000),
      makePlacedAsset('a4', '/generated/g1.png', 2000, { metadata: { projectIds: ['proj-gamma'] } }),
      makePlacedAsset('a5', '/library/refs/ref1.png', 4000),
      makePlacedAsset('a6', '/unassigned/loose.png', 5000),
    ];

    const assetsCopy = structuredClone(assets);
    const projectsCopy = structuredClone(projects);

    const groups1 = groupAssetsByProjectAndPath(assets, projects, { os: 'mac' });
    const groups2 = groupAssetsByProjectAndPath(assets, projects, { os: 'mac' });

    // Deterministic & non-mutating
    expect(groups1).toEqual(groups2);
    expect(assets).toEqual(assetsCopy);
    expect(projects).toEqual(projectsCopy);

    // Conservation of total asset count
    const totalGrouped = groups1.reduce((sum, g) => sum + g.assets.length, 0);
    expect(totalGrouped).toBe(assets.length);

    // Kind ordering: project -> workspace -> unassigned
    const kindRank = { project: 0, workspace: 1, unassigned: 2 } as const;
    for (let i = 1; i < groups1.length; i++) {
      expect(kindRank[groups1[i].kind]).toBeGreaterThanOrEqual(kindRank[groups1[i - 1].kind]);
    }

    // Within project groups: Beta (max modifiedAt 3000) first, then Alpha (2000) before Gamma (2000) alphabetically
    const projectGroups = groups1.filter((g) => g.kind === 'project');
    expect(projectGroups.map((g) => g.projectId)).toEqual([
      'proj-beta',
      'proj-alpha',
      'proj-gamma',
    ]);

    // Subpaths within each group sorted alphabetically by path
    for (const g of groups1) {
      const subPaths = g.subpaths.map((s) => s.path);
      const sorted = [...subPaths].sort((a, b) => a.localeCompare(b));
      expect(subPaths).toEqual(sorted);
    }
  });
});

// ── 11. lib/search/fileSuggestions.ts ────────────────────────────────────────

describe('lib/search/fileSuggestions.ts — ancestor extraction, ranking & limit caps', () => {
  it('[BB-40] ancestorPaths extracts strict top-down folder prefixes and returns empty for top-level paths', () => {
    expect(ancestorPaths('/a/b/c/shot.png')).toEqual(['/a', '/a/b', '/a/b/c']);
    expect(ancestorPaths('/a/b')).toEqual(['/a']);
    expect(ancestorPaths('/a')).toEqual([]);
    expect(ancestorPaths('a')).toEqual([]);
    expect(ancestorPaths('')).toEqual([]);
  });

  it('[BB-41] suggestionGroups ranks prefix/label/thumbnail matches and propagates matched folders without mutating input', () => {
    const items: FileSearchInput[] = [
      // Nodes
      { id: 'n-mid', label: 'Refiner Shot', kind: 'node', text: 'shot' },
      { id: 'n-pre', label: 'Shot List', kind: 'node' },
      { id: 'n-text-only', label: 'Audio Mixer', kind: 'node', text: 'shot' },
      // Folders
      { id: 'f-hero', label: 'Shot Archive', kind: 'folder', path: '/shots' },
      { id: 'f-other', label: 'Audio', kind: 'folder', path: '/audio' },
      // Files
      { id: 'file-folder-child', label: 'frame_01.png', kind: 'image', path: '/shots/frame_01.png' },
      { id: 'file-text', label: 'notes.txt', kind: 'text', path: '/audio/notes.txt', text: 'best shot take' },
      { id: 'file-label', label: 'shot_hero.png', kind: 'image', path: '/audio/shot_hero.png' },
    ];
    const snapshot = structuredClone(items);

    // Blank query yields empty groups
    expect(suggestionGroups(items, '   ')).toEqual({ nodes: [], folders: [], files: [] });

    const res = suggestionGroups(items, '  SHOT ');
    expect(items).toEqual(snapshot);

    // Nodes: prefix match outranks mid-string; text-only node excluded
    expect(res.nodes.map((n) => n.id)).toEqual(['n-pre', 'n-mid']);

    // Files: label match > text match > folder-child match
    expect(res.files.map((f) => f.id)).toEqual([
      'file-label',
      'file-text',
      'file-folder-child',
    ]);

    // Folders: both label-matched folder and folder containing matched files appear
    const folderIds = res.folders.map((f) => f.id);
    expect(folderIds).toContain('f-hero');
    expect(folderIds).toContain('f-other');

    // Short query (len <= 2) ranks items with thumbnail ahead of items without thumbnail
    const shortItems: FileSearchInput[] = [
      { id: 'no-thumb', label: 'sh_alpha.png', kind: 'image', path: '/a/sh_alpha.png' },
      {
        id: 'with-thumb',
        label: 'sh_beta.png',
        kind: 'image',
        path: '/a/sh_beta.png',
        thumbnail: '/thumbs/b.jpg',
      },
    ];
    const shortRes = suggestionGroups(shortItems, 'sh');
    expect(shortRes.files[0].id).toBe('with-thumb');
  });

  it('[BB-42] suggestionGroups deduplicates IDs and enforces default, custom, and zero/negative limits deterministically', () => {
    const items: FileSearchInput[] = [];
    for (let i = 0; i < 30; i++) {
      items.push({ id: `node-${i}`, label: `Scene Node ${i}`, kind: 'node' });
    }
    // Duplicate node & file IDs
    items.push({ id: 'node-0', label: 'Scene Node 0 Duplicate', kind: 'node' });

    for (let i = 0; i < 10; i++) {
      items.push({ id: `folder-${i}`, label: `Scene Folder ${i}`, kind: 'folder', path: `/scene-${i}` });
    }
    for (let i = 0; i < 15; i++) {
      items.push({ id: `file-${i}`, label: `scene_${i}.png`, kind: 'image', path: `/scene-0/scene_${i}.png` });
    }
    items.push({ id: 'file-0', label: 'scene_0_dup.png', kind: 'image', path: '/scene-0/scene_0_dup.png' });

    const def1 = suggestionGroups(items, 'scene');
    const def2 = suggestionGroups(items, 'scene');
    expect(def1).toEqual(def2);

    // Default caps: nodes <= 24, folders <= 6, files <= 8
    expect(def1.nodes.length).toBeLessThanOrEqual(24);
    expect(def1.folders.length).toBeLessThanOrEqual(6);
    expect(def1.files.length).toBeLessThanOrEqual(8);

    // Deduplicated IDs
    expect(new Set(def1.nodes.map((x) => x.id)).size).toBe(def1.nodes.length);
    expect(new Set(def1.files.map((x) => x.id)).size).toBe(def1.files.length);

    // Custom caps and zero/negative caps
    const capped = suggestionGroups(items, 'scene', { nodes: 3, files: 2 });
    expect(capped.nodes.length).toBe(3);
    expect(capped.files.length).toBe(2);

    const zeroCapped = suggestionGroups(items, 'scene', { nodes: 0, files: -5 });
    expect(zeroCapped.nodes).toEqual([]);
    expect(zeroCapped.files).toEqual([]);
  });
});

// ── 12. lib/security/safePath.ts ─────────────────────────────────────────────

describe('lib/security/safePath.ts — identifier guards & directory confinement', () => {
  it('[BB-43] isSafeId and isSafeAssetKey enforce exact character, length, and traversal boundaries', () => {
    // isSafeId: 1..128, starts with [A-Za-z0-9], contains only [A-Za-z0-9_-]
    expect(isSafeId('a')).toBe(true);
    expect(isSafeId('A9_id-123')).toBe(true);
    expect(isSafeId('a'.repeat(128))).toBe(true);
    expect(isSafeId('a'.repeat(129))).toBe(false);
    expect(isSafeId('')).toBe(false);
    expect(isSafeId('-leading')).toBe(false);
    expect(isSafeId('_leading')).toBe(false);
    expect(isSafeId('has.dot')).toBe(false);
    expect(isSafeId('..')).toBe(false);
    expect(isSafeId('a/b')).toBe(false);
    expect(isSafeId(null)).toBe(false);

    // isSafeAssetKey: 1..201, starts with [A-Za-z0-9], [A-Za-z0-9._-], no '..'
    expect(isSafeAssetKey('frame_01.png')).toBe(true);
    expect(isSafeAssetKey('a'.repeat(201))).toBe(true);
    expect(isSafeAssetKey('a'.repeat(202))).toBe(false);
    expect(isSafeAssetKey('.hidden.png')).toBe(false);
    expect(isSafeAssetKey('bad..name.png')).toBe(false);
    expect(isSafeAssetKey('sub/file.png')).toBe(false);
    expect(isSafeAssetKey('sub\\file.png')).toBe(false);
    expect(isSafeAssetKey('has space.png')).toBe(false);
    expect(isSafeAssetKey(undefined)).toBe(false);
  });

  it('[BB-44] resolveInside confines nested paths, supports root base, and rejects traversal/sibling/NUL escapes with UnsafePathError', () => {
    const base = '/tmp/ars-workspace';
    expect(resolveInside(base)).toBe(path.resolve(base));
    expect(resolveInside(base, '.')).toBe(path.resolve(base));
    expect(resolveInside(base, 'projects', 'film-1', 'shot.png')).toBe(
      path.resolve(base, 'projects', 'film-1', 'shot.png'),
    );

    // Root base '/' must allow paths directly under '/'
    expect(resolveInside('/', 'tmp', 'safe.png')).toBe(path.resolve('/', 'tmp', 'safe.png'));

    const attacks: string[][] = [
      ['..', 'secret.txt'],
      ['projects', '..', '..', 'etc', 'passwd'],
      ['/etc/passwd'],
      ['..', 'ars-workspace-evil', 'leak.png'],
      ['safe\0.png'],
    ];

    for (const parts of attacks) {
      try {
        resolveInside(base, ...parts);
        expect.unreachable(`Expected UnsafePathError for parts: ${JSON.stringify(parts)}`);
      } catch (err) {
        expect(err).toBeInstanceOf(UnsafePathError);
        expect((err as Error).name).toBe('UnsafePathError');
      }
    }
  });
});

// ── 13. lib/storage/reconcileRules.ts ────────────────────────────────────────

describe('lib/storage/reconcileRules.ts — sidecars, adoption planning & session guards', () => {
  it('[BB-45] sidecar naming, owner record serialization, cleanProjectId, and ownerOf precedence compose cleanly', () => {
    const sidecarName = ownerSidecarName('render_01.png');
    expect(sidecarName).toBe('.render_01.png.owner.json');
    expect(pictureOfSidecar(sidecarName)).toBe('render_01.png');
    expect(pictureOfSidecar('.owner.json')).toBeNull();
    expect(pictureOfSidecar('render_01.png')).toBeNull();
    expect(pictureOfSidecar('render_01.png.owner.json')).toBeNull();

    // Round-trip makeOwnerRecord -> JSON -> parseOwnerRecord
    const rec = makeOwnerRecord('proj:alpha-1', 1710000000);
    expect(rec).toEqual({
      version: OWNER_SIDECAR_VERSION,
      projectId: 'proj:alpha-1',
      createdAt: 1710000000,
    });
    expect(parseOwnerRecord(JSON.stringify(rec))).toEqual(rec);

    // Defaults missing version/createdAt; rejects malformed/invalid safely
    expect(parseOwnerRecord(JSON.stringify({ projectId: '  proj_2  ' }))).toEqual({
      version: OWNER_SIDECAR_VERSION,
      projectId: 'proj_2',
      createdAt: 0,
    });
    expect(parseOwnerRecord('{not valid json')).toBeNull();
    expect(parseOwnerRecord('[]')).toBeNull();
    expect(parseOwnerRecord(JSON.stringify({ projectId: '../escape' }))).toBeNull();

    // cleanProjectId validation
    expect(cleanProjectId('  proj:1.2_a-b  ')).toBe('proj:1.2_a-b');
    expect(cleanProjectId('bad..id')).toBeNull();
    expect(cleanProjectId('a'.repeat(201))).toBeNull();
    expect(cleanProjectId(42)).toBeNull();

    // ownerOf precedence: sidecar > indexRecord > null
    expect(ownerOf(rec, { projectId: 'other-proj' })).toBe('proj:alpha-1');
    expect(ownerOf(null, { projectId: '  index-proj  ' })).toBe('index-proj');
    expect(ownerOf(undefined, { projectId: '../bad' })).toBeNull();
  });

  it('[BB-46] projectsToAdopt and decideAdoption/planAdoption follow exact precedence without mutating caller state', () => {
    const incoming: ListedProject[] = [
      { id: 'p-known', name: 'Known', modifiedAt: 100 },
      { id: 'p-dismissed', name: 'Dismissed', modifiedAt: 200 },
      { id: '   ', name: 'Blank ID', modifiedAt: 300 },
      { id: ' p-new-1 ', name: '', modifiedAt: 0 },
      { id: 'p-new-1', name: 'Duplicate', modifiedAt: 999 },
      { id: 'p-new-2', name: 'Second Film', modifiedAt: 450 },
    ];
    const adoptedProjects = projectsToAdopt(['p-known'], ['p-dismissed'], incoming);
    expect(adoptedProjects).toEqual([
      { id: 'p-new-1', name: 'Untitled Project', modifiedAt: 0 },
      { id: 'p-new-2', name: 'Second Film', modifiedAt: 450 },
    ]);

    const listedNames = new Set(['already.png']);
    const ctx: AdoptionContext = {
      projectId: 'proj-A',
      projectGeneratedPath: '/projects/a/generated',
      libraryPath: '/library',
      listedNames,
    };

    // Single-item 4-step precedence
    expect(decideAdoption({ filename: 'already.png', ownerProjectId: 'proj-A' }, ctx)).toEqual({
      action: 'skip',
      reason: 'already-listed',
    });
    expect(decideAdoption({ filename: 'legacy.png', ownerProjectId: null }, ctx)).toEqual({
      action: 'library',
      folder: '/library',
    });
    expect(decideAdoption({ filename: 'mine.png', ownerProjectId: 'proj-A' }, ctx)).toEqual({
      action: 'adopt',
      folder: '/projects/a/generated',
    });
    expect(decideAdoption({ filename: 'theirs.png', ownerProjectId: 'proj-B' }, ctx)).toEqual({
      action: 'skip',
      reason: 'other-project',
    });

    // Sequential planAdoption deduplicates newly adopted/library filenames without mutating ctx.listedNames
    const batch: ScannedPicture[] = [
      { filename: 'already.png', ownerProjectId: 'proj-A' },
      { filename: 'mine.png', ownerProjectId: 'proj-A' },
      { filename: 'mine.png', ownerProjectId: 'proj-A' },
      { filename: 'legacy.png', ownerProjectId: undefined },
      { filename: 'legacy.png', ownerProjectId: null },
      { filename: 'theirs.png', ownerProjectId: 'proj-B' },
    ];
    const plan = planAdoption(batch, ctx);
    expect(plan).toEqual([
      { filename: 'already.png', decision: { action: 'skip', reason: 'already-listed' } },
      { filename: 'mine.png', decision: { action: 'adopt', folder: '/projects/a/generated' } },
      { filename: 'mine.png', decision: { action: 'skip', reason: 'already-listed' } },
      { filename: 'legacy.png', decision: { action: 'library', folder: '/library' } },
      { filename: 'legacy.png', decision: { action: 'skip', reason: 'already-listed' } },
      { filename: 'theirs.png', decision: { action: 'skip', reason: 'other-project' } },
    ]);
    expect(listedNames).toEqual(new Set(['already.png']));
  });

  it('[BB-47] createSessionGuard tracks claims across shared storage prefixes and falls back cleanly on null or throwing storage', () => {
    const backing = new Map<string, string>();
    const storage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
    };

    const g1 = createSessionGuard(storage, 'reconcile');
    expect(g1.done('proj-1')).toBe(false);
    // done() must not claim the key
    expect(g1.done('proj-1')).toBe(false);
    expect(g1.claim('proj-1')).toBe(true);
    expect(g1.done('proj-1')).toBe(true);
    expect(g1.claim('proj-1')).toBe(false);

    // Second guard with same storage & prefix sees claimed key; different prefix does not
    const g2 = createSessionGuard(storage, 'reconcile');
    expect(g2.done('proj-1')).toBe(true);
    expect(g2.claim('proj-1')).toBe(false);

    const gOtherPrefix = createSessionGuard(storage, 'other');
    expect(gOtherPrefix.done('proj-1')).toBe(false);
    expect(gOtherPrefix.claim('proj-1')).toBe(true);

    // Null storage and throwing storage never throw and deduplicate in memory
    const nullGuard = createSessionGuard(null, 'mem');
    expect(nullGuard.done('k')).toBe(false);
    expect(nullGuard.claim('k')).toBe(true);
    expect(nullGuard.done('k')).toBe(true);
    expect(nullGuard.claim('k')).toBe(false);

    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const safeGuard = createSessionGuard(throwingStorage, 'err');
    expect(safeGuard.done('x')).toBe(false);
    expect(safeGuard.claim('x')).toBe(true);
    expect(safeGuard.done('x')).toBe(true);
    expect(safeGuard.claim('x')).toBe(false);
  });
});

// ── 14. lib/sync/bundle.ts ───────────────────────────────────────────────────

describe('lib/sync/bundle.ts — canonical JSON, volatile-invariant digests & asset extraction', () => {
  it('[BB-48] canonicalJson is key-order independent at all depths and obeys undefined serialization rules', () => {
    const objA = {
      z: 1,
      a: { d: 4, b: [1, undefined, { y: 2, x: 3 }], c: undefined },
      m: undefined,
    };
    const objB = {
      a: { b: [1, undefined, { x: 3, y: 2 }], d: 4 },
      z: 1,
    };

    expect(canonicalJson(objA)).toBe(canonicalJson(objB));
    expect(canonicalJson([1, undefined, 2])).toBe('[1,null,2]');
    expect(canonicalJson(undefined)).toBe('null');
  });

  it('[BB-49] bundleDigestInput ignores volatile stamps, filters significant fields, and isStoredState validates envelopes', () => {
    const baseBundle: SyncBundle = {
      canvas: {
        viewport: { x: 10, y: 20, zoom: 1 },
        items: [{ id: 'i1', x: 0 }],
        savedAt: 1000,
        ephemeralUiFlag: true,
      },
      pipeline: {
        nodes: [{ id: 'n1' }],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        collapsedStages: ['audio'],
        scenes: [],
        paramTemplates: [],
        savedAt: 1000,
        projectName: 'Old Name',
      },
      fileState: {
        savedAt: 1000,
        projectId: 'proj-1',
        projectName: 'Old Name',
        folders: ['/shots'],
      },
    };

    const restampedBundle: SyncBundle = {
      canvas: {
        items: [{ x: 0, id: 'i1' }],
        viewport: { zoom: 1, y: 20, x: 10 },
        savedAt: 999999,
        ephemeralUiFlag: false,
      },
      pipeline: {
        paramTemplates: [],
        scenes: [],
        collapsedStages: ['audio'],
        viewport: { zoom: 1, y: 0, x: 0 },
        edges: [],
        nodes: [{ id: 'n1' }],
        savedAt: 999999,
        projectName: 'Renamed',
      },
      fileState: {
        folders: ['/shots'],
        savedAt: 999999,
        projectId: 'proj-2',
        projectName: 'Renamed',
      },
    };

    expect(bundleDigestInput(baseBundle)).toBe(bundleDigestInput(restampedBundle));

    // Changing a content-significant field changes the digest input
    const contentChanged: SyncBundle = {
      ...baseBundle,
      fileState: { ...(baseBundle.fileState as Record<string, unknown>), folders: ['/shots', '/audio'] },
    };
    expect(bundleDigestInput(contentChanged)).not.toBe(bundleDigestInput(baseBundle));

    // Empty bundle maps missing sections to null
    expect(bundleDigestInput({})).toBe(
      canonicalJson({ canvas: null, pipeline: null, fileState: null }),
    );

    // isStoredState validation
    expect(
      isStoredState({
        format: SYNC_FORMAT,
        hash: 'sha256-abc',
        bundle: baseBundle,
        pushedAt: '2026-12-04T00:00:00Z',
      }),
    ).toBe(true);
    expect(isStoredState({ format: 'wrong-format', hash: 'abc', bundle: {}, pushedAt: '' })).toBe(false);
    expect(isStoredState({ format: SYNC_FORMAT, hash: 123, bundle: {}, pushedAt: '' })).toBe(false);
    expect(isStoredState(null)).toBe(false);
    expect(isStoredState([])).toBe(false);
    expect(isStoredState('string')).toBe(false);
  });

  it('[BB-50] assetRefsOf extracts, normalizes, deduplicates, and safety-filters generated refs from tuple and object layouts', () => {
    expect(assetRefsOf({})).toEqual([]);
    expect(assetRefsOf({ fileState: { projectAssets: 'invalid' } })).toEqual([]);

    const tupleBundle: SyncBundle = {
      fileState: {
        projectAssets: [
          [
            'k1',
            {
              id: 'a1',
              name: 'Hero Render',
              thumbnail: '/generated/hero_01.png?cache=1#top',
              mimeType: 'image/png',
              metadata: { prompt: 'neon rain' },
            },
          ],
          // Duplicate assetId should be ignored
          [
            'k1-dup',
            {
              id: 'a1',
              name: 'Duplicate',
              path: '/generated/hero_01_dup.png',
            },
          ],
          // Blank name falls back to filename
          [
            'k2',
            {
              id: 'a2',
              name: '',
              path: '/generated/fallback_02.webp?v=3',
            },
          ],
          // Unsafe / non-generated entries must be rejected
          ['k3', { id: 'a3', name: 'Traversal', path: '/generated/../etc/passwd' }],
          ['k4', { id: 'a4', name: 'Nested', path: '/generated/sub/nested.png' }],
          ['k5', { id: 'a5', name: 'OtherRoot', path: '/library/ref.png' }],
          ['k6', { id: 123, name: 'BadId', path: '/generated/badid.png' }],
        ],
      },
    };

    const tupleRefs = assetRefsOf(tupleBundle);
    // Contract preserves metadata when present; mimeType is optional on BundleAssetRef
    // but assetRefsOf does not copy it (see 01-function-contracts.md assetRefsOf).
    expect(tupleRefs).toEqual([
      {
        assetId: 'a1',
        name: 'Hero Render',
        urlPath: '/generated/hero_01.png',
        metadata: { prompt: 'neon rain' },
      },
      {
        assetId: 'a2',
        name: 'fallback_02.webp',
        urlPath: '/generated/fallback_02.webp',
        metadata: undefined,
      },
    ]);

    // Plain asset object array layout produces identical result
    const objectBundle: SyncBundle = {
      fileState: {
        projectAssets: [
          {
            id: 'a1',
            name: 'Hero Render',
            thumbnail: '/generated/hero_01.png?cache=1#top',
            mimeType: 'image/png',
            metadata: { prompt: 'neon rain' },
          },
          {
            id: 'a2',
            name: '',
            path: '/generated/fallback_02.webp?v=3',
          },
        ],
      },
    };
    expect(assetRefsOf(objectBundle)).toEqual(tupleRefs);
  });
});
