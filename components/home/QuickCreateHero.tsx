/**
 * QuickCreateHero — the expandable quick-create section under the grid (split out of DashboardLayout.tsx, R-architect-2).
 * Parameters live in the home store, so collapsing the hero keeps the prompt exactly as the old root state did.
 */
import React, { memo } from 'react';
import styles from '../layout/DashboardLayout.module.css';
import { useHomeStore } from './homeStore';
import type { SettingsTab } from './homeConstants';
import { PromptStrip, useEffectiveSize } from './PromptStrip';
import { AdvancedParams } from './AdvancedParams';
import { useSelectedReferences } from './ReferencePicker';

const BranchTree = memo(function BranchTree() {
  const written = useHomeStore((s) => !!s.prompt.trim());
  const generated = useHomeStore((s) => s.generatedImages.length);
  const style = useHomeStore((s) => s.selectedStyle);
  const refs = useSelectedReferences().length;
  const { label } = useEffectiveSize();
  return (
    <div id="pipeline-visualizer-steps-row" className={styles.branchTree} aria-label="Asset branches">
      <div className={styles.branchRoot}>Prompt{written ? ' · written' : ''}</div>
      <div className={styles.branchChildren}>
        <div>├ Generate{generated ? ` · ${generated}` : ''}</div>
        <div>│ ├ Image · {style}</div>
        <div>│ └ Edit · references {refs}</div>
        <div>└ Publish · {label}</div>
      </div>
    </div>
  );
});

interface Props {
  creatorMode: 'generate' | 'template';
  promptRef: React.RefObject<HTMLTextAreaElement>;
  onGenerate: (promptOverride?: string) => Promise<void>;
  onOpenSettings: (tab: SettingsTab) => void;
  onCollapse: () => void;
  showMoreParams: boolean;
  onToggleMoreParams: () => void;
  showTemplates: boolean;
  onToggleTemplates: () => void;
  onNewProject: () => void;
}

export const QuickCreateHero = memo(function QuickCreateHero(p: Props) {
  return (
    <section id="creation-hero-section-main" className={`${styles.hero} ${styles.heroExpanded}`}>
      <div className={styles.heroInner}>
        <BranchTree />
        {p.creatorMode === 'generate' && (
          <PromptStrip promptRef={p.promptRef} onGenerate={p.onGenerate} onOpenSettings={p.onOpenSettings} onCollapse={p.onCollapse} />
        )}
        <button type="button" className={styles.sectionToggle} aria-expanded={p.showMoreParams} onClick={p.onToggleMoreParams}>
          {p.showMoreParams ? 'Hide extra parameters' : 'More parameters'}
        </button>
        {p.showMoreParams && (
          <AdvancedParams showTemplates={p.showTemplates} onToggleTemplates={p.onToggleTemplates} onNewProject={p.onNewProject} />
        )}
      </div>
    </section>
  );
});
