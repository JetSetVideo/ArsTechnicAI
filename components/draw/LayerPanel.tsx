/**
 * LayerPanel — layer stack top→bottom with groups: thumbnails, rename (double-click), visibility, lock,
 * alpha lock, opacity, blend, clipping, colour label, drag-to-reorder / drag into group, duplicate,
 * merge down, 2-step delete, context menu (incl. "Prompt on this layer…").
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Eye, EyeOff, Lock, Unlock, ChevronDown, ChevronRight, Folder, Plus, FolderPlus, Type, Copy, ArrowDownToLine, Trash2,
  MoreHorizontal, CornerLeftDown,
} from 'lucide-react';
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
const labelCss = (c?: string) => LABELS.find((l) => l.id === c)?.css ?? c;

const thumbCache = new Map<string, string | null>();

type Drop = { id: string; where: 'above' | 'below' | 'into' } | null;

interface MenuState { id: string; x: number; y: number }

export const LayerPanel: React.FC<{ onPromptLayer(id: string): void }> = ({ onPromptLayer }) => {
  const { engine, t } = useStudio();
  const m = mods();
  const doc = engine.doc;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const dragId = useRef<string | null>(null);
  useEffect(() => { if (!confirmDel) return; const tm = setTimeout(() => setConfirmDel(null), 3000); return () => clearTimeout(tm); }, [confirmDel]);

  if (!doc || !m.doc) return <div className={styles.panelBody}><p className={styles.notice} role="status">{t('layers.missing')}</p></div>;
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
  const kindLabel = (l: Layer) => (l.kind === 'raster' ? t('layers.raster') : l.kind === 'text' ? t('layers.text') : t('layers.groupKind'));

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

  const del = (id: string) => { if (confirmDel === id) { engine.remove([id]); setConfirmDel(null); } else setConfirmDel(id); };
  const below = active ? engine.belowSibling(active.id) : null;
  const canMerge = !!(active && active.kind !== 'group' && below && below.kind === 'raster' && m.composite);

  return (
    <div className={styles.panel} data-testid="layer-panel" data-layer-tree>
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle} id="layers-title">{t('layers.title')} <span className={styles.help}>({doc.layers.length})</span></h2>
        <button type="button" className={styles.iconBtn} aria-label={t('layers.add')} title={`${t('layers.add')} (⇧⌘N)`} data-testid="layer-add"
          onClick={() => engine.addRaster(t('layers.newName', { n: doc.layers.filter((l) => l.kind === 'raster').length + 1 }))}><Plus /></button>
        <button type="button" className={styles.iconBtn} aria-label={engine.picked.length ? t('layers.group') : t('layers.addGroup')} title={engine.picked.length ? `${t('layers.group')} (⌘G)` : t('layers.addGroup')} data-testid="layer-group"
          onClick={() => engine.addGroup(t('layers.newGroupName', { n: doc.layers.filter((l) => l.kind === 'group').length + 1 }))}><FolderPlus /></button>
        <button type="button" className={styles.iconBtn} aria-label={t('layers.addText')} title={t('layers.addText')}
          onClick={() => engine.setTool('text')}><Type /></button>
      </div>
      <div className={styles.panelBody} style={{ gap: 0 }}>
        <ul className={styles.layerList} role="tree" aria-labelledby="layers-title" aria-multiselectable="true" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }}>
          {rows.map(({ layer: l, depth }) => {
            const sel = active?.id === l.id;
            const th = thumb(l);
            const dropCls = drop?.id === l.id ? (drop.where === 'into' ? styles.dropInto : drop.where === 'above' ? styles.dropAbove : styles.dropBelow) : '';
            const visible = D.isEffectivelyVisible(doc, l.id);
            return (
              <li key={l.id}
                className={`${styles.row} ${engine.picked.includes(l.id) ? styles.rowPicked : ''} ${!visible ? styles.rowHidden : ''} ${dropCls}`}
                role="treeitem" aria-selected={sel} aria-level={depth + 1} aria-expanded={l.kind === 'group' ? !l.collapsed : undefined}
                tabIndex={sel ? 0 : -1} data-layer-id={l.id} data-kind={l.kind}
                style={{ paddingLeft: 4 + depth * 16 }}
                draggable={renaming !== l.id}
                onDragStart={(e) => { dragId.current = l.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); }}
                onDragEnd={() => { dragId.current = null; setDrop(null); }}
                onDragOver={(e) => onDragOver(e, l)} onDrop={onDrop}
                onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) engine.togglePick(l.id); else { engine.setActive(l.id); if (engine.picked.length) { engine.picked = []; engine.emit(); } } }}
                onDoubleClick={(e) => { if ((e.target as HTMLElement).closest('button')) return; setRenaming(l.id); }}
                onContextMenu={(e) => { e.preventDefault(); engine.setActive(l.id); setMenu({ id: l.id, x: e.clientX, y: e.clientY }); }}
                onKeyDown={(e) => {
                  const i = rows.findIndex((r) => r.layer.id === l.id);
                  if (e.key === 'ArrowDown' && rows[i + 1]) { e.preventDefault(); engine.setActive(rows[i + 1].layer.id); requestAnimationFrame(() => (document.querySelector(`[data-layer-id="${rows[i + 1].layer.id}"]`) as HTMLElement | null)?.focus()); }
                  else if (e.key === 'ArrowUp' && rows[i - 1]) { e.preventDefault(); engine.setActive(rows[i - 1].layer.id); requestAnimationFrame(() => (document.querySelector(`[data-layer-id="${rows[i - 1].layer.id}"]`) as HTMLElement | null)?.focus()); }
                  else if (e.key === 'F2' || e.key === 'Enter') { e.preventDefault(); setRenaming(l.id); }
                  else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ id: l.id, x: r.left + 40, y: r.bottom }); }
                }}
              >
                <span className={styles.indent}>
                  {l.kind === 'group' ? (
                    <button type="button" className={styles.rowBtn} aria-label={t('layers.collapse', { name: l.name })} aria-expanded={!l.collapsed}
                      onClick={(e) => { e.stopPropagation(); engine.update(l.id, { collapsed: !l.collapsed } as Partial<Layer>, l.collapsed ? 'Expand group' : 'Collapse group'); }}>
                      {l.collapsed ? <ChevronRight /> : <ChevronDown />}
                    </button>
                  ) : l.clipToBelow ? <span className={styles.clipMark} style={{ width: 26, display: 'inline-grid', placeItems: 'center' }} title={t('layers.clip')} aria-label={t('layers.clip')}><CornerLeftDown size={14} /></span> : <span style={{ width: 26, display: 'inline-block' }} />}
                </span>
                <span className={styles.thumb} aria-hidden="true">
                  {l.kind === 'group' ? <Folder size={18} /> : th ? <img src={th} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : l.kind === 'text' ? 'T' : null}
                </span>
                <span className={styles.rowMain}>
                  {renaming === l.id ? (
                    <input className={`${styles.input} ${styles.renameInput}`} autoFocus defaultValue={l.name} aria-label={t('layers.renameField')}
                      onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) engine.update(l.id, { name: v }, 'Rename layer'); setRenaming(null); }}
                      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setRenaming(null); } }} />
                  ) : (
                    <span className={styles.rowName} data-testid="layer-name">
                      {l.color && <span className={styles.labelDot} style={{ background: labelCss(l.color), marginRight: 6 }} aria-hidden="true" />}
                      {l.name}
                    </span>
                  )}
                  <span className={styles.rowMeta}>
                    <span>{kindLabel(l)}</span>
                    {l.opacity < 1 && <span>{Math.round(l.opacity * 100)}%</span>}
                    {l.blend !== 'normal' && <span>{t(`blend.${l.blend}`)}</span>}
                    {l.alphaLocked && <span>α🔒</span>}
                    {l.origin?.by === 'ai' && <span>AI</span>}
                    {(l.origin?.by === 'cut' || l.origin?.by === 'copy') && <span>{l.origin.by === 'cut' ? '✂' : '⧉'}</span>}
                  </span>
                </span>
                <span className={styles.rowBtns}>
                  <button type="button" className={styles.rowBtn} aria-pressed={l.visible} aria-label={t('layers.toggleVisible', { name: l.name })} title={l.visible ? t('layers.visible') : t('layers.hidden')}
                    onClick={(e) => { e.stopPropagation(); engine.update(l.id, { visible: !l.visible }, l.visible ? 'Hide layer' : 'Show layer'); }}>{l.visible ? <Eye /> : <EyeOff />}</button>
                  <button type="button" className={styles.rowBtn} aria-pressed={l.locked} aria-label={t('layers.toggleLock', { name: l.name })} title={t('layers.lock')}
                    onClick={(e) => { e.stopPropagation(); engine.update(l.id, { locked: !l.locked }, l.locked ? 'Unlock layer' : 'Lock layer'); }}>{l.locked ? <Lock /> : <Unlock />}</button>
                  <button type="button" className={styles.rowBtn} aria-label={t('layers.menu', { name: l.name })} aria-haspopup="menu"
                    onClick={(e) => { e.stopPropagation(); engine.setActive(l.id); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ id: l.id, x: r.left - 180, y: r.bottom }); }}><MoreHorizontal /></button>
                </span>
              </li>
            );
          })}
        </ul>
        {doc.background && <div className={styles.row} style={{ cursor: 'default' }} aria-hidden="true"><span /><span className={styles.thumb} style={{ background: doc.background }} /><span className={styles.rowMain}><span className={styles.rowName}>{t('layers.background')}</span></span><span /></div>}
      </div>

      {active && (
        <div className={styles.layerProps} data-testid="layer-props">
          <div className={styles.propRow}>
            <label className={styles.srOnly} htmlFor="lp-opacity">{t('layers.opacity')}</label>
            <span className={styles.fieldLabel} aria-hidden="true">{t('layers.opacity')}</span>
            <input id="lp-opacity" type="range" className={styles.range} min={0} max={100} value={Math.round(active.opacity * 100)} aria-valuetext={`${Math.round(active.opacity * 100)}%`}
              onChange={(e) => engine.updateLive(active.id, { opacity: Number(e.target.value) / 100 }, 'Layer opacity')} onPointerUp={() => engine.flush()} />
            <span className={styles.fieldValue}>{Math.round(active.opacity * 100)}%</span>
            <label className={styles.srOnly} htmlFor="lp-blend">{t('layers.blend')}</label>
            <select id="lp-blend" className={styles.select} title={t('layers.blend')} value={active.kind === 'group' && active.passThrough ? '__pass' : active.blend}
              onChange={(e) => {
                if (e.target.value === '__pass') engine.update(active.id, { passThrough: true } as Partial<Layer>, 'Blend mode');
                else engine.update(active.id, { blend: e.target.value as BlendMode, ...(active.kind === 'group' ? { passThrough: false } : {}) } as Partial<Layer>, 'Blend mode');
              }}>
              {active.kind === 'group' && <option value="__pass">{t('layers.passThrough')}</option>}
              {BLENDS.map((b) => <option key={b} value={b}>{t(`blend.${b}`)}</option>)}
            </select>
          </div>
          <details className={styles.group}>
          <summary className={styles.groupSummary}>{t('layers.more')}</summary>
          <div className={styles.groupBody}>
          <div className={styles.row2}>
            <button type="button" className={styles.chip} aria-pressed={active.alphaLocked} onClick={() => engine.update(active.id, { alphaLocked: !active.alphaLocked }, 'Alpha lock')}>{t('layers.alphaLock')}</button>
            {active.kind !== 'group' && <button type="button" className={styles.chip} aria-pressed={active.clipToBelow} onClick={() => engine.update(active.id, { clipToBelow: !active.clipToBelow }, 'Clipping mask')} title={t('layers.clip')}>{t('layers.clip')}</button>}
          </div>
          <div className={styles.row2} role="radiogroup" aria-label={t('layers.colorLabel')}>
            <span className={styles.fieldLabel}>{t('layers.colorLabel')}</span>
            <button type="button" className={styles.swatch} role="radio" aria-checked={!active.color} aria-label={t('layers.noLabel')} style={{ width: 22, minWidth: 22, background: 'transparent' }}
              onClick={() => engine.update(active.id, { color: undefined }, 'Colour label')}>∅</button>
            {LABELS.map((c) => (
              <button key={c.id} type="button" className={styles.swatch} role="radio" aria-checked={active.color === c.id} aria-label={c.id} style={{ width: 22, minWidth: 22, background: c.css }}
                onClick={() => engine.update(active.id, { color: c.id }, 'Colour label')} />
            ))}
          </div>
          </div>
          </details>
        </div>
      )}

      <div className={styles.layerTools} role="toolbar" aria-label={t('layers.title')}>
        <button type="button" className={styles.btn} disabled={!active} onClick={() => active && engine.duplicate(active.id)} data-testid="layer-duplicate"><Copy size={14} /> {t('layers.duplicate')}</button>
        <button type="button" className={styles.btn} disabled={!canMerge} onClick={() => active && engine.mergeDown(active.id)}><ArrowDownToLine size={14} /> {t('layers.mergeDown')}</button>
        <button type="button" className={`${styles.btn} ${confirmDel ? styles.danger : ''}`} disabled={!active} data-testid="layer-delete"
          onClick={() => active && del(active.id)}><Trash2 size={14} /> {confirmDel && confirmDel === active?.id ? t('layers.deleteConfirm') : t('layers.delete')}</button>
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
    { label: t('layers.promptOn'), run: () => onPrompt(l.id), disabled: l.kind !== 'raster' },
    null,
    { label: t('layers.delete'), run: () => onDelete(l.id) },
  ];
  const x = Math.max(8, Math.min(state.x, window.innerWidth - 240));
  const y = Math.max(8, Math.min(state.y, window.innerHeight - 460));
  return (
    <div ref={ref} className={styles.menu} role="menu" aria-label={t('layers.menu', { name: l.name })} style={{ left: x, top: y }} data-testid="layer-menu"
      onKeyDown={(e) => {
        const btns = Array.from(ref.current?.querySelectorAll('button:not(:disabled)') ?? []) as HTMLElement[];
        const i = btns.indexOf(document.activeElement as HTMLElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); onClose(); (document.querySelector(`[data-layer-id="${l.id}"]`) as HTMLElement | null)?.focus(); }
      }}>
      {items.map((it, i) => it ? (
        <button key={i} type="button" role="menuitem" className={styles.menuItem} disabled={it.disabled} onClick={() => { onClose(); it.run(); }}>
          <span>{it.label}</span>{it.key && <span className={styles.kbd}>{it.key}</span>}
        </button>
      ) : <div key={i} className={styles.menuSep} role="separator" />)}
    </div>
  );
};
