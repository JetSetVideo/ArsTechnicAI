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
  applyRecipe,
  changedFields,
  type ActionTraits,
  type AssetCreatorData,
  type CharacterTraits,
  type EvolutionStage,
  type ObjectTraits,
  type PlaceTraits,
  type ProportionCastItem,
  type RestoreConfig,
  type StudioField,
  type StudioFile,
  type WorkflowRecipe,
} from '@/lib/assets/assetCreatorGraph';

export type RecipeApplyMode = 'fill-empty' | 'replace';

/** What the last recipe did — measured (before/after diff), shown in the recipe bar. */
export interface RecipeReport { recipe: string; mode: RecipeApplyMode; changed: StudioField[]; kept: StudioField[] }

interface AssetCreatorStore extends AssetCreatorData {
  recipeMode: RecipeApplyMode;
  activeRecipeId: string | null;
  undoStack: AssetCreatorData[];
  lastUndoLabel: string | null;
  /** Fields the user set by hand (Safe mode never changes them). Recipes and resets do not count. */
  touched: StudioField[];
  lastRecipeReport: RecipeReport | null;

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

  addStudioFiles: (kind: 'refFiles' | 'voiceFiles', files: StudioFile[]) => void;
  removeStudioFile: (kind: 'refFiles' | 'voiceFiles', url: string) => void;
  toggleLightSetup: (id: string) => void;
  /** Replace the whole record (a saved bible loaded back); one Undo step. */
  loadRecord: (data: AssetCreatorData, label: string) => void;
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
    refFiles: s.refFiles.map((f) => ({ ...f })),
    voiceFiles: s.voiceFiles.map((f) => ({ ...f })),
    heightCm: s.heightCm,
    build: s.build,
    ages: s.ages,
    looks: s.looks,
    anglePreset: s.anglePreset,
    lightSetups: [...s.lightSetups],
  };
}

/** Mark hand-edited fields (`restore` flags one by one). */
function touch(s: AssetCreatorStore, partial: Record<string, unknown>, prefix = ''): StudioField[] {
  const add = Object.keys(partial).map((k) => `${prefix}${k}`).filter((k) => !s.touched.includes(k));
  return add.length ? [...s.touched, ...add] : s.touched;
}

export const useAssetCreatorStore = create<AssetCreatorStore>()(
  persist(
    (set) => ({
      ...ASSET_CREATOR_DEFAULTS,
      recipeMode: 'fill-empty',
      activeRecipeId: null,
      undoStack: [],
      lastUndoLabel: null,
      touched: [],
      lastRecipeReport: null,

      patch: (partial) => set((s) => ({ ...s, ...partial, touched: touch(s, partial) })),
      patchRestore: (partial) => set((s) => ({ restore: { ...s.restore, ...partial }, touched: touch(s, partial, 'restore.') })),
      patchCharacter: (partial) => set((s) => ({ character: { ...s.character, ...partial } })),
      patchObject: (partial) => set((s) => ({ object: { ...s.object, ...partial } })),
      patchPlace: (partial) => set((s) => ({ place: { ...s.place, ...partial } })),
      patchAction: (partial) => set((s) => ({ action: { ...s.action, ...partial } })),

      setRecipeMode: (mode) => set({ recipeMode: mode }),

      applyRecipe: (recipe, explicitMode) =>
        set((s) => {
          const mode = explicitMode ?? s.recipeMode;
          const prev = extractData(s);
          const { next, kept } = applyRecipe(prev, recipe, mode, new Set(s.touched));
          return {
            ...next,
            activeRecipeId: recipe.id,
            undoStack: [...s.undoStack.slice(-9), prev],
            lastUndoLabel: `Undo "${recipe.label}"`,
            // Measured, not promised: the diff of the record before/after.
            lastRecipeReport: { recipe: recipe.label, mode, changed: changedFields(prev, next), kept },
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
            lastRecipeReport: null,
          };
        }),

      resetAll: () =>
        set((s) => ({
          ...ASSET_CREATOR_DEFAULTS,
          activeRecipeId: null,
          undoStack: [...s.undoStack.slice(-9), extractData(s)],
          lastUndoLabel: 'Undo reset',
          touched: [],
          lastRecipeReport: null,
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
          return { selectedAngles: next, touched: touch(s, { selectedAngles: 1 }) };
        }),

      toggleStyle: (style) =>
        set((s) => {
          const exists = s.selectedStyles.includes(style);
          const next = exists
            ? s.selectedStyles.filter((st) => st !== style)
            : [...s.selectedStyles, style];
          return { selectedStyles: next, touched: touch(s, { selectedStyles: 1 }) };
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

      addStudioFiles: (kind, files) =>
        set((s) => {
          const have = new Set(s[kind].map((f) => f.url));
          const add = files.filter((f) => f.url && !have.has(f.url) && have.add(f.url));
          return add.length ? { [kind]: [...s[kind], ...add] } : s;
        }),

      removeStudioFile: (kind, url) => set((s) => ({ [kind]: s[kind].filter((f) => f.url !== url) })),

      toggleLightSetup: (id) =>
        set((s) => ({
          lightSetups: s.lightSetups.includes(id) ? s.lightSetups.filter((x) => x !== id) : [...s.lightSetups, id],
          touched: touch(s, { lightSetups: 1 }),
        })),

      loadRecord: (data, label) =>
        set((s) => ({
          ...data,
          activeRecipeId: null,
          undoStack: [...s.undoStack.slice(-9), extractData(s)],
          lastUndoLabel: `Undo ${label}`,
          touched: [],
          lastRecipeReport: null,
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
        refFiles: state.refFiles,
        voiceFiles: state.voiceFiles,
        heightCm: state.heightCm,
        build: state.build,
        ages: state.ages,
        looks: state.looks,
        anglePreset: state.anglePreset,
        lightSetups: state.lightSetups,
        touched: state.touched,
      }),
    },
  ),
);

export function selectAssetCreatorData(s: AssetCreatorStore): AssetCreatorData {
  return extractData(s);
}
