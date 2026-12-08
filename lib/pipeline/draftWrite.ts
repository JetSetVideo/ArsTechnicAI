/**
 * Two launches share one draft file and do not share browser storage.
 * The launch that opens a project resets its graph to empty while the file
 * is still loading, and an unmount during that window used to save the
 * empty graph over the draft — the picture disappeared with it.
 * An empty save may create a new draft. It may not replace one that has nodes.
 */
export function emptyDraftMayReplace(existingNodeCount: number, incomingNodeCount: number): boolean {
  return incomingNodeCount > 0 || existingNodeCount <= 0;
}

export function nodeCount(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  const nodes = (value as { nodes?: unknown }).nodes;
  return Array.isArray(nodes) ? nodes.length : 0;
}
