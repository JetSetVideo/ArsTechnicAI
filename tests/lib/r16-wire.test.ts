// R16 WIRE — GN-1 (a picture never lands silently on Sketch; roles visible + switchable) and A11Y-07 (port hint / roving).
import { describe, expect, it } from 'vitest';
import type { PipelineEdge } from '@/types/pipeline';
import {
  ADD_SLOT_PORT_ID, dropRoute, inputRows, pendingTabRow, routeWire, usualFreeInput,
} from '@/lib/pipeline/adaptivePorts';
import {
  ROLE_PORT, bindRoleStore, inputRoleEdit, pictureRoleOf, portRoleSummary, setInputRole,
} from '@/lib/pipeline/pictureRoles';
import { landsOnUsualInput } from '@/lib/pipeline/wireGesture';
import { readFileSync } from 'node:fs';

const gen = (params: Record<string, unknown> = {}) => ({ id: "g", type: "generate", title: "Generate", params: { mode: "image", ...params } as Record<string, unknown> });
const imp = (id: string) => ({ id, type: "import", title: id, params: { kind: "picture" } as Record<string, unknown> });
const e = (id: string, from: string, toPort: string, type = 'image'): PipelineEdge =>
  ({ id, from, fromPort: 'out', to: 'g', toPort, type } as PipelineEdge);
const ids = (rows: ReturnType<typeof inputRows>) => rows.map((r) => (r.kind === 'add' ? ADD_SLOT_PORT_ID : r.port.id));

describe('GN-1 landing — a picture wire goes to Pictures', () => {
  it('picture wires land straight on their usual input; text keeps the chooser', () => {
    expect(landsOnUsualInput('image')).toBe(true);
    expect(landsOnUsualInput('text')).toBe(false);
    expect(dropRoute(gen(), 'image', new Set())).toMatchObject({ kind: 'port', port: { id: 'pictures' } });
    expect(dropRoute(gen(), 'image-set', new Set(['pictures']))).toMatchObject({ kind: 'port', port: { id: 'pictures' } });
    expect(dropRoute(gen(), 'text', new Set()).kind).toBe('choose');
    // routeWire itself is unchanged (the connector still lists every fitting input).
    const r = routeWire(gen(), 'image', new Set());
    expect(r.kind === 'choose' && r.ports.map((p) => p.id)).toEqual(['sketch', 'annotated', 'pictures']);
  });

  it('a pending picture wire reveals ONLY Pictures (no Sketch / Picture + notes rows beside it) — STR-05', () => {
    expect(ids(inputRows(gen(), new Set(['prompt']), { side: 'out', type: 'image' }))).toEqual(['prompt', ADD_SLOT_PORT_ID, 'pictures']);
    // Pictures already wired (shown at rest): nothing else is revealed under the pointer.
    expect(ids(inputRows(gen(), new Set(['prompt', 'pictures']), { side: 'out', type: 'image' }))).toEqual(['prompt', 'pictures', ADD_SLOT_PORT_ID]);
    // Text wires keep the R12 behaviour.
    expect(ids(inputRows(gen(), new Set(['pictures']), { side: 'out', type: 'text' }))).toEqual(['pictures', ADD_SLOT_PORT_ID, 'prompt', 'documents']);
  });

  it('no usual input on the card → the old rules (Character refs)', () => {
    expect(usualFreeInput({ id: 'c', type: 'character-profile', params: {} }, 'image', new Set())).toBeNull();
  });
});

describe('A11Y-07 — the roving Tab stop sits on the input that suits the pending wire', () => {
  it('picture → Pictures row; text → Prompt row; nothing pending → −1', () => {
    const wired = new Set(['prompt']);
    const pic = { side: 'out' as const, type: 'image' };
    const rows = inputRows(gen(), wired, pic);
    expect(rows[pendingTabRow(gen(), rows, wired, pic)]).toMatchObject({ kind: 'port', port: { id: 'pictures' } });
    const txt = { side: 'out' as const, type: 'text' };
    const trows = inputRows(gen(), wired, txt);
    expect(trows[pendingTabRow(gen(), trows, wired, txt)]).toMatchObject({ kind: 'port', port: { id: 'prompt' } });
    expect(pendingTabRow(gen(), rows, wired, null)).toBe(-1);
    expect(pendingTabRow(gen(), rows, wired, { side: 'in', type: 'image' })).toBe(-1);
  });

  it('card source: announcement names the keys, wire-start text no longer says "Tab to an input port"', () => {
    const src = readFileSync('components/workshop/PipelineNodeCard.tsx', 'utf8');
    expect(src).not.toContain('Tab to ${side === \'out\' ? \'an input\' : \'an output\'} port');
    expect(src).toContain('focus lands on its input for this wire');
    expect(src).toContain('pendingTabRow(');
  });
});

describe('pictureRoleOf / portRoleSummary', () => {
  const edges = [e('e1', 'a', 'pictures'), e('e2', 'b', 'pictures'), e('e3', 'c', 'sketch'), e('e4', 'd', 'annotated')];
  it('reads ports + params.roles; first Pictures wire = Subject', () => {
    const g = gen();
    expect(edges.map((x) => pictureRoleOf(x, g, edges))).toEqual(['subject', 'reference', 'sketch', 'notes']);
    expect(pictureRoleOf(e('p', 'x', 'prompt', 'text'), g, edges)).toBeNull();
    const g2 = gen({ roles: { a: 'reference', b: 'subject' } });
    expect(edges.slice(0, 2).map((x) => pictureRoleOf(x, g2, edges))).toEqual(['reference', 'subject']);
    expect(pictureRoleOf(edges[0], gen({ roles: { a: 'style' } }), edges)).toBe('reference');
    expect(ROLE_PORT).toEqual({ subject: 'pictures', reference: 'pictures', sketch: 'sketch', notes: 'annotated' });
  });
  it('summarises a port for the card label', () => {
    const g = gen();
    expect(portRoleSummary(g, 'pictures', [...edges, e('e5', 'f', 'pictures')])).toBe('Subject + 2 References');
    expect(portRoleSummary(g, 'sketch', edges)).toBe('Sketch');
    expect(portRoleSummary(g, 'prompt', edges)).toBeNull();
  });
});

describe('inputRoleEdit / setInputRole — one labelled step, no picture lost', () => {
  const nodes = [gen(), imp('Portrait'), imp('Street')];
  it('Sketch → Subject moves the SAME edge to Pictures and stores the role', () => {
    const edges = [e('s1', 'Portrait', 'sketch')];
    const r = inputRoleEdit(nodes, edges, 'g', 's1', 'subject');
    expect(r.ok && r.changed).toBe(true);
    if (!r.ok) return;
    expect(r.edges).toEqual([{ ...edges[0], toPort: 'pictures' }]);
    expect(r.nodes.find((n) => n.id === 'g')?.params.roles).toEqual({ Portrait: 'subject' });
    expect(r.label).toBe('Set Portrait as Subject of Generate');
  });
  it('Subject → Sketch forgets the stored role; Reference ↔ Subject only writes params', () => {
    const g = gen({ roles: { Portrait: 'subject' } });
    const edges = [e('p1', 'Portrait', 'pictures')];
    const r = inputRoleEdit([g, ...nodes.slice(1)], edges, 'g', 'p1', 'sketch');
    expect(r.ok && r.edges[0].toPort).toBe('sketch');
    expect(r.ok && r.nodes[0].params.roles).toEqual({});
    const ref = inputRoleEdit([g, ...nodes.slice(1)], edges, 'g', 'p1', 'reference');
    expect(ref.ok && ref.edges).toBe(edges);
    expect(ref.ok && ref.nodes[0].params.roles).toEqual({ Portrait: 'reference' });
  });
  it('a taken Picture + notes hands its old picture to Pictures as Reference', () => {
    const edges = [e('n1', 'Street', 'annotated'), e('p1', 'Portrait', 'pictures')];
    const r = inputRoleEdit(nodes, edges, 'g', 'p1', 'notes');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.edges.map((x) => [x.id, x.toPort])).toEqual([['n1', 'pictures'], ['p1', 'annotated']]);
    expect(r.nodes[0].params.roles).toEqual({ Street: 'reference' });
    expect(r.edges).toHaveLength(2);
  });
  it('same role = no change; non-picture wire / unknown edge refused', () => {
    const edges = [e('p1', 'Portrait', 'pictures')];
    const same = inputRoleEdit(nodes, edges, 'g', 'p1', 'subject');
    expect(same.ok && same.changed).toBe(false);
    expect(inputRoleEdit(nodes, [e('t', 'Portrait', 'prompt', 'text')], 'g', 't', 'sketch').ok).toBe(false);
    expect(inputRoleEdit(nodes, edges, 'g', 'nope', 'sketch').ok).toBe(false);
  });
  it('refuses a twin wire (same output already on the target port)', () => {
    const edges = [e('p1', 'Portrait', 'pictures'), e('s1', 'Portrait', 'sketch')];
    expect(inputRoleEdit(nodes, edges, 'g', 's1', 'subject').ok).toBe(false);
  });
  it('setInputRole = one setState + labelLastEdit', () => {
    let state = { nodes: [...nodes], edges: [e('s1', 'Portrait', 'sketch')], labelLastEdit: (l: string) => { labels.push(l); } };
    const labels: string[] = [];
    let writes = 0;
    bindRoleStore({
      getState: () => state as never,
      setState: (p) => { writes += 1; state = { ...state, ...(p as object) }; },
    });
    expect(setInputRole('g', 's1', 'reference')).toEqual({ ok: true, label: 'Set Portrait as Reference of Generate' });
    expect(writes).toBe(1);
    expect(labels).toEqual(['Set Portrait as Reference of Generate']);
    expect(state.edges[0].toPort).toBe('pictures');
    expect(setInputRole('g', 's1', 'reference').ok).toBe(true);
    expect(writes).toBe(1);
  });
});
