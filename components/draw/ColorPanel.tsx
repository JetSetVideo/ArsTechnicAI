/** ColorPanel — HSV stage + hue strip as primary colour UI; native picker demoted to a small well. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

const SWATCHES = [
  '#1b1b24', '#ffffff', '#5b5b3a', '#6e6f63', '#b3a27a', '#9c4a2a', '#56636e', '#e8e0cc',
  '#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#264653', '#4361ee', '#7209b7', '#ff5fc8',
  '#22e6d0', '#a3f75c', '#ffc24d', '#6ab8ff', '#8d5524', '#c68642', '#f1c27d', '#ffdbac',
];

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]; if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, max === 0 ? 0 : d / max, max];
}
function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6); const f = h * 6 - i;
  const p = v * (1 - s); const q = v * (1 - f * s); const t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return [r * 255, g * 255, b * 255];
}

export const ColorPanel: React.FC = () => {
  const { engine, t } = useStudio();
  const stageRef = useRef<HTMLDivElement>(null);
  const [hex, setHex] = useState(engine.color);
  const rgb = hexToRgb(engine.color) ?? [27, 27, 36];
  const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
  const [hsv, setHsv] = useState({ h, s, v });
  // The colour we last set from the square/hue: echoing it back through hex would lose the hue at s=0 or v=0.
  const ownColor = useRef<string | null>(null);
  useEffect(() => {
    setHex(engine.color);
    if (ownColor.current && ownColor.current.toLowerCase() === engine.color.toLowerCase()) return;
    const r = hexToRgb(engine.color);
    if (r) { const next = rgbToHsv(r[0], r[1], r[2]); setHsv({ h: next[0], s: next[1], v: next[2] }); }
  }, [engine.color]);

  const applyHsv = useCallback((next: { h: number; s: number; v: number }) => {
    setHsv(next);
    const [r, g, b] = hsvToRgb(next.h, next.s, next.v);
    const c = rgbToHex(r, g, b);
    setHex(c);
    ownColor.current = c;
    engine.setColor(c, { recent: false });
  }, [engine]);

  const pickStage = (e: React.PointerEvent) => {
    const el = stageRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const ns = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const nv = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    applyHsv({ ...hsv, s: ns, v: nv });
  };

  const commitHex = (val: string) => {
    let v = val.trim(); if (!v.startsWith('#')) v = `#${v}`;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${v.slice(1).split('').map((c) => c + c).join('')}`;
    if (/^#[0-9a-f]{6}$/i.test(v)) engine.setColor(v.toLowerCase());
    else setHex(engine.color);
  };

  const hueColor = rgbToHex(...hsvToRgb(hsv.h, 1, 1));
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
        <div
          ref={stageRef}
          className={styles.colorStage}
          style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})` }}
          onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pickStage(e); }}
          onPointerMove={(e) => { if (e.buttons) pickStage(e); }}
          onPointerUp={() => engine.setColor(engine.color)}
          tabIndex={0}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.s * 100)}
          onKeyDown={(e) => {
            const d = e.shiftKey ? 0.1 : 0.02;
            const k = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key as 'ArrowLeft'];
            if (!k) return; e.preventDefault(); e.stopPropagation();
            applyHsv({ ...hsv, s: Math.min(1, Math.max(0, hsv.s + k[0])), v: Math.min(1, Math.max(0, hsv.v + k[1])) });
          }}
          role="slider"
          aria-label={t('color.primary')}
          aria-valuetext={engine.color}
        >
          <div style={{
            position: 'absolute', left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`,
            width: 12, height: 12, margin: -6, borderRadius: '50%', border: '2px solid #fff', boxShadow: '0 0 0 1px #111', pointerEvents: 'none',
          }} />
        </div>
        <input type="range" className={styles.colorHue} min={0} max={360} value={Math.round(hsv.h * 360)}
          aria-label={t('color.hue')} onChange={(e) => applyHsv({ ...hsv, h: Number(e.target.value) / 360 })} onPointerUp={() => engine.setColor(engine.color)} />
        <div className={styles.colorPreviewRow}>
          <div className={styles.colorPreview} style={{ background: engine.color }} aria-hidden="true" />
          <input type="color" className={styles.colorNative} value={/^#[0-9a-f]{6}$/i.test(engine.color) ? engine.color : '#000000'}
            aria-label={`${t('color.primary')} (system)`} title={t('color.system')} onChange={(e) => engine.setColor(e.target.value)} />
        </div>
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
