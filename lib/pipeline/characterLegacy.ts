// R15 CH-4 — UI-free helpers for legacy (pre-bible) Character cards, moved out of the deleted W10
// nodePanels/CharacterPanel.tsx. That file exported these helpers next to its components, so it was not a Fast Refresh
// boundary: any edit re-executed it and re-registered the old W10 panel over the Character Bible. This module
// registers nothing; the ONLY registrar of `character-profile` is nodePanels/CharacterBiblePanel.tsx.
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { characterLine, characterVersion, characterVersionMatches, isCharacterVersion } from './characterRefs';
import { applyLegacyPatch, hasStoredBible } from '@/lib/bible';

function frontOf(node: PipelineNode | undefined): NodeVariant | undefined {
  return node?.variants.find((v) => v.id === node.activeVariantId) ?? node?.variants[0];
}

/**
 * Bring the Character's working version in line with its params: update it in place when the front version is
 * the Character's own, else add one (old "Character spec" versions stay below). No write when nothing changed.
 */
export function syncCharacterVersion(nodeId: string): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const want = characterVersion(node);
  const front = frontOf(node);
  if (!want || characterVersionMatches(front, want)) return;
  if (front && isCharacterVersion(front)) {
    st.updateVariant(nodeId, front.id, { label: want.label, text: want.text, image: want.image, meta: { ...(front.meta ?? {}), ...want.meta } });
  } else {
    st.addVariant(nodeId, { ...want, paramsSnapshot: { ...node.params } });
  }
}

/** One edit = params in ONE set (retypeNode merges + re-checks wires) + the version. A card that already stores a
 *  Character Bible is edited through it (one labelled undo step, version included). */
export function writeCharacter(nodeId: string, patch: Record<string, unknown>): void {
  const card = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (card && hasStoredBible(card)) {
    usePipelineStore.getState().bibleEdit(nodeId, `Edited ${characterLine(card).split(' — ')[0] || 'character'}`, (b) => applyLegacyPatch(b, patch));
    return;
  }
  usePipelineStore.getState().retypeNode(nodeId, patch);
  syncCharacterVersion(nodeId);
}
