/**
 * React glue for the StudioEngine (lane `studio`).
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { StudioEngine } from './engine';
import type { DrawLocale } from '../i18n';
import { t as translate } from '../i18n';

export interface StudioCtx { engine: StudioEngine; locale: DrawLocale; t: (key: string, vars?: Record<string, string | number>) => string }

export const StudioContext = createContext<StudioCtx | null>(null);

/** Re-render on every engine change; returns the context (engine + locale + t). */
export function useStudio(): StudioCtx {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio outside <DrawingStudio>');
  useSyncExternalStore(ctx.engine.subscribe, ctx.engine.getRev, ctx.engine.getRev);
  return ctx;
}

export function makeT(locale: DrawLocale) {
  return (key: string, vars?: Record<string, string | number>) => translate(key, locale, vars);
}
