import { describe, expect, it } from 'vitest';
import {
  buildScriptGenerationPrompt,
  countScriptMetrics,
  estimateTargetWords,
  expandScriptReferences,
  isTextOnlyNode,
  makeScriptTagToken,
  parseScriptSegments,
  removeScriptTag,
  syncScriptTagsWithParents,
} from '@/lib/pipeline/scriptComposition';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';

describe('scriptComposition', () => {
  it('parses and preserves interleaved text and @script tag segments', () => {
    const raw = `Opening beat\n${makeScriptTagToken('node-a')}\nMiddle bridge\n${makeScriptTagToken('node-b')}`;
    const segments = parseScriptSegments(raw);
    expect(segments).toEqual([
      { kind: 'text', value: 'Opening beat\n' },
      { kind: 'ref', nodeId: 'node-a' },
      { kind: 'text', value: '\nMiddle bridge\n' },
      { kind: 'ref', nodeId: 'node-b' },
    ]);
  });

  it('syncScriptTagsWithParents appends new parents, drops disconnected ones, and preserves tag positions', () => {
    const initial = `Intro\n${makeScriptTagToken('p2')}\nMiddle\n${makeScriptTagToken('p1')}`;
    // p1 disconnected, p3 newly connected — p2 MUST stay between Intro and Middle!
    const synced = syncScriptTagsWithParents(initial, ['p2', 'p3']);
    expect(synced).toContain(`Intro\n${makeScriptTagToken('p2')}\nMiddle`);
    expect(synced).not.toContain(makeScriptTagToken('p1'));
    expect(synced.endsWith(makeScriptTagToken('p3'))).toBe(true);
  });

  it('removeScriptTag removes the specified parent tag cleanly without mangling surrounding text', () => {
    const raw = `Line 1\n${makeScriptTagToken('act-1')}\nLine 2`;
    expect(removeScriptTag(raw, 'act-1')).toBe('Line 1\nLine 2'); // R12 fix PWR-12: the tag's line goes with it
  });

  it('expandScriptReferences recursively expands nested scripts and prevents cycles', () => {
    const lookup: Record<string, { title: string; text: string }> = {
      a: { title: 'Act I', text: 'INT. STATION - DAWN\nRain falls.' },
      b: { title: 'Act II', text: `${makeScriptTagToken('a')}\nEXT. PLATFORM - MORNING` },
      cycle: { title: 'Loop', text: `${makeScriptTagToken('cycle')} safe` },
    };
    const expanded = expandScriptReferences(
      `PROLOGUE\n${makeScriptTagToken('b')}`,
      (id) => lookup[id],
    );
    expect(expanded).toContain('PROLOGUE');
    expect(expanded).toContain('INT. STATION - DAWN');
    expect(expanded).toContain('EXT. PLATFORM - MORNING');

    const cycleExpanded = expandScriptReferences(makeScriptTagToken('cycle'), (id) => lookup[id]);
    expect(cycleExpanded).toContain('safe');
  });

  it('calculates live script metrics and target word estimates', () => {
    const raw = `INT. CAFE - DAY\n${makeScriptTagToken('p1')}\nShe looks up.`;
    const expanded = `INT. CAFE - DAY\nEXT. STREET - NIGHT\nHe walks inside and sets the key down.\nShe looks up.`;
    const metrics = countScriptMetrics(raw, expanded, 'fountain');
    expect(metrics.scenes).toBe(2);
    expect(metrics.directWords).toBeLessThan(metrics.expandedWords);
    expect(metrics.expandedWords).toBe(19);

    const est = estimateTargetWords(4, 'fountain');
    expect(est.words).toBe(660);
    expect(est.minutes).toBe(4);
  });

  it('builds a clear prompt specifying target words, full language name, format, and linked @scripts', () => {
    const prompt = buildScriptGenerationPrompt({
      params: {
        format: 'fountain',
        length: 4,
        targetWords: 700,
        language: 'fr',
        genre: 'thriller',
        generationMode: 'merge',
      },
      currentRawText: `Intro\n${makeScriptTagToken('s1')}`,
      expandedCurrentText: 'Intro\nINT. PARIS METRO - NIGHT\n footsteps echo.',
      linkedParents: [{ title: 'Act I', text: 'INT. PARIS METRO - NIGHT' }],
    });
    expect(prompt).toContain('700 words');
    expect(prompt).toContain('French (Français)');
    expect(prompt).toContain('Fountain');
    expect(prompt).toContain('INT. PARIS METRO - NIGHT');
  });

  it('identifies text-only nodes accurately so Retouch is hidden for text but kept for images', () => {
    expect(isTextOnlyNode(PIPELINE_NODE_DEFS['script-gen'])).toBe(true);
    expect(isTextOnlyNode(PIPELINE_NODE_DEFS['logline-gen'])).toBe(true);
    expect(isTextOnlyNode(PIPELINE_NODE_DEFS['dialogue-polish'])).toBe(true);
    expect(isTextOnlyNode(PIPELINE_NODE_DEFS['keyframe-gen'])).toBe(false);
    expect(isTextOnlyNode(PIPELINE_NODE_DEFS['storyboard-frames'])).toBe(false);
  });
});
