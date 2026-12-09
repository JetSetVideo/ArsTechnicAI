/**
 * W10 lane `import` — pure detection + description rules (lib/import/importKinds.ts) and best-effort PDF text
 * (lib/import/pdfText.ts). No network, no store.
 */
import { describe, expect, it } from 'vitest';
import zlib from 'zlib';
import {
  autoTitleFor, classifyFile, csvRowCount, fileKindOf, fitsNode, formatBytes, formatDuration, importSummary,
  importTitle, isAutoTitle, kindNoun, nodeKindFor, pickLine, planImport, skippedLine, sortFiles,
} from '@/lib/import/importKinds';
import { contentText, extractPdfText } from '@/lib/import/pdfText';
import { IMPORT_KIND_PORT } from '@/lib/pipeline/nodes/import';

const f = (name: string, extra: Partial<{ type: string; size: number; webkitRelativePath: string }> = {}) => ({ name, size: 10, ...extra });

describe('classifyFile', () => {
  it('detects every kind by extension (case-insensitive)', () => {
    const cases: [string, string, string][] = [
      ['a.PNG', 'picture', 'PNG'], ['b.jpeg', 'picture', 'JPG'], ['c.heic', 'picture', 'HEIC'],
      ['d.mp4', 'video', 'MP4'], ['e.MOV', 'video', 'MOV'], ['f.wav', 'audio', 'WAV'], ['g.mp3', 'audio', 'MP3'],
      ['h.txt', 'document', 'TXT'], ['i.md', 'document', 'MD'], ['j.markdown', 'document', 'MD'], ['k.csv', 'document', 'CSV'],
      ['l.pdf', 'document', 'PDF'], ['m.obj', '3d', 'OBJ'], ['n.glb', '3d', 'GLB'], ['o.stl', '3d', 'STL'],
    ];
    for (const [name, kind, format] of cases) expect(classifyFile(f(name)), name).toEqual({ kind, format });
  });

  it('falls back on the mime type when the extension is unknown', () => {
    expect(classifyFile(f('scan', { type: 'image/png' }))).toEqual({ kind: 'picture', format: 'FILE' });
    expect(classifyFile(f('clip', { type: 'video/mp4' }))).toMatchObject({ kind: 'video' });
    expect(classifyFile(f('notes', { type: 'text/plain' }))).toMatchObject({ kind: 'document' });
    // …but never for a known-unsupported extension: a .psd says image/… and no reader here opens it.
    expect(classifyFile(f('mockup.psd', { type: 'image/vnd.adobe.photoshop' }))).toEqual({ skip: '.psd not supported' });
  });

  it('says why a file is skipped', () => {
    expect(classifyFile(f('.DS_Store'))).toEqual({ skip: 'hidden file' });
    expect(classifyFile(f('x.png', { webkitRelativePath: 'Shop/.git/x.png' }))).toEqual({ skip: 'hidden folder' });
    expect(classifyFile(f('a.xyz'))).toEqual({ skip: '.xyz not supported' });
    expect(classifyFile(f('README'))).toEqual({ skip: 'unknown type' });
    expect(classifyFile(f('a.txt', { size: 0 }))).toEqual({ skip: 'empty file' });
    expect(classifyFile(f('big.pdf', { size: 60 * 1024 * 1024 }))).toEqual({ skip: 'too large (max 50 MB)' });
  });
});

describe('planImport — mixed folder → one group per kind + skipped', () => {
  it('groups in kind order, files in natural folder order, and lists the skipped', () => {
    const files = [
      f('SKU10.png', { webkitRelativePath: 'W50/SKU10.png' }), f('SKU2.png', { webkitRelativePath: 'W50/SKU2.png' }),
      f('SKU2_spec.pdf', { webkitRelativePath: 'W50/SKU2_spec.pdf' }), f('clip.mp4', { webkitRelativePath: 'W50/clip.mp4' }),
      f('.DS_Store', { webkitRelativePath: 'W50/.DS_Store' }), f('notes.txt', { webkitRelativePath: 'W50/notes.txt' }),
      f('model.obj', { webkitRelativePath: 'W50/model.obj' }), f('x.psd', { webkitRelativePath: 'W50/x.psd' }),
      f('take.wav', { webkitRelativePath: 'W50/take.wav' }),
    ];
    const plan = planImport(files);
    expect(plan.groups.map((g) => [g.kind, g.files.map((x) => x.name)])).toEqual([
      ['picture', ['SKU2.png', 'SKU10.png']],
      ['video', ['clip.mp4']],
      ['audio', ['take.wav']],
      ['document', ['notes.txt', 'SKU2_spec.pdf']],
      ['3d', ['model.obj']],
    ]);
    expect(plan.skipped).toEqual([
      { name: 'W50/.DS_Store', reason: 'hidden file' },
      { name: 'W50/x.psd', reason: '.psd not supported' },
    ]);
    expect(skippedLine(plan.skipped)).toBe('skipped 2 (1 hidden file, 1 .psd not supported)');
  });

  it('sortFiles is natural (IMG_2 before IMG_10)', () => {
    expect(sortFiles([f('IMG_10.png'), f('IMG_2.png'), f('IMG_1.png')]).map((x) => x.name)).toEqual(['IMG_1.png', 'IMG_2.png', 'IMG_10.png']);
  });

  it('empty and all-skipped picks', () => {
    expect(planImport([])).toEqual({ groups: [], skipped: [] });
    expect(planImport([f('.hidden')]).groups).toEqual([]);
    expect(skippedLine([])).toBe('');
  });
});

describe('node kind, port, title', () => {
  it('pictures: 1 → picture, 2+ → pictures; every node kind maps to the contract port type', () => {
    expect(nodeKindFor('picture', 1)).toBe('picture');
    expect(nodeKindFor('picture', 40)).toBe('pictures');
    expect(nodeKindFor('document', 3)).toBe('document');
    expect(IMPORT_KIND_PORT[nodeKindFor('picture', 40)]).toBe('image-set');
    expect(IMPORT_KIND_PORT[nodeKindFor('document', 1)]).toBe('text');
    expect(IMPORT_KIND_PORT[nodeKindFor('3d', 1)]).toBe('3d');
    expect(fileKindOf('pictures')).toBe('picture');
    expect(fileKindOf('')).toBeNull();
    expect(fileKindOf('bogus')).toBeNull();
  });

  it('fitsNode: an empty node takes anything, a typed node only its kind', () => {
    expect(fitsNode(undefined, 'video')).toBe(true);
    expect(fitsNode('pictures', 'picture')).toBe(true);
    expect(fitsNode('picture', 'document')).toBe(false);
  });

  it('title = the file name, or "Import · N <kind>"', () => {
    expect(importTitle('picture', ['Shop/SKU101.png'])).toBe('SKU101.png');
    expect(importTitle('picture', Array.from({ length: 40 }, (_, i) => `p${i}.png`))).toBe('Import · 40 pictures');
    expect(importTitle('document', ['a.txt', 'b.pdf'])).toBe('Import · 2 documents');
    expect(importTitle('3d', ['a.obj', 'b.glb'])).toBe('Import · 2 3D models');
    expect(importTitle('audio', [])).toBe('Import');
    expect(kindNoun('audio', 1)).toBe('1 audio file');
    expect(pickLine({ picture: 4, document: 2, video: 0 })).toBe('4 pictures · 2 documents');
  });

  it('auto titles: a user rename wins', () => {
    const vs = [{ label: 'b.png', meta: { name: 'b.png' } }, { label: 'a.png', meta: { name: 'a.png' } }];
    expect(autoTitleFor('picture', vs)).toBe('Import · 2 pictures');
    expect(autoTitleFor('picture', vs.slice(1))).toBe('a.png');
    expect(isAutoTitle('Import', {})).toBe(true);
    expect(isAutoTitle('a.png', { autoTitle: 'a.png' })).toBe(true);
    expect(isAutoTitle('Shop refs', { autoTitle: 'a.png' })).toBe(false);
  });
});

describe('importSummary — what the card face shows', () => {
  it('pictures: counts per format, ORIGINAL px size, original kept, skipped line, pick line', () => {
    const s = importSummary({
      params: { kind: 'pictures', skipped: [{ name: '.DS_Store', reason: 'hidden file' }], pick: { picture: 3, document: 1 } },
      activeVariantId: 'v2',
      variants: [
        { id: 'v1', image: '/generated/imp-a.webp', label: 'a.png', meta: { name: 'a.png', width: 2048, height: 1365, originalWidth: 6000, originalHeight: 4000 } },
        { id: 'v2', image: '/generated/imp-b.webp', label: 'b.png', meta: { name: 'b.png', width: 800, height: 600 } },
        { id: 'v3', image: '/generated/imp-c.webp', label: 'c.jpg', meta: { name: 'c.jpg', width: 10, height: 10 } },
      ],
    });
    expect(s).toMatchObject({
      kind: 'picture', count: 3, formats: '2 PNG · 1 JPG', size: '800 × 600 px', originalKept: true,
      skipped: 'skipped 1 (1 hidden file)', pick: '3 pictures · 1 document', unread: 0,
    });
    const first = importSummary({ params: { kind: 'pictures' }, variants: [
      { id: 'v1', image: 'x', label: 'a.png', meta: { name: 'a.png', width: 2048, height: 1365, originalWidth: 6000, originalHeight: 4000 } },
    ] });
    expect(first.size).toBe('6000 × 4000 px');
  });

  it('documents / video / audio / 3d / empty', () => {
    const doc = importSummary({ params: { kind: 'document' }, variants: [
      { id: 'd1', text: 'hello', label: 'spec.pdf', meta: { format: 'pdf', pages: 2, chars: 1234, textStatus: 'read' } },
      { id: 'd2', label: 'scan.pdf', meta: { format: 'pdf', pages: 1, textStatus: 'unread' } },
    ] });
    expect(doc).toMatchObject({ kind: 'document', formats: '2 PDF', size: '2 pages · 1,234 characters', unread: 1, originalKept: false });
    expect(importSummary({ params: { kind: 'video' }, variants: [{ label: 'c.mp4', meta: { format: 'mp4', width: 320, height: 240, durationSec: 2, bytes: 52_000 } }] }).size)
      .toBe('320 × 240 px · 0:02 · 51 KB');
    expect(importSummary({ params: { kind: 'audio' }, variants: [{ label: 't.wav', meta: { format: 'wav', durationSec: 65.4, bytes: 3 * 1024 * 1024 } }] }).size)
      .toBe('1:05 · 3.0 MB');
    expect(importSummary({ params: { kind: '3d' }, variants: [{ label: 'm.obj', meta: { format: 'obj', bytes: 900 } }] }))
      .toMatchObject({ kind: '3d', formats: '1 OBJ', size: '900 B' });
    expect(importSummary({ params: {}, variants: [] })).toMatchObject({ kind: null, count: 0, skipped: '', pick: '' });
  });

  it('format helpers', () => {
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(undefined)).toBe('');
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2.0 GB');
    expect(csvRowCount('sku,name\nSKU1,"Lamp\nwith newline"\nSKU2,Desk\n\n')).toBe(3);
    expect(csvRowCount('a,b\r\n1,2\r\n')).toBe(2);
  });
});

// ── PDF text ────────────────────────────────────────────────────────────────

/** Minimal valid-enough PDF: one page per content stream. */
function pdf(contents: (string | Buffer)[], opts: { flate?: boolean; extra?: string[] } = {}): Buffer {
  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let n = 3;
  const kids: string[] = [];
  for (const c of contents) {
    const raw = typeof c === 'string' ? Buffer.from(c, 'latin1') : c;
    const data = opts.flate ? zlib.deflateSync(raw) : raw;
    const contentId = n++; const pageId = n++;
    kids.push(`${pageId} 0 R`);
    parts.push(Buffer.from(`${contentId} 0 obj\n<< /Length ${data.length}${opts.flate ? ' /Filter /FlateDecode' : ''} >>\nstream\n`, 'latin1'), data,
      Buffer.from(`\nendstream\nendobj\n${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${contentId} 0 R >>\nendobj\n`, 'latin1'));
  }
  for (const x of opts.extra ?? []) parts.push(Buffer.from(x, 'latin1'));
  parts.push(Buffer.from(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

describe('extractPdfText — best effort, never invents text', () => {
  it('reads Tj / TJ / quote operators, line moves and kerning gaps', () => {
    const r = extractPdfText(pdf([
      'BT /F1 12 Tf 72 720 Td (SKU101 spec sheet) Tj 0 -14 Td [(Capacity:) -300 (20000 mAh)] TJ T* (CE \\(EU\\) marked) Tj ET',
      'BT (Page two) Tj ET',
    ]));
    expect(r.status).toBe('read');
    expect(r.pages).toBe(2);
    // Pages are separated by a blank line.
    expect(r.text).toBe('SKU101 spec sheet\nCapacity: 20000 mAh\nCE (EU) marked\n\nPage two');
  });

  it('inflates FlateDecode streams', () => {
    const r = extractPdfText(pdf(['BT (Compressed words) Tj ET'], { flate: true }));
    expect(r).toEqual({ text: 'Compressed words', pages: 1, status: 'read' });
  });

  it('maps CID hex strings through the ToUnicode CMap', () => {
    const cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n'
      + '2 beginbfchar\n<0001> <0048>\n<0002> <0069>\nendbfchar\n1 beginbfrange\n<0010> <0012> <0041>\nendbfrange\nendcmap end end';
    const extra = [`9 0 obj\n<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream\nendobj\n`];
    const r = extractPdfText(pdf(['BT /F1 12 Tf <00010002> Tj 0 -14 Td <001000110012> Tj ET'], { extra }));
    expect(r.text).toBe('Hi\nABC');
    expect(r.status).toBe('read');
  });

  it('a picture-only PDF (scan) and junk come back unread, with no text', () => {
    const scan = pdf(['q 612 0 0 792 0 0 cm /Im0 Do Q']);
    expect(extractPdfText(scan)).toEqual({ text: '', pages: 1, status: 'unread' });
    expect(extractPdfText(Buffer.from('not a pdf at all'))).toEqual({ text: '', pages: 0, status: 'unread' });
    // Garbage glyph codes without a CMap are refused rather than shown as mojibake.
    expect(extractPdfText(pdf(['BT <01020304050607> Tj ET'])).status).toBe('unread');
  });

  it('contentText handles octal escapes and nested parentheses', () => {
    expect(contentText('BT (caf\\351 \\(ok\\) (nested)) Tj ET')).toBe('café (ok) (nested)\n');
  });
});
