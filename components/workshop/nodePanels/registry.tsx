// ─────────────────────────────────────────────────────────────────────────────
// Inspector panel registry (W7 foundation).
//
// A node type with a registered panel shows it at the TOP of the Params tab
// (above the generic parameter form). `replaceForm: true` hides the generic
// form for that type. Lanes register panels from their own files, imported by
// ./index.ts — no lane edits NodeInspector.tsx.
// ─────────────────────────────────────────────────────────────────────────────

import type React from 'react';
import type { PipelineNode } from '@/types/pipeline';

export interface NodePanelProps {
  node: PipelineNode;
  apiKey: string;
}

export interface NodePanelEntry {
  Panel: React.ComponentType<NodePanelProps>;
  /** Hide the generic parameter form (the panel renders its own fields). */
  replaceForm?: boolean;
  /** The panel has its own Run button (with cost): the inspector footer hides its generic one. */
  ownsRun?: boolean;
}

const PANELS = new Map<string, NodePanelEntry>();

export function registerNodePanel(type: string, entry: NodePanelEntry): void {
  PANELS.set(type, entry);
}

export function nodePanelFor(type: string): NodePanelEntry | undefined {
  return PANELS.get(type);
}
