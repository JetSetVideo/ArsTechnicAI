/**
 * Workshop bridge — what the workshop host adds to the one Drawing Studio (round 9 merge).
 * The studio stays generic: it only knows "regions" (normalised rects the AI edits or protects)
 * and a host panel to list/edit them. LayerEditorModal provides it for node versions.
 */
import { createContext, useContext, type ReactNode } from 'react';

export interface StudioRegion {
  id: string;
  /** 0..1 picture coordinates. */
  x: number; y: number; w: number; h: number;
  mode: 'include' | 'exclude';
  /** Badge number shown on the picture and in the list. */
  n: number;
  /** The region's instruction ('' = the studio shows "Edit here" / "Keep intact" in its locale). */
  label: string;
  visible: boolean;
}

export interface WorkshopBridge {
  regions: StudioRegion[];
  activeRegionId: string | null;
  selectRegion(id: string | null): void;
  /** Turn the current selection box (0..1) into an AI region. */
  addRegion(mode: StudioRegion['mode'], rect: { x: number; y: number; w: number; h: number }): void;
  moveRegion(id: string, rect: { x: number; y: number; w: number; h: number }): void;
  /** Side tab content (list + prompt fields). */
  panel: ReactNode;
}

export const WorkshopBridgeContext = createContext<WorkshopBridge | null>(null);
export const useWorkshopBridge = (): WorkshopBridge | null => useContext(WorkshopBridgeContext);
