import * as React from 'react';
import s from './primitives.module.css';
import { cx, type Cat, type Size } from './shared';

export interface SliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'size' | 'min' | 'max' | 'step'> {
  label: React.ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** appended to the readout ("%", "px") unless `format` is given */
  unit?: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  /** fired once at the end of a drag / key press (undo step, expensive work) */
  onCommit?: (v: number) => void;
  size?: Size;
  cat?: Cat;
  invalid?: boolean;
  busy?: boolean;
  /** visually hide the label text (still the accessible name) */
  hideLabel?: boolean;
  /** hide the value readout */
  hideValue?: boolean;
  /** class on the outer <label> (layout) */
  fieldClassName?: string;
}

export function sliderText(v: number, unit?: string, format?: (v: number) => string): string {
  if (format) return format(v);
  const r = Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  return unit ? `${r}${unit === '%' || unit === '°' ? '' : ' '}${unit}` : r;
}
export function sliderPct(v: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100));
}

/**
 * Label + range + live readout as ONE unit: `<label class="slider" data-size><span/><input class="gn-slider"
 * type="range"/><output/></label>`. Grid columns label | 1fr | value; inside <SliderGroup> the columns are a shared
 * subgrid, so every track in the stack has the SAME length (R: slider tracks equal).
 */
export const Slider = React.forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    label,
    value,
    min = 0,
    max = 100,
    step = 1,
    unit,
    format,
    onChange,
    onCommit,
    size,
    cat,
    invalid,
    busy,
    hideLabel,
    hideValue,
    disabled,
    id,
    className,
    fieldClassName,
    style,
    onPointerUp,
    onKeyUp,
    ...rest
  },
  ref,
) {
  const uid = React.useId();
  const inputId = id ?? `${uid}-range`;
  const text = sliderText(value, unit, format);
  const commit = () => onCommit?.(value);
  return (
    <label className={cx('gn-slider-field', s.slider, fieldClassName)} data-size={size} data-cat={cat} htmlFor={inputId}>
      <span className={cx(s.sliderLabel, hideLabel && s.srOnly)}>{label}</span>
      <input
        ref={ref}
        id={inputId}
        type="range"
        className={cx('gn-slider', s.sliderRange, className)}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        aria-invalid={invalid || undefined}
        aria-busy={busy || undefined}
        style={{ ...style, ['--pct' as string]: `${sliderPct(value, min, max)}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        onPointerUp={(e) => {
          onPointerUp?.(e);
          commit();
        }}
        onKeyUp={(e) => {
          onKeyUp?.(e);
          if (/^(Arrow|Page|Home|End)/.test(e.key)) commit();
        }}
        {...rest}
      />
      {hideValue ? null : (
        <output className={s.sliderValue} htmlFor={inputId} aria-hidden="true">
          {text}
        </output>
      )}
    </label>
  );
});

export interface SliderGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: Size;
  cat?: Cat;
}

/** Stack of Sliders with equal track length (shared subgrid columns). */
export const SliderGroup = React.forwardRef<HTMLDivElement, SliderGroupProps>(function SliderGroup(
  { size, cat, className, ...rest },
  ref,
) {
  return <div ref={ref} className={cx('gn-slider-group', s.sliderGroup, className)} data-size={size} data-cat={cat} {...rest} />;
});
