import * as React from 'react';
import s from './primitives.module.css';
import { cx, type Cat, type Size } from './shared';

interface FieldCtx {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
  disabled: boolean;
}
const FieldContext = React.createContext<FieldCtx | null>(null);

export interface FieldProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  label: React.ReactNode;
  hint?: React.ReactNode;
  /** error text → aria-invalid on the control + aria-describedby + role=alert message */
  error?: React.ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** label left, control right (grid: --gn-field-label | 1fr) */
  inline?: boolean;
  hideLabel?: boolean;
  /** id of the control (default generated) */
  controlId?: string;
  size?: Size;
  cat?: Cat;
  children: React.ReactNode;
}

/** Label + control + hint/error. The control (Input / Select / Textarea) reads id/aria from context. */
export const Field = React.forwardRef<HTMLDivElement, FieldProps>(function Field(
  { label, hint, error, required, disabled, inline, hideLabel, controlId, size, cat, className, children, ...rest },
  ref,
) {
  const uid = React.useId();
  const id = controlId ?? `${uid}-control`;
  const hintId = hint ? `${uid}-hint` : undefined;
  const errId = error ? `${uid}-error` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  const ctx = React.useMemo<FieldCtx>(
    () => ({ id, describedBy, invalid: !!error, required: !!required, disabled: !!disabled }),
    [id, describedBy, error, required, disabled],
  );
  return (
    <div
      ref={ref}
      className={cx('gn-field', s.field, className)}
      data-inline={inline ? 'true' : undefined}
      data-size={size}
      data-cat={cat}
      {...rest}
    >
      <label htmlFor={id} className={cx(s.fieldLabel, hideLabel && s.srOnly)}>
        {label}
        {required ? (
          <span className={s.fieldRequired} aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      <FieldContext.Provider value={ctx}>{children}</FieldContext.Provider>
      {hint ? (
        <p id={hintId} className={s.fieldHint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} className={s.fieldError} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
});

function useFieldAttrs(p: {
  id?: string;
  invalid?: boolean;
  required?: boolean;
  disabled?: boolean;
  'aria-describedby'?: string;
  busy?: boolean;
}) {
  const f = React.useContext(FieldContext);
  const invalid = p.invalid ?? f?.invalid ?? false;
  return {
    id: p.id ?? f?.id,
    'aria-invalid': invalid || undefined,
    'aria-describedby': [f?.describedBy, p['aria-describedby']].filter(Boolean).join(' ') || undefined,
    'aria-busy': p.busy || undefined,
    required: p.required ?? (f?.required || undefined),
    disabled: p.disabled ?? (f?.disabled || undefined),
  };
}

interface ControlExtras {
  invalid?: boolean;
  busy?: boolean;
  size?: Size;
  cat?: Cat;
}

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'>, ControlExtras {}

/** `<input class="gn-input">` (text-like inputs; ranges use Slider). */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, busy, size, cat, className, id, required, disabled, type = 'text', ...rest },
  ref,
) {
  const a = useFieldAttrs({ id, invalid, required, disabled, busy, 'aria-describedby': rest['aria-describedby'] });
  return (
    <input
      ref={ref}
      type={type}
      className={cx('gn-input', s.control, className)}
      data-size={size}
      data-cat={cat}
      {...rest}
      {...a}
    />
  );
});

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement>, ControlExtras {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid, busy, size, cat, className, id, required, disabled, ...rest },
  ref,
) {
  const a = useFieldAttrs({ id, invalid, required, disabled, busy, 'aria-describedby': rest['aria-describedby'] });
  return (
    <textarea
      ref={ref}
      className={cx('gn-input', s.control, s.textarea, className)}
      data-size={size}
      data-cat={cat}
      {...rest}
      {...a}
    />
  );
});

export interface SelectOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
}
export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'>, ControlExtras {
  /** shorthand for <option> children */
  options?: readonly SelectOption[];
}

/** Native `<select class="gn-input">` (keyboard + mobile pickers for free). */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid, busy, size, cat, className, id, required, disabled, options, children, ...rest },
  ref,
) {
  const a = useFieldAttrs({ id, invalid, required, disabled, busy, 'aria-describedby': rest['aria-describedby'] });
  return (
    <select ref={ref} className={cx('gn-input', s.control, className)} data-size={size} data-cat={cat} {...rest} {...a}>
      {options
        ? options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))
        : children}
    </select>
  );
});
