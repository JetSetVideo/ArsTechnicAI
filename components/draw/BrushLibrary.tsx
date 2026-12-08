/** BrushLibrary — preset grid by category with stroke thumbnails; duplicate / delete custom / reset. */
import React, { useMemo, useState } from 'react';
import { Copy, Trash2, RotateCcw } from 'lucide-react';
import type { BrushCategory, BrushParams } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { presetThumb } from '@/lib/draw/ui/swatch';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

export const BrushLibrary: React.FC = () => {
  const { engine, t } = useStudio();
  const bp = mods().brushPresets;
  const [cat, setCat] = useState<BrushCategory | 'all' | 'custom'>('all');
  const presets = bp?.BRUSH_PRESETS ?? [];
  const cats = useMemo(() => Array.from(new Set(presets.map((p) => p.category))), [presets]);
  if (!bp) return <div className={styles.panelBody}><p className={styles.notice} role="status">{t('brush.missing')}</p></div>;
  const list: BrushParams[] = cat === 'all' ? [...presets, ...engine.customBrushes] : cat === 'custom' ? engine.customBrushes : [...presets, ...engine.customBrushes].filter((p) => p.category === cat);
  const current = engine.brush;
  const isCustom = (b: BrushParams) => engine.customBrushes.some((c) => c.id === b.id);
  return (
    <div className={styles.panelBody} data-testid="brush-library">
      <div className={styles.cats} role="group" aria-label={t('library.title')}>
        {(['all', ...cats, 'custom'] as const).map((c) => (
          <button key={c} type="button" className={`gn-chip ${styles.chip}`} aria-pressed={cat === c} onClick={() => setCat(c as typeof cat)}>
            {c === 'all' ? t('library.all') : c === 'custom' ? `${t('library.custom')} (${engine.customBrushes.length})` : t(`library.cat.${c}`)}
          </button>
        ))}
      </div>
      <div className={styles.presetGrid}>
        {list.map((b) => {
          const thumb = presetThumb(b, '#f2f2f7', 72, 72);
          return (
            <div key={b.id} className={styles.presetCell}>
              <button type="button" className={`gn-card ${styles.preset} ${styles.selMark}`} aria-pressed={current?.id === b.id} data-preset={b.id}
                onClick={() => { if (b.category === 'eraser' && engine.tool !== 'eraser') engine.setTool('eraser'); else if (b.category === 'smudge' && engine.tool !== 'smudge') engine.setTool('smudge'); else if (!engine.paintTool()) engine.setTool('brush'); engine.setBrush(b, true); }}
                title={b.inspiredBy ? t('brush.inspired', { name: b.inspiredBy }) : b.name}>
                {thumb ? <img className={styles.presetThumb} src={thumb} alt="" /> : <span className={styles.presetThumb} />}
                <span className={styles.presetName}>{b.name}</span>
                <span className={styles.presetMeta}>{t(`library.cat.${b.category}`)}{b.inspiredBy ? ` · ${b.inspiredBy}` : ''}</span>
              </button>
              <div className={styles.presetActions}>
                <button type="button" className="gn-icon-btn" data-size="sm" aria-label={`${t('library.duplicate')} ${b.name}`} title={t('library.duplicate')}
                  onClick={() => engine.saveCustomBrush(b, t('library.copyOf', { name: b.name }))}><Copy /></button>
                {isCustom(b) && (
                  <button type="button" className="gn-icon-btn" data-size="sm" aria-label={`${t('library.delete')} ${b.name}`} title={t('library.delete')}
                    onClick={() => engine.deleteCustomBrush(b.id)}><Trash2 /></button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className={styles.row2}>
        <button type="button" className={`gn-btn ${styles.btn}`} onClick={() => engine.resetLibrary()}><RotateCcw size={14} /> {t('library.reset')}</button>
      </div>
    </div>
  );
};
