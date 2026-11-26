/** ToolRail — vertical tool palette (Procreate/Photoshop). Active = neon glow + left bar + bold key, aria-pressed. */
import React from 'react';
import { Brush, Eraser, Fingerprint, PaintBucket, Pipette, Move, Square, Circle, Lasso, Type, Hand } from 'lucide-react';
import type { ToolId } from '@/lib/draw/ui/engine';
import { TOOLS } from '@/lib/draw/ui/shortcuts';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

const ICONS: Record<ToolId, React.ReactNode> = {
  brush: <Brush />, eraser: <Eraser />, smudge: <Fingerprint />, fill: <PaintBucket />, eyedropper: <Pipette />,
  move: <Move />, rect: <Square />, ellipse: <Circle />, lasso: <Lasso />, text: <Type />, hand: <Hand />,
};
const SEP_AFTER: ToolId[] = ['eyedropper', 'move', 'lasso'];

export const ToolRail: React.FC<{ onColor(): void }> = ({ onColor }) => {
  const { engine, t } = useStudio();
  return (
    <nav className={styles.rail} aria-label={t('tool.rail')} data-testid="tool-rail">
      {TOOLS.map((tool) => {
        const name = t(tool.labelKey);
        return (
          <React.Fragment key={tool.id}>
            <button
              type="button"
              className={styles.tool}
              aria-pressed={engine.tool === tool.id}
              aria-label={name}
              aria-keyshortcuts={tool.key}
              title={t('tool.withKey', { name, key: tool.key })}
              data-tool={tool.id}
              onClick={() => engine.setTool(tool.id)}
            >
              {ICONS[tool.id]}
              <span className={styles.toolKey} aria-hidden="true">{tool.key}</span>
            </button>
            {SEP_AFTER.includes(tool.id) && <span className={styles.railSep} aria-hidden="true" />}
          </React.Fragment>
        );
      })}
      <span className={styles.railSep} aria-hidden="true" />
      <button type="button" className={styles.colorWell} style={{ background: engine.color }} aria-label={`${t('color.primary')}: ${engine.color}`} title={t('color.primary')} onClick={onColor} data-testid="color-well" />
    </nav>
  );
};
