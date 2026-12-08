/**
 * CurveEditor — pressure response curve (Procreate "Pressure and Smoothing", Krita sensor curves).
 * Drag points; double-click empty space to add; right-click (or Delete) a middle point to remove;
 * arrow keys move the focused point. Endpoints keep x = 0 and x = 1.
 */
import React, { useRef, useState } from 'react';
import type { Curve } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

const W = 240, H = 120, PAD = 10;
const sx = (x: number) => PAD + x * (W - PAD * 2);
const sy = (y: number) => H - PAD - y * (H - PAD * 2);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export const CurveEditor: React.FC<{ curve: Curve; label: string; onChange(c: Curve): void }> = ({ curve, label, onChange }) => {
  const { t } = useStudio();
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const pts = curve?.points?.length ? curve.points : [[0, 0], [1, 1]] as [number, number][];
  const evalCurve = mods().curves?.evalCurve;

  const path = (() => {
    const out: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const x = i / 48;
      const y = evalCurve ? evalCurve({ points: pts }, x) : x;
      out.push(`${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
    }
    return out.join('');
  })();

  const toUnit = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return [clamp(((e.clientX - r.left) / r.width * W - PAD) / (W - PAD * 2)), clamp((H - PAD - (e.clientY - r.top) / r.height * H) / (H - PAD * 2))] as [number, number];
  };
  const setPoint = (i: number, p: [number, number]) => {
    const next = pts.map((q) => [...q] as [number, number]);
    const lo = i === 0 ? 0 : next[i - 1][0] + 0.01, hi = i === next.length - 1 ? 1 : next[i + 1][0] - 0.01;
    next[i] = [i === 0 ? 0 : i === next.length - 1 ? 1 : Math.min(hi, Math.max(lo, p[0])), clamp(p[1])];
    onChange({ points: next });
  };
  const remove = (i: number) => { if (i > 0 && i < pts.length - 1) onChange({ points: pts.filter((_, j) => j !== i) }); };

  return (
    <div>
      <svg ref={svgRef} className={styles.curve} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={label}
        onPointerMove={(e) => { if (drag !== null) setPoint(drag, toUnit(e)); }}
        onPointerUp={() => setDrag(null)} onPointerLeave={() => setDrag(null)}
        onDoubleClick={(e) => {
          const p = toUnit(e);
          if (pts.length >= 8) return;
          const next = [...pts, p].sort((a, b) => a[0] - b[0]) as [number, number][];
          onChange({ points: next });
        }}>
        {[0.25, 0.5, 0.75].map((g) => <g key={g}><line className={styles.curveGrid} x1={sx(g)} x2={sx(g)} y1={sy(0)} y2={sy(1)} /><line className={styles.curveGrid} x1={sx(0)} x2={sx(1)} y1={sy(g)} y2={sy(g)} /></g>)}
        <path className={styles.curveLine} d={path} />
        {pts.map((p, i) => (
          <circle key={i} className={styles.curvePt} cx={sx(p[0])} cy={sy(p[1])} r={6} tabIndex={0} role="slider"
            aria-label={`${label} · ${i + 1}/${pts.length}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p[1] * 100)}
            aria-valuetext={`in ${Math.round(p[0] * 100)}% → out ${Math.round(p[1] * 100)}%`}
            onPointerDown={(e) => { e.stopPropagation(); (e.target as Element).setPointerCapture?.(e.pointerId); setDrag(i); }}
            onContextMenu={(e) => { e.preventDefault(); remove(i); }}
            onKeyDown={(e) => {
              const st = e.shiftKey ? 0.1 : 0.02;
              if (e.key === 'ArrowUp') { e.preventDefault(); setPoint(i, [p[0], p[1] + st]); }
              else if (e.key === 'ArrowDown') { e.preventDefault(); setPoint(i, [p[0], p[1] - st]); }
              else if (e.key === 'ArrowLeft') { e.preventDefault(); setPoint(i, [p[0] - st, p[1]]); }
              else if (e.key === 'ArrowRight') { e.preventDefault(); setPoint(i, [p[0] + st, p[1]]); }
              else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(i); }
            }} />
        ))}
      </svg>
      <div className={styles.row2}>
        <span className={`${styles.help} ${styles.grow}`}>{t('brush.curveHelp')}</span>
        <button type="button" className={`gn-chip ${styles.chip}`} onClick={() => onChange({ points: [[0, 0], [1, 1]] })}>{t('brush.curveReset')}</button>
      </div>
    </div>
  );
};
