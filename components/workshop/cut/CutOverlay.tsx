// R19 lane CUT-UI — the cuts drawn over a picture (SVG in picture px, strokes non-scaling): lines and grids dashed
// border to border, keep shapes outlined (outside them dimmed when they exist), remove shapes hatched red, the
// selection in teal. Shared by the editor stage, the panel preview and the card face (CUT-DESIGN §2: "the picture
// with the cuts drawn over it"). Pins (piece numbers) are drawn by the caller in HTML (≥ 11 px text at 100 %).
import React, { useId } from 'react';
import type { CutMark, CutSpec, Pt, Size } from '@/lib/cut/types';
import { gridLinesPx, linePx, shapePolygonPx } from '@/lib/cut/geometry';
import { isShape } from '@/lib/cut/plan';
import styles from './Cut.module.css';

const path = (pts: Pt[]) => (pts.length ? `M${pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('L')}Z` : '');

const KEEP = '#fbbf24';
const REMOVE = '#f46060';
const SEL = '#00d4aa';

export interface CutOverlayProps {
  spec: Pick<CutSpec, 'marks' | 'rest'>;
  size: Size;
  selected?: readonly string[];
  /** Thinner strokes for the small card face. */
  small?: boolean;
  children?: React.ReactNode;
}

/** One mark's strokes (two passes: dark under, light dashed over → readable on any picture). */
function MarkShape({ m, size, sel, w, hatch }: { m: CutMark; size: Size; sel: boolean; w: number; hatch: string }) {
  if (m.kind === 'line' || m.kind === 'grid') {
    const segs = m.kind === 'line' ? [linePx(m, size)].filter((x): x is [Pt, Pt] => !!x) : gridLinesPx(m, size);
    return (
      <g data-cut-mark={m.id} data-cut-kind={m.kind}>
        {segs.map(([a, b], i) => (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(0,0,0,0.75)" strokeWidth={w + 2} vectorEffect="non-scaling-stroke" />
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={sel ? SEL : '#ffffff'} strokeWidth={w} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
      </g>
    );
  }
  const poly = shapePolygonPx(m, size);
  const d = path(poly);
  const colour = sel ? SEL : m.keep ? KEEP : REMOVE;
  return (
    <g data-cut-mark={m.id} data-cut-kind={m.kind} data-cut-keep={m.keep ? 'keep' : 'remove'}>
      {!m.keep && <path d={d} fill={`url(#${hatch})`} />}
      <path d={d} fill="none" stroke="rgba(0,0,0,0.75)" strokeWidth={w + 2} vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke={colour} strokeWidth={w} strokeDasharray={m.keep ? '7 4' : undefined} vectorEffect="non-scaling-stroke" />
    </g>
  );
}

export function CutOverlay({ spec, size, selected = [], small, children }: CutOverlayProps) {
  const uid = useId().replace(/:/g, '');
  const keeps = spec.marks.filter(isShape).filter((m) => m.keep);
  const w = small ? 1.2 : 1.6;
  // Outside every keep shape is dropped (unless "the rest" is ticked): dim it, even-odd so the keeps stay clear.
  const dim = keeps.length && !spec.rest ? `M0,0H${size.w}V${size.h}H0Z${keeps.map((k) => path(shapePolygonPx(k, size))).join('')}` : '';
  return (
    <svg className={styles.svg} viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="none" aria-hidden data-cut-overlay>
      <defs>
        <pattern id={`cut-hatch-${uid}`} patternUnits="userSpaceOnUse" width={Math.max(6, size.w / 60)} height={Math.max(6, size.w / 60)} patternTransform="rotate(45)">
          <rect width="100%" height="100%" fill="rgba(244,96,96,0.18)" />
          <line x1="0" y1="0" x2="0" y2="100%" stroke="rgba(244,96,96,0.75)" strokeWidth={Math.max(2, size.w / 240)} />
        </pattern>
      </defs>
      {dim && <path d={dim} fill="rgba(8,8,12,0.55)" fillRule="evenodd" data-cut-dropped />}
      {spec.marks.map((m) => (
        <MarkShape key={m.id} m={m} size={size} sel={selected.includes(m.id)} w={w} hatch={`cut-hatch-${uid}`} />
      ))}
      {children}
    </svg>
  );
}
