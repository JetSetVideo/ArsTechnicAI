import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X, Dices, Upload, Play, Loader2, Trash2, SlidersHorizontal,
  Layers as LayersIcon, Info, Maximize2, ChevronRight, Wand2,
  MoreHorizontal, Pin, Copy, Plus, RotateCcw, Minimize2, Link2, FileText, Image as ImageIcon, Eraser, Sparkles,
} from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, STAGES } from '@/lib/pipeline/catalog';
import {
  SCRIPT_TEXT_MODEL_OPTIONS,
  countWords,
  estimateTargetWords,
  makeScriptTagToken,
  isTextOnlyNode,
  type ScriptFormatId,
} from '@/lib/pipeline/scriptComposition';
import { usePipelineStore } from '@/stores/pipelineStore';
import { nodeIcon } from './PipelineNodeCard';
import { LayersPanelBody, LayerOverlay, VariantInfoBody, activeVariantOf } from './LayerSystem';
import { useParentScripts } from './useParentScripts';
import { RetouchPanel } from './RetouchPanel';
import { Nb3Panel } from './Nb3Panel';
import { nodePanelFor } from './nodePanels';
import { ScriptNodeInspector } from './ScriptNodeInspector';
import styles from './WorkshopFlow.module.css';
import { ExpandPlacementField, ExpandSourcesField } from './expand/ExpandFields';
import expandStyles from './expand/ExpandFields.module.css';
import { requestExpandStop } from '@/lib/expand/client';
import { ImportPanel, isImportPictureNode } from './import/ImportPictures';
import dynamic from 'next/dynamic';

const DrawingStudio = dynamic(() => import('../draw/DrawingStudio').then((m) => m.DrawingStudio), { ssr: false });

interface Props {
  node: PipelineNode;
  apiKey: string;
}

const FieldWidget: React.FC<{
  param: ParamDef;
  value: unknown;
  onChange: (value: unknown) => void;
  onImportFile?: (dataUrl: string, name: string) => void;
}> = ({ param, value, onChange, onImportFile }) => {
  const fileRef = React.useRef<HTMLInputElement>(null);

  switch (param.widget) {
    case 'textarea':
      return (
        <textarea
          className={styles.textarea}
          value={(value as string) ?? ''}
          placeholder={param.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case 'number':
    case 'duration':
      return (
        <input
          type="number"
          className={styles.input}
          value={(value as number) ?? 0}
          min={param.min}
          max={param.max}
          step={param.step ?? 1}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      );
    case 'slider':
      return (
        <div className={styles.sliderRow}>
          <input
            type="range"
            className={styles.slider}
            value={(value as number) ?? (param.default as number) ?? 0}
            min={param.min ?? 0}
            max={param.max ?? 1}
            step={param.step ?? 0.05}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <span className={styles.sliderValue}>{String(value ?? param.default ?? 0)}</span>
        </div>
      );
    case 'select':
    case 'aspect': {
      const options = param.options ?? [];
      const groups = options.some((o) => o.group)
        ? options.reduce<{ label: string; items: typeof options }[]>((acc, o) => {
          const label = o.group ?? '';
          const last = acc[acc.length - 1];
          if (last && last.label === label) last.items.push(o);
          else acc.push({ label, items: [o] });
          return acc;
        }, [])
        : null;
      return (
        <select
          className={styles.selectInput}
          value={(value as string) ?? (param.default as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        >
          {groups
            ? groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
            ))
            : options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
        </select>
      );
    }
    case 'multiselect': {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className={styles.checkList}>
          {(param.options ?? []).map((o) => (
            <label key={o.value} className={styles.checkItem}>
              <input
                type="checkbox"
                checked={selected.includes(o.value)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...selected, o.value]
                      : selected.filter((s) => s !== o.value)
                  )
                }
              />
              {o.label}
            </label>
          ))}
        </div>
      );
    }
    case 'toggle':
      return (
        <button
          type="button"
          className={`${styles.toggle} ${value ? styles.toggleOn : ''}`}
          onClick={() => onChange(!value)}
          aria-pressed={Boolean(value)}
        >
          <span className={styles.toggleKnob} />
        </button>
      );
    case 'color':
      return (
        <div className={styles.colorRow}>
          <input
            type="color"
            className={styles.colorInput}
            value={(value as string) ?? (param.default as string) ?? '#ffffff'}
            onChange={(e) => onChange(e.target.value)}
          />
          <span className={styles.sliderValue}>{String(value ?? param.default ?? '')}</span>
        </div>
      );
    case 'seed':
      return (
        <div className={styles.seedRow}>
          <input
            type="number"
            className={styles.input}
            value={(value as number) ?? -1}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <button
            type="button"
            className={styles.diceBtn}
            title="Random seed"
            onClick={() => onChange(Math.floor(Math.random() * 1e9))}
          >
            <Dices size={13} />
          </button>
        </div>
      );
    case 'file':
      return (
        <>
          <div className={styles.fileDrop} onClick={() => fileRef.current?.click()}>
            <Upload size={15} />
            <span>{typeof value === 'string' && value ? 'Replace file' : 'Click to choose a file'}</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*,audio/*,.srt,.vtt,.md,.txt,.json,.glb,.gltf,.obj,.ply"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = reader.result as string;
                onChange(dataUrl);
                onImportFile?.(dataUrl, file.name);
              };
              reader.readAsDataURL(file);
              e.target.value = '';
            }}
          />
        </>
      );
    case 'tags':
      return (
        <input
          className={styles.input}
          value={Array.isArray(value) ? (value as string[]).join(', ') : (value as string) ?? ''}
          placeholder="comma, separated, tags"
          onChange={(e) => onChange(e.target.value.split(',').map((t) => t.trim()).filter(Boolean))}
        />
      );
    default:
      return (
        <input
          className={styles.input}
          value={(value as string) ?? ''}
          placeholder={param.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
};

export const NodeInspector: React.FC<Props> = ({ node, apiKey }) => {
  const def = PIPELINE_NODE_DEFS[node.type];
  const paramTemplates = usePipelineStore((s) => s.paramTemplates);
  const tab = usePipelineStore((s) => s.inspectorTab);
  const setTab = usePipelineStore((s) => s.setInspectorTab);
  const edges = usePipelineStore((s) => s.edges);
  const allNodes = usePipelineStore((s) => s.nodes);
  const {
    setParam, select, renameNode, runNode, removeNode, addVariant,
    openEditor, selectVariant, pinVariant, duplicateVariant, removeVariant,
    setVariantText, saveTemplate, applyTemplate, resetNodeSize, resetNodePosition,
    removeEdge, disconnectScriptParent,
  } = usePipelineStore.getState();
  const { parents: parentScripts } = useParentScripts(node.id);
  const [templateName, setTemplateName] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);
  const nodeTemplates = paramTemplates.filter((t) => t.nodeType === node.type);
  const stage = STAGES[node.stage];
  const isRunning = node.status === 'running';
  const [studioOpen, setStudioOpen] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  // Accordion: first section open, the rest collapsed — long forms stay scannable
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const variant = activeVariantOf(node);
  // Import nodes only import; text-only nodes have no image retouch capability.
  const importNode = isImportPictureNode(node.type);
  const textOnly = isTextOnlyNode(def);
  const isScriptNode = node.type === 'script-gen';
  // W7: node types with their own panel (components/workshop/nodePanels).
  const customPanel = nodePanelFor(node.type);

  useEffect(() => {
    if ((importNode || textOnly) && tab === 'retouch') setTab('params');
    if (textOnly && tab === 'nb3') setTab('params');
  }, [importNode, textOnly, tab, setTab]);

  useEffect(() => {
    setOptionsOpen(false);
  }, [node.id]);

  useEffect(() => {
    if (!optionsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOptionsOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [optionsOpen]);

  // Connected non-script upstream assets (images, loglines, moodboards, etc.)
  const linkedOtherAssets = React.useMemo(() => {
    const parentScriptIds = new Set(parentScripts.map((p) => p.nodeId));
    const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
    return edges
      .filter((e) => e.to === node.id && !parentScriptIds.has(e.from))
      .map((e) => {
        const src = nodeMap.get(e.from);
        if (!src) return null;
        const srcVariant = activeVariantOf(src);
        return { edge: e, source: src, variant: srcVariant };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [edges, allNodes, node.id, parentScripts]);

  const totalLinkedAssets = parentScripts.length + linkedOtherAssets.length;
  const hasCustomSize = node.width !== undefined || node.height !== undefined;
  const hasCustomPosition = node.x !== undefined || node.y !== undefined;

  const triggerFitToContent = () => {
    window.dispatchEvent(new CustomEvent('ars:fit-node-content', { detail: { nodeId: node.id } }));
    setOptionsOpen(false);
  };

  const insertParentTag = (parentId: string) => {
    const token = makeScriptTagToken(parentId);
    if (variant) {
      const current = variant.text ?? '';
      if (current.includes(token)) return;
      const sep = current.length === 0 || /\s$/.test(current) ? '' : ' ';
      setVariantText(node.id, variant.id, `${current}${sep}${token} `);
    } else {
      addVariant(node.id, { label: 'Manual draft', text: `${token} `, meta: { manual: true } });
    }
  };

  const handleImportFile = useCallback((dataUrl: string, name: string) => {
    const isImage = dataUrl.startsWith('data:image');
    addVariant(node.id, {
      label: name,
      image: isImage ? dataUrl : undefined,
      text: isImage ? undefined : `Imported: ${name}`,
      meta: { imported: true, name },
    });
  }, [node.id, addVariant]);

  if (!def) return null;

  // Group params by section, preserving catalog order
  const sections: { title: string; params: ParamDef[] }[] = [];
  for (const p of def.params) {
    if (p.visibleWhen && !p.visibleWhen.in.includes(node.params[p.visibleWhen.param] ?? def.params.find((d) => d.id === p.visibleWhen!.param)?.default)) continue;
    const title = p.section ?? 'Settings';
    const existing = sections.find((s) => s.title === title);
    if (existing) existing.params.push(p);
    else sections.push({ title, params: [p] });
  }

  return (
    <div
      className={styles.inspector}
      data-canvas-overlay
      data-inspector-panel
      style={{ ['--stage-color' as string]: stage.color }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className={styles.inspectorHeader}>
        <span className={styles.nodeIcon}>{nodeIcon(def.icon, 13)}</span>
        <input
          className={styles.inspectorTitleInput}
          value={node.title}
          onChange={(e) => renameNode(node.id, e.target.value)}
        />
        <button
          className={styles.inspectorClose}
          title="Delete node"
          onClick={() => removeNode(node.id)}
        >
          <Trash2 size={14} />
        </button>
        <button className={styles.inspectorClose} title="Close" onClick={() => select(null)}>
          <X size={15} />
        </button>
      </div>

      {/* Tabs: parameters · (retouch for image nodes) · unified versions/layers · info · options */}
      <div className={styles.insTabs} ref={optionsRef}>
        <button className={`${styles.deckTab} ${tab === 'params' ? styles.deckTabActive : ''}`} onClick={() => setTab('params')}>
          <SlidersHorizontal size={11} /> {importNode ? 'Pictures' : 'Params'}
        </button>
        {!importNode && !textOnly && (
        <button className={`${styles.deckTab} ${tab === 'retouch' ? styles.deckTabActive : ''}`} onClick={() => setTab('retouch')}>
          <Wand2 size={11} /> Retouch
        </button>
        )}
        {!textOnly && (
        <button
          className={`${styles.deckTab} ${tab === 'nb3' ? styles.deckTabActive : ''}`}
          onClick={() => setTab('nb3')}
          title="Nano Banana 3: edit only a painted part, split into layers, cut out, upscale to 8K, layered SVG"
          data-tab="nb3"
          style={{ whiteSpace: 'nowrap' }}
        >
          <Sparkles size={11} /> Banana 3
        </button>
        )}
        <button className={`${styles.deckTab} ${tab === 'layers' ? styles.deckTabActive : ''}`} onClick={() => setTab('layers')}>
          <LayersIcon size={11} /> {textOnly ? 'Versions' : 'Layers'}
          {textOnly
            ? (node.variants.length > 0 ? ` (${node.variants.length})` : '')
            : (variant?.layers?.length ? ` (${variant.layers.length})` : node.variants.length > 0 ? ` · v${node.variants.length}` : '')}
        </button>
        <button className={`${styles.deckTab} ${tab === 'info' ? styles.deckTabActive : ''}`} onClick={() => setTab('info')}>
          <Info size={11} /> Info
        </button>
        {variant && !textOnly && (
          <button className={styles.layerIconBtn} title="Open full layer editor" aria-label="Open full layer editor" onClick={() => openEditor(node.id)}>
            <Maximize2 size={12} />
          </button>
        )}
        <button
          type="button"
          className={styles.layerIconBtn}
          title="Node options & corrections"
          aria-label="Node options"
          aria-haspopup="menu"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen((v) => !v)}
        >
          <MoreHorizontal size={13} />
        </button>

        {optionsOpen && (
          <div className={styles.optionsMenu} role="menu" aria-label="Node options">
            <button type="button" role="menuitem" className={styles.optionsItem} onClick={triggerFitToContent}>
              <Maximize2 size={12} /> Fit node to content
            </button>
            <button
              type="button"
              role="menuitem"
              className={styles.optionsItem}
              disabled={!hasCustomSize}
              onClick={() => { resetNodeSize(node.id); setOptionsOpen(false); }}
            >
              <Minimize2 size={12} /> Reset node size
            </button>
            <button
              type="button"
              role="menuitem"
              className={styles.optionsItem}
              disabled={!hasCustomPosition}
              onClick={() => { resetNodePosition(node.id); setOptionsOpen(false); }}
            >
              <RotateCcw size={12} /> Reset to lane position
            </button>
            <div className={styles.optionsDivider} />
            {variant && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.optionsItem}
                  onClick={() => { duplicateVariant(node.id, variant.id); setOptionsOpen(false); }}
                >
                  <Copy size={12} /> Duplicate version
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.optionsItem}
                  onClick={() => { pinVariant(node.id, variant.id); setOptionsOpen(false); }}
                >
                  <Pin size={12} /> {variant.pinned ? 'Unpin active version' : 'Pin active version'}
                </button>
              </>
            )}
            {textOnly && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.optionsItem}
                  onClick={() => {
                    addVariant(node.id, { label: 'Manual draft', text: '', meta: { manual: true } });
                    setTab('layers');
                    setOptionsOpen(false);
                  }}
                >
                  <Plus size={12} /> New draft
                </button>
                {variant && Boolean(variant.text) && (
                  <>
                    <div className={styles.optionsDivider} />
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.optionsItem} ${styles.optionsItemDanger}`}
                      onClick={() => { setVariantText(node.id, variant.id, ''); setOptionsOpen(false); }}
                    >
                      <Eraser size={12} /> Clear active draft
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {tab === 'retouch' && !textOnly && (
        <div className={styles.inspectorBody}>
          {variant?.image && (
            <div className={styles.insPreview} onClick={() => openEditor(node.id)} title="Open full layer editor">
              <img src={variant.image} alt={variant.label} />
            </div>
          )}
          <RetouchPanel node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'nb3' && !textOnly && (
        <div className={styles.inspectorBody}>
          {variant?.image && (
            <div className={styles.insPreview} onClick={() => openEditor(node.id)} title="Open full layer editor">
              <img src={variant.image} alt={variant.label} />
            </div>
          )}
          <Nb3Panel node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'layers' && (
        <div className={styles.inspectorBody}>
          {/* Unified Versions stack — for text nodes, versions ARE the layers; for image nodes, switch versions right above overlay layers */}
          <div className={styles.section}>
            <div className={styles.sectionTitle} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>Versions ({node.variants.length})</span>
              {textOnly && (
                <button
                  type="button"
                  className={styles.layerAddBtn}
                  style={{ padding: '2px 7px', fontSize: '0.6rem' }}
                  onClick={() => addVariant(node.id, { label: 'Manual draft', text: '', meta: { manual: true } })}
                  title="Create a new blank draft version"
                >
                  <Plus size={10} /> New draft
                </button>
              )}
            </div>
            {node.variants.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {node.variants.map((v) => {
                  const active = v.id === variant?.id;
                  const words = v.text !== undefined ? countWords(v.text) : null;
                  return (
                    <div
                      key={v.id}
                      className={`${styles.variantRow} ${active ? styles.variantActive : ''}`}
                      onClick={() => selectVariant(node.id, v.id)}
                    >
                      {v.image && <img src={v.image} alt={v.label} className={styles.variantThumb} />}
                      <div className={styles.variantInfo}>
                        <div className={styles.variantLabel}>
                          <span>v{v.version ?? 1} · {v.label}</span>
                          {words !== null && (
                            <span style={{ color: '#9ca0c8', fontWeight: 500, fontSize: '0.62rem' }}>
                              · {words} {words === 1 ? 'word' : 'words'}
                            </span>
                          )}
                          {(v.layers?.length ?? 0) > 0 && <span className={styles.layerCountBadge}>{v.layers!.length}L</span>}
                        </div>
                        {v.text && <div className={styles.variantText}>{v.text}</div>}
                      </div>
                      <div className={styles.variantActions}>
                        <button
                          type="button"
                          className={`${styles.variantBtn} ${v.pinned ? styles.variantPinned : ''}`}
                          title={v.pinned ? 'Unpin version' : 'Pin version'}
                          onClick={(e) => { e.stopPropagation(); pinVariant(node.id, v.id); }}
                        >
                          <Pin size={11} />
                        </button>
                        <button
                          type="button"
                          className={styles.variantBtn}
                          title="Duplicate version"
                          onClick={(e) => { e.stopPropagation(); duplicateVariant(node.id, v.id); }}
                        >
                          <Copy size={11} />
                        </button>
                        {node.variants.length > 1 && (
                          <button
                            type="button"
                            className={styles.variantBtn}
                            title="Delete version"
                            onClick={(e) => { e.stopPropagation(); removeVariant(node.id, v.id); }}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={styles.layerEmptyHint}>
                {textOnly ? 'Start typing inside the node or run Generate to create v1.' : 'Generate, import, or draw to create v1.'}
              </div>
            )}
          </div>

          {/* Picture overlay layers — visual nodes only (never shown on text-only nodes) */}
          {!textOnly && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Overlay layers</div>
              {variant ? (
                <>
                  {variant.image && (
                    <div className={styles.insPreview} onClick={() => openEditor(node.id)} title="Open full layer editor">
                      <img src={variant.image} alt={variant.label} />
                      <LayerOverlay variant={variant} />
                    </div>
                  )}
                  <LayersPanelBody
                    node={node}
                    variant={variant}
                    selectedLayerId={selectedLayerId}
                    onSelectLayer={setSelectedLayerId}
                  />
                </>
              ) : (
                <div className={styles.layerEmptyHint}>
                  Generate or import first — overlay layers attach to a visual version.
                  <button
                    type="button"
                    className={styles.layerIconBtn}
                    style={{ marginTop: 8, width: 'auto', padding: '4px 10px' }}
                    onClick={() => setStudioOpen(true)}
                    aria-label="Draw this node in the Drawing Studio"
                  >
                    Draw it in the Drawing Studio
                  </button>
                </div>
              )}
              <DrawingStudio
                open={studioOpen}
                onClose={() => setStudioOpen(false)}
                initial={{ name: node.title, width: 1600, height: 1000, source: { kind: 'node-variant', nodeId: node.id } }}
                applyLabel="Use as a new version"
                onApply={({ png }) => {
                  addVariant(node.id, { label: 'Drawing', image: png, meta: { source: 'drawing-studio' }, layers: [] });
                  setStudioOpen(false);
                }}
              />
            </div>
          )}

          {/* Associated linked assets & @tags */}
          <div className={styles.section}>
            <div className={styles.sectionTitle}>
              <Link2 size={10} /> Linked assets &amp; @tags ({totalLinkedAssets})
            </div>
            {totalLinkedAssets > 0 ? (
              <div className={styles.linkedAssetList}>
                {parentScripts.map((parent) => {
                  const token = makeScriptTagToken(parent.nodeId);
                  const isInserted = Boolean(variant?.text?.includes(token));
                  return (
                    <div key={parent.nodeId} className={styles.linkedAssetRow}>
                      <span className={styles.linkedAssetIcon}><FileText size={12} /></span>
                      <div className={styles.linkedAssetMeta}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span className={styles.linkedTagPill}>@{parent.title}</span>
                          <span className={styles.linkedAssetSub}>{parent.wordCount}w</span>
                        </div>
                        <div className={styles.linkedAssetSub} title={parent.text || 'Empty script'}>
                          {parent.preview || 'Empty draft'}
                        </div>
                      </div>
                      {isScriptNode && !isInserted && (
                        <button
                          type="button"
                          className={styles.variantBtn}
                          title={`Insert @${parent.title} into active draft`}
                          onClick={() => insertParentTag(parent.nodeId)}
                        >
                          <Plus size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.variantBtn}
                        title={`Select ${parent.title}`}
                        onClick={() => select(parent.nodeId)}
                      >
                        <ChevronRight size={11} />
                      </button>
                      <button
                        type="button"
                        className={styles.variantBtn}
                        title={`Unlink @${parent.title}`}
                        onClick={() => disconnectScriptParent(node.id, parent.nodeId)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
                {linkedOtherAssets.map(({ edge, source, variant: srcVar }) => (
                  <div key={edge.id} className={styles.linkedAssetRow}>
                    {srcVar?.image ? (
                      <img src={srcVar.image} alt={source.title} className={styles.linkedAssetThumb} />
                    ) : (
                      <span className={styles.linkedAssetIcon}>
                        {srcVar?.text ? <FileText size={12} /> : <ImageIcon size={12} />}
                      </span>
                    )}
                    <div className={styles.linkedAssetMeta}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span className={styles.linkedTagPill}>@{source.title}</span>
                        <span className={styles.linkedAssetSub}>→ {edge.toPort}</span>
                      </div>
                      <div className={styles.linkedAssetSub}>
                        {srcVar?.text
                          ? `${countWords(srcVar.text)}w · ${srcVar.text.slice(0, 48)}`
                          : srcVar?.image
                            ? `v${srcVar.version ?? 1} · ${srcVar.label}`
                            : 'Connected node'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.variantBtn}
                      title={`Select ${source.title}`}
                      onClick={() => select(source.id)}
                    >
                      <ChevronRight size={11} />
                    </button>
                    <button
                      type="button"
                      className={styles.variantBtn}
                      title={`Disconnect ${source.title}`}
                      onClick={() => removeEdge(edge.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.layerEmptyHint}>
                Connect upstream nodes to list associated assets and drag-or-click @tags here.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'info' && (
        <div className={styles.inspectorBody}>
          {variant ? (
            <VariantInfoBody node={node} variant={variant} />
          ) : (
            <div className={styles.layerEmptyHint}>No versions yet — type inside the node or run Generate.</div>
          )}
        </div>
      )}

      {tab === 'params' && importNode && (
        <div className={styles.inspectorBody}>
          <ImportPanel node={node} />
        </div>
      )}

      {tab === 'params' && isScriptNode && (
        <div className={styles.inspectorBody}>
          <ScriptNodeInspector node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'params' && !importNode && !isScriptNode && customPanel && (
        <div className={styles.inspectorBody} data-node-panel={node.type}>
          <customPanel.Panel node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'params' && !importNode && !isScriptNode && !customPanel?.replaceForm && (
      <div className={styles.inspectorBody}>
        <div className={styles.nodeSubtitle} style={{ whiteSpace: 'normal' }}>
          {`${stage.title} · ${def.subtitle}`}
          {def.execution === 'banana-text'
            ? ' · powered by Gemini text'
            : def.execution.startsWith('banana')
              ? ' · powered by your Google Nano Banana 2 key'
              : ''}
          {def.execution === 'expand' ? ' · uses your Google key (Nano Banana Pro by default)' : ''}
        </div>

        {def.execution === 'expand' && node.error && !isRunning && (
          <div className={`${expandStyles.summary} ${node.status === 'error' ? expandStyles.summaryError : ''}`} role="status">
            {node.error}
          </div>
        )}
        {def.execution === 'expand' && node.status === 'done' && !node.error && node.variants.length > 0 && (
          <div className={expandStyles.summary} role="status">
            Last saved: {String(node.variants[0]?.meta?.outputPath ?? node.variants[0]?.label)}
          </div>
        )}

        {/* Prompt templates — reusable recipes for consistent results */}
        <div className={styles.templateBar}>
          {nodeTemplates.length > 0 && (
            <select
              className={styles.selectInput}
              defaultValue=""
              onChange={(e) => { if (e.target.value) applyTemplate(node.id, e.target.value); e.target.value = ''; }}
              title="Apply a saved parameter template"
            >
              <option value="" disabled>Apply template…</option>
              {nodeTemplates.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          )}
          <input
            className={styles.input}
            placeholder="Save params as template…"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && templateName.trim()) {
                saveTemplate(node.id, templateName);
                setTemplateName('');
              }
            }}
          />
          <button
            className={styles.layerAddBtn}
            disabled={!templateName.trim()}
            onClick={() => { saveTemplate(node.id, templateName); setTemplateName(''); }}
            title="Save the current parameters as a reusable template for this node type"
          >
            Save
          </button>
        </div>

        {sections.map((section, idx) => {
          const open = openSections[section.title] ?? (idx === 0 || section.params.some((p) => p.widget === 'placement'));
          return (
          <div key={section.title} className={styles.section}>
            <button
              className={styles.sectionToggle}
              onClick={() => setOpenSections((s) => ({ ...s, [section.title]: !open }))}
              aria-expanded={open}
            >
              <ChevronRight size={11} style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
              <span className={styles.sectionTitle} style={{ marginBottom: 0 }}>{section.title}</span>
              <small className={styles.sectionCount}>{section.params.length}</small>
            </button>
            {open && section.params.map((param) => (
              <div key={param.id} className={styles.field}>
                {param.widget === 'placement' ? (
                  <>
                    <label className={styles.fieldLabel}>{param.label}</label>
                    <ExpandPlacementField node={node} value={node.params[param.id]} onChange={(v) => setParam(node.id, param.id, v)} />
                  </>
                ) : param.widget === 'paths' ? (
                  <>
                    <label className={styles.fieldLabel}>{param.label}</label>
                    <ExpandSourcesField node={node} value={node.params[param.id]} placeholder={param.placeholder} onChange={(v) => setParam(node.id, param.id, v)} />
                  </>
                ) : param.widget === 'toggle' ? (
                  <div className={styles.toggleRow}>
                    <label className={styles.fieldLabel} style={{ marginBottom: 0 }}>{param.label}</label>
                    <FieldWidget
                      param={param}
                      value={node.params[param.id]}
                      onChange={(v) => setParam(node.id, param.id, v)}
                    />
                  </div>
                ) : (
                  <>
                    <label className={styles.fieldLabel}>{param.label}</label>
                    <FieldWidget
                      param={param}
                      value={node.params[param.id]}
                      onChange={(v) => setParam(node.id, param.id, v)}
                      onImportFile={handleImportFile}
                    />
                  </>
                )}
                {param.help && <div className={styles.fieldHelp}>{param.help}</div>}
              </div>
            ))}
          </div>
          );
        })}
      </div>
      )}

      {def.execution === 'expand' && isRunning && typeof node.progress === 'number' && (
        <div className={expandStyles.progress} aria-hidden><span style={{ width: `${Math.round(node.progress * 100)}%` }} /></div>
      )}
      {def.execution === 'expand' ? (
      <button
        className={`${styles.tbtn} ${styles.runBtn} ${styles.inspectorRun}`}
        onClick={() => (isRunning ? requestExpandStop(node.id) : void runNode(node.id, apiKey))}
        title={isRunning ? 'Finish the current picture, then stop' : 'Expand and save beside the originals'}
      >
        {isRunning ? <Loader2 size={14} className={styles.spin} /> : <Play size={14} />}
        {isRunning
          ? `Expanding${typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '…'} — click to stop`
          : 'Expand & save'}
      </button>
      ) : !importNode && (
      <button
        className={`${styles.tbtn} ${styles.runBtn} ${styles.inspectorRun}`}
        disabled={isRunning}
        onClick={() => void runNode(node.id, apiKey)}
      >
        {isRunning ? <Loader2 size={14} className={styles.spin} /> : <Play size={14} />}
        {isScriptNode ? (() => {
          const fmt = (typeof node.params.format === 'string' ? node.params.format : 'fountain') as ScriptFormatId;
          const mins = Math.max(1, Number(node.params.length ?? 2) || 2);
          const words = Number(node.params.targetWords) > 0 ? Number(node.params.targetWords) : estimateTargetWords(mins, fmt).words;
          const modelId = typeof node.params.model === 'string' ? node.params.model : SCRIPT_TEXT_MODEL_OPTIONS[0].value;
          const modelLabel = SCRIPT_TEXT_MODEL_OPTIONS.find((m) => m.value === modelId)?.label ?? modelId;
          const hasAiVariant = node.variants.some((v) => !v.meta?.manual);
          const nextVer = node.variants.length + 1;
          return hasAiVariant
            ? `Regenerate ~${words}w · ${modelLabel} (v${nextVer})`
            : node.variants.length > 0
              ? `Generate v${nextVer} (~${words}w) · ${modelLabel}`
              : `Generate ~${words}w · ${modelLabel}`;
        })() : def.execution.startsWith('banana')
          ? (node.variants.length > 0 ? 'Regenerate (stacks a new alternative)' : 'Generate')
          : 'Apply'}
      </button>
      )}
    </div>
  );
};
