// R15 PT-1 (lane PORTS): collapsePorts cards fold unwired optional inputs into '+N'; hover/focus unrolls them BELOW
// every at-rest row, so wire ends (geometry) and card height (portFloor) never move.
import { describe, expect, it } from 'vitest';
import type { PipelineEdge } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import {
  ADD_SLOT_PORT_ID, collapsesPorts, hiddenInputs, inputRowCount, inputRowIndex, inputRows, isAdaptiveType,
  setAdaptiveEdgeSource, wiredInputIds, type InputRow,
} from '@/lib/pipeline/adaptivePorts';
import { portFloor, unrolledFloor, unrolledOverhang } from '@/lib/pipeline/nodeSizing';

const ids = (rows: InputRow[]) => rows.map((r) => (r.kind === 'add' ? r.label : r.port.id));
const edge = (from: string, to: string, toPort: string): PipelineEdge =>
  ({ id: `${from}>${to}.${toPort}`, from, fromPort: 'out', to, toPort, type: 'any' } as PipelineEdge);

const char = { id: 'c', type: 'character-profile', params: {} };
const sheet = { id: 's', type: 'character-sheet-gen', params: {} };
const gen = { id: 'g', type: 'generate', params: { mode: 'image' } };

describe('R15 PT-1 collapsed ports', () => {
  it('collapsePorts types are adaptive; Prompt and Generate keep their R12 answers', () => {
    expect(PIPELINE_NODE_DEFS['character-profile'].collapsePorts).toBe(true);
    expect(collapsesPorts('character-profile')).toBe(true);
    expect(collapsesPorts('character-sheet-gen')).toBe(true);
    expect(collapsesPorts('generate')).toBe(false);
    expect(isAdaptiveType('character-profile')).toBe(true);
    expect(isAdaptiveType('character-sheet-gen')).toBe(true);
    expect(isAdaptiveType('generate')).toBe(true);
    expect(isAdaptiveType('prompt')).toBe(false);
  });

  it('at rest: wired ports + one "+N" slot (SPEC accept: Character with refs wired = refs + "+2")', () => {
    const rows = inputRows(char, new Set(['refs']));
    expect(ids(rows)).toEqual(['refs', '+2']);
    const add = rows[1];
    expect(add.kind === 'add' && add.hidden.map((p) => p.id)).toEqual(['script', 'voice']);
    expect(ids(inputRows(char, new Set()))).toEqual(['+3']);
    expect(ids(inputRows(sheet, new Set(['character'])))).toEqual(['character', '+2']);
  });

  it('hover / focus unrolls every hidden port BELOW the slot; wired rows keep their index', () => {
    const wired = new Set(['refs']);
    const open = inputRows(char, wired, null, { unrolled: true });
    expect(ids(open)).toEqual(['refs', '+2', 'script', 'voice']);
    expect(open.slice(2).every((r) => r.kind === 'port' && r.revealed)).toBe(true);
    expect(open.slice(0, 2).every((r) => r.kind === 'add' || !r.revealed)).toBe(true);
    // every at-rest row sits at the same index once unrolled
    const rest = inputRows(char, wired);
    rest.forEach((r, i) => expect(ids([open[i]])).toEqual(ids([r])));
  });

  it('wire ends never move: geometry rows ignore hover for every wired subset', () => {
    const ports = ['script', 'refs', 'voice'];
    for (let mask = 0; mask < 8; mask++) {
      const wired = new Set(ports.filter((_, i) => mask & (1 << i)));
      const open = inputRows(char, wired, null, { unrolled: true });
      for (const id of wired) {
        expect(open.findIndex((r) => r.kind === 'port' && r.port.id === id)).toBe(inputRowIndex(char, id, wired));
      }
    }
  });

  it('unrolled + pending wire does not duplicate a revealed port', () => {
    const open = inputRows(char, new Set(), { side: 'out', type: 'audio' }, { unrolled: true });
    expect(ids(open)).toEqual(['+3', 'script', 'refs', 'voice']);
    // pending alone still reveals only compatible ones (R12 behaviour kept)
    expect(ids(inputRows(char, new Set(), { side: 'out', type: 'audio' }))).toEqual(['+3', 'voice']);
  });

  it('nothing hidden → no slot (wired multi ports take more wires themselves)', () => {
    const all = new Set(['script', 'refs', 'voice']);
    expect(ids(inputRows(char, all))).toEqual(['script', 'refs', 'voice']);
    expect(hiddenInputs(char, all)).toEqual([]);
    expect(ids(inputRows(char, all, null, { unrolled: true }))).toEqual(['script', 'refs', 'voice']);
  });

  it('Generate ignores `unrolled` (count-adaptive, not collapsePorts) and keeps "+ input"', () => {
    const wired = new Set(['pictures']);
    expect(ids(inputRows(gen, wired, null, { unrolled: true }))).toEqual(['pictures', '+ input']);
    const rows = inputRows(gen, wired);
    expect(rows[1].kind === 'add' && rows[1].label).toBe('+ input');
  });

  it('card height and wire geometry read at-rest rows only; unrolled overhang is reported, not applied', () => {
    const edges = [edge('i', 'c', 'refs')];
    setAdaptiveEdgeSource(() => edges);
    try {
      expect(inputRowCount(char)).toBe(2);
      const floor = portFloor(char);
      expect(floor).toBe(52 + 22 + 36);
      const wired = wiredInputIds('c', edges);
      expect(unrolledFloor(char, wired)).toBe(52 + 3 * 22 + 36);
      expect(unrolledOverhang(char, floor, wired)).toBe(2 * 22);
      expect(unrolledOverhang(char, 200, wired)).toBe(0);
      expect(portFloor(char)).toBe(floor);
    } finally {
      setAdaptiveEdgeSource(null);
    }
    // without a source (server, tests) every port is drawn as before
    expect(inputRowCount(char)).toBe(3);
  });

  it('the add slot keeps its pseudo id contract', () => {
    expect(ADD_SLOT_PORT_ID).toBe('+input');
  });
});
