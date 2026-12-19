import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { nodeIcon } from './PipelineNodeCard';
import {
  childBoxes,
  leaderLine,
  menuBridge,
  MENU_BRIDGE_PAD,
  optionBoxes,
  packWheelSlices,
  wedgeMidAngle,
  wedgePolygon,
  WHEEL_SIZE,
  type MenuSpace,
  type OptionBox,
  type WheelOption,
  type WheelSlice,
} from '@/lib/pipeline/wheelSlices';
import styles from './WorkshopFlow.module.css';
import wheelKeys from './flow/WireGesture.module.css';

interface Props {
  slices: WheelSlice[];
  style?: React.CSSProperties;
  /** Rendered diameter (Settings › Node wheel size). All geometry scales from it (P-ux-3). */
  size?: number;
  space?: MenuSpace;
  onPick: (sliceId: string, optionId: string) => void;
  onCancel: () => void;
  /** The centre button (default: an "×" that closes). The link wheel makes it "Delete wire" (R12 W1). */
  centre?: { label: string; icon: React.ReactNode; className?: string; onPress: () => void };
}

interface FanRow {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  color: string;
  sliceId: string;
  optionId: string;
  /** Non-empty: this row opens a child column (a family, or an overflow group under More). */
  children: WheelOption[];
}

/** Pointer must rest this long on a wedge before its submenu opens (no flicker while crossing wedges). */
const OPEN_DWELL_MS = 80;

export const ChoiceWheel: React.FC<Props> = ({ slices, style, size = WHEEL_SIZE, space, onPick, onCancel, centre }) => {
  const { ring, overflow } = packWheelSlices(slices);
  const shown: WheelSlice[] = overflow.length === 0 ? ring : [
    ...ring,
    { id: '__more', label: 'More', icon: 'boxes', color: '#8a8aa2', options: [] },
  ];
  const [openId, setOpenId] = useState<string | null>(null);
  const [drillId, setDrillId] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  /** R12 fix A7: set by a keyboard move; the effect below puts DOM focus on the wedge / row it names. */
  const keyFocusRef = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const dwellTimer = useRef<number | null>(null);
  const holdOpen = () => {
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const scheduleClose = () => {
    holdOpen();
    closeTimer.current = window.setTimeout(() => {
      setOpenId(null);
      setDrillId(null);
      setFocusIndex(-1);
    }, 220);
  };
  const cancelDwell = () => {
    if (dwellTimer.current != null) window.clearTimeout(dwellTimer.current);
    dwellTimer.current = null;
  };
  const open = (id: string | null) => {
    cancelDwell();
    setOpenId(id);
    setDrillId(null);
    setFocusIndex(-1);
  };
  useEffect(() => () => { holdOpen(); cancelDwell(); }, []);
  // Keyboard path (rule 7): the wheel takes focus so ←/→, ↑/↓, Enter and Esc work at once.
  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);

  const count = shown.length;
  const span = (Math.PI * 2) / count;
  const openIndex = shown.findIndex((slice) => slice.id === openId);
  const openSlice = openIndex >= 0 ? shown[openIndex] : null;

  const fan: FanRow[] = (() => {
    if (!openSlice) return [];
    if (openSlice.id !== '__more') {
      return openSlice.options.map((option) => ({
        ...option, sliceId: openSlice.id, optionId: option.id, children: option.children ?? [],
      }));
    }
    return overflow.map((slice) => (
      slice.options.length === 1
        ? { ...slice.options[0], sliceId: slice.id, optionId: slice.options[0].id, children: slice.options[0].children ?? [] }
        : {
            id: slice.id,
            label: slice.label,
            hint: `${slice.options.length} choices`,
            icon: slice.icon,
            color: slice.color,
            sliceId: slice.id,
            optionId: '',
            children: slice.options,
          }
    ));
  })();

  const mid = openIndex >= 0 ? wedgeMidAngle(openIndex, count) : 0;
  const boxes: OptionBox[] = openSlice && fan.length > 0 ? optionBoxes(mid, fan.length, space, span, size) : [];
  const parentIndex = fan.findIndex((row) => row.children.length > 0 && row.id === drillId);
  const parentRow = parentIndex >= 0 ? fan[parentIndex] : null;
  const kids = parentRow ? parentRow.children : [];
  const kidBoxes = parentRow ? childBoxes(boxes[parentIndex], mid, kids.length, space, boxes, size) : [];
  const leader = boxes.length > 0 ? leaderLine(mid, boxes, size) : null;

  const pickRow = (row: FanRow) => {
    if (row.children.length > 0) {
      setDrillId(row.id);
      return;
    }
    if (row.sliceId && row.optionId) onPick(row.sliceId, row.optionId);
  };
  const kidSliceId = parentRow?.sliceId ?? '';

  // R12 fix A7: keyboard moves put real DOM focus on the active wedge or row (screen readers hear it, the ring shows).
  useEffect(() => {
    if (!keyFocusRef.current) return;
    keyFocusRef.current = false;
    const root = rootRef.current;
    if (!root) return;
    const rows = [...root.querySelectorAll<HTMLElement>(drillId ? '[data-fan-item][data-child]' : '[data-fan-item]:not([data-child])')];
    const target = focusIndex >= 0 ? rows[focusIndex] : openId ? root.querySelector<HTMLElement>(`[data-wedge="${CSS.escape(openId)}"]`) : null;
    target?.focus({ preventScroll: true });
  }, [openId, drillId, focusIndex]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const key = event.key;
    // R12 fix A2: Enter / Space on a focused button (Delete wire, a wedge, a row) is that button's own click.
    const onButton = event.target !== rootRef.current && (event.target as HTMLElement).tagName === 'BUTTON';
    if ((key === 'Enter' || key === ' ') && onButton) return;
    if (key === 'Tab') {
      // Tab / Shift+Tab cycle the wedges and the centre and never leave the wheel (Esc does); an open fan closes.
      event.preventDefault();
      const stops = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-wedge], [data-wheel-centre], [data-wheel-close]') ?? [])];
      if (stops.length === 0) return;
      const here = stops.indexOf(event.target as HTMLElement);
      const from = here >= 0 ? here : openIndex >= 0 ? openIndex : (event.shiftKey ? 0 : -1);
      const next = (from + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
      if (openSlice) open(null);
      stops[next].focus({ preventScroll: true });
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (drillId) { setDrillId(null); return; }
      onCancel();
      // Focus returns to the canvas (rule 7).
      (rootRef.current?.closest('[role="region"]') as HTMLElement | null)?.focus({ preventScroll: true });
      return;
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      event.preventDefault();
      const step = key === 'ArrowRight' ? 1 : -1;
      const from = openIndex >= 0 ? openIndex : (step > 0 ? -1 : 0);
      keyFocusRef.current = true;
      open(shown[(from + step + count) % count].id);
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      keyFocusRef.current = true;
      if (!openSlice) { open(shown[0].id); return; }
      const rows = drillId ? kids.length : fan.length;
      if (rows === 0) return;
      const step = key === 'ArrowDown' ? 1 : -1;
      setFocusIndex((index) => (index < 0 ? (step > 0 ? 0 : rows - 1) : (index + step + rows) % rows));
      return;
    }
    // R13 FX-WIRE PU-J-4: type-ahead — a letter opens the first slice whose name or a choice starts with it and
    // focuses that choice ("f" → Film on a picture wire): 1 key + Enter instead of 7 arrows.
    if (/^[a-z]$/i.test(key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const letter = key.toLowerCase();
      const starts = (label: string) => label.toLowerCase().startsWith(letter);
      const byChoice = shown.findIndex((slice) => slice.options.some((o) => starts(o.label)));
      const index = byChoice >= 0 ? byChoice : shown.findIndex((slice) => starts(slice.label));
      if (index < 0) return;
      event.preventDefault();
      const slice = shown[index];
      const row = slice.options.findIndex((o) => starts(o.label));
      keyFocusRef.current = true;
      open(slice.id);
      if (row >= 0) setFocusIndex(row);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!openSlice) return;
      if (drillId) {
        const kid = kids[focusIndex];
        if (kid) onPick(kidSliceId, kid.id);
        return;
      }
      // R13 FX-WIRE PU-J-4: Enter adds only the row that holds focus; with none focused it focuses the first row.
      const row = fan[focusIndex];
      if (!row) {
        if (fan.length > 0) { keyFocusRef.current = true; setFocusIndex(0); }
        return;
      }
      if (row.children.length > 0) {
        keyFocusRef.current = true;
        setDrillId(row.id);
        setFocusIndex(0);
        return;
      }
      pickRow(row);
    }
  };

  return (
    <div
      ref={rootRef}
      data-wheel
      data-wheel-size={size}
      data-has-open={openSlice && fan.length > 0 ? 'true' : undefined}
      className={`${styles.wheel} ${wheelKeys.wheelKeys}`}
      style={style}
      tabIndex={-1}
      role="menu"
      aria-label="Add a linked node"
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerEnter={holdOpen}
      onPointerLeave={(event) => {
        cancelDwell();
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        scheduleClose();
      }}
    >
      <div className={styles.wheelPlate} />
      {shown.map((slice, index) => {
        const sliceMid = wedgeMidAngle(index, count);
        const isOpen = openId === slice.id;
        const single = slice.id !== '__more' && slice.options.length === 1 && !slice.options[0].children?.length;
        return (
          <button
            key={slice.id}
            type="button"
            className={styles.wedge}
            data-wedge={slice.id}
            data-open={isOpen ? 'true' : undefined}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={isOpen}
            style={{
              clipPath: wedgePolygon(index, count),
              background: `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${slice.color} 58%, transparent) 16%, color-mix(in srgb, ${slice.color} 26%, transparent) 52%, color-mix(in srgb, ${slice.color} 6%, transparent) 74%)`,
              ['--stage-color' as string]: slice.color,
            }}
            title={slice.label}
            onFocus={() => { if (openId && openId !== slice.id) open(null); }}
            onPointerEnter={() => {
              holdOpen();
              cancelDwell();
              if (openId === slice.id) return;
              dwellTimer.current = window.setTimeout(() => open(slice.id), OPEN_DWELL_MS);
            }}
            onPointerLeave={cancelDwell}
            aria-label={single ? `${slice.label}: adds ${slice.options[0].label}` : undefined}
            onClick={(event) => {
              // R13 FX-WIRE PU-J-4: a keyboard click (detail 0) on a one-choice wedge shows and focuses that choice;
              // Enter on it adds the card. A mouse click still adds it at once.
              if (single && event.detail !== 0) {
                onPick(slice.id, slice.options[0].id);
                return;
              }
              open(slice.id);
              if (event.detail === 0) { keyFocusRef.current = true; setFocusIndex(0); }
            }}
          >
            <span
              className={styles.wedgeLabel}
              style={{
                left: `${50 + Math.cos(sliceMid) * 36}%`,
                top: `${50 + Math.sin(sliceMid) * 36}%`,
              }}
            >
              {nodeIcon(slice.icon, 15)}
              <span>{slice.label}</span>
            </span>
          </button>
        );
      })}
      {centre ? (
        <button
          type="button"
          className={`${styles.wheelCancel} ${centre.className ?? ''}`}
          role="menuitem"
          onFocus={() => { if (openId) open(null); }}
          onClick={centre.onPress}
          title={centre.label}
          data-wheel-centre
        >
          {centre.icon}
          <span>{centre.label}</span>
        </button>
      ) : (
        <button type="button" role="menuitem" className={styles.wheelCancel} onClick={onCancel} aria-label="Close" data-wheel-close>
          <X size={16} />
        </button>
      )}
      {openSlice && fan.length > 0 && (
        <>
          <div
            className={styles.wheelBridge}
            style={{
              left: -MENU_BRIDGE_PAD,
              top: -MENU_BRIDGE_PAD,
              width: size + MENU_BRIDGE_PAD * 2,
              height: size + MENU_BRIDGE_PAD * 2,
              clipPath: menuBridge(mid, [...boxes, ...kidBoxes], size, span),
            }}
          />
          {leader && (
            <svg className={styles.wheelLeader} width={size} height={size} aria-hidden>
              <line
                x1={leader.x1}
                y1={leader.y1}
                x2={leader.x2}
                y2={leader.y2}
                stroke={openSlice.color}
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            </svg>
          )}
          {fan.map((row, index) => {
            const box = boxes[index];
            const drills = row.children.length > 0;
            return (
              <button
                key={`${openId}-${row.id}`}
                type="button"
                role="menuitem"
                className={styles.fanItem}
                data-fan-item={row.id}
                data-open={drills && row.id === drillId ? 'true' : undefined}
                data-focus={!drillId && focusIndex === index ? 'true' : undefined}
                aria-haspopup={drills ? 'menu' : undefined}
                style={{
                  left: box.left,
                  top: box.top,
                  width: box.width,
                  height: box.height,
                  // R17 LOOK: the row is the slice's (neutral) chrome; only its icon carries the card's family colour.
                  ['--stage-color' as string]: openSlice.color,
                  animationDelay: `${index * 28}ms`,
                }}
                onPointerEnter={() => {
                  holdOpen();
                  setDrillId(drills ? row.id : null);
                }}
                onClick={(event) => {
                  // A keyboard click (detail 0) on a family row moves focus into its first child.
                  if (drills && event.detail === 0) { keyFocusRef.current = true; setFocusIndex(0); }
                  pickRow(row);
                }}
              >
                <span className={styles.fanIcon} data-fan-icon style={{ ['--stage-color' as string]: row.color }}>{nodeIcon(row.icon, 13)}</span>
                <span className={styles.fanText}>
                  <span className={styles.fanLabel}>{row.label}</span>
                  {row.hint ? <span className={styles.fanHint}>{row.hint}</span> : null}
                </span>
                {drills ? (
                  <ChevronRight
                    className={styles.fanChevron}
                    size={13}
                    style={{ transform: box.left + box.width / 2 < size / 2 ? 'rotate(180deg)' : undefined }}
                  />
                ) : null}
              </button>
            );
          })}
          {kids.map((kid, index) => {
            const box = kidBoxes[index];
            return (
              <button
                key={`${drillId}-${kid.id}`}
                type="button"
                role="menuitem"
                className={styles.fanItem}
                data-child="true"
                data-fan-item={kid.id}
                data-focus={drillId && focusIndex === index ? 'true' : undefined}
                style={{
                  left: box.left,
                  top: box.top,
                  width: box.width,
                  height: box.height,
                  ['--stage-color' as string]: openSlice.color,
                  animationDelay: `${index * 24}ms`,
                }}
                onPointerEnter={holdOpen}
                onClick={() => onPick(kidSliceId, kid.id)}
              >
                <span className={styles.fanIcon} data-fan-icon style={{ ['--stage-color' as string]: kid.color }}>{nodeIcon(kid.icon, 13)}</span>
                <span className={styles.fanText}>
                  <span className={styles.fanLabel}>{kid.label}</span>
                  {kid.hint ? <span className={styles.fanHint}>{kid.hint}</span> : null}
                </span>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
};
