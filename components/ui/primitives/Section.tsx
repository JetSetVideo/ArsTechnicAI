import * as React from 'react';
import s from './primitives.module.css';
import { CAT_CODE, cx, useControllable, type Cat, type Size } from './shared';

export interface SectionProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title: React.ReactNode;
  /** design code badge; default = the category code (CR, SR…); false hides it */
  code?: string | false;
  cat?: Cat;
  size?: Size;
  /** right-aligned one-line summary (shown open or closed; the closed state relies on it) */
  summary?: React.ReactNode;
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** heading level of the title (default 3) */
  level?: 2 | 3 | 4 | 5 | 6;
  /** extra controls at the end of the header row (outside the toggle button) */
  actions?: React.ReactNode;
  /** render the section as a glass Panel (gn-panel root) */
  surface?: boolean;
  /** class of the body wrapper (layout of the children) */
  bodyClassName?: string;
}

/**
 * The legend IS the group header (DESIGN_CODES §1.3): code badge on the hue + title underlined in the hue + hairline
 * underline of the header in the hue, all from `data-cat`. Collapsible = APG disclosure: heading > button[aria-expanded],
 * body animates grid rows 0fr→1fr (layout-only, STATES §2) and is `inert` while closed.
 */
export const Section = React.forwardRef<HTMLElement, SectionProps>(function Section(
  {
    title,
    code,
    cat,
    size,
    summary,
    collapsible,
    open,
    defaultOpen = true,
    onOpenChange,
    level = 3,
    actions,
    surface,
    className,
    bodyClassName,
    children,
    ...rest
  },
  ref,
) {
  const [isOpen, setOpen] = useControllable(open, defaultOpen, onOpenChange);
  const uid = React.useId();
  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;
  const badge = code === false ? null : (code ?? (cat ? CAT_CODE[cat] : null));
  const H = `h${level}` as 'h3';
  const shown = !collapsible || isOpen;
  const head = (
    <>
      {badge ? (
        <span className={s.code} aria-hidden="true">
          {badge}
        </span>
      ) : null}
      <span id={titleId} className={s.sectionTitle}>
        {title}
      </span>
      {summary ? <span className={s.sectionSummary}>{summary}</span> : null}
    </>
  );
  return (
    <section
      ref={ref as React.Ref<HTMLElement>}
      className={cx('gn-section', surface && 'gn-panel', s.section, className)}
      data-cat={cat}
      data-size={size}
      aria-labelledby={titleId}
      {...rest}
    >
      <div className={s.sectionHead}>
        {collapsible ? (
          <H className={s.sectionHeading}>
            <button
              type="button"
              className={cx('gn-section-toggle', s.sectionToggle)}
              aria-expanded={isOpen}
              aria-controls={bodyId}
              onClick={() => setOpen(!isOpen)}
            >
              <svg className={s.chevron} viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              {head}
            </button>
          </H>
        ) : (
          <H className={s.sectionHeading}>{head}</H>
        )}
        {actions}
      </div>
      <div
        id={bodyId}
        className={s.sectionBody}
        data-open={shown ? 'true' : 'false'}
        {...((shown ? {} : { inert: '', 'aria-hidden': true }) as React.HTMLAttributes<HTMLDivElement>)}
      >
        <div className={cx(s.sectionInner, bodyClassName)}>{children}</div>
      </div>
    </section>
  );
});
