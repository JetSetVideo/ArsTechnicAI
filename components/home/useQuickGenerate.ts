/**
 * useQuickGenerate — the home quick-create generation (was DashboardLayout.handleGenerate, 105 lines, CC 31).
 * Reads every parameter from the home store at call time, so the returned callback is stable and the prompt textarea
 * does not re-create it per keystroke. Same requests, same toasts, same result order as before.
 */
import { useCallback } from 'react';
import { useSettingsStore } from '../../stores/settingsStore';
import { useFileStore } from '../../stores/fileStore';
import { useToastStore } from '../../stores/toastStore';
import { validateApiKey } from '../../services/generation';
import {
  PLATFORMS, MAX_REFERENCE_ASSETS, buildFullPrompt, getReferenceImageUrl, resolveGenerationSettings,
  type GeneratedImage, type SettingsTab,
} from './homeConstants';
import { useHomeStore, patchHome, prependImages } from './homeStore';

function locationSuffix(location: string, prompt: string): string {
  return location.trim()
    ? `${prompt}, set in ${location.trim()}, real-world location with authentic geography and architecture`
    : prompt;
}

async function requestOne(body: Record<string, unknown>): Promise<{ dataUrl: string; seed?: number; assetId?: string }> {
  const resp = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let json: Record<string, unknown>;
  try {
    json = await resp.json() as Record<string, unknown>;
  } catch {
    throw new Error(`Server returned non-JSON response (HTTP ${resp.status})`);
  }
  if (!resp.ok) throw new Error(typeof json.error === 'string' ? json.error : `Server error ${resp.status}`);
  if (typeof json.dataUrl === 'string' && json.dataUrl) {
    return {
      dataUrl: json.dataUrl,
      seed: typeof json.seed === 'number' ? json.seed : undefined,
      assetId: typeof json.assetId === 'string' ? json.assetId : undefined,
    };
  }
  throw new Error(typeof json.error === 'string' ? json.error : 'No image returned');
}

export function useQuickGenerate(openSettings: (tab: SettingsTab) => void, focusPrompt: () => void) {
  const addToast = useToastStore((s) => s.addToast);

  return useCallback(async (promptOverride?: string) => {
    const s = useHomeStore.getState();
    const promptText = typeof promptOverride === 'string' ? promptOverride : s.prompt;
    if (!promptText.trim()) {
      if (typeof promptOverride !== 'string') focusPrompt();
      return;
    }
    const { provider, model, apiKey: key } = resolveGenerationSettings(useSettingsStore.getState().settings.aiProvider);
    const toSettings = { label: 'Settings', onClick: () => openSettings('models') };
    if (!validateApiKey(key).valid) {
      const message = 'Add an API key in Settings → API Keys to generate images.';
      patchHome({ genError: message });
      addToast({ type: 'error', title: 'API key required', message, duration: 6000, action: toSettings });
      return;
    }

    patchHome({ isGenerating: true, genError: '' });
    const platform = PLATFORMS.find((p) => p.id === s.selectedPlatform) ?? PLATFORMS[0];
    const width = s.selectedPlatform === 'custom' ? s.customWidth : platform.width;
    const height = s.selectedPlatform === 'custom' ? s.customHeight : platform.height;
    const fullPrompt = typeof promptOverride === 'string' ? locationSuffix(s.realWorldLocation, promptOverride) : buildFullPrompt(s);
    const getAsset = useFileStore.getState().getAsset;
    const referenceImages = s.referenceAssetIds
      .map((id) => getAsset(id))
      .map((asset) => (asset ? getReferenceImageUrl(asset) : null))
      .filter((url): url is string => !!url)
      .slice(0, MAX_REFERENCE_ASSETS);

    const results: GeneratedImage[] = [];
    let failCount = 0;
    let lastError = '';
    for (let i = 0; i < s.imageCount; i++) {
      try {
        const body: Record<string, unknown> = {
          prompt: fullPrompt, negativePrompt: s.negativePrompt || undefined, width, height,
          apiKey: key, model, provider,
        };
        if (referenceImages.length > 0) body.referenceImages = referenceImages;
        const r = await requestOne(body);
        results.push({ id: `gen-${Date.now()}-${i}`, dataUrl: r.dataUrl, prompt: fullPrompt, seed: r.seed, assetId: r.assetId, createdAt: Date.now() });
      } catch (err) {
        failCount++;
        lastError = err instanceof Error ? err.message : 'Generation failed';
        patchHome({ genError: lastError });
      }
    }

    prependImages(results);
    patchHome({ isGenerating: false });
    if (results.length > 0 && failCount === 0) {
      addToast({ type: 'success', title: `${results.length} image${results.length > 1 ? 's' : ''} generated`, message: '', duration: 2500 });
    } else if (results.length > 0 && failCount > 0) {
      addToast({ type: 'warning', title: 'Partial success', message: `${results.length} generated, ${failCount} failed.`, duration: 4000 });
    } else if (failCount > 0) {
      addToast({ type: 'error', title: 'Generation failed', message: lastError || 'All images failed. Check your API key in Settings.', duration: 7000, action: toSettings });
    }
  }, [addToast, openSettings, focusPrompt]);
}
