// R13 lane CORE — Film runner. Never paid: Run / Run all write ONE version whose `meta.film` is the resolved layout
// (for downstream Edit notes / subtitles / Export) and whose text is a readable cut list. Unchanged film = no new
// version (`meta.filmKey` fingerprint). ownsBatch: the store must not run it once per upstream picture.
import { registerRunner } from '@/lib/pipeline/runners';
import { FILM_TYPE, filmDocOf, type FilmLayout } from '@/lib/film/model';
import { filmLayoutOf, layoutKey } from '@/lib/film/layout';
import { formatTime } from '@/lib/film/timecode';
import { clipsLabel } from '@/lib/film/header';
import { filmFormatOf } from '@/lib/film/format';

/** What a Film version carries in `meta.film` (CONTRACT §1.4). Seconds, ready for render/subtitles. */
export interface FilmVersionMeta {
  fps: number;
  totalSec: number;
  format?: string;
  clips: {
    nodeId: string; variantId: string; entryId: string; media: 'image' | 'video'; src: string; label: string;
    startSec: number; sec: number; inSec?: number; outSec?: number; transition?: string; transitionSec?: number;
  }[];
}

export function filmVersionMeta(layout: FilmLayout, format?: string): FilmVersionMeta {
  const fps = layout.fps;
  return {
    fps,
    totalSec: layout.totalSec,
    ...(format ? { format } : {}),
    clips: layout.blocks.flatMap((b) => b.clips.map((c, i) => ({
      nodeId: c.nodeId, variantId: c.variantId, entryId: c.entryId, media: c.media, src: c.src, label: c.label,
      startSec: c.startF / fps, sec: c.frames / fps,
      ...(c.inF !== undefined ? { inSec: c.inF / fps, outSec: (c.outF as number) / fps } : {}),
      // The block's transition leads out of its LAST clip.
      ...(i === b.clips.length - 1 && b.entry.transition !== 'cut'
        ? { transition: b.entry.transition, ...(b.entry.transitionSec ? { transitionSec: b.entry.transitionSec } : {}) }
        : {}),
    }))),
  };
}

function cutList(layout: FilmLayout): string {
  const fps = layout.fps;
  const rows = layout.clips.map((c, i) => `${String(i + 1).padStart(3, '0')}  ${formatTime(c.startF, fps).padStart(7)} → ${formatTime(c.endF, fps).padStart(7)}  ${c.label}${c.media === 'video' ? ' (video)' : ''}`);
  return [`Film — ${clipsLabel(layout.clips.length)} · ${formatTime(layout.totalF, fps)} s`, '─'.repeat(48), ...rows].join('\n');
}

registerRunner(FILM_TYPE, async (ctx) => {
  const node = ctx.node;
  const graph = ctx.graph ?? { nodes: [node], edges: [] };
  const layout = filmLayoutOf(node, graph.nodes, graph.edges);
  if (layout.clips.length === 0) throw new Error('This film is empty — wire pictures or clips into it first.');
  const doc = filmDocOf(node);
  const filmKey = layoutKey(layout);
  const newest = node.variants[0];
  if (newest?.meta?.filmKey === filmKey) return;
  ctx.addVersion({
    label: `Film · ${clipsLabel(layout.clips.length)} · ${formatTime(layout.totalF, layout.fps)} s`,
    text: cutList(layout),
    meta: { film: filmVersionMeta(layout, filmFormatOf(doc)), filmKey },
  });
}, { ownsBatch: true });
