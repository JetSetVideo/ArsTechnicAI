// ─────────────────────────────────────────────────────────────────────────────
// Node definition kit (W7 foundation).
//
// Node definitions that live outside lib/pipeline/catalog.ts export a BUILDER
// `(kit: NodeKit) => Record<string, PipelineNodeDef>`. catalog.ts calls each
// builder AFTER its shared option sets exist and merges the result into
// PIPELINE_NODE_DEFS. Builders must import only TYPES from catalog.ts (a value
// import would be a circular import evaluated before catalog finishes).
// ─────────────────────────────────────────────────────────────────────────────

import type { ParamDef, ParamOption, PipelineNodeDef } from '@/types/pipeline';

export interface NodeKit {
  /** `opts(['value', 'Label'], …)` → ParamOption[] */
  opts: (...values: [string, string][]) => ParamOption[];
  seedParam: ParamDef;
  variantCountParam: ParamDef;
  ASPECT_RATIOS: ParamOption[];
  ART_STYLES: ParamOption[];
  CAMERA_SHOTS: ParamOption[];
  CAMERA_ANGLES: ParamOption[];
  LIGHTING: ParamOption[];
  MOODS: ParamOption[];
  TIME_OF_DAY: ParamOption[];
  WEATHER: ParamOption[];
}

export type NodeDefBuilder = (kit: NodeKit) => Record<string, PipelineNodeDef>;
