import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Wand2, Layers, Scissors, Maximize, PenTool, Eye, Play, Loader2, ChevronLeft, Brush, X, Plus, Download, GitBranchPlus,
  type LucideIcon,
} from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { buildBaseAndMask, pictureSize, type Nb3Request } from '@/lib/nb3/client';
import { closestAspectRatio, type Nb3Background, type Nb3Kind, type Nb3Size, type Nb3Thinking, type PerceiveMode } from '@/lib/nb3/ops';
import { formatUsd, formatTokens } from '@/lib/usage/pricing';
import { estimateUsd } from '@/lib/nb3/estimate';
import { EDIT_PRESETS } from '@/lib/nb3/presets';
import { activeVariantOf } from './LayerSystem';
import { Nb3MaskPainter } from './Nb3MaskPainter';
import { nb3NodeParams } from './edit/editTools';
import { spawnEditNode } from './edit/makeNode';
import wf from './WorkshopFlow.module.css';
import styles from './Nb3Panel.module.css';

const TOOLS: { id: Nb3Kind; label: string; hint: string; Icon: LucideIcon }[] = [
  { id: 'edit', label: 'Edit a part', hint: 'Paint a mask or just describe it — the rest stays identical', Icon: Wand2 },
  { id: 'layers', label: 'Split layers', hint: 'Background + 2–5 movable transparent layers', Icon: Layers },
  { id: 'cutout', label: 'Cut out', hint: 'Isolate objects on transparent PNGs', Icon: Scissors },
  { id: 'upscale', label: 'Upscale', hint: 'Direct upsampling to 2K, 4K or 8K', Icon: Maximize },
  { id: 'svg', label: 'Layered SVG', hint: 'Editable vector file with live text', Icon: PenTool },
  { id: 'perceive', label: 'Depth & maps', hint: 'Metric depth, surface normals, segmentation', Icon: Eye },
];

const SIZES: Nb3Size[] = ['1K', '2K', '4K', '8K'];

/** "Make a node" (W7 D4): the node type that runs the same tool on a wire. */
const NODE_TYPE_OF: Record<Nb3Kind, string> = {
  edit: 'nb3-edit', layers: 'nb3-layers', cutout: 'nb3-cutout', upscale: 'upscale', svg: 'nb3-svg', perceive: 'nb3-depth',
};

export interface Nb3PanelProps {
  node: PipelineNode;
  apiKey: string;
  /** W9 Edit tab: open straight on this tool (no tool grid, no own back/header). */
  fixedTool?: Nb3Kind;
  /** Pre-filled form values (e.g. "No background" = edit + transparent). */
  preset?: { prompt?: string; background?: Nb3Background; label?: string };
  /** "Make a node" adds this type with these extra params (mode param) instead of the tool's default node. */
  makeNodeAs?: { type: string; params?: Record<string, unknown> };
}

/** Nano Banana 3 tools on the active picture (inspector Edit tab; standalone grid when no `fixedTool`). */
export const Nb3Panel: React.FC<Nb3PanelProps> = ({ node, apiKey, fixedTool, preset, makeNodeAs }) => {
  const nb3Run = usePipelineStore((s) => s.nb3Run);
  const variant = activeVariantOf(node);
  const isRunning = node.status === 'running';
  const [tool, setTool] = useState<Nb3Kind | null>(fixedTool ?? null);
  const embedded = !!fixedTool;

  const [prompt, setPrompt] = useState(preset?.prompt ?? '');
  const [size, setSize] = useState<Nb3Size>('2K');
  const [thinking, setThinking] = useState<Nb3Thinking>('medium');
  const [background, setBackground] = useState<Nb3Background>(preset?.background ?? 'auto');
  const [useMask, setUseMask] = useState(true);
  const [painting, setPainting] = useState(false);
  const [layerCount, setLayerCount] = useState(4);
  const [targets, setTargets] = useState('');
  const [placement, setPlacement] = useState<'in-place' | 'centered'>('in-place');
  const [perceive, setPerceive] = useState<PerceiveMode>('depth');
  const [svgFromPicture, setSvgFromPicture] = useState(true);
  const [colors, setColors] = useState<string[]>([]);
  const [colorDraft, setColorDraft] = useState('#ff6b00');
  const [fontStyle, setFontStyle] = useState('');
  const [ratio, setRatio] = useState<string | undefined>();
  const [last, setLast] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const [maskVersion, setMaskVersion] = useState(0);

  // The mask belongs to one picture: drop it when the active version changes.
  useEffect(() => { maskRef.current = null; setMaskVersion((v) => v + 1); setRatio(undefined); }, [variant?.id]);
  useEffect(() => {
    let alive = true;
    if (variant?.image) pictureSize(variant.image).then(({ w, h }) => { if (alive) setRatio(closestAspectRatio(w, h)); }).catch(() => {});
    return () => { alive = false; };
  }, [variant?.image]);

  const maskLayers = useMemo(() => (variant?.layers ?? []).filter((l) => l.kind === 'mask' && l.visible !== false), [variant?.layers]);
  const hasMask = !!maskRef.current || maskLayers.length > 0;

  if (!variant?.image) {
    return (
      <div className={wf.layerEmptyHint}>
        Nano Banana 3 edits a picture already on this node. Run Generate (or import a picture) first, then
        edit only the part you paint, split it into movable layers, cut objects out, upscale to 8K or turn it into a layered SVG.
      </div>
    );
  }

  if (!tool) {
    return (
      <div>
        <div className={wf.retouchGrid}>
          {TOOLS.map(({ id, label, hint, Icon }) => (
            <button key={id} className={wf.retouchChip} title={hint} onClick={() => { setTool(id); setLocalError(null); }} data-nb3-tool={id}>
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <p className={styles.note}>
          Runs on <b>gemini-nano-banana-3</b> with your Google key. Every result stacks as a new version; spend shows on the home page.
        </p>
        {last && <p className={styles.lastRun}>{last}</p>}
        {typeof variant.meta?.svg === 'string' && (
          <a className={styles.chip} href={String(variant.meta.svg)} download target="_blank" rel="noreferrer"><Download size={12} /> Download layered SVG</a>
        )}
      </div>
    );
  }

  const outputs = tool === 'layers' ? layerCount : tool === 'cutout' ? Math.max(1, targets.split('\n').filter((t) => t.trim()).length) : 1;
  const tierSize: Nb3Size = tool === 'edit' && useMask && hasMask && size !== '1K' ? '2K' : size;
  const masking = tool === 'edit' && useMask && hasMask;
  const estimate = estimateUsd(tool, tierSize, outputs, thinking, masking);
  const targetList = targets.split('\n').map((t) => t.trim()).filter(Boolean);
  const needsPrompt = tool === 'edit' || tool === 'svg';
  const blocked = isRunning || !apiKey || (needsPrompt && !prompt.trim()) || (tool === 'cutout' && targetList.length === 0);
  const meta = TOOLS.find((t) => t.id === tool)!;
  const runLabel = preset?.label ?? meta.label;
  const fid = (k: string) => `nb3-${node.id}-${tool}-${k}`.replace(/[^A-Za-z0-9_-]/g, '_');

  const run = async () => {
    setLocalError(null);
    const op: Nb3Request = { kind: tool, size: tierSize };
    if (tool !== 'upscale') op.thinking = thinking;
    if (prompt.trim() && tool !== 'upscale') op.prompt = prompt.trim();
    if (colors.length && (tool === 'edit' || tool === 'svg')) op.brandColors = colors;
    if (fontStyle.trim() && (tool === 'edit' || tool === 'svg')) op.fontStyle = fontStyle.trim();
    if (ratio && tool !== 'upscale') op.aspectRatio = ratio;
    let masked: { base: string; mask: string } | undefined;
    switch (tool) {
      case 'edit':
        op.background = background;
        if (useMask && hasMask) {
          const built = await buildBaseAndMask(variant.image!, maskRef.current, variant.layers ?? []).catch((e) => {
            setLocalError(e instanceof Error ? e.message : String(e));
            return null;
          });
          if (!built) {
            setLocalError((prev) => prev ?? 'The mask is empty — paint the area to change, or untick "Only the painted area".');
            return;
          }
          masked = { base: built.base, mask: built.mask };
        }
        break;
      case 'layers':
        op.layerCount = layerCount;
        if (targetList.length) op.targets = targetList.slice(0, layerCount - 1);
        break;
      case 'cutout':
        op.targets = targetList.slice(0, 8);
        op.placement = placement;
        break;
      case 'perceive':
        op.perceive = perceive;
        break;
      case 'svg':
        if (!svgFromPicture) delete op.aspectRatio;
        break;
      default:
        break;
    }
    const result = await nb3Run(node.id, variant.id, op, apiKey, tool === 'svg' && !svgFromPicture ? { noImage: true } : masked);
    if (result) {
      const t = result.tokens;
      setLast(`${runLabel}: ${result.images.length || 1} result${result.images.length > 1 ? 's' : ''} · `
        + `${formatTokens(t.input)} in / ${formatTokens(t.outputImage + t.outputText + t.thoughts)} out · ${formatUsd(result.cost)}`
        + `${result.estimated ? ' (estimated)' : ''}`);
      if (!embedded) setTool(null);
    }
  };

  /** Spawn the matching NB3 node wired to this one, carrying the current form values (one engine, two doors). */
  const makeNode = async () => {
    setLocalError(null);
    const type = makeNodeAs?.type ?? NODE_TYPE_OF[tool];
    const values = {
      ...(makeNodeAs?.params ?? {}),
      ...nb3NodeParams({ tool, prompt, size, thinking, background, useMask, layerCount, targets, placement, perceive, svgFromPicture, colors, fontStyle }),
    };
    const made = await spawnEditNode(node, type, values, tool === 'edit' ? { mask: maskRef.current, picture: variant.image, variantId: variant.id } : {});
    if ('error' in made) setLocalError(made.error);
  };

  const addColor = () => {
    const c = colorDraft.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(c) && !colors.includes(c.toLowerCase()) && colors.length < 8) setColors([...colors, c.toLowerCase()]);
  };

  return (
    <div className={wf.retouchForm} data-nb3-form={tool}>
      {!embedded && (
        <>
          <button className={wf.retouchBack} onClick={() => setTool(null)}>
            <ChevronLeft size={12} /> All Banana 3 tools
          </button>
          <div className={wf.retouchHeader}>
            <meta.Icon size={14} />
            <b>{meta.label}</b>
            <small>{meta.hint}</small>
          </div>
        </>
      )}

      {tool === 'edit' && (
        <>
          {!preset?.prompt && <div className={styles.presets}>
            {EDIT_PRESETS.map((p) => (
              <button key={p.label} type="button" className={styles.chip} onClick={() => setPrompt(p.text)}>{p.label}</button>
            ))}
          </div>}
          <div className={styles.maskRow}>
            <label className={styles.check}>
              <input type="checkbox" checked={useMask} onChange={(e) => setUseMask(e.target.checked)} />
              Only the painted area
            </label>
            <button type="button" className={styles.chip} onClick={() => setPainting(true)} data-nb3-paint>
              <Brush size={12} /> {maskRef.current ? 'Edit mask' : 'Paint mask'}
            </button>
            {maskRef.current && (
              <button type="button" className={styles.chip} title="Forget the painted mask" aria-label="Forget the painted mask" onClick={() => { maskRef.current = null; setMaskVersion((v) => v + 1); }}>
                <X size={12} />
              </button>
            )}
          </div>
          <small className={styles.note} data-mask-version={maskVersion}>
            {useMask
              ? hasMask
                ? `Mask: ${maskRef.current ? 'painted' : ''}${maskRef.current && maskLayers.length ? ' + ' : ''}${maskLayers.length ? `${maskLayers.length} mask layer${maskLayers.length > 1 ? 's' : ''}` : ''} — unmasked pixels are preserved exactly.`
                : 'No mask yet: paint one, or the prompt alone decides what changes.'
              : 'Whole picture: the prompt decides what changes.'}
          </small>
        </>
      )}

      {(tool === 'edit' || tool === 'svg') && (
        <div className={wf.field}>
          <label htmlFor={fid('prompt')} className={wf.fieldLabel}>{tool === 'svg' ? 'Describe the SVG' : 'What should change'}</label>
          <textarea id={fid('prompt')} className={wf.textarea} value={prompt} onChange={(e) => setPrompt(e.target.value)} data-nb3-prompt
            placeholder={tool === 'svg' ? 'A minimalist poster of this scene, bold title "ARS TECHNICA"…' : 'Replace the mug with a matte terracotta one…'} />
        </div>
      )}

      {tool === 'svg' && (
        <label className={styles.check}>
          <input type="checkbox" checked={svgFromPicture} onChange={(e) => setSvgFromPicture(e.target.checked)} />
          Use this picture as the reference
        </label>
      )}

      {tool === 'layers' && (
        <>
          <div className={wf.field}>
            <div id={fid('count')} className={wf.fieldLabel}>Layers (background + {layerCount - 1} foreground)</div>
            <div className={styles.segment} role="group" aria-labelledby={fid('count')}>
              {[3, 4, 5, 6].map((n) => (
                <button key={n} type="button" aria-pressed={layerCount === n} className={`${styles.chip} ${layerCount === n ? styles.chipOn : ''}`} onClick={() => setLayerCount(n)}>{n}</button>
              ))}
            </div>
          </div>
          <div className={wf.field}>
            <label htmlFor={fid('names')} className={wf.fieldLabel}>Name each foreground layer (one per line, optional — gives cleaner splits)</label>
            <textarea id={fid('names')} className={wf.textarea} value={targets} onChange={(e) => setTargets(e.target.value)} placeholder={'the red torii gate\nthe cat and the lantern\nthe title lettering'} />
          </div>
        </>
      )}

      {tool === 'cutout' && (
        <>
          <div className={wf.field}>
            <label htmlFor={fid('objects')} className={wf.fieldLabel}>Objects to cut out (one per line)</label>
            <textarea id={fid('objects')} className={wf.textarea} value={targets} onChange={(e) => setTargets(e.target.value)} placeholder={'the red espresso machine\nthe potted plant'} data-nb3-targets />
          </div>
          <div className={wf.field}>
            <label htmlFor={fid('placement')} className={wf.fieldLabel}>Placement</label>
            <select id={fid('placement')} className={wf.selectInput} value={placement} onChange={(e) => setPlacement(e.target.value as 'in-place' | 'centered')}>
              <option value="in-place">Keep original position (re-composite)</option>
              <option value="centered">Centred sticker / catalogue cut-out</option>
            </select>
          </div>
        </>
      )}

      {tool === 'perceive' && (
        <>
          <div className={wf.field}>
            <label htmlFor={fid('map')} className={wf.fieldLabel}>Map</label>
            <select id={fid('map')} className={wf.selectInput} value={perceive} onChange={(e) => setPerceive(e.target.value as PerceiveMode)}>
              <option value="depth">Metric depth (rainbow, black = 0 m)</option>
              <option value="normals">3D surface normals</option>
              <option value="instances">Instance segmentation</option>
            </select>
          </div>
          <div className={wf.field}>
            <label htmlFor={fid('guide')} className={wf.fieldLabel}>{perceive === 'instances' ? 'What to segment' : 'Extra guidance (optional)'}</label>
            <input id={fid('guide')} className={wf.input} value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder={perceive === 'instances' ? 'each person and each car' : 'treat the window glass as opaque'} />
          </div>
        </>
      )}

      {(tool === 'edit' || tool === 'svg') && (
        <div className={wf.field}>
          <div className={wf.fieldLabel}>Brand colours (hex) and font style</div>
          <div className={styles.colors}>
            {colors.map((c) => (
              <button key={c} className={styles.swatch} style={{ background: c }} title={`${c} — click to remove`} aria-label={`Remove colour ${c}`} onClick={() => setColors(colors.filter((x) => x !== c))} />
            ))}
            <input type="color" value={colorDraft} onChange={(e) => setColorDraft(e.target.value)} aria-label="Pick a brand colour" className={styles.colorPick} />
            <input className={`${wf.input} ${styles.hexInput}`} value={colorDraft} onChange={(e) => setColorDraft(e.target.value)} aria-label="Hex code" />
            <button type="button" className={styles.chip} onClick={addColor} title="Add colour" aria-label="Add colour"><Plus size={12} /></button>
          </div>
          <input className={wf.input} value={fontStyle} onChange={(e) => setFontStyle(e.target.value)} aria-label="Font style" placeholder="Font style: geometric sans, bold, all caps…" />
        </div>
      )}

      <div className={styles.optionsRow}>
        <label>
          {tool === 'upscale' ? 'Target' : 'Size'}
          <select className={wf.selectInput} value={size} onChange={(e) => setSize(e.target.value as Nb3Size)}>
            {SIZES.filter((s) => tool !== 'upscale' || s !== '1K').map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {tool !== 'upscale' && (
          <label>
            Thinking
            <select className={wf.selectInput} value={thinking} onChange={(e) => setThinking(e.target.value as Nb3Thinking)}>
              <option value="minimal">Minimal (fast)</option>
              <option value="medium">Medium</option>
              <option value="high">High (precise)</option>
            </select>
          </label>
        )}
        {tool === 'edit' && (
          <label>
            Background
            <select className={wf.selectInput} value={background} onChange={(e) => setBackground(e.target.value as Nb3Background)}>
              <option value="auto">Auto</option>
              <option value="transparent">Transparent</option>
              <option value="opaque">Opaque</option>
            </select>
          </label>
        )}
      </div>
      {tool === 'upscale' && size === '8K' && <small className={styles.note}>8K needs a 2K-or-larger picture: upscale to 2K first if this one is smaller.</small>}
      {tool === 'edit' && useMask && hasMask && size !== '2K' && size !== '1K' && <small className={styles.note}>Masked edits run at 2K (the API&apos;s limit for hard masks).</small>}

      <div className={styles.estimate}>
        Estimate ≈ <b>{formatUsd(estimate)}</b> · {outputs} × {masking && tierSize === '1K' ? '2K' : tierSize} image{outputs > 1 ? 's' : ''}{tool !== 'upscale' ? ` + ${thinking} thinking` : ''}
      </div>

      <button
        className={wf.flattenBtn}
        disabled={blocked}
        data-nb3-run
        title={apiKey ? 'Run on Nano Banana 3 — the result stacks as a new version' : 'Add your Google API key in Settings first'}
        onClick={() => void run()}
      >
        {isRunning ? <Loader2 size={12} className={wf.spin} /> : <Play size={12} />}
        {isRunning ? 'Nano Banana 3 is working… (layer splits can take minutes)' : `Run ${runLabel}${apiKey ? '' : ' (needs API key)'}`}
      </button>
      <button type="button" className={styles.chip} onClick={() => void makeNode()} data-nb3-make-node data-make-node
        title="Add the matching node wired after this one, with these settings (and the painted mask) — it runs again on every new upstream picture">
        <GitBranchPlus size={12} aria-hidden /> Make a node
      </button>
      {embedded && last && <p className={styles.lastRun} role="status" data-nb3-last>{last}</p>}
      {localError && <div className={wf.errorText} role="alert">{localError}</div>}
      {node.status === 'error' && node.error && <div className={wf.errorText}>{node.error}</div>}
      {typeof variant.meta?.svg === 'string' && (
        <a className={styles.chip} href={String(variant.meta.svg)} download target="_blank" rel="noreferrer"><Download size={12} /> Download layered SVG</a>
      )}

      {painting && (
        <Nb3MaskPainter
          src={variant.image}
          layers={variant.layers ?? []}
          initial={maskRef.current}
          onClose={() => setPainting(false)}
          onDone={(c) => { maskRef.current = c; setMaskVersion((v) => v + 1); setPainting(false); setUseMask(true); }}
        />
      )}
    </div>
  );
};
