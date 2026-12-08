import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFileStore } from '@/stores/fileStore';
import { useProjectsStore } from '@/stores/projectsStore';
import { buildLibrary, type PlacedAsset } from '@/lib/pipeline/canvasPictures';
import { useCanvasPictures } from './useCanvasPictures';

const DISMISS_KEY = 'ars-library-dismissed';
const DISMISS_EVENT = 'ars-library-dismissed-change';

function readDismissed(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeDismissed(ids: string[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DISMISS_KEY, JSON.stringify(ids));
  window.dispatchEvent(new CustomEvent(DISMISS_EVENT, { detail: ids }));
}

/**
 * Shared library assets hook used by both HomeViewBar (for the live asset count)
 * and AssetsGrid (for rendering, grouping, and mutating the asset library).
 */
export function useLibraryAssets(): {
  listedAssets: PlacedAsset[];
  hideFromLibrary: (ids: string[]) => void;
} {
  const assets = useFileStore((s) => s.assets);
  const projectCards = useProjectsStore((s) => s.projects);
  const canvasProjects = useCanvasPictures();
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    setDismissed(readDismissed());
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<string[]>).detail;
      setDismissed(Array.isArray(detail) ? detail : readDismissed());
    };
    window.addEventListener(DISMISS_EVENT, onSync);
    return () => window.removeEventListener(DISMISS_EVENT, onSync);
  }, []);

  const folderAssets = useMemo(() => Array.from(assets.values()), [assets]);

  const allAssets = useMemo(
    () =>
      buildLibrary(
        folderAssets,
        canvasProjects,
        projectCards.map((project) => ({ id: project.id, name: project.name })),
      ),
    [folderAssets, canvasProjects, projectCards],
  );

  const listedAssets = useMemo(
    () => allAssets.filter((asset) => !dismissed.includes(asset.id)),
    [allAssets, dismissed],
  );

  const hideFromLibrary = useCallback((ids: string[]) => {
    setDismissed((current) => {
      const next = [...new Set([...current, ...ids])];
      writeDismissed(next);
      return next;
    });
  }, []);

  return { listedAssets, hideFromLibrary };
}
