/**
 * TextPanel — typography + lettering for the active text layer: typeface list with live previews, weight,
 * italic/underline/strike, size, colour, tracking, leading, alignment, case, outline, shadow, neon glow,
 * background plate, balloon shape + tail, presets, language (en/fr/BCP-47) with French spacing, special chars.
 */
import React, { useEffect, useRef } from 'react';
import { AlignLeft, AlignCenter, AlignRight, AlignJustify, Bold, Italic, Underline, Strikethrough } from 'lucide-react';
import type { BalloonStyle, TextLayer, TextStyle } from '@/lib/draw/types';
import { mods } from '@/lib/draw/ui/modules';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { pick } from '@/lib/draw/i18n';
import styles from './DrawingStudio.module.css';

const SHAPES: BalloonStyle['shape'][] = ['none', 'speech', 'thought', 'shout', 'whisper', 'caption'];
const TRANSFORMS: TextStyle['transform'][] = ['none', 'uppercase', 'lowercase', 'capitalize', 'small-caps'];
const ALIGNS: { v: TextStyle['align']; icon: React.ReactNode }[] = [
  { v: 'left', icon: <AlignLeft size={15} /> }, { v: 'center', icon: <AlignCenter size={15} /> },
  { v: 'right', icon: <AlignRight size={15} /> }, { v: 'justify', icon: <AlignJustify size={15} /> },
];

function defaultTail(l: TextLayer) { return { x: Math.round(l.box.x + l.box.w * 0.3), y: Math.round(l.box.y + l.box.h + 70) }; }

export const TextPanel: React.FC = () => {
  const { engine, locale, t } = useStudio();
  const m = mods();
  const l = engine.activeLayer;
  const fontListRef = useRef<HTMLDivElement>(null);
  const fontId = l?.kind === 'text' ? l.style.fontId : null;
  useEffect(() => {
    const list = fontListRef.current; const el = list?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    if (list && el) list.scrollTop = el.offsetTop - list.offsetTop - 4;
  }, [fontId]);
  if (!l || l.kind !== 'text') {
    return (
      <div className={styles.panelBody} data-testid="text-panel">
        <p className={styles.help}>{t('text.none')}</p>
        {!m.textRender && <p className={styles.notice} role="status">{t('text.missing')}</p>}
        <button type="button" className={styles.btn} onClick={() => engine.setTool('text')}>{t('tool.text')} (T)</button>
      </div>
    );
  }
  const s = l.style;
  const setStyle = (p: Partial<TextStyle>, label = 'Text style') => engine.patchText(l.id, { style: { ...s, ...p } }, label);
  const setBalloon = (b: BalloonStyle | undefined) => engine.patchText(l.id, { balloon: b }, 'Balloon');
  const fonts = m.fonts?.FONT_CATALOG ?? [];
  const font = fonts.find((f) => f.id === s.fontId);
  const weights = font?.weights ?? [100, 200, 300, 400, 500, 600, 700, 800, 900];
  const langMode = l.lang.startsWith('fr') ? 'fr' : l.lang.startsWith('en') ? 'en' : 'other';
  const special = m.textPresets?.SPECIAL_CHARS;
  const presets = m.textPresets?.TEXT_PRESETS ?? [];
  const balloonTpl = (shape: BalloonStyle['shape']): BalloonStyle => {
    const fromPreset = presets.find((p) => p.balloon?.shape === shape)?.balloon;
    return { ...(fromPreset ?? { shape, tail: null, fill: '#ffffff', stroke: '#111111', strokeWidth: 2.5, padding: 14 }), shape, tail: shape === 'caption' ? null : (l.balloon?.tail ?? defaultTail(l)) };
  };

  const insert = (ch: string) => {
    const ta = engine.textArea;
    if (engine.editingTextId === l.id && ta) {
      const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
      const next = ta.value.slice(0, a) + ch + ta.value.slice(b);
      engine.setEditingText(next);
      requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(a + ch.length, a + ch.length); });
    } else {
      engine.patchText(l.id, { text: l.text + ch }, 'Edit text');
    }
  };
  const num = (key: string, label: string, v: number, min: number, max: number, step: number, set: (n: number) => void, unit = '') => (
    <div className={styles.field}>
      <label className={styles.fieldLabel} htmlFor={key}>{label}</label>
      <input id={key} type="range" className={styles.range} min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} onPointerUp={() => engine.flush()} />
      <span className={styles.fieldValue}>{Math.round(v * 100) / 100}{unit}</span>
    </div>
  );
  const toggle = (on: boolean, label: string, icon: React.ReactNode, fn: () => void) => (
    <button type="button" className={styles.iconBtn} aria-pressed={on} aria-label={label} title={label} onClick={fn}>{icon}</button>
  );
  const keepFocus = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div className={styles.panelBody} data-testid="text-panel" lang={locale}>
      {!m.textRender && <p className={styles.notice} role="status">{t('text.missing')}</p>}

      {presets.length > 0 && (
        <section className={styles.group}>
          <h3 className={styles.groupLabel}>{t('text.presets')}</h3>
          <div className={styles.cats}>
            {presets.map((p) => (
              <button key={p.id} type="button" className={styles.chip} data-text-preset={p.id}
                onClick={() => engine.patchText(l.id, { style: { ...s, ...p.style }, balloon: p.balloon ? { ...p.balloon, tail: p.balloon.shape === 'caption' ? null : (l.balloon?.tail ?? defaultTail(l)) } : undefined }, 'Text preset')}>
                {pick(p.label, locale)}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('text.group.font')}</h3>
        <div ref={fontListRef} className={styles.fontList} role="listbox" aria-label={t('text.font')}>
          {fonts.map((f) => {
            const avail = m.fonts?.isFontAvailable(f.id) ?? true;
            return (
              <button key={f.id} type="button" role="option" aria-selected={f.id === s.fontId} className={styles.fontItem} style={{ fontFamily: f.stack }}
                onClick={() => setStyle({ fontId: f.id, weight: f.weights.includes(s.weight) ? s.weight : (f.weights.includes(400) ? 400 : f.weights[0]) }, 'Typeface')}>
                <span>{f.label}</span>
                <span className={styles.fontCat}>{t(`font.cat.${f.category}`)}{avail ? '' : ` ${t('text.fontUnavailable')}`}</span>
              </button>
            );
          })}
        </div>
        <div className={styles.fieldWide}>
          <label className={styles.fieldLabel} htmlFor="tp-weight">{t('text.weight')}</label>
          <select id="tp-weight" className={styles.select} value={s.weight} onChange={(e) => setStyle({ weight: Number(e.target.value) }, 'Weight')}>
            {weights.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
        <div className={styles.row2}>
          {toggle(s.weight >= 600, t('text.weight'), <Bold size={15} />, () => setStyle({ weight: s.weight >= 600 ? 400 : 700 }, 'Weight'))}
          {toggle(s.italic, t('text.italic'), <Italic size={15} />, () => setStyle({ italic: !s.italic }, 'Italic'))}
          {toggle(s.underline, t('text.underline'), <Underline size={15} />, () => setStyle({ underline: !s.underline }, 'Underline'))}
          {toggle(s.strike, t('text.strike'), <Strikethrough size={15} />, () => setStyle({ strike: !s.strike }, 'Strikethrough'))}
          <label className={styles.row2} style={{ marginLeft: 'auto' }}>
            <span className={styles.fieldLabel}>{t('text.color')}</span>
            <input type="color" aria-label={t('text.color')} value={/^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#000000'} onChange={(e) => setStyle({ color: e.target.value })} style={{ width: 36, height: 28, border: 'none', background: 'transparent' }} />
          </label>
        </div>
        {num('tp-size', t('text.size'), s.size, 6, 400, 1, (v) => setStyle({ size: v }), 'px')}
      </section>

      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('text.group.paragraph')}</h3>
        {num('tp-track', t('text.tracking'), s.letterSpacing, -0.1, 0.5, 0.005, (v) => setStyle({ letterSpacing: v }), 'em')}
        {num('tp-lead', t('text.leading'), s.lineHeight, 0.7, 3, 0.05, (v) => setStyle({ lineHeight: v }), '×')}
        <div className={styles.row2} role="radiogroup" aria-label={t('text.align')}>
          {ALIGNS.map((a) => (
            <button key={a.v} type="button" role="radio" aria-checked={s.align === a.v} className={styles.iconBtn} aria-label={t(`text.align.${a.v}`)} title={t(`text.align.${a.v}`)}
              style={s.align === a.v ? { color: 'var(--gn-on-text)', background: 'var(--gn-on-fill)', borderColor: 'var(--cat)' } : undefined}
              onClick={() => setStyle({ align: a.v }, 'Alignment')}>{a.icon}</button>
          ))}
        </div>
        <div className={styles.fieldWide}>
          <label className={styles.fieldLabel} htmlFor="tp-case">{t('text.transform')}</label>
          <select id="tp-case" className={styles.select} value={s.transform} onChange={(e) => setStyle({ transform: e.target.value as TextStyle['transform'] }, 'Case')}>
            {TRANSFORMS.map((x) => <option key={x} value={x}>{t(`text.transform.${x}`)}</option>)}
          </select>
        </div>
      </section>

      <details className={styles.group}>
        <summary className={styles.groupSummary}>{t('text.group.effects')}</summary>
        <div className={styles.groupBody}>
          <div className={styles.row2}>
            <button type="button" className={styles.chip} aria-pressed={!!s.stroke} onClick={() => setStyle({ stroke: s.stroke ? null : { color: '#111111', width: 4 } }, 'Outline')}>{t('text.outline')}</button>
            {s.stroke && <input type="color" aria-label={`${t('text.outline')} ${t('text.color')}`} value={s.stroke.color.slice(0, 7)} onChange={(e) => setStyle({ stroke: { ...s.stroke!, color: e.target.value } })} />}
          </div>
          {s.stroke && num('tp-sw', t('text.outlineWidth'), s.stroke.width, 0.5, 24, 0.5, (v) => setStyle({ stroke: { ...s.stroke!, width: v } }), 'px')}
          <div className={styles.row2}>
            <button type="button" className={styles.chip} aria-pressed={!!s.shadow} onClick={() => setStyle({ shadow: s.shadow ? null : { color: '#000000', blur: 6, dx: 3, dy: 3 } }, 'Shadow')}>{t('text.shadow')}</button>
            <button type="button" className={styles.chip} aria-pressed={!!s.glow} onClick={() => setStyle({ glow: s.glow ? null : { color: '#ff2bd6', blur: 24 } }, 'Neon glow')}>{t('text.glow')}</button>
            {s.glow && <input type="color" aria-label={`${t('text.glow')} ${t('text.color')}`} value={s.glow.color.slice(0, 7)} onChange={(e) => setStyle({ glow: { ...s.glow!, color: e.target.value } })} />}
            <button type="button" className={styles.chip} aria-pressed={!!s.background} onClick={() => setStyle({ background: s.background ? null : { color: '#f3ecd8', padding: 12, radius: 4 } }, 'Background plate')}>{t('text.background')}</button>
          </div>
          {s.glow && num('tp-glow', t('text.glow'), s.glow.blur, 0, 80, 1, (v) => setStyle({ glow: { ...s.glow!, blur: v } }), 'px')}
        </div>
      </details>

      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('text.group.lettering')}</h3>
        <div className={styles.cats} role="radiogroup" aria-label={t('text.balloon')}>
          {SHAPES.map((sh) => {
            const on = (l.balloon?.shape ?? 'none') === sh;
            return (
              <button key={sh} type="button" role="radio" aria-checked={on} className={styles.chip} data-balloon={sh}
                onClick={() => setBalloon(sh === 'none' ? undefined : balloonTpl(sh))}>{t(`text.balloon.${sh}`)}</button>
            );
          })}
        </div>
        {l.balloon && l.balloon.shape !== 'none' && (
          <>
            <div className={styles.row2}>
              <button type="button" className={styles.chip} aria-pressed={!!l.balloon.tail} onClick={() => setBalloon({ ...l.balloon!, tail: l.balloon!.tail ? null : defaultTail(l) })}>{t('text.tail')}</button>
              <label className={styles.row2}><span className={styles.fieldLabel}>{t('text.fill')}</span><input type="color" aria-label={`${t('text.balloon')} fill`} value={l.balloon.fill.slice(0, 7)} onChange={(e) => setBalloon({ ...l.balloon!, fill: e.target.value })} /></label>
              <label className={styles.row2}><span className={styles.fieldLabel}>{t('text.outline')}</span><input type="color" aria-label={`${t('text.balloon')} ${t('text.outline')}`} value={l.balloon.stroke.slice(0, 7)} onChange={(e) => setBalloon({ ...l.balloon!, stroke: e.target.value })} /></label>
            </div>
            {l.balloon.tail && <p className={styles.help}>{t('text.tailHint')}</p>}
          </>
        )}
      </section>

      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('text.group.language')}</h3>
        <div className={styles.cats} role="radiogroup" aria-label={t('text.language')}>
          {(['en', 'fr', 'other'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={langMode === k} className={styles.chip}
              onClick={() => { const lang = k === 'other' ? (langMode === 'other' ? l.lang : 'de') : k; engine.textLang = lang; engine.patchText(l.id, { lang, style: { ...s, frenchSpacing: k === 'fr' ? true : s.frenchSpacing } }, 'Language'); }}
              lang={k === 'other' ? undefined : k}>{t(`text.lang.${k}`)}</button>
          ))}
        </div>
        {langMode === 'other' && (
          <label className={styles.fieldWide}>
            <span className={styles.fieldLabel}>BCP-47</span>
            <input className={styles.input} defaultValue={l.lang} spellCheck={false} onBlur={(e) => { const v = e.target.value.trim(); if (/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(v)) engine.patchText(l.id, { lang: v }, 'Language'); }} />
          </label>
        )}
        <button type="button" className={styles.chip} aria-pressed={s.frenchSpacing} onClick={() => setStyle({ frenchSpacing: !s.frenchSpacing }, 'French spacing')} disabled={langMode !== 'fr'}>{t('text.frenchSpacing')}</button>
      </section>

      {special && (
        <section className={styles.group}>
          <h3 className={styles.groupLabel}>{t('text.special')}</h3>
          {(['fr', 'punct', 'en'] as const).map((k) => (
            <div key={k} className={styles.charGrid}>
              {special[k].map((ch, i) => {
                const shown = ch === '\u202F' ? '⍽fine' : ch === '\u00A0' ? '⍽' : ch;
                const name = ch === '\u202F' ? 'U+202F narrow no-break space' : ch === '\u00A0' ? 'U+00A0 no-break space' : ch;
                return <button key={`${k}${i}`} type="button" className={styles.charBtn} aria-label={t('text.insert', { ch: name })} title={name} onMouseDown={keepFocus} onClick={() => insert(ch)} data-char={ch}>{shown}</button>;
              })}
            </div>
          ))}
        </section>
      )}

      <section className={styles.group}>
        <h3 className={styles.groupLabel}>{t('text.content')}</h3>
        <textarea className={styles.textarea} lang={l.lang} value={l.text} aria-label={t('text.content')} data-testid="text-content"
          onChange={(e) => engine.patchText(l.id, { text: e.target.value }, 'Edit text')} onBlur={() => engine.flush()} />
      </section>
    </div>
  );
};
