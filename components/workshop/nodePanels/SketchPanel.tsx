// Sketch node panel ('sketch') — W10 lane `authoring`. Replaces the generic form.
// Shows the saved sketch (transparent strokes, or over the picture), the stroke ROLE (guide = pose/layout the
// generator follows, never draws · ink = keep the lines), the canvas shape (locked to the underlay or a ratio)
// and the underlay opacity; "Start drawing" / "Edit sketch" opens the SketchEditor (Drawing Studio engine).
// Saved as picture FILES (contract §Sketch): `image` = strokes, `meta.ports.composite` = strokes over the picture.
import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { PenLine, RotateCcw } from 'lucide-react';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { portPicture } from '@/lib/pipeline/nodePorts';
import { SKETCH_HELP, sketchCanvasSize } from '@/lib/pipeline/nodes/sketch';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';

const SketchEditor = dynamic(() => import('./SketchEditor'), { ssr: false });

export interface SketchSaved {
  strokes: string;
  composite: string;
  docId: string;
  width: number;
  height: number;
}

/** Upload one picture to the project's library (/api/import/picture → /generated/imp-….webp). */
export async function uploadSketchFile(blob: Blob, name: string, projectId?: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  const resp = await fetchImpl('/api/import/picture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'x-ars-name': encodeURIComponent(name), ...(projectId ? { 'x-ars-project': projectId } : {}) },
    body: blob,
  });
  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !data.url) throw new Error(data.error || `Saving the sketch failed (${resp.status})`);
  return data.url;
}

/**
 * Write the saved sketch on the node: ONE working version updated in place (`image` = strokes file,
 * `meta.ports.composite` = composite file, `meta.drawDocId`, `meta.role`). Exported for tests.
 */
export function writeSketchVersion(nodeId: string, saved: SketchSaved, extra: { role: string; underlay?: string | null; from?: { nodeId: string; variantId: string } | null }): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const meta = {
    ports: { composite: saved.composite }, drawDocId: saved.docId, role: extra.role,
    width: saved.width, height: saved.height, sketch: true,
    ...(extra.underlay ? { underlay: extra.underlay } : {}),
    ...(extra.from ? { from: [{ ...extra.from, port: 'under' }] } : {}),
  };
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  if (front) st.updateVariant(nodeId, front.id, { image: saved.strokes, label: 'Sketch', meta: { ...(front.meta ?? {}), ...meta } });
  else st.addVariant(nodeId, { label: 'Sketch', image: saved.strokes, meta });
}

/** The picture wired into `under` (front version, port-specific) + its lineage. */
export function sketchUnderlay(node: PipelineNode, nodes: PipelineNode[], edges: PipelineEdge[]):
  { image: string; title: string; from: { nodeId: string; variantId: string } } | null {
  const e = edges.find((x) => x.to === node.id && x.toPort === 'under');
  const src = e && nodes.find((n) => n.id === e.from);
  const v = src && (src.variants.find((x) => x.id === src.activeVariantId) ?? src.variants[0]);
  const image = v ? portPicture(v, e!.fromPort) : undefined;
  return src && v && image ? { image, title: src.title || src.type, from: { nodeId: src.id, variantId: v.id } } : null;
}

const RATIO_OPTIONS = ['underlay', '16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9', '4:5', '5:4'];

export function SketchPanel({ node }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const setParam = usePipelineStore((s) => s.setParam);
  const live = nodes.find((n) => n.id === node.id) ?? node;
  const under = sketchUnderlay(live, nodes, edges);
  const front = live.variants.find((v) => v.id === live.activeVariantId) ?? live.variants[0];
  const composite = typeof (front?.meta?.ports as Record<string, unknown> | undefined)?.composite === 'string'
    ? (front!.meta!.ports as Record<string, string>).composite : undefined;
  const role = live.params.role === 'ink' ? 'ink' : 'guide';
  const ratio = typeof live.params.ratio === 'string' ? live.params.ratio : 'underlay';
  const opacity = typeof live.params.underlayOpacity === 'number' ? live.params.underlayOpacity : 0.5;
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState<'strokes' | 'composite'>('strokes');
  const [startOver, setStartOver] = useState(false);
  const has = !!front?.image;
  const w = typeof front?.meta?.width === 'number' ? front.meta.width : undefined;
  const h = typeof front?.meta?.height === 'number' ? front.meta.height : undefined;
  const planned = sketchCanvasSize(ratio, null);
  const ratioLabel = (r: string) => (r === 'underlay' ? (under ? 'Same as the underlay' : 'Same as the underlay (4:3 until one is wired)') : r);
  const stale = has && under && typeof front?.meta?.underlay === 'string' && front.meta.underlay !== under.image;

  return (
    <div className={styles.panel} data-w10-panel="sketch">
      <p className={styles.help}>{SKETCH_HELP}</p>

      <div className={styles.sketchPreview} style={{ aspectRatio: w && h ? `${w} / ${h}` : `${planned.w} / ${planned.h}` }} data-sketch-preview>
        <div className={styles.checker} aria-hidden />
        {has ? (
          <>
            {show === 'strokes' && under && <img src={under.image} alt="" className={styles.previewUnder} style={{ opacity: opacity * 0.6 }} />}
            <img src={show === 'composite' && composite ? composite : front!.image} alt="Saved sketch" className={styles.previewImg} />
            <span className={styles.roleBadge} data-role={role}>{role === 'guide' ? 'Pose / layout guide' : 'Ink — kept'}</span>
          </>
        ) : (
          <button type="button" className={styles.emptyDraw} onClick={() => setOpen(true)} data-sketch-start>
            <PenLine size={20} aria-hidden />
            <span>Start drawing</span>
            <small>{under ? `over “${under.title}”` : 'on a blank canvas'}</small>
          </button>
        )}
      </div>
      {has && (
        <div className={styles.row}>
          <div className={styles.seg} role="radiogroup" aria-label="Preview">
            <button type="button" role="radio" aria-checked={show === 'strokes'} className={styles.segBtn} onClick={() => setShow('strokes')}>Sketch</button>
            <button type="button" role="radio" aria-checked={show === 'composite'} className={styles.segBtn} disabled={!composite} onClick={() => setShow('composite')}>Sketch + picture</button>
          </div>
          <button type="button" className={`${wf.tbtn} ${styles.pushRight}`} onClick={() => setOpen(true)} data-sketch-edit><PenLine size={13} aria-hidden /> Edit sketch</button>
        </div>
      )}
      {stale && <p className={`${styles.muted} ${styles.warn}`}>The underlay changed since you saved: “Sketch + picture” still shows the old one until you save again.</p>}

      <div className={wf.field}>
        <span className={wf.fieldLabel}>Strokes are</span>
        <div className={styles.seg} role="radiogroup" aria-label="Strokes are">
          <button type="button" role="radio" aria-checked={role === 'guide'} className={styles.segBtn} data-role-btn="guide"
            onClick={() => { setParam(live.id, 'role', 'guide'); if (front) usePipelineStore.getState().updateVariant(live.id, front.id, { meta: { ...(front.meta ?? {}), role: 'guide' } }); }}>Guide</button>
          <button type="button" role="radio" aria-checked={role === 'ink'} className={styles.segBtn} data-role-btn="ink"
            onClick={() => { setParam(live.id, 'role', 'ink'); if (front) usePipelineStore.getState().updateVariant(live.id, front.id, { meta: { ...(front.meta ?? {}), role: 'ink' } }); }}>Ink</button>
        </div>
        <p className={styles.muted}>{role === 'guide' ? 'Generate follows the pose and layout but never draws these lines.' : 'Generate keeps these lines in the picture.'}</p>
      </div>

      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`sketch-ratio-${live.id}`}>Canvas shape</label>
        <select id={`sketch-ratio-${live.id}`} className={wf.selectInput} value={ratio} disabled={has} data-sketch-ratio
          onChange={(e) => setParam(live.id, 'ratio', e.target.value)}>
          {RATIO_OPTIONS.map((r) => <option key={r} value={r}>{ratioLabel(r)}</option>)}
        </select>
        {has ? (
          <p className={styles.muted}>
            Locked at {w}×{h} once drawn.{' '}
            {!startOver ? <button type="button" className={styles.linkBtn} onClick={() => setStartOver(true)}><RotateCcw size={11} aria-hidden /> Start over…</button> : (
              <span>
                Remove this sketch?{' '}
                <button type="button" className={`${styles.linkBtn} ${styles.warn}`} data-sketch-startover
                  onClick={() => { const st = usePipelineStore.getState(); for (const v of live.variants) st.removeVariant(live.id, v.id); setStartOver(false); }}>Remove</button>{' '}
                <button type="button" className={styles.linkBtn} onClick={() => setStartOver(false)}>Keep</button>
              </span>
            )}
          </p>
        ) : <p className={styles.muted}>Match the shape Generate will use, so your framing lines up.</p>}
      </div>

      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`sketch-under-${live.id}`}>Underlay opacity (while drawing)</label>
        <div className={wf.sliderRow}>
          <input id={`sketch-under-${live.id}`} type="range" className={wf.slider} min={0} max={1} step={0.05} value={opacity} disabled={!under}
            onChange={(e) => setParam(live.id, 'underlayOpacity', Number(e.target.value))} />
          <span className={wf.sliderValue}>{Math.round(opacity * 100)} %</span>
        </div>
        <p className={styles.muted}>{under ? `Tracing over “${under.title}”. The saved Sketch never contains it.` : 'No underlay — wire a picture into Underlay on the card to trace over it.'}</p>
      </div>

      {has && <p className={styles.muted}>Editable stroke by stroke in this browser; elsewhere the saved picture opens as a layer you can keep drawing on.</p>}

      {open && <SketchEditor node={live} underlay={under?.image ?? null} underlayFrom={under?.from ?? null} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * Card face: the WHOLE sketch (contain, never cropped) over a faint copy of its underlay, plus what the strokes are
 * (guide vs ink). Covers the card's default cropped preview of the transparent strokes file.
 */
export function SketchCard({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  if (!active?.image) return null;
  const role = (active.meta?.role ?? node.params.role) === 'ink' ? 'ink' : 'guide';
  const under = typeof active.meta?.underlay === 'string' ? active.meta.underlay : undefined;
  return (
    <div className={styles.sketchFace} data-sketch-card aria-hidden>
      {under && <img src={under} alt="" className={styles.faceUnder} draggable={false} />}
      <img src={active.image} alt="" className={styles.faceInk} draggable={false} />
      <span className={styles.cardBadge} data-role={role}>{role === 'guide' ? 'Pose / layout guide' : 'Ink — kept'}</span>
    </div>
  );
}

registerNodePanel('sketch', { Panel: SketchPanel, replaceForm: true, ownsRun: true, Card: SketchCard });
