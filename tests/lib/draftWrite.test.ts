import { describe, expect, it } from 'vitest';
import { emptyDraftMayReplace, nodeCount } from '../../lib/pipeline/draftWrite';

describe('emptyDraftMayReplace', () => {
  it('lets a graph with nodes replace whatever is on disk', () => {
    expect(emptyDraftMayReplace(4, 1)).toBe(true);
  });

  it('lets an empty graph create a draft that does not exist yet', () => {
    expect(emptyDraftMayReplace(0, 0)).toBe(true);
  });

  it('refuses to replace a draft that already has the picture', () => {
    expect(emptyDraftMayReplace(2, 0)).toBe(false);
  });
});

describe('nodeCount', () => {
  it('counts nodes and treats anything else as empty', () => {
    expect(nodeCount({ nodes: [{ id: 'a' }, { id: 'b' }] })).toBe(2);
    expect(nodeCount(null)).toBe(0);
    expect(nodeCount({ nodes: 'nope' })).toBe(0);
  });
});
