/**
 * BrushPanel — generated from BRUSH_PARAM_SPECS. Essentials (size, opacity, flow, hardness, streamline)
 * stay visible; every other group sits in a collapsible <details>. Curve params get a curve editor.
 */
import React, { useEffect, useRef } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import type { BrushParams, Curve } from '@/lib/draw/types';
import type { BrushParamSpec } from '@/lib/draw/brush/presets';
import { mods } from '@/lib/draw/ui/modules';
import { drawSwatch } from '@/lib/draw/ui/swatch';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { pick } from '@/lib/draw/i18n';
import { CurveEditor } from './CurveEditor';
import styles from './DrawingStudio.module.css';

const ESSENTIALS = ['size', 'opacity', 'flow', 'hardness', 'smoothing.streamline'];
const GROUPS: BrushParamSpec['group'][] = ['tip', 'dynamics', 'jitter', 'taper', 'smoothing', 'grain', 'wet', 'render'];

function fmt(v: number, s: BrushParamSpec): string {
  if (s.path === 'size') return `${Math.round(v)}px`;
  if ((s.max ?? 1) <= 2 && (s.min ?? 0) >= -1) return `${Math.round(v * 100)}%`;
  return String(Math.round(v * 100) / 100);
}

export const ParamControl: React.FC<{ spec: BrushParamSpec; brush: BrushParams }> = ({ spec, brush }) => {
  const { engine, locale, t } = useStudio();
  const bp = mods().brushPresets!;
  const value = bp.getParam(brush, spec.path);
  const label = pick(spec.label, locale);
  const help = pick(spec.help, locale);
  const id = `bp-${spec.path.replace(/\W/g, '-')}`;
  if (spec.kind === 'range') {
    const v = Number(value ?? 0);
    // size uses a log-ish slider so 1..1000 px stays usable
    const isSize = spec.path === 'size';
    const toSlider = (x: number) => (isSize ? Math.round(Math.log(x) / Math.log(1000) * 1000) : x);
    const fromSlider = (x: number) => (isSize ? Math.max(1, Math.round(Math.exp((x / 1000) * Math.log(1000)))) : x);
    return (
      <div className={styles.field} title={help}>
        <label className={styles.fieldLabel} htmlFor={id}>{label}</label>
        <input id={id} type="range" className={styles.range} min={isSize ? 0 : spec.min} max={isSize ? 1000 : spec.max} step={isSize ? 1 : spec.step}
          value={toSlider(v)} aria-valuetext={fmt(v, spec)} aria-describedby={`${id}-h`} data-param={spec.path}
          onChange={(e) => engine.setBrushParam(spec.path, fromSlider(Number(e.target.value)))} />
        <span className={styles.fieldValue}>{fmt(v, spec)}</span>
        <span id={`${id}-h`} className={styles.srOnly}>{help}</span>
      </div>
    );
  }
  if (spec.kind === 'toggle') {
    const on = !!value;
    return (
      <div className={styles.fieldWide} title={help}>
        <span className={styles.fieldLabel} id={`${id}-l`}>{label}</span>
        <button type="button" className={styles.chip} aria-pressed={on} aria-labelledby={`${id}-l`} data-param={spec.path}
          onClick={() => engine.setBrushParam(spec.path, !on)}>{on ? t('brush.on') : t('brush.off')}</button>
      </div>
    );
  }
  if (spec.kind === 'select') {
    return (
      <div className={styles.fieldWide} title={help}>
        <label className={styles.fieldLabel} htmlFor={id}>{label}</label>
        <select id={id} className={styles.select} value={String(value)} data-param={spec.path} onChange={(e) => engine.setBrushParam(spec.path, e.target.value)}>
          {(spec.options ?? []).map((o) => <option key={o.value} value={o.value}>{pick(o.label, locale)}</option>)}
        </select>
      </div>
    );
  }
  return (
    <div className={styles.group} title={help}>
      <span className={styles.fieldLabel}>{label}</span>
      <CurveEditor curve={value as Curve} label={t('brush.curve', { name: label })} onChange={(c) => engine.setBrushParam(spec.path, c)} />
    </div>
  );
};

export const BrushPanel: React.FC = () => {
  const { engine, locale, t } = useStudio();
  const m = mods();
  const brush = engine.brush;
  const previewRef = useRef<HTMLCanvasElement>(null);
  const ok = !!(m.brushPresets && brush);
  const engineOk = !!(m.planner && m.rasterize);

  useEffect(() => {
    const c = previewRef.current; if (!c || !brush) return;
    const r = c.getBoundingClientRect(); const dpr = 1;
    c.width = Math.max(100, Math.round(r.width * dpr)); c.height = Math.max(40, Math.round(r.height * dpr));
    drawSwatch(c, brush, engine.color);
  }, [brush, engine.color]);

  if (!ok) return <div className={styles.panelBody}><p className={styles.notice} role="status">{t('brush.missing')}</p></div>;
  const specs = m.brushPresets!.BRUSH_PARAM_SPECS;
  const essentials = ESSENTIALS.map((p) => specs.find((s) => s.path === p)).filter(Boolean) as BrushParamSpec[];
  const saveAs = () => {
    const name = window.prompt(t('library.nameNew'), t('library.copyOf', { name: brush!.name }));
    if (name) engine.saveCustomBrush(brush!, name);
  };
  return (
    <div className={styles.panelBody} data-testid="brush-panel">
      <div className={styles.row2}>
        <strong style={{ fontSize: 'var(--gn-size-md)' }} data-testid="brush-name">{brush!.name}</strong>
        {brush!.inspiredBy && <span className={styles.help}>{t('brush.inspired', { name: brush!.inspiredBy })}</span>}
      </div>
      <canvas ref={previewRef} className={styles.preview} aria-label={t('brush.preview')} role="img" data-testid="brush-preview" />
      {!engineOk && <p className={styles.notice} role="status">{t('brush.missing')}</p>}
      <section className={styles.group} aria-labelledby="bp-ess">
        <h3 id="bp-ess" className={styles.groupLabel}>{t('brush.essentials')}</h3>
        {essentials.map((s) => <ParamControl key={s.path} spec={s} brush={brush!} />)}
      </section>
      {GROUPS.map((g) => {
        const list = specs.filter((s) => s.group === g && !ESSENTIALS.includes(s.path));
        if (!list.length) return null;
        return (
          <details key={g} className={styles.group} data-group={g}>
            <summary className={styles.groupSummary}>{t(`brush.group.${g}`)} <span className={styles.help}>({list.length})</span></summary>
            <div className={styles.groupBody}>{list.map((s) => <ParamControl key={s.path} spec={s} brush={brush!} />)}</div>
          </details>
        );
      })}
      <div className={styles.row2}>
        <button type="button" className={styles.btn} onClick={() => engine.resetBrush()}><RotateCcw size={14} /> {t('brush.reset')}</button>
        <button type="button" className={styles.btn} onClick={saveAs}><Save size={14} /> {t('brush.saveAs')}</button>
      </div>
    </div>
  );
};
