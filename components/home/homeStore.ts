/**
 * Home dashboard view state (R-architect-2 split). One store, read with one selector per value, so typing in the search
 * re-renders only the search box and the results — not the shell (the old DashboardLayout held 49 useState at the root).
 * Not persisted: `resetHome()` runs when DashboardLayout unmounts, so leaving /home clears it exactly like the old
 * component-local state did.
 */
import { create } from 'zustand';
import { DEFAULT_FILTERS, type ActiveFilters, type AssetFacets, type GeneratedImage, type Platform } from './homeConstants';

export interface HomeData {
  searchQuery: string;
  activeFilters: ActiveFilters;
  /** Published by the Assets grid while it is mounted (model / edit chips); null on the Projects tab. */
  assetFacets: AssetFacets | null;
  // quick-create parameters
  prompt: string;
  negativePrompt: string;
  selectedPlatform: Platform;
  selectedStyle: string;
  imageCount: number;
  customWidth: number;
  customHeight: number;
  selectedComposition: string[];
  selectedLighting: string;
  selectedCamera: string;
  realWorldLocation: string;
  sceneTime: string;
  sceneEmotion: string;
  projectVariable: string;
  referenceAssetIds: string[];
  isGenerating: boolean;
  // results
  generatedImages: GeneratedImage[];
  genError: string;
}

export const HOME_DEFAULTS: HomeData = {
  searchQuery: '',
  activeFilters: DEFAULT_FILTERS,
  assetFacets: null,
  prompt: '',
  negativePrompt: '',
  selectedPlatform: 'tiktok',
  selectedStyle: 'Cinematic',
  imageCount: 4,
  customWidth: 1080,
  customHeight: 1920,
  selectedComposition: [],
  selectedLighting: 'studio-3pt',
  selectedCamera: 'portrait-85',
  realWorldLocation: '',
  sceneTime: 'present',
  sceneEmotion: 'neutral',
  projectVariable: '',
  referenceAssetIds: [],
  isGenerating: false,
  generatedImages: [],
  genError: '',
};

interface HomeStore extends HomeData {
  patch: (p: Partial<HomeData>) => void;
}

export const useHomeStore = create<HomeStore>()((set) => ({
  ...HOME_DEFAULTS,
  patch: (p) => set(p),
}));

/** Setter without a subscription (stable module-level function). */
export const patchHome = (p: Partial<HomeData>) => useHomeStore.setState(p);
export const resetHome = () => useHomeStore.setState(HOME_DEFAULTS);
export const prependImages = (imgs: GeneratedImage[]) =>
  useHomeStore.setState((s) => ({ generatedImages: [...imgs, ...s.generatedImages] }));
