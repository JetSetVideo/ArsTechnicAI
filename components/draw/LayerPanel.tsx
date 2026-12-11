/**
 * LayerPanel — layer stack top→bottom with groups: thumbnails, rename (double-click), visibility, lock, alpha lock and
 * clipping (one click, on the row: R-artist-10), opacity, blend, colour label, drag-to-reorder / drag into group,
 * duplicate, merge down, 2-step delete, context menu (incl. "Prompt on this layer…").
 * Rows are the shared `LayerRow` primitive (same component as the workshop LayerTree, R-architect-5): fixed columns
 * indent · twisty · thumb · name · actions, so every row — Paper included — aligns (R-artist-3 / R-semiotician-19).
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Eye, EyeOff, Lock, Unlock, ChevronRight, Folder, Plus, FolderPlus, Type, Copy, ArrowDownToLine, Trash2,
  MoreHorizontal, CornerLeftDown, Grid2x2, ImagePlus, Combine,
} from 'lucide-react';
import { Button, IconButton, LayerRow, Slider } from '@/components/ui/primitives';
import type { BlendMode, Layer } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import styles from './DrawingStudio.module.css';

const BLENDS: BlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
/* Organisational label colours (Photoshop/Procreate layer colours): neon tokens, not chrome. */
const LABELS: { id: string; css: string }[] = [
  { id: 'red', css: 'var(--gn-neon-red)' }, { id: 'amber', css: 'var(--gn-neon-amber)' }, { id: 'lime', css: 'var(--gn-neon-lime)' },
  { id: 'cyan', css: 'var(--gn-neon-cyan)' }, { id: 'blue', css: 'var(--gn-neon-blue)' }, { id: 'violet', css: 'var(--gn-neon-violet)' },
  { id: 'magenta', css: 'var(--gn-neon-magenta)' },
];

const thumbCache = new Map<string, string | null>();

type Drop = { id: string; where: 'above' | 'below' | 'into' } | null;

interface MenuState { id: string; x: number; y: number }

const ROW_ICONS = {
  visible: <Eye />, hidden: <EyeOff />, locked: <Lock />, unlocked: <Unlock />, alpha: <Grid2x2 />, clip: <CornerLeftDown />, chevron: <ChevronRight />,
};

export const LayerPanel: React.FC<{ onPromptLayer(id: string): void }> = ({ onPromptLayer }) => {
  const { engine, t } = useStudio();
  const m = mods();
  const doc = engine.doc;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [boolOpen, setBoolOpen] = useState(false);
  const dragId = useRef<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const activeId = engine.doc?.activeLayerId;
  useEffect(() => {
    if (!activeId) return;
    requestAnimationFrame(() => document.querySelector(`[data-layer-tree] [data-layer-id="${activeId}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [activeId]);
  useEffect(() => { if (!confirmDel) return; const tm = setTimeout(() => setConfirmDel(null), 3000); return () => clearTimeout(tm); }, [confirmDel]);

  if (!doc || !m.doc) return <div className={`gn-panel ${styles.panel} ${styles.layerPanel}`} data-layer-tree><div className={styles.panelBody}><p className={styles.notice} role="status">{t('layers.missing')}</p></div></div>;
  const D = m.doc;

  // Flatten the tree top→bottom for display (doc.layers is bottom→top, children after their group).
  const rows: { layer: Layer; depth: number }[] = [];
  const walk = (pid: string | null, depth: number) => {
    const kids = D.childrenOf(doc, pid);
    for (let i = kids.length - 1; i >= 0; i--) {
      const l = kids[i]; rows.push({ layer: l, depth });
      if (l.kind === 'group' && !l.collapsed) walk(l.id, depth + 1);
    }
  };
  walk(null, 0);

  const active = engine.activeLayer;
  const thumb = (l: Layer): string | null => {
    if (l.kind === 'group') return null;
    const key = `${l.id}:${l.updatedAt}:${l.visible}`;
    if (!thumbCache.has(key)) thumbCache.set(key, engine.layerThumb(l.id, 96));
    return thumbCache.get(key) ?? null;
  };

  const onDragOver = (e: React.DragEvent, l: Layer) => {
    if (!dragId.current || dragId.current === l.id) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const f = (e.clientY - r.top) / r.height;
    const where = l.kind === 'group' && f > 0.28 && f < 0.72 ? 'into' : f < 0.5 ? 'above' : 'below';
    if (drop?.id !== l.id || drop.where !== where) setDrop({ id: l.id, where });
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const id = dragId.current; dragId.current = null; const d = drop; setDrop(null);
    if (!id || !d) return;
    if (engine.descendants(id).includes(d.id)) return;
    engine.move(id, d.where === 'into' ? { into: d.id } : d.where === 'above' ? { above: d.id } : { below: d.id });
  };
  const focusRow = (id: string) => requestAnimationFrame(() => (document.querySelector(`[data-layer-id="${id}"]`) as HTMLElement | null)?.focus());
  const onRowKey = (e: React.KeyboardEvent, l: Layer) => {
    const i = rows.findIndex((r) => r.layer.id === l.id);
    if (e.key === 'ArrowDown' && rows[i + 1]) { e.preventDefault(); engine.activate(rows[i + 1].layer.id); focusRow(rows[i + 1].layer.id); }
    else if (e.key === 'ArrowUp' && rows[i - 1]) { e.preventDefault(); engine.activate(rows[i - 1].layer.id); focusRow(rows[i - 1].layer.id); }
    else if (e.key === 'F2' || e.key === 'Enter') { e.preventDefault(); setRenaming(l.id); }
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ id: l.id, x: r.left + 40, y: r.bottom }); }
  };

  const del = (id: string) => { if (confirmDel === id) { engine.remove([id]); setConfirmDel(null); } else setConfirmDel(id); };
  const below = active ? engine.belowSibling(active.id) : null;
  const canMerge = !!(active && active.kind !== 'group' && below && below.kind === 'raster' && m.composite);
  const newRasterName = () => t('layers.newName', { n: doc.layers.filter((l) => l.kind === 'raster').length + 1 });
  const newGroupName = () => t('layers.newGroupName', { n: doc.layers.filter((l) => l.kind === 'group').length + 1 });

  return (
    <div className={`gn-panel ${styles.panel} ${styles.layerPanel}`} data-testid="layer-panel" data-layer-tree data-size="md">
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle} id="layers-title">{t('layers.title')} <span className={styles.help}>({doc.layers.length})</span></h2>
        <IconButton label={t('layers.add')} title={`${t('layers.add')} (⇧⌘N)`} data-testid="layer-add" icon={<Plus />} onClick={() => engine.addRaster(newRasterName())} />
        <IconButton label={engine.picked.length ? t('layers.group') : t('layers.addGroup')} title={engine.picked.length ? `${t('layers.group')} (⌘G)` : t('layers.addGroup')} data-testid="layer-group"
          icon={<FolderPlus />} onClick={() => engine.addGroup(newGroupName())} />
        <IconButton label={t('layers.addText')} icon={<Type />} onClick={() => engine.setTool('text')} />
        <IconButton label={t('layers.import')} title={t('layers.import')} data-testid="layer-import" icon={<ImagePlus />} onClick={() => importRef.current?.click()} />
        <IconButton label={t('layers.boolean')} title={engine.picked.length >= 2 ? t('layers.boolean') : t('layers.booleanNeedTwo')} data-testid="layer-boolean"
          icon={<Combine />} disabled={engine.picked.filter((id) => engine.layer(id)?.kind === 'raster').length < 2} onClick={() => setBoolOpen((o) => !o)} />
        <input ref={importRef} type="file" accept="image/*" hidden onChange={(e) => {
          const f = e.target.files?.[0]; if (f) void engine.importImageFile(f); e.target.value = '';
        }} />
      </div>
      {boolOpen && (
        <div className={styles.boolBar} role="group" aria-label={t('layers.boolean')} data-testid="boolean-ops">
          {(['union', 'subtract', 'intersect', 'exclude'] as const).map((op) => (
            <Button key={op} className={styles.btn} title={t(`layers.boolean.${op}`)} onClick={() => { engine.booleanLayers(op); setBoolOpen(false); (document.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null)?.focus(); }}>{t(`layers.boolean.${op}`)}</Button>
          ))}
        </div>
      )}
      <div className={styles.panelBody} data-gap="rows">
        <div className={styles.layerList} role="tree" aria-labelledby="layers-title" aria-multiselectable="true" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}>
          {rows.map(({ layer: l, depth }) => {
            const th = thumb(l);
            const visible = D.isEffectivelyVisible(doc, l.id);
            const name = l.name;
            return (
              <LayerRow key={l.id}
                className={`${styles.row} ${styles.selMark} ${engine.picked.includes(l.id) ? styles.rowPicked : ''}`}
                name={name} depth={depth} kind={l.kind} selected={active?.id === l.id}
                expanded={l.kind === 'group' ? !l.collapsed : undefined}
                onToggleExpand={l.kind === 'group' ? () => engine.update(l.id, { collapsed: !l.collapsed } as Partial<Layer>, l.collapsed ? 'Expand group' : 'Collapse group') : undefined}
                thumb={l.kind === 'group' ? <Folder size={16} /> : th ? <img src={th} alt="" className={styles.thumbImg} /> : <span className={styles.thumbGlyph}>{l.kind === 'text' ? 'T' : ''}</span>}
                visible={visible} onToggleVisible={() => engine.update(l.id, { visible: !l.visible }, l.visible ? 'Hide layer' : 'Show layer')}
                locked={l.locked} onToggleLock={() => engine.update(l.id, { locked: !l.locked }, l.locked ? 'Unlock layer' : 'Lock layer')}
                alphaLocked={l.alphaLocked} onToggleAlphaLock={l.kind === 'group' ? undefined : () => engine.update(l.id, { alphaLocked: !l.alphaLocked }, 'Alpha lock')}
                clipped={!!l.clipToBelow} onToggleClip={l.kind === 'group' ? undefined : () => engine.update(l.id, { clipToBelow: !l.clipToBelow }, 'Clipping mask')}
                color={l.color}
                actionsTabbable
                labels={{
                  hide: t('layers.toggleVisible', { name }),
                  lock: t('layers.toggleLock', { name }),
                  alphaLock: t('layers.alphaLockOn', { name }), clip: t('layers.clipOn', { name }),
                  color: t('layers.colorLabel'), expand: t('layers.collapse', { name }), collapse: t('layers.collapse', { name }),
                }}
                icons={ROW_ICONS}
                actions={<IconButton size="sm" label={t('layers.menu', { name })} aria-haspopup="menu" icon={<MoreHorizontal />}
                  onClick={(e) => { e.stopPropagation(); engine.activate(l.id); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ id: l.id, x: r.left - 180, y: r.bottom }); }} />}
                drop={drop?.id === l.id ? drop.where : null}
                renaming={renaming === l.id}
                onRename={(v) => { if (v && v !== l.name) engine.update(l.id, { name: v }, 'Rename layer'); setRenaming(null); }}
                onRenameCancel={() => setRenaming(null)}
                data-layer-id={l.id}
                draggable={renaming !== l.id}
                onDragStart={(e) => { dragId.current = l.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); }}
                onDragEnd={() => { dragId.current = null; setDrop(null); }}
                onDragOver={(e) => onDragOver(e, l)} onDrop={onDrop}
                onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) { const a = engine.activeLayer; if (!engine.picked.length && a && a.id !== l.id) engine.picked = [a.id]; engine.togglePick(l.id); } else { engine.activate(l.id); if (engine.picked.length) { engine.picked = []; engine.emit(); } } }}
                onDoubleClick={(e) => { if ((e.target as HTMLElement).closest('button')) return; setRenaming(l.id); }}
                onContextMenu={(e) => { e.preventDefault(); engine.activate(l.id); setMenu({ id: l.id, x: e.clientX, y: e.clientY }); }}
                onKeyDown={(e) => onRowKey(e, l)}
              />
            );
          })}
        </div>
        {doc.background && (
          <LayerRow role="none" aria-hidden="true" className={`${styles.row} ${styles.rowStatic}`} name={t('layers.background')} depth={0} data-bg-row
            thumb={<span className={styles.thumbFill} style={{ background: doc.background }} />} tabIndex={-1} />
        )}
      </div>

      {active && (
        <div className={styles.layerProps} data-testid="layer-props">
          <Slider id="lp-opacity" label={t('layers.opacity')} min={0} max={100} value={Math.round(active.opacity * 100)} unit="%"
            fieldClassName={styles.sliderField} onChange={(v) => engine.updateLive(active.id, { opacity: v / 100 }, 'Layer opacity')} onCommit={() => engine.flush()} />
          <div className={styles.fieldWide}>
            <label className={styles.fieldLabel} htmlFor="lp-blend">{t('layers.blend')}</label>
            <select id="lp-blend" className={`gn-input ${styles.input}`} title={t('layers.blend')} value={active.kind === 'group' && active.passThrough ? '__pass' : active.blend}
              onChange={(e) => {
                if (e.target.value === '__pass') engine.update(active.id, { passThrough: true } as Partial<Layer>, 'Blend mode');
                else engine.update(active.id, { blend: e.target.value as BlendMode, ...(active.kind === 'group' ? { passThrough: false } : {}) } as Partial<Layer>, 'Blend mode');
              }}>
              {active.kind === 'group' && <option value="__pass">{t('layers.passThrough')}</option>}
              {BLENDS.map((b) => <option key={b} value={b}>{t(`blend.${b}`)}</option>)}
            </select>
          </div>
          <div className={styles.swatchRow} role="radiogroup" aria-label={t('layers.colorLabel')}>
            <span className={styles.fieldLabel} title={t('layers.colorLabel')}>{t('layers.colorLabelShort')}</span>
            <button type="button" className={styles.swatch} role="radio" aria-checked={!active.color} aria-label={t('layers.noLabel')}
              onClick={() => engine.update(active.id, { color: undefined }, 'Colour label')}>∅</button>
            {LABELS.map((c) => (
              <button key={c.id} type="button" className={styles.swatch} role="radio" aria-checked={active.color === c.id} aria-label={c.id} style={{ background: c.css }}
                onClick={() => engine.update(active.id, { color: c.id }, 'Colour label')} />
            ))}
          </div>
        </div>
      )}

      <div className={styles.layerTools} role="toolbar" aria-label={t('layers.title')} data-size="md">
        <Button disabled={!active} onClick={() => active && engine.duplicate(active.id)} data-testid="layer-duplicate" icon={<Copy />} title={t('layers.duplicate')} className={styles.btn}>{t('layers.duplicate')}</Button>
        <Button disabled={!canMerge} onClick={() => active && engine.mergeDown(active.id)} icon={<ArrowDownToLine />} title={t('layers.mergeDown')} className={styles.btn}>{t('layers.mergeDownShort')}</Button>
        <Button variant="danger" disabled={!active} data-testid="layer-delete" icon={<Trash2 />} className={styles.btn}
          title={confirmDel && confirmDel === active?.id ? t('layers.deleteConfirm') : t('layers.delete')}
          onClick={() => active && del(active.id)}>{confirmDel && confirmDel === active?.id ? t('layers.deleteConfirm') : t('layers.delete')}</Button>
      </div>

      {menu && <LayerMenu state={menu} onClose={() => setMenu(null)} onRename={(id) => setRenaming(id)} onPrompt={onPromptLayer} onDelete={(id) => engine.remove([id])} />}
    </div>
  );
};

const LayerMenu: React.FC<{ state: MenuState; onClose(): void; onRename(id: string): void; onPrompt(id: string): void; onDelete(id: string): void }> = ({ state, onClose, onRename, onPrompt, onDelete }) => {
  const { engine, t } = useStudio();
  const ref = useRef<HTMLDivElement>(null);
  const l = engine.layer(state.id);
  useEffect(() => {
    (ref.current?.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus();
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  if (!l) return null;
  const below = engine.belowSibling(l.id);
  const items: ({ label: string; run(): void; disabled?: boolean; key?: string } | null)[] = [
    { label: t('layers.rename'), run: () => onRename(l.id), key: 'F2' },
    { label: t('layers.duplicate'), run: () => engine.duplicate(l.id) },
    { label: t('layers.mergeDown'), run: () => engine.mergeDown(l.id), disabled: !(l.kind !== 'group' && below?.kind === 'raster') },
    null,
    { label: t('layers.addGroup'), run: () => engine.groupLayers(engine.picked.length ? engine.picked : [l.id], t('layers.newGroupName', { n: (engine.doc?.layers.filter((x) => x.kind === 'group').length ?? 0) + 1 })), key: '⌘G' },
    { label: t('layers.ungroup'), run: () => engine.ungroup(l.id), disabled: l.kind !== 'group' },
    { label: t('layers.moveOut'), run: () => { const p = engine.layer(l.parentId); if (p) engine.move(l.id, { above: p.id }); }, disabled: !l.parentId },
    { label: t('layers.moveUp'), run: () => { const a = engine.aboveSibling(l.id); if (a) engine.move(l.id, { above: a.id }); }, disabled: !engine.aboveSibling(l.id) },
    { label: t('layers.moveDown'), run: () => { if (below) engine.move(l.id, { below: below.id }); }, disabled: !below },
    null,
    { label: t('layers.alphaLock'), run: () => engine.update(l.id, { alphaLocked: !l.alphaLocked }, 'Alpha lock') },
    { label: t('layers.clip'), run: () => engine.update(l.id, { clipToBelow: !l.clipToBelow }, 'Clipping mask') },
    { label: t('layers.selectAlpha'), run: () => engine.selectLayerAlpha(l.id), disabled: l.kind === 'group' || !mods().selection },
    { label: t('layers.rasterize'), run: () => engine.rasterize(l.id), disabled: l.kind !== 'text' },
    null,
    { label: t('layers.promptLayer'), run: () => onPrompt(l.id), disabled: l.kind !== 'raster' },
    null,
    { label: t('layers.delete'), run: () => onDelete(l.id) },
  ];
  const x = Math.max(8, Math.min(state.x, window.innerWidth - 240));
  const y = Math.max(8, Math.min(state.y, window.innerHeight - 460));
  return (
    <div ref={ref} className={styles.menu} role="menu" aria-label={t('layers.menu', { name: l.name })} style={{ left: x, top: y }} data-testid="layer-menu" data-size="md"
      onKeyDown={(e) => {
        const btns = Array.from(ref.current?.querySelectorAll('button:not(:disabled)') ?? []) as HTMLElement[];
        const i = btns.indexOf(document.activeElement as HTMLElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(); (document.querySelector(`[data-layer-id="${l.id}"]`) as HTMLElement | null)?.focus(); }
      }}>
      {items.map((it, i) => it ? (
        <button key={i} type="button" role="menuitem" className={`gn-menu-item ${styles.menuItem}`} disabled={it.disabled} onClick={() => { onClose(); it.run(); }}>
          <span>{it.label}</span>{it.key && <span className={styles.kbd}>{it.key}</span>}
        </button>
      ) : <div key={i} className={styles.menuSep} role="separator" />)}
    </div>
  );
};
