// R14 lane SHEET+STYLE — Style DNA panel (CB-02). Above the generic form (replaceForm false): the LIVE compiled style,
// exactly what every consumer sends on its next run without running Style DNA — the positive sentence, the
// \"Always avoid\" list (negative channel, never positive text), the reference pictures that go along, and the cards
// that receive it. Compiler: lib/bible/style.ts.
import React, { useMemo } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { compileStyle, negativeText, styleRefsOf, STYLE_DNA_TYPE } from '@/lib/bible/style';
import { BIBLE_NODE_TYPE, bibleOf } from '@/lib/bible';
import { CHARACTER_SHEET_TYPE, sheetStyle, sheetWiresFromGraph } from '@/lib/pipeline/runners/characterSheet';
import { registerNodePanel, type NodePanelProps } from './registry';
import styles from '../boards/Boards.module.css';

export function StyleDnaPanel({ node }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const style = compileStyle(node.params);
  const refs = useMemo(() => styleRefsOf(node.id, nodes, edges), [node.id, nodes, edges]);
  const consumers = useMemo(() => {
    const ids = new Set(edges.filter((e) => e.from === node.id).map((e) => e.to));
    return nodes.filter((n) => ids.has(n.id)).map((n) => n.title);
  }, [node.id, nodes, edges]);
  const headingId = `style-dna-sent-${node.id}`;
  return (
    <section className={styles.style} data-style-dna-compiled={node.id} aria-labelledby={headingId}>
      <h4 className={styles.title} id={headingId}>Sent with every run</h4>
      <p className={styles.styleText} data-style-positive>{style.positive || 'Pick an art style or add signature keywords.'}</p>
      {style.negatives.length > 0
        ? <p className={styles.styleNeg} data-style-negative>Avoid: {negativeText(style.negatives)}</p>
        : <p className={styles.hint}>Nothing to avoid — add words to “Always avoid” to send a negative.</p>}
      <p className={styles.hint} data-style-refs={refs.length}>
        {refs.length ? `${refs.length} reference picture${refs.length === 1 ? '' : 's'} go along (palette and texture only).` : 'No reference pictures wired.'}
        {' '}{consumers.length ? `Feeds ${consumers.join(', ')} — no need to run Style DNA.` : 'Wire it into a Sheet, Generate or Prompt to use it.'}
      </p>
    </section>
  );
}

/**
 * R14 FIX STUDIO (ADVOCATE-14): the Character Sheet inspector says which style and which character its run sends —
 * \"Style from Style DNA: …\" when one is wired (the Sheet's own Art style is then not used), from the same pure
 * `sheetStyle` the runner uses.
 */
export function SheetSourcesPanel({ node }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const wires = useMemo(() => sheetWiresFromGraph(node, nodes, edges), [node, nodes, edges]);
  const { style, source } = sheetStyle(node.params, wires.style);
  const styleCard = typeof wires.style === 'object' ? wires.style : undefined;
  const character = wires.character?.type === BIBLE_NODE_TYPE ? (bibleOf(wires.character).name.trim() || wires.character.title) : '';
  const headingId = `sheet-sources-${node.id}`;
  const sent = style.positive.replace(/^Style:\s*/, '');
  const styleLine = source === 'style-dna'
    ? `Style from Style DNA${styleCard?.title && styleCard.title !== 'Style DNA' ? ` (${styleCard.title})` : ''}: ${sent || 'nothing set yet — add an art style or keywords on the Style DNA card.'}`
    : source === 'wired-text'
      ? `Style from the wired text: ${sent}`
      : sent ? `Style from this Sheet’s Art style: ${sent}` : 'No style — the model picks one.';
  return (
    <section className={styles.style} data-sheet-sources={node.id} data-sheet-style-source={source} aria-labelledby={headingId}>
      <h4 className={styles.title} id={headingId}>Sent with this sheet</h4>
      <p className={styles.styleText} data-sheet-style>{styleLine}</p>
      {style.negatives.length > 0 && <p className={styles.styleNeg} data-style-negative>Avoid: {negativeText(style.negatives)}</p>}
      <p className={styles.hint}>
        {source === 'own' ? 'Wire a Style DNA into Style to share one look across cards.' : 'The Art style field below is not used while a style is wired.'}
        {' '}{character ? `Character from ${character}’s bible — Name and Appearance below are not used.` : 'No Character wired — Name and Appearance below describe the person.'}
      </p>
    </section>
  );
}

registerNodePanel(CHARACTER_SHEET_TYPE, { Panel: SheetSourcesPanel, replaceForm: false, ownsRun: false });

registerNodePanel(STYLE_DNA_TYPE, { Panel: StyleDnaPanel, replaceForm: false, ownsRun: false });
