/**
 * R12 fix NB-22: a card whose `stage` is missing or unknown (hand-edited draft, old blueprint) must not take the
 * workshop down. Readers that index STAGES go through `knownStage`.
 */
import { PIPELINE_NODE_DEFS, STAGES } from '@/lib/pipeline/catalog';
import type { PipelineStageId } from '@/types/pipeline';

/** Stage used when neither the card nor its type names a known one. */
export const FALLBACK_STAGE: PipelineStageId = 'visual';

/** The card's stage when it is known; else its type's catalog stage; else the fallback. */
export function knownStage(stage: string | undefined | null, type?: string): PipelineStageId {
  if (stage && stage in STAGES) return stage as PipelineStageId;
  const typeStage = type ? PIPELINE_NODE_DEFS[type]?.stage : undefined;
  if (typeStage && typeStage in STAGES) return typeStage;
  return FALLBACK_STAGE;
}
