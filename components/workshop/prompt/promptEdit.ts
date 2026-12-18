// R12 lane PROMPT — store writes shared by the Prompt card face, the Prompt panel and the Generate input list.
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { formatLists, parseLists, portVariables, promptPayload } from '@/lib/pipeline/promptVars';
import { isWrittenOutput, promptBrief, TAG_INPUT_PORT } from '@/lib/pipeline/promptTags';
import { removeScriptTag } from '@/lib/pipeline/scriptComposition';
import { isAiWritingPrompt } from '@/lib/pipeline/runQuote';
import { usePipelineStore } from '@/stores/pipelineStore';

function frontOf(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

function sameLists(a: Record<string, string[]>, b: Record<string, string[]>): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Write a Prompt edit: params (text, negative, lists, listsText, variables → ports re-checked, ONE set) and the
 * working version (created on the first edit, then updated in place). When the front version is an AI writing
 * OUTPUT (R12 L3), the edit is the card's brief: an AI writing card keeps that output until its next run; a card
 * switched back to Hand-written gets a new working version with the words, so downstream reads them again.
 */
export function writePrompt(nodeId: string, patch: { text?: string; negative?: string; listsText?: string }): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const cur = promptPayload(node);
  const text = patch.text ?? promptBrief(node);
  const negative = patch.negative ?? cur.negative;
  const listsText = patch.listsText ?? (typeof node.params.listsText === 'string' ? node.params.listsText : formatLists(cur.lists));
  const lists = patch.listsText !== undefined ? parseLists(patch.listsText) : cur.lists;
  const variables = portVariables(text, negative, lists);
  // R16 PERF (integrate): the working version is updated in the SAME store write as the params (it was a 2nd write,
  // which rebuilt every downstream Generate plan twice per keystroke). Same rule as below: only a hand-written front.
  const before = frontOf(node);
  const sameFront = !!before && before.text === text && before.meta?.negative === negative && sameLists(before.meta?.lists as Record<string, string[]> ?? {}, lists);
  const inPlace = !!before && !isWrittenOutput(before) && !sameFront;
  st.retypeNode(nodeId, { text, negative, lists, listsText, variables }, inPlace
    ? (n) => ({ ...n, variants: n.variants.map((v) => (v.id === before!.id ? { ...v, text, meta: { ...(v.meta ?? {}), negative, lists }, updatedAt: Date.now() } : v)) })
    : undefined);
  const after = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (!after) return;
  const front = frontOf(after);
  if (front && isWrittenOutput(front)) {
    if (isAiWritingPrompt(after)) return;
    usePipelineStore.getState().addVariant(nodeId, { label: 'Prompt', text, meta: { negative, lists } });
    return;
  }
  if (front) {
    if (front.text === text && front.meta?.negative === negative && sameLists(front.meta?.lists as Record<string, string[]> ?? {}, lists)) return;
    usePipelineStore.getState().updateVariant(nodeId, front.id, { text, meta: { ...(front.meta ?? {}), negative, lists } });
  } else if (text.trim() || negative.trim()) {
    usePipelineStore.getState().addVariant(nodeId, { label: 'Prompt', text, meta: { negative, lists } });
  }
}

/** Text typed on a card face. */
export function writeCardText(nodeId: string, text: string): void {
  if (usePipelineStore.getState().nodes.some((n) => n.id === nodeId && n.type === 'prompt')) writePrompt(nodeId, { text });
}

/**
 * A chip removed from the text: unwire that card from the Prompt input (other wires between them stay; the sync
 * then drops its tag). A tag with no wire is a "missing card" tag (its card was deleted): the token itself goes.
 */
export function untagCard(childId: string, parentId: string): void {
  const st = usePipelineStore.getState();
  const edges = st.edges.filter((e) => !(e.to === childId && e.from === parentId && e.toPort === TAG_INPUT_PORT));
  if (edges.length !== st.edges.length) {
    usePipelineStore.setState({ edges });
    return;
  }
  const child = st.nodes.find((n) => n.id === childId);
  if (child) writePrompt(childId, { text: removeScriptTag(promptBrief(child), parentId) });
}

/**
 * NB-05: tag a card from the `@` picker. Wires it into the Prompt input first when it is not wired yet (the store's
 * wire rules apply — a loop is refused), then writes `text`, which holds the new tag at the caret. Returns false
 * when the wire was refused (the text is left alone).
 */
export function tagCardAt(childId: string, parentId: string, text: string): boolean {
  const st = usePipelineStore.getState();
  const wired = st.edges.some((e) => e.to === childId && e.from === parentId && e.toPort === TAG_INPUT_PORT);
  if (!wired) {
    st.startEdge(parentId, 'text', 'text', 'out');
    const ok = usePipelineStore.getState().completeEdge(childId, TAG_INPUT_PORT, 'text', 'in');
    if (!ok) { usePipelineStore.getState().cancelEdge(); return false; }
  }
  writePrompt(childId, { text });
  return true;
}
