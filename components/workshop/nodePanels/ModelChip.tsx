// ─────────────────────────────────────────────────────────────────────────────
// R17 lane MODEL (GX-2 / L2) — the Generate model as a chip + a menu, ONE component for the card face sentence
// ("Make ‹1 picture› ‹16:9› ‹1K› with ‹Nano Banana 3›") and the panel top.
//
//   • Menu = every Google picture model (GOOGLE-OPTIONS), the ones the key serves first; others are shown greyed with
//     the reason ("Not on your key", "Generate cannot send to this model yet"). Each row: what it does, how many
//     pictures (people/objects), sizes/shapes, specials, and its price per 1K picture — the ONLY price near the card
//     (L1: none on the card face or subtitle; the toolbar Run/confirm keeps the run price).
//   • Pick = ONE store write (`retypeNode(id, patch)`: model + any option that had to snap) + one History label
//     "Switched <card> to <Model>"; snapped options are announced in a toast. Nothing is sent, nothing is spent.
//   • Popover portals to <body> (position: fixed from the chip's rect) so the card's zoom/z-index never clips it;
//     `data-canvas-overlay` + stopped pointer/key/wheel events keep the canvas (drag, pan, Delete, zoom) out of it.
//   • Keyboard: Enter/Space/↓ open on the current row; ↑/↓/Home/End move; Enter/Space pick; Esc/Tab close (focus back).
// Pure rules live in lib/pipeline/runState.ts (`modelMenuRows`, `modelSwitch`, `modelMenuNote`).
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useSettingsStore } from '@/stores';
import { useToastStore } from '@/stores/toastStore';
import { useKeyModels } from '@/lib/ai/keyModels';
import { modelMenuPrices } from '@/lib/pipeline/runQuote';
import { useUserStore } from '@/stores/userStore';
import {
  cardModel, modelFailureFor, modelFailuresVersion, modelMenuNote, modelMenuRows, modelParamOf, modelSwitch,
  subscribeModelFailures, type ModelMenuRow,
} from '@/lib/pipeline/runState';
import s from './ModelChip.module.css';

export type ModelChipPlacement = 'card' | 'panel';

export interface ModelChipProps {
  node: PipelineNode;
  /** The workshop's Google key; when omitted the chip reads it from Settings (the card face has no key prop). */
  apiKey?: string;
  placement: ModelChipPlacement;
  className?: string;
  /**
   * Put `data-gen-param="model|textModel"` on the chip so face words / Fix model focus land on it. Default: panel
   * placement only. Set false when the panel keeps its own `<select data-gen-param="model">`.
   */
  fieldHook?: boolean;
}

const MENU_W = 360;
const GAP = 4;
const EDGE = 8;

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function useWorkshopKey(apiKey?: string): string {
  const fromSettings = useSettingsStore((st) => st.settings?.aiProvider?.apiKeys?.GOOGLE_IMAGEN || st.settings?.aiProvider?.apiKey || '');
  return apiKey ?? fromSettings;
}

/** Fixed-position box for the menu under (or over) the chip, clamped to the window. */
function placeMenu(chip: DOMRect): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(MENU_W, vw - EDGE * 2);
  const left = Math.max(EDGE, Math.min(chip.left, vw - width - EDGE));
  const below = vh - chip.bottom - GAP - EDGE;
  const above = chip.top - GAP - EDGE;
  // The full menu is ~560 px: open below when it fits (or below has the most room), else above; it scrolls inside.
  if (below >= 560 || below >= above) return { left, width, top: chip.bottom + GAP, maxHeight: Math.max(160, below) };
  return { left, width, bottom: vh - chip.top + GAP, maxHeight: Math.max(160, above) };
}

export const ModelChip: React.FC<ModelChipProps> = ({ node, apiKey, placement, className, fieldHook }) => {
  const key = useWorkshopKey(apiKey);
  const km = useKeyModels(key);
  useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const [open, setOpen] = useState<React.CSSProperties | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const model = cardModel(node);
  const textMode = (node.params?.mode ?? 'image') === 'text';
  const param = modelParamOf(node);
  const name = model?.short ?? 'Choose a model';
  const cardTitle = node.title || 'Generate';

  const rows: ModelMenuRow[] = useMemo(
    () => {
      if (!open) return [];
      // R17 FIX M4 (money P3): the menu price = the toolbar's 1-picture price with THIS card's settings (once per open).
      const st = usePipelineStore.getState();
      const prices = node.type === 'generate' ? modelMenuPrices(st.nodes.find((n) => n.id === node.id) ?? node, st.nodes, st.edges, { project: useUserStore.getState().currentProject?.name || undefined }) : undefined;
      return modelMenuRows(node, { served: km.served, worked: km.worked, failed: km.failed, failure: modelFailureFor(node.id), apiKey: key, ...(prices ? { prices } : {}) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, node.params, node.type, node.id, km, key],
  );

  const close = useCallback((refocus: boolean) => {
    setOpen(null);
    if (refocus) setTimeout(() => chipRef.current?.focus({ preventScroll: true }), 0);
  }, []);

  const openMenu = useCallback(() => {
    const r = chipRef.current?.getBoundingClientRect();
    if (r) setOpen(placeMenu(r));
  }, []);

  // Focus the current row (else the first) when the menu opens.
  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const target = menu?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu?.querySelector<HTMLElement>('[role="menuitemradio"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);

  // Outside press / window resize / canvas wheel closes it (the chip moved under it).
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node | null;
      if (t && (menuRef.current?.contains(t) || chipRef.current?.contains(t))) return;
      close(false);
    };
    const gone = () => close(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    window.addEventListener('resize', gone);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('wheel', outside, true);
      window.removeEventListener('resize', gone);
    };
  }, [open, close]);

  const pick = (row: ModelMenuRow) => {
    if (row.current || !row.id) { if (row.current) close(true); return; }
    if (!row.enabled) return;
    const store = usePipelineStore.getState();
    const fresh = store.nodes.find((n) => n.id === node.id);
    if (!fresh) { close(false); return; }
    const change = modelSwitch(fresh, row.id);
    if (!change) { close(true); return; }
    // ONE write (model + snapped options) = one undo step; `model` drives no ports so no wire is touched.
    store.retypeNode(node.id, change.patch);
    store.labelLastEdit(change.label);
    if (change.notices.length) {
      useToastStore.getState().info(`${cardTitle} now uses ${change.short}`, `${change.notices.join('. ')}.`);
    }
    close(true);
  };

  const onChipKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (open) close(false); else openMenu();
    }
  };

  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); const el = items[(i + items.length) % items.length]; el?.focus(); el?.scrollIntoView?.({ block: 'nearest' }); };
    switch (e.key) {
      case 'ArrowDown': go(at + 1); break;
      case 'ArrowUp': go(at < 0 ? items.length - 1 : at - 1); break;
      case 'Home': go(0); break;
      case 'End': go(items.length - 1); break;
      case 'Escape': e.preventDefault(); close(true); break;
      case 'Tab': e.preventDefault(); close(true); break;
      case ' ': case 'Enter': {
        e.preventDefault();
        const row = rows[at];
        if (row) pick(row);
        break;
      }
      default: break;
    }
  };

  const hook = fieldHook ?? placement === 'panel';
  const chipLabel = `Model: ${name} — choose another model for ${cardTitle}${textMode ? '' : ' (prices per picture inside)'}`;

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        className={`${placement === 'card' ? s.chipCard : s.chipPanel} ${open ? s.chipOpen : ''} ${className ?? ''}`}
        data-gen-model-chip={placement}
        {...(hook ? { 'data-gen-param': param } : {})}
        aria-haspopup="menu"
        aria-expanded={!!open}
        aria-controls={open ? menuId : undefined}
        aria-label={chipLabel}
        title={chipLabel}
        onPointerDown={stop}
        onDoubleClick={stop}
        onKeyDown={onChipKey}
        onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; if (open) close(false); else openMenu(); }}
      >
        <span className={s.chipName}>{name}</span>
        <ChevronDown size={placement === 'card' ? 11 : 12} aria-hidden="true" className={s.chev} />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={`Model for ${cardTitle}`}
          className={s.menu}
          style={open}
          data-gen-model-menu={placement}
          data-canvas-overlay
          onKeyDown={onMenuKey}
          onPointerDown={stop}
          onClick={stop}
          onDoubleClick={stop}
          onWheel={stop}
          onContextMenu={stop}
        >
          <div className={s.note} data-gen-model-note>{modelMenuNote(km, textMode)}</div>
          {rows.map((r) => (
            <button
              key={r.apiModel}
              type="button"
              role="menuitemradio"
              aria-checked={r.current}
              aria-disabled={!r.enabled || undefined}
              tabIndex={-1}
              className={`${s.row} ${r.current ? s.rowOn : ''} ${r.enabled ? '' : s.rowOff}`}
              data-gen-model-row={r.id ?? r.apiModel}
              data-model-api={r.apiModel}
              data-model-state={r.current ? 'current' : r.enabled ? 'ok' : 'off'}
              title={r.reason ? `${r.short}: ${r.reason}` : r.current ? `${r.short} — the model this card uses` : `Use ${r.short} on ${cardTitle} (nothing is sent until you Run)`}
              onClick={(e) => { e.stopPropagation(); pick(r); }}
            >
              <span className={s.rowHead}>
                <span className={s.check} aria-hidden="true">{r.current ? <Check size={12} /> : null}</span>
                <span className={s.rowName}>{r.short}</span>
                {r.keyNote && <span className={`${s.key} ${r.enabled && !r.keyNote.startsWith('failed') ? '' : s.keyOff}`} data-gen-model-key>{r.keyNote}</span>}
                <span className={s.price} data-gen-model-price>{r.price}</span>
              </span>
              <span className={s.rowLine}>{[r.does, r.refs].filter(Boolean).join(' · ')}</span>
              {(r.sizes || r.special.length > 0) && (
                <span className={s.rowLine}>{[r.sizes, ...r.special].filter(Boolean).join(' · ')}</span>
              )}
              {r.reason && !r.current && <span className={s.reason}>{r.reason}</span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
};

export default ModelChip;
