// R15.2 FIX lane CARD2 — F5 measured fit icon (C11, ADV2-03/16, BRK2-12), BRK2-09 empty name, ADV2-02 remove a link
// by mouse, ADV2-09/10/17 connector outside the card + counter-scaled, ADV2-06 pinned tiles vs group titles.
import { readFileSync } from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePipelineStore } from '@/stores/pipelineStore';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import {
  bindFitStore, fitChangesSomething, fitToggleView, isCardFitted, markFitted, toggleCardFit,
} from '@/lib/pipeline/cardFit';
import { linkName, removeLink } from '@/components/workshop/flow/removeLink';

const CARD = readFileSync('components/workshop/PipelineNodeCard.tsx', 'utf8');
const EDGES = readFileSync('components/workshop/flow/EdgeLayer.tsx', 'utf8');
const SLOT = readFileSync('components/workshop/prompt/addSlot.tsx', 'utf8');
const SLOT_CSS = readFileSync('components/workshop/prompt/PromptComposition.module.css', 'utf8');
const OVERVIEW = readFileSync('components/workshop/WorkshopOverview.tsx', 'utf8');

const S = () => usePipelineStore.getState();
const settle = () => vi.advanceTimersByTime(1000);
const node = (id: string) => S().nodes.find((n) => n.id === id)!;

describe('F5 · the fit icon state is measured', () => {
  it('free + a fit would change nothing → disabled, reason in the name AND the tooltip', () => {
    const off = fitToggleView({ fitted: false, canFit: false });
    expect(off).toMatchObject({ disabled: true, pressed: false });
    expect(off.label).toBe(off.title);
    expect(off.title).toBe('Already fits its content');
    expect(fitToggleView({ fitted: false, canFit: true })).toMatchObject({ disabled: false, label: 'Fit card to its content' });
    expect(fitToggleView({ fitted: true, canFit: false })).toMatchObject({ pressed: true, label: 'Back to your size' });
  });
  it('fitChangesSomething: 1 px or a neighbour to move', () => {
    expect(fitChangesSomething({ w: 504, h: 362 }, { w: 504, h: 362 })).toBe(false);
    expect(fitChangesSomething({ w: 504, h: 362 }, { w: 504.4, h: 362 })).toBe(false);
    expect(fitChangesSomething({ w: 504, h: 362 }, { w: 480, h: 362 })).toBe(true);
    expect(fitChangesSomething({ w: 320, h: 232 }, { w: 320, h: 232 }, [{ id: 'x' }])).toBe(true);
  });
  it('isCardFitted: a memory equal to the present size is NOT fitted (ADV2-16); sizeOf resolves defaults', () => {
    expect(isCardFitted({ width: 504, height: 362, sizeBeforeFit: { width: 504, height: 362 } })).toBe(false);
    expect(isCardFitted({ width: 320, height: 232, sizeBeforeFit: { width: 240, height: 180 } })).toBe(true);
    const sizeOf = (n: { width?: number; height?: number }) => ({ w: n.width ?? 240, h: n.height ?? 180 });
    expect(isCardFitted({ width: 240, height: 180, sizeBeforeFit: {} }, sizeOf)).toBe(false);
    expect(isCardFitted({ width: 240, height: 180, sizeBeforeFit: {} })).toBe(true); // raw compare without sizeOf
  });
  it('a nudged neighbour still in place keeps the card \"fitted\" even at the same size', () => {
    const mem = { width: 240, height: 180, moved: [{ id: 'b', from: { x: 820, y: 0 }, to: { x: 856, y: 0 } }] };
    const at = (x: number) => (id: string) => (id === 'b' ? { x, y: 0 } : undefined);
    expect(isCardFitted({ width: 240, height: 180, sizeBeforeFit: mem }, undefined, at(856))).toBe(true);
    expect(isCardFitted({ width: 240, height: 180, sizeBeforeFit: mem }, undefined, at(900))).toBe(false);
  });

  describe('store', () => {
    beforeEach(() => {
      vi.useFakeTimers(); S().clearAll(); settle();
      bindFitStore(usePipelineStore as never, (id) => cardName(node(id)));
    });
    afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

    it('BRK2-12: \"Back to your size\" returns the neighbours the fit pushed, in ONE labelled undo step', () => {
      const a = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
      const b = S().addNode('generate', { at: { x: 400, y: 0 } })!.id;
      S().setNodeRect(a, { x: 0, y: 0, width: 240, height: 180 });
      S().moveNodes({ [b]: { x: 260, y: 0 } });
      settle();
      const depth = S().undoDepth;
      // what the card's face fit does: size write + neighbour nudge + markFitted(moved) in one tick
      S().setNodeRect(a, { x: 0, y: 0, width: 320, height: 232 });
      S().moveNodes({ [b]: { x: 336, y: 0 } });
      markFitted(a, { width: 240, height: 180 }, [{ id: b, from: { x: 260, y: 0 }, to: { x: 336, y: 0 } }]);
      settle();
      expect(S().undoDepth).toBe(depth + 1);
      expect(node(a).sizeBeforeFit).toMatchObject({ moved: [{ id: b, from: { x: 260, y: 0 }, to: { x: 336, y: 0 } }] });
      expect(toggleCardFit(a)).toBe('back');
      settle();
      expect([node(a).width, node(a).height, node(a).sizeBeforeFit]).toEqual([240, 180, undefined]);
      expect([node(b).x, node(b).y]).toEqual([260, 0]);
      expect(S().undoDepth).toBe(depth + 2);
      expect(S().undoLabel).toBe('Back to your size for Generate');
      S().undo(); settle();
      expect([node(a).width, node(b).x]).toEqual([320, 336]);
    });

    it('a neighbour the user moved since the fit stays where the user put it', () => {
      const a = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
      const b = S().addNode('generate', { at: { x: 400, y: 0 } })!.id;
      S().setNodeRect(a, { x: 0, y: 0, width: 320, height: 232 });
      S().moveNodes({ [b]: { x: 336, y: 0 } });
      markFitted(a, { width: 240, height: 180 }, [{ id: b, from: { x: 260, y: 0 }, to: { x: 336, y: 0 } }]);
      settle();
      S().moveNodes({ [b]: { x: 700, y: 40 } });
      settle();
      expect(toggleCardFit(a)).toBe('back');
      expect([node(a).width, node(b).x, node(b).y]).toEqual([240, 700, 40]);
    });

    it('a stale memory (same size, no neighbour) is never a silent \"back\" step — the press fits instead', () => {
      const a = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
      S().setNodeRect(a, { x: 0, y: 0, width: 300, height: 260 });
      usePipelineStore.setState({ nodes: S().nodes.map((n) => (n.id === a ? { ...n, sizeBeforeFit: { width: 300, height: 260 } } : n)) });
      settle();
      const depth = S().undoDepth;
      expect(toggleCardFit(a)).toBe('fit');
      settle();
      expect(S().undoDepth).toBe(depth);
    });
  });

  // R17 L3: the icon is the FOLD toggle now (no measuring on hover — there is nothing to measure); it keeps the
  // ⇧/⌘ = pick and 2nd-click guards, and the ⇧-pick drag guard exempts `[data-card-fold]` (was `[data-card-fit]`).
  // The fit itself (corner double-click / inspector Fit) keeps "a fit that changes nothing writes nothing".
  it('card: fold icon ignores ⇧/⌘ presses (pick) and the 2nd click of a double-click; fit writes only on change', () => {
    expect(CARD).toMatch(/onPointerDown=\{\(e\) => \{ if \(!e\.shiftKey && !e\.metaKey\) e\.stopPropagation\(\); \}\}/);
    expect(CARD).toMatch(/if \(e\.shiftKey \|\| e\.metaKey \|\| e\.detail >= 2\) return;\s+usePipelineStore\.getState\(\)\.toggleCardFold\(nodeId\)/);
    expect(CARD).toMatch(/button, select, a'\) && !target\.closest\('\[data-card-fold\]'\)\) return;/);
    // a fit that changes nothing writes nothing
    expect(CARD).toMatch(/if \(!plan \|\| !fitChangesSomething\(size, \{ w: plan\.rect\.width, h: plan\.rect\.height \}, plan\.moves\)\)/);
    expect(CARD).toMatch(/markFitted\(node\.id, before, plan\.moves\.map/);
    expect(CARD).not.toMatch(/fitted=\{fitted\} overflow=/);
  });
});

describe('BRK2-09 · an emptied inspector name is no edit', () => {
  it('commit returns before renameFromInspector when the draft is blank', () => {
    const commit = CARD.slice(CARD.indexOf('const commit = () => {'), CARD.indexOf('const refused = renameFromInspector'));
    expect(commit).toMatch(/if \(!draft\.trim\(\) \|\| draft\.trim\(\) === name\.trim\(\)\) \{ setDraft\(null\)/);
  });
});

describe('ADV2-02 · a wire is removable by mouse', () => {
  beforeEach(() => { vi.useFakeTimers(); S().clearAll(); settle(); });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('removeLink = ONE undo step labelled with both card names and the port', () => {
    const a = S().addNode('prompt', { at: { x: 0, y: 0 } })!.id;
    const b = S().addNode('generate', { at: { x: 400, y: 0 } })!.id;
    usePipelineStore.setState({ edges: [{ id: 'e1', from: a, fromPort: 'out', to: b, toPort: 'prompt', type: 'text' } as never] });
    settle();
    const depth = S().undoDepth;
    expect(linkName('e1')).toMatch(/^Prompt → Generate/);
    expect(removeLink('e1')).toBe(true);
    settle();
    expect(S().edges).toHaveLength(0);
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toMatch(/^Removed link Prompt → Generate/);
    expect(removeLink('e1')).toBe(false);
    S().undo(); settle();
    expect(S().edges).toHaveLength(1);
  });

  it('EdgeLayer: the press stops at the wire (no canvas capture), click selects, Delete in capture removes, tooltip says so', () => {
    expect(EDGES).toMatch(/data-edge-hit/);
    expect(EDGES).toMatch(/if \(e\.button !== 0 \|\| usePipelineStore\.getState\(\)\.pendingEdge\) return;\n\s*e\.stopPropagation\(\);/);
    expect(EDGES).not.toMatch(/Click to remove link/);
    expect(EDGES).toMatch(/click to select this link, then press Delete or Remove link/);
    expect(EDGES).toMatch(/window\.addEventListener\('keydown', onKey, true\)/);
    expect(EDGES).toMatch(/e\.stopImmediatePropagation\(\);\n\s*removeLink\(picked\.id\)/);
    expect(EDGES).toMatch(/data-edge-remove/);
    expect(EDGES).not.toMatch(/onClick=\{\(e\) => \{ e\.stopPropagation\(\); usePipelineStore\.getState\(\)\.removeEdge/);
  });
});

describe('ADV2-09/10/17 · connector readable at the landing zoom, never over the face', () => {
  it('outside the card, counter-scaled by 1/zoom (never below 1), flips right when off the canvas', () => {
    expect(SLOT).toMatch(/const k = Math\.max\(1, 1 \/ Math\.max\(zoom \|\| 1, 0\.05\)\);/);
    expect(SLOT).toMatch(/\['--chooser-k' as string\]: k\.toFixed\(3\)/);
    expect(SLOT_CSS).toMatch(/\.chooserOutside \{[^}]*right: calc\(100% \+ 14px\);[^}]*transform: scale\(var\(--chooser-k, 1\)\)/);
    expect(SLOT_CSS).toMatch(/\.chooserOutside\[data-chooser-side='right'\]/);
  });
  it('maker words: an Import on a text input says \"Add text file\"', async () => {
    const { makerLabel } = await import('@/components/workshop/prompt/addSlot');
    expect(makerLabel({ type: 'character-profile' }, { id: 'script', type: 'text' }, { type: 'import', title: 'Import' })).toBe('Add text file');
    expect(makerLabel({ type: 'character-profile' }, { id: 'refs', type: 'image-set' }, { type: 'import', title: 'Import' })).toBe('Add Import…');
    expect(makerLabel({ type: 'character-profile' }, { id: 'script', type: 'script' }, { type: 'import', title: 'Import' })).toBe('Add text file');
    expect(makerLabel({ type: 'character-profile' }, { id: 'script', type: 'script' }, { type: 'prompt', title: 'Prompt' })).toBe('Add Prompt');
  });
  it('the card keeps its inputs unrolled while its connector is open (the slot row does not jump)', () => {
    expect(CARD).toMatch(/unrolled: collapse && \(hovered \|\| focusWithin \|\| connectorOpen\)/);
  });
});

describe('ADV2-06 · pinned tiles never sit under a group title', () => {
  it('tiles touching a plate header are marked covered (faded, caption hidden)', () => {
    expect(OVERVIEW).toMatch(/\[data-cluster-id\] \[data-group-header\]/);
    expect(OVERVIEW).toMatch(/data-viewer-covered=/);
    expect(readFileSync('components/workshop/WorkshopFlow.module.css', 'utf8')).toMatch(/\.viewerTile\[data-viewer-covered\] \{ opacity: 0\.12/);
  });
});
