/**
 * DrawingStudio — full-screen modal drawing studio (lane `studio`, wave D1).
 * Contract: docs/swarm/draw/CONTRACT.md §ui. Mounted by the home Draw board and the workshop layer editor.
 * L0 frame (glass-1, bend-1, shadow-out-2) → L1 panels → L2 groups → L3 controls; category colour --gn-cat-edit.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Undo2, Redo2, X, Check, Languages } from 'lucide-react';
import type { DrawDoc, GenTarget } from '@/lib/draw/types';
import { StudioEngine } from '@/lib/draw/ui/engine';
import { moduleStatus, mods } from '@/lib/draw/ui/modules';
import { commandFor, isTypingTarget } from '@/lib/draw/ui/shortcuts';
import { StudioContext, makeT, useStudio } from '@/lib/draw/ui/useStudio';
import { detectDrawLocale, type DrawLocale } from '@/lib/draw/i18n';
import { Viewport } from './Viewport';
import { ToolRail } from './ToolRail';
import { BrushPanel } from './BrushPanel';
import { BrushLibrary } from './BrushLibrary';
import { LayerPanel } from './LayerPanel';
import { TextPanel } from './TextPanel';
import { AiPanel, type AiRequestPreset } from './AiPanel';
import { ColorPanel } from './ColorPanel';
import styles from './DrawingStudio.module.css';

export interface DrawingStudioProps {
  open: boolean;
  initial?: { docId?: string; backgroundImage?: string; width?: number; height?: number; name?: string; source?: DrawDoc['source'] };
  onClose(): void;
  onApply?(out: { png: string; doc: DrawDoc }): void;   // "Apply" (workshop) / "Add to results" (home)
  applyLabel?: string;
  /** Optional (not in the frozen contract): open Settings at a tab. The studio also dispatches `ars:open-settings`. */
  onOpenSettings?(tab: 'models'): void;
}

type Tab = 'brush' | 'library' | 'color' | 'text' | 'ai';
const TABS: Tab[] = ['brush', 'library', 'color', 'text', 'ai'];

const LOCALE_KEY = 'ars-draw-locale';

export const DrawingStudio: React.FC<DrawingStudioProps> = (props) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!props.open || !mounted) return null;
  return createPortal(<StudioShell {...props} />, document.body);
};

const StudioShell: React.FC<DrawingStudioProps> = ({ initial, onClose, onApply, applyLabel, onOpenSettings }) => {
  const engineRef = useRef<StudioEngine | null>(null);
  if (!engineRef.current) engineRef.current = new StudioEngine();
  const engine = engineRef.current;
  const [locale, setLocale] = useState<DrawLocale>(() => detectDrawLocale());
  const ctx = useMemo(() => ({ engine, locale, t: makeT(locale) }), [engine, locale]);
  const opener = useRef<HTMLElement | null>(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);

  useEffect(() => {
    void engine.init({ ...initial, lang: locale });
    const w = window as unknown as { __drawStudio?: unknown };
    w.__drawStudio = { engine, modules: moduleStatus };
    return () => { engine.flush(); const o = opener.current; if (o && document.contains(o)) o.focus(); if (w.__drawStudio && (w.__drawStudio as { engine: unknown }).engine === engine) delete w.__drawStudio; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeLocale = (l: DrawLocale) => { setLocale(l); try { localStorage.setItem(LOCALE_KEY, l); } catch { /* private mode */ } };

  return (
    <StudioContext.Provider value={ctx}>
      <StudioFrame onClose={onClose} onApply={onApply} applyLabel={applyLabel} onOpenSettings={onOpenSettings} onLocale={changeLocale} />
    </StudioContext.Provider>
  );
};

const StudioFrame: React.FC<Pick<DrawingStudioProps, 'onClose' | 'onApply' | 'applyLabel' | 'onOpenSettings'> & { onLocale(l: DrawLocale): void }> = ({ onClose, onApply, applyLabel, onOpenSettings, onLocale }) => {
  const { engine, locale, t } = useStudio();
  const rootRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('brush');
  const [aiPreset, setAiPreset] = useState<AiRequestPreset | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [applying, setApplying] = useState(false);
  const m = mods();

  // Initial focus inside the dialog.
  useEffect(() => { requestAnimationFrame(() => (rootRef.current?.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null)?.focus()); }, []);
  // Text layer becomes active → show the Text tab (Procreate opens the keyboard + text bar).
  const activeKind = engine.activeLayer?.kind;
  const editing = engine.editingTextId;
  useEffect(() => { if (editing) setTab('text'); }, [editing]);
  useEffect(() => { if (activeKind === 'text' && engine.tool === 'text') setTab('text'); }, [activeKind]); // eslint-disable-line react-hooks/exhaustive-deps
  // The contextual tab follows the tool: paint tools show the brush, the text tool shows typography.
  const tool = engine.tool;
  useEffect(() => {
    if ((tool === 'brush' || tool === 'eraser' || tool === 'smudge') && (tab === 'text' || tab === 'ai')) setTab('brush');
    else if (tool === 'text' && tab !== 'text') setTab('text');
  }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps

  const requestClose = useCallback(() => { if (engine.dirty) setConfirmClose(true); else onClose(); }, [engine, onClose]);
  const openSettings = useCallback(() => {
    onOpenSettings?.('models');
    window.dispatchEvent(new CustomEvent('ars:open-settings', { detail: { tab: 'models' } }));
  }, [onOpenSettings]);
  const promptOn = useCallback((mode: GenTarget['mode'], layerId?: string) => { setTab('ai'); setAiPreset({ mode, layerId, nonce: Date.now() }); }, []);

  const apply = async () => {
    if (!onApply || !engine.doc) return;
    setApplying(true);
    try { const png = await engine.exportPng(); if (png && engine.doc) onApply({ png, doc: engine.doc }); }
    finally { setApplying(false); }
  };

  const vp = () => rootRef.current?.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null;
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Focus trap
    if (e.key === 'Tab') {
      const f = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), summary') ?? []).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (confirmClose) { setConfirmClose(false); return; }
      if (engine.editingTextId) { engine.endTextEdit(); return; }
      requestClose(); return;
    }
    if (isTypingTarget(e.target) || confirmClose) return;
    const cmd = commandFor(e.nativeEvent);
    if (!cmd) return;
    e.preventDefault();
    const v = vp(); const w = v?.clientWidth ?? 800, h = v?.clientHeight ?? 600;
    switch (cmd.kind) {
      case 'tool': engine.setTool(cmd.tool); break;
      case 'undo': engine.undo(); break;
      case 'redo': engine.redo(); break;
      case 'zoomIn': if (v) v.dataset.userZoom = '1'; engine.zoomAt(1.25, w / 2, h / 2); break;
      case 'zoomOut': if (v) v.dataset.userZoom = '1'; engine.zoomAt(0.8, w / 2, h / 2); break;
      case 'fit': engine.fit(w, h); break;
      case 'actual': if (v) v.dataset.userZoom = '1'; engine.actualSize(w, h); break;
      case 'deselect': engine.setSelection(null); break;
      case 'invert': engine.invertSelection(); break;
      case 'cutLayer': if (engine.doc?.selection) engine.cutOrCopy('cut'); break;
      case 'copyLayer': if (engine.doc?.selection) engine.cutOrCopy('copy'); else if (engine.activeLayer) engine.duplicate(engine.activeLayer.id); break;
      case 'newLayer': engine.addRaster(t('layers.newName', { n: (engine.doc?.layers.filter((l) => l.kind === 'raster').length ?? 0) + 1 })); break;
      case 'group': if (engine.picked.length) engine.groupLayers(engine.picked, t('layers.newGroupName', { n: (engine.doc?.layers.filter((l) => l.kind === 'group').length ?? 0) + 1 })); else if (engine.activeLayer) engine.groupLayers([engine.activeLayer.id], t('layers.newGroupName', { n: (engine.doc?.layers.filter((l) => l.kind === 'group').length ?? 0) + 1 })); break;
      case 'sizeDown': case 'sizeUp': {
        const b = engine.brush; if (!b) break;
        const step = Math.max(1, Math.round(b.size * 0.1));
        engine.setBrushParam('size', Math.min(1000, Math.max(1, b.size + (cmd.kind === 'sizeUp' ? step : -step))));
        break;
      }
    }
  };

  const labels = engine.labels();
  // History.labels() lists most recent first.
  const undoLabel = labels.undo[0];
  const redoLabel = labels.redo[0];
  const saveText = engine.saveState === 'saving' ? t('studio.saving') : engine.saveState === 'saved' ? t('studio.saved', { time: new Date(engine.savedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) }) : engine.saveState === 'error' ? t('studio.saveFailed') : t('studio.notSaved');
  const applyText = applyLabel ?? t('studio.addToResults');

  return (
    <div className={styles.root} ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="draw-studio-title" onKeyDown={onKeyDown} data-testid="drawing-studio" lang={locale} data-locale={locale}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <span className={styles.titleMark} aria-hidden="true" />
          <h1 className={styles.title} id="draw-studio-title">{t('studio.title')}</h1>
          {engine.doc && <span className={styles.docName}>{engine.doc.name} · {engine.doc.width}×{engine.doc.height}</span>}
          <span className={styles.spacer} />
          <div className={styles.headGroup}>
            <button type="button" className={styles.iconBtn} disabled={!labels.undo.length} onClick={() => engine.undo()} data-testid="undo"
              aria-label={undoLabel ? t('studio.undoLabel', { label: undoLabel }) : t('studio.nothingUndo')} title={`${undoLabel ? t('studio.undoLabel', { label: undoLabel }) : t('studio.nothingUndo')} (⌘Z)`}><Undo2 /></button>
            <button type="button" className={styles.iconBtn} disabled={!labels.redo.length} onClick={() => engine.redo()} data-testid="redo"
              aria-label={redoLabel ? t('studio.redoLabel', { label: redoLabel }) : t('studio.nothingRedo')} title={`${redoLabel ? t('studio.redoLabel', { label: redoLabel }) : t('studio.nothingRedo')} (⇧⌘Z)`}><Redo2 /></button>
          </div>
          <span className={`${styles.status} ${engine.saveState === 'error' ? styles.statusWarn : ''}`} aria-live="polite" data-testid="save-state" title={engine.saveError ?? undefined}>{saveText}</span>
          <div className={styles.headGroup} role="radiogroup" aria-label={t('studio.locale')}>
            <Languages size={14} aria-hidden="true" style={{ color: 'var(--gn-text-3)', marginLeft: 4 }} />
            {(['en', 'fr'] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={locale === l} className={styles.chip} style={{ minHeight: 26 }} onClick={() => onLocale(l)} lang={l} data-locale-btn={l}>{l.toUpperCase()}</button>
            ))}
          </div>
          {onApply && (
            <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={() => void apply()} disabled={applying || !engine.doc} data-testid="apply">
              <Check size={14} /> {applying ? t('studio.applying') : applyText}
            </button>
          )}
          <button type="button" className={styles.iconBtn} onClick={requestClose} aria-label={t('studio.close')} title={`${t('studio.close')} (Esc)`} data-testid="close"><X /></button>
        </header>

        <ToolRail onColor={() => setTab('color')} />

        {!engine.ready ? (
          <div className={styles.viewportWrap}><p className={styles.notice} role="status" style={{ margin: 16 }}>{t('studio.loading')}</p></div>
        ) : engine.error ? (
          <div className={styles.viewportWrap}><p className={`${styles.notice} ${styles.noticeError}`} role="alert" style={{ margin: 16 }}>{t('layers.missing')}</p></div>
        ) : (
          <Viewport onPromptSelection={() => promptOn('selection-fill')} />
        )}

        <aside className={styles.side} aria-label={t('studio.panels')}>
          <section className={styles.panel}>
            <div className={styles.tabs} role="tablist" aria-label={t('studio.panels')}>
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" id={`draw-tab-${k}`} aria-controls={`draw-panel-${k}`} aria-selected={tab === k} tabIndex={tab === k ? 0 : -1}
                  className={styles.tab} onClick={() => setTab(k)} data-tab={k}
                  onKeyDown={(e) => {
                    const i = TABS.indexOf(k);
                    const n = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null;
                    if (n) { e.preventDefault(); setTab(n); requestAnimationFrame(() => document.getElementById(`draw-tab-${n}`)?.focus()); }
                  }}>
                  {t(k === 'color' ? 'tab.color' : `tab.${k}`)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`draw-panel-${tab}`} aria-labelledby={`draw-tab-${tab}`} className={styles.tabPanel}>
              {tab === 'brush' && <BrushPanel />}
              {tab === 'library' && <BrushLibrary />}
              {tab === 'color' && <ColorPanel />}
              {tab === 'text' && <TextPanel />}
              {tab === 'ai' && <AiPanel preset={aiPreset} onOpenSettings={openSettings} />}
            </div>
          </section>
          <LayerPanel onPromptLayer={(id) => promptOn('replace-layer', id)} />
        </aside>
      </div>

      {!m.rasterize && engine.ready && <span className={styles.srOnly} role="status">{t('brush.missing')}</span>}

      {confirmClose && (
        <div className={styles.scrim}>
          <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="draw-discard-title" aria-describedby="draw-discard-body" data-testid="discard-dialog">
            <h2 className={styles.dialogTitle} id="draw-discard-title">{t('studio.discard.title')}</h2>
            <p id="draw-discard-body" className={styles.help} style={{ fontSize: 'var(--gn-size-md)' }}>{t('studio.discard.body')}</p>
            <div className={styles.dialogBtns}>
              <button type="button" className={styles.btn} autoFocus onClick={() => setConfirmClose(false)}>{t('studio.discard.keep')}</button>
              <button type="button" className={`${styles.btn} ${styles.danger}`} onClick={() => { engine.flush(); onClose(); }} data-testid="discard-confirm">{t('studio.discard.close')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DrawingStudio;
