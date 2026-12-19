// R15.2 lane CARD2 — SP-1 hollow/filled ports, SP-2 icon = fit toggle, CH-8 input connector, CH-13 name + short id,
// CH-9b subtitle = status, E7 readable "+N inputs" / connected port labels.
import { readFileSync } from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PipelineEdge } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { cardName, characterStatus, displayTitle, shortCardId } from '@/lib/pipeline/nodeDisplay';
import { addSlotText, connectorModel, inputRows } from '@/lib/pipeline/adaptivePorts';
import {
  bindFitStore, clearFitMemory, fitToggleView, isCardFitted, markFitted, toggleCardFit,
} from '@/lib/pipeline/cardFit';

const CARD = readFileSync('components/workshop/PipelineNodeCard.tsx', 'utf8');
const CSS = readFileSync('components/workshop/WorkshopFlow.module.css', 'utf8');
const SLOT = readFileSync('components/workshop/prompt/addSlot.tsx', 'utf8');
const INSPECTOR = readFileSync('components/workshop/NodeInspector.tsx', 'utf8');

const edge = (from: string, to: string, toPort: string, fromPort = 'out'): PipelineEdge =>
  ({ id: `${from}>${to}.${toPort}`, from, fromPort, to, toPort, type: 'any' } as PipelineEdge);
const bibleCard = (id: string, name: string) => ({ id, type: 'character-profile', title: 'Character', params: { bible: { v: 1, name, identityLock: [], ageStages: [], looks: [], voice: { samples: [] }, refs: [], notes: {} } } });

describe('CH-13 · cardName + shortCardId', () => {
  it('a Character shows its bible name; empty → "Unnamed character"; other cards = displayTitle', () => {
    expect(cardName(bibleCard('c', 'Mara Voss') as never)).toBe('Mara Voss');
    expect(cardName(bibleCard('c', '  ') as never)).toBe('Unnamed character');
    // legacy card: params.name (bibleOf reads it lazily)
    expect(cardName({ type: 'character-profile', title: 'Character', params: { name: 'Louis' } })).toBe('Louis');
    const gen = { type: 'generate', title: 'Generate', params: {} };
    expect(cardName(gen)).toBe(displayTitle(gen));
  });
  it('"#" + 4 upper-case characters, lengthened until unique on the canvas', () => {
    const a = 'ebe74ef4-1111-4aaa-8bbb-000000000001';
    expect(shortCardId(a, [a, '8a0150d2-0000'])).toBe('#EBE7');
    expect(shortCardId(a, [])).toBe('#EBE7');
    expect(shortCardId(a, [a, 'ebe7ffff-0000'])).toBe('#EBE74');
    expect(shortCardId('ebe7ffff-0000', [a, 'ebe7ffff-0000'])).toBe('#EBE7F');
    expect(shortCardId('ab', ['ab'])).toBe('#AB');
  });
});

describe('CH-9b · Character subtitle = status only', () => {
  it('counts, no zero voice count, waiting pictures said out loud', () => {
    expect(characterStatus({ refs: [], voice: { samples: [] } })).toBe('No reference pictures yet');
    expect(characterStatus({ refs: [1], voice: { samples: [] } })).toBe('1 reference picture');
    expect(characterStatus({ refs: [1, 2], voice: { samples: [1] } })).toBe('2 reference pictures · 1 voice sample');
    expect(characterStatus({ refs: [], voice: { samples: [] } }, 1)).toBe('No reference pictures yet · 1 picture waiting for the library');
  });
  it('the card uses it for the Character, never the static def subtitle', () => {
    expect(CARD).toMatch(/characterStatus\(bibleOf\(node\), waitingPictures\)/);
  });
});

describe('SP-2 · fit toggle', () => {
  it('fitToggleView: fitted / free+cut / free+fits', () => {
    expect(fitToggleView({ fitted: true, overflow: false })).toMatchObject({ pressed: true, label: 'Back to your size', disabled: false });
    expect(fitToggleView({ fitted: false, overflow: true })).toMatchObject({ pressed: false, label: 'Fit card to its content', disabled: false });
    const off = fitToggleView({ fitted: false, overflow: false });
    expect(off.disabled).toBe(true);
    expect(off.title).toBe('Already fits its content');
    // never a key shortcut (F / N / / are the Film's)
    for (const v of [fitToggleView({ fitted: true, overflow: true }), fitToggleView({ fitted: false, overflow: true })]) {
      expect(v.title).not.toMatch(/\(F\)|\(N\)/);
    }
  });

  const S = () => usePipelineStore.getState();
  const settle = () => vi.advanceTimersByTime(1000);
  beforeEach(() => {
    vi.useFakeTimers(); S().clearAll(); settle();
    bindFitStore(usePipelineStore as never, (id) => cardName(S().nodes.find((n) => n.id === id)!));
  });
  afterEach(() => { S().clearAll(); settle(); vi.useRealTimers(); });

  it('fit → remembered size; press again → back to it; each press = ONE labelled undo step', () => {
    const id = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
    S().setNodeRect(id, { width: 300, height: 260 });
    settle();
    const depth = S().undoDepth;
    // what the card's fitToContent does: its own size write, then markFitted (same tick → same undo group)
    S().setNodeRect(id, { width: 440, height: 520 });
    markFitted(id, { width: 300, height: 260 });
    settle();
    expect(S().undoDepth).toBe(depth + 1);
    expect(S().undoLabel).toBe('Fitted Generate to its content');
    expect(isCardFitted(S().nodes.find((n) => n.id === id))).toBe(true);
    expect(toggleCardFit(id)).toBe('back');
    settle();
    const n = S().nodes.find((x) => x.id === id)!;
    expect([n.width, n.height, n.sizeBeforeFit]).toEqual([300, 260, undefined]);
    expect(S().undoDepth).toBe(depth + 2);
    expect(S().undoLabel).toBe('Back to your size for Generate');
    S().undo(); settle();
    expect(S().nodes.find((x) => x.id === id)!.width).toBe(440);
  });

  it('a re-fit keeps the FIRST free size; a manual resize forgets it', () => {
    const id = S().addNode('generate', { at: { x: 0, y: 0 } })!.id;
    markFitted(id, { width: 280, height: 240 });
    markFitted(id, { width: 999, height: 999 });
    expect(S().nodes.find((n) => n.id === id)!.sizeBeforeFit).toEqual({ width: 280, height: 240 });
    clearFitMemory(id);
    expect(isCardFitted(S().nodes.find((n) => n.id === id))).toBe(false);
  });

  // R17 L3 reverses SP-2/E5 on the card: the header icon FOLDS the card (fit moved to the corner double-click + the
  // inspector's Fit, which keep this memory/"Back" logic). The old gate pinned `<FitIconButton` ×2 / data-card-fit /
  // aria-pressed; it now pins the fold icon in the same two headers.
  it('card: one FOLD icon per header (R17 L3), no "Expand to fit content" button, resize clears the fit memory', () => {
    expect(CARD).not.toMatch(/Expand to fit content/);
    expect((CARD.match(/<FoldIconButton /g) ?? []).length).toBe(2); // Prompt header + every other card
    expect(CARD).not.toMatch(/<FitIconButton /);
    expect(CARD).toMatch(/data-card-fold=\{cardFolded \? 'folded' : 'open'\}/);
    expect(CARD).toMatch(/aria-expanded=\{!cardFolded\}/);
    expect(CARD).toMatch(/clearFitMemory\(node\.id\)/);
  });
});

describe('SP-1 · hollow = not connected, filled = connected', () => {
  it('every port carries data-port-wired; the add slot says false', () => {
    expect(CARD).toMatch(/data-port-wired=\{wiredIn \? 'true' : 'false'\}/);
    expect(CARD).toMatch(/data-port-wired=\{wiredOut \? 'true' : 'false'\}/);
    expect(CARD).toMatch(/data-port-wired="false"/);
  });
  it('CSS: both sides hollow (#10101e core) at rest, filled with the port colour when wired', () => {
    const block = (sel: string) => CSS.match(new RegExp(`\\n${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`))?.[1] ?? '';
    expect(block('.portIn')).toMatch(/background: #10101e/);
    expect(block('.portOut')).toMatch(/background: #10101e/);
    expect(CSS).toMatch(/\.port\[data-port-wired='true'\],[^{]*\{\s*background: var\(--port-tone/);
  });
});

describe('E7 · readable labels', () => {
  it('port labels ≥ 11 px; a connected INPUT keeps its label at rest (outputs on hover: no gap collisions)', () => {
    expect(CSS).toMatch(/\.portLabel \{[^}]*font-size: 11px/);
    expect(CSS).toMatch(/\.portIn\[data-port-wired='true'\] \.portLabel \{ opacity: 0\.96; \}/);
    expect(CARD).toMatch(/title=\{sub\.title !== sub\.text \? sub\.title : undefined\}/);
  });
  it('the add slot is ONE text: "+2 inputs" / "+1 input" with a tooltip naming them', () => {
    const rows = inputRows({ id: 'c', type: 'character-profile', params: {} }, new Set(['refs']));
    const add = rows.find((r) => r.kind === 'add')!;
    if (add.kind !== 'add') throw new Error('no add row');
    const t = addSlotText(add, true);
    expect(t.text).toBe('+2 inputs');
    expect(t.title).toMatch(/^2 more inputs: Prompt, Voice samples\./);
    const one = { ...add, hidden: add.hidden.slice(0, 1) };
    expect(addSlotText(one, true).text).toBe('+1 input');
    expect(addSlotText(add, false).text).toBe('+ input');
    expect(CARD).not.toMatch(/addSlotNumber/);
    expect(CSS).toMatch(/\.addSlotText \{[^}]*font-size: 11px/);
  });
});

describe('CH-8 · connector model', () => {
  const nodes = [
    { id: 'c', type: 'character-profile', title: 'Character', params: {} },
    { id: 'imp', type: 'import', title: 'Portrait_Louis', params: { kind: 'picture' } },
  ];
  it('Character with refs wired: Connected 1 (with its source), Can add 2 (Prompt, Voice samples) with makers', () => {
    const m = connectorModel(nodes[0], nodes, [edge('imp', 'c', 'refs')], (n) => n.title ?? n.type);
    expect(m.wired.map((w) => [w.port.id, w.sources.map((s) => s.title)])).toEqual([['refs', ['Portrait_Louis']]]);
    expect(m.addable.map((a) => a.port.id)).toEqual(['script', 'voice']);
    const makers = Object.fromEntries(m.addable.map((a) => [a.port.id, a.makers.map((k) => k.type)]));
    expect(makers.script[0]).toBe('prompt');
    expect(makers.voice[0]).toBe('import');
    expect(m.addable.every((a) => a.makers.length >= 1 && a.makers.length <= 2)).toBe(true);
  });
  it('Sheet: Style can add a Style DNA; a deleted source still reads', () => {
    const sheet = { id: 's', type: 'character-sheet-gen', title: 'Sheet', params: {} };
    const m = connectorModel(sheet, [sheet], [edge('gone', 's', 'character')]);
    expect(m.wired[0].sources[0].title).toBe('a deleted card');
    const style = m.addable.find((a) => a.port.id === 'style');
    expect(style?.makers.map((k) => k.type)).toContain('style-dna');
  });
  it('popover: Connected / Can add groups, drop rows, makers in one labelled step, refs through the picture chooser', () => {
    expect(SLOT).toMatch(/Connected · \{model\.wired\.length\}/);
    expect(SLOT).toMatch(/Can add · \{model\.addable\.length\}/);
    expect(SLOT).toMatch(/data-connector-drop/);
    expect(SLOT).toMatch(/labelLastEdit\(`Added \$\{maker\.title\} to \$\{cardName\(card\)\} · \$\{port\.label\}`\)/);
    expect(SLOT).toMatch(/pickRefsThroughImport\(nodeId\)/);
    expect(CARD).toMatch(/closest\('\[data-port\], \[data-connector-drop\]'\)/);
  });
});

describe('CH-13 · inspector header', () => {
  it('NodeInspector renders the shared title field (bible name + id chip for a Character)', () => {
    expect(INSPECTOR).toMatch(/<InspectorTitleField node=\{node\} className=\{styles\.inspectorTitleInput\} \/>/);
    expect(CARD).toMatch(/renameFromInspector\(node\.id, draft\)/);
    expect((CARD.match(/data-card-id=\{shortId\}/g) ?? []).length).toBe(2);
  });
});
