// R13 Film — open state of the docked Film editor (UI-owned; never in pipelineStore, CONTRACT §5).
import { create } from 'zustand';
import { FIT_MIN_PX_PER_SEC } from '@/lib/film/header';

/** Dock height limits (px). The default leaves the canvas ports above it reachable at 1280×720. */
export const DOCK_DEFAULT_H = 240;
export const DOCK_MIN_H = 160;
export const DOCK_MAX_H = 640;
/** Manual band zoom range (px per second of film), SPEC D7 / R10. */
export const MIN_PX_PER_SEC = 10;
export const MAX_PX_PER_SEC = 400;

export const clampPxPerSec = (px: number): number => Math.min(MAX_PX_PER_SEC, Math.max(MIN_PX_PER_SEC, px));
/** Fit to width may go below the manual floor (down to FIT_MIN_PX_PER_SEC) so a long film always fits (DF11). */
export const clampFitPxPerSec = (px: number): number => Math.min(MAX_PX_PER_SEC, Math.max(FIT_MIN_PX_PER_SEC, px));
export const clampDockHeight = (px: number, max = DOCK_MAX_H): number =>
  Math.round(Math.min(Math.max(DOCK_MIN_H, max), Math.max(DOCK_MIN_H, px)));

interface FilmEditorState {
  /** The Film shown in the dock; null = dock closed. */
  openFilmId: string | null;
  heightPx: number;
  /** Band zoom; null = not measured yet (the dock fits the film once, then keeps that scale). */
  pxPerSec: number | null;
  /** Fit toggled on (`\`): the band refits after every trim / resize. Off: trims keep the scale (DF11, SB-J7). */
  keepFit: boolean;
  /** Border drags snap to edit points / playhead (S toggles, Shift held = off). */
  snap: boolean;
  open: (filmId: string) => void;
  close: () => void;
  setHeight: (px: number, max?: number) => void;
  /** Manual zoom (clamped to 10…400 px/s); turns Fit off. */
  setPxPerSec: (px: number | null) => void;
  /** Freeze a fitted scale (may be below the manual floor). */
  setFittedPxPerSec: (px: number) => void;
  setKeepFit: (on: boolean) => void;
  toggleSnap: () => void;
}

export const useFilmEditor = create<FilmEditorState>()((set) => ({
  openFilmId: null,
  heightPx: DOCK_DEFAULT_H,
  pxPerSec: null,
  keepFit: false,
  snap: true,
  open: (filmId) => set((s) => (s.openFilmId === filmId ? s : { openFilmId: filmId, pxPerSec: null, keepFit: false })),
  close: () => set({ openFilmId: null }),
  setHeight: (px, max) => set({ heightPx: clampDockHeight(px, max) }),
  setPxPerSec: (px) => set({ pxPerSec: px === null ? null : clampPxPerSec(px), keepFit: false }),
  setFittedPxPerSec: (px) => set({ pxPerSec: clampFitPxPerSec(px) }),
  setKeepFit: (on) => set({ keepFit: on }),
  toggleSnap: () => set((s) => ({ snap: !s.snap })),
}));

// Walk / judge handle (like window.__arsPipeline): open the dock without the card face.
if (typeof window !== 'undefined') (window as unknown as { __arsFilmEditor?: typeof useFilmEditor }).__arsFilmEditor = useFilmEditor;
