// ─────────────────────────────────────────────────────────────────────────────
// R19 lane CUT-UI — the Cut panel (CUT-DESIGN §3 "Card vs panel", NA-2 order), built from KIT's panelKit:
//   1. What will be made — the sentence, the facts line, the next file · "Run this card" (= the toolbar path, free)
//   2. Source — the wired picture(s), how many, which one the stage shows
//   3. Cuts — the picture with its cuts (click / Enter = the LARGE VIEW editor, the only place to draw), the Cuts list
//      (numeric entry, % | px, keep / remove) + pieces strip, the combine rule in one sentence, links to nearby cards
//   4. Output — one picture per piece | one picture · trimmed | in place · background · also the rest, then the shared
//      Output block (line → format → file name → where)
// Folds remembered per card TYPE. Every change = one labelled undo step. Registers itself (the ONLY registrar of `cut`).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { Check, Maximize2 } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { CUT_NAME_TEMPLATE, CUT_TYPE } from '@/lib/cut/types';
import { cutFacts, cutPlan, cutSentence, keepShapes, piecesOf, pieceStem, sentenceText, specFromParams } from '@/lib/cut/plan';
import { lastSaved, versionRows } from '@/lib/pipeline/versionInfo';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { PanelSection, WhatWillBeMade, OutputBlock, NameTokens, NamePreview, useFolderPicker, ChooseFolderRow, RunThisCardButton, ResultsList, resultsSectionSummary } from '../nodePanels/panelKit';
import { registerNodePanel, type NodePanelEntry, type NodePanelProps } from '../nodePanels/registry';
import wf from '../WorkshopFlow.module.css';
import gs from '../nodePanels/GeneratePanel.module.css';
import { CutEditor } from './CutEditor';
import { CutOverlay } from './CutOverlay';
import { CutList, type CutUnit } from './CutList';
import { CutCardFace, CutCardSubtitle } from './CutCardFace';
import { useCutSources } from './cutSources';
import { cardWord, commitCutParams } from './cutCommit';
import { CUT_SECTIONS, clearCutField, currentCutField, sectionOfCutField, subscribeCutField } from './cutFields';
import styles from './Cut.module.css';

const reveal = (nodeId: string) => ({ nodeId, subscribe: subscribeCutField, current: currentCutField, sectionOf: sectionOfCutField });

type Chip = { value: string; label: string; title?: string };

/** Radio chips (all options visible); arrows move + pick. */
function Chips({ label, value, options, onPick, field }: { label: string; value: string; options: Chip[]; onPick: (v: string) => void; field: string }) {
  const id = useId();
  const cur = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className={wf.field}>
      <div className={wf.fieldLabel} id={id}>{label}</div>
      <div className={gs.chipRow} role="radiogroup" aria-labelledby={id} data-cut-field={field}>
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={i === cur ? 0 : -1} data-chip-value={o.value}
              className={`${gs.chip} ${on ? gs.chipOn : ''}`} title={o.title ?? o.label}
              onClick={() => { if (!on) onPick(o.value); }}
              onKeyDown={(e) => {
                const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                if (!d) return;
                e.preventDefault(); e.stopPropagation();
                const n = options[(i + d + options.length) % options.length];
                onPick(n.value);
                const g = e.currentTarget.parentElement;
                window.setTimeout(() => g?.querySelector<HTMLElement>(`[data-chip-value="${CSS.escape(n.value)}"]`)?.focus(), 0);
              }}>
              {on && <Check size={11} aria-hidden />}{o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Cut a subject by name (AI)? → Cut out" etc.: adds the other card wired to the same picture (one undo step). */
function spawnFromSource(node: PipelineNode, type: string, label: string): void {
  const st = usePipelineStore.getState();
  const e = st.edges.find((x) => x.to === node.id && x.toPort === 'image');
  if (!e) return;
  const pos = nodePosition(node);
  const at = { x: pos.x + 40, y: pos.y + 360 };
  const id = st.spawnLinkedNode({ type, newPortId: 'image', sourceId: e.from, sourcePortId: e.fromPort, sourceSide: 'out', at });
  if (id) { st.labelLastEdit(label); st.select(id); }
}

export const CutPanel: React.FC<NodePanelProps> = ({ node: propNode }) => {
  const node = usePipelineStore((st) => st.nodes.find((n) => n.id === propNode.id)) ?? propNode;
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const sources = useCutSources(node);
  const [index, setIndex] = useState(0);
  const [large, setLarge] = useState(false);
  const [unit, setUnit] = useState<CutUnit>('%');
  const [selected, setSelected] = useState<string[]>([]);
  const picker = useFolderPicker((p) => commitCutParams(node.id, { folder: p, saveTo: 'folder' }, `Chose the save folder on ${cardWord(node.id)}`));
  useEffect(() => { if (index >= sources.length) setIndex(0); }, [sources.length, index]);

  // A double-click on the card picture (field "large") opens the large view.
  const req = useSyncExternalStore(subscribeCutField, currentCutField, () => null);
  useEffect(() => {
    if (req && req.nodeId === node.id && req.field === 'large') { clearCutField(); setLarge(true); }
  }, [req, node.id]);

  const params = node.params;
  const spec = useMemo(() => specFromParams(params), [params]);
  const sizes = useMemo(() => sources.filter((s) => s.w && s.h).map((s) => ({ w: s.w, h: s.h })), [sources]);
  const plan = useMemo(() => cutPlan(spec, sizes), [spec, sizes]);
  const words = useMemo(() => cutSentence(spec, plan, { name: sources[0]?.name, count: sources.length }), [spec, plan, sources]);
  const src = sources[index];
  const size = src && src.w && src.h ? { w: src.w, h: src.h } : null;
  const allPieces = useMemo(() => (size ? piecesOf({ ...spec, skip: [] }, size).pieces : []), [spec, size]);
  const card = cardWord(node.id);
  const set = (patch: Record<string, unknown>, label: string) => commitCutParams(node.id, patch, `${label} on ${card}`);

  const saveTo = String(params.saveTo ?? 'project');
  const where = saveTo === 'folder' ? (String(params.folder ?? '').trim() || 'the folder you choose')
    : saveTo === 'same' ? 'the original’s folder' : saveTo === 'subfolder' ? `“${String(params.subfolder || 'pieces')}” beside the original` : 'Project folder';
  const ext = spec.format === 'jpg' ? 'jpg' : spec.format;
  const of0 = plan.pictures[0]?.pieces.length ?? 0;
  const firstName = sources[0] ? `${pieceStem(params.nameTemplate, { name: sources[0].name, node: node.title, piece: 1, of: Math.max(1, of0) })}.${ext}` : `picture_cut_01.${ext}`;
  const lastPic = plan.pictures.length ? plan.pictures[plan.pictures.length - 1] : null;
  const lastName = lastPic && sources[plan.pictures.length - 1] && plan.total > 1
    ? `${pieceStem(params.nameTemplate, { name: sources[plan.pictures.length - 1].name, node: node.title, piece: lastPic.pieces.length, of: lastPic.pieces.length })}.${ext}` : undefined;
  const last = lastSaved(versionRows(node));
  const keeps = keepShapes(spec);
  const oneRect = spec.marks.length === 1 && keeps.length === 1 && keeps[0].kind === 'rect';
  const hasRemove = spec.marks.some((m) => (m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'freehand') && !m.keep);
  const masked = plan.pictures.some((p) => p.pieces.some((x) => x.masked));
  const bg = typeof params.background === 'string' && /^#[0-9a-f]{6}$/i.test(params.background) ? params.background : 'transparent';

  const previewW = 284;
  const pk = size ? Math.min(previewW / size.w, 220 / size.h) : 1;

  return (
    <div className={gs.panel} data-cut-panel onKeyDown={(e) => { if ((e.key === ' ' || e.code === 'Space') && (e.target as Element).closest('button, [role="radio"]')) e.stopPropagation(); }}>
      {/* 1. What will be made */}
      <PanelSection type={CUT_TYPE} k="made" title={CUT_SECTIONS.made} typeWord="Cut" summary={sentenceText(words)} reveal={reveal(node.id)}>
        <WhatWillBeMade hook="cut" sentence={sentenceText(words)} tail={<span data-cut-free>free — no model</span>}
          facts={[
            { key: 'plan', node: cutFacts(plan) },
            { key: 'made-file', node: <>→ <b>{firstName}</b>{lastName ? <> … <b>{lastName}</b></> : null} in {where}</> },
          ]} />
        <RunThisCardButton nodeId={node.id} running={running} why={plan.blocker ? `Nothing to cut yet — ${plan.blocker}` : undefined} attrs={{ 'data-cut-run': true }} />
      </PanelSection>

      {/* 2. Source */}
      <PanelSection type={CUT_TYPE} k="source" title={CUT_SECTIONS.source} typeWord="Cut" reveal={reveal(node.id)}
        summary={sources.length > 1 ? `${sources.length} wired pictures` : sources[0] ? `wired: ${sources[0].name}` : 'none yet'}>
        <div className={wf.field} data-cut-field="source" tabIndex={-1}>
          {sources.length === 0 ? (
            <p className={styles.muted}>Wire a picture into <b>Picture</b> on the card. An Import of several pictures gets the same cuts on every one (in % of each picture; circles stay circles).</p>
          ) : (
            <>
              <p className={styles.muted} data-cut-source-count>
                {sources.length === 1 ? <>Cutting <b>{sources[0].name}</b>{size ? ` · ${size.w} × ${size.h}` : ''}</> : <>Cutting <b>{sources.length} pictures</b> — the same cuts on each. The stage shows picture {index + 1}.</>}
              </p>
              {sources.length > 1 && (
                <div className={styles.pieces} role="radiogroup" aria-label="Picture the stage shows">
                  {sources.slice(0, 40).map((s, i) => (
                    <button key={s.key} type="button" role="radio" aria-checked={i === index} className={styles.pieceChip} title={s.name} onClick={() => setIndex(i)}>{i + 1}</button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </PanelSection>

      {/* 3. Cuts */}
      <PanelSection type={CUT_TYPE} k="cuts" title={CUT_SECTIONS.cuts} typeWord="Cut" reveal={reveal(node.id)}
        summary={spec.marks.length ? `${spec.marks.length} cut${spec.marks.length === 1 ? '' : 's'} · ${plan.total} piece${plan.total === 1 ? '' : 's'}` : 'none yet'}>
        <div data-cut-field="cuts" tabIndex={-1} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {src && size ? (
            <button type="button" className={styles.preview} onClick={() => setLarge(true)} data-cut-preview
              aria-label="Open the large view to draw cuts" title="Open the large view to draw cuts (lines, grid, shapes, freehand)">
              <div className={styles.previewInner} style={{ width: size.w * pk, height: size.h * pk }}>
                <img src={src.src} alt="" draggable={false} />
                <CutOverlay spec={spec} size={size} small />
                {allPieces.slice(0, 64).map((p) => (
                  <span key={p.piece} className={styles.facePin} style={{ left: (p.box.x + p.box.w / 2) * pk, top: (p.box.y + p.box.h / 2) * pk, opacity: spec.skip.includes(p.piece) ? 0.4 : 1 }}>{p.piece}</span>
                ))}
              </div>
            </button>
          ) : null}
          <button type="button" className={`${wf.tbtn} ${styles.openBtn}`} onClick={() => setLarge(true)} data-cut-open-large
            aria-disabled={!src || undefined} title={src ? 'Draw lines, a grid, rectangles, ellipses or freehand shapes on the picture' : 'Wire a picture first'}>
            <Maximize2 size={13} aria-hidden /> {spec.marks.length ? 'Edit cuts in the large view' : 'Draw cuts in the large view'}
          </button>
          <CutList nodeId={node.id} spec={spec} size={size} pieces={allPieces.length} unit={unit} onUnit={setUnit} selected={selected}
            onSelect={(id, add) => setSelected((s) => (add ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]))}
            onEditFreehand={() => setLarge(true)} />
          <p className={styles.rule} data-cut-rule>Lines and grids divide the picture into pieces; a <b>keep</b> shape makes its own piece; a <b>remove</b> shape cuts a hole in every piece it touches.</p>
          <div className={styles.links} data-cut-links>
            {oneRect && sources.length > 0 && <button type="button" className={styles.link} onClick={() => spawnFromSource(node, 'image-expand', 'Added a Resize card wired to the same picture')}>Cropping to a format? → Resize</button>}
            {sources.length > 0 && <button type="button" className={styles.link} onClick={() => spawnFromSource(node, 'nb3-cutout', 'Added a Cut out (AI) card wired to the same picture')}>Cut a subject by name (AI)? → Cut out (AI)</button>}
            {hasRemove && sources.length > 0 && <button type="button" className={styles.link} onClick={() => spawnFromSource(node, 'nb3-edit', 'Added an Edit a part card wired to the same picture')}>Fill the hole instead of leaving it empty? → Edit a part (AI)</button>}
          </div>
        </div>
      </PanelSection>

      {/* 4. Output */}
      <PanelSection type={CUT_TYPE} k="output" title={CUT_SECTIONS.output} typeWord="Cut" reveal={reveal(node.id)}
        summary={`${spec.combine ? 'one picture' : 'one picture per piece'} · ${spec.fit === 'in-place' ? 'in place' : 'trimmed'} · ${spec.format.toUpperCase()} · ${where}`}>
        <Chips label="Pieces" field="pieces" value={spec.combine ? 'one' : 'each'}
          options={[{ value: 'each', label: 'One picture per piece' }, { value: 'one', label: 'One picture', title: 'All kept parts in one picture (lines are not used)' }]}
          onPick={(v) => set({ combine: v === 'one' }, v === 'one' ? 'Made one picture' : 'Made one picture per piece')} />
        <Chips label="Size" field="fit" value={spec.fit}
          options={[{ value: 'trim', label: 'Trimmed', title: 'Each piece cut to its own box' }, { value: 'in-place', label: 'In place', title: 'Full picture size, same position (for re-assembly)' }]}
          onPick={(v) => set({ fit: v }, v === 'trim' ? 'Trimmed the pieces' : 'Kept the pieces in place')} />
        <div className={wf.field} data-cut-field="background">
          <Chips label={hasRemove || masked ? 'Background (outside round or freehand pieces, inside holes)' : 'Background'} field="background-kind" value={bg === 'transparent' ? 'transparent' : 'colour'}
            options={[{ value: 'transparent', label: 'Transparent' }, { value: 'colour', label: 'Colour' }]}
            onPick={(v) => set({ background: v === 'transparent' ? 'transparent' : '#ffffff' }, v === 'transparent' ? 'Made the background transparent' : 'Filled the background with a colour')} />
          {bg !== 'transparent' && (
            <input type="color" value={bg} aria-label="Background colour" data-cut-bg-colour
              onChange={(e) => set({ background: e.target.value }, 'Changed the background colour')} />
          )}
          {spec.format === 'jpg' && bg === 'transparent' && <div className={wf.fieldHelp} data-cut-jpg-note>JPG has no transparency — filled with white.</div>}
        </div>
        <label className={gs.check} data-cut-field="rest">
          <input type="checkbox" checked={spec.rest} onChange={(e) => set({ rest: e.target.checked }, e.target.checked ? 'Also saved the rest' : 'Left out the rest')} />
          {' '}Also the rest (the part outside every keep shape)
        </label>
        <OutputBlock
          line={{ hook: 'cut', last: last ? { name: last.name, where: last.where } : undefined, next: firstName, where }}
          format={<Chips label="Format" field="format" value={spec.format}
            options={[{ value: 'png', label: 'PNG', title: 'Transparent (default)' }, { value: 'webp', label: 'WebP', title: 'Transparent, smaller' }, { value: 'jpg', label: 'JPEG', title: 'No transparency' }]}
            onPick={(v) => set({ format: v }, `Saved as ${v.toUpperCase()}`)} />}
          name={(
            <div className={wf.field}>
              <label className={wf.fieldLabel} htmlFor={`cut-${node.id}-name`}>File name</label>
              <input id={`cut-${node.id}-name`} type="text" className={wf.input} defaultValue={String(params.nameTemplate ?? CUT_NAME_TEMPLATE)} key={String(params.nameTemplate ?? '')}
                data-cut-name-template onBlur={(e) => set({ nameTemplate: e.target.value || CUT_NAME_TEMPLATE }, 'Renamed the files')}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); e.stopPropagation(); }} />
              <NameTokens tokens={['name', 'piece', 'of', 'node']} onInsert={(t) => set({ nameTemplate: `${String(params.nameTemplate ?? CUT_NAME_TEMPLATE)}_{${t}}` }, 'Renamed the files')} />
              <NamePreview first={firstName} last={lastName} more={plan.total > 2 ? plan.total - 2 : undefined} where={where} />
            </div>
          )}
          saveTo={(
            <Chips label="Save to" field="saveTo" value={saveTo === 'library' ? 'project' : saveTo}
              options={[{ value: 'project', label: 'Project folder' }, { value: 'same', label: 'Same folder' }, { value: 'subfolder', label: 'Sub-folder' }, { value: 'folder', label: 'Choose folder…' }]}
              onPick={(v) => set({ saveTo: v }, 'Changed where the pieces are saved')} />
          )}>
          {saveTo === 'folder' && <ChooseFolderRow picker={picker} />}
          <p className={styles.muted}>Free — runs on this computer, no AI. Run again with the same cuts makes no new files.</p>
        </OutputBlock>
      </PanelSection>

      {node.variants.some((v) => v.image) && (
        <PanelSection type={CUT_TYPE} k="results" title="Pieces" typeWord="Cut" summary={resultsSectionSummary(versionRows(node))} reveal={reveal(node.id)}>
          <ResultsList node={node} hook="cut" />
        </PanelSection>
      )}

      {large && <CutEditor node={node} sources={sources} index={index} onIndex={setIndex} onClose={() => setLarge(false)} />}
    </div>
  );
};

// No card Run / price (the toolbar runs it, free); the panel's own "Run this card" (= toolbar path) replaces the
// inspector footer (ownsRun); the sentence face + facts subtitle.
const entry: NodePanelEntry = { Panel: CutPanel, replaceForm: true, ownsRun: true, cardRun: false, Card: CutCardFace, Subtitle: CutCardSubtitle };
registerNodePanel(CUT_TYPE, entry, 'cut/CutPanel');
