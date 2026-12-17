// R14 lane STUDIO-BRIDGE — Home studio → Character Bible graph (CB-06), recipes as presets + Safe mode, saved
// bibles as files (CB-12), Cast dialog (CB-11), lineup (CB-07).
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  ASSET_CREATOR_DEFAULTS, WORKFLOW_RECIPES, applyRecipe, bibleToStudio, changedFields, compileAssetCreatorToBlueprint,
  identityLockOf, parseAges, studioFromRecord, studioRecordForSave, studioToBible, viewShots, type AssetCreatorData,
} from '@/lib/assets/assetCreatorGraph';
import {
  bibleFileProblems, bibleSlug, isSavedBibleId, newSavedBibleId, parseSavedBible, savedBibleFileName, savedBibleIdOf, summaryOf,
} from '@/lib/assets/bibleFiles';
import { castLineupMembers, castProblems, castRowBible, castToBlueprint, newCastRow, parseHeightCm } from '@/components/home/cast/castModel';
import { aiPassBlueprint, lineupMembersOf, lineupPictureOf } from '@/components/workshop/lineup/lineupModel';
import { composeLineup } from '@/pages/api/bibles/lineup';
import { BIBLE_NODE_TYPE, compileBible, emptyBible, lineupLayout, lineupRatioError, normalizeBible } from '@/lib/bible';
import type { PipelineNode } from '@/types/pipeline';

const PIC = (n: number) => `/generated/imp-00000000000000${String(n).padStart(2, '0')}-mara-${n}.webp`;

const MARA: AssetCreatorData = {
  ...ASSET_CREATOR_DEFAULTS,
  assetKind: 'character',
  assetName: 'Mara Voss',
  prompt: 'freckled, wind-blown look',
  character: {
    ...ASSET_CREATOR_DEFAULTS.character,
    age: '',
    clothes: 'yellow raincoat',
    voice: 'low, calm',
    distinguishingMarks: 'freckles across the nose; left eyebrow scar; green eyes',
  },
  refFiles: [1, 2, 3].map((n) => ({ url: PIC(n), name: `mara-${n}.png`, width: 800, height: 1000 })),
  voiceFiles: [{ url: '/generated/imp-00000000000000aa-mara-voice.wav', name: 'mara-voice.wav', durationSec: 14, format: 'wav' }],
  heightCm: 172,
  build: 'athletic',
  ages: '20, 45, 70',
  looks: 'Natural, Smoky',
  boardLayout: 'turnaround',
  aspectPreset: '3:2',
  imageCount: 4,
  anglePreset: 'turnaround-8',
  lightSetups: ['rembrandt', 'low-key'],
  selectedStyles: ['Watercolor Study'],
};

const node = (id: string, params: Record<string, unknown>, type = BIBLE_NODE_TYPE): PipelineNode =>
  ({ id, type, title: String(params.name ?? id), params, variants: [], activeVariantId: null, status: 'idle', x: 0, y: 0 } as unknown as PipelineNode);

describe('studioToBible (CB-06: one bible, every fact)', () => {
  it('carries all refs (3/3, hero first), height, build, ages, looks, identity lock and voice samples', () => {
    const b = studioToBible(MARA);
    expect(b.name).toBe('Mara Voss');
    expect(b.refs.map((r) => r.url)).toEqual([PIC(1), PIC(2), PIC(3)]);
    expect(b.heroRefId).toBe(b.refs[0].id);
    expect(b.refs.every((r) => r.source === 'studio')).toBe(true);
    expect(b.heightCm).toBe(172);
    expect(b.build).toBe('athletic');
    expect(b.ageYears).toBe(20);
    expect(b.ageStages.map((a) => a.years)).toEqual([20, 45, 70]);
    expect(b.looks.map((l) => l.name)).toEqual(['Natural', 'Smoky']);
    expect(b.looks[0].wardrobe).toBe('yellow raincoat');
    expect(b.identityLock).toEqual(['freckles across the nose', 'left eyebrow scar', 'green eyes']);
    expect(b.voice.samples).toHaveLength(1);
    expect(b.voice.style).toBe('low, calm');
    // No empty clauses reach a prompt; the bible survives a JSON round-trip (CB-05).
    const text = compileBible(b).text;
    expect(text).toContain('20 years old');
    expect(text).toContain('yellow raincoat');
    expect(text).not.toMatch(/, years old|Wearing \.|Pose: \./);
    expect(normalizeBible(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });

  it('never stores data URLs and dedupes extra refs', () => {
    const b = studioToBible(MARA, ['data:image/png;base64,AAAA', PIC(2), '/generated/imp-00000000000000ff-x.webp']);
    expect(b.refs.map((r) => r.url)).toEqual([PIC(1), PIC(2), PIC(3), '/generated/imp-00000000000000ff-x.webp']);
  });

  it('only sets what was typed (empty studio → no height, no age, no looks)', () => {
    const b = studioToBible({ ...ASSET_CREATOR_DEFAULTS, assetName: 'Kid' });
    expect(b.heightCm).toBeUndefined();
    expect(b.ageYears).toBeUndefined();
    expect(b.looks).toEqual([]);
    expect(b.refs).toEqual([]);
  });

  it('parses ages and identity lock lists', () => {
    expect(parseAges('20, 45 and 70, 45, 300')).toEqual([20, 45, 70]);
    expect(identityLockOf('a, b, c')).toEqual(['a', 'b', 'c']);
    expect(identityLockOf('a, still a; b')).toEqual(['a, still a', 'b']);
  });
});

describe('compileAssetCreatorToBlueprint (CB-06: bible card + boards, no image-import)', () => {
  const hasInput = (type: string, port: string) => port === 'character' && (type === 'light-room' || type === 'camera-angle');
  const bp = compileAssetCreatorToBlueprint(MARA, { hasInput, now: 1 });
  const byModule = (m: string) => bp.nodes.filter((n) => n.moduleId === m);

  it('builds ONE Character with params.bible + Style DNA + Sheet (3:2 ×4) + Camera Angle ×8 + Light Room ×2', () => {
    expect(bp.id).toBe('bp-asset-creator-1');
    expect(bp.nodes.map((n) => n.moduleId)).not.toContain('image-import');
    expect(byModule(BIBLE_NODE_TYPE)).toHaveLength(1);
    const bible = byModule(BIBLE_NODE_TYPE)[0].parameters.bible as ReturnType<typeof studioToBible>;
    expect(bible.refs).toHaveLength(3);
    expect(bible.heightCm).toBe(172);
    expect(byModule('style-dna')).toHaveLength(1);
    const sheet = byModule('character-sheet-gen')[0];
    expect(sheet.parameters).toMatchObject({ layout: 'turnaround', aspectRatio: '3:2', variantCount: 4 });
    const cam = byModule('camera-angle')[0];
    expect((cam.parameters.angles as unknown[]).length).toBe(8);
    const lights = byModule('light-room');
    expect(lights.map((l) => l.parameters.setup)).toEqual(['rembrandt', 'low-key']);
    expect(String(lights[0].parameters.notes)).toMatch(/^Rembrandt lighting/);
  });

  it('wires the Character into Sheet, Camera Angle and every Light Room when they take a character', () => {
    const into = (to: string) => bp.connections.filter((c) => c.toNodeId === to).map((c) => `${c.fromNodeId}.${c.fromPort}>${c.toPort}`);
    expect(into('ac-sheet')).toEqual(expect.arrayContaining(['ac-character.character>character', 'ac-style.style>style']));
    expect(into('ac-angles')).toEqual(expect.arrayContaining(['ac-sheet.sheet>image', 'ac-character.character>character']));
    expect(into('ac-light-rembrandt')).toContain('ac-character.character>character');
    const noChar = compileAssetCreatorToBlueprint(MARA, { now: 1 });
    expect(noChar.connections.some((c) => c.toNodeId.startsWith('ac-light') && c.toPort === 'character')).toBe(false);
  });

  it('a single front view adds no Camera Angle; Restore adds Upscale', () => {
    const one = compileAssetCreatorToBlueprint({ ...MARA, anglePreset: 'front', lightSetups: [], restore: { ...MARA.restore, enabled: true } }, { now: 2 });
    expect(one.nodes.map((n) => n.moduleId).sort()).toEqual(['character-profile', 'character-sheet-gen', 'style-dna', 'upscale']);
  });

  it('view shots follow the bible views (yaw −180…180)', () => {
    const yaws = viewShots(['front', 'left', 'back', 'right']).map((s) => s.yaw);
    expect([yaws[0], yaws[1], Math.abs(yaws[2]), yaws[3]]).toEqual([0, 90, 180, -90]);
  });
});

describe('recipes are presets; Safe mode changes only empty fields (diff measured)', () => {
  const recipe = WORKFLOW_RECIPES.find((r) => r.id === 'character-turnaround')!;

  it('Safe (fill-empty): fields the user set are kept and reported; untouched ones are filled', () => {
    const user: AssetCreatorData = { ...MARA, aspectPreset: '4:5', lighting: 'rembrandt', selectedStyles: ['Ink & Wash'] };
    const touched = new Set(['aspectPreset', 'lighting', 'selectedStyles', 'lightSetups']);
    const { next, changed, kept } = applyRecipe(user, recipe, 'fill-empty', touched);
    expect(next.aspectPreset).toBe('4:5');
    expect(next.lighting).toBe('rembrandt');
    expect(next.selectedStyles).toEqual(['Ink & Wash']);
    expect(next.lightSetups).toEqual(['rembrandt', 'low-key']);
    expect(kept.sort()).toEqual(['aspectPreset', 'lightSetups', 'lighting', 'selectedStyles']);
    // Measured diff = exactly what the recipe reported as changed; nothing outside the recipe moved.
    expect(changedFields(user, next).sort()).toEqual([...changed].sort());
    for (const f of changedFields(user, next)) expect(touched.has(f)).toBe(false);
  });

  it('Replace: every recipe field takes the preset value; Safe on an untouched studio equals Replace', () => {
    const replaced = applyRecipe(MARA, recipe, 'replace').next;
    expect(replaced.aspectPreset).toBe('16:9');
    expect(replaced.lightSetups).toEqual(['flat']);
    expect(applyRecipe(MARA, recipe, 'fill-empty', new Set()).next).toEqual(replaced);
    expect(replaced.assetName).toBe('Mara Voss');
    expect(replaced.prompt).toBe(MARA.prompt);
  });

  it('every recipe only names studio fields and valid bible ids', () => {
    for (const r of WORKFLOW_RECIPES) {
      for (const key of Object.keys(r.patch)) expect(key in ASSET_CREATOR_DEFAULTS).toBe(true);
      for (const l of r.patch.lightSetups ?? []) expect(['flat', 'three-point', 'rembrandt', 'butterfly', 'split', 'high-key', 'low-key', 'rim']).toContain(l);
    }
  });
});

describe('saved bibles as files (CB-12)', () => {
  it('names, ids and guards', () => {
    expect(bibleSlug('Mára Voss!')).toBe('mara-voss');
    const id = newSavedBibleId(() => 0.5);
    expect(isSavedBibleId(id)).toBe(true);
    const file = savedBibleFileName('Mara Voss', id);
    expect(file).toBe(`bible-mara-voss-${id}.json`);
    expect(savedBibleIdOf(file)).toBe(id);
    expect(savedBibleIdOf('imp-123.webp')).toBeNull();
    expect(() => savedBibleFileName('x', '../etc')).toThrow();
  });

  it('refuses data URLs / paths; round-trips the bible and the studio record', () => {
    const bible = studioToBible(MARA);
    expect(bibleFileProblems(bible)).toEqual([]);
    expect(bibleFileProblems({ ...bible, refs: [{ ...bible.refs[0], url: 'data:image/png;base64,AA', name: 'x.png' }] })).toEqual(['x.png']);
    expect(bibleFileProblems({ ...bible, refs: [{ ...bible.refs[0], url: '/generated/../secret', name: 'y' }] })).toEqual(['y']);
    const raw = JSON.stringify({ v: 1, id: 'abcdef123456', name: 'Mara Voss', owner: 'local', savedAt: 5, bible, studio: studioRecordForSave(MARA) });
    const saved = parseSavedBible(raw)!;
    expect(saved.bible).toEqual(bible);
    expect(studioFromRecord(saved.studio!)).toEqual({ ...MARA, inlineReferenceUrls: [], referenceAssetIds: [] });
    expect(summaryOf(saved)).toMatchObject({ refs: 3, voices: 1, heightCm: 172, hero: PIC(1) });
    expect(parseSavedBible('{"id":"x"}')).toBeNull();
  });

  it('a bible without a studio record loads back with every bible field', () => {
    const bible = studioToBible(MARA);
    const back = studioToBible(bibleToStudio(bible));
    expect(back.refs.map((r) => r.url)).toEqual(bible.refs.map((r) => r.url));
    expect([back.heightCm, back.build, back.ageStages.map((a) => a.years), back.looks.map((l) => l.name), back.identityLock, back.voice.samples.length])
      .toEqual([172, 'athletic', [20, 45, 70], ['Natural', 'Smoky'], bible.identityLock, 1]);
  });
});

describe('Cast dialog (CB-11)', () => {
  const rows = [
    { ...newCastRow(0), name: 'Pip', heightCm: '120', age: '8' },
    { ...newCastRow(1), name: 'Mara Voss', heightCm: "5'5\"", age: '20', wardrobe: 'yellow raincoat' },
    { ...newCastRow(2), name: 'Gunnar', heightCm: '195 cm', age: '50' },
  ];

  it('parses heights in cm or ft/in and reports bad rows in plain words', () => {
    expect([parseHeightCm('172'), parseHeightCm('5′8″'), parseHeightCm("6'"), parseHeightCm('300'), parseHeightCm('')]).toEqual([172, 173, 183, null, null]);
    expect(castProblems(rows)).toEqual([]);
    expect(castProblems([{ ...newCastRow(0), heightCm: '300' }, { ...newCastRow(1), name: 'pip' }, { ...newCastRow(2), name: 'Pip' }]))
      .toEqual(['Row 1: name is empty', 'Row 1: height 300 is not between 40 and 250 cm', 'Row 3: Pip is already in the cast']);
  });

  it('three rows → three bibles + ONE Generate whose characters input takes the cast', () => {
    const bp = castToBlueprint(rows, { now: 7 });
    expect(bp.id).toBe('bp-cast-7');
    const chars = bp.nodes.filter((n) => n.moduleId === BIBLE_NODE_TYPE);
    expect(chars.map((c) => (c.parameters.bible as { heightCm: number }).heightCm)).toEqual([120, 165, 195]);
    expect(chars.map((c) => (c.parameters.bible as { ageYears: number }).ageYears)).toEqual([8, 20, 50]);
    expect(castRowBible(rows[1]).looks[0].wardrobe).toBe('yellow raincoat');
    const intoGen = bp.connections.filter((c) => c.toNodeId === 'cast-generate');
    expect(intoGen.filter((c) => c.toPort === 'characters').map((c) => c.fromNodeId)).toEqual(chars.map((c) => c.id));
    expect(intoGen.some((c) => c.toPort === 'prompt')).toBe(true);
    expect(castLineupMembers(rows).map((m) => m.heightCm)).toEqual([120, 165, 195]);
  });
});

describe('lineup (CB-07)', () => {
  it('layout heights are exactly proportional (≤ 2 %)', () => {
    const l = lineupLayout([{ id: 'a', name: 'Pip', heightCm: 120 }, { id: 'b', name: 'Mara', heightCm: 165 }, { id: 'c', name: 'Gunnar', heightCm: 195 }], { widthPx: 520, heightPx: 150, topPad: 18 });
    expect(lineupRatioError(l.items)).toBeLessThan(1e-9);
    expect(l.items[2].label).toContain('195 cm (6′5″)');
  });

  it('members come from bible cards: picture = fresh front view, else turnaround, else hero; missing ones named', () => {
    const b1 = { ...emptyBible(), name: 'Pip', heightCm: 120, refs: [{ id: 'r1', url: PIC(1), tags: {}, source: 'studio' as const }, { id: 'r2', url: PIC(2), tags: { view: 'front' as const }, source: 'studio' as const }], heroRefId: 'r1' };
    const b2 = { ...emptyBible(), name: 'Mara', refs: [{ id: 'r3', url: PIC(3), tags: {}, source: 'studio' as const }] };
    expect(lineupPictureOf(b1)).toBe(PIC(2));
    const { members, missing } = lineupMembersOf([node('c1', { name: 'Pip', bible: b1 }), node('c2', { name: 'Mara', bible: b2 }), node('x', {}, 'prompt')]);
    expect(members).toEqual([{ id: 'c1', name: 'Pip', heightCm: 120, url: PIC(2) }]);
    expect(missing).toEqual(['Mara (no height)']);
    const ai = aiPassBlueprint('lin', ['c1', 'c2'], ['Pip', 'Mara'], 0, 0);
    expect(ai.connections.filter((c) => c.toPort === 'characters')).toHaveLength(2);
    expect(ai.nodes.find((n) => n.moduleId === 'generate')!.parameters.aspectRatio).toBe('21:9');
  });

  it('composes the free lineup picture locally with figure heights within 2 % (no model call)', async () => {
    const figure = (w: number, h: number) => sharp({ create: { width: w + 40, height: h + 40, channels: 3, background: '#ffffff' } })
      .composite([{ input: { create: { width: w, height: h, channels: 3, background: '#203040' } }, top: 20, left: 20 }]).png().toBuffer();
    const out = await composeLineup([
      { id: 'a', name: 'Pip', heightCm: 120, picture: await figure(80, 300) },
      { id: 'b', name: 'Mara', heightCm: 165, picture: await figure(90, 500) },
      { id: 'c', name: 'Gunnar', heightCm: 195, picture: await figure(120, 420) },
    ]);
    expect(lineupRatioError(out.items)).toBeLessThanOrEqual(0.02);
    expect(out.items.map((i) => i.label)).toEqual(['120 cm (3′11″)', '165 cm (5′5″)', '195 cm (6′5″)']);
    // Measure the drawn figures in the PNG: dark columns at each item centre, top → baseline.
    const { data, info } = await sharp(out.png).raw().toBuffer({ resolveWithObject: true });
    const measured = out.items.map((it) => {
      const x = Math.round(it.x + it.w / 2);
      let top = -1;
      for (let y = 0; y < out.baselineY; y++) {
        const i = (y * info.width + x) * info.channels;
        if (data[i] < 80 && data[i + 1] < 80) { top = y; break; }
      }
      return { heightCm: it.heightCm, heightPx: out.baselineY - top };
    });
    expect(lineupRatioError(measured)).toBeLessThanOrEqual(0.02);
  });
});
