// Camera Angle node — top-view orbit control (yaw + distance) and side elevation (pitch).
// OWNER: W7 lane `camera`. Pure geometry in lib/camera/orbit.ts.
import React, { useRef } from 'react';
import { circled, shotValueText, type CameraShot } from '@/lib/camera/shots';
import { elevationPoint, keyStep, orbitPoint, pointToOrbit, pointToPitch, distanceToRadius, type ElevGeom, type OrbitGeom } from '@/lib/camera/orbit';
import styles from './Camera.module.css';

const W = 288;
const H = 200;
export const ORBIT_GEOM: OrbitGeom = { cx: W / 2, cy: H / 2, rMin: 28, rMax: 92 };

interface OrbitProps {
  shots: CameraShot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<CameraShot>) => void;
  onRemove: (id: string) => void;
}

/** SVG coordinates of a pointer event (the SVG may be scaled by CSS). */
function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }, w: number, h: number) {
  const r = svg.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / (r.width || w)) * w, y: ((e.clientY - r.top) / (r.height || h)) * h };
}

function onDotKey(e: React.KeyboardEvent, s: CameraShot, onChange: OrbitProps['onChange'], onRemove: OrbitProps['onRemove']) {
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); onRemove(s.id); return; }
  const patch = keyStep(e.key, e.shiftKey, s);
  if (!patch) return;
  e.preventDefault();
  e.stopPropagation();
  onChange(s.id, patch);
}

export const OrbitControl: React.FC<OrbitProps> = ({ shots, selectedId, onSelect, onChange, onRemove }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; pointerId: number } | null>(null);
  const g = ORBIT_GEOM;
  const ring1 = distanceToRadius(1, g);
  const orig = orbitPoint(0, 1, g);

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const svg = svgRef.current;
    if (!d || !svg || e.pointerId !== d.pointerId) return;
    const p = svgPoint(svg, e, W, H);
    onChange(d.id, pointToOrbit(p.x, p.y, g, e.altKey));
  };
  const end = (e: React.PointerEvent) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    drag.current = null;
    try { (e.target as Element).releasePointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
  };

  return (
    <div className={styles.orbitBox} data-camera-orbit>
      <div className={styles.boxTitle}>Orbit · top view <span>drag: around = yaw · in/out = distance</span></div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className={styles.orbitSvg} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        role="group" aria-label="Camera orbit, top view">
        {[0.25, 0.5, 2, 4].map((d) => (
          <circle key={d} cx={g.cx} cy={g.cy} r={distanceToRadius(d, g)} className={styles.ringFaint} />
        ))}
        <circle cx={g.cx} cy={g.cy} r={ring1} className={styles.ring} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
          const p = orbitPoint(a, 4, g);
          return <line key={a} x1={g.cx} y1={g.cy} x2={p.x} y2={p.y} className={styles.spoke} />;
        })}
        <text x={g.cx + ring1 + 4} y={g.cy - 3} className={styles.axisText}>R</text>
        <text x={g.cx - ring1 - 10} y={g.cy - 3} className={styles.axisText}>L</text>
        <text x={g.cx + 3} y={g.cy - ring1 - 4} className={styles.axisText}>back</text>
        {/* subject, facing the original camera */}
        <rect x={g.cx - 11} y={g.cy - 7} width={22} height={14} rx={3} className={styles.subject} />
        <path d={`M ${g.cx - 4} ${g.cy + 8} L ${g.cx} ${g.cy + 13} L ${g.cx + 4} ${g.cy + 8} Z`} className={styles.subjectNose} />
        {/* original camera (fixed) */}
        <path d={`M ${orig.x} ${orig.y - 6} L ${orig.x + 6} ${orig.y} L ${orig.x} ${orig.y + 6} L ${orig.x - 6} ${orig.y} Z`} className={styles.origCam}>
          <title>Original camera (Image 1)</title>
        </path>
        {shots.map((s, i) => {
          const p = orbitPoint(s.yaw, s.distance, g);
          const on = s.id === selectedId;
          return (
            <g key={s.id}>
              <line x1={p.x} y1={p.y} x2={g.cx} y2={g.cy} className={on ? styles.aimOn : styles.aim} />
              <g
                role="slider" tabIndex={0} data-camera-dot={i + 1}
                aria-label={`Angle ${i + 1}: ${s.label}`}
                aria-valuemin={-180} aria-valuemax={180} aria-valuenow={s.yaw}
                aria-valuetext={shotValueText(s, i)}
                className={on ? styles.dotOn : styles.dot}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelect(s.id);
                  drag.current = { id: s.id, pointerId: e.pointerId };
                  try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
                }}
                onFocus={() => onSelect(s.id)}
                onKeyDown={(e) => onDotKey(e, s, onChange, onRemove)}
              >
                <circle cx={p.x} cy={p.y} r={10} />
                <text x={p.x} y={p.y + 3.5} textAnchor="middle">{i + 1}</text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const EW = 288;
const EH = 96;
export const ELEV_GEOM: ElevGeom = { cx: 96, cy: EH / 2, r: 40 };

export const ElevationControl: React.FC<{
  shot: CameraShot | null;
  index: number;
  onChange: (id: string, patch: Partial<CameraShot>) => void;
}> = ({ shot, index, onChange }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const g = ELEV_GEOM;
  const p = shot ? elevationPoint(shot.pitch, g) : null;
  const top = elevationPoint(90, g);
  const bottom = elevationPoint(-90, g);
  const move = (e: React.PointerEvent) => {
    if (drag.current !== e.pointerId || !shot || !svgRef.current) return;
    const q = svgPoint(svgRef.current, e, EW, EH);
    onChange(shot.id, { pitch: pointToPitch(q.x, q.y, g, e.altKey) });
  };
  const end = (e: React.PointerEvent) => {
    if (drag.current !== e.pointerId) return;
    drag.current = null;
    try { (e.target as Element).releasePointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
  };
  return (
    <div className={styles.elevBox} data-camera-elevation>
      <div className={styles.boxTitle}>Elevation · side view <span>{shot ? `${circled(index)} pitch ${shot.pitch}°` : 'select an angle'}</span></div>
      <svg ref={svgRef} viewBox={`0 0 ${EW} ${EH}`} className={styles.elevSvg} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        role="group" aria-label="Camera elevation, side view">
        <path d={`M ${top.x} ${top.y} A ${g.r} ${g.r} 0 0 1 ${bottom.x} ${bottom.y}`} className={styles.ring} />
        <line x1={g.cx - 60} y1={g.cy} x2={g.cx + g.r + 30} y2={g.cy} className={styles.spoke} />
        <rect x={g.cx - 5} y={g.cy - 14} width={10} height={14} rx={2} className={styles.subject} />
        <text x={top.x - 6} y={top.y + 6} textAnchor="end" className={styles.axisText}>top-down</text>
        <text x={bottom.x - 6} y={bottom.y} textAnchor="end" className={styles.axisText}>from below</text>
        <path d={`M ${g.cx + g.r} ${g.cy - 5} L ${g.cx + g.r + 5} ${g.cy} L ${g.cx + g.r} ${g.cy + 5} L ${g.cx + g.r - 5} ${g.cy} Z`} className={styles.origCam}>
          <title>Original camera (eye level)</title>
        </path>
        {shot && p && (
          <g role="slider" tabIndex={0} data-camera-pitch-dot
            aria-label={`Angle ${index + 1} pitch`} aria-valuemin={-90} aria-valuemax={90} aria-valuenow={shot.pitch}
            aria-valuetext={`pitch ${shot.pitch} degrees${shot.pitch > 0 ? ' above' : shot.pitch < 0 ? ' below' : ''}`}
            className={styles.dotOn}
            onPointerDown={(e) => {
              e.stopPropagation();
              drag.current = e.pointerId;
              try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
            }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              const patch = keyStep(e.key, e.shiftKey, shot);
              if (!patch) return;
              e.preventDefault(); e.stopPropagation();
              onChange(shot.id, patch);
            }}
          >
            <line x1={p.x} y1={p.y} x2={g.cx} y2={g.cy - 7} className={styles.aimOn} />
            <circle cx={p.x} cy={p.y} r={9} />
            <text x={p.x} y={p.y + 3.5} textAnchor="middle">{index + 1}</text>
          </g>
        )}
      </svg>
    </div>
  );
};
