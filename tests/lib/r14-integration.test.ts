// R14 parent integration: lane proposals applied to hub files (runQuote, runners.ts, refs.ts, pipelineStore cap).
import { describe, expect, it } from 'vitest';
import '../../lib/pipeline/runners/index';
import { nodeRunEstimate, quoteRun } from '../../lib/pipeline/runQuote';
import { runnerOptions } from '../../lib/pipeline/runners';
import { CHARACTER_SHEET_TYPE, sheetPlan, sheetWiresFromGraph } from '../../lib/pipeline/runners/characterSheet';
import { dialoguePlanFromGraph } from '../../lib/pipeline/runners/dialogueTts';
import { runUsd } from '../../lib/pipeline/generatePlan';
import { edge, mara, node } from './bible-fixtures';
import type { PipelineNode } from '../../types/pipeline';

const REFS = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, url: `/generated/m${i + 1}.webp`, tags: {}, source: 'import' as const, name: `m${i + 1}.png` }));
const char = (id: string, refs: number): PipelineNode => node(id, 'character-profile', [], { params: { bible: { ...mara(), refs: REFS(refs) } }, title: id });

describe('R14 integration — Run all prices runner-owned cards from their own plans', () => {
  it('a Character Sheet is priced with every bible reference it sends (SHEET P1)', () => {
    const sheet = node('s', CHARACTER_SHEET_TYPE, [], { params: { variantCount: 1 } });
    const few = [char('c', 1), sheet];
    const many = [char('c', 6), sheet];
    const wires = [edge('c', 's', 'character', 'character')];
    const plan = sheetPlan(sheet, sheetWiresFromGraph(sheet, many, wires));
    expect(plan.pictures.length).toBe(6);
    const one = nodeRunEstimate(sheet, few, wires).usd;
    const six = nodeRunEstimate(sheet, many, wires).usd;
    expect(six).toBeGreaterThan(one);
  });

  it('Dialogue / VO registers a TTS estimate instead of the text-call price (VOICE P3)', () => {
    // R14 FIX (STW-14): check the price itself — the TTS plan's, one call, not the generic text-call estimate.
    const d = node('d', 'dialogue-tts', [], { params: { text: 'Hello there, this is a test line.', engine: 'gemini' } });
    const est = nodeRunEstimate(d, [d], []);
    const plan = dialoguePlanFromGraph(d, [d], []);
    expect(plan.engine).toBe('gemini');
    expect(plan.usd).toBeGreaterThan(0);
    expect(est).toEqual({ usd: plan.usd, runs: 1 });
    expect(est.usd).not.toBeCloseTo(runUsd({ route: 'generate', kind: 'text', model: 'text', masked: false }, 800, 0), 8);
  });

  it('blockers that an upstream run can lift step aside; the lighting matrix never does (CONSUMERS P-4)', () => {
    const prompt = runnerOptions('prompt').blocker!;
    const p = node('p', 'prompt', [], { params: { mode: 'refine', text: '' } });
    expect(prompt(p, [p], [], { upstreamChanges: true })).toBeUndefined();
    const lr = node('l', 'light-room', [], { params: { lightPresets: ['golden-hour', 'overcast'] } });
    const c = char('c', 2);
    const nodes = [c, lr];
    const wires = [edge('c', 'l', 'character', 'character')];
    const lifted = runnerOptions('light-room').blocker!(lr, nodes, wires, { upstreamChanges: true });
    expect(lifted).toBe(runnerOptions('light-room').blocker!(lr, nodes, wires));
    // R14 FIX (STW-14): the matrix is listed as blocked with its formula, its price kept aside, nothing quoted to send.
    const q = quoteRun(nodes, wires);
    expect(q.nodes.l.action).toBe('run');
    expect(q.nodes.l.blockKind).toBe('setup');
    expect(q.nodes.l.blocker).toMatch(/^Lighting matrix: 2 set-ups = 2 relights/);
    expect(q.nodes.l.blockedUsd).toBeGreaterThan(0);
    expect(q.nodes.l.usd).toBe(0);
    expect(q.blocked.map((b) => b.id)).toEqual(['l']);
  });
});
