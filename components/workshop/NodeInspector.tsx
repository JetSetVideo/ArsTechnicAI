import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X, Dices, Upload, Trash2, Maximize2, ChevronRight,
  MoreHorizontal, Pin, Copy, Plus, RotateCcw, Minimize2, Link2, FileText, Eraser,
} from 'lucide-react';
import type { ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, STAGES } from '@/lib/pipeline/catalog';
import { knownStage } from '@/lib/pipeline/stageGuard';
import { countWords, isTextOnlyNode } from '@/lib/pipeline/scriptComposition';
import { usePipelineStore, type InspectorTabId } from '@/stores/pipelineStore';
import { InspectorTitleField, nodeIcon } from './PipelineNodeCard';
import { LayersPanelBody, LayerOverlay, VariantInfoBody, activeVariantOf } from './LayerSystem';
import { useParentScripts } from './useParentScripts';
import { EditPanel } from './edit/EditPanel';
import { nodePanelFor } from './nodePanels';
import { hasOwnPanel } from './nodePanels/registry';
import { RunThisCardButton } from './flow/RunTargetButton';
import { cardRuns, isPlanOnly, PLAN_ONLY, PLAN_ONLY_TITLE } from '@/lib/pipeline/runQuote';
import { untagCard } from './prompt/promptEdit';
import styles from './WorkshopFlow.module.css';
import { ExpandPlacementField, ExpandSourcesField } from './expand/ExpandFields';
import expandStyles from './expand/ExpandFields.module.css';
import { ImportPanel, isImportPictureNode } from './import/ImportPictures';
import dynamic from 'next/dynamic';
import { effectiveTab, fieldDomId, hasPictureOutput, inspectorTabsFor, nextTabIndex, type InspectorTab } from './inspector/tabs';
import { nodePorts } from '@/lib/pipeline/nodePorts';
import { displayTitle } from '@/lib/pipeline/nodeDisplay';
import { titleFieldValue } from '@/lib/canvas/typing';
import { BIBLE_NODE_TYPE } from '@/lib/bible/model';
import { inspectorFamilyStyle } from '@/lib/pipeline/typeFamily';
import { LinkedAssetsPanel } from './inspector/LinkedAssetsPanel';
import { InspectorPreview } from './inspector/InspectorPreview';
import insp from './inspector/Inspector.module.css';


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
  /** D11: id of the control, matched by the field's <label htmlFor>. */
  id?: string;
  /** id of the visible label (for widgets that are groups/buttons, not labelable inputs). */
  labelId?: string;
  /** id of the help line under the field. */
  describedBy?: string;
}> = ({ param, value, onChange, onImportFile, id, labelId, describedBy }) => {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const a11y = { id, 'aria-describedby': describedBy };

  switch (param.widget) {
    case 'textarea':
      return (
        <textarea
          {...a11y}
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
          {...a11y}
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
            {...a11y}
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
          {...a11y}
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
        <div className={styles.checkList} role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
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
          {...a11y}
          type="button"
          role="switch"
          aria-checked={Boolean(value)}
          aria-labelledby={labelId}
          className={`${styles.toggle} ${value ? styles.toggleOn : ''}`}
          onClick={() => onChange(!value)}
        >
          <span className={styles.toggleKnob} />
        </button>
      );
    case 'color':
      return (
        <div className={styles.colorRow}>
          <input
            {...a11y}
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
            {...a11y}
            type="number"
            className={styles.input}
            value={(value as number) ?? -1}
            onChange={(e) => onChange(Number(e.target.value))}
          />
          <button
            type="button"
            className={styles.diceBtn}
            title="Random seed"
            aria-label="Random seed"
            onClick={() => onChange(Math.floor(Math.random() * 1e9))}
          >
            <Dices size={13} />
          </button>
        </div>
      );
    case 'file':
      return (
        <>
          <button
            type="button"
            id={id}
            aria-describedby={describedBy}
            aria-labelledby={labelId && id ? `${labelId} ${id}` : undefined}
            className={styles.fileDrop}
            style={{ width: '100%', font: 'inherit' }}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} aria-hidden="true" />
            <span>{typeof value === 'string' && value ? 'Replace file' : 'Click to choose a file'}</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*,audio/*,.srt,.vtt,.md,.txt,.json,.glb,.gltf,.obj,.ply"
            style={{ display: 'none' }}
            tabIndex={-1}
            aria-hidden="true"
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
      return <TagsInput a11y={a11y} value={value} onChange={onChange} />;
    default:
      return (
        <input
          {...a11y}
          className={styles.input}
          value={(value as string) ?? ''}
          placeholder={param.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
};

const parseTags = (text: string) => text.split(',').map((t) => t.trim()).filter(Boolean);

/**
 * R16 K10 (ADV-03): the inspector title of every card but a Character (whose field edits its bible name). Live rename
 * as before, but the field shows the RAW text being typed — `displayTitle` trims, so a typed space vanished.
 */
/** R18 N1: a version picture that cannot load shows a plain placeholder (with the reason on hover), never a broken image. */
function VersionThumb({ src, label }: { src: string; label?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (failed) {
    return (
      <span className={styles.variantThumb} role="img" aria-label={`${label ?? 'Version'} — can't show it here`} title="Can't show it here — the file could not be loaded"
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fbbf24', fontSize: '0.69rem', background: 'rgba(255,255,255,0.05)' }}>?</span>
    );
  }
  return <img src={src} alt={label} className={styles.variantThumb} onError={() => setFailed(true)} />;
}

function NodeTitleInput({ node, className }: { node: PipelineNode; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [node.id]);
  return (
    <input
      className={className}
      aria-label="Node title"
      value={titleFieldValue(draft, node.title, displayTitle(node))}
      onChange={(e) => { setDraft(e.target.value); usePipelineStore.getState().renameNode(node.id, e.target.value); }}
      onBlur={() => setDraft(null)}
    />
  );
}

/**
 * R14 FIX (ADVOCATE-15): the field shows what the user TYPES (spaces, a trailing comma) and stores the parsed list;
 * it re-syncs from the stored value only when that value changes to something the text does not already say.
 */
function TagsInput({ a11y, value, onChange }: { a11y: Record<string, unknown>; value: unknown; onChange: (v: string[]) => void }) {
  const stored = Array.isArray(value) ? (value as string[]).join(', ') : typeof value === 'string' ? value : '';
  const [text, setText] = useState(stored);
  useEffect(() => {
    setText((t) => (parseTags(t).join(', ') === parseTags(stored).join(', ') ? t : stored));
  }, [stored]);
  return (
    <input
      {...a11y}
      className={styles.input}
      value={text}
      placeholder="comma, separated, tags"
      onChange={(e) => { setText(e.target.value); onChange(parseTags(e.target.value)); }}
    />
  );
}

export const NodeInspector: React.FC<Props> = ({ node, apiKey }) => {
  const def = PIPELINE_NODE_DEFS[node.type];
  const paramTemplates = usePipelineStore((s) => s.paramTemplates);
  const storedTab = usePipelineStore((s) => s.inspectorTab);
  const setStoreTab = usePipelineStore((s) => s.setInspectorTab);
  // W9: the store's InspectorTabId still lists the legacy 'retouch' | 'nb3' (parent-owned file; proposal in
  // artifacts/w9-edit/tab-HANDOFF.md). 'edit' is stored as-is; effectiveTab maps the legacy ids on read.
  const setTab = useCallback((t: InspectorTab) => setStoreTab(t as InspectorTabId), [setStoreTab]);
  const edges = usePipelineStore((s) => s.edges);
  const allNodes = usePipelineStore((s) => s.nodes);
  const {
    setParam, select, renameNode, removeNode, addVariant,
    openEditor, selectVariant, pinVariant, duplicateVariant, removeVariant,
    setVariantText, saveTemplate, applyTemplate, resetNodeSize, resetNodePosition,
  } = usePipelineStore.getState();
  const { parents: parentScripts } = useParentScripts(node.id);
  const [templateName, setTemplateName] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const nodeTemplates = paramTemplates.filter((t) => t.nodeType === node.type);
  const stage = STAGES[knownStage(node.stage, node.type)];
  const isRunning = node.status === 'running';
  const [studioOpen, setStudioOpen] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  // Accordion: first section open, the rest collapsed — long forms stay scannable
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const variant = activeVariantOf(node);
  // Import nodes only import; text-only nodes have no image retouch capability.
  const importNode = isImportPictureNode(node.type);
  const textOnly = isTextOnlyNode(def && { ...def, outputs: nodePorts(node).outputs });
  // W7 D11 / W9: picture tools (Edit / Layers) only where the node outputs a picture.
  // W10: resolved ports (an Import's output type follows its kind, Generate's follows its mode).
  const resolvedPorts = nodePorts(node);
  const pictureNode = hasPictureOutput(resolvedPorts);
  const tabs = inspectorTabsFor(resolvedPorts, { importNode });
  const tab = effectiveTab(tabs, storedTab);
  // W7: node types with their own panel (components/workshop/nodePanels).
  const customPanel = nodePanelFor(node.type);
  const VersionsHead = customPanel?.versionsHead;
  const tabId = (id: string) => `insp-tab-${node.id}-${id}`;
  const panelId = (id: string) => `insp-panel-${node.id}-${id}`;
  const panelProps = (id: string) => ({ role: 'tabpanel' as const, id: panelId(id), 'aria-labelledby': tabId(id), tabIndex: -1 });

  useEffect(() => {
    if (tab !== storedTab) setTab(tab);
  }, [tab, storedTab, setTab]);

  useEffect(() => {
    setOptionsOpen(false);
    setConfirmDelete(false);
  }, [node.id]);

  useEffect(() => {
    if (!optionsOpen) setConfirmDelete(false);
  }, [optionsOpen]);

  // Keep the active tab scrolled into the tab strip (the strip scrolls; ⋯ is pinned outside it).
  useEffect(() => {
    tabRefs.current[tab]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [tab]);

  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    const next = nextTabIndex(e.key, index, tabs.length);
    if (next === null) return;
    e.preventDefault();
    const t = tabs[next];
    setTab(t.id);
    tabRefs.current[t.id]?.focus();
  };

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

  const hasCustomSize = node.width !== undefined || node.height !== undefined;
  const hasCustomPosition = node.x !== undefined || node.y !== undefined;

  const triggerFitToContent = () => {
    window.dispatchEvent(new CustomEvent('ars:fit-node-content', { detail: { nodeId: node.id } }));
    setOptionsOpen(false);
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
      style={inspectorFamilyStyle(node) /* R16 K9 (ADV-04): family colour of what the card makes; stage = text label only */}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className={styles.inspectorHeader}>
        <span className={styles.nodeIcon}>{nodeIcon(def.icon, 13)}</span>
        {/* R15.2 CH-13: a Character's title is its bible name + the same "#EBE7" chip as its card (lane CARD2). */}
        {node.type === BIBLE_NODE_TYPE
          ? <InspectorTitleField node={node} className={styles.inspectorTitleInput} />
          : <NodeTitleInput node={node} className={styles.inspectorTitleInput} />}
        {/* D11: Close stands alone; Delete node lives in ⋯ behind a confirm (⌘Z undoes it). */}
        <button className={styles.inspectorClose} title="Close inspector" aria-label="Close inspector" onClick={() => select(null)}>
          <X size={15} />
        </button>
      </div>

      {/* Tabs (D11): a real tablist that scrolls; the tools (⋯) are pinned outside it so they are never clipped. */}
      <div className={insp.tabRow} ref={optionsRef}>
        <div className={insp.tabList} role="tablist" aria-label="Inspector sections" aria-orientation="horizontal">
          {tabs.map((t, i) => {
            const selected = t.id === tab;
            // R16 H10: the one Versions tab counts versions on every card type.
            const count = t.id === 'layers' ? node.variants.length : 0;
            return (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[t.id] = el; }}
                type="button"
                role="tab"
                id={tabId(t.id)}
                aria-selected={selected}
                aria-controls={panelId(t.id)}
                tabIndex={selected ? 0 : -1}
                className={insp.tab}
                data-tab={t.id}
                title={t.hint}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
              >
                {t.label}
                {count > 0 && <span className={insp.tabBadge} aria-label={`, ${count}`}>{count}</span>}
              </button>
            );
          })}
        </div>
        <div className={insp.tabTools}>
        <button
          type="button"
          className={styles.layerIconBtn}
          title="Node options & corrections"
          aria-label="Node options"
          aria-haspopup="menu"
          aria-expanded={optionsOpen}
          data-node-options
          onClick={() => setOptionsOpen((v) => !v)}
        >
          <MoreHorizontal size={13} />
        </button>
        </div>

        {optionsOpen && (
          <div className={styles.optionsMenu} role="menu" aria-label="Node options">
            {variant && pictureNode && (
              <button type="button" role="menuitem" className={styles.optionsItem} onClick={() => { openEditor(node.id); setOptionsOpen(false); }}>
                <Maximize2 size={12} /> Open full layer editor
              </button>
            )}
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
            <div className={styles.optionsDivider} />
            {confirmDelete ? (
              <div className={insp.deleteConfirm} role="group" aria-label="Confirm delete node">
                <span>Delete “{node.title}”{node.variants.length ? ` and its ${node.variants.length} version${node.variants.length === 1 ? '' : 's'}` : ''}?</span>
                <small>Its wires are removed too. ⌘Z / Ctrl+Z brings it back.</small>
                <div className={insp.deleteActions}>
                  <button type="button" role="menuitem" className={insp.plainBtn} onClick={() => setConfirmDelete(false)}>Keep</button>
                  <button
                    type="button"
                    role="menuitem"
                    className={insp.dangerBtn}
                    data-confirm-delete-node
                    autoFocus
                    onClick={() => { setOptionsOpen(false); removeNode(node.id); }}
                  >
                    Delete node
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                role="menuitem"
                className={`${styles.optionsItem} ${styles.optionsItemDanger}`}
                data-delete-node
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={12} /> Delete node…
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'edit' && pictureNode && (
        <div className={styles.inspectorBody} {...panelProps('edit')}>
          {variant?.image && <InspectorPreview variant={variant} onOpen={() => openEditor(node.id)} />}
          <EditPanel key={node.id} node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'layers' && (
        <div className={styles.inspectorBody} {...panelProps('layers')}>
          {/* R18 N7: a card type's own head of the Versions tab (Resize: "Last saved … · Show in Explorer"). */}
          {VersionsHead && <VersionsHead node={node} />}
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
                      {v.image && <VersionThumb src={v.image} label={v.label} />}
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

          {/* R16 H10 / GN-8: what the old Info tab showed — the active version's facts + actions, right under the list. */}
          {variant && (
            <div className={styles.section} data-versions-section="this-version">
              <div className={styles.sectionTitle}>This version · v{variant.version ?? 1}</div>
              <VariantInfoBody node={node} variant={variant} />
            </div>
          )}

          {/* Picture overlay layers — visual nodes only (never shown on text-only nodes) */}
          {pictureNode && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Overlay layers</div>
              {variant ? (
                <>
                  {variant.image && (
                    <InspectorPreview variant={variant} onOpen={() => openEditor(node.id)}>
                      <LayerOverlay variant={variant} />
                    </InspectorPreview>
                  )}
                  <LayersPanelBody
                    node={node}
                    variant={variant}
                    selectedLayerId={selectedLayerId}
                    onSelectLayer={setSelectedLayerId}
                    onPaint={() => openEditor(node.id)}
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

          {/* D10: lineage both ways (wires + meta.from + parentVariantId), every row selects that node/version.
              R16 H10: shown ONCE (it used to be in both Layers and Info). */}
          <div className={styles.section} data-versions-section="linked">
            <div className={styles.sectionTitle}>
              <Link2 size={10} aria-hidden="true" /> Linked assets
            </div>
            <LinkedAssetsPanel node={node} />
          </div>

          {parentScripts.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>
                <FileText size={10} aria-hidden="true" /> Script @tags ({parentScripts.length})
              </div>
              <div className={styles.linkedAssetList}>
                {parentScripts.map((parent) => {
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
                        onClick={() => untagCard(node.id, parent.nodeId)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'params' && importNode && (
        <div className={styles.inspectorBody} {...panelProps('params')}>
          <ImportPanel node={node} />
        </div>
      )}

      {tab === 'params' && !importNode && hasOwnPanel(customPanel) && (
        <div className={styles.inspectorBody} data-node-panel={node.type} {...(customPanel?.replaceForm ? panelProps('params') : {})}>
          {/* R14 FIX (ADVOCATE-07): one panel instance per card — a field never carries its draft into another card. */}
          <customPanel.Panel key={node.id} node={node} apiKey={apiKey} />
        </div>
      )}

      {tab === 'params' && !importNode && !customPanel?.replaceForm && (
      <div className={styles.inspectorBody} {...panelProps('params')}>
        <div className={styles.nodeSubtitle} style={{ whiteSpace: 'normal' }}>
          {`${stage.title} · ${def.subtitle}`}
          {def.execution === 'banana-text'
            ? ' · powered by Gemini text'
            : def.execution === 'nb3'
              ? ' · runs on Nano Banana 3 with your Google key'
              : def.execution.startsWith('banana')
                ? ' · powered by your Google Nano Banana 2 key'
                : ''}
        </div>

        {def.execution === 'expand' && node.error && !isRunning && (
          <div className={`${expandStyles.summary} ${node.status === 'error' ? expandStyles.summaryError : ''}`} role="status">
            {node.error}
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
              aria-label="Apply a saved parameter template"
            >
              <option value="" disabled>Apply template…</option>
              {nodeTemplates.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          )}
          <input
            className={styles.input}
            placeholder="Save params as template…"
            aria-label="Template name"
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
            {open && section.params.map((param) => {
              const fid = fieldDomId(node.id, param.id);
              const lid = `${fid}-label`;
              const hid = param.help ? `${fid}-help` : undefined;
              return (
              <div key={param.id} className={styles.field}>
                {param.widget === 'placement' || param.widget === 'paths' ? (
                  <div role="group" aria-labelledby={lid} aria-describedby={hid}>
                    <div id={lid} className={styles.fieldLabel}>{param.label}</div>
                    {param.widget === 'placement'
                      ? <ExpandPlacementField node={node} value={node.params[param.id]} onChange={(v) => setParam(node.id, param.id, v)} />
                      : <ExpandSourcesField node={node} value={node.params[param.id]} placeholder={param.placeholder} onChange={(v) => setParam(node.id, param.id, v)} />}
                  </div>
                ) : param.widget === 'toggle' ? (
                  <div className={styles.toggleRow}>
                    <label id={lid} htmlFor={fid} className={styles.fieldLabel} style={{ marginBottom: 0 }}>{param.label}</label>
                    <FieldWidget
                      param={param}
                      id={fid}
                      labelId={lid}
                      describedBy={hid}
                      value={node.params[param.id]}
                      onChange={(v) => setParam(node.id, param.id, v)}
                    />
                  </div>
                ) : param.widget === 'multiselect' ? (
                  <>
                    <div id={lid} className={styles.fieldLabel}>{param.label}</div>
                    <FieldWidget param={param} labelId={lid} describedBy={hid} value={node.params[param.id]} onChange={(v) => setParam(node.id, param.id, v)} />
                  </>
                ) : (
                  <>
                    <label id={lid} htmlFor={fid} className={styles.fieldLabel}>{param.label}</label>
                    <FieldWidget
                      param={param}
                      id={fid}
                      labelId={lid}
                      describedBy={hid}
                      value={node.params[param.id]}
                      onChange={(v) => setParam(node.id, param.id, v)}
                      onImportFile={handleImportFile}
                    />
                  </>
                )}
                {param.help && <div id={hid} className={styles.fieldHelp}>{param.help}</div>}
              </div>
              );
            })}
          </div>
          );
        })}
      </div>
      )}

      {/* R18 N6: no Expand-and-save button — the toolbar runs, prices and stops Resize (stopRun → requestExpandStop); the
          Resize panel shows progress + its own Stop in its status line.
          R19 SPEND (P1 — one spender): the old Generate / Regenerate / Apply button is gone. A card that runs gets
          "Run this card" = the toolbar path (runThisCard: quote, Run-again confirm, approvedUsd); a free card that only
          writes a plan says "Plan only"; a Film (free, immediate) needs neither. */}
      {def.execution !== 'expand' && !importNode && !customPanel?.ownsRun && node.type !== 'film' && (
        isPlanOnly(node) ? (
          <div className={styles.fieldHelp} data-inspector-plan-only title={PLAN_ONLY_TITLE} style={{ fontSize: 12, padding: '8px 12px' }}>
            <b>{PLAN_ONLY}</b> — this card writes a plan for the cards after it; nothing is processed. Run selection in the toolbar writes it.
          </div>
        ) : cardRuns(node) ? <RunThisCardButton nodeId={node.id} apiKey={apiKey} /> : null
      )}
    </div>
  );
};
