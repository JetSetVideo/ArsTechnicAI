/** ColorPanel — brush colour: native picker, hex field, swatches, recent colours. */
import React, { useEffect, useState } from 'react';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

/* Swatch values are user paint colours (document content), not UI chrome. WW2 comic palette first (artist board N-artist-4). */
const SWATCHES = [
  '#1b1b24', '#ffffff', '#5b5b3a', '#6e6f63', '#b3a27a', '#9c4a2a', '#56636e', '#e8e0cc',
  '#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#264653', '#4361ee', '#7209b7', '#ff5fc8',
  '#22e6d0', '#a3f75c', '#ffc24d', '#6ab8ff', '#8d5524', '#c68642', '#f1c27d', '#ffdbac',
];

export const ColorPanel: React.FC = () => {
  const { engine, t } = useStudio();
  const [hex, setHex] = useState(engine.color);
  useEffect(() => setHex(engine.color), [engine.color]);
  const commitHex = (v: string) => { if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())) engine.setColor(v.trim()); else setHex(engine.color); };
  const row = (list: string[]) => (
    <div className={styles.swatches}>
      {list.map((c, i) => (
        <button key={`${c}-${i}`} type="button" className={styles.swatch} style={{ background: c }} aria-pressed={engine.color.toLowerCase() === c.toLowerCase()}
          aria-label={t('color.swatch', { hex: c })} title={c} onClick={() => engine.setColor(c)} />
      ))}
    </div>
  );
  return (
    <div className={styles.panelBody} data-testid="color-panel">
      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('color.primary')}</h3>
        <input type="color" className={styles.bigColor} value={/^#[0-9a-f]{6}$/i.test(engine.color) ? engine.color : '#000000'}
          aria-label={t('color.primary')} onChange={(e) => engine.setColor(e.target.value)} />
        <label className={styles.fieldWide}>
          <span className={styles.fieldLabel}>{t('color.hex')}</span>
          <input className={`gn-input ${styles.input}`} value={hex} spellCheck={false} onChange={(e) => setHex(e.target.value)}
            onBlur={(e) => commitHex(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commitHex((e.target as HTMLInputElement).value); }} />
        </label>
      </section>
      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('color.swatches')}</h3>
        {row(SWATCHES)}
      </section>
      {engine.recentColors.length > 0 && (
        <section className={styles.group}>
          <h3 className={styles.groupLabel}>{t('color.recent')}</h3>
          {row(engine.recentColors)}
        </section>
      )}
    </div>
  );
};
