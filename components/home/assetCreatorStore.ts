/**
 * Persisted Zustand store for the Node-Based Asset Creator.
 *
 * - Survives closing/reopening the Asset Creator drawer, tab switches, and page refreshes.
 * - Maintains an Undo stack so workflow recipes or edits can always be reverted in 1 click.
 * - Keeps inline data-URL references in memory only (avoiding localStorage quota exhaustion).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  ASSET_CREATOR_DEFAULTS,
  applyRecipeNonDestructive,
  type ActionTraits,
  type AssetCreatorData,
  type CharacterTraits,
  type EvolutionStage,
  type ObjectTraits,
  type PlaceTraits,
  type ProportionCastItem,
  type RestoreConfig,
  type WorkflowRecipe,
} from '@/lib/assets/assetCreatorGraph';

export type RecipeApplyMode = 'fill-empty' | 'replace';

interface AssetCreatorStore extends AssetCreatorData {
  recipeMode: RecipeApplyMode;
  activeRecipeId: string | null;
  undoStack: AssetCreatorData[];
  lastUndoLabel: string | null;

  patch: (partial: Partial<AssetCreatorData>) => void;
  patchRestore: (partial: Partial<RestoreConfig>) => void;
  patchCharacter: (partial: Partial<CharacterTraits>) => void;
  patchObject: (partial: Partial<ObjectTraits>) => void;
  patchPlace: (partial: Partial<PlaceTraits>) => void;
  patchAction: (partial: Partial<ActionTraits>) => void;

  setRecipeMode: (mode: RecipeApplyMode) => void;
  applyRecipe: (recipe: WorkflowRecipe, explicitMode?: RecipeApplyMode) => void;
  undo: () => void;
  resetAll: () => void;

  toggleEmotion: (emotion: string) => void;
  toggleAngle: (angle: string) => void;
  toggleStyle: (style: string) => void;
  toggleReferenceAsset: (id: string) => void;
  addInlineReference: (name: string, dataUrl: string) => void;
  removeInlineReference: (id: string) => void;

  addCastMember: () => void;
  updateCastMember: (id: string, patch: Partial<ProportionCastItem>) => void;
  removeCastMember: (id: string) => void;

  addEvolutionStage: () => void;
  updateEvolutionStage: (id: string, patch: Partial<EvolutionStage>) => void;
  removeEvolutionStage: (id: string) => void;
}

function extractData(s: AssetCreatorStore): AssetCreatorData {
  return {
    assetKind: s.assetKind,
    assetName: s.assetName,
    prompt: s.prompt,
    sourceText: s.sourceText,
    negativePrompt: s.negativePrompt,
    referenceAssetIds: [...s.referenceAssetIds],
    inlineReferenceUrls: [...s.inlineReferenceUrls],
    restore: { ...s.restore },
    character: { ...s.character, emotions: [...s.character.emotions] },
    object: { ...s.object },
    place: { ...s.place },
    action: { ...s.action },
    proportionsEnabled: s.proportionsEnabled,
    proportionCast: s.proportionCast.map((c) => ({ ...c })),
    boardLayout: s.boardLayout,
    selectedAngles: [...s.selectedAngles],
    selectedStyles: [...s.selectedStyles],
    evolutionEnabled: s.evolutionEnabled,
    evolutionStages: s.evolutionStages.map((e) => ({ ...e })),
    aspectPreset: s.aspectPreset,
    lighting: s.lighting,
    camera: s.camera,
    imageCount: s.imageCount,
  };
}

export const useAssetCreatorStore = create<AssetCreatorStore>()(
  persist(
    (set) => ({
      ...ASSET_CREATOR_DEFAULTS,
      recipeMode: 'fill-empty',
      activeRecipeId: null,
      undoStack: [],
      lastUndoLabel: null,

      patch: (partial) => set((s) => ({ ...s, ...partial })),
      patchRestore: (partial) => set((s) => ({ restore: { ...s.restore, ...partial } })),
      patchCharacter: (partial) => set((s) => ({ character: { ...s.character, ...partial } })),
      patchObject: (partial) => set((s) => ({ object: { ...s.object, ...partial } })),
      patchPlace: (partial) => set((s) => ({ place: { ...s.place, ...partial } })),
      patchAction: (partial) => set((s) => ({ action: { ...s.action, ...partial } })),

      setRecipeMode: (mode) => set({ recipeMode: mode }),

      applyRecipe: (recipe, explicitMode) =>
        set((s) => {
          const mode = explicitMode ?? s.recipeMode;
          const prev = extractData(s);
          const next = applyRecipeNonDestructive(prev, recipe, mode);
          return {
            ...next,
            activeRecipeId: recipe.id,
            undoStack: [...s.undoStack.slice(-9), prev],
            lastUndoLabel: `Undo "${recipe.label}"`,
          };
        }),

      undo: () =>
        set((s) => {
          if (s.undoStack.length === 0) return s;
          const prev = s.undoStack[s.undoStack.length - 1];
          return {
            ...prev,
            undoStack: s.undoStack.slice(0, -1),
            lastUndoLabel: s.undoStack.length > 1 ? 'Undo previous change' : null,
          };
        }),

      resetAll: () =>
        set((s) => ({
          ...ASSET_CREATOR_DEFAULTS,
          activeRecipeId: null,
          undoStack: [...s.undoStack.slice(-9), extractData(s)],
          lastUndoLabel: 'Undo reset',
        })),

      toggleEmotion: (emotion) =>
        set((s) => {
          const exists = s.character.emotions.includes(emotion);
          const next = exists
            ? s.character.emotions.filter((e) => e !== emotion)
            : [...s.character.emotions, emotion];
          return { character: { ...s.character, emotions: next } };
        }),

      toggleAngle: (angle) =>
        set((s) => {
          const exists = s.selectedAngles.includes(angle);
          const next = exists
            ? s.selectedAngles.filter((a) => a !== angle)
            : [...s.selectedAngles, angle];
          return { selectedAngles: next };
        }),

      toggleStyle: (style) =>
        set((s) => {
          const exists = s.selectedStyles.includes(style);
          const next = exists
            ? s.selectedStyles.filter((st) => st !== style)
            : [...s.selectedStyles, style];
          return { selectedStyles: next };
        }),

      toggleReferenceAsset: (id) =>
        set((s) => {
          const exists = s.referenceAssetIds.includes(id);
          if (exists) {
            return { referenceAssetIds: s.referenceAssetIds.filter((r) => r !== id) };
          }
          const total = s.referenceAssetIds.length + s.inlineReferenceUrls.length;
          if (total >= 5) return s;
          return { referenceAssetIds: [...s.referenceAssetIds, id] };
        }),

      addInlineReference: (name, dataUrl) =>
        set((s) => {
          if (s.inlineReferenceUrls.some((item) => item.dataUrl === dataUrl)) return s;
          const total = s.referenceAssetIds.length + s.inlineReferenceUrls.length;
          const trimmedInline = total >= 5 ? s.inlineReferenceUrls.slice(1) : s.inlineReferenceUrls;
          return {
            inlineReferenceUrls: [
              ...trimmedInline,
              { id: `inline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, dataUrl },
            ],
          };
        }),

      removeInlineReference: (id) =>
        set((s) => ({
          inlineReferenceUrls: s.inlineReferenceUrls.filter((item) => item.id !== id),
        })),

      addCastMember: () =>
        set((s) => ({
          proportionCast: [
            ...s.proportionCast,
            {
              id: `cast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              name: `Asset ${s.proportionCast.length + 1}`,
              kind: 'character',
              heightCm: 170,
              note: '',
            },
          ],
        })),

      updateCastMember: (id, patch) =>
        set((s) => ({
          proportionCast: s.proportionCast.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),

      removeCastMember: (id) =>
        set((s) => ({
          proportionCast: s.proportionCast.filter((item) => item.id !== id),
        })),

      addEvolutionStage: () =>
        set((s) => ({
          evolutionStages: [
            ...s.evolutionStages,
            {
              id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              label: `Stage ${s.evolutionStages.length + 1}`,
              eraOrSpace: '',
              notes: '',
            },
          ],
        })),

      updateEvolutionStage: (id, patch) =>
        set((s) => ({
          evolutionStages: s.evolutionStages.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        })),

      removeEvolutionStage: (id) =>
        set((s) => ({
          evolutionStages: s.evolutionStages.filter((item) => item.id !== id),
        })),
    }),
    {
      name: 'ars-asset-creator-v1',
      partialize: (state) => ({
        assetKind: state.assetKind,
        assetName: state.assetName,
        prompt: state.prompt,
        sourceText: state.sourceText,
        negativePrompt: state.negativePrompt,
        referenceAssetIds: state.referenceAssetIds,
        restore: state.restore,
        character: state.character,
        object: state.object,
        place: state.place,
        action: state.action,
        proportionsEnabled: state.proportionsEnabled,
        proportionCast: state.proportionCast,
        boardLayout: state.boardLayout,
        selectedAngles: state.selectedAngles,
        selectedStyles: state.selectedStyles,
        evolutionEnabled: state.evolutionEnabled,
        evolutionStages: state.evolutionStages,
        aspectPreset: state.aspectPreset,
        lighting: state.lighting,
        camera: state.camera,
        imageCount: state.imageCount,
        recipeMode: state.recipeMode,
      }),
    },
  ),
);

export function selectAssetCreatorData(s: AssetCreatorStore): AssetCreatorData {
  return extractData(s);
}
