// ============================================================
// ARS TECHNICAI — Blueprint Types
// Phase 0.5: Blueprint types and store
// ============================================================

import type { UUID } from './index';
import type { GroupLayout } from './pipeline';

export type BlueprintCategory =
  | 'image'
  | 'video'
  | 'audio'
  | '3d'
  | 'social'
  | 'full-pipeline';

export interface BlueprintParameter {
  id: string;
  label: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'asset' | 'prompt';
  default?: unknown;
  options?: string[];
  required?: boolean;
  description?: string;
}

export interface BlueprintNode {
  id: string;
  moduleId: string;
  x: number;
  y: number;
  parameters: Record<string, unknown>;
  /** W10: innermost group (BlueprintGroup.id) this node sits in; absent = free card (only read when `groups` is set). */
  groupId?: string;
  /** W10: card title to restore (else the catalog title). */
  title?: string;
  /** W10: resized card size (scene px) so a saved group's layout comes back as it was. */
  width?: number;
  height?: number;
}

/**
 * W10: one plate of a saved group chain (custom workflows). Frames/x/y are in the blueprint's own space; insert
 * shifts everything together into free canvas space (store applyBlueprint → lib/pipeline/insertGroups.ts).
 */
export interface BlueprintGroup {
  id: string;
  /** Enclosing group (outer plate); absent = top level. */
  parentId?: string;
  title?: string;
  icon?: string;
  frame?: { x: number; y: number; w: number; h: number };
  layout?: GroupLayout;
  collapsed?: boolean;
  portsOpen?: boolean;
}

export interface BlueprintConnection {
  id: string;
  fromNodeId: string;
  fromPort: string;
  toNodeId: string;
  toPort: string;
}

export interface Blueprint {
  id: UUID;
  name: string;
  description?: string;
  category: BlueprintCategory;
  nodes: BlueprintNode[];
  connections: BlueprintConnection[];
  parameters: BlueprintParameter[];
  /** W10: group chain + layout to rebuild on insert. Absent = today's behaviour (all nodes in ONE plate). */
  groups?: BlueprintGroup[];
  version: string;
  createdAt: number;
  updatedAt: number;
  userId?: string;
  isPublic?: boolean;
}

export interface BlueprintRun {
  id: UUID;
  blueprintId: UUID;
  status: 'queued' | 'running' | 'completed' | 'failed';
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  error?: string;
  startedAt?: number;
  completedAt?: number;
}
