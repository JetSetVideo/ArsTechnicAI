import { describe, expect, it } from 'vitest';
import { kindOf, kindsByType, typeOfKind, extOf } from '@/lib/assets/assetKinds';
import {
  indexFacts, summarize, facetCounts, dataUrlBytes, modelFromFileName, editFromFileName, NB3_MODEL_ID, imageSizeFromDataUrl,
  type DraftLike, type FactAsset,
} from '@/lib/assets/assetFacts';
import { deriveLinks, familyTree, parentStemsFromName, linkedIds } from '@/lib/assets/lineage';
import { sourcesOf, matchesFilters, compareAssets, NO_MODEL_FILTER } from '@/lib/assets/assetFilters';

const PNG_DATA = `data:image/png;base64,${'A'.repeat(400)}`;
const JPEG_PREVIEW = 'data:image/jpeg;base64,/9j/AAAA';

describe('assetKinds — type ▸ kind', () => {
  it('prefers the file name over the JPEG preview the library shows', () => {
    expect(kindOf({ name: 'Portrait.webp', type: 'image', thumbnail: JPEG_PREVIEW })).toBe('WEBP');
    expect(kindOf({ name: 'a.png', type: 'image', thumbnail: JPEG_PREVIEW })).toBe('PNG');
  });
  it('uses the original canvas src before the preview for unnamed canvas assets', () => {
    expect(kindOf({ name: 'AI Edit', type: 'image', thumbnail: JPEG_PREVIEW }, PNG_DATA)).toBe('PNG');
    expect(kindOf({ name: 'AI Edit', type: 'image', thumbnail: JPEG_PREVIEW })).toBe('JPG');
    expect(kindOf({ name: 'Clip', type: 'video', thumbnail: '/generated/x.MOV?v=2' })).toBe('MOV');
  });
  it('every kind sits under exactly one type', () => {
    expect(typeOfKind('JPG')).toBe('image');
    expect(typeOfKind('MP4')).toBe('video');
    expect(typeOfKind('WAV')).toBe('audio');
    expect(typeOfKind('PDF')).toBe('text');
    expect(typeOfKind('XYZ')).toBe('other');
    expect(extOf('data:image/png;base64,AA')).toBe('');
  });
  it('counts only kinds present, most common first', () => {
    const tree = kindsByType([
      { type: 'image', kind: 'PNG' }, { type: 'image', kind: 'JPG' }, { type: 'image', kind: 'PNG' },
      { type: 'video', kind: 'MP4' }, { type: 'image', kind: '' },
    ]);
    expect(tree.image).toEqual([{ kind: 'PNG', count: 2 }, { kind: 'JPG', count: 1 }]);
    expect(tree.video).toEqual([{ kind: 'MP4', count: 1 }]);
    expect(tree.audio).toBeUndefined();
  });
});

const DRAFT: DraftLike = {
  projectId: 'p1',
  nodes: [
    { id: 'imp', type: 'image-import', title: 'Portrait', variants: [
      { id: 'v1', image: PNG_DATA, createdAt: 1, meta: { imported: true, name: 'Portrait.png', ingest: { width: 158, height: 210, bytes: 9144 } } },
    ] },
    { id: 'gen', type: 'character-sheet-gen', title: 'Character Sheet', variants: [
      { id: 'g1', image: PNG_DATA, createdAt: 2, meta: { model: 'gemini-3.1-flash-image', from: [{ nodeId: 'imp', variantId: 'v1' }] } },
    ] },
    { id: 'exp', type: 'image-expand', title: 'Expand', variants: [
      { id: 'e1', image: '/generated/Portrait_expanded_158x210.png', createdAt: 3,
        meta: { model: 'gemini-3-pro-image', generated: true, name: 'Portrait_expanded_158x210.png', source: 'Portrait.png', width: '158', height: '210' } },
    ] },
    { id: 'txt', type: 'prompt', title: 'Prompt', variants: [{ id: 't1', createdAt: 1 }] },
  ],
  edges: [{ from: 'imp', to: 'exp' }, { from: 'txt', to: 'gen' }],
};

const assets: FactAsset[] = [
  { id: 'canvas:p1:imp', name: 'Portrait.png', path: 'canvas://p1/imp', thumbnail: JPEG_PREVIEW },
  { id: 'canvas:p1:gen', name: 'Character Sheet', path: 'canvas://p1/gen', thumbnail: JPEG_PREVIEW },
  { id: 'canvas:p1:exp', name: 'Portrait_expanded_158x210.png', path: 'canvas://p1/exp', thumbnail: '/generated/Portrait_expanded_158x210.png' },
  { id: 'f-nb3', name: 'nb3-f8852fdf166556fc-edit-0.png', path: '/generated/nb3-f8852fdf166556fc-edit-0.png', thumbnail: '/generated/nb3-f8852fdf166556fc-edit-0.png' },
  { id: 'f-imp', name: 'imp-64faf31cd3a1a374-nb3-f8852fdf166556fc-edit-0.webp', path: '/generated/imp-64faf31cd3a1a374-nb3-f8852fdf166556fc-edit-0.webp' },
  { id: 'f-gen', name: 'gen_a-computer_2026-03-20T02-47-18.png', path: '/generated/gen_a-computer_2026-03-20T02-47-18.png' },
  { id: 'f-alone', name: 'holiday.jpg', path: '/imports/holiday.jpg', metadata: { fileSize: 2048 } },
];

const facts = indexFacts([DRAFT], [
  { id: 'G1', model: 'imagen-4.0-generate-001', width: 1024, height: 1024, filePath: '/generated/gen_a-computer_2026-03-20T02-47-18.png' },
]);

describe('assetFacts — model, edit state, size', () => {
  it('reads the model from the version meta, generations.json and NB3 file names — nothing else', () => {
    const by = Object.fromEntries(assets.map((a) => [a.id, summarize(a, facts)]));
    expect(by['canvas:p1:gen'].model).toBe('gemini-3.1-flash-image');
    expect(by['canvas:p1:exp'].model).toBe('gemini-3-pro-image');
    expect(by['f-gen'].model).toBe('imagen-4.0-generate-001');
    expect(by['f-nb3'].model).toBe(NB3_MODEL_ID);
    expect(by['canvas:p1:imp'].model).toBeUndefined();
    expect(by['f-alone'].model).toBeUndefined();
  });
  it('edited = modified after generation (Expand, NB3 edit, layers…), original otherwise', () => {
    expect(summarize(assets[2], facts)).toMatchObject({ editState: 'edited', editedBy: 'Expand / Resize' });
    expect(summarize(assets[3], facts)).toMatchObject({ editState: 'edited', editedBy: 'Nano Banana 3 edit' });
    expect(summarize(assets[1], facts).editState).toBe('original');
    expect(summarize(assets[5], facts).editState).toBe('original');
    const layered = indexFacts([{ projectId: 'p2', nodes: [{ id: 'n', type: 'image-import', variants: [{ id: 'v', image: PNG_DATA, layers: [{}] }] }] }]);
    expect(summarize({ id: 'canvas:p2:n', name: 'x' }, layered)).toMatchObject({ editState: 'edited', editedBy: 'Layers over the picture' });
  });
  it('gives pixel size and bytes from meta, ingest, generations.json or the inline data', () => {
    // The stored picture's own bytes win over the ingest note.
    expect(summarize(assets[0], facts)).toMatchObject({ width: 158, height: 210, bytes: dataUrlBytes(PNG_DATA) });
    const fileOnly = indexFacts([{ projectId: 'p3', nodes: [{ id: 'n', type: 'image-import', variants: [
      { id: 'v', image: '/generated/imp-0123456789abcdef-a.webp', meta: { ingest: { width: 10, height: 20, bytes: 9144 } } }] }] }]);
    expect(summarize({ id: 'canvas:p3:n', name: 'a' }, fileOnly)).toMatchObject({ width: 10, height: 20, bytes: 9144 });
    expect(summarize(assets[2], facts)).toMatchObject({ width: 158, height: 210 });
    expect(summarize(assets[5], facts)).toMatchObject({ width: 1024, height: 1024 });
    expect(summarize(assets[1], facts).bytes).toBe(dataUrlBytes(PNG_DATA));
    expect(summarize(assets[6], facts).bytes).toBe(2048);
    expect(dataUrlBytes('data:image/png;base64,QUJD')).toBe(3);
  });
  it('counts facets with unknown models under the empty key', () => {
    const c = facetCounts(assets.map((a) => summarize(a, facts)));
    expect(c.models.get('')).toBe(3);
    expect(c.edit.edited + c.edit.original).toBe(assets.length);
  });
  it('reads pixel size from inline PNG / JPEG / WebP headers without decoding', () => {
    const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
      0, 0, 0x05, 0x00, 0, 0, 0x02, 0xd0, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(imageSizeFromDataUrl(`data:image/png;base64,${b64(png)}`)).toEqual({ width: 1280, height: 720 });
    const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x07, 0x80, 0x04, 0x38,
      ...Array(24).fill(0)];
    expect(imageSizeFromDataUrl(`data:image/jpeg;base64,${b64(jpeg)}`)).toEqual({ width: 1080, height: 1920 });
    // Gemini JPEGs: two ~64 KB APP11 (C2PA) segments before the SOF.
    const app11 = (n: number) => [0xff, 0xeb, (n + 2) >> 8, (n + 2) & 0xff, ...Array(n).fill(7)];
    const c2pa = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, ...app11(65016), ...app11(63661),
      0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x00, 0x05, 0x60, ...Array(24).fill(0)];
    expect(imageSizeFromDataUrl(`data:image/jpeg;base64,${b64(c2pa)}`)).toEqual({ width: 1376, height: 768 });
    const webp = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0,
      0, 0, 0, 0, 0xff, 0x03, 0x00, 0x7f, 0x02, 0x00, 0, 0];
    expect(imageSizeFromDataUrl(`data:image/webp;base64,${b64(webp)}`)).toEqual({ width: 1024, height: 640 });
    expect(imageSizeFromDataUrl('data:text/plain;base64,QUJD')).toBeUndefined();
    const sized = indexFacts([{ projectId: 'p4', nodes: [{ id: 'n', type: 'storyboard-frame', variants: [
      { id: 'v', image: `data:image/png;base64,${b64(png)}`, meta: { model: 'gemini-3.1-flash-image' } }] }] }]);
    expect(summarize({ id: 'canvas:p4:n', name: 'Frame' }, sized)).toMatchObject({ width: 1280, height: 720 });
  });
  it('a canvas import of a generations.json file takes that file\'s model', () => {
    const f = indexFacts([{ projectId: 'p5', nodes: [{ id: 'n', type: 'image-import', variants: [
      { id: 'v', image: PNG_DATA, meta: { imported: true, name: 'gen_a-computer_2026-03-20T02-47-18.png' } }] }] }],
    [{ model: 'imagen-4.0-generate-001', filePath: '/generated/gen_a-computer_2026-03-20T02-47-18.png' }]);
    expect(summarize({ id: 'canvas:p5:n', name: 'gen_a-computer_2026-03-20T02-47-18.png' }, f).model).toBe('imagen-4.0-generate-001');
  });
  it('file-name helpers stay narrow', () => {
    expect(modelFromFileName('nb3-0123456789abcdef-layers-2.png')).toBe(NB3_MODEL_ID);
    expect(modelFromFileName('gen_foo.png')).toBeUndefined();
    expect(editFromFileName('street_expanded_800x600.jpg')).toBe('Expanded');
    expect(editFromFileName('street.jpg')).toBeUndefined();
  });
});

describe('lineage — parents and children from recorded evidence only', () => {
  it('reads app-written name patterns', () => {
    expect(parentStemsFromName('Portrait_expanded_158x210_2.png')).toEqual([{ stem: 'portrait', via: 'file-name' }]);
    expect(parentStemsFromName('imp-9692c39d2841cc76-Portrait_resize_v1_2048x1152.webp'))
      .toEqual([{ stem: 'imp-9692c39d2841cc76-portrait', via: 'file-name' }]);
    expect(parentStemsFromName('imp-20b35566076b998b-Portrait-png-flattened.webp')).toEqual([{ stem: 'portrait', via: 'import-copy' }]);
    expect(parentStemsFromName('gen_a.png · flattened')[0]).toEqual({ stem: 'gen_a', via: 'file-name' });
    expect(parentStemsFromName('holiday.jpg')).toEqual([]);
  });
  const links = deriveLinks(assets, facts);
  const find = (p: string, c: string) => links.find((l) => l.parent === p && l.child === c);
  it('links via meta.from, wires, Expand source and file names, merging the evidence', () => {
    expect(find('canvas:p1:imp', 'canvas:p1:gen')?.via).toEqual(['made-from']);
    // A bare `_expanded_` stem is only a fallback: the wire + Expand source already name the parent.
    expect(find('canvas:p1:imp', 'canvas:p1:exp')?.via.sort()).toEqual(['source-file', 'wire']);
    const onlyName = deriveLinks([
      { id: 'a', name: 'street.jpg', path: '/imports/street.jpg' },
      { id: 'b', name: 'street_expanded_800x600.jpg', path: '/imports/street_expanded_800x600.jpg' },
    ], facts);
    expect(onlyName).toEqual([{ parent: 'a', child: 'b', via: ['file-name'] }]);
    expect(find('f-nb3', 'f-imp')?.via).toEqual(['import-copy']);
  });
  it('invents nothing: a wire from a non-picture node and an unrelated file give no link', () => {
    expect(links.some((l) => l.parent.includes('txt'))).toBe(false);
    expect(linkedIds(links).has('f-alone')).toBe(false);
    expect(linkedIds(links).has('f-gen')).toBe(false);
  });
  it('builds an indented family tree both ways and cuts cycles', () => {
    const t = familyTree('canvas:p1:imp', links);
    expect(t.ancestors).toEqual([]);
    expect(t.descendants.map((n) => n.assetId).sort()).toEqual(['canvas:p1:exp', 'canvas:p1:gen']);
    const up = familyTree('canvas:p1:exp', links);
    expect(up.ancestors.map((n) => n.assetId)).toEqual(['canvas:p1:imp']);
    const cyc = familyTree('a', [{ parent: 'a', child: 'b', via: ['wire'] }, { parent: 'b', child: 'a', via: ['wire'] }]);
    expect(cyc.descendants[0].assetId).toBe('b');
    expect(cyc.descendants[0].next[0]).toMatchObject({ assetId: 'a', repeat: true });
    const deep = familyTree('n0', Array.from({ length: 9 }, (_, i) => ({ parent: `n${i}`, child: `n${i + 1}`, via: ['wire' as const] })), 3);
    let node = deep.descendants[0]; let depth = 1;
    while (node.next.length) { node = node.next[0]; depth += 1; }
    expect(depth).toBe(3);
    expect(node.truncated).toBe(true);
  });
});

describe('assetFilters — one decision for every chip', () => {
  const s = (a: FactAsset) => ({ ...summarize(a, facts), kind: kindOf({ ...a, type: 'image' }) });
  const none = { model: null, edit: null, source: null, kind: null } as const;
  it('model / no-model / edit / kind filters', () => {
    const gen = assets[1]; const imp = assets[0]; const exp = assets[2];
    expect(matchesFilters(gen, s(gen), { ...none, model: 'gemini-3.1-flash-image' })).toBe(true);
    expect(matchesFilters(imp, s(imp), { ...none, model: 'gemini-3.1-flash-image' })).toBe(false);
    expect(matchesFilters(imp, s(imp), { ...none, model: NO_MODEL_FILTER })).toBe(true);
    expect(matchesFilters(gen, s(gen), { ...none, model: NO_MODEL_FILTER })).toBe(false);
    expect(matchesFilters(exp, s(exp), { ...none, edit: 'edited' })).toBe(true);
    expect(matchesFilters(exp, s(exp), { ...none, edit: 'original' })).toBe(false);
    expect(matchesFilters(exp, s(exp), { ...none, kind: 'PNG' })).toBe(true);
    expect(matchesFilters(exp, s(exp), { ...none, kind: 'JPG' })).toBe(false);
  });
  it('sources: generated, imported, remixed', () => {
    expect(sourcesOf(assets[1], s(assets[1])).has('ai-generated')).toBe(true);
    expect(sourcesOf(assets[4], s(assets[4])).has('imported')).toBe(true);
    expect(sourcesOf(assets[2], s(assets[2])).has('remixed')).toBe(true);
    expect(sourcesOf(assets[6], s(assets[6]))).toEqual(new Set(['imported']));
  });
  it('sorts newest / oldest / A–Z / largest', () => {
    const list = [{ id: 'a', name: 'b10', modifiedAt: 1 }, { id: 'b', name: 'b9', modifiedAt: 3 }, { id: 'c', name: 'A', modifiedAt: 2 }];
    const size: Record<string, number> = { a: 5, b: 1, c: 9 };
    const ids = (sort: 'recent' | 'oldest' | 'alpha' | 'size') => [...list].sort(compareAssets(sort, (x) => size[x.id])).map((x) => x.id);
    expect(ids('recent')).toEqual(['b', 'c', 'a']);
    expect(ids('oldest')).toEqual(['a', 'c', 'b']);
    expect(ids('alpha')).toEqual(['c', 'b', 'a']);
    expect(ids('size')).toEqual(['c', 'a', 'b']);
  });
});
