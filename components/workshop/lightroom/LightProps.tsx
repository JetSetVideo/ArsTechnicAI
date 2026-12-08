// Fields for the selected light: type, colour (Kelvin or hex), power, softness, height, placement, beam, in shot.
import React, { useId } from 'react';
import {
  HAS_SPREAD, HEIGHTS, KELVIN_MAX, KELVIN_MIN, LIGHT_TYPES, LIGHT_TYPE_LABEL, PLACES, SPREADS,
  type LightSource, type LightType,
} from '@/lib/lightroom/lights';
import { displayHex, kelvinToRgb, rgbToHex } from '@/lib/lightroom/color';
import wf from '../WorkshopFlow.module.css';
import s from './LightRoom.module.css';

const KELVIN_TRACK = `linear-gradient(90deg, ${[1800, 2700, 3400, 4300, 5600, 6500, 8000, 10000].map((k) => rgbToHex(kelvinToRgb(k))).join(', ')})`;

function Segmented<T extends string>({ label, value, options, onChange, words }: {
  label: string; value: T; options: readonly T[]; onChange: (v: T) => void; words?: Partial<Record<T, string>>;
}) {
  return (
    <div className={wf.field}>
      <span className={wf.fieldLabel}>{label}</span>
      <div className={s.segmented} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o}
            className={value === o ? s.segOn : s.seg} onClick={() => onChange(o)}>
            {words?.[o] ?? o}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface LightPropsProps {
  light: LightSource;
  index: number;
  onChange: (patch: Partial<Omit<LightSource, 'id'>>) => void;
  onType: (type: LightType) => void;
}

export const LightProps: React.FC<LightPropsProps> = ({ light, index, onChange, onType }) => {
  const id = useId();
  const kelvin = light.color.mode === 'kelvin' ? light.color.k : 5600;
  const hex = light.color.mode === 'hex' ? light.color.hex : displayHex(light.color);
  return (
    <div className={s.props} data-light-props={light.id}>
      <div className={s.propsHead}>Selected: {index + 1} · {LIGHT_TYPE_LABEL[light.type]}</div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`${id}-type`}>Type</label>
        <select id={`${id}-type`} className={wf.selectInput} value={light.type} onChange={(e) => onType(e.target.value as LightType)}>
          {LIGHT_TYPES.map((t) => <option key={t} value={t}>{LIGHT_TYPE_LABEL[t]}</option>)}
        </select>
      </div>
      <div className={wf.field}>
        <span className={wf.fieldLabel}>Colour</span>
        <div className={s.colorModes} role="radiogroup" aria-label="Colour mode">
          <button type="button" role="radio" aria-checked={light.color.mode === 'kelvin'} className={light.color.mode === 'kelvin' ? s.segOn : s.seg}
            onClick={() => onChange({ color: { mode: 'kelvin', k: kelvin } })}>Kelvin</button>
          <button type="button" role="radio" aria-checked={light.color.mode === 'hex'} className={light.color.mode === 'hex' ? s.segOn : s.seg}
            onClick={() => onChange({ color: { mode: 'hex', hex } })}>Hex</button>
        </div>
        {light.color.mode === 'kelvin' ? (
          <div className={wf.sliderRow}>
            <input id={`${id}-k`} aria-label="Colour temperature (Kelvin)" type="range" className={`${wf.slider} ${s.kelvin}`} style={{ background: KELVIN_TRACK }}
              min={KELVIN_MIN} max={KELVIN_MAX} step={100} value={kelvin}
              onChange={(e) => onChange({ color: { mode: 'kelvin', k: Number(e.target.value) } })} />
            <span className={wf.sliderValue}>{kelvin} K</span>
          </div>
        ) : (
          <div className={s.hexRow}>
            <input aria-label="Light colour" type="color" value={hex.toLowerCase()} className={s.swatchInput}
              onChange={(e) => onChange({ color: { mode: 'hex', hex: e.target.value.toUpperCase() } })} />
            <input aria-label="Hex colour" className={wf.input} defaultValue={hex} key={hex} maxLength={7}
              onBlur={(e) => { const v = e.target.value.trim(); if (/^#?[0-9a-fA-F]{6}$/.test(v)) onChange({ color: { mode: 'hex', hex: (v.startsWith('#') ? v : `#${v}`).toUpperCase() } }); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </div>
        )}
      </div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`${id}-p`}>Power</label>
        <div className={wf.sliderRow}>
          <input id={`${id}-p`} type="range" className={wf.slider} min={1} max={10} step={1} value={light.power}
            onChange={(e) => onChange({ power: Number(e.target.value) })} />
          <span className={wf.sliderValue}>{light.power}</span>
        </div>
      </div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`${id}-s`}>Softness</label>
        <div className={wf.sliderRow}>
          <span className={s.sliderEnd}>hard</span>
          <input id={`${id}-s`} type="range" className={wf.slider} min={0} max={1} step={0.05} value={light.softness}
            onChange={(e) => onChange({ softness: Number(e.target.value) })} />
          <span className={s.sliderEnd}>soft</span>
        </div>
      </div>
      <Segmented label="Height" value={light.height} options={HEIGHTS} onChange={(height) => onChange({ height })} />
      <Segmented label="Placement" value={light.place} options={PLACES} onChange={(place) => onChange({ place })} />
      {HAS_SPREAD.has(light.type) && (
        <Segmented label="Beam" value={light.spread ?? 'medium'} options={SPREADS} onChange={(spread) => onChange({ spread })} />
      )}
      <label className={s.check}>
        <input type="checkbox" checked={!!light.visible} onChange={(e) => onChange({ visible: e.target.checked })} />
        The fixture is in shot
      </label>
    </div>
  );
};
