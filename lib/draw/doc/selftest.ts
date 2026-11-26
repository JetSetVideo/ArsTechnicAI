import type { SelfTestResult } from '../selftests';
import type { DrawDoc, Layer, SurfaceStore, TextLayer } from '../types';
import { createDoc, addLayer, updateLayer, groupLayers, getLayer, assertDocInvariants, FALLBACK_TEXT_STYLE } from './doc';
import { createSurfaceStore, ctx2d } from './surfaces';
import { renderDoc, renderToCanvas, flattenToPng, mergeDown, rasterizeLayer, type TextRenderer } from './composite';
import { createHistory, beginPixelEdit } from './history';
import { cutToNewLayer, selectionMask, trimLayer } from './selection';
import { saveDoc, loadDoc, listDocs, deleteSavedDoc, importImageAsLayer } from './persist';

/** Browser self-checks for the doc area (run on /dev/draw-selftest). Measured numbers only. */

const boxText: TextRenderer = (ctx, layer: TextLayer) => {
  ctx.fillStyle = layer.style.color;
  ctx.fillRect(layer.box.x, layer.box.y, layer.box.w, layer.box.h);
};

function fill(s: SurfaceStore, id: string, w: number, h: number, color: string, rect?: [number, number, number, number]) {
  const c = s.ensure(id, w, h);
  const ctx = ctx2d(c);
  ctx.fillStyle = color;
  const [x, y, rw, rh] = rect ?? [0, 0, w, h];
  ctx.fillRect(x, y, rw, rh);
}

function px(doc: DrawDoc, s: SurfaceStore, x: number, y: number): number[] {
  const c = renderToCanvas(doc, s, { text: boxText });
  return Array.from(ctx2d(c).getImageData(x, y, 1, 1).data);
}

function pixelsOf(c: HTMLCanvasElement | OffscreenCanvas): Uint8ClampedArray {
  return ctx2d(c).getImageData(0, 0, c.width, c.height).data;
}
const countAlpha = (d: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; };
const sumAlpha = (d: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n; };
const maxDiff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { if (a.length !== b.length) return Infinity; let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const near = (a: number[], b: number[], tol = 1) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

/** Two full-size layers: bottom colour, top colour with a patch (blend/opacity). */
function twoLayers(bottom: string, top: string, patch: Partial<Layer> = {}) {
  let doc = createDoc({ width: 8, height: 8, background: null });
  const s = createSurfaceStore();
  const lo = doc.layers[0];
  fill(s, lo.id, 8, 8, bottom);
  const up = addLayer(doc, 'raster', { name: 'top' });
  doc = updateLayer(up.doc, up.layer.id, patch);
  fill(s, up.layer.id, 8, 8, top);
  return { doc, s, lo: lo.id, up: up.layer.id };
}

async function check(name: string, out: SelfTestResult[], fn: () => Promise<{ ok: boolean; detail: string }> | { ok: boolean; detail: string }) {
  const t0 = performance.now();
  try {
    const r = await fn();
    out.push({ area: 'doc', name, ok: r.ok, detail: r.detail, ms: Math.round(performance.now() - t0) });
  } catch (e) {
    out.push({ area: 'doc', name, ok: false, detail: `threw: ${String(e)}`, ms: Math.round(performance.now() - t0) });
  }
}

export async function selftest(): Promise<SelfTestResult[]> {
  const out: SelfTestResult[] = [];

  await check('blend modes: red over blue', out, () => {
    const mul = twoLayers('#0000ff', '#ff0000', { blend: 'multiply' });
    const scr = twoLayers('#0000ff', '#ff0000', { blend: 'screen' });
    const nor = twoLayers('#0000ff', '#ff0000', { blend: 'normal', opacity: 0.5 });
    const a = px(mul.doc, mul.s, 3, 3), b = px(scr.doc, scr.s, 3, 3), c = px(nor.doc, nor.s, 3, 3);
    const ok = near(a, [0, 0, 0, 255]) && near(b, [255, 0, 255, 255]) && near(c, [128, 0, 127, 255], 2);
    return { ok, detail: `multiply=${a} (want 0,0,0,255); screen=${b} (want 255,0,255,255); normal 50%=${c} (want ≈128,0,127,255)` };
  });

  await check('clipping mask confines to the base alpha', out, () => {
    let doc = createDoc({ width: 8, height: 8, background: null });
    const s = createSurfaceStore();
    fill(s, doc.layers[0].id, 8, 8, '#00ff00', [3, 3, 2, 2]);
    const r = addLayer(doc, 'raster', { name: 'clip', clipToBelow: true });
    doc = r.doc;
    fill(s, r.layer.id, 8, 8, '#ff0000');
    const d = pixelsOf(renderToCanvas(doc, s, { text: boxText }));
    let red = 0, other = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] === 255 && d[i + 1] === 0 && d[i + 3] === 255) red++; else if (d[i + 3] > 0) other++; }
    const unclipped = countAlpha(pixelsOf(renderToCanvas(updateLayer(doc, r.layer.id, { clipToBelow: false }), s, { text: boxText })));
    const hiddenBase = countAlpha(pixelsOf(renderToCanvas(updateLayer(doc, doc.layers[0].id, { visible: false }), s, { text: boxText })));
    return { ok: red === 4 && other === 0 && unclipped === 64 && hiddenBase === 0, detail: `red px inside base=${red}/4, other opaque=${other}, unclipped=${unclipped}/64, hidden base → ${hiddenBase} px` };
  });

  await check('groups: hidden group hides children; isolated vs pass-through', out, () => {
    const t = twoLayers('#0000ff', '#ff0000', { blend: 'multiply' });
    const g = groupLayers(t.doc, [t.up]);
    const passThrough = px(g.doc, t.s, 1, 1);
    const isolated = px(updateLayer(g.doc, g.group.id, { passThrough: false }), t.s, 1, 1);
    const hidden = updateLayer(updateLayer(g.doc, t.lo, { visible: false }), g.group.id, { visible: false });
    const hiddenCount = countAlpha(pixelsOf(renderToCanvas(hidden, t.s, { text: boxText })));
    const halfPT = px(updateLayer(g.doc, g.group.id, { opacity: 0.5 }), t.s, 1, 1);
    assertDocInvariants(g.doc);
    const ok = near(passThrough, [0, 0, 0, 255]) && near(isolated, [255, 0, 0, 255]) && hiddenCount === 0 && near(halfPT, [0, 0, 128, 255], 2);
    return { ok, detail: `pass-through multiply=${passThrough} (want 0,0,0); isolated=${isolated} (want 255,0,0); hidden group → ${hiddenCount} px; pass-through 50%=${halfPT} (want ≈0,0,128)` };
  });

  await check('Layer via Cut moves exactly the selection; undo is byte-identical', out, () => {
    let doc = createDoc({ width: 20, height: 20, background: null });
    const s = createSurfaceStore();
    const src = doc.layers[0].id;
    const c = s.ensure(src, 20, 20);
    const ctx = ctx2d(c);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) { ctx.fillStyle = `rgb(${x * 12},${y * 12},${(x * y) % 255})`; ctx.fillRect(x, y, 1, 1); }
    const before = s.read(src, { x: 0, y: 0, w: 20, h: 20 })!;
    const nBefore = countAlpha(before.data);
    const sel = { kind: 'rect' as const, bbox: { x: 5, y: 5, w: 8, h: 6 }, feather: 0, inverted: false };
    const h = createHistory();
    const r = cutToNewLayer(doc, s, src, sel);
    h.push({ label: 'Layer via Cut', before: doc, after: r.doc, pixels: r.pixels });
    const nSrc = countAlpha(s.read(src, { x: 0, y: 0, w: 20, h: 20 })!.data);
    const nl = getLayer(r.doc, r.layerId)!;
    const nNew = countAlpha(pixelsOf(s.get(r.layerId)!));
    const placedAbove = r.doc.layers.findIndex((l) => l.id === r.layerId) === r.doc.layers.findIndex((l) => l.id === src) + 1;
    const restored = h.undo(s)!;
    const after = s.read(src, { x: 0, y: 0, w: 20, h: 20 })!;
    const identical = maxDiff(before.data, after.data) === 0;
    h.redo(s);
    const nRedo = countAlpha(s.read(src, { x: 0, y: 0, w: 20, h: 20 })!.data);
    // Ellipse: alpha is conserved between the two layers (anti-aliased edge splits a pixel).
    doc = restored;
    h.undo(s);
    const sumBefore = sumAlpha(s.read(src, { x: 0, y: 0, w: 20, h: 20 })!.data);
    const e = cutToNewLayer(doc, s, src, { kind: 'ellipse', bbox: { x: 2, y: 2, w: 14, h: 11 }, feather: 0, inverted: false });
    const sumAfter = sumAlpha(s.read(src, { x: 0, y: 0, w: 20, h: 20 })!.data) + sumAlpha(pixelsOf(s.get(e.layerId)!));
    const conserve = Math.abs(sumAfter - sumBefore) / 255;
    const ok = nBefore === 400 && nSrc === 352 && nNew === 48 && identical && nRedo === 352 && placedAbove
      && nl.name === 'Layer 1 · cut' && nl.origin?.by === 'cut' && nl.origin.fromLayerId === src && conserve < 2;
    return { ok, detail: `rect 8×6: source ${nBefore}→${nSrc} px, new layer ${nNew} px (${nl.name}, ${nl.kind === 'raster' ? `${nl.width}×${nl.height}@${nl.x},${nl.y}` : ''}), above=${placedAbove}; undo byte-identical=${identical}; redo ${nRedo}; ellipse alpha drift ${conserve.toFixed(2)} px-equivalents` };
  });

  await check('feathered / inverted selection mask', out, () => {
    const m = pixelsOf(selectionMask({ kind: 'rect', bbox: { x: 20, y: 20, w: 40, h: 40 }, feather: 8, inverted: false }, 80, 80));
    const a = (x: number, y: number) => m[(y * 80 + x) * 4 + 3];
    const inv = pixelsOf(selectionMask({ kind: 'rect', bbox: { x: 20, y: 20, w: 40, h: 40 }, feather: 0, inverted: true }, 80, 80));
    const ok = a(40, 40) > 250 && a(20, 40) > 60 && a(20, 40) < 200 && a(5, 40) < 5 && inv[(40 * 80 + 40) * 4 + 3] === 0 && inv[3] === 255;
    return { ok, detail: `feather 8: centre α=${a(40, 40)}, edge α=${a(20, 40)}, 15px outside α=${a(5, 40)}; inverted centre α=${inv[(40 * 80 + 40) * 4 + 3]}, corner α=${inv[3]}` };
  });

  await check('Merge Down equals the composite of the two', out, () => {
    let doc = createDoc({ width: 40, height: 30, background: null });
    const s = createSurfaceStore();
    const lo = doc.layers[0].id;
    doc = updateLayer(doc, lo, { x: 5, y: 5, width: 20, height: 15 } as Partial<Layer>);
    fill(s, lo, 20, 15, 'rgba(20,120,240,0.8)');
    const up = addLayer(doc, 'raster', { x: 15, y: 10, width: 22, height: 18, blend: 'multiply', opacity: 0.6 });
    doc = up.doc;
    fill(s, up.layer.id, 22, 18, '#ff4010');
    const want = pixelsOf(renderToCanvas(doc, s, { text: boxText }));
    const merged = mergeDown(doc, s, up.layer.id, boxText);
    const got = pixelsOf(renderToCanvas(merged, s, { text: boxText }));
    const l = getLayer(merged, lo)!;
    const diff = maxDiff(want, got);
    // text → raster, trimmed to its pixels
    let t = createDoc({ width: 40, height: 30, background: null });
    const tx = addLayer(t, 'text', { box: { x: 2, y: 2, w: 10, h: 10 }, style: { ...FALLBACK_TEXT_STYLE, color: '#00ff00' } });
    t = tx.doc;
    const ras = rasterizeLayer(t, s, tx.layer.id, boxText);
    const rl = getLayer(ras, tx.layer.id)!;
    const trimmed = trimLayer(merged, s, lo);
    const tl = getLayer(trimmed, lo)!;
    const ok = diff <= 2 && merged.layers.length === 1 && merged.activeLayerId === lo && l.kind === 'raster' && l.width === 32 && l.height === 23
      && rl.kind === 'raster' && rl.width === 10 && rl.x === 2 && tl.kind === 'raster';
    return { ok, detail: `max channel diff ${diff} over ${want.length / 4} px; result keeps lower id, surface ${l.kind === 'raster' ? `${l.width}×${l.height}@${l.x},${l.y}` : l.kind}; text→raster ${rl.kind === 'raster' ? `${rl.width}×${rl.height}@${rl.x},${rl.y}` : rl.kind}; trim → ${tl.kind === 'raster' ? `${tl.width}×${tl.height}@${tl.x},${tl.y}` : ''}` };
  });

  await check('Merge Down is undoable (surface resize via full-surface patches)', out, () => {
    let doc = createDoc({ width: 30, height: 30, background: null });
    const s = createSurfaceStore();
    const lo = doc.layers[0].id;
    doc = updateLayer(doc, lo, { x: 2, y: 2, width: 10, height: 10 } as Partial<Layer>);
    fill(s, lo, 10, 10, '#123456');
    const up = addLayer(doc, 'raster', { x: 8, y: 8, width: 12, height: 12 });
    doc = up.doc;
    fill(s, up.layer.id, 12, 12, 'rgba(250,10,10,0.5)');
    const before = s.read(lo, { x: 0, y: 0, w: 10, h: 10 })!;
    const want = pixelsOf(renderToCanvas(doc, s, { text: boxText }));
    const h = createHistory();
    const edit = beginPixelEdit(s, [lo]);
    const merged = mergeDown(doc, s, up.layer.id, boxText);
    h.push({ label: 'Merge Down', before: doc, after: merged, pixels: edit.commit() });
    const grown = `${s.get(lo)!.width}×${s.get(lo)!.height}`;
    const back = h.undo(s)!;
    const size = `${s.get(lo)!.width}×${s.get(lo)!.height}`;
    const same = maxDiff(before.data, s.read(lo, { x: 0, y: 0, w: 10, h: 10 })!.data) === 0;
    const recomposed = maxDiff(want, pixelsOf(renderToCanvas(back, s, { text: boxText })));
    h.redo(s);
    const redoSize = `${s.get(lo)!.width}×${s.get(lo)!.height}`;
    const ok = grown === '18×18' && size === '10×10' && same && recomposed === 0 && redoSize === '18×18';
    return { ok, detail: `lower surface ${grown} after merge → ${size} after undo (bytes identical=${same}, composite diff ${recomposed}) → ${redoSize} after redo` };
  });

  await check('importImageAsLayer: contain fit + CORS guard', out, async () => {
    const src = document.createElement('canvas');
    src.width = 200; src.height = 100;
    const sctx = src.getContext('2d')!;
    sctx.fillStyle = '#ff00ff';
    sctx.fillRect(0, 0, 200, 100);
    const doc = createDoc({ width: 100, height: 100 });
    const s = createSurfaceStore();
    const r = await importImageAsLayer(doc, s, src.toDataURL('image/png'), { fit: 'contain' });
    const l = getLayer(r.doc, r.layerId)!;
    const cover = await importImageAsLayer(doc, s, src.toDataURL('image/png'), { fit: 'cover' });
    const cl = getLayer(cover.doc, cover.layerId)!;
    let refused = false;
    try { await importImageAsLayer(doc, s, 'https://example.com/x.png'); } catch { refused = true; }
    const geo = (x: Layer) => (x.kind === 'raster' ? `${x.width}×${x.height}@${x.x},${x.y}` : x.kind);
    const ok = geo(l) === '100×50@0,25' && geo(cl) === '100×100@0,0' && l.origin?.by === 'import' && refused && countAlpha(pixelsOf(s.get(r.layerId)!)) === 5000;
    return { ok, detail: `200×100 into 100×100: contain → ${geo(l)}, cover → ${geo(cl)}; cross-origin refused=${refused}` };
  });

  await check('flattenToPng size', out, async () => {
    const doc = createDoc({ width: 123, height: 45 });
    const s = createSurfaceStore();
    fill(s, doc.layers[0].id, 123, 45, '#336699', [10, 10, 20, 20]);
    const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const url = await flattenToPng(doc, s, { text: boxText });
    const img = await load(url);
    const img2 = await load(await flattenToPng(doc, s, { text: boxText, region: { x: 10, y: 5, w: 30, h: 17 } }));
    const ok = url.startsWith('data:image/png') && img.naturalWidth === 123 && img.naturalHeight === 45 && img2.naturalWidth === 30 && img2.naturalHeight === 17;
    return { ok, detail: `full ${img.naturalWidth}×${img.naturalHeight} (want 123×45, ${url.length} chars); region ${img2.naturalWidth}×${img2.naturalHeight} (want 30×17)` };
  });

  await check('persist round-trip (IndexedDB)', out, async () => {
    let doc = createDoc({ width: 64, height: 48, name: 'selftest-persist', source: { kind: 'new' } });
    const s = createSurfaceStore();
    const c = s.ensure(doc.layers[0].id, 64, 48);
    const ctx = ctx2d(c);
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(255,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,255,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 48);
    const up = addLayer(doc, 'raster', { x: 10, y: 10, width: 16, height: 8 });
    doc = up.doc;
    fill(s, up.layer.id, 16, 8, '#00ff88');
    await saveDoc(doc, s);
    const listed = (await listDocs()).some((d) => d.id === doc.id && d.name === 'selftest-persist');
    const back = await loadDoc(doc.id);
    if (!back) return { ok: false, detail: 'loadDoc returned null' };
    let worst = 0, worstOpaque = 0;
    for (const l of doc.layers) {
      if (l.kind !== 'raster') continue;
      const a = pixelsOf(s.get(l.id)!), b = pixelsOf(back.surfaces.get(l.id)!);
      worst = Math.max(worst, maxDiff(a, b));
      if (l.id === up.layer.id) worstOpaque = maxDiff(a, b);
    }
    const sameDoc = JSON.stringify(back.doc) === JSON.stringify(doc);
    await deleteSavedDoc(doc.id);
    const gone = (await loadDoc(doc.id)) === null;
    return { ok: listed && sameDoc && worst <= 1 && worstOpaque === 0 && gone, detail: `listed=${listed}, doc JSON equal=${sameDoc}, max pixel diff ${worst} (semi-transparent gradient; opaque layer ${worstOpaque}); own test record removed=${gone}` };
  });

  await check('perf: 2000×2000, 30 layers renderDoc', out, () => {
    let doc = createDoc({ width: 2000, height: 2000 });
    const s = createSurfaceStore();
    const blends = ['normal', 'multiply', 'screen', 'overlay', 'normal', 'soft-light'] as const;
    fill(s, doc.layers[0].id, 2000, 2000, '#eeeeee');
    const ids: string[] = [];
    for (let i = 1; i < 30; i++) {
      const r = addLayer(doc, 'raster', { blend: blends[i % blends.length], opacity: 0.6 + (i % 4) * 0.1, clipToBelow: i % 7 === 0 });
      doc = r.doc;
      ids.push(r.layer.id);
      fill(s, r.layer.id, 2000, 2000, `hsl(${i * 37},70%,50%)`, [(i * 61) % 1500, (i * 97) % 1500, 500, 500]);
    }
    doc = groupLayers(doc, ids.slice(5, 10)).doc;
    doc = groupLayers(doc, ids.slice(12, 16)).doc;
    const g3 = groupLayers(doc, ids.slice(18, 22));
    doc = updateLayer(g3.doc, g3.group.id, { passThrough: false, opacity: 0.8 });
    assertDocInvariants(doc);
    const canvas = document.createElement('canvas');
    canvas.width = 2000; canvas.height = 2000;
    const ctx = canvas.getContext('2d')!;
    renderDoc(doc, s, ctx, { text: boxText }); // warm-up
    const times: number[] = [];
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      renderDoc(doc, s, ctx, { text: boxText });
      ctx.getImageData(0, 0, 1, 1); // force the flush
      times.push(performance.now() - t0);
    }
    const vp = document.createElement('canvas');
    vp.width = 800; vp.height = 600;
    const vctx = vp.getContext('2d')!;
    const t1 = performance.now();
    renderDoc(doc, s, vctx, { text: boxText, scale: 0.5, region: { x: 400, y: 400, w: 1600, h: 1200 } });
    vctx.getImageData(0, 0, 1, 1);
    const vpMs = performance.now() - t1;
    const med = [...times].sort((a, b) => a - b)[1];
    // Paint-time path: re-render only a 256² dirty rect.
    const dirty = document.createElement('canvas');
    dirty.width = 256; dirty.height = 256;
    const dctx = dirty.getContext('2d')!;
    renderDoc(doc, s, dctx, { text: boxText, region: { x: 700, y: 700, w: 256, h: 256 } });
    const td = performance.now();
    for (let k = 0; k < 5; k++) renderDoc(doc, s, dctx, { text: boxText, region: { x: 700, y: 700, w: 256, h: 256 } });
    dctx.getImageData(0, 0, 1, 1);
    const dirtyMs = (performance.now() - td) / 5;
    // Breakdown: same 30 surfaces, all Normal, no groups / clipping.
    let flat = createDoc({ width: 2000, height: 2000 });
    const flatIds = [flat.layers[0].id, ...ids];
    flat = { ...flat, layers: flatIds.map((id, i) => ({ ...flat.layers[0], id, name: `L${i}` })) };
    renderDoc(flat, s, ctx, { text: boxText });
    const tf = performance.now();
    renderDoc(flat, s, ctx, { text: boxText });
    ctx.getImageData(0, 0, 1, 1);
    const flatMs = performance.now() - tf;
    const one = performance.now();
    renderDoc({ ...flat, layers: flat.layers.slice(0, 1) }, s, ctx, { text: boxText });
    ctx.getImageData(0, 0, 1, 1);
    const oneMs = performance.now() - one;
    const layers = doc.layers.length, raster = doc.layers.filter((l) => l.kind === 'raster').length;
    return { ok: med < 2000, detail: `${layers} entries (${raster} raster + 3 groups, clipping): full 2000×2000 render median ${med.toFixed(1)} ms (runs ${times.map((t) => t.toFixed(0)).join('/')}); viewport 800×600 @0.5 ${vpMs.toFixed(1)} ms; dirty rect 256² ${dirtyMs.toFixed(1)} ms; breakdown: 30 Normal 100% layers ${flatMs.toFixed(1)} ms, 1 layer ${oneMs.toFixed(1)} ms` };
  });

  return out;
}
