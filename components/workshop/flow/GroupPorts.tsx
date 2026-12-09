import React from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import type { PortWidget } from '@/lib/pipeline/groupPorts';
import { PORT_COLORS } from '../geometry';
import styles from './GroupPorts.module.css';

interface Props {
  widgets: PortWidget[];
  /** Group titles for the accessible names. */
  titleOf: (groupId: string) => string;
  /** Counter-scale (portScale(zoom)). */
  scale: number;
  hot: string | null;
  onHot: (key: string | null) => void;
}

const colorOf = (type: string) => PORT_COLORS[type] ?? '#8a8aa2';

/** Bundle ring: one arc per port type behind it. */
function ringOf(types: string[]): string {
  if (types.length <= 1) return colorOf(types[0] ?? 'any');
  const step = 360 / types.length;
  return `conic-gradient(${types.map((t, i) => `${colorOf(t)} ${i * step}deg ${(i + 1) * step}deg`).join(', ')})`;
}

/**
 * W8 G5 — port widgets on group borders (scene coordinates, inside the transformed scene).
 * Click = expand (one widget per inner port) / retract (one bundle per side). They sit on the
 * plate edge, outside the card padding, so card drags and card-port wire drags are untouched.
 */
export function GroupPorts({ widgets, titleOf, scale: inv, hot, onHot }: Props) {
  return (
    <div className={styles.layer} data-group-ports="">
      {widgets.map((w) => {
        const group = titleOf(w.groupId);
        // Auto-bundled (no room for each port on this edge): a click bundles the plate's other side too.
        const opens = w.bundled && !w.autoBundled;
        const action = opens ? 'Show each port of' : 'Bundle the ports of';
        const sideName = w.side === 'in' ? (w.count === 1 ? 'input' : 'inputs') : (w.count === 1 ? 'output' : 'outputs');
        return (
          <button
            key={w.key}
            type="button"
            className={styles.widget}
            data-port-widget={w.key}
            data-side={w.side}
            data-bundled={w.bundled ? '' : undefined}
            data-folded={w.folded ? '' : undefined}
            data-auto-bundled={w.autoBundled ? '' : undefined}
            data-compact={w.compact ? '' : undefined}
            data-links={w.linkIds.join(' ')}
            data-hot={hot === w.key ? '' : undefined}
            style={{
              left: w.x,
              top: w.y,
              ['--inv' as string]: inv,
              ['--port-color' as string]: colorOf(w.types[0] ?? 'any'),
              ['--port-ring' as string]: ringOf(w.types),
            }}
            title={`${w.title}\n${w.autoBundled ? 'Bundled: no room for each port here (zoom in or unfold). ' : ''}Click: ${opens ? 'show each port' : 'bundle into one'}`}
            aria-label={`${action} ${group} (${w.count} ${sideName})`}
            aria-expanded={!w.bundled}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onPointerEnter={() => onHot(w.key)}
            onPointerLeave={() => onHot(null)}
            onFocus={() => onHot(w.key)}
            onBlur={() => onHot(null)}
            onClick={(event) => {
              event.stopPropagation();
              usePipelineStore.getState().setGroupPortsOpen(w.groupId, opens);
            }}
          >
            <span className={styles.socket}>{w.bundled && !w.compact && <span className={styles.count}>{w.count}</span>}</span>
            {!w.bundled && !w.labelHidden && <span className={styles.label}>{w.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
