/**
 * Display name + provider colour of a model id, for the home asset filters and cards. Client-safe, pure.
 * Colours: one per provider family (lib/usage/providers.ts — Google #4285F4, Anthropic #D97757, OpenAI #10A37F,
 * xAI #F2F2F2, DeepSeek #22D3EE, Qwen #8B5CF6, Nous #F5C542, open source #84CC16, ElevenLabs #F472B6, other #9CA3AF).
 */
import { priceOf } from '@/lib/usage/pricing';
import { MODEL_FAMILIES, familyOf } from '@/lib/usage/providers';

/** Old ids the price table does not list, named as the app's UI names them. */
const EXTRA_LABELS: Record<string, string> = {
  'imagen-4.0-generate-001': 'Imagen 4',
  'imagen-3.0-generate-002': 'Imagen 3',
};

export interface ModelBadge {
  id: string;
  label: string;
  provider: string;
  color: string;
}

export function modelBadge(id: string): ModelBadge {
  const fam = MODEL_FAMILIES[familyOf(id)];
  const label = priceOf(id)?.label || EXTRA_LABELS[id] || id;
  return { id, label, provider: fam.label, color: fam.color };
}

/** Sentinel filter value for "no model recorded". */
export { NO_MODEL_FILTER as NO_MODEL } from './assetFilters';
