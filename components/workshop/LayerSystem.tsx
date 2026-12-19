import React, { useEffect, useState } from 'react';
import {
  Copy, Square, Circle, Type as TypeIcon, Image as ImageIcon, Scan, Ban,
  SlidersHorizontal, MoveUpRight, Layers as LayersIcon, Download,
  Crop, Loader2, Film, Pencil, Folder,
} from 'lucide-react';
import type { AssetLayer, LayerKind, NodeVariant, PipelineNode, ShapeKind } from '@/types/pipeline';
import { BLEND_MODES, FILTER_PRESETS, createLayer, layerShown } from '@/lib/pipeline/layers';
import { duplicateLayers, groupLayers, moveLayers, removeLayers, ungroup } from '@/lib/pipeline/layerTree';
import { LayerTree } from './LayerTree';
import { ASPECT_RATIOS, PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { countWords, isTextOnlyNode } from '@/lib/pipeline/scriptComposition';
import { nodePorts } from '@/lib/pipeline/nodePorts';
import { nodeSize } from '@/lib/pipeline/nodeSizing';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useParentScripts } from './useParentScripts';
import styles from './WorkshopFlow.module.css';

// ── Helpers ──────────────────────────────────────────────────────────────────

export function activeVariantOf(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

export function layerKindIcon(layer: AssetLayer, size = 12): React.ReactNode {
  switch (layer.kind) {
    case 'shape':
      return layer.shape === 'ellipse' ? <Circle size={size} />
        : layer.shape === 'arrow' || layer.shape === 'line' ? <MoveUpRight size={size} />
        : <Square size={size} />;
    case 'text': return <TypeIcon size={size} />;
    case 'image': return <ImageIcon size={size} />;
    case 'mask': return layer.maskMode === 'exclude' ? <Ban size={size} /> : <Scan size={size} />;
    case 'adjustment': return <SlidersHorizontal size={size} />;
    case 'draw': return <Pencil size={size} />;
    case 'group': return <Folder size={size} />;
    default: return <LayersIcon size={size} />;
  }
}

// ── Display overlay: renders layers over an image (non-interactive) ─────────

export const LayerOverlay: React.FC<{ variant: NodeVariant; showMasks?: boolean }> = ({ variant, showMasks = true }) => {
  const layers = variant.layers ?? [];
  // Layers are in picture coordinates: lay them out in the box the sibling <img> actually draws
  // (contain/cover with its own aspect ratio), not on the frame — or a portrait gets stretched over a landscape card.
  const ref = React.useRef<HTMLDivElement>(null);
  const [pic, setPic] = useState<{ r: number; fit: string } | null>(null);
  useEffect(() => {
    const img = ref.current?.parentElement?.querySelector(':scope > img') as HTMLImageElement | null;
    if (!img) return;
    const read = () => { if (img.naturalWidth && img.naturalHeight) setPic({ r: img.naturalWidth / img.naturalHeight, fit: getComputedStyle(img).objectFit || 'fill' }); };
    read(); img.addEventListener('load', read);
    return () => img.removeEventListener('load', read);
  }, [variant.image, layers.length]);
  if (!layers.length) return null;
  const inner: React.CSSProperties | undefined = pic && (pic.fit === 'contain' || pic.fit === 'cover') ? {
    position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
    width: `${pic.fit === 'contain' ? 'min' : 'max'}(100cqw, ${100 * pic.r}cqh)`,
    height: `${pic.fit === 'contain' ? 'min' : 'max'}(100cqh, ${100 / pic.r}cqw)`,
    containerType: 'size',
  } : undefined;
  return (
    <div ref={ref} className={styles.layerOverlay} aria-hidden>
     <div style={inner ?? { position: 'absolute', inset: 0, containerType: 'size' }}>
      {layers.map((l) => {
        if (!layerShown(l, layers) || l.kind === 'group') return null;
        if (l.kind === 'draw') {
          return (
            <svg key={l.id} className={styles.layerInk} viewBox="0 0 100 100" preserveAspectRatio="none">
              {(l.strokes ?? []).map((stroke, index) => (
                <polyline
                  key={index}
                  points={stroke.points.map((point) => `${point.x * 100},${point.y * 100}`).join(' ')}
                  fill="none"
                  stroke={stroke.color}
                  strokeWidth={Math.max(1.4, stroke.size * 100)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          );
        }
        const box: React.CSSProperties = {
          left: `${l.x * 100}%`,
          top: `${l.y * 100}%`,
          width: `${l.w * 100}%`,
          height: `${l.h * 100}%`,
          opacity: l.opacity,
          mixBlendMode: l.blendMode === 'normal' ? undefined : l.blendMode,
          transform: l.rotation ? `rotate(${l.rotation}deg)` : undefined,
        };
        if (l.kind === 'mask') {
          if (!showMasks) return null;
          return (
            <div
              key={l.id}
              className={`${styles.maskRegion} ${l.maskMode === 'exclude' ? styles.maskExclude : styles.maskInclude}`}
              style={{ ...box, opacity: 1 }}
            />
          );
        }
        if (l.kind === 'adjustment') {
          return <div key={l.id} style={{ ...box, position: 'absolute', backdropFilter: l.filter, pointerEvents: 'none' }} />;
        }
        if (l.kind === 'shape') {
          const common: React.CSSProperties = {
            ...box,
            position: 'absolute',
            background: l.shape === 'line' || l.shape === 'arrow' ? 'transparent' : l.fill,
            border: l.stroke && l.shape !== 'line' && l.shape !== 'arrow' ? `${Math.max(1, (l.strokeWidth ?? 3) / 3)}px solid ${l.stroke}` : undefined,
            borderRadius: l.shape === 'ellipse' ? '50%' : 2,
            pointerEvents: 'none',
          };
          if (l.shape === 'line' || l.shape === 'arrow') {
            return (
              <svg key={l.id} style={{ ...box, position: 'absolute', overflow: 'visible', pointerEvents: 'none' }} viewBox="0 0 100 100" preserveAspectRatio="none">
                <line x1="0" y1="0" x2="100" y2="100" stroke={l.stroke ?? '#fff'} strokeWidth={l.strokeWidth ?? 3} vectorEffect="non-scaling-stroke" markerEnd={l.shape === 'arrow' ? 'url(#arrowhead)' : undefined} />
                {l.shape === 'arrow' && (
                  <defs>
                    <marker id="arrowhead" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                      <path d="M0,0 L8,4 L0,8 Z" fill={l.stroke ?? '#fff'} />
                    </marker>
                  </defs>
                )}
              </svg>
            );
          }
          return <div key={l.id} style={common} />;
        }
        if (l.kind === 'text') {
          return (
            <div key={l.id} style={{ ...box, position: 'absolute', color: l.color, fontFamily: l.fontFamily, fontWeight: 700, fontSize: `${(l.fontSize ?? 0.06) * 100 * 2.2}cqh`, lineHeight: 1.2, overflow: 'hidden', pointerEvents: 'none', whiteSpace: 'pre-wrap' }}>
              {l.text}
            </div>
          );
        }
        if (l.kind === 'image' && l.image) {
          return <img key={l.id} src={l.image} alt={l.name} style={{ ...box, position: 'absolute', objectFit: 'fill', pointerEvents: 'none' }} />;
        }
        return null;
      })}
     </div>
    </div>
  );
};

// ── Layer list + per-layer detail editor ────────────────────────────────────

const INK_COLORS = ['#ff4d6d', '#ffe14d', '#00d4aa', '#ffffff', '#111111'];

const PaintStage: React.FC<{ nodeId: string; variant: NodeVariant; layer: AssetLayer }> = ({ nodeId, variant, layer }) => {
  const appendDrawPoint = usePipelineStore((s) => s.appendDrawPoint);
  const [color, setColor] = useState(layer.color || '#ff4d6d');
  const drawing = React.useRef(false);

  const pointOf = (event: React.PointerEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  return (
    <div className={styles.paintBox}>
      <div className={styles.paintSwatches}>
        {INK_COLORS.map((swatch) => (
          <button
            key={swatch}
            type="button"
            className={`${styles.paintSwatch} ${color === swatch ? styles.paintSwatchOn : ''}`}
            style={{ background: swatch }}
            aria-label={`Ink ${swatch}`}
            aria-pressed={color === swatch}
            onClick={() => setColor(swatch)}
          />
        ))}
      </div>
      <div
        className={styles.paintStage}
        data-layer-paint=""
        role="button"
        aria-label="Draw on the picture"
        onPointerDown={(event) => {
          event.stopPropagation();
          (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
          drawing.current = true;
          appendDrawPoint(nodeId, variant.id, layer.id, pointOf(event), color, 0.012, true);
        }}
        onPointerMove={(event) => {
          if (!drawing.current) return;
          appendDrawPoint(nodeId, variant.id, layer.id, pointOf(event), color, 0.012, false);
        }}
        onPointerUp={() => { drawing.current = false; }}
        onPointerCancel={() => { drawing.current = false; }}
      >
        {variant.image ? <img src={variant.image} alt="" draggable={false} /> : <div className={styles.paintEmpty} />}
        <LayerOverlay variant={variant} showMasks={false} />
      </div>
    </div>
  );
};

export const LayersPanelBody: React.FC<{
  node: PipelineNode;
  variant: NodeVariant;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  compact?: boolean;
  /** The full editor draws on its own canvas, so the list stays groups and layers. */
  hidePaint?: boolean;
  /** Paint kinds (text, shape, ink, picture) and AI regions are made in the Drawing Studio: route them there. */
  onPaint?: () => void;
}> = ({ node, variant, selectedLayerId, onSelectLayer, compact, hidePaint, onPaint }) => {
  const { addLayer, updateLayer, flattenVariant, setVariantLayers } = usePipelineStore.getState();
  const layers = variant.layers ?? [];
  const selected = layers.find((l) => l.id === selectedLayerId) ?? null;
  const fileRef = React.useRef<HTMLInputElement>(null);
  // Multi-selection for the list; the primary layer drives the settings pane.
  const [selectedIds, setSelectedIds] = useState<string[]>(selectedLayerId ? [selectedLayerId] : []);
  useEffect(() => {
    // Keep the list selection in step when the primary changes elsewhere
    // (canvas click, editor) and drop ids of layers that no longer exist.
    setSelectedIds((current) => {
      const alive = current.filter((id) => layers.some((layer) => layer.id === id));
      if (selectedLayerId && !alive.includes(selectedLayerId)) return [selectedLayerId];
      if (!selectedLayerId && alive.length > 0 && current.length === alive.length) return alive;
      return alive.length === current.length ? current : alive;
    });
  }, [selectedLayerId, layers]);

  const selectIds = (ids: string[], primary: string | null) => {
    setSelectedIds(ids);
    onSelectLayer(primary ?? ids[0] ?? null);
  };
  const edit = (update: (current: AssetLayer[]) => AssetLayer[]) => setVariantLayers(node.id, variant.id, update);

  return (
    <div className={styles.layersBody}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const layer = addLayer(node.id, variant.id, 'image', { image: reader.result as string, name: file.name });
            selectIds([layer.id], layer.id);
          };
          reader.readAsDataURL(file);
          e.target.value = '';
        }}
      />

      {selected?.kind === 'draw' && !hidePaint && (
        <PaintStage nodeId={node.id} variant={variant} layer={selected} />
      )}

      <LayerTree
        layers={layers}
        selectedIds={selectedIds}
        compact={compact}
        onSelect={selectIds}
        onMove={(ids, target) => { edit((current) => moveLayers(current, ids, target)); }}
        onRename={(id, name) => updateLayer(node.id, variant.id, id, { name })}
        onPatch={(id, patch) => updateLayer(node.id, variant.id, id, patch)}
        onDuplicate={(ids) => {
          let created: string[] = [];
          edit((current) => {
            const result = duplicateLayers(current, ids, () => createLayer('group').id, Date.now());
            created = result.newIds;
            return result.layers;
          });
          if (created.length > 0) selectIds(created, created[0]);
        }}
        onDelete={(ids) => {
          if (edit((current) => removeLayers(current, ids))) selectIds([], null);
        }}
        onGroup={(ids) => {
          const group = createLayer('group');
          if (edit((current) => groupLayers(current, ids, group))) selectIds([group.id], group.id);
        }}
        onUngroup={(groupId) => {
          const children = layers.filter((layer) => layer.parentId === groupId).map((layer) => layer.id);
          if (edit((current) => ungroup(current, groupId))) selectIds(children, children[0] ?? null);
        }}
        onAdd={(kind, partial) => {
          if (onPaint && kind !== 'group' && kind !== 'adjustment') { onPaint(); return; }
          if (kind === 'image') { fileRef.current?.click(); return; }
          const layer = addLayer(node.id, variant.id, kind, partial);
          // A new layer lands just above the selected one, in the same group.
          const anchor = selected && selected.id !== layer.id ? selected : null;
          if (anchor) {
            const siblings = layers.filter((item) => (item.parentId || undefined) === (anchor.parentId || undefined));
            const displayIndex = siblings.length - 1 - siblings.findIndex((item) => item.id === anchor.id);
            edit((current) => moveLayers(current, [layer.id], { parentId: anchor.parentId || undefined, index: displayIndex }));
          }
          selectIds([layer.id], layer.id);
        }}
      />

      <p className={styles.layerSendNote}>
        Drag rows to reorder or to move them into a group. Visible drawings, text, and shapes are baked
        into the picture the next generator receives, and the written notes go with the prompt.
      </p>

      {/* Selected layer detail */}
      {selected && !compact && (
        <div className={styles.layerDetail}>
          <div className={styles.sectionTitle}>Layer settings</div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Opacity</label>
            <div className={styles.sliderRow}>
              <input type="range" className={styles.slider} min={0} max={1} step={0.05} aria-label="Opacity"
                value={selected.opacity}
                onChange={(e) => updateLayer(node.id, variant.id, selected.id, { opacity: Number(e.target.value) })} />
              <span className={styles.sliderValue}>{Math.round(selected.opacity * 100)}%</span>
            </div>
          </div>
          {selected.kind !== 'mask' && (
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Blend mode</label>
              <select className={styles.selectInput} aria-label="Blend mode" value={selected.blendMode}
                onChange={(e) => updateLayer(node.id, variant.id, selected.id, { blendMode: e.target.value as AssetLayer['blendMode'] })}>
                {BLEND_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          )}
          {selected.kind === 'shape' && (
            <>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Form</label>
                <select className={styles.selectInput} aria-label="Form" value={selected.shape}
                  onChange={(e) => updateLayer(node.id, variant.id, selected.id, { shape: e.target.value as ShapeKind })}>
                  <option value="rectangle">Rectangle</option>
                  <option value="ellipse">Ellipse</option>
                  <option value="line">Line</option>
                  <option value="arrow">Arrow</option>
                </select>
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Fill</label>
                <div className={styles.colorRow}>
                  <input type="color" className={styles.colorInput} aria-label="Fill colour" value={(selected.fill ?? '#00d4aa').slice(0, 7)}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { fill: e.target.value + '88' })} />
                  <span className={styles.sliderValue}>{selected.fill}</span>
                </div>
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Stroke</label>
                <div className={styles.colorRow}>
                  <input type="color" className={styles.colorInput} aria-label="Stroke colour" value={(selected.stroke ?? '#00d4aa').slice(0, 7)}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { stroke: e.target.value })} />
                  <input type="number" className={styles.input} style={{ width: 60 }} min={0} max={40} aria-label="Stroke width"
                    value={selected.strokeWidth ?? 3}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { strokeWidth: Number(e.target.value) })} />
                </div>
              </div>
            </>
          )}
          {selected.kind === 'text' && (
            <>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Text</label>
                <textarea className={styles.textarea} aria-label="Text" value={selected.text ?? ''}
                  onChange={(e) => updateLayer(node.id, variant.id, selected.id, { text: e.target.value })} />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Color & size</label>
                <div className={styles.colorRow}>
                  <input type="color" className={styles.colorInput} aria-label="Text colour" value={selected.color ?? '#ffffff'}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { color: e.target.value })} />
                  <input type="range" className={styles.slider} min={0.02} max={0.2} step={0.005} aria-label="Text size"
                    value={selected.fontSize ?? 0.06}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { fontSize: Number(e.target.value) })} />
                </div>
              </div>
            </>
          )}
          {selected.kind === 'mask' && (
            <>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Mask mode</label>
                <select className={styles.selectInput} aria-label="Mask mode" value={selected.maskMode}
                  onChange={(e) => updateLayer(node.id, variant.id, selected.id, { maskMode: e.target.value as AssetLayer['maskMode'] })}>
                  <option value="include">Include — AI edits this region</option>
                  <option value="exclude">Exclude — AI must not touch it</option>
                </select>
              </div>
              {selected.maskMode === 'include' && (
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Region instruction (banana2)</label>
                  <textarea className={styles.textarea} aria-label="Region instruction" placeholder="What should change inside this region…"
                    value={selected.prompt ?? ''}
                    onChange={(e) => updateLayer(node.id, variant.id, selected.id, { prompt: e.target.value })} />
                </div>
              )}
            </>
          )}
          {selected.kind === 'adjustment' && (
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Filter</label>
              <select className={styles.selectInput} aria-label="Filter preset"
                value={FILTER_PRESETS.find((p) => p.filter === selected.filter)?.id ?? 'custom'}
                onChange={(e) => {
                  const preset = FILTER_PRESETS.find((p) => p.id === e.target.value);
                  if (preset) updateLayer(node.id, variant.id, selected.id, { filter: preset.filter, name: preset.label });
                }}>
                {FILTER_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                <option value="custom">Custom…</option>
              </select>
              <input className={styles.input} style={{ marginTop: 6 }} aria-label="Custom filter" value={selected.filter ?? ''}
                onChange={(e) => updateLayer(node.id, variant.id, selected.id, { filter: e.target.value })} />
            </div>
          )}
        </div>
      )}

      {layers.length > 0 && variant.image && (
        <button
          className={styles.flattenBtn}
          title="Bake all visible layers into a new version"
          onClick={() => void flattenVariant(node.id, variant.id)}
        >
          <LayersIcon size={12} /> Flatten → new version
        </button>
      )}
    </div>
  );
};

// ── Variant info / metadata / format panel ───────────────────────────────────

const fmtDate = (t?: number) => (t ? new Date(t).toLocaleString() : '—');

/** Reads the pixel dimensions of a dataURL image. */
function useImageSize(src?: string): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!src) { setSize(null); return; }
    const img = new Image();
    img.onload = () => setSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = src;
  }, [src]);
  return size;
}

const WIDTH_PRESETS = [0, 512, 768, 1024, 1536, 2048];

export const VariantInfoBody: React.FC<{ node: PipelineNode; variant: NodeVariant }> = ({ node, variant }) => {
  const { updateVariant, transformVariant, duplicateVariant, setVariantText, addToFilm } = usePipelineStore.getState();
  const { expandedText } = useParentScripts(node.id);
  const def = PIPELINE_NODE_DEFS[node.type];
  const textOnly = isTextOnlyNode(def && { ...def, outputs: nodePorts(node).outputs });
  const prompt = (variant.paramsSnapshot?.__prompt as string) ?? '';
  const model = (variant.meta?.model as string) ?? '—';
  const size = useImageSize(variant.image);
  const cardSize = nodeSize(node);
  const ownWords = variant.text !== undefined ? countWords(variant.text) : null;
  const totalWords =
    node.type === 'prompt'
      ? countWords(expandedText)
      : ownWords;
  const parentWords = totalWords !== null && ownWords !== null ? Math.max(0, totalWords - ownWords) : 0;

  // Format controls
  const [aspect, setAspect] = useState<string>('keep');
  const [fit, setFit] = useState<'cover' | 'contain'>('cover');
  const [width, setWidth] = useState<number>(0);
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [quality, setQuality] = useState<number>(0.92);
  const [busy, setBusy] = useState(false);

  const applyTransform = async () => {
    setBusy(true);
    try {
      await transformVariant(node.id, variant.id, {
        aspect: aspect === 'keep' ? undefined : aspect,
        fit,
        width: width || undefined,
        format,
        quality,
      });
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!variant.image) return;
    const a = document.createElement('a');
    a.href = variant.image;
    const ext = variant.image.startsWith('data:image/jpeg') ? 'jpg' : variant.image.startsWith('data:image/webp') ? 'webp' : 'png';
    a.download = `${node.title.replace(/\W+/g, '-')}-v${variant.version ?? 1}.${ext}`;
    a.click();
  };

  return (
    <div className={styles.infoBody}>
      <div className={styles.field}>
        <label className={styles.fieldLabel}>Label</label>
        <input className={styles.input} aria-label="Version label" value={variant.label}
          onChange={(e) => updateVariant(node.id, variant.id, { label: e.target.value })} />
      </div>
      <div className={styles.metaGrid}>
        <span>Version</span><b>v{variant.version ?? 1} of {node.variants.length}</b>
        {totalWords !== null && (
          <>
            <span>Words</span>
            <b>
              {totalWords} {totalWords === 1 ? 'word' : 'words'}
              {parentWords > 0 && ownWords !== null ? ` (${ownWords}w own + ${parentWords}w @tags)` : ''}
            </b>
          </>
        )}
        <span>Node size</span>
        <b className={styles.metaActionRow}>
          <span>{Math.round(cardSize.w)} × {Math.round(cardSize.h)}px</span>
          <button
            type="button"
            className={styles.metaMiniBtn}
            title="Fit node to content (or double-click any corner)"
            onClick={() => window.dispatchEvent(new CustomEvent('ars:fit-node-content', { detail: { nodeId: node.id } }))}
          >
            Fit
          </button>
          {(node.width !== undefined || node.height !== undefined) && (
            <button
              type="button"
              className={styles.metaMiniBtn}
              title="Reset node to default size"
              onClick={() => usePipelineStore.getState().resetNodeSize(node.id)}
            >
              Reset
            </button>
          )}
        </b>
        <span>Created</span><b>{fmtDate(variant.createdAt)}</b>
        <span>Updated</span><b>{fmtDate(variant.updatedAt ?? variant.createdAt)}</b>
        {size && (<><span>Dimensions</span><b>{size.w} × {size.h}px</b></>)}
        {/* R16 H5: Seed is no longer an option — show it only on versions that really recorded one. */}
        {!textOnly && variant.seed !== undefined && (<><span>Seed</span><b>{variant.seed}</b></>)}
        <span>Model</span><b>{model}</b>
        {!textOnly && (<><span>Overlay layers</span><b>{variant.layers?.length ?? 0}</b></>)}
        <span>Pinned</span><b>{variant.pinned ? 'yes' : 'no'}</b>
        {variant.parentVariantId && (() => {
          // D10: the parent version is a link (or says it is gone — evicted by the 24-version cap).
          const parent = node.variants.find((v) => v.id === variant.parentVariantId);
          return (<><span>Derived from</span><b>{parent ? (
            <button type="button" className={styles.metaMiniBtn} data-lineage-row="derived-from"
              title={`Show ${parent.label}`}
              onClick={() => usePipelineStore.getState().selectVariant(node.id, parent.id)}>
              v{parent.version ?? 1} · {parent.label}
            </button>
          ) : 'removed version'}</b></>);
        })()}
      </div>

      <div className={styles.infoActions}>
        <button className={styles.layerAddBtn} onClick={() => duplicateVariant(node.id, variant.id)} title="Duplicate this version">
          <Copy size={12} /> Duplicate version
        </button>
        {variant.image && (
          <>
            <button className={styles.layerAddBtn} onClick={download} title="Download this picture">
              <Download size={12} /> Download
            </button>
            <button
              className={styles.layerAddBtn}
              onClick={() => addToFilm([{ kind: 'node', id: node.id }])}
              title="Add this card's pictures to the Film (F on the canvas)"
            >
              <Film size={12} /> Add to film
            </button>
          </>
        )}
      </div>

      {/* Format & size — client-side crop/resize/re-encode into a new version. R18 FIX O10 (ADV-13): not on a Resize card —
          Resize IS the cropper (one way to crop per card: Frame & mode in Params). */}
      {variant.image && node.type !== 'image-expand' && (
        <div className={styles.section}>
          <div className={styles.sectionTitle}><Crop size={10} /> Format & size</div>
          <div className={styles.formatGrid}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Aspect</label>
              <select className={styles.selectInput} aria-label="Aspect" value={aspect} onChange={(e) => setAspect(e.target.value)}>
                <option value="keep">Keep current</option>
                {ASPECT_RATIOS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Reframe</label>
              <select className={styles.selectInput} aria-label="Reframe" value={fit} onChange={(e) => setFit(e.target.value as 'cover' | 'contain')}>
                <option value="cover">Crop (cover)</option>
                <option value="contain">Letterbox (contain)</option>
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Width</label>
              <select className={styles.selectInput} aria-label="Width" value={width} onChange={(e) => setWidth(Number(e.target.value))}>
                {WIDTH_PRESETS.map((w) => (
                  <option key={w} value={w}>{w === 0 ? 'Keep' : `${w}px`}</option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Encode</label>
              <select className={styles.selectInput} aria-label="Encode" value={format} onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg' | 'webp')}>
                <option value="png">PNG (lossless)</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </div>
          </div>
          {format !== 'png' && (
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Quality</label>
              <div className={styles.sliderRow}>
                <input type="range" className={styles.slider} min={0.4} max={1} step={0.02} aria-label="Quality"
                  value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
                <span className={styles.sliderValue}>{Math.round(quality * 100)}%</span>
              </div>
            </div>
          )}
          <button className={styles.flattenBtn} disabled={busy} onClick={() => void applyTransform()}>
            {busy ? <Loader2 size={12} className={styles.spin} /> : <Crop size={12} />}
            Apply → new version
          </button>
        </div>
      )}

      {prompt && (
        <div className={styles.field} style={{ marginTop: 10 }}>
          <label className={styles.fieldLabel}>Prompt used</label>
          <div className={styles.promptBox}>{prompt}</div>
        </div>
      )}

      {/* Editable text content — refine scripts, shot lists, briefs in place */}
      {variant.text !== undefined && variant.text !== null && (
        <div className={styles.field} style={{ marginTop: 8 }}>
          <label className={styles.fieldLabel}>Content (editable)</label>
          <textarea
            className={`${styles.textarea} ${styles.contentEditor}`}
            aria-label={`Content of ${variant.label}`}
            value={variant.text}
            onChange={(e) => setVariantText(node.id, variant.id, e.target.value)}
            spellCheck={false}
          />
        </div>
      )}
    </div>
  );
};
