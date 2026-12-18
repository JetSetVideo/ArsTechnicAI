// R12 P3/P4 — a prompt as people read it: `@{script:<id>}` drawn as named chips in the source card's colour (red
// "missing card" chip for unknown ids; raw ids never show), with an Unroll toggle that shows the fully expanded
// text, each inserted part indented under its source card with a depth marker, cycles marked "↻ cycle stopped".
import React, { useMemo, useState } from 'react';
import { ListTree } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { cardFamilies, familyColor } from '@/lib/pipeline/typeFamily';
import { expandText, tagChip } from '@/lib/pipeline/promptTags';
import { parseScriptSegments, TAG_CYCLE_MARK, tagTreeDepth, type TagTreePart } from '@/lib/pipeline/scriptComposition';
import { usePipelineStore } from '@/stores/pipelineStore';
import styles from './PromptComposition.module.css';

/** R16 GN-5: a tag chip wears the DATA FAMILY of the tagged card's output (same hue as its port and wires), not its stage. */
function chipColor(id: string, nodes: readonly PipelineNode[]): string {
  const n = nodes.find((x) => x.id === id);
  return n ? cardFamilies(n).color : familyColor('other');
}

function selectCard(id: string): void {
  usePipelineStore.getState().select(id);
}

/** One @tag chip. Clicking a known card selects it. */
export const TagChip: React.FC<{ id: string; nodes: readonly PipelineNode[] }> = ({ id, nodes }) => {
  const info = tagChip(id, nodes);
  if (info.missing) {
    return <span className={`${styles.chip} ${styles.chipMissing}`} data-tag-chip={id} data-tag-missing title="This card no longer exists — nothing is sent for it">@missing card</span>;
  }
  return (
    <button type="button" className={styles.chip} data-tag-chip={id} style={{ ['--chip-color' as string]: chipColor(id, nodes) }}
      title={`@${info.title} — click to select that card`} onClick={(e) => { e.stopPropagation(); selectCard(id); }}>
      @{info.title}
    </button>
  );
};

/** Text with chips (collapsed view). */
export const TagText: React.FC<{ text: string; nodes: readonly PipelineNode[]; className?: string }> = ({ text, nodes, className }) => (
  <span className={`${styles.tagText} ${className ?? ''}`}>
    {parseScriptSegments(text).map((seg, i) => (seg.kind === 'text'
      ? <React.Fragment key={i}>{seg.value}</React.Fragment>
      : <TagChip key={i} id={seg.nodeId} nodes={nodes} />))}
  </span>
);

const STATUS_NOTE: Record<string, string> = {
  cycle: TAG_CYCLE_MARK,
  missing: 'missing card — nothing sent',
  empty: 'empty — nothing sent',
  'too-deep': 'too deep — stopped',
};

/** The expanded tree: plain text inline, each tagged card as an indented, attributed block. */
const TagTree: React.FC<{ parts: TagTreePart[]; nodes: readonly PipelineNode[] }> = ({ parts, nodes }) => (
  <>
    {parts.map((p, i) => {
      if (p.kind === 'text') return <React.Fragment key={i}>{p.value}</React.Fragment>;
      const info = tagChip(p.nodeId, nodes);
      const color = info.missing ? '#ef4444' : chipColor(p.nodeId, nodes);
      return (
        <span key={i} className={styles.part} style={{ ['--chip-color' as string]: color }} data-unroll-part={p.nodeId} data-depth={p.depth} data-status={p.status}>
          <span className={styles.partHead}>
            <span className={styles.depth} title={`Depth ${p.depth}`} aria-hidden>{'›'.repeat(Math.min(p.depth, 6))} {p.depth}</span>
            <span className={styles.srOnly}>Level {p.depth}:</span>
            {info.missing ? <span>@missing card</span> : (
              <button type="button" onClick={(e) => { e.stopPropagation(); selectCard(p.nodeId); }} title="Select this card">@{info.title}</button>
            )}
            {p.status !== 'ok' && <span className={`${styles.partProblem} ${p.status === 'missing' ? styles.partMissing : ''}`} data-unroll-problem={p.status}>{STATUS_NOTE[p.status]}</span>}
          </span>
          {p.status === 'ok' && <TagTree parts={p.parts} nodes={nodes} />}
        </span>
      );
    })}
  </>
);

/** The unrolled view alone (card face): every tagged part attributed to its source card. */
export const PromptUnrolled: React.FC<{ text: string; ownerId?: string; className?: string }> = ({ text, ownerId, className }) => {
  const nodes = usePipelineStore((s) => s.nodes);
  const tree = useMemo(() => expandText(text, nodes, ownerId), [text, nodes, ownerId]);
  return <div className={`${styles.unrolled} ${className ?? ''}`} data-unrolled><TagTree parts={tree.parts} nodes={nodes} /></div>;
};

interface PromptTextProps {
  /** Raw text (may hold @tags). */
  text: string;
  /** The card that owns the text (a tag back to it is a cycle). */
  ownerId?: string;
  /** Shown when the text is empty. */
  empty?: string;
  className?: string;
}

/** Text with chips + an Unroll toggle (only when the text has a tag). */
export const PromptText: React.FC<PromptTextProps> = ({ text, ownerId, empty, className }) => {
  const nodes = usePipelineStore((s) => s.nodes);
  const [unrolled, setUnrolled] = useState(false);
  const tree = useMemo(() => expandText(text, nodes, ownerId), [text, nodes, ownerId]);
  const depth = tagTreeDepth(tree.parts);
  if (!text.trim()) return empty ? <span className={styles.dim}>{empty}</span> : null;
  return (
    <span className={className} data-prompt-text>
      {depth > 0 && (
        <button type="button" className={styles.unrollToggle} aria-pressed={unrolled} aria-label={`Unroll · ${depth} level${depth === 1 ? '' : 's'}`} data-unroll-toggle
          title={unrolled ? 'Show the @tags as chips' : 'Show the full text sent to the model, part by part'}
          onClick={(e) => { e.stopPropagation(); setUnrolled(!unrolled); }}>
          <ListTree size={11} aria-hidden /> {unrolled ? 'Collapse' : `Unroll · ${depth} level${depth === 1 ? '' : 's'}`}
        </button>
      )}
      {unrolled
        ? <span className={styles.unrolled} data-unrolled><TagTree parts={tree.parts} nodes={nodes} /></span>
        : <TagText text={text} nodes={nodes} />}
    </span>
  );
};
