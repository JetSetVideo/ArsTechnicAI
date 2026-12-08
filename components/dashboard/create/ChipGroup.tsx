/**
 * Local Chip / ChipGroup / Section for the Create/Edit modal (gn-states contract, STATES.md §2).
 * Stand-ins until the `primitives` lane posts DEP-READY Chip/ChipGroup/Section; same attributes, so the swap is mechanical.
 *
 * ChipGroup lays its chips on an equal-track grid and balances the rows so a wrapped group never ends on a single chip
 * (R-artist-17, R-director-11, R-semiotician-11): it measures the widest chip's natural width, takes the largest column
 * count that fits, splits the chips into the fewest rows with row sizes differing by at most one (bigger rows first), and
 * forces each row start with `grid-column-start: 1`. Gaps come from the grid `gap` only, so they stay equal (H5).
 */
import { memo, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { CATEGORY_NAMES, ratioOf } from './projectFields';
import styles from './CreateProjectModal.module.css';

/** Row sizes for `n` chips when at most `fit` fit on a line: fewest rows, sizes differ by ≤ 1, every row ≥ 2 when wrapped. */
export function balancedRows(n: number, fit: number): number[] {
  if (n <= 0) return [];
  const max = Math.max(1, Math.min(n, fit));
  let rows = Math.ceil(n / max);
  // Fewer rows when a 1-chip row would remain, as long as no row exceeds what fits (odd n at 2 per row has no fix).
  while (rows > 1 && n < 2 * rows && Math.ceil(n / (rows - 1)) <= max) rows -= 1;
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, row) => (row < extra ? base + 1 : base));
}

function px(value: string): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function layoutGrid(grid: HTMLElement) {
  const chips = Array.from(grid.children) as HTMLElement[];
  if (chips.length === 0) return;
  const gap = px(getComputedStyle(grid).columnGap);
  const width = grid.clientWidth;
  let natural = 0;
  for (const chip of chips) {
    const inner = chip.querySelector<HTMLElement>('[data-chip-inner]');
    const style = getComputedStyle(chip);
    const content = inner ? inner.getBoundingClientRect().width : chip.scrollWidth;
    natural = Math.max(natural, content + px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth));
  }
  const fit = Math.max(1, Math.floor((width + gap) / (Math.ceil(natural) + gap)));
  const rows = balancedRows(chips.length, fit);
  // Equal tracks that fill the column: every group shares the same right edge (no ragged gutter).
  grid.style.gridTemplateColumns = `repeat(${Math.max(...rows)}, minmax(0, 1fr))`;
  let index = 0;
  rows.forEach((size, row) => {
    for (let k = 0; k < size; k += 1, index += 1) chips[index].style.gridColumnStart = row > 0 && k === 0 ? '1' : '';
  });
  grid.dataset.rows = rows.join('+');
}

function useBalancedGrid(count: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return undefined;
    layoutGrid(grid);
    if (typeof ResizeObserver === 'undefined') return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => layoutGrid(grid));
    });
    observer.observe(grid);
    grid.querySelectorAll('[data-chip-inner]').forEach((inner) => observer.observe(inner));
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [count]);
  return ref;
}

export function RatioGlyph({ frame }: { frame: string }) {
  return <span className={styles.ratioGlyph} style={{ aspectRatio: String(ratioOf(frame)) }} aria-hidden="true" />;
}

interface ToggleChipProps {
  label: string;
  on: boolean;
  onToggle: () => void;
  /** Name of the format(s) suggesting this chip while nothing is chosen: dashed "suggested" state. */
  ghost?: string;
  main?: boolean;
  glyph?: ReactNode;
  title?: string;
}

/** Pick-any chip: `gn-chip` + `aria-pressed` (square mark). */
export function ToggleChip({ label, on, onToggle, ghost, main, glyph, title }: ToggleChipProps) {
  return (
    <button
      type="button"
      className={`gn-chip ${styles.choice}`}
      aria-pressed={on}
      data-state={ghost ? 'suggested' : undefined}
      aria-label={`${label}${main ? ', main choice' : ''}${ghost ? `, suggested by ${ghost}` : ''}`}
      title={title ?? (ghost ? `Suggested by ${ghost} — click to choose it` : undefined)}
      onClick={onToggle}
    >
      <span className={styles.choiceInner} data-chip-inner="">
        <span className={styles.choiceMark} data-shape="box" aria-hidden="true">
          {on ? <Check size={11} strokeWidth={3} /> : ghost ? <Plus size={11} strokeWidth={2.5} /> : null}
        </span>
        <span className={styles.choiceLabel}>{label}</span>
        {glyph}
        {main && <span className={styles.choiceMain} aria-hidden="true">main</span>}
        {ghost && <span className={styles.choiceSuggested} aria-hidden="true">suggested</span>}
      </span>
    </button>
  );
}

/** Pick-one chip: `gn-chip` + `role="radio"` + `aria-checked`, roving tabindex (round mark). */
export function RadioChip({ value, display, on, focusable, onSelect }: { value: string; display: string; on: boolean; focusable: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={display}
      title={display === value ? undefined : `Stored as ${value}`}
      tabIndex={focusable ? 0 : -1}
      className={`gn-chip ${styles.choice}`}
      onClick={onSelect}
    >
      <span className={styles.choiceInner} data-chip-inner="">
        <span className={styles.choiceMark} data-shape="dot" aria-hidden="true">{on ? <Check size={11} strokeWidth={3} /> : null}</span>
        <span className={styles.choiceLabel}>{display}</span>
      </span>
    </button>
  );
}

function radioKeys(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
  const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const index = radios.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
  const next = radios[(index + step + radios.length) % radios.length];
  next.focus();
  if (next.getAttribute('aria-checked') !== 'true') next.click();
}

interface ChipGroupProps {
  title: string;
  rule: 'any' | 'one';
  count: number;
  /** Number of chips (re-balances when it changes). */
  size: number;
  children: ReactNode;
  /** Helper text, rendered UNDER the chips so legend → chips spacing is the same in every group (R-semiotician-9). */
  note?: ReactNode;
}

/** fieldset + legend that states the rule ("Pick any" / "Pick one" · N chosen) + balanced equal-track chip grid. */
export function ChipGroup({ title, rule, count, size, children, note }: ChipGroupProps) {
  const gridRef = useBalancedGrid(size);
  return (
    <fieldset className={styles.group}>
      <legend className={styles.groupLegend}>
        <span className={styles.groupTitle}>{title}</span>
        <span className={styles.groupRule} data-rule={rule}>
          <span className={styles.groupRuleMark} data-shape={rule === 'any' ? 'box' : 'dot'} aria-hidden="true" />
          {rule === 'any' ? 'Pick any' : 'Pick one'}{count > 0 ? ` · ${count} chosen` : ''}
        </span>
      </legend>
      {rule === 'one' ? (
        <div ref={gridRef} className={styles.choiceGrid} data-size="md" role="radiogroup" aria-label={title} onKeyDown={radioKeys}>{children}</div>
      ) : (
        <div ref={gridRef} className={styles.choiceGrid} data-size="md">{children}</div>
      )}
      {note}
    </fieldset>
  );
}

/** Radio chips for a stored single value (legacy strings stay the stored value; `show` is the label). */
export function RadioChips({ values, chosen, onPick, show }: { values: string[]; chosen: string; onPick: (value: string) => void; show: (value: string) => string }) {
  return (
    <>
      {values.map((value, index) => (
        <RadioChip
          key={value}
          value={value}
          display={show(value)}
          on={chosen === value}
          focusable={chosen ? chosen === value : index === 0}
          onSelect={() => onPick(value)}
        />
      ))}
    </>
  );
}

interface SectionProps {
  id: string;
  code: string;
  cat: string;
  title: string;
  summary: string;
  /** Collapsible sections pass `open` + `onToggle`; fixed sections omit them. */
  open?: boolean;
  onToggle?: (id: string) => void;
  children: ReactNode;
}

/** Coded section card (DESIGN_CODES §3): `gn-panel` + `data-cat`, code badge, underlined title, optional disclosure. */
export const Section = memo(function Section({ id, code, cat, title, summary, open, onToggle, children }: SectionProps) {
  const collapsible = !!onToggle;
  const isOpen = !collapsible || !!open;
  const titleId = `np-${id}-title`;
  return (
    <section className={`gn-panel ${styles.section}`} data-cat={cat} aria-labelledby={titleId}>
      <div className={styles.sectionHead}>
        <span className={styles.sectionCode} title={`Design code ${code} · ${CATEGORY_NAMES[cat] ?? cat}`}>{code}</span>
        {collapsible ? (
          <button
            type="button"
            className={`gn-btn ${styles.sectionToggle}`}
            data-variant="ghost"
            aria-expanded={isOpen}
            aria-controls={`np-${id}-body`}
            onClick={() => onToggle?.(id)}
          >
            <span id={titleId} className={styles.sectionTitle}>{title}</span>
            <span className={styles.sectionSummary}>{summary || 'Optional'}</span>
            <ChevronDown size={16} aria-hidden="true" className={styles.sectionChevron} />
          </button>
        ) : (
          <>
            <span id={titleId} className={styles.sectionTitle}>{title}</span>
            <span className={styles.sectionSummary}>{summary}</span>
          </>
        )}
      </div>
      {isOpen && <div id={`np-${id}-body`} className={styles.sectionBody}>{children}</div>}
    </section>
  );
});
