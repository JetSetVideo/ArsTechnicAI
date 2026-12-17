// R14 lane SHEET+STYLE — Style DNA panel (CB-02). Above the generic form (replaceForm false): the LIVE compiled style,
// exactly what every consumer sends on its next run without running Style DNA — the positive sentence, the
// \"Always avoid\" list (negative channel, never positive text), the reference pictures that go along, and the cards
// that receive it. Compiler: lib/bible/style.ts.
import React, { useMemo } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { compileStyle, negativeText, styleRefsOf, STYLE_DNA_TYPE } from '@/lib/bible/style';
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

// R15 lane SHEET (SH-1): the Character Sheet panel (sources block + run fields + Save to) lives in ./SheetPanel and
// registers itself there; importing it here keeps it registered wherever this module is loaded (nodePanels/index.ts).
export { SheetSourcesPanel, SheetPanel } from './SheetPanel';

registerNodePanel(STYLE_DNA_TYPE, { Panel: StyleDnaPanel, replaceForm: false, ownsRun: false }, 'nodePanels/StyleDnaPanel');
