/** ToolRail — tool palette (Procreate/Photoshop): vertical rail on desktop, horizontal strip on phones.
 * Single-click selects a tool; double-click on brush opens the brush board; double-click on shape/marquee opens a form menu.
 * `gn-tool` + aria-pressed paints the state; the shared selection mark is the inline-start bar. */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brush, Eraser, Fingerprint, PaintBucket, Pipette, Move, Square, Circle, Lasso, Type, Hand, Shapes, MoveUpRight, Scissors, Check, SquareDashed, CircleDashed } from 'lucide-react';
import type { ToolId } from '@/lib/draw/ui/engine';
import type { VectorShapeForm } from '@/lib/draw/types';
import { TOOLS } from '@/lib/draw/ui/shortcuts';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { ToolButton } from '@/components/ui/primitives';
import styles from './DrawingStudio.module.css';

const ICONS: Record<ToolId, React.ReactNode> = {
  brush: <Brush />, eraser: <Eraser />, smudge: <Fingerprint />, fill: <PaintBucket />, eyedropper: <Pipette />,
  move: <Move />, marquee: <SquareDashed />, lasso: <Lasso />, cut: <Scissors />, shape: <Shapes />, text: <Type />, hand: <Hand />,
};
const SEP_AFTER: ToolId[] = ['eyedropper', 'move', 'cut', 'shape'];

const SHAPE_FORMS: { id: VectorShapeForm; icon: React.ReactNode; key: string }[] = [
  { id: 'rectangle', icon: <Square size={14} />, key: 'tool.shape.rect' },
  { id: 'ellipse', icon: <Circle size={14} />, key: 'tool.shape.ellipse' },
  { id: 'arrow', icon: <MoveUpRight size={14} />, key: 'tool.shape.arrow' },
];

export const ToolRail: React.FC<{ onColor(): void; onBrushBoard(): void }> = ({ onColor, onBrushBoard }) => {
  const { engine, t } = useStudio();
  const [menu, setMenu] = useState<'shape' | 'marquee' | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null); };
    // Esc closes the menu first (capture: before the studio's Esc ladder drops the tool).
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setMenu(null); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    requestAnimationFrame(() => (menuRef.current?.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus());
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [menu]);
  // The rail clips overflow, so the menu is portaled next to the tool that opened it (fixed, clamped to the window).
  const openMenu = (id: 'shape' | 'marquee') => {
    const b = document.querySelector(`[data-testid="tool-rail"] [data-tool="${id}"]`)?.getBoundingClientRect();
    if (b) {
      const phone = !!document.querySelector('[data-testid="drawing-studio"][data-layout="phone"]');
      const left = Math.min(phone ? b.left : b.right + 8, window.innerWidth - 180);
      const top = phone ? Math.max(8, b.top - 124) : Math.max(8, Math.min(b.top - 4, window.innerHeight - 124));
      setMenuAt({ left, top });
    }
    setMenu(id);
  };
  const menuKeys = (e: React.KeyboardEvent) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); }
  };

  // Native dblclick (OS double-click speed) opens the tool's board/menu; the first click already picked the tool.
  const onToolClick = (id: ToolId) => {
    engine.setTool(id);
    if (id !== 'shape' && id !== 'marquee') setMenu(null);
  };
  const onToolDouble = (id: ToolId) => {
    if (id === 'brush') { onBrushBoard(); setMenu(null); return; }
    if (id === 'shape' || id === 'marquee') openMenu(id);
  };

  const shapeIcon = engine.shapeForm === 'ellipse' ? <Circle /> : engine.shapeForm === 'arrow' ? <MoveUpRight /> : <Square />;

  return (
    <nav className={styles.rail} aria-label={t('tool.rail')} data-testid="tool-rail" data-size="lg" data-scroll-x>
      {TOOLS.map((tool) => {
        const name = t(tool.labelKey);
        const icon = tool.id === 'shape' ? shapeIcon : tool.id === 'marquee' ? (engine.marqueeKind === 'ellipse' ? <CircleDashed /> : <SquareDashed />) : ICONS[tool.id];
        return (
          <React.Fragment key={tool.id}>
            <ToolButton
              className={styles.tool}
              pressed={engine.tool === tool.id}
              label={name}
              shortcut={tool.key}
              title={
                tool.id === 'brush' ? `${t('tool.withKey', { name, key: tool.key })} · ${t('tool.brushBoard')}`
                  : tool.id === 'shape' ? `${t('tool.withKey', { name, key: tool.key })} · ${t('tool.shapeMenu')}`
                    : tool.id === 'marquee' ? `${t('tool.withKey', { name, key: tool.key })} · ${t('tool.marqueeMenu')}`
                      : t('tool.withKey', { name, key: tool.key })
              }
              data-tool={tool.id}
              onClick={() => onToolClick(tool.id)}
              onDoubleClick={() => onToolDouble(tool.id)}
              icon={icon}
            />
            {SEP_AFTER.includes(tool.id) && <span className={styles.railSep} aria-hidden="true" />}
          </React.Fragment>
        );
      })}
      <span className={styles.railSep} aria-hidden="true" />
      <button type="button" className={styles.colorWell} style={{ background: engine.color }} aria-label={`${t('color.primary')}: ${engine.color}`} title={t('color.primary')} onClick={onColor} data-testid="color-well" />

      {menu && menuAt && createPortal(
        <div ref={menuRef} className={styles.toolFlyout} style={{ left: menuAt.left, top: menuAt.top }} role="menu" onKeyDown={menuKeys}
          aria-label={menu === 'shape' ? t('tool.shapeMenu') : t('tool.marqueeMenu')} data-testid={`${menu}-menu`}>
          {(menu === 'shape'
            ? SHAPE_FORMS.map((f) => ({ key: f.id, icon: f.icon, label: t(f.key), on: engine.shapeForm === f.id, pick: () => engine.setShapeForm(f.id) }))
            : ([['rect', <Square key="r" size={14} />, 'tool.marquee.rect'], ['ellipse', <Circle key="e" size={14} />, 'tool.marquee.ellipse']] as const)
              .map(([k, icon, lk]) => ({ key: k, icon, label: t(lk), on: engine.marqueeKind === k, pick: () => engine.setMarqueeKind(k) }))
          ).map((it) => (
            <button key={it.key} type="button" role="menuitemradio" aria-checked={it.on} className={styles.toolFlyoutItem}
              onClick={() => { it.pick(); setMenu(null); }}>
              {it.icon}<span>{it.label}</span>{it.on && <Check size={14} className={styles.toolFlyoutCheck} aria-hidden="true" />}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </nav>
  );
};
