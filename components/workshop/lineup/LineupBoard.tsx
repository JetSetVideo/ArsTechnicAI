// R14 lane STUDIO-BRIDGE — Lineup board (CB-07): N characters on ONE baseline, figure heights proportional to
// `heightCm` (lib/bible lineupLayout, exact px), labels in cm + ft/in, 10-cm ruler. Pure view: the Cast dialog,
// the Home studio and the workshop (CanvasLineup) feed it members. A member without a picture is a silhouette.
import React from 'react';
import { formatHeight, lineupLayout, lineupRatioError } from '@/lib/bible';
import styles from './Lineup.module.css';

export interface LineupBoardMember { id: string; name: string; heightCm: number; url?: string }

export interface LineupBoardProps {
  members: LineupBoardMember[];
  /** Drawing size in px (figures area; labels sit below it). */
  width?: number;
  height?: number;
  caption?: string;
}

const TOP_PAD = 18;

export function LineupBoard({ members, width = 560, height = 220, caption }: LineupBoardProps) {
  const layout = lineupLayout(members, { widthPx: width, heightPx: height, topPad: TOP_PAD });
  const error = lineupRatioError(layout.items);
  return (
    <figure
      className={styles.board}
      data-lineup
      data-count={layout.items.length}
      data-ratio-error={error.toFixed(4)}
      aria-label={caption ?? `Height lineup of ${layout.items.length} character${layout.items.length === 1 ? '' : 's'}`}
    >
      <div className={styles.stage} style={{ width, height }}>
        {layout.marks.map((m) => (
          <span key={m.cm} className={styles.mark} data-major={m.cm % 50 === 0 ? 'true' : undefined} style={{ top: m.y }} aria-hidden="true">
            {m.cm % 50 === 0 && m.cm > 0 ? <span className={styles.markLabel}>{m.cm}</span> : null}
          </span>
        ))}
        {layout.items.map((it) => {
          const member = members.find((m) => m.id === it.id);
          return (
            <div
              key={it.id}
              className={styles.item}
              data-lineup-item
              data-cm={Math.round(it.heightCm)}
              data-px={it.heightPx.toFixed(2)}
              style={{ left: it.x, width: it.slotW, height: it.heightPx }}
              title={it.label}
            >
              {member?.url
                ? <img className={styles.figure} src={member.url} alt={`${it.name}, ${formatHeight(it.heightCm)}`} draggable={false} />
                : <span className={styles.silhouette} role="img" aria-label={`${it.name}, ${formatHeight(it.heightCm)} (no picture yet)`} />}
            </div>
          );
        })}
        <span className={styles.baseline} aria-hidden="true" />
      </div>
      <figcaption className={styles.labels} style={{ width }}>
        {layout.items.map((it) => (
          <span key={it.id} className={styles.label} style={{ width: it.slotW }}>
            <strong>{it.name}</strong>
            <span>{formatHeight(it.heightCm)}</span>
          </span>
        ))}
        {layout.items.length === 0 && <span className={styles.empty}>Type a name and a height to see the lineup.</span>}
      </figcaption>
    </figure>
  );
}
