// R19 CATALOG (P2 honest nodes, P6 rename): fake Seed gone, Animate Image / Music / SFX say what they make,
// "Cut out (AI) & background" — and no existing card's fingerprint / run key moves.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PipelineEdge, PipelineNode } from '@/types/pipeline';
import { PIPELINE_NODE_DEFS, buildPrompt, defaultParams } from '@/lib/pipeline/catalog';
import { isPaidNode, isUpToDate, nodeFingerprint, ranUnchanged } from '@/lib/pipeline/runQuote';
import { nodeOutputs } from '@/lib/pipeline/nodePorts';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import { HONEST_OUTPUT_TYPES, reconcileHonestOutputs } from '@/lib/pipeline/nodes/honestOutputs';

const root = resolve(__dirname, '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

/** The 10 generic picture cards that showed a Seed field until 360eed5 (audit M6). */
const SEED_TYPES = ['moodboard-gen', 'character-sheet-gen', 'location-plate-gen', 'prop-design', 'storyboard-frame',
  'sketch-gen', 'keyframe-gen', 'image-edit', 'image-to-video', 'thumbnail-gen'];

// Cards as a 360eed5 project saved them: a stored seed + seedLock on every seed type, Animate / Music / SFX wired
// downstream with the OLD frozen wire types ('video', 'audio').
const v = (id: string, extra: Record<string, unknown> = {}) => ({ id, label: 'v1', createdAt: 1, updatedAt: 2, seed: 4242, meta: { runKey: 'k', ranKey: 'k' }, ...extra });
function fixtureGraph(): { nodes: PipelineNode[]; edges: PipelineEdge[] } {
  const nodes: Record<string, unknown>[] = SEED_TYPES.map((t, i) => ({ id: `n${i}`, type: t, stage: 'visual', slot: i, title: t, status: 'done',
    params: { seed: 1234 + i, seedLock: true, variantCount: 1, aspectRatio: '16:9', imageSize: '1K', extra: 'x' },
    variants: [v(`v${i}`, { image: 'data:image/png;base64,AA' })], activeVariantId: `v${i}` }));
  nodes.push({ id: 'mus', type: 'music-gen', stage: 'audio', slot: 0, title: 'Music', status: 'done', params: { genre: 'ambient', bpm: 90, variantCount: 1 }, variants: [v('vm', { text: 'brief' })], activeVariantId: 'vm' });
  nodes.push({ id: 'sfx', type: 'sfx-gen', stage: 'audio', slot: 1, title: 'SFX', status: 'done', params: { description: 'rain', variantCount: 1 }, variants: [v('vs', { text: 'cues' })], activeVariantId: 'vs' });
  nodes.push({ id: 'mix', type: 'audio-mix', stage: 'audio', slot: 2, title: 'Mix', status: 'done', params: {}, variants: [v('vx', { text: 'sheet' })], activeVariantId: 'vx' });
  nodes.push({ id: 'film', type: 'film', stage: 'assembly', slot: 0, title: 'Film', status: 'idle', params: {}, variants: [] });
  nodes.push({ id: 'stab', type: 'stabilize', stage: 'motion', slot: 3, title: 'Stab', status: 'done', params: {}, variants: [v('vb', { text: 'plan' })], activeVariantId: 'vb' });
  nodes.push({ id: 'note', type: 'montage-notes', stage: 'assembly', slot: 1, title: 'Notes', status: 'done', params: {}, variants: [v('vn', { text: 'n' })], activeVariantId: 'vn' });
  const e = (id: string, from: string, fromPort: string, to: string, toPort: string, type: string) => ({ id, from, fromPort, to, toPort, type });
  const edges = [
    e('e1', 'n7', 'image', 'n8', 'image', 'image'), // AI Edit → Animate Image
    e('e2', 'n8', 'video', 'film', 'media', 'video'), // Animate → Film (still fits: a picture)
    e('e3', 'n8', 'video', 'stab', 'video', 'video'), // Animate → Stabilize (no longer fits)
    e('e4', 'mus', 'audio', 'mix', 'music', 'audio'), // Music → Mix (no longer fits)
    e('e5', 'sfx', 'audio', 'mix', 'sfx', 'audio'), // SFX → Mix (no longer fits)
  ];
  return { nodes: nodes as unknown as PipelineNode[], edges: edges as unknown as PipelineEdge[] };
}

/** nodeFingerprint of every fixture card measured on 360eed5 BEFORE this lane's change (with and without save params). */
const BEFORE: Record<string, string> = {
  n0: 'mzl0ekfzmv0u', n1: '1ffi2whq0bq5j', n2: 'bcv1ktu0s683', n3: '17py5tz1do2zjx', n4: 'xy2p79o5snjt', n5: '13wyqcs2u5l6a',
  n6: '11lingoyexu8k', n7: '4yuy0m72sz54', n8: '37ugk4z347ae', n9: '1bp3trr30yf1t', mus: '876lvh10fwbqx', sfx: '1e5rfs812x34yc',
  mix: '5wj6u812u30vw', film: 'yvpaqk1yos1e6', stab: '1nyl6z015ecrj6', note: '140e00sdrvv3q',
};

describe('R19 P2 — the fake Seed is gone', () => {
  it('no addable card offers a Seed field or the seed widget', () => {
    for (const def of Object.values(PIPELINE_NODE_DEFS)) {
      expect(def.params.some((p) => p.id === 'seed' || p.widget === 'seed'), def.type).toBe(false);
    }
    for (const t of SEED_TYPES) expect(defaultParams(PIPELINE_NODE_DEFS[t])).not.toHaveProperty('seed');
    expect(read('lib/pipeline/nodes/kit.ts')).not.toMatch(/seedParam/);
  });

  it('stored seed values stay on the card and every fingerprint / run key is the one 360eed5 computed', () => {
    const { nodes, edges } = fixtureGraph();
    for (const n of nodes) {
      expect(nodeFingerprint(n, nodes, edges), n.id).toBe(BEFORE[n.id]);
      expect(nodeFingerprint(n, nodes, edges, { withSaveParams: true }), n.id).toBe(BEFORE[n.id]);
    }
    // A card stamped by a 360eed5 run is still up to date and still "ran unchanged" (so a re-run still asks first).
    for (const t of SEED_TYPES.map((_, i) => `n${i}`)) {
      const stamped = nodes.map((n) => (n.id === t ? { ...n, variants: [{ ...n.variants[0], meta: { runKey: BEFORE[t], ranKey: BEFORE[t] } }] } : n));
      const card = stamped.find((n) => n.id === t)!;
      expect(card.params.seed).toBe(1234 + Number(t.slice(1)));
      expect(isUpToDate(card, stamped, edges), t).toBe(true);
      expect(ranUnchanged(card, stamped, edges), t).toBe(true);
    }
  });

  it('the seed is never sent: not in any prompt, not in the generic request, not read by the generate route', () => {
    for (const t of SEED_TYPES) {
      const prompt = buildPrompt(PIPELINE_NODE_DEFS[t], { ...defaultParams(PIPELINE_NODE_DEFS[t]), seed: 987654321 });
      expect(prompt, t).not.toContain('987654321');
    }
    expect(read('pages/api/pipeline/generate.ts')).not.toMatch(/\bseed\b/);
    const store = read('stores/pipelineStore.ts');
    const calls = store.match(/callBanana\(\{[\s\S]*?\}\);/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c).not.toMatch(/\bseed\b/);
  });
});

describe('R19 P2 — Animate Image / Music / SFX say what they make', () => {
  const out = (t: string) => PIPELINE_NODE_DEFS[t].outputs[0];
  it('titles, subtitles and output types are the truth (port ids unchanged so saved wires keep their end)', () => {
    expect(PIPELINE_NODE_DEFS['image-to-video'].title).toBe('Animate Image (still)');
    expect(PIPELINE_NODE_DEFS['image-to-video'].subtitle).toMatch(/still .*no video/);
    expect(out('image-to-video')).toEqual({ id: 'video', label: 'Still', type: 'image' });
    expect(PIPELINE_NODE_DEFS['music-gen'].title).toBe('Music brief');
    expect(out('music-gen')).toEqual({ id: 'audio', label: 'Music brief', type: 'text' });
    expect(PIPELINE_NODE_DEFS['sfx-gen'].title).toBe('SFX & Ambience brief');
    expect(out('sfx-gen')).toEqual({ id: 'audio', label: 'Sound cues', type: 'text' });
    for (const t of ['music-gen', 'sfx-gen']) expect(PIPELINE_NODE_DEFS[t].subtitle, t).toMatch(/no audio/);
    // What they run did not change (price, runner, versions): only what they claim.
    expect(PIPELINE_NODE_DEFS['image-to-video'].execution).toBe('banana-image-edit');
    expect(PIPELINE_NODE_DEFS['music-gen'].execution).toBe('banana-text');
    expect(PIPELINE_NODE_DEFS['sfx-gen'].execution).toBe('banana-text');
  });

  it('no model card claims video or audio it cannot make (Dialogue has its own speech runner)', () => {
    for (const def of Object.values(PIPELINE_NODE_DEFS)) {
      if (def.legacy || def.type === 'dialogue-tts' || !def.execution.startsWith('banana')) continue;
      for (const o of def.outputs) expect(['video', 'audio'], `${def.type}.${o.id}`).not.toContain(o.type);
    }
  });

  it('old wires: kept ones are retyped, unfit ones removed with a notice naming them; idempotent', () => {
    const { nodes, edges } = fixtureGraph();
    const r = reconcileHonestOutputs(nodes, edges);
    expect(r.dropped.map((e) => e.id).sort()).toEqual(['e3', 'e4', 'e5']);
    expect(r.retyped).toBe(1);
    expect(r.edges.map((e) => `${e.id}:${e.type}`)).toEqual(['e1:image', 'e2:image']);
    expect(r.notice?.title).toBe('3 links removed');
    expect(r.notice?.detail).toContain('Music → Mix · Music');
    expect(r.notice?.detail).toContain('image-to-video → Stab · Video');
    const again = reconcileHonestOutputs(nodes, r.edges);
    expect(again.edges).toBe(r.edges);
    expect(again.notice).toBeNull();
    // Nothing to do on a graph without those cards: same array back.
    const plain = edges.filter((e) => e.id === 'e1');
    expect(reconcileHonestOutputs(nodes, plain).edges).toBe(plain);
    // A retyped wire moves no fingerprint (wire type is not hashed): Animate and Film keep theirs.
    for (const id of ['n7', 'n8', 'film', 'mus', 'sfx']) expect(nodeFingerprint(nodes.find((n) => n.id === id)!, nodes, r.edges)).toBe(BEFORE[id]);
  });

  it('a removed wire can only have landed on a FREE card — no paid card re-runs because of it', () => {
    // The three cards used to send 'video' (Animate) / 'audio' (Music, SFX): every input of those types is free.
    expect([...HONEST_OUTPUT_TYPES]).toEqual(['image-to-video', 'music-gen', 'sfx-gen']);
    const targets = Object.values(PIPELINE_NODE_DEFS).filter((def) => def.inputs.some((i) => i.type === 'video' || i.type === 'audio'));
    expect(targets.length).toBeGreaterThan(3);
    for (const def of targets) expect(isPaidNode({ type: def.type, params: defaultParams(def) }), def.type).toBe(false);
  });

  it('the resolved ports agree with the catalog (cards, wires and the wheel read nodePorts)', () => {
    expect(nodeOutputs({ type: 'image-to-video', params: {} })[0].type).toBe('image');
    expect(nodeOutputs({ type: 'music-gen', params: {} })[0].type).toBe('text');
  });
});

describe('R19 P6 — the AI cut-out card reads apart from Cut', () => {
  it('is called "Cut out (AI) & background" and stays addable', () => {
    expect(PIPELINE_NODE_DEFS['nb3-cutout'].title).toBe('Cut out (AI) & background');
    expect(isAddable(PIPELINE_NODE_DEFS['nb3-cutout'])).toBe(true);
  });

  it('Cut is merged into the catalog right after Resize, before the 12 edit tools; free; one Pieces port', () => {
    const keys = Object.keys(PIPELINE_NODE_DEFS);
    const cut = PIPELINE_NODE_DEFS.cut;
    expect(cut?.title).toBe('Cut');
    expect(isAddable(cut)).toBe(true);
    expect(keys.indexOf('cut')).toBe(keys.indexOf('image-expand') + 1);
    expect(keys.indexOf('cut')).toBeLessThan(keys.indexOf('nb3-cutout'));
    expect(cut.outputs).toEqual([{ id: 'out', label: 'Pieces', type: 'image' }]);
    expect(isPaidNode({ type: 'cut', params: defaultParams(cut) })).toBe(false);
    // The merge appended no other type and lost none: the catalog has exactly one 'cut'.
    expect(keys.filter((k) => k === 'cut').length).toBe(1);
  });
});
