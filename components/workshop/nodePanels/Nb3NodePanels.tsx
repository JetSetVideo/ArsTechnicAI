// Inspector panels for the Nano Banana 3 node types + Upscale — OWNER: W7 lane `nb3nodes` (D4).
//
// One panel for all six types + the W9 Edit family (replaces the generic form): wired source picture, the node's own
// fields (from the node def, so the def stays the source of truth), the Masked Edit mask (painted
// on the UPSTREAM picture, saved as a file on the node: params maskUrl / maskSize / maskFor).
//
// R19 KIT (P3, NODE-AUDIT fix 6) — the shared panel kit's order (./panelKit.tsx), every section folds (per card type):
//   1. What will be sent — OPEN: the sentence (the card face's words), the facts, the picture (+ mask) and the exact
//      words sent to Nano Banana 3 — all from the SAME plan the runner executes. No price (R17 L1: prices are the
//      toolbar Run / confirm).
//   2. Picture & mask — which picture of the source is used, the painted / wired mask, wired words.
//   3. Settings — mode chips, prompt starters, the def's fields.
//   4. Output — the last saved file and where results go (each run adds versions on this card).
//   5. Results — every version (kit ResultsList).
//   Run this card — R19 P1: the toolbar path (quote + Run-again confirm), the panel's only run control.
import React, { useEffect, useId, useMemo, useState } from 'react';
import { Brush, Download, Loader2, X } from 'lucide-react';
import type { AssetLayer, ParamDef, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { maskToCanvas, pictureSize, saveMaskCanvas } from '@/lib/nb3/client';
import {
  MASK_PARAMS, NB3_NODE_TYPES, maskStatus, perceiveMaps, planNb3Node, upscaleTarget,
} from '@/lib/nb3/nodeOps';
import { EDIT_PRESETS } from '@/lib/nb3/presets';
import * as editModes from '@/lib/nb3/editModes';
import { MODE_PARAMS, fieldLabel, fieldPlaceholder, fieldVisible, legacyColorGradePrompt, modeOf } from '@/lib/nb3/editModes';
import { pictureUse, pictureUseText } from '@/lib/pipeline/generatePlan';
import { lastSaved, versionRows } from '@/lib/pipeline/versionInfo';
import { PROJECT_PLACE } from '@/components/layout/explorerReveal';
import { activeVariantOf } from '../LayerSystem';
import { Nb3MaskPainter } from '../Nb3MaskPainter';
import wf from '../WorkshopFlow.module.css';
import styles from '../Nb3Panel.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';
import { OutputLine, PanelSection, ResultsList, RunThisCardButton, WhatWillBeMade, resultsSectionSummary, subscribePanelField, currentPanelField } from './panelKit';
import kit from './panelKit.module.css';

/** R19 KIT: the NB3 panel's sections, in order; `defaultOpen` = before the user folds one (remembered per card type). */
export const NB3_SECTIONS = [
  { key: 'sent', title: 'What will be sent', defaultOpen: true },
  { key: 'inputs', title: 'Picture & mask', defaultOpen: true },
  { key: 'settings', title: 'Settings', defaultOpen: true },
  { key: 'output', title: 'Output', defaultOpen: false },
  { key: 'results', title: 'Results', defaultOpen: false },
] as const;
export type Nb3SectionKey = typeof NB3_SECTIONS[number]['key'];
/** The section a card-face word / field request opens (pure): the picture + mask live in Inputs, the rest in Settings. */
export const nb3SectionOf = (field: string): Nb3SectionKey | undefined =>
  !field ? undefined : field === 'image' || field === 'mask' || field === 'picture' ? 'inputs' : field === 'results' ? 'results' : 'settings';

/**
 * The sentence + facts of the card face (lane FACE `editSentence` / `editFacts` in lib/nb3/editModes.ts), read
 * duck-typed so the panel works before and after FACE lands; falls back to the card's title.
 */
type SentenceApi = {
  editSentence?: (type: string, params: Record<string, unknown>, ctx: Record<string, unknown>) => unknown;
  editSentenceText?: (s: unknown) => string;
  editFacts?: (type: string, params: Record<string, unknown>, ctx: Record<string, unknown>) => string;
};
export function nb3Sentence(type: string, params: Record<string, unknown>, ctx: { wired: number; used?: number; masked: boolean; wiredText: boolean; wiredCharacter?: string }, title: string): { sentence: string; facts: string } {
  const api = editModes as unknown as SentenceApi;
  let sentence = '';
  let facts = '';
  try { sentence = api.editSentence && api.editSentenceText ? api.editSentenceText(api.editSentence(type, params, ctx)) : ''; } catch { sentence = ''; }
  try { facts = api.editFacts ? api.editFacts(type, params, ctx) : ''; } catch { facts = ''; }
  return { sentence: sentence || title, facts };
}

const NO_LAYERS: AssetLayer[] = [];

/**
 * W10: "Uses 1 of 4 pictures" — a W9 Edit node reads ONE picture; an Import of a folder carries more. Says so,
 * and how to run each (the source's "send all versions" makes the store run this node once per picture).
 */
export const PictureUseChip: React.FC<{ nodeId: string; port?: string; compact?: boolean }> = ({ nodeId, port = 'image', compact }) => {
  const text = usePipelineStore((st) => {
    const use = pictureUse(nodeId, st.nodes, st.edges, port);
    return use ? `${pictureUseText(use)}${use.batched || compact ? '' : ` from “${use.source}” — set it to send all its pictures to run each`}` : '';
  });
  const batched = text.startsWith('Runs');
  if (!text) return null;
  return <div className={batched ? styles.note : styles.warn} role="status" data-picture-use={batched ? 'batch' : 'one'}>{text}</div>;
};

/** Params hidden for the current values (e.g. "What to segment" only when Segmentation is picked). */
function visible(type: string, p: ParamDef, params: Record<string, unknown>): boolean {
  if (!fieldVisible(type, p.id, params)) return false;
  if (type === 'nb3-depth') {
    const maps = perceiveMaps(params);
    if (p.id === 'segmentWhat') return maps.includes('instances');
    if (p.id === 'prompt') return maps.some((m) => m !== 'instances');
  }
  return true;
}

/** W9: a node's mode / action as a row of radio chips (Edit · Fix flaws · Add · Remove …). */
const ModeChips: React.FC<{ type: string; p: ParamDef; params: Record<string, unknown>; onChange: (v: unknown) => void }> = ({ type, p, params, onChange }) => {
  const current = modeOf(type, params);
  return (
    <div className={wf.field} role="radiogroup" aria-label={p.label} data-edit-mode={current} data-nb3-param={p.id}>
      <span className={wf.fieldLabel}>{p.label}</span>
      <div className={styles.chipRow}>
        {(MODE_PARAMS[type]?.values ?? p.options ?? []).map((o) => {
          const on = o.value === current;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
              className={`${styles.chip} ${on ? styles.chipOn : ''}`} data-mode-value={o.value}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => {
                const list = MODE_PARAMS[type]?.values ?? [];
                const i = list.findIndex((x) => x.value === current);
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                if (!step || i < 0) return;
                e.preventDefault();
                const next = list[(i + step + list.length) % list.length];
                onChange(next.value);
                const row = e.currentTarget.parentElement;
                requestAnimationFrame(() => (row?.querySelector(`[data-mode-value="${next.value}"]`) as HTMLElement | null)?.focus());
              }}>{o.label}</button>
          );
        })}
      </div>
    </div>
  );
};

const Field: React.FC<{ p: ParamDef; value: unknown; onChange: (v: unknown) => void }> = ({ p, value, onChange }) => {
  const id = useId();
  const label = <label className={wf.fieldLabel} htmlFor={id}>{p.label}</label>;
  switch (p.widget) {
    case 'slider': {
      const n = Number(value ?? p.default ?? 0);
      return (
        <div className={wf.field}>{label}
          <input id={id} type="range" min={p.min ?? 0} max={p.max ?? 1} step={p.step ?? 0.1} value={Number.isFinite(n) ? n : 0}
            onChange={(e) => onChange(Number(e.target.value))} data-nb3-param={p.id} aria-valuetext={String(n)} />
          <small className={styles.note}>{Number.isFinite(n) ? n : ''}</small>
        </div>
      );
    }
    case 'color':
      return (
        <div className={wf.field}>{label}
          <input id={id} type="color" value={String(value ?? p.default ?? '#000000')} onChange={(e) => onChange(e.target.value)} data-nb3-param={p.id} />
        </div>
      );
    case 'textarea':
      return (
        <div className={wf.field}>{label}
          <textarea id={id} className={wf.textarea} value={String(value ?? '')} placeholder={p.placeholder} onChange={(e) => onChange(e.target.value)} data-nb3-param={p.id} />
        </div>
      );
    case 'select':
      return (
        <div className={wf.field}>{label}
          <select id={id} className={wf.selectInput} value={String(value ?? p.default ?? '')} onChange={(e) => onChange(e.target.value)} data-nb3-param={p.id}>
            {(p.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      );
    case 'toggle':
      return (
        <label className={styles.check} data-nb3-param={p.id}>
          <input type="checkbox" checked={value !== false} onChange={(e) => onChange(e.target.checked)} /> {p.label}
        </label>
      );
    case 'multiselect': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className={wf.field} role="group" aria-label={p.label} data-nb3-param={p.id}>
          <span className={wf.fieldLabel}>{p.label}</span>
          <div className={styles.chipRow}>
            {(p.options ?? []).map((o) => {
              const on = list.includes(o.value);
              return (
                <button key={o.value} type="button" aria-pressed={on} className={`${styles.chip} ${on ? styles.chipOn : ''}`}
                  onClick={() => onChange(on ? list.filter((v) => v !== o.value) : [...list, o.value])}>{o.label}</button>
              );
            })}
          </div>
        </div>
      );
    }
    default:
      return (
        <div className={wf.field}>{label}
          <input id={id} className={wf.input} value={String(value ?? '')} placeholder={p.placeholder} onChange={(e) => onChange(e.target.value)} data-nb3-param={p.id} />
          {p.help && <small className={styles.note}>{p.help}</small>}
        </div>
      );
  }
};

export const Nb3NodePanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const def = PIPELINE_NODE_DEFS[node.type];
  const edges = usePipelineStore((s) => s.edges);
  const nodes = usePipelineStore((s) => s.nodes);
  const setParam = usePipelineStore((s) => s.setParam);
  const params = node.params ?? {};
  const isRunning = node.status === 'running';

  const into = (port: string) => edges.filter((e) => e.to === node.id && e.toPort === port);
  const srcEdge = into('image')[0];
  const srcNode = srcEdge ? nodes.find((n) => n.id === srcEdge.from) : undefined;
  const srcVariant = srcNode ? activeVariantOf(srcNode) : undefined;
  const srcImage = srcVariant?.image;
  const wiredMask = into('mask').length > 0;
  const wiredText = (port: string) => into(port)
    .map((e) => { const n = nodes.find((x) => x.id === e.from); return n ? activeVariantOf(n)?.text ?? '' : ''; })
    .filter(Boolean).join('\n');
  const wiredPrompt = wiredText('prompt');
  const wiredPalette = node.type === 'color-grade' ? wiredText('palette') : '';
  const wiredCharacter = node.type === 'edit-character' ? editModes.wiredCharacterLabel(node.id, nodes, edges) : '';

  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let alive = true;
    setDims(null);
    const mw = srcVariant?.meta?.width; const mh = srcVariant?.meta?.height;
    if (typeof mw === 'number' && typeof mh === 'number' && mw > 0 && mh > 0) setDims({ w: mw, h: mh });
    else if (srcImage) pictureSize(srcImage).then((d) => { if (alive) setDims(d); }).catch(() => {});
    return () => { alive = false; };
  }, [srcImage, srcVariant?.meta?.width, srcVariant?.meta?.height]);

  const [painting, setPainting] = useState<false | { initial: HTMLCanvasElement | null }>(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const maskUrl = typeof params[MASK_PARAMS.url] === 'string' ? String(params[MASK_PARAMS.url]) : '';
  const mStatus = node.type === 'nb3-edit'
    ? maskStatus(params, srcVariant ? { variantId: srcVariant.id, width: dims?.w, height: dims?.h } : undefined)
    : 'none';
  const hasMask = wiredMask || mStatus === 'ok';
  const plan = useMemo(
    () => planNb3Node(node.type, params, {
      hasPicture: !!srcImage, hasMask, wiredPrompt, width: dims?.w, height: dims?.h,
      ...(node.type === 'color-grade' ? { legacyPrompt: legacyColorGradePrompt(params, wiredPalette ? { palette: wiredPalette } : {}) } : {}),
      ...(wiredCharacter ? { wiredCharacter } : {}),
    }),
    [node.type, params, srcImage, hasMask, wiredPrompt, dims?.w, dims?.h, wiredPalette, wiredCharacter],
  );
  const staleBlock = node.type === 'nb3-edit' && params.onlyMasked !== false && !wiredMask && mStatus === 'stale';

  if (!def) return null;
  const set = (k: string, v: unknown) => setParam(node.id, k, v);
  const clearMask = () => { set(MASK_PARAMS.url, undefined); set(MASK_PARAMS.size, undefined); set(MASK_PARAMS.for, undefined); };

  const openPainter = async () => {
    setLocalError(null);
    let initial: HTMLCanvasElement | null = null;
    if (maskUrl && mStatus === 'ok') initial = await maskToCanvas(maskUrl).catch(() => null);
    setPainting({ initial });
  };
  const onMaskDone = async (c: HTMLCanvasElement | null) => {
    setPainting(false);
    if (!c || !srcVariant || !srcImage) return;
    setBusy(true);
    try {
      const saved = await saveMaskCanvas(c);
      if (!saved) { clearMask(); return; }
      const d = dims ?? await pictureSize(srcImage).catch(() => ({ w: saved.width, h: saved.height }));
      set(MASK_PARAMS.url, saved.url);
      set(MASK_PARAMS.size, `${d.w}x${d.h}`);
      set(MASK_PARAMS.for, srcVariant.id);
      if (params.onlyMasked === false) set('onlyMasked', true);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const valueOf = (p: ParamDef) => (node.type === 'upscale' && p.id === 'target' ? upscaleTarget(params) : params[p.id] ?? p.default);
  const fields = def.params.filter((p) => visible(node.type, p, params));
  const modeParams = fields.filter((p) => p.section === 'Mode');
  const main = fields.filter((p) => p.section !== 'Render' && p.section !== 'Brand' && p.section !== 'Mode')
    .map((p) => ({ ...p, label: fieldLabel(node.type, p.id, params, p.label), placeholder: fieldPlaceholder(node.type, p.id, params, p.placeholder) }));
  const mode = modeOf(node.type, params);
  const brand = fields.filter((p) => p.section === 'Brand');
  const render = fields.filter((p) => p.section === 'Render');
  const outputs = plan.ok ? plan.calls.reduce((s, c) => s + c.outputs, 0) : 0;
  const activeSvg = activeVariantOf(node)?.meta?.svg;

  const rows = versionRows(node);
  const last = lastSaved(rows);
  const use = pictureUse(node.id, nodes, edges, 'image');
  const words = nb3Sentence(node.type, params, {
    wired: use?.wired ?? (srcImage ? 1 : 0), used: use?.used ?? (srcImage ? 1 : 0),
    masked: wiredMask, wiredText: !!wiredPrompt, ...(wiredCharacter ? { wiredCharacter } : {}),
  }, def.title);
  const sentPrompts = plan.ok
    ? plan.calls.map((c) => (c.op as { prompt?: string }).prompt ?? '').filter((x) => x.trim())
    : [];
  const calls = plan.ok ? plan.calls.length : 0;
  // Panel-only blocks; everything the toolbar quote knows (no key, no picture, price, Run again) is SPEND's button line 2.
  const why = staleBlock ? 'The mask is for a different picture — repaint it or clear it first'
    : busy ? 'Saving the mask…' : undefined;
  const reveal = { nodeId: node.id, subscribe: subscribePanelField, current: currentPanelField, sectionOf: nb3SectionOf };
  const section = (key: Nb3SectionKey) => {
    const d = NB3_SECTIONS.find((x) => x.key === key)!;
    return { type: node.type, k: key, title: d.title, defaultOpen: d.defaultOpen, typeWord: def.title, reveal, attrs: { root: { 'data-nb3-section': key } } };
  };
  const modeLabel = mode ? (MODE_PARAMS[node.type]?.values ?? []).find((v) => v.value === mode)?.label : undefined;

  return (
    <div className={`${styles.nodePanel} ${kit.panel}`} data-nb3-node={node.type} data-edit-node={node.type} {...(mode ? { 'data-mode': mode } : {})}>
      {isRunning && <div className={styles.note} role="status" data-nb3-status="running"><Loader2 size={12} className={wf.spin} aria-hidden /> Nano Banana 3 is working… (Stop is on the toolbar)</div>}
      {node.status === 'error' && node.error && !isRunning && <div className={wf.errorText} role="alert" data-nb3-error>{node.error}</div>}

      {/* 1. What will be sent — the words, the picture and the mask, before anything is spent. */}
      <PanelSection {...section('sent')} count={calls > 1 ? `${calls} calls` : undefined}>
        <WhatWillBeMade hook="nb3" sentence={words.sentence} tail={<>with <b>Nano Banana 3</b></>}
          facts={plan.ok
            ? [{ key: 'facts', node: words.facts || `${calls} call${calls === 1 ? '' : 's'} · ${outputs} picture${outputs === 1 ? '' : 's'}` }]
            : []}>
          {!plan.ok && <div className={styles.note} role="status" data-nb3-plan-error>{plan.error}</div>}
          <div className={styles.nodeSource} data-nb3-source>
            <div className={styles.nodeThumb}>
              {srcImage ? <img src={srcImage} alt={`Source: ${srcNode?.title ?? ''}`} /> : null}
              {srcImage && node.type === 'nb3-edit' && maskUrl && mStatus === 'ok' && <img className={styles.maskOverlay} src={maskUrl} alt="" />}
            </div>
            <div className={styles.nodeFrom}>
              {srcImage
                ? <><span>from: <b>{srcNode?.title}</b></span><small>{srcVariant?.label}{dims ? ` · ${dims.w}×${dims.h}` : ''}</small></>
                : <span>{node.type === 'nb3-svg' && params.usePicture === false ? 'No picture needed: the SVG is drawn from the prompt.' : 'Wire a picture into the Image input (drag from any picture output).'}</span>}
            </div>
          </div>
          {sentPrompts.map((text, i) => (
            <div key={i} data-edit-prompt>
              <div className={kit.sentLabel}>Prompt sent to Banana 3{sentPrompts.length > 1 ? ` · call ${i + 1} of ${sentPrompts.length}` : ''}</div>
              <pre className={kit.sent} data-nb3-sent-prompt>{text}</pre>
            </div>
          ))}
        </WhatWillBeMade>
      </PanelSection>

      {/* 2. Picture & mask */}
      <PanelSection {...section('inputs')} summary={srcImage ? `${srcNode?.title ?? 'picture'}${node.type === 'nb3-edit' ? ` · mask ${wiredMask ? 'wired' : mStatus === 'ok' ? 'painted' : mStatus === 'stale' ? 'for another picture' : 'none'}` : ''}` : 'no picture wired'}>
        {srcImage
          ? <small className={styles.note} data-nb3-input-line>Picture: <b>{srcNode?.title}</b>{srcVariant?.label ? ` · ${srcVariant.label}` : ''}{dims ? ` · ${dims.w} × ${dims.h}` : ''} (wired into Image)</small>
          : <small className={styles.note} data-nb3-input-line>{node.type === 'nb3-svg' && params.usePicture === false ? 'No picture needed.' : 'No picture yet: drag a picture output onto the Image input.'}</small>}
        <PictureUseChip nodeId={node.id} />
        {node.type === 'nb3-edit' && (
          <div className={wf.field} data-nb3-mask={mStatus}>
            <span className={wf.fieldLabel}>Mask</span>
            <div className={styles.maskRow}>
              <button type="button" className={styles.chip} aria-disabled={!srcImage || busy || undefined} onClick={() => { if (srcImage && !busy) void openPainter(); }} data-nb3-paint
                title={!srcImage ? 'Wire a picture first' : undefined}>
                {busy ? <Loader2 size={12} className={wf.spin} /> : <Brush size={12} />} {maskUrl && mStatus === 'ok' ? 'Edit mask' : 'Paint mask'}
              </button>
              {maskUrl && (
                <button type="button" className={styles.chip} onClick={clearMask} title="Forget the painted mask" aria-label="Clear the painted mask" data-nb3-clear-mask>
                  <X size={12} /> Clear
                </button>
              )}
            </div>
            {staleBlock
              ? <div className={styles.warn} role="status">Mask is for a different picture — repaint it or clear it. Run this card waits so nothing is spent on a wrong mask.</div>
              : <small className={styles.note}>
                  {wiredMask ? 'Using the wired Mask input (it wins over a painted mask). '
                    : mStatus === 'ok' ? 'Painted mask saved on this node — unpainted pixels stay exactly as they are. '
                    : 'No mask: paint one, or the prompt alone decides what changes. '}
                </small>}
          </div>
        )}
        {wiredPrompt && <small className={styles.note} data-nb3-wired-text>Wired text is added to the prompt.</small>}
        {wiredCharacter && <small className={styles.note} data-nb3-wired-character>Replace with <b>{wiredCharacter}</b>. The character references are sent with each picture. Clothes, expression and pose below are optional.</small>}
      </PanelSection>

      {/* 3. Settings */}
      <PanelSection {...section('settings')} summary={modeLabel}>
        {modeParams.map((p) => <ModeChips key={p.id} type={node.type} p={p} params={params} onChange={(v) => set(p.id, v)} />)}

        {node.type === 'nb3-edit' && mode === 'edit' && (
          <div className={styles.presets} aria-label="Prompt starters">
            {EDIT_PRESETS.map((p) => (
              <button key={p.label} type="button" className={styles.chip} onClick={() => set('prompt', p.text)}>{p.label}</button>
            ))}
          </div>
        )}

        {main.map((p) => <Field key={p.id} p={p} value={valueOf(p)} onChange={(v) => set(p.id, v)} />)}
        {brand.length > 0 && <div>{brand.map((p) => <Field key={p.id} p={p} value={valueOf(p)} onChange={(v) => set(p.id, v)} />)}</div>}
        {render.length > 0 && (
          <div className={styles.optionsRow}>
            {render.map((p) => <Field key={p.id} p={p} value={valueOf(p)} onChange={(v) => set(p.id, v)} />)}
          </div>
        )}
        {node.type === 'upscale' && upscaleTarget(params) === '8K' && <small className={styles.note}>8K needs a 2K-or-larger picture: upscale to 2K first if this one is smaller.</small>}
        {node.type === 'upscale' && params.target === undefined && params.factor !== undefined && (
          <small className={styles.note}>Saved before Banana 3: the old ×{String(params.factor)} factor now means {upscaleTarget(params)}.</small>
        )}
        {node.type === 'nb3-edit' && hasMask && params.onlyMasked !== false && (params.size === '4K' || params.size === '8K') && (
          <small className={styles.note}>Masked edits run at 2K (the API&apos;s limit for hard masks).</small>
        )}
      </PanelSection>

      {/* 4. Output — results are versions of this card; files are named by the app (nb3-…) in the project folder. */}
      <PanelSection {...section('output')} summary={last ? `${PROJECT_PLACE} · last ${last.name}` : `${PROJECT_PLACE} · no file yet`}>
        <OutputLine hook="nb3" last={last} where={PROJECT_PLACE}
          nextText={<>{last ? 'each' : 'Each'} run adds {outputs > 1 ? `${outputs} pictures` : 'a picture'} as new versions on this card</>} />
        {typeof activeSvg === 'string' && (
          <a className={styles.chip} href={activeSvg} download target="_blank" rel="noreferrer"><Download size={12} /> Download layered SVG</a>
        )}
      </PanelSection>

      {/* 5. Results */}
      <PanelSection {...section('results')} count={rows.length ? String(rows.length) : undefined} summary={resultsSectionSummary(rows)}>
        <ResultsList node={node} hook="nb3" />
      </PanelSection>

      {/* R19 P1: the toolbar path — price + confirm come from the toolbar, never a second spender here. */}
      <RunThisCardButton nodeId={node.id} apiKey={apiKey} why={why} running={isRunning} attrs={{ 'data-nb3-run': true }} />
      {localError && <div className={wf.errorText}>{localError}</div>}

      {painting && srcImage && (
        <Nb3MaskPainter
          src={srcImage}
          layers={NO_LAYERS}
          initial={painting.initial}
          onClose={() => setPainting(false)}
          onDone={(c) => void onMaskDone(c)}
        />
      )}
    </div>
  );
};

for (const type of NB3_NODE_TYPES) registerNodePanel(type, { Panel: Nb3NodePanel, replaceForm: true, ownsRun: true });
