import React, { useEffect, useRef, useState } from 'react';
import { Plus, ChevronDown } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { STAGES, STAGE_ORDER, nodesForStage } from '@/lib/pipeline/catalog';
import { PICTURE_EDIT_FAMILY, PICTURE_EDIT_FAMILY_LABEL } from '@/lib/pipeline/nodes/editNodes';
import { isAddable } from '@/lib/pipeline/nodeDisplay';
import { bestRank, foldSearch, menuKeyStep, rankNodeDefs, searchHint } from '@/lib/pipeline/addMenuSearch';
import { useCustomWorkflowStore } from '@/stores/customWorkflowStore';
import { exposedHint, matchesWorkflow } from '@/lib/pipeline/customWorkflow';
import type { PipelineStageId } from '@/types/pipeline';
import { nodeIcon } from '../PipelineNodeCard';
import { typeFamilyColor } from '@/lib/pipeline/typeFamily';
import { FILM_TYPE } from '@/lib/film/model';
import { addFilmCardHere } from '../film/links/placeFilm';
import styles from '../WorkshopFlow.module.css';
import wireStyles from './WireGesture.module.css';

const RESULTS_ID = 'add-node-results';
/** Every result Enter can add: node types and saved workflows (group headers stay Tab / click targets). */
const CHOICE = '[data-add-choice]';
const isEditFamily = (type: string) => (PICTURE_EDIT_FAMILY as readonly string[]).includes(type);

/**
 * Add-node menu: groups (stages) and their node types, filtered by a query.
 * R12 fix (PWR-4, A8/A9, SF-4): the search box is a combobox — ↓/↑ move the highlight over the results, Enter adds
 * the highlighted one (the best match when nothing is highlighted); the exact title ranks first and its group is
 * listed first; French words find their cards, accents ignored.
 */
export function AddNodeMenu({ laneStages, onAddNode }: {
  /** R16 K9 (ADV-04): no longer read — stage groups are neutral; kept so CanvasToolbar's call site stays valid. */
  stageColor?: (stage: PipelineStageId) => string;
  laneStages: PipelineStageId[];
  onAddNode: (type: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const openStages = usePipelineStore((s) => s.openStages);
  // W10: groups saved with "Save as workflow" (lane workflows) sit on top as "My workflows".
  const myWorkflows = useCustomWorkflowStore((s) => s.workflows);
  useEffect(() => { if (open) void useCustomWorkflowStore.getState().load(); }, [open]);
  // R13 FX-WIRE DF7: a Film card is placed at its real size, clear of cards and plates (placeFilm.ts).
  const addCard = (type: string) => { if (type !== FILM_TYPE || !addFilmCardHere()) onAddNode(type); };

  const close = () => { setOpen(false); setQuery(''); setActive(-1); };

  // Close on outside click and on Escape (focus back on the menu button).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const hadFocus = !!wrapRef.current?.contains(document.activeElement);
      close();
      if (hadFocus) toggleRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const q = foldSearch(query);
  const workflows = myWorkflows.filter((wf) => matchesWorkflow(wf, query.trim().toLowerCase()));
  const groups = STAGE_ORDER.map((stageId) => {
    const stage = STAGES[stageId];
    const groupMatch = !q || foldSearch(`${stage.title} ${stage.tagline}`).includes(q);
    const addable = nodesForStage(stageId).filter(isAddable);
    // W10: old import nodes are hidden (still loadable); the search reads titles, tags, synonyms and French words.
    const ranked = rankNodeDefs(addable, query);
    const family = q && foldSearch(PICTURE_EDIT_FAMILY_LABEL).includes(q) ? addable.filter((def) => isEditFamily(def.type)) : [];
    const matched = [...ranked, ...family.filter((def) => !ranked.includes(def))];
    // A group whose name matches lists all its cards, the matching ones first.
    const defs = groupMatch ? [...matched, ...addable.filter((def) => !matched.includes(def))] : matched;
    return { stageId, stage, groupMatch, defs, rank: q ? bestRank(matched, query) : 0 };
  }).filter((group) => !q || group.groupMatch || group.defs.length > 0);
  // With a query, the group holding the best match comes first ("Prompt" before "Prompt Lab (AI)").
  if (q) groups.sort((a, b) => a.rank - b.rank || STAGE_ORDER.indexOf(a.stageId) - STAGE_ORDER.indexOf(b.stageId));

  const choices = () => [...(wrapRef.current?.querySelectorAll<HTMLButtonElement>(CHOICE) ?? [])];
  const activeId = active >= 0 ? choices()[active]?.id : undefined;

  const onSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const list = choices();
    const step = menuKeyStep(event.key, active, list.length);
    if (step !== null && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setActive(step);
      list[step]?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const pick = list[active] ?? (q ? list[0] : undefined);
      pick?.click();
    }
  };

  // Tab moved focus onto a result: ↑/↓ keep moving through the results (menu pattern).
  const onResultsKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === 'INPUT' || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const list = [...(wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const step = menuKeyStep(event.key, list.indexOf(target as HTMLButtonElement), list.length);
    if (step === null) return;
    event.preventDefault();
    list[step]?.focus();
  };

  return (
    <div ref={wrapRef} className={styles.addMenuWrap}>
      <button ref={toggleRef} type="button" data-add-node-toggle title="Add node (N or /)" className={styles.tbtn} aria-expanded={open} aria-haspopup="menu" onClick={() => (open ? close() : setOpen(true))}>
        <Plus size={15} /> Add node <ChevronDown size={11} aria-hidden="true" />
      </button>
      {open && (
        <div className={`${styles.addMenu} ${wireStyles.addMenuKeys}`} role="menu" aria-label="Add a group or a node" data-roving-skip onKeyDown={onResultsKey}>
          <input
            className={styles.addMenuSearch}
            value={query}
            placeholder="Find a group or a node"
            aria-label="Find a group or a node"
            role="combobox"
            aria-expanded="true"
            aria-controls={RESULTS_ID}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            onChange={(event) => { setQuery(event.target.value); setActive(-1); }}
            onKeyDown={onSearchKey}
            autoFocus
          />
          <div id={RESULTS_ID} role="presentation">
            {workflows.length > 0 && (
              <div className={styles.addMenuStage} data-add-family="my-workflows">
                <div role="presentation" className={styles.addMenuItemSub}
                  style={{ padding: '8px 10px 2px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                  My workflows
                </div>
                {workflows.map((wf) => (
                  <button
                    key={wf.id}
                    id={`add-choice-wf-${wf.id}`}
                    type="button"
                    role="menuitem"
                    className={styles.addMenuItem}
                    data-add-workflow={wf.id}
                    data-add-choice
                    data-active={activeId === `add-choice-wf-${wf.id}` ? 'true' : undefined}
                    onClick={() => { void useCustomWorkflowStore.getState().insert(wf.id); close(); }}
                  >
                    <span className={styles.addMenuItemIcon} aria-hidden="true">{nodeIcon((wf.icon ?? 'boxes').toLowerCase(), 14)}</span>
                    <span className={styles.addMenuItemCopy}>
                      <span>{wf.name}</span>
                      <span className={styles.addMenuItemSub}>{exposedHint(wf)}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {groups.map(({ stageId, stage, defs }) => {
              const opened = openStages.includes(stageId) || laneStages.includes(stageId);
              return (
                <div key={stageId} className={styles.addMenuStage} data-add-stage={stageId}>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.addMenuStageTitle}
                    onClick={() => { usePipelineStore.getState().openStage(stageId); close(); }}
                    title={`Open the ${stage.title} group on the canvas`}
                  >
                    <span className={styles.addMenuStageIcon} aria-hidden="true">{nodeIcon(stage.icon, 16)}</span>
                    <span>
                      <span className={styles.addMenuGroupName}>{stage.title}</span>
                      <span className={styles.addMenuItemSub}>{stage.tagline}</span>
                    </span>
                    <span className={styles.addMenuOpen}>{opened ? 'On canvas' : 'Add group'}</span>
                  </button>
                  {defs.map((def, i) => (
                    <React.Fragment key={def.type}>
                      {/* W9: the 12 picture-edit nodes sit together under one heading. */}
                      {isEditFamily(def.type) && !isEditFamily(defs[i - 1]?.type ?? '') && (
                        <div role="presentation" className={styles.addMenuItemSub} data-add-family="edit"
                          style={{ padding: '8px 10px 2px', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
                          {PICTURE_EDIT_FAMILY_LABEL}
                        </div>
                      )}
                      <button
                        id={`add-choice-${def.type}`}
                        type="button"
                        role="menuitem"
                        className={styles.addMenuItem}
                        data-add-type={def.type}
                        data-add-choice
                        data-active={activeId === `add-choice-${def.type}` ? 'true' : undefined}
                        onClick={() => { addCard(def.type); close(); }}
                      >
                        {/* R16 K9: the icon wears the family colour of what the card makes (the group stays neutral). */}
                        <span className={styles.addMenuItemIcon} aria-hidden="true" style={{ ['--item-family' as string]: typeFamilyColor(def.type) }}>{nodeIcon(def.icon, 14)}</span>
                        <span className={styles.addMenuItemCopy}>
                          <span>{def.title}</span>
                          <span className={styles.addMenuItemSub}>{searchHint(def.type, query) ?? def.subtitle}</span>
                        </span>
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
