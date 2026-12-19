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
  /** R15 (CR-1): false = the card shows NO Run button and no price chip (the toolbar Run selection / pipeline runs it,
   *  priced + confirmed there). The card keeps its status (needs setup / failed model) via its subtitle. */
  cardRun?: false;
  /** R18 N7: drawn at the TOP of the Versions tab (e.g. Resize "Last saved … · Show in Explorer"). */
  versionsHead?: React.ComponentType<{ node: PipelineNode }>;
  /** R18 N5: replaces the card header's subtitle (unfolded cards), e.g. Resize's facts line. */
  Subtitle?: React.ComponentType<{ node: PipelineNode; className?: string }>;
}

const PANELS = new Map<string, NodePanelEntry>();
const OWNERS = new Map<string, string>();

/** One panel per card type. `owner` names the registering module so a second registrar is reported (R15 CH-4:
 *  a hot-reloaded legacy panel silently replaced the Character Bible panel). */
export function registerNodePanel(type: string, entry: NodePanelEntry, owner?: string): void {
  const prev = OWNERS.get(type);
  if (owner && prev && prev !== owner && typeof console !== 'undefined') {
    console.warn(`[nodePanels] ${type} panel registered by ${owner} replaces the one from ${prev} — only one module may register it.`);
  }
  if (owner) OWNERS.set(type, owner);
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
