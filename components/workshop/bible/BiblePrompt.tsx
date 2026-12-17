// R15 CH-3 — "Full prompt": the exact text a Character Sheet sends for this Character (promptView.ts →
// `sheetPlan`), one chip per part. A chip click folds/unfolds that part in place; "Edit" on an unfolded part opens the
// bible section that writes it. Copy copies the exact prompt.
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { characterPromptView } from './promptView';
import { useBibleSections } from './bibleSections';
import { promptTitle } from './bibleTraits';
import styles from './Bible.module.css';

export function BiblePrompt({ node }: { node: PipelineNode }) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const view = useMemo(() => characterPromptView(node, nodes, edges), [node, nodes, edges]);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const allOpen = view.parts.every((p) => !folded[p.key]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.prompt);
      useToastStore.getState().addToast({ type: 'success', duration: 2500, title: 'Prompt copied', message: `${view.prompt.length} characters` });
    } catch {
      useToastStore.getState().addToast({ type: 'warning', duration: 4000, title: 'Could not copy the prompt', message: 'The browser refused the clipboard.' });
    }
  };

  return (
    <div className={styles.promptBlock} data-bible-prompt={view.source} data-split={view.split ? '1' : '0'} data-prompt-text={view.prompt}>
      {/* R15.2 E7: say WHOSE prompt this is — the Sheet card's name, not this Character's (blind judges). */}
      <div className={styles.promptHead}>
        <strong className={styles.promptTitle} data-bible-prompt-title>{promptTitle(view)}</strong>
        {view.sheetId && (
          <button type="button" className={styles.linkBtn} data-bible-prompt-open-sheet
            title={`Select the Character Sheet '${view.sheetName}' and show its settings`}
            onClick={() => { const st = usePipelineStore.getState(); st.select(view.sheetId!); st.openInspectorTab(view.sheetId!, 'params'); }}>
            Open the Sheet
          </button>
        )}
      </div>
      <p className={styles.hint}>
        {view.source === 'sheet'
          ? <>Built from this Character + the Sheet's settings, with {view.pictures === 1 ? '1 picture' : `${view.pictures} pictures`}. Click a part to fold it.</>
          : <>Default Sheet settings. Wire this card into a Character Sheet to see that Sheet's own prompt. Click a part to fold it.</>}
      </p>
      <div className={styles.promptParts} role="list" aria-label="Prompt parts, in the order they are sent">
        {view.parts.map((p) => {
          const open = !folded[p.key];
          return (
            <div key={p.key} role="listitem" className={open ? styles.promptPartOpen : styles.promptPart} data-bible-phrase={p.key}>
              <button type="button" className={styles.promptChip} aria-expanded={open}
                title={open ? `Fold ${p.label}` : `Show ${p.label}`}
                onClick={() => setFolded((f) => ({ ...f, [p.key]: open }))}>
                {open ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />} {p.label}
              </button>
              {open && <span className={styles.promptText} data-phrase-text>{p.text}</span>}
              {open && p.section && (
                <button type="button" className={styles.promptEdit} data-bible-phrase-edit={p.section}
                  aria-label={`Edit ${p.label}`} title={`Edit ${p.label}`}
                  onClick={() => useBibleSections.getState().revealSection(node.id, p.section!)}>Edit</button>
              )}
            </div>
          );
        })}
      </div>
      {view.negative && <p className={styles.hint} data-bible-prompt-negative>Sent as “avoid”: {view.negative}</p>}
      <div className={styles.promptTools}>
        <button type="button" className={styles.btn} data-bible-prompt-fold aria-pressed={!allOpen}
          onClick={() => setFolded(allOpen ? Object.fromEntries(view.parts.map((p) => [p.key, true])) : {})}>
          {allOpen ? 'Fold all' : 'Show all'}
        </button>
        <button type="button" className={styles.btn} data-bible-prompt-copy onClick={() => { void copy(); }}>
          <Copy size={13} aria-hidden /> Copy prompt
        </button>
      </div>
    </div>
  );
}
