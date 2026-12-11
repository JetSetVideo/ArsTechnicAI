/**
 * DrawingStudio — full-screen modal drawing studio (lane `studio`, wave D1; responsive shell H1-B `build-studio`).
 * Contract: docs/swarm/draw/CONTRACT.md §ui. Mounted by the home Draw board and the workshop layer editor.
 * L0 frame (glass-1, bend-1, shadow-out-2) → L1 panels → L2 groups → L3 controls; category colour --gn-cat-edit (data-cat="edit").
 * Layout: desktop = rail | canvas | panels; ≤ 900 px the header folds language/apply/status into "More";
 * ≤ 720 px (phone) canvas first, horizontal tool strip, panels in a bottom sheet (closed by default, `inert` while closed).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Undo2, Redo2, X, Check, Languages, MoreHorizontal, PanelBottomOpen, ChevronDown } from 'lucide-react';
import type { DrawDoc, GenTarget } from '@/lib/draw/types';
import { StudioEngine, type StudioInit } from '@/lib/draw/ui/engine';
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
import { WorkshopBridgeContext, type WorkshopBridge } from './workshopBridge';
import styles from './DrawingStudio.module.css';

export interface DrawingStudioProps {
  open: boolean;
  initial?: StudioInit;
  onClose(): void;
  onApply?(out: { png: string; doc: DrawDoc }): void;   // "Apply" (workshop) / "Add to results" (home)
  applyLabel?: string;
  /** Optional (not in the frozen contract): open Settings at a tab. The studio also dispatches `ars:open-settings`. */
  onOpenSettings?(tab: 'models'): void;
  /** Workshop host only: AI regions (masks) shown on the picture + their side tab. */
  workshop?: WorkshopBridge;
}

type Tab = 'brush' | 'library' | 'color' | 'text' | 'ai';
const BASE_TABS: Tab[] = ['brush', 'library', 'color', 'text', 'ai'];

const LOCALE_KEY = 'ars-draw-locale';
const PHONE_MQ = '(max-width: 720px)';

/** Host callbacks + locale switch, read by the frame from context (no prop forwarding through the shell: R-architect-7). */
type HostProps = Pick<DrawingStudioProps, 'onClose' | 'onApply' | 'applyLabel' | 'onOpenSettings'> & { onLocale(l: DrawLocale): void };
const HostContext = createContext<HostProps | null>(null);

function useMedia(q: string): boolean {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q); if (!mq) return;
    const f = () => setOn(mq.matches); f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [q]);
  return on;
}

export const DrawingStudio: React.FC<DrawingStudioProps> = (props) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!props.open || !mounted) return null;
  return createPortal(<StudioShell {...props} />, document.body);
};

const StudioShell: React.FC<DrawingStudioProps> = ({ initial, open: _open, workshop, ...host }) => {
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

  const onLocale = useCallback((l: DrawLocale) => { setLocale(l); try { localStorage.setItem(LOCALE_KEY, l); } catch { /* private mode */ } }, []);
  const hostValue = useMemo(() => ({ ...host, onLocale }), [host.onClose, host.onApply, host.applyLabel, host.onOpenSettings, onLocale]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <StudioContext.Provider value={ctx}>
      <HostContext.Provider value={hostValue}>
        <WorkshopBridgeContext.Provider value={workshop ?? null}>
          <StudioFrame />
        </WorkshopBridgeContext.Provider>
      </HostContext.Provider>
    </StudioContext.Provider>
  );
};

const StudioFrame: React.FC = () => {
  const { onClose, onApply, applyLabel, onOpenSettings, onLocale } = useContext(HostContext)!;
  const { engine, locale, t } = useStudio();
  const bridge = useContext(WorkshopBridgeContext);
  const TABS = BASE_TABS;
  const rootRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('brush');
  const [aiPreset, setAiPreset] = useState<AiRequestPreset | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [applying, setApplying] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const phone = useMedia(PHONE_MQ);
  const sheetClosed = phone && !sheetOpen;
  const m = mods();

  // Initial focus inside the dialog (programmatic: no focus ring on the canvas edge — R-artist-5b).
  useEffect(() => { requestAnimationFrame(() => (rootRef.current?.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null)?.focus({ focusVisible: false } as FocusOptions)); }, []);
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
  // "More" closes on any pointer-down outside it; focus goes to its first control when it opens.
  useEffect(() => {
    if (!moreOpen) return;
    requestAnimationFrame(() => (moreRef.current?.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus());
    const away = (e: PointerEvent) => { const el = e.target as Element; if (!moreRef.current?.contains(el) && !el.closest?.('[data-testid="more"]')) setMoreOpen(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [moreOpen]);
  useEffect(() => { if (!phone) setSheetOpen(false); }, [phone]);

  const requestClose = useCallback(() => { if (engine.dirty) setConfirmClose(true); else onClose(); }, [engine, onClose]);
  const openSettings = useCallback(() => {
    onOpenSettings?.('models');
    window.dispatchEvent(new CustomEvent('ars:open-settings', { detail: { tab: 'models' } }));
  }, [onOpenSettings]);
  const promptFor = useCallback((mode: GenTarget['mode'], layerId?: string) => { setTab('ai'); setSheetOpen(true); setAiPreset({ mode, layerId, nonce: Date.now() }); }, []);
  const showColor = useCallback(() => { setTab('color'); setSheetOpen(true); }, []);
  const showBrushBoard = useCallback(() => { setTab('brush'); setSheetOpen(true); }, []);
  const promptLayer = useCallback((id: string) => promptFor('replace-layer', id), [promptFor]);
  const promptSelection = useCallback(() => promptFor('selection-fill'), [promptFor]);
  // Workshop AI regions live at the top of the AI tab (where they are used).
  const showRegions = useCallback(() => { setTab('ai'); setSheetOpen(true); }, []);
  // A region picked on the picture opens its tab (prompt field next to it).
  const activeRegion = bridge?.activeRegionId ?? null;
  useEffect(() => { if (activeRegion) setTab('ai'); }, [activeRegion]);

  const apply = async () => {
    if (!onApply || !engine.doc) return;
    setApplying(true);
    try { const png = await engine.exportPng(); await engine.saveNow(); if (png && engine.doc) onApply({ png, doc: engine.doc }); }
    finally { setApplying(false); }
  };

  const vp = () => rootRef.current?.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null;
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Focus trap (controls inside a closed sheet are `inert` and skipped)
    if (e.key === 'Tab') {
      const f = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), summary') ?? [])
        .filter((el) => (el.offsetParent !== null || el === document.activeElement) && !el.closest('[inert]'));
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      // Esc ladder: popover → end text edit → clear selection / drop tool → close sheet → close studio
      if (confirmClose) { setConfirmClose(false); return; }
      if (moreOpen) { setMoreOpen(false); (rootRef.current?.querySelector('[data-testid="more"]') as HTMLElement | null)?.focus(); return; }
      if (engine.editingTextId) { engine.endTextEdit(); return; }
      if (bridge?.activeRegionId) { bridge.selectRegion(null); return; }
      if (engine.dropToolOrSelection()) return;
      if (phone && sheetOpen) { setSheetOpen(false); return; }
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
  const applyText = applyLabel ? (applyLabel.startsWith('studio.') ? t(applyLabel) : applyLabel) : t('studio.addToResults');
  engine.cutLabel = t('cut.layerName');
  const docLabel = engine.doc ? `${engine.doc.name} · ${engine.doc.width}×${engine.doc.height}` : '';
  const undoText = undoLabel ? t('studio.undoLabel', { label: undoLabel }) : t('studio.nothingUndo');
  const redoText = redoLabel ? t('studio.redoLabel', { label: redoLabel }) : t('studio.nothingRedo');

  const localeChips = (
    <div className={styles.headGroup} role="radiogroup" aria-label={t('studio.locale')} data-size="sm">
      <Languages size={14} aria-hidden="true" className={styles.headIcon} />
      {(['en', 'fr'] as const).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={locale === l} className={`gn-chip ${styles.chip}`} onClick={() => onLocale(l)} lang={l} data-locale-btn={l}>{l.toUpperCase()}</button>
      ))}
    </div>
  );
  const applyBtn = (testId: string) => onApply && (
    <button type="button" className={`gn-btn ${styles.btn}`} data-variant="primary" onClick={() => void apply()} disabled={applying || !engine.doc} data-testid={testId}>
      <Check size={14} aria-hidden="true" /> <span className={styles.btnLabel}>{applying ? t('studio.applying') : applyText}</span>
    </button>
  );

  return (
    <div className={styles.root} ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="draw-studio-title" onKeyDown={onKeyDown}
      data-testid="drawing-studio" lang={locale} data-locale={locale} data-cat="edit" data-surround={engine.surround} data-layout={phone ? 'phone' : 'desk'}>
      <div className={styles.frame}>
        <header className={styles.header} data-size="md">
          <span className={styles.titleMark} aria-hidden="true" />
          <h1 className={styles.title} id="draw-studio-title">{t('studio.title')}</h1>
          {engine.doc && <span className={`${styles.docName} ${styles.wideOnly}`}>{docLabel}</span>}
          <span className={styles.spacer} />
          <div className={styles.headGroup}>
            <button type="button" className={`gn-icon-btn`} disabled={!labels.undo.length} onClick={() => engine.undo()} data-testid="undo" aria-label={undoText} title={`${undoText} (⌘Z)`}><Undo2 /></button>
            <button type="button" className={`gn-icon-btn`} disabled={!labels.redo.length} onClick={() => engine.redo()} data-testid="redo" aria-label={redoText} title={`${redoText} (⇧⌘Z)`}><Redo2 /></button>
          </div>
          <span className={`${styles.status} ${styles.wideOnly} ${engine.saveState === 'error' ? styles.statusWarn : ''}`} aria-live="polite" data-testid="save-state" title={engine.saveError ?? undefined}>{saveText}</span>
          <div className={styles.wideOnly}>{localeChips}</div>
          <span className={styles.wideOnly}>{applyBtn('apply')}</span>
          <button type="button" className={`gn-icon-btn ${styles.phoneOnly}`} aria-expanded={sheetOpen} aria-controls="draw-side" data-testid="panels-toggle"
            aria-label={sheetOpen ? t('studio.hidePanels') : t('studio.showPanels')} title={sheetOpen ? t('studio.hidePanels') : t('studio.showPanels')} onClick={() => setSheetOpen((o) => !o)}><PanelBottomOpen /></button>
          <button type="button" className={`gn-icon-btn ${styles.narrowOnly}`} aria-expanded={moreOpen} aria-haspopup="true" aria-controls="draw-more" data-testid="more"
            aria-label={t('studio.more')} title={t('studio.more')} onClick={() => setMoreOpen((o) => !o)}><MoreHorizontal /></button>
          <button type="button" className="gn-icon-btn" onClick={requestClose} aria-label={t('studio.close')} title={`${t('studio.close')} (Esc)`} data-testid="close"><X /></button>
          {moreOpen && (
            <div ref={moreRef} id="draw-more" className={styles.more} role="group" aria-label={t('studio.more')} data-testid="more-panel" data-size="md">
              {engine.doc && <div className={styles.moreMeta}>{docLabel}</div>}
              <div className={`${styles.moreMeta} ${engine.saveState === 'error' ? styles.statusWarn : ''}`}>{saveText}</div>
              <div className={styles.moreRow}>{localeChips}</div>
              {onApply && <div className={styles.moreRow}>{applyBtn('apply-more')}</div>}
            </div>
          )}
        </header>

        <ToolRail onColor={showColor} onBrushBoard={showBrushBoard} />

        {!engine.ready ? (
          <div className={styles.viewportWrap}><p className={`${styles.notice} ${styles.noticePad}`} role="status">{t('studio.loading')}</p></div>
        ) : engine.error ? (
          <div className={styles.viewportWrap}><p className={`${styles.notice} ${styles.noticeError} ${styles.noticePad}`} role="alert">{t('layers.missing')}</p></div>
        ) : (
          <Viewport onPromptSelection={promptSelection} onRegion={showRegions} />
        )}

        <aside id="draw-side" className={styles.side} aria-label={t('studio.panels')} data-open={phone ? String(sheetOpen) : undefined}
          {...(sheetClosed ? ({ inert: '' } as Record<string, string>) : {})} data-testid="side-panels">
          <div className={styles.sheetBar}>
            <span className={styles.help}>{t('studio.panels')}</span>
            <button type="button" className="gn-icon-btn" aria-label={t('studio.hidePanels')} title={t('studio.hidePanels')} onClick={() => setSheetOpen(false)}><ChevronDown /></button>
          </div>
          <section className={`gn-panel ${styles.panel}`}>
            <div className={styles.tabs} role="tablist" aria-label={t('studio.panels')} data-size="md">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" id={`draw-tab-${k}`} aria-controls={`draw-panel-${k}`} aria-selected={tab === k} tabIndex={tab === k ? 0 : -1}
                  className={`gn-tab ${styles.tab}`} onClick={() => setTab(k)} data-tab={k} title={t(`tab.${k}`)}
                  onKeyDown={(e) => {
                    const i = TABS.indexOf(k);
                    const n = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null;
                    if (n) { e.preventDefault(); setTab(n); requestAnimationFrame(() => document.getElementById(`draw-tab-${n}`)?.focus()); }
                  }}>
                  {t(`tab.${k}`)}
                </button>
              ))}
            </div>
            <div role="tabpanel" id={`draw-panel-${tab}`} aria-labelledby={`draw-tab-${tab}`} className={styles.tabPanel} data-size="md">
              {tab === 'brush' && <BrushPanel />}
              {tab === 'library' && <BrushLibrary />}
              {tab === 'color' && <ColorPanel />}
              {tab === 'text' && <TextPanel />}
              {tab === 'ai' && bridge?.panel}
              {tab === 'ai' && <AiPanel preset={aiPreset} onOpenSettings={openSettings} />}
            </div>
          </section>
          <LayerPanel onPromptLayer={promptLayer} />
        </aside>
      </div>

      {!m.rasterize && engine.ready && <span className={styles.srOnly} role="status">{t('brush.missing')}</span>}

      {confirmClose && (
        <div className={styles.scrim}>
          <div className={`gn-dialog ${styles.dialog}`} role="alertdialog" aria-modal="true" aria-labelledby="draw-discard-title" aria-describedby="draw-discard-body" data-testid="discard-dialog" data-size="md">
            <h2 className={styles.dialogTitle} id="draw-discard-title">{t('studio.discard.title')}</h2>
            <p id="draw-discard-body" className={`${styles.help} ${styles.helpMd}`}>{t('studio.discard.body')}</p>
            <div className={styles.dialogBtns}>
              <button type="button" className={`gn-btn ${styles.btn}`} autoFocus onClick={() => setConfirmClose(false)}>{t('studio.discard.keep')}</button>
              <button type="button" className={`gn-btn ${styles.btn}`} data-variant="danger" onClick={() => { engine.flush(); onClose(); }} data-testid="discard-confirm">{t('studio.discard.close')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DrawingStudio;
