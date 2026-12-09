// ─────────────────────────────────────────────────────────────────────────────
// Inspector panel registry (W7 foundation).
//
// A node type with a registered panel shows it at the TOP of the Params tab
// (above the generic parameter form). `replaceForm: true` hides the generic
// form for that type. Lanes register panels from their own files, imported by
// ./index.ts — no lane edits NodeInspector.tsx.
// ─────────────────────────────────────────────────────────────────────────────

import type React from 'react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';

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
  /** W10 (lane import): drawn INSIDE the card's preview box as its last child (position it absolutely) — kind
   *  chips, counts, badges, a drop zone. Not drawn on folded cards. */
  Card?: React.ComponentType<{ node: PipelineNode; active?: NodeVariant }>;
}

const PANELS = new Map<string, NodePanelEntry>();

export function registerNodePanel(type: string, entry: NodePanelEntry): void {
  PANELS.set(type, entry);
}

export function nodePanelFor(type: string): NodePanelEntry | undefined {
  return PANELS.get(type);
}

// W10 (lane generate): a one-line note on the node CARD (e.g. Generate "40 × 5 × 1 = 200 runs · ≈ $14.00",
// W9 Edit family "Uses 1 of 4 pictures"). Rendered by PipelineNodeCard under the header; must be cheap.
export type CardNoteComponent = React.ComponentType<{ node: PipelineNode }>;
const CARD_NOTES = new Map<string, CardNoteComponent>();

export function registerCardNote(type: string, note: CardNoteComponent): void {
  CARD_NOTES.set(type, note);
}

export function cardNoteFor(type: string): CardNoteComponent | undefined {
  return CARD_NOTES.get(type);
}
