import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collapsedDeckOffset, collapsedDeckRise, collapsedDeckStep } from '@/lib/canvas/deckFan';

const ROOT = join(__dirname, '..', '..');

describe('collapsed deck fan', () => {
  it('gives every buried picture its own upward border strip', () => {
    const count = 5;
    const step = collapsedDeckStep(count);
    expect(step).toBeGreaterThanOrEqual(8);
    const offsets = Array.from({ length: count }, (_, i) => collapsedDeckOffset(i, count));
    expect(offsets.map((o) => o.x)).toEqual([0, 0, 0, 0, 0]);
    expect(offsets.map((o) => o.y)).toEqual([-step, -2 * step, -3 * step, -4 * step, -5 * step]);
    expect(collapsedDeckRise(count)).toBe(5 * step);
  });

  it('the collapsed card draws every buried version, not the first three', () => {
    const card = readFileSync(join(ROOT, 'components/workshop/PipelineNodeCard.tsx'), 'utf8');
    expect(card).toContain('const stackCards = buriedVariants;');
    expect(card).not.toMatch(/buriedVariants\.slice\(0,\s*3\)/);
    expect(card).toContain('data-deck-peek');
  });

  it('the hovered picture preview rises above nearby cards', () => {
    const card = readFileSync(join(ROOT, 'components/workshop/PipelineNodeCard.tsx'), 'utf8');
    const css = readFileSync(join(ROOT, 'components/workshop/WorkshopFlow.module.css'), 'utf8');
    expect(card).toContain('peekVariantId ? 45');
    expect(css).toMatch(/\.deckPeek \{[\s\S]*?z-index: 45;/);
  });
});
