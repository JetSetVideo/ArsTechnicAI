/**
 * R12 FIX wave — lane WIRE-FIX: loops refused at wire time, keyboard wiring decisions, the cursor hint clamp,
 * backward-wire routing, Fit inside the usable canvas, Add-node search ranking + French words, chooser order,
 * stage guard and the selection sentence.
 */
import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { usePipelineStore } from '../../stores/pipelineStore';
import { useToastStore } from '../../stores/toastStore';
import { PIPELINE_NODE_DEFS, STAGES, STAGE_ORDER, nodesForStage } from '@/lib/pipeline/catalog';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import {
  HINT_OFFSET, hintPlacement, keyboardWheelPoint, loopRefusal, opensWheelFromKeyboard, portKeyAction, portKeyStep,
  usualInputsFirst, wouldCloseLoop,
} from '@/lib/pipeline/wireGesture';
import { FRENCH_SEARCH_TERMS, bestRank, foldSearch, menuKeyStep, nodeSearchRank, rankNodeDefs } from '@/lib/pipeline/addMenuSearch';
import { backwardLaneY, backwardRoute, backwardWirePath, isBackwardWire, roundedOrthoPath } from '@/lib/pipeline/wireRoute';
import { contentBox, fitViewport } from '@/lib/pipeline/viewFit';
import { FALLBACK_STAGE, knownStage } from '@/lib/pipeline/stageGuard';
import { cardGroupLabel, selectionMessage } from '@/lib/pipeline/selectionAnnounce';

const store = () => usePipelineStore.getState();
const addPrompt = (title: string, x: number) => {
  const node = store().addNode('prompt', { at: { x, y: 100 } })!;
  store().renameNode(node.id, title);
  return node.id;
};
const link = (from: string, to: string) => {
  store().startEdge(from, 'text', 'text', 'out');
  return store().completeEdge(to, 'context', 'text', 'in');
};

describe('loops are refused at wire time (completeEdge)', () => {
  beforeEach(() => {
    usePipelineStore.setState({ nodes: [], edges: [], pendingEdge: null, selectedId: null });
    useToastStore.setState({ toasts: [] });
  });

  it('wouldCloseLoop: direct, indirect, self; a fork or a parallel wire is no loop', () => {
    const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a', to: 'd' }];
    expect(wouldCloseLoop(edges, 'b', 'a')).toBe(true);
    expect(wouldCloseLoop(edges, 'c', 'a')).toBe(true);
    expect(wouldCloseLoop(edges, 'x', 'x')).toBe(true);
    expect(wouldCloseLoop(edges, 'd', 'c')).toBe(false);
    expect(wouldCloseLoop(edges, 'a', 'c')).toBe(false);
    expect(wouldCloseLoop([], 'a', 'b')).toBe(false);
  });

  it('a wire that closes a loop is refused, the pending wire is dropped and ONE toast names both cards', () => {
    const light = addPrompt('Light', 0);
    const style = addPrompt('Style', 400);
    const scene = addPrompt('Scene', 800);
    expect(link(light, style)).toBe(true);
    expect(link(style, scene)).toBe(true);
    const before = store().edges.length;
    expect(link(scene, light)).toBe(false);
    expect(link(scene, light)).toBe(false);
    expect(store().edges.length).toBe(before);
    expect(store().pendingEdge).toBeNull();
    const toasts = useToastStore.getState().toasts.filter((t) => t.title === 'This wire would make a loop');
    expect(toasts).toHaveLength(1);
    expect(toasts[0].message).toContain('Light already feeds Scene');
    // The text of the would-be target is untouched (no @tag inserted for a refused wire).
    expect(store().nodes.find((n) => n.id === light)?.params.text ?? '').not.toContain('@{script:');
  });

  it('wires that do not close a loop still connect (fan-out and fan-in)', () => {
    const a = addPrompt('A', 0);
    const b = addPrompt('B', 400);
    const c = addPrompt('C', 800);
    expect(link(a, b)).toBe(true);
    expect(link(a, c)).toBe(true);
    expect(link(b, c)).toBe(true);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('loopRefusal says what to do', () => {
    expect(loopRefusal('Shot', 'Style')).toEqual({
      title: 'This wire would make a loop',
      message: 'Style already feeds Shot, so Shot cannot feed Style too. Nothing was connected.',
    });
  });
});

describe('keyboard wiring decisions (A1)', () => {
  it('portKeyStep: arrows wrap, Home/End jump, other keys are not moves', () => {
    expect(portKeyStep('ArrowDown', 0, 3)).toBe(1);
    expect(portKeyStep('ArrowRight', 2, 3)).toBe(0);
    expect(portKeyStep('ArrowUp', 0, 3)).toBe(2);
    expect(portKeyStep('Home', 2, 3)).toBe(0);
    expect(portKeyStep('End', 0, 3)).toBe(2);
    expect(portKeyStep('Enter', 0, 3)).toBeNull();
    expect(portKeyStep('ArrowDown', 0, 0)).toBeNull();
  });

  it('portKeyAction: an opposite-side port completes the pending wire, anything else starts one', () => {
    const fromOutput = { from: 'a', fromPort: 'text', portType: 'text', origin: 'output' as const };
    const fromInput = { from: '', fromPort: '', portType: 'text', origin: 'input' as const, to: 'b', toPort: 'context' };
    expect(portKeyAction(null, 'out')).toBe('start');
    expect(portKeyAction(fromOutput, 'in')).toBe('complete');
    expect(portKeyAction(fromOutput, 'out')).toBe('start');
    expect(portKeyAction(fromInput, 'out')).toBe('complete');
    expect(portKeyAction(fromInput, 'in')).toBe('start');
  });

  it('opensWheelFromKeyboard: Enter, Space, the menu key and Shift+F10 only', () => {
    expect(opensWheelFromKeyboard({ key: 'Enter', shiftKey: false })).toBe(true);
    expect(opensWheelFromKeyboard({ key: ' ', shiftKey: false })).toBe(true);
    expect(opensWheelFromKeyboard({ key: 'ContextMenu', shiftKey: false })).toBe(true);
    expect(opensWheelFromKeyboard({ key: 'F10', shiftKey: true })).toBe(true);
    expect(opensWheelFromKeyboard({ key: 'F10', shiftKey: false })).toBe(false);
    expect(opensWheelFromKeyboard({ key: 'ArrowLeft', shiftKey: false })).toBe(false);
  });

  it('keyboardWheelPoint: out of the port on its own side, kept inside the canvas', () => {
    const bounds = { left: 0, top: 0, right: 1000, bottom: 600 };
    expect(keyboardWheelPoint({ x: 300, y: 200 }, 'out', bounds)).toEqual({ x: 460, y: 200 });
    expect(keyboardWheelPoint({ x: 300, y: 200 }, 'in', bounds)).toEqual({ x: 140, y: 200 });
    expect(keyboardWheelPoint({ x: 950, y: 590 }, 'out', bounds)).toEqual({ x: 976, y: 576 });
    expect(keyboardWheelPoint({ x: 40, y: -10 }, 'in', bounds)).toEqual({ x: 24, y: 24 });
  });
});

describe('cursor hint placement (SF-1)', () => {
  const size = { w: 395, h: 27 };
  it('sits below-right of the pointer when it fits', () => {
    expect(hintPlacement({ pointer: { x: 100, y: 100 }, size, usable: { right: 1000, bottom: 600 } }))
      .toEqual({ left: 100 + HINT_OFFSET.x, top: 100 + HINT_OFFSET.y });
  });
  it('flips above the pointer before the open Film dock / bottom edge (was drawn off-screen at y 648 of 640)', () => {
    const placed = hintPlacement({ pointer: { x: 272, y: 630 }, size, usable: { right: 556, bottom: 520 } });
    expect(placed.top + size.h).toBeLessThanOrEqual(520 - 8);
    expect(placed.left + size.w).toBeLessThanOrEqual(556 - 8);
  });
  it('flips left before the inspector and never goes past the top-left margin', () => {
    const placed = hintPlacement({ pointer: { x: 900, y: 10 }, size, usable: { right: 950, bottom: 600 } });
    expect(placed.left).toBe(900 - HINT_OFFSET.x - size.w);
    expect(hintPlacement({ pointer: { x: 5, y: 5 }, size: { w: 2000, h: 900 }, usable: { right: 300, bottom: 200 } }))
      .toEqual({ left: 8, top: 8 });
  });
});

describe('backward wires go around the cards (NB-06)', () => {
  const left = { x: 100, y: 100, w: 300, h: 200 };
  const right = { x: 700, y: 100, w: 300, h: 200 };
  // The newbie's wire: output of the right card (x 1000) into the input of the left card (x 100).
  const from = { x: 1000, y: 152 };
  const to = { x: 100, y: 152 };

  it('isBackwardWire: right → left (or too short to curve) only', () => {
    expect(isBackwardWire(from, to)).toBe(true);
    expect(isBackwardWire({ x: 400, y: 0 }, { x: 700, y: 0 })).toBe(false);
    expect(isBackwardWire({ x: 400, y: 0 }, { x: 420, y: 0 })).toBe(true);
  });

  it('the horizontal run passes below (or above) both cards, never through them', () => {
    // Ports near the top of the cards: going above is the shorter detour.
    expect(backwardLaneY(from, to, right, left)).toBe(100 - 24);
    expect(backwardLaneY({ x: 1000, y: 280 }, { x: 100, y: 280 }, right, left)).toBe(300 + 24);
    const route = backwardRoute(from, to, right, left);
    const run = route.slice(2, 4);
    for (const box of [left, right]) {
      expect(run.every((p) => p.y > box.y + box.h || p.y < box.y)).toBe(true);
    }
    expect(route[1].x).toBeGreaterThan(right.x + right.w);
    expect(route[4].x).toBeLessThan(left.x);
  });

  it('uses the gap between cards when one sits clearly above the other', () => {
    const low = { x: 700, y: 600, w: 300, h: 200 };
    expect(backwardLaneY({ x: 1000, y: 650 }, to, low, left)).toBe((300 + 600) / 2);
  });

  it('draws rounded corners and ends exactly on both ports', () => {
    const d = backwardWirePath(from, to, right, left);
    expect(d.startsWith('M 1000 152')).toBe(true);
    expect(d.endsWith('L 100 152')).toBe(true);
    expect((d.match(/Q /g) ?? []).length).toBe(4);
    expect(roundedOrthoPath([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBe('M 0 0 L 10 0');
  });
});

describe('Fit inside the usable canvas (NB-04)', () => {
  it('the fitted content stays left of the inspector and above the open Film dock', () => {
    const content = contentBox([{ x: 0, y: 0, w: 300, h: 200 }, { x: 900, y: 0, w: 300, h: 200 }])!;
    const area = { left: 0, top: 0, width: 1122, height: 680 };
    const vp = fitViewport(content, area, { pad: 48, zoomMin: 0.1, zoomMax: 1.2 });
    const right = vp.x + (content.x + content.w) * vp.zoom;
    const bottom = vp.y + (content.y + content.h) * vp.zoom;
    expect(right).toBeLessThanOrEqual(1122 - 48 + 0.001);
    expect(bottom).toBeLessThanOrEqual(680 - 48 + 0.001);
    expect(vp.x + content.x * vp.zoom).toBeGreaterThanOrEqual(48 - 0.001);
  });
  it('clamps the zoom and handles an empty canvas', () => {
    expect(contentBox([])).toBeNull();
    const tiny = fitViewport({ x: 0, y: 0, w: 10, h: 10 }, { left: 0, top: 0, width: 1000, height: 800 }, { pad: 48, zoomMin: 0.1, zoomMax: 1.2 });
    expect(tiny.zoom).toBe(1.2);
    const huge = fitViewport({ x: 0, y: 0, w: 1e6, h: 10 }, { left: 0, top: 0, width: 1000, height: 800 }, { pad: 48, zoomMin: 0.1, zoomMax: 1.2 });
    expect(huge.zoom).toBe(0.1);
  });
});

describe('R13 D11: canvas clamps follow the Film dock, never the retired strip', () => {
  const read = (f: string) => readFileSync(`${process.cwd()}/${f}`, 'utf8');
  const clampFiles = ['components/workshop/flow/useViewGlide.ts', 'components/workshop/flow/PendingWireHint.tsx', 'components/workshop/flow/LinkWheelOverlay.tsx'];

  it('the strip component is gone and no clamp reads [data-film-strip]', () => {
    expect(existsSync(`${process.cwd()}/components/workshop/SceneStrip.tsx`)).toBe(false);
    for (const f of clampFiles) expect(read(f)).not.toContain('data-film-strip');
  });

  it('one dock-aware path: [data-film-editor] top when open, the full canvas height otherwise', () => {
    expect(read(clampFiles[0])).toContain("FILM_DOCK_SELECTOR = '[data-film-editor]'");
    for (const f of clampFiles) expect(read(f)).toContain('filmDockTop(');
    const area = { left: 0, top: 0, width: 1122, height: 772 };
    const docked = { ...area, height: 520 };
    const content = contentBox([{ x: 0, y: 0, w: 300, h: 900 }])!;
    const full = fitViewport(content, area, { pad: 48, zoomMin: 0.1, zoomMax: 1.2 });
    const above = fitViewport(content, docked, { pad: 48, zoomMin: 0.1, zoomMax: 1.2 });
    expect(full.y + 900 * full.zoom).toBeLessThanOrEqual(772 - 48 + 0.001);
    expect(above.y + 900 * above.zoom).toBeLessThanOrEqual(520 - 48 + 0.001);
    const hint = { w: 395, h: 27 };
    expect(hintPlacement({ pointer: { x: 100, y: 600 }, size: hint, usable: { right: 1122, bottom: 772 } }).top).toBe(600 + HINT_OFFSET.y);
    expect(hintPlacement({ pointer: { x: 100, y: 600 }, size: hint, usable: { right: 1122, bottom: 520 } }).top + hint.h).toBeLessThanOrEqual(520 - 8);
  });
});

describe('Add node search: ranking and French words (PWR-4, SF-4)', () => {
  const addable = STAGE_ORDER.flatMap((stage) => nodesForStage(stage)).filter(isAddable);

  it('"Prompt" ranks the Prompt card above "Prompt Lab (AI)", and its group comes first', () => {
    const ranked = rankNodeDefs(addable, 'Prompt');
    expect(ranked[0].type).toBe('prompt');
    expect(ranked.map((d) => d.type)).toContain('prompt-craft');
    expect(nodeSearchRank(PIPELINE_NODE_DEFS['prompt-craft'], 'prompt lab')).toBe(0);
    const visual = nodesForStage('visual').filter(isAddable);
    const script = nodesForStage('script').filter(isAddable);
    expect(bestRank(visual, 'prompt')).toBeLessThan(bestRank(script, 'prompt'));
  });

  it('French words find their cards, accents ignored', () => {
    for (const [word, type] of [['texte', 'prompt'], ['invite', 'prompt'], ['scénario', 'prompt'], ['générer', 'generate'],
      ['generer', 'generate'], ['personnage', 'character-profile'], ['image', 'generate'], ['importer', 'import']] as const) {
      expect(rankNodeDefs(addable, word).map((d) => d.type), word).toContain(type);
    }
    expect(foldSearch('  Générer  ')).toBe('generer');
  });

  it('every French term names real types; unknown words find nothing', () => {
    for (const types of Object.values(FRENCH_SEARCH_TERMS)) {
      for (const type of types) expect(PIPELINE_NODE_DEFS[type], type).toBeDefined();
    }
    expect(rankNodeDefs(addable, 'zzqx')).toEqual([]);
    expect(nodeSearchRank(PIPELINE_NODE_DEFS.prompt, '')).toBe(3);
  });

  it('menuKeyStep: ↓ from nothing = first, ↑ from nothing = last, wraps', () => {
    expect(menuKeyStep('ArrowDown', -1, 4)).toBe(0);
    expect(menuKeyStep('ArrowUp', -1, 4)).toBe(3);
    expect(menuKeyStep('ArrowDown', 3, 4)).toBe(0);
    expect(menuKeyStep('End', 0, 4)).toBe(3);
    expect(menuKeyStep('Enter', 0, 4)).toBeNull();
    expect(menuKeyStep('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('add-slot chooser order (PWR-10)', () => {
  const generateInputs = PIPELINE_NODE_DEFS.generate.inputs;
  it('a picture wire lists Pictures before Sketch; the rest keep their order', () => {
    const fits = generateInputs.filter((p) => ['sketch', 'annotated', 'pictures'].includes(p.id));
    expect(usualInputsFirst(fits, 'image').map((p) => p.id)).toEqual(['pictures', 'sketch', 'annotated']);
  });
  it('a type with no usual input keeps the given order', () => {
    const fits = generateInputs.filter((p) => ['style', 'palette'].includes(p.id));
    expect(usualInputsFirst(fits, 'style').map((p) => p.id)).toEqual(['style', 'palette']);
  });
});

describe('stage guard (NB-22) and selection sentence (A5)', () => {
  it('knownStage: a known stage, else the type stage, else the fallback', () => {
    expect(knownStage('script', 'prompt')).toBe('script');
    expect(knownStage(undefined, 'generate')).toBe(PIPELINE_NODE_DEFS.generate.stage);
    expect(knownStage('nope', 'no-such-type')).toBe(FALLBACK_STAGE);
    expect(STAGES[knownStage(null)]).toBeDefined();
  });

  it('selectionMessage / cardGroupLabel', () => {
    expect(selectionMessage({ title: 'Mood', typeTitle: 'Prompt' }, 0)).toBe('Selected Prompt card Mood');
    expect(selectionMessage({ title: 'Prompt', typeTitle: 'Prompt' }, 0)).toBe('Selected Prompt card');
    expect(selectionMessage(null, 3)).toBe('3 cards picked');
    expect(selectionMessage(null, 1)).toBe('1 card picked');
    expect(selectionMessage(null, 0)).toBe('');
    expect(cardGroupLabel({ title: 'Mood', typeTitle: 'Prompt' })).toBe('Mood · Prompt card');
  });
});
