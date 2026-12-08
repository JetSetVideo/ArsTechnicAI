/**
 * Live metric scale & proportion visualizer for Node 03 (Multi-Asset Scale & Proportions).
 * Renders each cast member / object / landmark to accurate relative scale in cm on a shared baseline.
 */
import React from 'react';
import type { ProportionCastItem } from '@/lib/assets/assetCreatorGraph';
import styles from './AssetCreatorStudio.module.css';

interface ProportionScaleChartProps {
  items: ProportionCastItem[];
}

const TONE_FILLS: Record<string, string> = {
  character: 'rgba(0, 212, 170, 0.28)',
  object: 'rgba(245, 158, 11, 0.28)',
  place: 'rgba(56, 189, 248, 0.24)',
  action: 'rgba(167, 139, 250, 0.28)',
};

const TONE_STROKES: Record<string, string> = {
  character: '#00d4aa',
  object: '#f59e0b',
  place: '#38bdf8',
  action: '#a78bfa',
};

export function ProportionScaleChart({ items }: ProportionScaleChartProps) {
  const valid = items.filter((it) => it.heightCm > 0);
  const maxHeight = Math.max(200, ...valid.map((it) => it.heightCm));
  const chartHeight = 104;
  const topPad = 14;
  const baselineY = topPad + chartHeight;
  const viewWidth = Math.max(460, valid.length * 112 + 70);

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const cm = Math.round(maxHeight * ratio);
    const y = baselineY - ratio * chartHeight;
    return { cm, y };
  });

  return (
    <div className={styles.scaleChartBox}>
      <svg
        className={styles.scaleSvg}
        viewBox={`0 0 ${viewWidth} 136`}
        role="img"
        aria-label="Relative asset proportion chart in centimeters"
      >
        {gridLines.map((line) => (
          <g key={line.cm}>
            <line
              x1={44}
              y1={line.y}
              x2={viewWidth - 10}
              y2={line.y}
              stroke="rgba(255,255,255,0.08)"
              strokeDasharray={line.cm === 0 ? undefined : '3 3'}
            />
            <text
              x={38}
              y={line.y + 3}
              textAnchor="end"
              fill="rgba(255,255,255,0.45)"
              fontSize="9"
              fontFamily="var(--font-mono, monospace)"
            >
              {line.cm}cm
            </text>
          </g>
        ))}

        {valid.map((item, idx) => {
          const barH = Math.max(12, (item.heightCm / maxHeight) * chartHeight);
          const cx = 92 + idx * 106;
          const topY = baselineY - barH;
          const fill = TONE_FILLS[item.kind] ?? TONE_FILLS.character;
          const stroke = TONE_STROKES[item.kind] ?? TONE_STROKES.character;
          const isHuman = item.kind === 'character' || item.kind === 'action';
          const headR = Math.min(10, Math.max(4, barH * 0.1));

          return (
            <g key={item.id}>
              {isHuman ? (
                <>
                  <circle cx={cx} cy={topY + headR} r={headR} fill={fill} stroke={stroke} strokeWidth="1.2" />
                  <rect
                    x={cx - Math.max(9, headR * 1.45)}
                    y={topY + headR * 2 + 2}
                    width={Math.max(18, headR * 2.9)}
                    height={Math.max(6, barH - headR * 2 - 2)}
                    rx={5}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="1.2"
                  />
                </>
              ) : (
                <rect
                  x={cx - 18}
                  y={topY}
                  width={36}
                  height={barH}
                  rx={4}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="1.2"
                />
              )}
              <text
                x={cx}
                y={Math.max(10, topY - 4)}
                textAnchor="middle"
                fill="#e4e4ee"
                fontSize="9"
                fontFamily="var(--font-mono, monospace)"
              >
                {item.heightCm} cm
              </text>
              <text
                x={cx}
                y={baselineY + 13}
                textAnchor="middle"
                fill="rgba(255,255,255,0.72)"
                fontSize="9.5"
              >
                {(item.name.trim() || `Asset ${idx + 1}`).slice(0, 14)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
