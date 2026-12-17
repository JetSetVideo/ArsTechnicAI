// R14 lane CORE — Style DNA runner (BUG-2/3/4/6). Consumers compile Style DNA LIVE from its params
// (lib/bible/style.ts `styleFromNode`; wireText does it for every text consumer), so nobody has to Run it. Run / Run
// all only refresh the card's version for display + lineage: text = the positive sentence, `meta.negative` = the
// \"Always avoid\" list (never positive text), `meta.refs` = wired style pictures. Free; unchanged → nothing added.
import { registerRunner } from '@/lib/pipeline/runners';
import { STYLE_DNA_TYPE, compileStyle, negativeText, styleRefsOf } from '@/lib/bible/style';

registerRunner(STYLE_DNA_TYPE, async (ctx) => {
  const node = ctx.node;
  const style = compileStyle(node.params);
  const refs = ctx.graph ? styleRefsOf(node.id, ctx.graph.nodes, ctx.graph.edges).map((r) => r.url) : [];
  if (!style.positive && !style.negatives.length && !refs.length) throw new Error('Pick an art style, keywords or reference pictures first.');
  const key = JSON.stringify([style.key, refs]);
  const front = node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
  if (front?.meta?.styleKey === key) return;
  ctx.addVersion({
    label: 'Style DNA',
    text: style.positive,
    ...(refs[0] ? { image: refs[0] } : {}),
    paramsSnapshot: { ...node.params },
    meta: { style: true, styleKey: key, negative: negativeText(style.negatives), negatives: style.negatives, refs },
  });
});
