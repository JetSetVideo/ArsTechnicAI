/** SelectionBar — contextual actions that appear with a selection (Photoshop's contextual task bar). */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Scissors, Copy, FlipHorizontal2, X, Sparkles } from 'lucide-react';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

export const SelectionBar: React.FC<{ onPrompt(): void; anchorX: number; top: number }> = ({ onPrompt, anchorX, top }) => {
  const { engine, t, locale } = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  // Centre on the selection, clamped inside the viewport (measured, so long FR labels never get clipped).
  useLayoutEffect(() => {
    const el = ref.current; const pw = el?.parentElement?.clientWidth ?? 0; if (!el) return;
    const w = el.offsetWidth;
    setLeft(Math.round(Math.min(Math.max(anchorX - w / 2, 8), Math.max(8, pw - w - 8))));
  }, [anchorX, locale, engine.doc?.selection]);
  const sel = engine.doc?.selection;
  if (!sel) return null;
  const hasSel = !!mods().selection;
  const raster = !!engine.selectionTargetLayer();
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className={styles.selBar} role="toolbar" aria-label={t('sel.bar')} data-sel-bar data-testid="selection-bar" ref={ref} style={{ top, left: left ?? anchorX, transform: 'none', visibility: left === null ? 'hidden' : 'visible' }} onPointerDown={stop} onDoubleClick={stop}>
      <span className={styles.selMeta} title={t('sel.bar')}>{t('sel.size', { w: Math.round(sel.bbox.w), h: Math.round(sel.bbox.h) })}{sel.inverted ? ' ⊖' : ''}</span>
      <button type="button" className={`gn-btn ${styles.btn}`} disabled={!hasSel || !raster} onClick={() => engine.cutOrCopy('cut')} title={raster ? `${t('sel.cut')} (⇧⌘J)` : t('view.notRaster')} aria-label={t('sel.cut')} data-testid="sel-cut">
        <Scissors size={14} /> {t('sel.cutShort')}
      </button>
      <button type="button" className={`gn-btn ${styles.btn}`} disabled={!hasSel || !raster} onClick={() => engine.cutOrCopy('copy')} title={raster ? `${t('sel.copy')} (⌘J)` : t('view.notRaster')} aria-label={t('sel.copy')} data-testid="sel-copy">
        <Copy size={14} /> {t('sel.copyShort')}
      </button>
      <button type="button" className={`gn-btn ${styles.btn}`} onClick={() => engine.invertSelection()} aria-pressed={sel.inverted} title={`${t('sel.invert')} (⇧⌘I)`}>
        <FlipHorizontal2 size={14} /> {t('sel.invert')}
      </button>
      <label className={styles.selFeather} title={t('sel.feather')}>
        <span className={styles.srOnly}>{t('sel.feather')}</span><span aria-hidden="true">≈</span>
        <input type="range" className={`gn-slider ${styles.slider}`} style={{ width: 70 }} min={0} max={80} step={1} value={sel.feather}
          aria-label={t('sel.feather')} onChange={(e) => engine.featherSelection(Number(e.target.value))} onPointerUp={() => engine.flush()} />
        <span className={styles.kbd}>{sel.feather}px</span>
      </label>
      <button type="button" className={`gn-btn ${styles.btn}`} onClick={() => engine.setSelection(null)} title={`${t('sel.deselect')} (⌘D)`} data-testid="sel-deselect">
        <X size={14} /> {t('sel.deselect')}
      </button>
      <button type="button" className={`gn-btn ${styles.btn}`} data-variant="primary" onClick={onPrompt} aria-label={t('sel.prompt')} title={t('sel.prompt')} data-testid="sel-prompt">
        <Sparkles size={14} /> {t('sel.promptShort')}
      </button>
    </div>
  );
};
