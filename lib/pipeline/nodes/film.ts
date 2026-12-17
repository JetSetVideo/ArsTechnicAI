// Film node ('film') — R13 lane CORE. Ports, stage, execution are FINAL; the panel/card face belong to lane UI.
// Contract: docs/r13-film/CONTRACT.md. The cut lives in `params.film` (FilmDoc, lib/film/model.ts) — not a form field.
//   • in  `media` (type 'media', multi): pictures, picture sets and videos (portsCompatible image|image-set|video→media).
//     Each wire = one entry (block); a multi-picture Import gives all its pictures (lib/film/entries.ts).
//   • in  `mix` (audio, optional, multi — R14 lane VOICE): every wired audio track; Export mixes + muxes them.
//   • out `timeline`: versions carry the layout in `meta.film` (runner lib/pipeline/runners/film.ts, no paid call).
import type { NodeDefBuilder } from './kit';
import { FILM_CARD_W, FILM_MEDIA_PORT, FILM_MIX_PORT, FILM_OUT_PORT, FILM_TYPE } from '@/lib/film/model';

export const filmNodeDefs: NodeDefBuilder = () => ({
  [FILM_TYPE]: {
    type: FILM_TYPE, stage: 'assembly',
    title: 'Film', subtitle: 'Order pictures and clips into a cut · play · export', icon: 'film',
    execution: 'compose',
    defaultWidth: FILM_CARD_W,
    defaultHeight: 340,
    tags: [
      'film', 'timeline', 'montage', 'cut', 'clip', 'clips', 'edit', 'reel', 'animatic', 'sequence', 'export video',
      'video', 'movie', 'slideshow', 'storyboard video', 'séquence', 'montage vidéo',
    ],
    inputs: [
      { id: FILM_MEDIA_PORT, label: 'Pictures & clips', type: 'media', multi: true },
      { id: FILM_MIX_PORT, label: 'Audio mix', type: 'audio', optional: true, multi: true },
    ],
    outputs: [{ id: FILM_OUT_PORT, label: 'Timeline', type: 'timeline' }],
    params: [],
  },
});
