/**
 * W7 lane `graph` — D12 (refs port, wired text reaches the prompt, real Gemini ratios) and the catalog half of D13
 * (imageSize param on every image generator). Pure: no store, no network.
 */
import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIOS,
  IMAGE_SIZES,
  PICTURE_PORT_TYPES,
  PIPELINE_NODE_DEFS,
  buildPrompt,
  defaultParams,
  describeReferencePictures,
  linkCandidates,
  migrateLegacyParams,
  portsCompatible,
} from '@/lib/pipeline/catalog';
import {
  GEMINI_ASPECT_RATIOS,
  normalizeAspectRatio,
  normalizeImageSize,
} from '@/lib/pipeline/bananaModels';

const REFS_NODES = ['storyboard-frame', 'location-plate-gen', 'prop-design', 'keyframe-gen'] as const;
const def = (type: string) => {
  const d = PIPELINE_NODE_DEFS[type];
  if (!d) throw new Error(`missing node def ${type}`);
  return d;
};
const outPort = (type: string, id: string) => def(type).outputs.find((p) => p.id === id)!;
const inPort = (type: string, id: string) => def(type).inputs.find((p) => p.id === id)!;

describe('D12 · References port', () => {
  it.each(REFS_NODES)('%s has refs: image-set, multi, optional', (type) => {
    const refs = inPort(type, 'refs');
    expect(refs).toMatchObject({ type: 'image-set', multi: true, optional: true, label: 'References' });
  });

  it('Character Sheet → Storyboard Frames `refs` is accepted (the U10 wire)', () => {
    const sheet = outPort('character-sheet-gen', 'sheet');
    expect(sheet.type).toBe('image');
    expect(portsCompatible(sheet.type, inPort('storyboard-frame', 'refs').type)).toBe(true);
  });

  it.each([
    ['character-sheet-gen', 'sheet'], ['location-plate-gen', 'plate'], ['prop-design', 'prop'],
    ['image-import', 'image'], ['storyboard-frame', 'frame'], ['moodboard-gen', 'images'], ['moodboard-import', 'images'],
  ])('%s.%s wires into every refs port', (type, port) => {
    for (const target of REFS_NODES) expect(portsCompatible(outPort(type, port).type, inPort(target, 'refs').type)).toBe(true);
  });

  it('a picture still cannot land on a text/character port (existing semantics kept)', () => {
    expect(portsCompatible('image', 'character')).toBe(false);
    expect(portsCompatible('image', 'shotlist')).toBe(false);
    expect(portsCompatible('image', 'style')).toBe(false);
    expect(portsCompatible('character', 'image-set')).toBe(false);
  });

  it('dragging out of Character Sheet offers Storyboard Frames on its refs port', () => {
    const list = linkCandidates('image', 'input', 'world');
    expect(list.find((c) => c.type === 'storyboard-frame')?.portId).toBe('refs');
    expect(list.find((c) => c.type === 'location-plate-gen')?.portId).toBe('refs');
    expect(list.find((c) => c.type === 'prop-design')?.portId).toBe('refs');
  });
});

describe('D12 · wired text reaches the prompt', () => {
  const board = def('storyboard-frame');
  const params = { ...defaultParams(board), action: 'MARA climbs the lighthouse stairs' };

  it('Storyboard Frames includes wired Characters, Location and Style text', () => {
    const prompt = buildPrompt(board, params, {
      characters: 'Name: MARA\nAppearance: red coat, shaved head',
      location: 'Name: Lighthouse\nDescription: rusted spiral stairs',
      style: 'Art style: noir\nAlways avoid: lens flare',
      shotlist: '[{"shot":"1A"}]',
    });
    expect(prompt).toContain('Characters: Name: MARA');
    expect(prompt).toContain('red coat, shaved head');
    expect(prompt).toContain('Location: Name: Lighthouse');
    expect(prompt).toContain('rusted spiral stairs');
    expect(prompt).toContain('Look: Art style: noir');
    expect(prompt).toContain('Always avoid: lens flare');
    expect(prompt).toContain('Shot list: [{"shot":"1A"}]');
  });

  it('unwired ports leave no dangling labels', () => {
    const prompt = buildPrompt(board, params, {});
    expect(prompt).not.toMatch(/Characters:|Location:|Look:|Shot list:/);
    expect(prompt).toContain('MARA climbs the lighthouse stairs');
    expect(prompt).not.toMatch(/\.\s*\./);
  });

  it('picture text (model chatter on refs) never enters the prompt', () => {
    const prompt = buildPrompt(board, params, { refs: 'Here is your character sheet!' });
    expect(prompt).not.toContain('Here is your character sheet');
  });

  it('every non-picture input of every AI node reaches its prompt (P-graph-7 regression)', () => {
    const misses: string[] = [];
    for (const d of Object.values(PIPELINE_NODE_DEFS)) {
      if (!d.execution.startsWith('banana') || d.type === 'script-gen') continue; // script-gen has its own builder
      for (const input of d.inputs) {
        if (PICTURE_PORT_TYPES.includes(input.type)) continue;
        const marker = `ZZ_${d.type}_${input.id}_ZZ`;
        const prompt = buildPrompt(d, defaultParams(d), { [input.id]: marker });
        if (!prompt.includes(marker)) misses.push(`${d.type}.${input.id}`);
      }
    }
    expect(misses).toEqual([]);
  });

  it('explicit template placement wins over the appended fallback (no duplicates)', () => {
    const prompt = buildPrompt(board, params, { characters: 'ONLY_ONCE' });
    expect(prompt.split('ONLY_ONCE').length - 1).toBe(1);
  });

  it('a template that forgets a port still gets it appended with the port label', () => {
    const fake = { ...board, promptTemplate: 'Frame {shotNumber}.' };
    expect(buildPrompt(fake, { shotNumber: '2B' }, { location: 'harbour at night' }))
      .toBe('Frame 2B. Location: harbour at night.');
  });

  it('{__input_x|N} clips long wired text; substituted text is not re-parsed', () => {
    const sketch = def('sketch-gen');
    const longScript = `${'a'.repeat(5000)}`;
    const prompt = buildPrompt(sketch, defaultParams(sketch), { script: longScript, prompt: 'see {subject} literally' });
    expect(prompt).toContain('a'.repeat(3990));
    expect(prompt).not.toContain('a'.repeat(4001));
    expect(prompt).toContain('see {subject} literally');
  });

  it('Key Visual sends its Avoid field and wired palette', () => {
    const kv = def('keyframe-gen');
    const prompt = buildPrompt(kv, { ...defaultParams(kv), negative: 'watermark' }, { palette: '#112233, #ffaa00' });
    expect(prompt).toContain('Avoid: watermark.');
    expect(prompt).toContain('Palette: #112233, #ffaa00');
  });

  it('labels the reference pictures in send order', () => {
    expect(describeReferencePictures([
      { title: 'Character Sheet — MARA', portLabel: 'References', sourceType: 'character-sheet-gen' },
      { title: 'Scout photo', portLabel: 'References', sourceType: 'image-import' },
      { title: 'Mystery', portLabel: 'References' },
    ])).toBe('Reference pictures, in order: 1) Character Sheet — MARA (character identity — keep the face, hair and costume); 2) Scout photo (reference photo); 3) Mystery (references).');
    expect(describeReferencePictures([])).toBe('');
  });
});

describe('D12 · aspect ratios are the ones Gemini accepts', () => {
  it('the option list is exactly the Gemini set', () => {
    expect(ASPECT_RATIOS.map((o) => o.value).sort()).toEqual([...GEMINI_ASPECT_RATIOS].sort());
    expect(ASPECT_RATIOS.find((o) => o.value === '21:9')?.label).toContain('≈2.39:1 scope');
  });

  it('every aspect param in the catalog uses supported values and defaults', () => {
    for (const d of Object.values(PIPELINE_NODE_DEFS)) {
      for (const p of d.params) {
        if (p.widget !== 'aspect' || p.id !== 'aspectRatio') continue;
        expect((GEMINI_ASPECT_RATIOS as readonly string[]).includes(String(p.default)), `${d.type} default`).toBe(true);
      }
    }
  });

  it.each([
    ['2.39:1', '21:9'], ['2.35:1', '21:9'], ['1.85:1', '16:9'], ['16:9', '16:9'], ['9:16', '9:16'],
    ['1.33:1', '4:3'], ['16x10', '3:2'], ['', undefined], ['wide', undefined], [42, undefined],
  ])('normalizeAspectRatio(%j) → %j', (input, expected) => {
    expect(normalizeAspectRatio(input)).toBe(expected);
  });

  it('migrateLegacyParams maps an old saved ratio and leaves good params untouched', () => {
    const old = { aspectRatio: '2.39:1', action: 'x' };
    expect(migrateLegacyParams('storyboard-frame', old)).toEqual({ aspectRatio: '21:9', action: 'x' });
    const good = { aspectRatio: '3:4' };
    expect(migrateLegacyParams('storyboard-frame', good)).toBe(good);
    const noAspect = { aspectRatio: 'whatever' };
    expect(migrateLegacyParams('script-gen', noAspect)).toBe(noAspect);
  });
});

describe('D13 · output quality param', () => {
  const generators = Object.values(PIPELINE_NODE_DEFS).filter((d) => d.execution === 'banana-image');

  it('every banana image generator offers imageSize 1K/2K/4K, default 1K', () => {
    expect(generators.length).toBeGreaterThanOrEqual(8);
    for (const d of generators) {
      const p = d.params.find((x) => x.id === 'imageSize');
      expect(p, d.type).toBeTruthy();
      expect(p!.default).toBe('1K');
      // R16 GN-9: Generate also lists 8K (Nano Banana 3 only — the plan sends 4K for Nano Banana 2).
      const want = IMAGE_SIZES.map((o) => o.value);
      // R17 OPTIONS (GX-9/L6): Generate also lists 512 (NB2 only).
      expect(p!.options?.map((o) => o.value)).toEqual(d.type === 'generate' ? ['512', ...want, '8K'] : want);
    }
  });

  it('the dead Key Visual "Detail level" is gone', () => {
    expect(def('keyframe-gen').params.some((p) => p.id === 'quality')).toBe(false);
  });

  it.each([['2k', '2K'], ['4K', '4K'], [2048, '2K'], [1024, '1K'], ['8K', undefined], [null, undefined]])(
    'normalizeImageSize(%j) → %j', (input, expected) => {
      expect(normalizeImageSize(input)).toBe(expected);
    },
  );
});
