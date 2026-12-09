// W10 fix (lane `reuse`) — Character (`character-profile`) runner: Run / Run all write ONE clean version (name +
// look, reference pictures) instead of the generic "Character spec" dump (Role · Age · Voice…). Re-running with
// nothing changed adds nothing. Registered from lib/pipeline/promptVars.ts until runners/index.ts lists it
// (artifacts/w10-generate/proposals-reuse.md).
import { registerRunner } from '@/lib/pipeline/runners';
import { CHARACTER_TYPE, characterVersion, characterVersionMatches } from '@/lib/pipeline/characterRefs';

registerRunner(CHARACTER_TYPE, async (ctx) => {
  const node = ctx.node;
  const want = characterVersion(node);
  if (!want) throw new Error('Give the character a name, a look or a reference picture first.');
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  if (characterVersionMatches(front, want)) return;
  ctx.addVersion({ ...want, paramsSnapshot: { ...node.params } });
});
