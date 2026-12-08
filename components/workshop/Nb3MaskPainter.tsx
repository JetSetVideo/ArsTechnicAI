import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brush, Eraser, RotateCcw, FlipHorizontal2, Check, X } from 'lucide-react';
import type { AssetLayer } from '@/types/pipeline';
import { paintMaskLayers } from '@/lib/nb3/client';
import styles from './Nb3Panel.module.css';

/** Mask canvas long side: enough for a 2K base, light enough to paint smoothly. */
const MASK_LONG_SIDE = 2048;
/** Paint colour on screen; only alpha matters for the mask. */
const INK: [number, number, number] = [255, 45, 95];
const INK_CSS = `rgb(${INK.join(',')})`;

interface Props {
  src: string;
  layers: AssetLayer[];
  /** Previous painting (kept between openings). */
  initial: HTMLCanvasElement | null;
  onDone: (mask: HTMLCanvasElement | null) => void;
  onClose: () => void;
}

/**
 * Full-screen painter for Nano Banana 3 hard masks: paint (white) what may
 * change, erase to protect. Mask layers already on the picture start painted.
 */
export const Nb3MaskPainter: React.FC<Props> = ({ src, layers, initial, onDone, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<'paint' | 'erase'>('paint');
  const [size, setSize] = useState(48);
  const [ready, setReady] = useState(false);
  const drawing = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = canvasRef.current;
      if (!c) return;
      const s = Math.min(1, MASK_LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, c.width, c.height);
      if (initial) ctx.drawImage(initial, 0, 0, c.width, c.height);
      else paintMaskLayers(ctx, layers, c.width, c.height);
      // Painted pixels are opaque ink; protected (black) from layers become transparent.
      const px = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < px.data.length; i += 4) {
        const on = px.data[i] > 127 && px.data[i + 3] > 127;
        [px.data[i], px.data[i + 1], px.data[i + 2]] = INK;
        px.data[i + 3] = on ? 255 : 0;
      }
      ctx.putImageData(px, 0, 0);
      setReady(true);
    };
    img.src = src;
  }, [src, layers, initial]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height, k: c.width / r.width };
  };

  const stroke = useCallback((from: { x: number; y: number }, to: { x: number; y: number }, k: number) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = INK_CSS;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * k;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }, [tool, size]);

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    const p = toCanvas(e);
    drawing.current = p;
    stroke(p, { x: p.x + 0.01, y: p.y }, p.k);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const p = toCanvas(e);
    stroke(drawing.current, p, p.k);
    drawing.current = p;
  };
  const up = () => { drawing.current = null; };

  const clear = () => {
    const c = canvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  };
  const invert = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const px = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < px.data.length; i += 4) {
      [px.data[i], px.data[i + 1], px.data[i + 2]] = INK;
      px.data[i + 3] = px.data[i + 3] > 127 ? 0 : 255;
    }
    ctx.putImageData(px, 0, 0);
  };
  const done = () => {
    const c = canvasRef.current;
    if (!c) return onDone(null);
    // Hand back a white-on-black copy (what buildBaseAndMask expects): ink → white by alpha.
    const white = document.createElement('canvas');
    white.width = c.width; white.height = c.height;
    const wctx = white.getContext('2d')!;
    wctx.drawImage(c, 0, 0);
    wctx.globalCompositeOperation = 'source-in';
    wctx.fillStyle = '#fff';
    wctx.fillRect(0, 0, white.width, white.height);
    const out = document.createElement('canvas');
    out.width = c.width; out.height = c.height;
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(white, 0, 0);
    onDone(out);
  };

  return createPortal(
    <div className={styles.painterBackdrop} data-canvas-overlay role="dialog" aria-label="Paint the area Nano Banana 3 may change">
      <div className={styles.painterBar}>
        <b>Paint what may change</b>
        <span className={styles.painterHint}>Everything you leave unpainted stays pixel-identical.</span>
        <div className={styles.painterTools}>
          <button className={`${styles.chip} ${tool === 'paint' ? styles.chipOn : ''}`} onClick={() => setTool('paint')} aria-pressed={tool === 'paint'}>
            <Brush size={13} /> Paint
          </button>
          <button className={`${styles.chip} ${tool === 'erase' ? styles.chipOn : ''}`} onClick={() => setTool('erase')} aria-pressed={tool === 'erase'}>
            <Eraser size={13} /> Erase
          </button>
          <label className={styles.painterSize}>
            Brush
            <input type="range" min={6} max={220} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Brush size" />
            <span>{size}px</span>
          </label>
          <button className={styles.chip} onClick={invert} title="Swap painted and protected areas"><FlipHorizontal2 size={13} /> Invert</button>
          <button className={styles.chip} onClick={clear}><RotateCcw size={13} /> Clear</button>
          <button className={styles.chip} onClick={onClose}><X size={13} /> Cancel</button>
          <button className={`${styles.chip} ${styles.chipGo}`} onClick={done} disabled={!ready}><Check size={13} /> Use this mask</button>
        </div>
      </div>
      <div className={styles.painterStage}>
        <div className={styles.painterFrame}>
          <img src={src} alt="" className={styles.painterImg} draggable={false} />
          <canvas
            ref={canvasRef}
            className={styles.painterCanvas}
            data-nb3-mask-canvas
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};
