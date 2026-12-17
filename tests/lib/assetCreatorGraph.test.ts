import { describe, expect, it } from 'vitest';
import {
  ASSET_CREATOR_DEFAULTS,
  WORKFLOW_RECIPES,
  applyRecipe,
  compileAssetCreatorToBlueprint,
  compileAssetPrompt,
  resolveAspectDimensions,
  type AssetCreatorData,
} from '@/lib/assets/assetCreatorGraph';

describe('assetCreatorGraph', () => {
  it('applyRecipe in fill-empty (Safe) mode NEVER overwrites user prompt, name, or sourceText', () => {
    const custom: AssetCreatorData = {
      ...ASSET_CREATOR_DEFAULTS,
      assetName: 'Marie Curie (1911)',
      prompt: 'Quiet determination, laboratory glassware softly blurred behind her',
      sourceText: 'Archival 1911 Solvay Congress photograph, dark wool dress with lace collar',
      negativePrompt: 'cartoon, modern glasses',
    };

    const recipe = WORKFLOW_RECIPES.find((r) => r.id === 'historical-restore')!;
    const { next: merged } = applyRecipe(custom, recipe, 'fill-empty', new Set(['negativePrompt']));

    expect(merged.assetName).toBe(custom.assetName);
    expect(merged.prompt).toBe(custom.prompt);
    expect(merged.sourceText).toBe(custom.sourceText);
    expect(merged.negativePrompt).toBe(custom.negativePrompt);
    // Structural pipeline flags from recipe ARE applied
    expect(merged.restore.enabled).toBe(true);
    expect(merged.boardLayout).toBe('hd-portrait');
  });

  it('compiles restoration, character traits, historical notes, custom prompt, and proportions deterministically', () => {
    const state: AssetCreatorData = {
      ...ASSET_CREATOR_DEFAULTS,
      assetKind: 'character',
      assetName: 'Napoleon Bonaparte',
      prompt: 'Crisp studio reference lighting with authentic wool texture',
      sourceText: 'Based on 1812 portrait descriptions and daguerreotype-era references',
      restore: {
        enabled: true,
        removeScratches: true,
        recoverFace: true,
        colorize: true,
        lockIdentity: true,
        upscaleHD: true,
      },
      character: {
        age: '42 (1812)',
        genderBuild: 'male, compact athletic build',
        proportions: '169 cm, broad shoulders',
        clothes: 'dark green Chasseurs coat, white waistcoat, bicorne hat',
        voice: 'rapid, decisive Corsican-accented French',
        emotions: ['Stern', 'Determined'],
        distinguishingMarks: 'dark hair brushed forward',
      },
      proportionsEnabled: true,
      proportionCast: [
        { id: '1', name: 'Napoleon', kind: 'character', heightCm: 169, note: 'center' },
        { id: '2', name: 'Imperial Guard Grenadier', kind: 'character', heightCm: 188, note: 'tall bearskin' },
      ],
      boardLayout: 'turnaround',
      selectedAngles: ['Front view', '3/4 left', 'Side profile'],
      selectedStyles: ['Archival Photo HD'],
    };

    const prompt = compileAssetPrompt(state);
    expect(prompt).toContain('multi-angle character turnaround reference board');
    expect(prompt).toContain('Front view, 3/4 left, Side profile');
    expect(prompt).toContain('strictly preserve historical facial likeness');
    expect(prompt).toContain('clean archival dust, scratches');
    expect(prompt).toContain('Subject: Napoleon Bonaparte');
    expect(prompt).toContain('age/era 42 (1812)');
    expect(prompt).toContain('dark green Chasseurs coat');
    expect(prompt).toContain('Historical / source notes: Based on 1812 portrait descriptions');
    expect(prompt).toContain('Crisp studio reference lighting with authentic wool texture');
    expect(prompt).toContain('Napoleon (character, 169 cm / 90% scale');
    expect(prompt).toContain('Imperial Guard Grenadier (character, 188 cm / 100% scale');
  });

  it('compiles time-and-space evolution boards with custom stages', () => {
    const state: AssetCreatorData = {
      ...ASSET_CREATOR_DEFAULTS,
      assetName: 'Ada Lovelace',
      boardLayout: 'time-evolution',
      evolutionEnabled: true,
      evolutionStages: [
        { id: 's1', label: 'Youth', eraOrSpace: '1832 London', notes: 'Regency morning dress' },
        { id: 's2', label: 'Mathematician', eraOrSpace: '1843 Analytical Engine notes', notes: 'Victorian silk gown' },
      ],
    };

    const prompt = compileAssetPrompt(state);
    expect(prompt).toContain('Chronological space-and-time evolution reference board');
    expect(prompt).toContain('Youth — 1832 London — Regency morning dress');
    expect(prompt).toContain('Mathematician — 1843 Analytical Engine notes — Victorian silk gown');
  });

  it('compiles object, place, and action asset kinds cleanly', () => {
    const objPrompt = compileAssetPrompt({
      ...ASSET_CREATOR_DEFAULTS,
      assetKind: 'object',
      assetName: '19th-century brass astrolabe',
      object: {
        eraOrigin: '1840 Paris',
        materials: 'engraved brass and glass',
        condition: 'weathered',
        dimensions: '24 cm diameter',
        details: 'fine Roman numerals',
      },
    });
    expect(objPrompt).toContain('19th-century brass astrolabe');
    expect(objPrompt).toContain('engraved brass and glass');
    expect(objPrompt).toContain('condition: weathered');

    const placePrompt = compileAssetPrompt({
      ...ASSET_CREATOR_DEFAULTS,
      assetKind: 'place',
      assetName: 'Montmartre alley 1898',
      place: {
        locationEra: '1898 Paris',
        architecture: 'cobblestone slope, gas lamps, plaster facades',
        weather: 'light mist',
        timeOfDay: 'Dawn',
        spatialScale: 'narrow street corridor',
      },
    });
    expect(placePrompt).toContain('Montmartre alley 1898');
    expect(placePrompt).toContain('cobblestone slope, gas lamps');
  });

  it('compiles a connected Workshop Blueprint for character with restoration (bible card, no image-import)', () => {
    const bp = compileAssetCreatorToBlueprint(
      {
        ...ASSET_CREATOR_DEFAULTS,
        assetKind: 'character',
        assetName: 'Victor Hugo',
        restore: { ...ASSET_CREATOR_DEFAULTS.restore, enabled: true },
      },
      { extraRefUrls: ['data:image/png;base64,abc', '/generated/imp-0123456789abcdef-hugo.webp'] },
    );

    expect(bp.name).toContain('Victor Hugo');
    const moduleIds = bp.nodes.map((n) => n.moduleId);
    expect(moduleIds).not.toContain('image-import');
    const bible = bp.nodes.find((n) => n.moduleId === 'character-profile')!.parameters.bible as { refs: { url: string }[] };
    expect(bible.refs.map((r) => r.url)).toEqual(['/generated/imp-0123456789abcdef-hugo.webp']);
    expect(moduleIds).toContain('upscale');
    expect(moduleIds).toContain('character-profile');
    expect(moduleIds).toContain('style-dna');
    expect(moduleIds).toContain('character-sheet-gen');
    expect(bp.connections.length).toBeGreaterThanOrEqual(3);
  });

  it('resolves aspect presets within /api/generate bounds (256..2048)', () => {
    for (const id of ['16:9', '3:2', '1:1', '4:5', '21:9', '9:16'] as const) {
      const dims = resolveAspectDimensions(id);
      expect(dims.width).toBeGreaterThanOrEqual(256);
      expect(dims.width).toBeLessThanOrEqual(2048);
      expect(dims.height).toBeGreaterThanOrEqual(256);
      expect(dims.height).toBeLessThanOrEqual(2048);
    }
  });
});
