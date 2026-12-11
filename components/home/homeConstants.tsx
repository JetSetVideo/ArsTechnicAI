/**
 * Home dashboard constants + pure helpers (split out of DashboardLayout.tsx, R-architect-2).
 * Behaviour-preserving: values copied verbatim from the original file.
 */
import React from 'react';
import {
  Film, Instagram, Twitter, Youtube, Settings2, Grid, Ruler, Box, Move, ArrowUpDown, Focus,
  Sparkles, Wand2, BrainCircuit, Layers, Download, Send,
} from 'lucide-react';
import { PROVIDER_DEFAULT_MODELS } from '../../stores/settingsStore';
import type { AIProviderSettings, Asset, ImageAsset } from '../../types';

/** Same union as SettingsModal (the old 'api' value named no tab: API keys live under 'models'). */
export type SettingsTab = 'account' | 'models' | 'appearance' | 'security' | 'publishing' | 'admin' | 'shortcuts' | 'search' | 'data' | 'storage' | 'usage' | 'about';
export type MainTab = 'projects' | 'assets';
export type Platform = 'tiktok' | 'instagram' | 'youtube' | 'twitter' | 'custom';
export type FilterPlatform = 'tiktok' | 'instagram' | 'youtube' | 'twitter';
export type FilterSource = 'ai-generated' | 'imported' | 'remixed' | 'manual';
export type FilterSort = 'recent' | 'alpha' | 'size' | 'published';
/** Sort of the Assets tab (same chip, its own value: the Projects grid's sort union stays unchanged). */
export type AssetSortId = 'recent' | 'oldest' | 'alpha' | 'size';
/** Assets tab: modified after generation (Expand, edits, layers…) vs untouched originals. */
export type FilterEdit = 'edited' | 'original';

export interface ActiveFilters {
  platform: FilterPlatform | null;
  source: FilterSource | null;
  sortBy: FilterSort;
  assetSort: AssetSortId;
  /** Assets tab: model id that generated the asset; NO_MODEL (lib/assets/modelBadge) = none recorded. */
  model: string | null;
  edit: FilterEdit | null;
}

export const DEFAULT_FILTERS: ActiveFilters = { platform: null, source: null, sortBy: 'recent', assetSort: 'recent', model: null, edit: null };

/** What the Assets grid found, published for the filter chips (null while the Projects tab is shown). */
export interface AssetFacets {
  models: { id: string; label: string; provider: string; color: string; count: number }[];
  /** Assets with no recorded model. */
  noModel: number;
  edit: Record<FilterEdit, number>;
  /** Drafts still loading: counts may grow. */
  loading: boolean;
}

export const FILTER_PLATFORMS: { id: FilterPlatform; label: string; icon: React.ReactNode }[] = [
  { id: 'tiktok', label: 'TikTok', icon: <Film size={11} /> },
  { id: 'instagram', label: 'Instagram', icon: <Instagram size={11} /> },
  { id: 'youtube', label: 'YouTube', icon: <Youtube size={11} /> },
  { id: 'twitter', label: 'X / Twitter', icon: <Twitter size={11} /> },
];

export const FILTER_SOURCES: { id: FilterSource; label: string }[] = [
  { id: 'ai-generated', label: 'AI Generated' },
  { id: 'imported', label: 'Imported' },
  { id: 'remixed', label: 'Remixed' },
  { id: 'manual', label: 'Manual' },
];

export const PLATFORMS: { id: Platform; label: string; icon: React.ReactNode; ratio: string; width: number; height: number }[] = [
  { id: 'tiktok', label: 'TikTok', icon: <Film size={13} />, ratio: '9:16', width: 1080, height: 1920 },
  { id: 'instagram', label: 'Instagram', icon: <Instagram size={13} />, ratio: '1:1', width: 1080, height: 1080 },
  { id: 'youtube', label: 'YouTube', icon: <Youtube size={13} />, ratio: '16:9', width: 1920, height: 1080 },
  { id: 'twitter', label: 'X/Twitter', icon: <Twitter size={13} />, ratio: '16:9', width: 1920, height: 1080 },
  { id: 'custom', label: 'Custom', icon: <Settings2 size={13} />, ratio: 'custom', width: 1024, height: 1024 },
];

export const AI_STYLES = [
  'Photorealistic', 'Cinematic', 'Anime', 'Oil Painting',
  'Watercolor', 'Pixel Art', 'Sketch', 'Neon Cyberpunk',
  'Fantasy', 'Minimalist', '3D Render', 'Line Art',
  'Comic Book', 'Impressionist', 'Baroque',
];

export const COMPOSITION_GUIDES = [
  { id: 'rule-thirds', label: 'Rule of Thirds', icon: <Grid size={11} /> },
  { id: 'golden-ratio', label: 'Golden Ratio', icon: <Ruler size={11} /> },
  { id: 'centered', label: 'Centered', icon: <Box size={11} /> },
  { id: 'diagonal', label: 'Diagonal', icon: <Move size={11} /> },
  { id: 'leading-lines', label: 'Leading Lines', icon: <ArrowUpDown size={11} /> },
  { id: 'framing', label: 'Natural Frame', icon: <Focus size={11} /> },
];

export const LIGHTING_PRESETS = [
  { id: 'studio-3pt', label: '3-Point Studio', desc: 'Key + Fill + Back' },
  { id: 'rembrandt', label: 'Rembrandt', desc: 'Triangle cheek light' },
  { id: 'golden-hour', label: 'Golden Hour', desc: 'Warm low angle sun' },
  { id: 'neon-noir', label: 'Neon Noir', desc: 'Colored practical lights' },
  { id: 'overcast', label: 'Soft Overcast', desc: 'Diffused even light' },
  { id: 'dramatic', label: 'Dramatic Top', desc: 'Theatrical spot' },
];

export const CAMERA_PRESETS = [
  { id: 'portrait-85', label: 'Portrait 85mm', fov: '28°', dof: 'Shallow f/1.8' },
  { id: 'wide-24', label: 'Wide 24mm', fov: '84°', dof: 'Deep f/8' },
  { id: 'standard-50', label: 'Standard 50mm', fov: '46°', dof: 'Medium f/2.8' },
  { id: 'tele-200', label: 'Telephoto 200mm', fov: '12°', dof: 'Very shallow f/2' },
  { id: 'macro-100', label: 'Macro 100mm', fov: '24°', dof: 'Extreme f/2.8' },
];

export const IMAGE_COUNTS = [1, 2, 3, 4, 6, 8, 12, 16];
export const ASPECT_RATIOS = [
  { id: '9:16', w: 1080, h: 1920 }, { id: '1:1', w: 1080, h: 1080 },
  { id: '4:5', w: 1080, h: 1350 }, { id: '3:4', w: 1080, h: 1440 },
  { id: '16:9', w: 1920, h: 1080 }, { id: '21:9', w: 2560, h: 1080 },
  { id: '2:3', w: 1080, h: 1620 }, { id: '3:2', w: 1620, h: 1080 },
];

export const PROVIDER_LABELS: Record<string, string> = {
  GOOGLE_IMAGEN: 'Nanobanana',
  OPENAI_DALLE: 'OpenAI DALL·E',
  STABILITY: 'Stability AI',
  MIDJOURNEY: 'Midjourney',
  REPLICATE: 'Replicate',
  FAL: 'Fal.ai',
  CUSTOM: 'Custom',
};

export const MAX_REFERENCE_ASSETS = 5;

export function resolveGenerationSettings(aiProvider: AIProviderSettings) {
  const provider = aiProvider.activeProvider ?? 'GOOGLE_IMAGEN';
  const model =
    aiProvider.activeModel ||
    aiProvider.model ||
    PROVIDER_DEFAULT_MODELS[provider] ||
    'imagen-3.0-generate-002';
  const apiKey = (aiProvider.apiKeys?.[provider] || aiProvider.apiKey || '').trim();
  return { provider, model, apiKey };
}

export function getReferenceImageUrl(asset: Asset): string | null {
  if (asset.type !== 'image') return null;
  const imageAsset = asset as ImageAsset;
  if (imageAsset.dataUrl) return imageAsset.dataUrl;
  if (asset.thumbnail?.startsWith('data:') || asset.thumbnail?.startsWith('http') || asset.thumbnail?.startsWith('/')) {
    return asset.thumbnail;
  }
  if (asset.path.startsWith('http') || asset.path.startsWith('/')) return asset.path;
  return null;
}

const COMPOSITION_PROMPTS: Record<string, string> = {
        'rule-thirds': 'rule of thirds composition',
        'golden-ratio': 'golden ratio composition',
        'centered': 'centered symmetrical composition',
        'diagonal': 'dynamic diagonal composition',
        'leading-lines': 'strong leading lines',
        'framing': 'natural frame within frame composition',
      };

const LIGHTING_PROMPTS: Record<string, string> = {
      'studio-3pt': 'professional three-point studio lighting with soft key, subtle fill, hair light',
      'rembrandt': 'Rembrandt lighting with dramatic triangular cheek catchlight, dark background',
      'golden-hour': 'warm golden hour sunlight, long shadows, atmospheric haze',
      'neon-noir': 'neon noir lighting with colored practical lights, wet surfaces, high contrast',
      'overcast': 'soft overcast lighting, diffused cloud cover, even exposure',
      'dramatic': 'dramatic top-down spotlight, theatrical lighting, deep shadows',
    };

const CAMERA_PROMPTS: Record<string, string> = {
      'portrait-85': '85mm portrait lens, f/1.8, shallow depth of field, creamy bokeh',
      'wide-24': '24mm wide angle lens, f/8, deep focus, expansive view',
      'standard-50': '50mm standard lens, f/2.8, natural perspective',
      'tele-200': '200mm telephoto lens, f/2, compressed perspective, subject isolation',
      'macro-100': '100mm macro lens, f/2.8, extreme close-up detail',
    };

export interface PromptParts {
  prompt: string; selectedStyle: string; selectedComposition: string[]; selectedLighting: string; selectedCamera: string;
  realWorldLocation: string; sceneTime: string; sceneEmotion: string; projectVariable: string;
}

/** Full prompt with composition, lighting and camera guides (was DashboardLayout `buildFullPrompt`). */
export function buildFullPrompt(p: PromptParts): string {
  if (!p.prompt.trim()) return '';
  let full = p.prompt;
  if (p.selectedStyle && p.selectedStyle !== 'Cinematic') full = `${full}, ${p.selectedStyle.toLowerCase()} style`;
  if (p.selectedComposition.length > 0) {
    const comps = p.selectedComposition.map((c) => COMPOSITION_PROMPTS[c] || '').filter(Boolean);
    if (comps.length) full = `${full}, ${comps.join(', ')}`;
  }
  if (p.selectedLighting) full = `${full}, ${LIGHTING_PROMPTS[p.selectedLighting] || 'professional studio lighting'}`;
  if (p.selectedCamera) full = `${full}, ${CAMERA_PROMPTS[p.selectedCamera] || 'professional lens'}`;
  if (p.realWorldLocation.trim()) {
    full = `${full}, set in ${p.realWorldLocation.trim()}, real-world location with authentic geography and architecture`;
  }
  if (p.sceneTime && p.sceneTime !== 'present') full = `${full}, time of day ${p.sceneTime}`;
  if (p.sceneEmotion && p.sceneEmotion !== 'neutral') full = `${full}, emotional tone ${p.sceneEmotion}`;
  if (p.projectVariable.trim()) full = `${full}, project variable ${p.projectVariable.trim()}`;
  return `${full}, 8K resolution, ultra detailed, professional photography`;
}

export const PROMPT_TEMPLATES = [
                          { name: 'Cinematic Portrait', vars: 'subject, lighting, mood', prompt: 'cinematic portrait of [SUBJECT], [MOOD] expression, dramatic [LIGHTING] lighting, 85mm f/1.4, shallow depth of field, ultra detailed, professional photography' },
                          { name: 'Product Shot', vars: 'product, angle, background', prompt: '[PRODUCT] product photography, [ANGLE] angle, clean [BACKGROUND] background, studio lighting, commercial photography, 8k resolution' },
                          { name: 'Landscape Epic', vars: 'location, time, weather', prompt: 'epic [LOCATION] landscape, [TIME] sky, [WEATHER] atmosphere, ultra wide angle, hyperdetailed environment, 8k' },
                          { name: 'Character Sheet', vars: 'name, features, outfit', prompt: 'character reference sheet of [NAME], [FEATURES], wearing [OUTFIT], multiple views, front and side, professional concept art' },
                          { name: 'Sci-Fi Scene', vars: 'setting, tech, atmosphere', prompt: 'futuristic [SETTING], advanced [TECH] technology, [ATMOSPHERE] atmosphere, cinematic composition, ultra detailed, sci-fi art' },
                          { name: 'Food Photography', vars: 'dish, plating, setting', prompt: '[DISH] food photography, [PLATING] plating style, [SETTING] setting, natural light, macro lens, professional food photography' },
                        ];

export const MODULE_CATEGORIES: { icon: React.ReactNode; name: string; items: string[] }[] = [
                      { icon: <Sparkles size={12} />, name: 'Generate', items: ['Image', 'Video', 'Music', 'SFX', 'TTS', 'Upscale', 'Inpaint', 'Outpaint', 'Style', 'Img2Img', 'Script', 'Storyboard', 'Embedding', 'Interpolate', 'ControlNet', 'Model Loader', 'CLIP Encode', 'VAE Decode', 'LoRA', 'Model Mgr'] },
                      { icon: <Wand2 size={12} />, name: 'Edit', items: ['Crop', 'Resize', 'Rotate', 'Flip', 'Color', 'Filter', 'Blend', 'Mask', 'BG Remove', 'Transition', 'Audio Mix', 'Video Trim', 'Subtitle Burn', 'Audio Duck', 'Drawing', 'Composition', 'Pad', 'Deform'] },
                      { icon: <Box size={12} />, name: '3D / Spatial', items: ['Render 3D', 'Load Scene', 'Animate', 'Lighting', 'Camera Rig', 'Depth Parallax', 'Splat View', 'Mannequin', '3D Video', 'New Angle'] },
                      { icon: <BrainCircuit size={12} />, name: 'Intelligence', items: ['Auto Tag', 'Segment', 'Faces', 'Emotion', 'Character', 'Prompt→Img', 'Script→Prompts', 'Magic Cut', 'Geo Image', 'Replace', 'Evolution', 'Scene Illus.', 'Location Lib', 'Story Mgr', 'Time+Space', 'States+Vars', 'Perf Profiler'] },
                      { icon: <Layers size={12} />, name: 'Assembly', items: ['Compose', 'Assemble', 'Timeline', 'Captions', 'Comic', 'Auto Group', 'Workflow I/O', 'Templates', 'Node Group', 'Illus→Video', 'Timeline Conv'] },
                      { icon: <Download size={12} />, name: 'Ingest', items: ['Import File', 'Import URL', 'Decode All', 'Metadata', 'Thumbnail', 'Palette', 'Waveform', 'Filmstrip', '3D Import', 'Zip Extract'] },
                      { icon: <Send size={12} />, name: 'Publish', items: ['Instagram', 'YouTube', 'TikTok', 'X', 'Export', 'Schedule', 'Apply Format', 'Save+Preview', 'Twitter'] },
                    ];

export type GeneratedImage = { id: string; dataUrl: string; prompt: string; seed?: number; assetId?: string; createdAt: number };
