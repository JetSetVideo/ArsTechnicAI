import { useEffect, useState } from 'react';
import type { CanvasProjectPictures } from '@/lib/pipeline/canvasPictures';

let cachedProjects: CanvasProjectPictures[] | null = null;
let inFlight: Promise<CanvasProjectPictures[]> | null = null;
const listeners = new Set<(projects: CanvasProjectPictures[]) => void>();

function loadCanvasPictures(): Promise<CanvasProjectPictures[]> {
  if (inFlight) return inFlight;
  inFlight = fetch('/api/workspace/canvas-pictures')
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { projects?: CanvasProjectPictures[] } | null) => {
      const next = data?.projects ?? [];
      cachedProjects = next;
      listeners.forEach((fn) => fn(next));
      return next;
    })
    .catch(() => cachedProjects ?? [])
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Pictures currently on each project's canvas. Shared across dashboard views so only one request runs. */
export function useCanvasPictures(): CanvasProjectPictures[] {
  const [projects, setProjects] = useState<CanvasProjectPictures[]>(() => cachedProjects ?? []);

  useEffect(() => {
    listeners.add(setProjects);
    if (cachedProjects) {
      setProjects(cachedProjects);
    } else {
      void loadCanvasPictures();
    }
    return () => {
      listeners.delete(setProjects);
    };
  }, []);

  return projects;
}
