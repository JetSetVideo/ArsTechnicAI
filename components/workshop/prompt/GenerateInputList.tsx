// R12 P5/P6 + R16 lane PANEL (GN-7, GN-1 UI) — the Generate inspector's request summary and input list.
//   • RequestSummary  (top of the panel): "Show exact prompt + N pictures" — the run-1 prompt and EVERY picture /
//     document the batch sends (all runs, not only run 1), each with its role.
//   • GenerateInputList: one full-width row per wire (`li[data-gen-input]`), port order. A thumbnail only on rows that
//     carry a picture (text rows get none). Every picture row (Pictures / Sketch / Picture + notes) has the role
//     radiogroup Subject · Reference · Sketch · Picture + notes (lib/pipeline/pictureRoles `setInputRole`: one
//     labelled undo step). Arrow keys move + select (roving tab stop).
//   • AddInputChips: foldable "Add input" — one chip per input + card that fits it, in the input's family colour;
//     a click CREATES that card and wires it (addSlot `addMakerCard`, one undo step "Added <Card> to <name> · <Port>").
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import type { PipelineEdge, PipelineNode, PipelinePort } from '@/types/pipeline';
import { nodeInputs } from '@/lib/pipeline/nodePorts';
import { connectorModel, moveInputWire, type ConnectorMaker } from '@/lib/pipeline/adaptivePorts';
import { regionInstructions, type GeneratePlan, type PlanPicture, type runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import {
  isPictureRolePort, pictureRoleOf, PICTURE_ROLE_HINT, PICTURE_ROLE_LABEL, PICTURE_ROLE_ORDER, setInputRole, type PictureRole,
} from '@/lib/pipeline/pictureRoles';
import { familyOf, typeColor } from '@/lib/pipeline/typeFamily';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { promptPayload } from '@/lib/pipeline/promptVars';
import { formatUsd } from '@/lib/usage/pricing';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { announce, focusCard } from '../flow/canvasAnnouncer';
import { addMakerCard, makerLabel } from './addSlot';
import gs from '../nodePanels/GeneratePanel.module.css';
import styles from './PromptComposition.module.css';
import { PromptText } from './PromptText';

type RunInputs = ReturnType<typeof runInputsFromGraph>;

function sourceText(input: RunInputs[number]): string {
  if (input.source.type === 'prompt') return promptPayload(input.source, input.variant).text;
  return input.variant?.text ?? '';
}

// ── pure helpers (exported for tests) ───────────────────────────────────────

/** Radio keys (WAI-ARIA radiogroup): arrows wrap, Home/End jump. null = not a radio key. */
export function radioStep(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1 + count) % count;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export interface RequestPicture { src: string; label: string; role: PlanPicture['role']; port: string; runs: number }
export interface RequestSummaryModel {
  /** Every distinct picture the batch sends (all runs), first-seen order. */
  pictures: RequestPicture[];
  /** Every document attached to any run. */
  docs: string[];
  runs: number;
  /** "Show exact prompt + 3 pictures + 1 document". */
  title: string;
}

const ROLE_WORD: Record<string, string> = {
  subject: 'Subject', reference: 'Reference', style: 'Reference', location: 'Reference',
  sketch: 'Sketch', notes: 'Picture + notes', character: 'Character',
};
export const roleWord = (role: string): string => ROLE_WORD[role] ?? role;

/** GN-7: the whole request — every connected picture / document across ALL runs (not only run 1). */
export function requestSummary(plan: Pick<GeneratePlan, 'items' | 'counts'>): RequestSummaryModel {
  const seen = new Map<string, RequestPicture>();
  const docs: string[] = [];
  for (const item of plan.items) {
    for (const p of item.pictures) {
      const key = `${p.src}|${p.role}`;
      const hit = seen.get(key);
      if (hit) hit.runs += 1;
      else seen.set(key, { src: p.src, label: p.label, role: p.role, port: p.port, runs: 1 });
    }
    for (const d of item.docs ?? []) if (!docs.includes(d)) docs.push(d);
  }
  const pictures = [...seen.values()];
  const n = pictures.length;
  const title = `Show exact prompt${n ? ` + ${n} picture${n === 1 ? '' : 's'}` : ''}${docs.length ? ` + ${docs.length} document${docs.length === 1 ? '' : 's'}` : ''}`;
  return { pictures, docs, runs: plan.counts.runs, title };
}

export interface AddChoice { port: PipelinePort; maker: ConnectorMaker; label: string; color: string; family: string }

/**
 * GN-7 "Add input" chips: every input that can take one more wire (free inputs AND inputs that take several), each
 * with the card(s) that fit it (connectorModel makers). Pure.
 */
export function addInputChoices(
  node: PipelineNode,
  nodes: readonly PipelineNode[],
  edges: readonly PipelineEdge[],
): AddChoice[] {
  const multi = new Set(nodeInputs(node).filter((p) => p.multi).map((p) => p.id));
  // connectorModel lists only UNWIRED inputs as addable: hide the wires into multi inputs so they are offered too.
  const seenEdges = edges.filter((e) => !(e.to === node.id && multi.has(e.toPort)));
  const model = connectorModel(node, nodes, seenEdges, (n) => cardName(n as PipelineNode));
  const out: AddChoice[] = [];
  for (const { port, makers } of model.addable) {
    for (const maker of makers) {
      const word = makerLabel(node, port, maker);
      out.push({
        port, maker, color: typeColor(port.type), family: familyOf(port.type),
        // "Prompt" when the card is named like the input; else "Pictures · Import", "Prompt · text file".
        label: maker.title === port.label && word === `Add ${maker.title}` ? port.label : `${port.label} · ${word.replace(/^Add /, '')}`,
      });
    }
  }
  return out;
}

// ── request summary (top of the panel) ──────────────────────────────────────

export const RequestSummary: React.FC<{ plan: GeneratePlan; sentTo: string }> = ({ plan, sentTo }) => {
  const first = plan.items[0];
  if (!first) return null;
  const sum = requestSummary(plan);
  return (
    <details className={`${styles.exact} ${gs.request}`} data-gen-exact onClick={(e) => e.stopPropagation()}>
      <summary data-gen-exact-title>{sum.title}</summary>
      <div className={styles.dim}>Words of run 1{sum.runs > 1 ? ` of ${sum.runs}` : ''}:</div>
      <pre className={styles.exactPrompt} data-gen-prompt>{first.prompt}</pre>
      {sum.pictures.length > 0 && (
        <>
          <div className={styles.dim}>Pictures sent{sum.runs > 1 ? ' (all runs)' : ''}:</div>
          <ol className={styles.sent} data-gen-exact-pictures>
            {sum.pictures.map((p, k) => (
              <li key={`${p.src}-${p.role}`} data-gen-exact-picture={p.role}>
                <img src={p.src} alt="" />
                <span>{k + 1}. {p.label}<small className={styles.dim}> · {roleWord(p.role)}{sum.runs > 1 && p.runs < sum.runs ? ` · ${p.runs} of ${sum.runs} runs` : ''}</small></span>
              </li>
            ))}
          </ol>
        </>
      )}
      {sum.docs.length > 0 && (
        <div className={styles.dim} data-gen-exact-docs>Documents: {sum.docs.join(', ')}</div>
      )}
      <div className={styles.dim}>{sentTo} · ≈ {formatUsd(first.usd)} per run</div>
    </details>
  );
};

// ── role radios (every picture row) ─────────────────────────────────────────

const RoleRadios: React.FC<{ nodeId: string; edge: PipelineEdge; current: PictureRole | null; sourceTitle: string }> = ({ nodeId, edge, current, sourceTitle }) => {
  const choose = (role: PictureRole, el?: HTMLElement | null) => {
    if (role === current) return;
    const res = setInputRole(nodeId, edge.id, role);
    if (!res.ok) {
      useToastStore.getState().addToast({ type: 'warning', duration: 5000, title: `Not changed`, message: res.reason });
      return;
    }
    announce(`${sourceTitle} is now ${PICTURE_ROLE_LABEL[role]}.`);
    // The row may move (another port sorts elsewhere): keep the keyboard on the chosen radio.
    const list = el?.closest('[data-gen-inputs]');
    window.setTimeout(() => {
      list?.querySelector<HTMLElement>(`[data-edge="${CSS.escape(edge.id)}"] [data-role="${role}"]`)?.focus({ preventScroll: true });
    }, 0);
  };
  const tabStop = current ?? 'subject';
  return (
    <div className={gs.roleRow} role="radiogroup" aria-label={`Use ${sourceTitle} as`} data-gen-roles>
      {PICTURE_ROLE_ORDER.map((r, i) => {
        const on = current === r;
        return (
          <button key={r} type="button" role="radio" aria-checked={on} tabIndex={r === tabStop ? 0 : -1}
            title={`${PICTURE_ROLE_LABEL[r]} — ${PICTURE_ROLE_HINT[r]}`} data-role={r}
            className={`${gs.chip} ${gs.chipSmall} ${gs.roleChip} ${on ? gs.chipOn : ''}`}
            onClick={(e) => choose(r, e.currentTarget)}
            onKeyDown={(e) => {
              const next = radioStep(e.key, i, PICTURE_ROLE_ORDER.length);
              if (next === null) return;
              e.preventDefault();
              e.stopPropagation();
              choose(PICTURE_ROLE_ORDER[next], e.currentTarget);
            }}>
            {on && <Check size={10} aria-hidden />}{PICTURE_ROLE_LABEL[r]}
          </button>
        );
      })}
    </div>
  );
};

// ── input list ──────────────────────────────────────────────────────────────

interface Props {
  node: PipelineNode;
  inputs: RunInputs;
  plan: GeneratePlan;
  /** Shown under the Sketch row ("Follow the sketch" slider). */
  sketchField?: React.ReactNode;
}

export const GenerateInputList: React.FC<Props> = ({ node, inputs, plan, sketchField }) => {
  const edges = usePipelineStore((st) => st.edges);
  const ports = nodeInputs(node);
  const portRank = (port: string) => { const i = ports.findIndex((p) => p.id === port); return i < 0 ? ports.length : i; };
  const byPort = [...inputs].sort((a, b) => portRank(a.port) - portRank(b.port));
  const listId = `gen-inputs-${node.id}`;
  const annotated = inputs.find((i) => i.port === 'annotated');
  const regions = regionInstructions(annotated?.variant?.layers);
  const lastSketch = [...byPort].reverse().find((i) => i.port === 'sketch')?.edge.id;

  const move = (edgeId: string, dir: -1 | 1) => {
    const st = usePipelineStore.getState();
    const next = moveInputWire(st.edges, edgeId, dir);
    if (next !== st.edges) usePipelineStore.setState({ edges: next });
  };

  return (
    <>
      {inputs.length === 0 && <div className={gs.note}>Nothing wired yet: add a Prompt, pictures, a sketch or a document below — or just write an Instruction.</div>}
      <ul className={gs.inputs} data-gen-inputs id={listId} aria-label={`Inputs of ${node.title}`}>
        {byPort.map((i) => {
          const port = ports.find((p) => p.id === i.port);
          const pics = i.variants.filter((v) => v.image);
          const v = i.variant;
          const empty = plan.emptyInputs.includes(i.edge.id);
          const samePort = byPort.filter((x) => x.port === i.port);
          const pos = samePort.indexOf(i);
          const text = sourceText(i);
          const pictureRow = isPictureRolePort(i.port);
          const role = pictureRow ? pictureRoleOf(i.edge, node, edges) : null;
          return (
            <li key={i.edge.id} className={`${gs.input} ${empty ? gs.inputEmpty : ''}`} data-gen-input={i.port} data-source={i.source.id} data-edge={i.edge.id}
              style={{ ['--family-color' as string]: typeColor(port?.type) }}>
              {v?.image && <div className={gs.inputThumb} data-gen-input-thumb><img src={v.image} alt="" /></div>}
              <div className={gs.inputBody}>
                <div className={`${gs.inputHead} ${styles.inputHeadRow}`}>
                  <span className={styles.portDot} data-family={familyOf(port?.type)} style={{ background: typeColor(port?.type) }} aria-hidden />
                  <b className={styles.portLabel}>{port?.label ?? i.port}</b> ·
                  <button type="button" className={`${styles.sourceBtn} ${styles.sourceBtnClip}`} data-gen-input-source
                    title={`${i.source.title} — select this card on the canvas`}
                    onClick={() => usePipelineStore.getState().select(i.source.id)}>{i.source.title}</button>
                  {pics.length > 1 ? <span className={gs.count}> · {pics.length} pictures</span> : null}
                  <span className={styles.inputActions}>
                    {port?.multi && samePort.length > 1 && (
                      <>
                        <button type="button" className={styles.iconBtn} aria-disabled={pos === 0} data-gen-input-up
                          aria-label={`Move ${i.source.title} up`} title="Send earlier" onClick={() => { if (pos > 0) move(i.edge.id, -1); }}><ArrowUp size={11} /></button>
                        <button type="button" className={styles.iconBtn} aria-disabled={pos === samePort.length - 1} data-gen-input-down
                          aria-label={`Move ${i.source.title} down`} title="Send later" onClick={() => { if (pos < samePort.length - 1) move(i.edge.id, 1); }}><ArrowDown size={11} /></button>
                      </>
                    )}
                    <button type="button" className={styles.iconBtn} data-gen-input-remove aria-label={`Remove ${i.source.title} from ${port?.label ?? i.port}`}
                      title="Remove this input (unwire)" onClick={() => usePipelineStore.getState().removeEdge(i.edge.id)}><X size={11} /></button>
                  </span>
                </div>
                {empty && <div className={gs.bad}>Wired but empty</div>}
                {!empty && text && (
                  <div className={gs.inputText}><PromptText text={text} ownerId={i.source.id} /></div>
                )}
                {pictureRow && <RoleRadios nodeId={node.id} edge={i.edge} current={role} sourceTitle={i.source.title} />}
                {i.port === 'annotated' && regions.lines.length > 0 && (
                  <ol className={gs.regions} data-gen-regions>
                    {regions.lines.map((l) => <li key={l}>{l}</li>)}
                  </ol>
                )}
                {i.edge.id === lastSketch && sketchField}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
};

// ── Add input chips ─────────────────────────────────────────────────────────

/** How long the new card's outline pulse lasts (2 beats). */
export const ADDED_PULSE_MS = 1400;

/**
 * R16 FIX K11: after an Add-input chip made a card, give the selection back to the card being set up (spawnLinkedNode
 * selects the new one) and pulse the new card so the eye finds it. Selection is not an undo step (only the add is).
 */
export function keepSetupSelected(setupId: string, madeId: string, then?: () => void): void {
  const st = usePipelineStore.getState();
  if (st.selectedId !== setupId) st.select(setupId);
  pulseCard(madeId);
  // revealMadeCard (60 + 60 ms) focuses an off-screen new card, and a focused Prompt text selects its card: while the
  // reveal settles, a selection that jumps to the NEW card is handed back (once per jump); a click elsewhere is kept.
  const stop = usePipelineStore.subscribe((now, prev) => {
    if (now.selectedId === madeId && prev.selectedId === setupId) now.select(setupId);
  });
  setTimeout(() => { then?.(); }, KEEP_AFTER_REVEAL_MS);
  setTimeout(stop, KEEP_WATCH_MS);
}

/** Focus the new row after revealMadeCard's own focus (RENDER_WAIT 60 + REVEAL_WAIT 60 ms + a tick). */
export const KEEP_AFTER_REVEAL_MS = 220;
/** How long a jump of the selection to the new card is undone (covers throttled timers in a background tab). */
export const KEEP_WATCH_MS = 1500;

/** Outline pulse on a card (Web Animations: no stylesheet needed); a still outline under reduced motion. */
export function pulseCard(id: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[aria-roledescription="canvas"] [data-node][data-node-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.setAttribute('data-just-added', '');
    window.setTimeout(() => el.removeAttribute('data-just-added'), ADDED_PULSE_MS);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ring = (a: number) => `0 0 0 ${a ? 4 : 0}px rgba(251, 191, 36, ${a})`;
    if (typeof el.animate !== 'function') return;
    el.animate(reduce
      ? [{ boxShadow: ring(0.9) }, { boxShadow: ring(0.9) }]
      : [{ boxShadow: ring(0) }, { boxShadow: ring(0.95), offset: 0.25 }, { boxShadow: ring(0) }, { boxShadow: ring(0.95), offset: 0.75 }, { boxShadow: ring(0) }],
    { duration: ADDED_PULSE_MS, easing: 'ease-in-out' });
  }, 90);
}

export const AddInputChips: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const nodes = usePipelineStore((st) => st.nodes);
  const edges = usePipelineStore((st) => st.edges);
  const choices = React.useMemo(() => addInputChoices(node, nodes, edges), [node, nodes, edges]);
  const wiredCount = edges.filter((e) => e.to === node.id).length;
  // Open while the card has nothing wired (that is when it is needed); the user's fold choice sticks after that.
  const [open, setOpen] = useState(wiredCount === 0);
  if (!choices.length) return null;
  const add = (c: AddChoice, el: HTMLElement) => {
    const list = el.closest('[data-w10-panel]');
    const id = addMakerCard(node.id, c.port, c.maker);
    if (!id) return;
    // R16 FIX K11 (ADV-09): the Generate being set up stays selected (the toolbar keeps quoting IT, this panel stays);
    // the new card pulses and is announced (addMakerCard), and focus lands on its new row here.
    keepSetupSelected(node.id, id, () => {
      const row = list?.isConnected
        ? list.querySelector<HTMLElement>(`[data-gen-input][data-source="${CSS.escape(id)}"] [data-gen-input-source]`)
        : null;
      if (row) row.focus({ preventScroll: true });
      else focusCard(document.querySelector<HTMLElement>('[aria-roledescription="canvas"]'), id);
    });
  };
  return (
    <details className={gs.addInput} data-gen-add-input open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className={gs.addInputSummary}>Add input · {choices.length}</summary>
      <div className={gs.addInputChips} role="group" aria-label={`Add a card wired to ${cardName(node)}`}>
        {choices.map((c) => (
          <button key={`${c.port.id}:${c.maker.type}`} type="button" className={gs.addChip} data-gen-add-port={c.port.id}
            data-gen-add-maker={c.maker.type} data-family={c.family} style={{ ['--family-color' as string]: c.color }}
            title={`Add a ${c.maker.title} card wired to ${c.port.label}`}
            aria-label={`Add a ${c.maker.title} card wired to ${c.port.label}`}
            onClick={(e) => add(c, e.currentTarget)}>
            <Plus size={10} aria-hidden />
            <span className={gs.addChipDot} aria-hidden />
            {c.label}
          </button>
        ))}
      </div>
    </details>
  );
};
