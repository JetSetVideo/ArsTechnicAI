/**
 * AiPanel — generate onto a layer or a selection with any adapter (built-in or custom model).
 * Key status per model with a "Set key" link (Settings › AI Models); typed error messages from GenError codes.
 * R19 FIX SPEND (Q1, BRK-02): the fill shows its price, asks above the project limit like the toolbar (deliberate press,
 * Enter never spends) and only ONE call is ever in flight (lib/draw/ai/spend.ts gate, taken before the first await) —
 * ⌘↵ twice sends one request.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Square, KeyRound } from 'lucide-react';
import type { GenAdapter, GenTarget, Layer } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { Slider } from '@/components/ui/primitives';
import { AI_FILL_BUSY, aiFillQuote, aiFillRunning, aiFillUsd, beginAiFill, endAiFill, formatAiUsd, type AiFillQuote } from '@/lib/draw/ai/spend';
import { isDeliberateConfirm, projectLimit } from '@/lib/pipeline/runQuote';
import { usePipelineStore } from '@/stores/pipelineStore';
import styles from './DrawingStudio.module.css';

export interface AiRequestPreset { mode: GenTarget['mode']; layerId?: string; nonce: number }

type Phase = { kind: 'idle' } | { kind: 'running'; started: number } | { kind: 'done'; layerName: string } | { kind: 'error'; code: string; message: string };

export const AiPanel: React.FC<{ preset: AiRequestPreset | null; onOpenSettings(): void }> = ({ preset, onOpenSettings }) => {
  const { engine, t } = useStudio();
  const m = mods();
  const [adapterId, setAdapterId] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [negative, setNegative] = useState('');
  const [mode, setMode] = useState<GenTarget['mode']>('new-layer');
  const [layerId, setLayerId] = useState<string | null>(null);
  const [strength, setStrength] = useState(0.7);
  const [context, setContext] = useState<'composite' | 'layer'>('composite');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [, setTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  /** The confirm for a fill above the limit / with an unknown price (opened at, quote). */
  const [ask, setAsk] = useState<{ at: number; quote: AiFillQuote } | null>(null);
  const [busyNote, setBusyNote] = useState('');
  const cancelAskRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (ask) cancelAskRef.current?.focus(); }, [ask]);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (phase.kind !== 'idle') statusRef.current?.scrollIntoView({ block: 'nearest' }); }, [phase.kind]);

  const adapters: GenAdapter[] = (() => { try { return m.adapters?.listAdapters() ?? []; } catch { return []; } })();
  useEffect(() => { const first = adapters.find((a) => a.supports.edit || a.supports.textToImage) ?? adapters[0]; if (!adapterId && first) setAdapterId(first.id); }, [adapterId, adapters]);
  useEffect(() => {
    if (!preset) return;
    setMode(preset.mode); setLayerId(preset.layerId ?? null);
    if (preset.mode === 'replace-layer') setContext('layer');
    requestAnimationFrame(() => promptRef.current?.focus());
  }, [preset]);
  useEffect(() => { if (phase.kind !== 'running') return; const iv = setInterval(() => setTick((x) => x + 1), 500); return () => clearInterval(iv); }, [phase.kind]);

  if (!m.run || !m.adapters) return <div className={styles.panelBody}><p className={styles.notice} role="status">{t('ai.missing')}</p></div>;

  const adapter = adapters.find((a) => a.id === adapterId);
  const keyState = adapter ? adapter.keyStatus() : 'missing';
  const targetLayer: Layer | null = engine.layer(mode === 'replace-layer' ? (layerId ?? engine.doc?.activeLayerId) : engine.doc?.activeLayerId);
  const sel = engine.doc?.selection ?? null;
  const builtIn = adapters.filter((a) => a.provider !== 'custom');
  const custom = adapters.filter((a) => a.provider === 'custom');

  const errorText = (code: string, message: string) => {
    const known = ['NO_KEY', 'RATE_LIMIT', 'TOO_LARGE', 'UNSUPPORTED', 'ABORTED', 'NETWORK', 'PROVIDER'];
    if (!known.includes(code)) return t('ai.err.UNKNOWN', { msg: message });
    return t(`ai.err.${code}`, { model: adapter?.label ?? adapterId, msg: message });
  };

  // The price of one fill with the current model / prompt, against the toolbar's project limit.
  const quote = aiFillQuote(aiFillUsd(adapter, { prompt, negative, pictures: 1 + (sel ? 1 : 0), model: undefined }), projectLimit(usePipelineStore.getState().nodes));

  const run = async (confirmed = false) => {
    // One call in flight: a second ⌘↵ / press while one runs (or while its confirm is open) sends nothing.
    if (aiFillRunning() || phase.kind === 'running') { setBusyNote(AI_FILL_BUSY); return; }
    if (ask && !confirmed) return;
    const doc = engine.doc; const surfaces = engine.surfaces;
    if (!doc || !surfaces || !adapter) return;
    if (!prompt.trim()) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needPrompt') }); return; }
    if (mode === 'selection-fill' && !sel) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needSelection') }); return; }
    if (mode === 'replace-layer' && (!targetLayer || targetLayer.kind !== 'raster')) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needLayer') }); return; }
    // Above the limit (or a model with no known price): ask first, like the toolbar.
    if (quote.needsConfirm && !confirmed && adapter.keyStatus() === 'set') { setAsk({ at: Date.now(), quote }); return; }
    const token = beginAiFill();
    if (!token) { setBusyNote(AI_FILL_BUSY); return; }
    setBusyNote('');
    engine.flush();
    const ac = new AbortController(); abortRef.current = ac;
    setPhase({ kind: 'running', started: Date.now() });
    const target: GenTarget = { mode, layerId: mode === 'replace-layer' ? targetLayer!.id : doc.activeLayerId ?? undefined, selection: mode === 'new-layer' ? sel : mode === 'selection-fill' ? sel : null };
    // replace-layer changes pixels in place: snapshot them for undo if the module doesn't return patches
    const snapId = mode === 'replace-layer' ? targetLayer!.id : null;
    const snapSurf = snapId ? surfaces.get(snapId) : undefined;
    const snapRect = snapSurf ? { x: 0, y: 0, w: snapSurf.width, h: snapSurf.height } : null;
    const before = snapId && snapRect ? surfaces.read(snapId, snapRect) : null;
    try {
      const r = await m.run!.generateOnto(doc, surfaces, { prompt, negativePrompt: negative || undefined, adapterId: adapter.id, target, strength, context, text: engine.text, signal: ac.signal });
      let pixels = r.pixels;
      if (!pixels?.length && snapId && snapRect && before) {
        const after = surfaces.read(snapId, snapRect);
        if (after && after.width === before.width) pixels = [{ id: snapId, rect: snapRect, before, after }];
      }
      if (engine.doc !== doc) { /* user kept working: still record the result on top */ }
      engine.commit(mods().doc!.setActive(r.doc, r.layerId), `AI fill: ${prompt.trim().slice(0, 40)}${prompt.trim().length > 40 ? '…' : ''}`, pixels);
      setPhase({ kind: 'done', layerName: engine.layer(r.layerId)?.name ?? '' });
    } catch (e) {
      const code = (e as { code?: string })?.code ?? 'UNKNOWN';
      setPhase({ kind: 'error', code, message: e instanceof Error ? e.message : String(e) });
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      endAiFill(token);
      setBusyNote('');
    }
  };
  const closeAsk = () => { setAsk(null); setTimeout(() => promptRef.current?.focus(), 0); };

  const running = phase.kind === 'running';
  return (
    <div className={styles.panelBody} data-testid="ai-panel">
      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('ai.model')}</h3>
        {adapters.length === 0 ? <p className={styles.notice}>{t('ai.noAdapters')}</p> : (
          <select className={`gn-input ${styles.input}`} value={adapterId} aria-label={t('ai.model')} onChange={(e) => setAdapterId(e.target.value)} data-testid="ai-model">
            {builtIn.map((a) => <option key={a.id} value={a.id} disabled={!a.supports.edit && !a.supports.textToImage}>{a.label} — {a.keyStatus() === 'set' ? t('ai.key.set') : t('ai.key.missing')}</option>)}
            {custom.length > 0 && <optgroup label={t('ai.custom')}>{custom.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.keyStatus() === 'set' ? t('ai.key.set') : t('ai.key.missing')}</option>)}</optgroup>}
          </select>
        )}
        <div className={styles.row2}>
          <span className={`${styles.keyState} ${keyState === 'set' ? styles.keyStateOk : ''}`} aria-live="polite" data-testid="ai-key-status">
            <KeyRound size={13} /> {keyState === 'set' ? t('ai.key.set') : t('ai.key.missing')}
          </span>
          <button type="button" className={`gn-btn ${styles.btn}`} onClick={onOpenSettings} data-testid="ai-set-key">{t('ai.setKey')}</button>
        </div>
      </section>

      <section className={styles.group}>
        <label className={styles.groupLabel} htmlFor="ai-prompt">{t('ai.prompt')}</label>
        <textarea id="ai-prompt" ref={promptRef} className={`gn-input ${styles.textarea}`} value={prompt} placeholder={t('ai.promptPh')} onChange={(e) => setPrompt(e.target.value)} data-testid="ai-prompt"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void run(); } }} />
        <label className={styles.fieldLabel} htmlFor="ai-neg">{t('ai.negative')}</label>
        <input id="ai-neg" className={`gn-input ${styles.input}`} value={negative} placeholder={t('ai.negativePh')} onChange={(e) => setNegative(e.target.value)} />
      </section>

      <section className={styles.group}>
        <h3 className={styles.groupLabel} id="ai-target">{t('ai.target')}</h3>
        <div className={styles.cats} role="radiogroup" aria-labelledby="ai-target">
          {(['new-layer', 'replace-layer', 'selection-fill'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={`gn-chip ${styles.chip}`} data-target={k}
              disabled={k === 'selection-fill' && !sel} onClick={() => { setMode(k); if (k === 'replace-layer') setLayerId(engine.doc?.activeLayerId ?? null); }}>{t(`ai.target.${k}`)}</button>
          ))}
        </div>
        {mode === 'replace-layer' && <p className={styles.help}>{targetLayer ? `→ ${targetLayer.name}` : t('ai.needLayer')}</p>}
        {mode === 'selection-fill' && !sel && <p className={styles.help}>{t('ai.needSelection')}</p>}
        <Slider id="ai-strength" label={t('ai.strength')} min={0} max={1} step={0.05} value={strength} fieldClassName={styles.sliderField}
          format={(x) => `${Math.round(x * 100)}%`} onChange={setStrength} />
        <div className={styles.cats} role="radiogroup" aria-label={t('ai.context')}>
          <span className={styles.fieldLabel}>{t('ai.context')}</span>
          {(['composite', 'layer'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={context === k} className={`gn-chip ${styles.chip}`} onClick={() => setContext(k)}>{t(`ai.context.${k}`)}</button>
          ))}
        </div>
      </section>

      {ask && (
        <div className={styles.notice} role="alertdialog" aria-labelledby="ai-ask-title" aria-describedby="ai-ask-note" data-testid="ai-confirm"
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') closeAsk();
            // Enter never spends: on Spend it does nothing, anywhere else it cancels.
            if (e.key === 'Enter') { e.preventDefault(); if (!(e.target as HTMLElement).closest('[data-testid=ai-confirm-yes]')) closeAsk(); }
          }}>
          <strong id="ai-ask-title">{ask.quote.usd === null ? `Run ${adapter?.label ?? 'this model'}? Its price is unknown` : `Spend ≈ ${formatAiUsd(ask.quote.usd)} on 1 AI fill?`}</strong>
          <p id="ai-ask-note" className={styles.help}>
            {ask.quote.usd === null
              ? 'This app does not know what your custom model charges, so it asks every time. One call is sent.'
              : `That is over your ${formatAiUsd(ask.quote.limit)} limit (the lowest “Ask before spending more than” of your Generate cards). One call is sent.`}
          </p>
          <div className={styles.row2}>
            <button type="button" ref={cancelAskRef} className={`gn-btn ${styles.btn}`} onClick={closeAsk} data-testid="ai-confirm-no">Cancel</button>
            <button type="button" className={`gn-btn ${styles.btn}`} data-variant="primary" data-testid="ai-confirm-yes"
              title="Spend: press once (a double-click or a press right after this opens is ignored)"
              onClick={(e) => { if (!ask || !isDeliberateConfirm(ask.at, Date.now(), e.detail)) return; setAsk(null); void run(true); }}>
              {ask.quote.usd === null ? 'Run it' : `Spend ≈ ${formatAiUsd(ask.quote.usd)}`}
            </button>
          </div>
        </div>
      )}
      <div className={styles.row2}>
        {!running ? (
          <button type="button" className={`gn-btn ${styles.btn}`} data-variant="primary" onClick={(e) => { if (e.detail < 2) void run(); }} disabled={!adapter} aria-disabled={!!ask || undefined} data-testid="ai-generate"
            aria-label={`${t('ai.generate')} · ${quote.line}`} title={`${t('ai.generate')} (⌘↵) · ${quote.line}`}><Sparkles size={14} /> {t('ai.generate')} <span className={styles.kbd}>⌘↵</span></button>
        ) : (
          <button type="button" className={`gn-btn ${styles.btn}`} data-variant="danger" onClick={() => abortRef.current?.abort()} data-testid="ai-cancel"><Square size={14} /> {t('ai.cancel')}</button>
        )}
      </div>
      <p className={styles.help} data-testid="ai-price" data-usd={quote.usd === null ? '' : quote.usd.toFixed(4)} data-asks={quote.needsConfirm ? '1' : '0'}>{quote.line}</p>
      <div ref={statusRef} aria-live="polite" data-testid="ai-status">
        {busyNote && <p className={styles.notice} role="status" data-testid="ai-busy">{busyNote}</p>}
        {running && <p className={styles.notice} role="status"><progress aria-label={t('ai.generate')} style={{ width: '100%' }} /> {t('ai.running', { s: Math.round((Date.now() - (phase as { started: number }).started) / 1000) })}</p>}
        {phase.kind === 'done' && <p className={`${styles.notice} ${styles.noticeOk}`} role="status">{t('ai.done', { name: phase.layerName })}</p>}
        {phase.kind === 'error' && (
          <div className={`${styles.notice} ${styles.noticeError}`} role="alert" data-code={phase.code} data-testid="ai-error">
            {phase.code === 'LOCAL' ? phase.message : errorText(phase.code, phase.message)}
            {phase.code === 'NO_KEY' && <div className={styles.row2}><button type="button" className={`gn-btn ${styles.btn}`} onClick={onOpenSettings}>{t('ai.setKey')}</button></div>}
          </div>
        )}
      </div>
    </div>
  );
};
