/**
 * AiPanel — generate onto a layer or a selection with any adapter (built-in or custom model).
 * Key status per model with a "Set key" link (Settings › AI Models); typed error messages from GenError codes.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, Square, KeyRound } from 'lucide-react';
import type { GenAdapter, GenTarget, Layer } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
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

  const run = async () => {
    const doc = engine.doc; const surfaces = engine.surfaces;
    if (!doc || !surfaces || !adapter) return;
    if (!prompt.trim()) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needPrompt') }); return; }
    if (mode === 'selection-fill' && !sel) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needSelection') }); return; }
    if (mode === 'replace-layer' && (!targetLayer || targetLayer.kind !== 'raster')) { setPhase({ kind: 'error', code: 'LOCAL', message: t('ai.needLayer') }); return; }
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
      abortRef.current = null;
    }
  };

  const running = phase.kind === 'running';
  return (
    <div className={styles.panelBody} data-testid="ai-panel">
      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('ai.model')}</h3>
        {adapters.length === 0 ? <p className={styles.notice}>{t('ai.noAdapters')}</p> : (
          <select className={styles.select} value={adapterId} aria-label={t('ai.model')} onChange={(e) => setAdapterId(e.target.value)} data-testid="ai-model">
            {builtIn.map((a) => <option key={a.id} value={a.id} disabled={!a.supports.edit && !a.supports.textToImage}>{a.label} — {a.keyStatus() === 'set' ? t('ai.key.set') : t('ai.key.missing')}</option>)}
            {custom.length > 0 && <optgroup label={t('ai.custom')}>{custom.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.keyStatus() === 'set' ? t('ai.key.set') : t('ai.key.missing')}</option>)}</optgroup>}
          </select>
        )}
        <div className={styles.row2}>
          <span className={styles.chip} aria-live="polite" data-testid="ai-key-status" style={{ cursor: 'default', borderColor: keyState === 'set' ? 'var(--gn-cat-publish)' : 'var(--gn-neon-amber)' }}>
            <KeyRound size={13} /> {keyState === 'set' ? t('ai.key.set') : t('ai.key.missing')}
          </span>
          <button type="button" className={styles.btn} onClick={onOpenSettings} data-testid="ai-set-key">{t('ai.setKey')}</button>
        </div>
      </section>

      <section className={styles.group}>
        <label className={styles.groupLabel} htmlFor="ai-prompt">{t('ai.prompt')}</label>
        <textarea id="ai-prompt" ref={promptRef} className={styles.textarea} value={prompt} placeholder={t('ai.promptPh')} onChange={(e) => setPrompt(e.target.value)} data-testid="ai-prompt"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void run(); } }} />
        <label className={styles.fieldLabel} htmlFor="ai-neg">{t('ai.negative')}</label>
        <input id="ai-neg" className={styles.input} value={negative} placeholder={t('ai.negativePh')} onChange={(e) => setNegative(e.target.value)} />
      </section>

      <section className={styles.group}>
        <h3 className={styles.groupLabel} id="ai-target">{t('ai.target')}</h3>
        <div className={styles.cats} role="radiogroup" aria-labelledby="ai-target">
          {(['new-layer', 'replace-layer', 'selection-fill'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={styles.chip} data-target={k}
              disabled={k === 'selection-fill' && !sel} onClick={() => { setMode(k); if (k === 'replace-layer') setLayerId(engine.doc?.activeLayerId ?? null); }}>{t(`ai.target.${k}`)}</button>
          ))}
        </div>
        {mode === 'replace-layer' && <p className={styles.help}>{targetLayer ? `→ ${targetLayer.name}` : t('ai.needLayer')}</p>}
        {mode === 'selection-fill' && !sel && <p className={styles.help}>{t('ai.needSelection')}</p>}
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="ai-strength">{t('ai.strength')}</label>
          <input id="ai-strength" type="range" className={styles.range} min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
          <span className={styles.fieldValue}>{Math.round(strength * 100)}%</span>
        </div>
        <div className={styles.cats} role="radiogroup" aria-label={t('ai.context')}>
          <span className={styles.fieldLabel}>{t('ai.context')}</span>
          {(['composite', 'layer'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={context === k} className={styles.chip} onClick={() => setContext(k)}>{t(`ai.context.${k}`)}</button>
          ))}
        </div>
      </section>

      <div className={styles.row2}>
        {!running ? (
          <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={() => void run()} disabled={!adapter} data-testid="ai-generate"><Sparkles size={14} /> {t('ai.generate')} <span className={styles.kbd}>⌘↵</span></button>
        ) : (
          <button type="button" className={`${styles.btn} ${styles.danger}`} onClick={() => abortRef.current?.abort()} data-testid="ai-cancel"><Square size={14} /> {t('ai.cancel')}</button>
        )}
      </div>
      <div ref={statusRef} aria-live="polite" data-testid="ai-status">
        {running && <p className={styles.notice} role="status"><progress aria-label={t('ai.generate')} style={{ width: '100%' }} /> {t('ai.running', { s: Math.round((Date.now() - (phase as { started: number }).started) / 1000) })}</p>}
        {phase.kind === 'done' && <p className={`${styles.notice} ${styles.noticeOk}`} role="status">{t('ai.done', { name: phase.layerName })}</p>}
        {phase.kind === 'error' && (
          <div className={`${styles.notice} ${styles.noticeError}`} role="alert" data-code={phase.code} data-testid="ai-error">
            {phase.code === 'LOCAL' ? phase.message : errorText(phase.code, phase.message)}
            {phase.code === 'NO_KEY' && <div style={{ marginTop: 6 }}><button type="button" className={styles.btn} onClick={onOpenSettings}>{t('ai.setKey')}</button></div>}
          </div>
        )}
      </div>
    </div>
  );
};
