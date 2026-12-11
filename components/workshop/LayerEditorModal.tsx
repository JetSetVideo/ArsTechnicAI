import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Trash2, Scan, Ban } from 'lucide-react';
import dynamic from 'next/dynamic';
import type { AssetLayer } from '@/types/pipeline';
import type { LegacyLayer } from '@/lib/draw/ui/engine';
import type { StudioRegion, WorkshopBridge } from '../draw/workshopBridge';
import { useStudio } from '@/lib/draw/ui/useStudio';
import { usePipelineStore } from '@/stores/pipelineStore';
import { activeVariantOf } from './LayerSystem';
import drawStyles from '../draw/DrawingStudio.module.css';

const DrawingStudio = dynamic(() => import('../draw/DrawingStudio').then((m) => m.DrawingStudio), { ssr: false });

/** Which Drawing Studio document belongs to a node version, so reopening restores its editable layers. */
const studioDocKey = (nodeId: string, variantId: string) => `ars-draw-variant-doc:${nodeId}:${variantId}`;
/** Workshop overlay kinds the studio takes over (converted into studio layers, baked in on Apply). */
const PAINT_KINDS = new Set(['text', 'image', 'shape', 'draw']);
const STUDIO_LAYER = 'Drawing Studio';

/**
 * The workshop's picture editor = the one Drawing Studio (round 9 merge).
 * Paint, shapes, text, colour, cut, import and booleans live in the studio; this host adds the workshop's
 * AI regions (include/exclude masks) as an overlay + side tab, and writes Apply back as one image layer.
 * Old overlay layers (text/shape/ink/collage) are converted into studio layers on first open.
 */
export const LayerEditorModal: React.FC = () => {
  const editorNodeId = usePipelineStore((s) => s.editorNodeId);
  const node = usePipelineStore((s) => (s.editorNodeId ? s.nodes.find((n) => n.id === s.editorNodeId) ?? null : null));
  const { closeEditor, addLayer, updateLayer, removeLayer, setVariantLayers } = usePipelineStore.getState();
  const variant = node ? activeVariantOf(node) : undefined;
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);

  // The studio needs the picture's real size before it builds its document.
  useEffect(() => {
    setNatural(null); setActiveRegionId(null);
    if (!variant) return;
    if (!variant.image) { setNatural({ w: 1600, h: 1000 }); return; }
    let live = true;
    const img = new Image();
    img.onload = () => { if (live) setNatural({ w: img.naturalWidth || 1600, h: img.naturalHeight || 1000 }); };
    img.onerror = () => { if (live) setNatural({ w: 1600, h: 1000 }); };
    img.src = variant.image;
    return () => { live = false; };
  }, [editorNodeId, variant?.id, variant?.image]); // eslint-disable-line react-hooks/exhaustive-deps

  const layers = variant?.layers ?? [];
  const masks = layers.filter((l) => l.kind === 'mask');
  const regions: StudioRegion[] = useMemo(() => masks.map((l, i) => ({
    id: l.id, x: l.x, y: l.y, w: l.w, h: l.h, mode: l.maskMode === 'exclude' ? 'exclude' : 'include', visible: l.visible,
    n: l.region?.n ?? i + 1, label: l.maskMode === 'exclude' ? '' : (l.prompt ?? '').slice(0, 32),
  })), [masks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Snapshot of the legacy overlays at open time (only used when the version has no studio doc yet).
  const docId = node && variant && typeof window !== 'undefined' ? localStorage.getItem(studioDocKey(node.id, variant.id)) ?? undefined : undefined;
  const legacyRef = useRef<{ key: string; list: LegacyLayer[] }>({ key: '', list: [] });
  const key = `${node?.id}:${variant?.id}`;
  if (legacyRef.current.key !== key) {
    legacyRef.current = {
      key,
      list: docId ? [] : layers.filter((l) => PAINT_KINDS.has(l.kind) && l.name !== STUDIO_LAYER).map((l) => ({
        id: l.id, name: l.name, kind: l.kind as LegacyLayer['kind'], x: l.x, y: l.y, w: l.w, h: l.h, opacity: l.opacity, visible: l.visible,
        text: l.text, fontSize: l.fontSize, color: l.color, image: l.image, shape: l.shape, fill: l.fill, stroke: l.stroke, strokeWidth: l.strokeWidth,
        strokes: l.strokes?.map((s) => ({ points: s.points, color: s.color, size: s.size })),
      })),
    };
  }

  const addRegion = useCallback((mode: StudioRegion['mode'], rect: { x: number; y: number; w: number; h: number }) => {
    if (!node || !variant) return;
    const layer = addLayer(node.id, variant.id, 'mask', { ...rect, maskMode: mode, name: mode === 'exclude' ? 'Keep' : 'Edit here' } as Partial<AssetLayer>);
    setActiveRegionId(layer.id);
  }, [node, variant, addLayer]);
  const moveRegion = useCallback((id: string, rect: { x: number; y: number; w: number; h: number }) => {
    if (node && variant) updateLayer(node.id, variant.id, id, rect);
  }, [node, variant, updateLayer]);

  const bridge: WorkshopBridge | null = node && variant ? {
    regions, activeRegionId, selectRegion: setActiveRegionId, addRegion, moveRegion,
    panel: <RegionsPanel masks={masks} activeId={activeRegionId} onPick={setActiveRegionId}
      onPatch={(id, patch) => updateLayer(node.id, variant.id, id, patch)}
      onDelete={(id) => { removeLayer(node.id, variant.id, id); if (activeRegionId === id) setActiveRegionId(null); }} />,
  } : null;

  if (!node || !variant || !natural || !bridge) return null;

  return (
    <DrawingStudio
      open
      onClose={closeEditor}
      workshop={bridge}
      initial={{
        docId,
        fork: true,
        backgroundImage: variant.image || undefined,
        width: natural.w,
        height: natural.h,
        name: `${node.title} — v${variant.version ?? 1}`,
        source: { kind: 'node-variant', nodeId: node.id, variantId: variant.id },
        legacy: legacyRef.current.list,
      }}
      applyLabel="studio.applyVersion"
      onApply={({ png, doc }) => {
        try { localStorage.setItem(studioDocKey(node.id, variant.id), doc.id); } catch { /* quota: the doc stays in IndexedDB */ }
        // The studio worked on a fork of the previously applied doc: the old copy is no longer referenced.
        if (docId && docId !== doc.id) void import('@/lib/draw/doc/persist').then((p) => p.deleteSavedDoc(docId)).catch(() => {});
        // Converted overlays are now pixels of the studio output: drop the old copies so nothing is drawn twice.
        for (const l of legacyRef.current.list) removeLayer(node.id, variant.id, l.id);
        legacyRef.current = { key, list: [] };
        const existing = (variant.layers ?? []).find((l) => l.kind === 'image' && l.name === STUDIO_LAYER);
        if (existing) updateLayer(node.id, variant.id, existing.id, { image: png, x: 0, y: 0, w: 1, h: 1 });
        else addLayer(node.id, variant.id, 'image', { image: png, name: STUDIO_LAYER, x: 0, y: 0, w: 1, h: 1 });
        // The drawing sits UNDER the AI regions so they stay visible on the node (list order = paint order).
        setVariantLayers(node.id, variant.id, (cur) => {
          const studio = cur.filter((l) => l.kind === 'image' && l.name === STUDIO_LAYER);
          if (!studio.length) return cur;
          const firstMask = cur.findIndex((l) => l.kind === 'mask');
          const rest = cur.filter((l) => !studio.includes(l));
          if (firstMask < 0 || cur.indexOf(studio[0]) < firstMask) return cur;
          const at = rest.findIndex((l) => l.kind === 'mask');
          return [...rest.slice(0, at), ...studio, ...rest.slice(at)];
        });
        closeEditor();
      }}
    />
  );
};

/** Side tab: the version's AI regions (what the next AI edit may change, what it must keep). */
const RegionsPanel: React.FC<{
  masks: AssetLayer[]; activeId: string | null; onPick(id: string | null): void;
  onPatch(id: string, patch: Partial<AssetLayer>): void; onDelete(id: string): void;
}> = ({ masks, activeId, onPick, onPatch, onDelete }) => {
  const { t } = useStudio();
  const active = masks.find((m) => m.id === activeId) ?? null;
  return (
    <div className={`${drawStyles.regions} ${drawStyles.regionsPad}`} data-testid="regions-panel">
      <h3 className={drawStyles.panelTitle}>{t('regions.title')}</h3>
      <p className={drawStyles.help}>{t('regions.help')}</p>
      {!masks.length && <p className={drawStyles.notice}>{t('regions.empty')}</p>}
      <div role="listbox" aria-label={t('regions.title')} className={drawStyles.regions}>
        {masks.map((m, i) => (
          <div key={m.id} role="option" aria-selected={m.id === activeId} tabIndex={0} className={drawStyles.regionRow} style={m.visible ? undefined : { opacity: 0.5 }}
            onClick={() => onPick(m.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(m.id); } }}>
            <span className={drawStyles.regionSwatch} style={{ background: m.maskMode === 'exclude' ? '#ef4444' : '#00d4aa' }} aria-hidden="true" />
            <span className={drawStyles.regionName}>{m.region?.n ?? i + 1} · {m.maskMode === 'exclude' ? t('regions.keep') : (m.prompt || t('regions.edit'))}</span>
            <button type="button" className="gn-icon-btn" aria-label={m.visible ? t('regions.hide') : t('regions.show')} title={m.visible ? t('regions.hide') : t('regions.show')}
              onClick={(e) => { e.stopPropagation(); onPatch(m.id, { visible: !m.visible }); }}>{m.visible ? <Eye /> : <EyeOff />}</button>
            <button type="button" className="gn-icon-btn" aria-label={t('regions.delete')} title={t('regions.delete')}
              onClick={(e) => { e.stopPropagation(); onDelete(m.id); }}><Trash2 /></button>
          </div>
        ))}
      </div>
      {active && (
        <>
          <div className={drawStyles.regionModes} role="radiogroup" aria-label={t('regions.title')}>
            <button type="button" role="radio" aria-checked={active.maskMode !== 'exclude'} className={`gn-chip ${drawStyles.chip}`} onClick={() => onPatch(active.id, { maskMode: 'include' })}><Scan size={14} /> {t('regions.edit')}</button>
            <button type="button" role="radio" aria-checked={active.maskMode === 'exclude'} className={`gn-chip ${drawStyles.chip}`} onClick={() => onPatch(active.id, { maskMode: 'exclude' })}><Ban size={14} /> {t('regions.keep')}</button>
          </div>
          {active.maskMode !== 'exclude' && (
            <label className={drawStyles.help}>
              {t('regions.prompt')}
              <textarea className={drawStyles.regionPrompt} value={active.prompt ?? ''} data-testid="region-prompt" key={active.id}
                ref={(el) => { if (el && !active.prompt && document.activeElement !== el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); } }}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); (document.querySelector('[data-testid="draw-viewport"]') as HTMLElement | null)?.focus(); onPick(null); } }}
                onChange={(e) => onPatch(active.id, { prompt: e.target.value })} placeholder={t('regions.placeholder')} />
            </label>
          )}
        </>
      )}
    </div>
  );
};
