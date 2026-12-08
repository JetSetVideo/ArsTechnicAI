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

interface Props {
  slices: WheelSlice[];
  style?: React.CSSProperties;
  /** Rendered diameter (Settings › Node wheel size). All geometry scales from it (P-ux-3). */
  size?: number;
  space?: MenuSpace;
  onPick: (sliceId: string, optionId: string) => void;
  onCancel: () => void;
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

export const ChoiceWheel: React.FC<Props> = ({ slices, style, size = WHEEL_SIZE, space, onPick, onCancel }) => {
  const { ring, overflow } = packWheelSlices(slices);
  const shown: WheelSlice[] = overflow.length === 0 ? ring : [
    ...ring,
    { id: '__more', label: 'More', icon: 'boxes', color: '#8a8aa2', options: [] },
  ];
  const [openId, setOpenId] = useState<string | null>(null);
  const [drillId, setDrillId] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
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

  const onKeyDown = (event: React.KeyboardEvent) => {
    const key = event.key;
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
      open(shown[(from + step + count) % count].id);
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!openSlice) { open(shown[0].id); return; }
      const rows = drillId ? kids.length : fan.length;
      if (rows === 0) return;
      const step = key === 'ArrowDown' ? 1 : -1;
      setFocusIndex((index) => (index < 0 ? (step > 0 ? 0 : rows - 1) : (index + step + rows) % rows));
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
      const row = fan[focusIndex] ?? (fan.length === 1 ? fan[0] : undefined);
      if (!row) return;
      if (row.children.length > 0) {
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
      className={styles.wheel}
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
        return (
          <button
            key={slice.id}
            type="button"
            className={styles.wedge}
            data-wedge={slice.id}
            data-open={isOpen ? 'true' : undefined}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            style={{
              clipPath: wedgePolygon(index, count),
              background: `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${slice.color} 58%, transparent) 16%, color-mix(in srgb, ${slice.color} 26%, transparent) 52%, color-mix(in srgb, ${slice.color} 6%, transparent) 74%)`,
              ['--stage-color' as string]: slice.color,
            }}
            title={slice.label}
            onPointerEnter={() => {
              holdOpen();
              cancelDwell();
              if (openId === slice.id) return;
              dwellTimer.current = window.setTimeout(() => open(slice.id), OPEN_DWELL_MS);
            }}
            onPointerLeave={cancelDwell}
            onClick={() => {
              if (slice.id !== '__more' && slice.options.length === 1 && !slice.options[0].children?.length) {
                onPick(slice.id, slice.options[0].id);
                return;
              }
              open(slice.id);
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
      <button type="button" className={styles.wheelCancel} onClick={onCancel} aria-label="Close">
        <X size={16} />
      </button>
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
                  ['--stage-color' as string]: row.color,
                  animationDelay: `${index * 28}ms`,
                }}
                onPointerEnter={() => {
                  holdOpen();
                  setDrillId(drills ? row.id : null);
                }}
                onClick={() => pickRow(row)}
              >
                <span className={styles.fanIcon}>{nodeIcon(row.icon, 13)}</span>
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
                  ['--stage-color' as string]: kid.color,
                  animationDelay: `${index * 24}ms`,
                }}
                onPointerEnter={holdOpen}
                onClick={() => onPick(kidSliceId, kid.id)}
              >
                <span className={styles.fanIcon}>{nodeIcon(kid.icon, 13)}</span>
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
