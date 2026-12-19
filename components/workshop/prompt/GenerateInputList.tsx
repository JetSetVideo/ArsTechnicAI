// R12 P5/P6 + R16 lane PANEL (GN-7, GN-1 UI) + R17 lane PANEL (GX-5, GX-8) — the Generate inspector's request + inputs.
//   • WhatWillBeSent (R17 L5, first panel section, OPEN): the exact prompt of each run (‹ run k of M ›) and EVERY
//     picture / document the batch sends (all runs, not only run 1), each with its role. No price (L1).
//   • GenerateInputList (R17 L8): rows grouped Text · Pictures · Sketch · Characters · Style · Layers · Earlier results,
//     each group in its family colour with a one-line role explanation (`inputGroups`, pure).
//   • GenerateInputList: one full-width row per wire (`li[data-gen-input]`), port order. A thumbnail only on rows that
//     carry a picture (text rows get none). Every picture row (Pictures / Sketch / Picture + notes) has the role
//     radiogroup Subject · Reference · Sketch · Picture + notes (lib/pipeline/pictureRoles `setInputRole`: one
//     labelled undo step). Arrow keys move + select (roving tab stop).
//   • AddInputChips: foldable "Add input" — one chip per input + card that fits it, in the input's family colour;
//     a click CREATES that card and wires it (addSlot `addMakerCard`, one undo step "Added <Card> to <name> · <Port>").
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Layers, Plus, X } from 'lucide-react';
import type { PipelineEdge, PipelineNode, PipelinePort } from '@/types/pipeline';
import { nodeInputs } from '@/lib/pipeline/nodePorts';
import { connectorModel, moveInputWire, type ConnectorMaker } from '@/lib/pipeline/adaptivePorts';
import { regionInstructions, type GeneratePlan, type PlanPicture, type runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import {
  isPictureRolePort, pictureRoleOf, PICTURE_ROLE_HINT, PICTURE_ROLE_LABEL, PICTURE_ROLE_ORDER, setInputRole, type PictureRole,
} from '@/lib/pipeline/pictureRoles';
import { FAMILY_COLORS, familyOf, typeColor, type TypeFamily } from '@/lib/pipeline/typeFamily';
import { cardName } from '@/lib/pipeline/nodeDisplay';
import { promptPayload } from '@/lib/pipeline/promptVars';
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
  /** "words + 3 pictures + 1 document" (R17 GX-5: the section is open — no "Show"). */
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
  const title = `words${n ? ` + ${n} picture${n === 1 ? '' : 's'}` : ''}${docs.length ? ` + ${docs.length} document${docs.length === 1 ? '' : 's'}` : ''}`;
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

// ── What will be sent (R17 L5: first panel section, open by default) ────────

/** ‹ run k of M ›: which run's words to show (clamped). Pure. */
export const clampRun = (k: number, runs: number): number => Math.max(0, Math.min(Math.max(0, runs - 1), Math.floor(k) || 0));

/**
 * The exact request: the words of run k (`items[k].prompt` — the same string the runner sends and stores as
 * `meta.__prompt`), a run switch when the batch has several runs, every picture with its role, the documents and the
 * model. Never a price (L1: prices live on the toolbar Run/confirm and in the model menu).
 */
export const WhatWillBeSent: React.FC<{ plan: GeneratePlan; sentTo: string }> = ({ plan, sentTo }) => {
  const [run, setRun] = useState(0);
  const sum = requestSummary(plan);
  if (!plan.items.length) {
    return <div className={gs.note} data-gen-exact data-gen-exact-empty>Nothing to send yet — the card needs words or a picture first.</div>;
  }
  const shown = plan.items.length;
  const k = clampRun(run, shown);
  const item = plan.items[k];
  const step = (d: -1 | 1) => setRun(clampRun(k + d, shown));
  return (
    <div className={gs.sentBox} data-gen-exact onClick={(e) => e.stopPropagation()}>
      <div className={gs.sentHead}>
        <span className={gs.sentLabel}>Words{sum.runs > 1 ? ` of run ${k + 1} of ${sum.runs}` : ''}</span>
        {shown > 1 && (
          <span className={gs.runSwitch} role="group" aria-label="Which run">
            <button type="button" className={gs.runBtn} aria-label="Previous run" title="Previous run" aria-disabled={k === 0}
              data-gen-run-prev onClick={() => { if (k > 0) step(-1); }}><ChevronLeft size={12} aria-hidden /></button>
            <span className={gs.runNo} aria-live="polite" data-gen-run-no>{k + 1} / {shown}</span>
            <button type="button" className={gs.runBtn} aria-label="Next run" title="Next run" aria-disabled={k >= shown - 1}
              data-gen-run-next onClick={() => { if (k < shown - 1) step(1); }}><ChevronRight size={12} aria-hidden /></button>
          </span>
        )}
      </div>
      {item.prompt
        ? <pre className={gs.prompt} data-gen-prompt tabIndex={0} aria-label={`Exact words of run ${k + 1}`}>{item.prompt}</pre>
        : <div className={gs.note} data-gen-prompt-empty>No words — only the pictures below are sent.</div>}
      {sum.pictures.length > 0 && (
        <>
          <div className={gs.sentLabel}>Pictures sent{sum.runs > 1 ? ' (all runs)' : ''}</div>
          <ol className={gs.sentPics} data-gen-exact-pictures>
            {sum.pictures.map((p, i) => (
              <li key={`${p.src}-${p.role}`} data-gen-exact-picture={p.role}>
                <img src={p.src} alt="" />
                <span><b>{i + 1}. {roleWord(p.role)}</b> · {p.label}{sum.runs > 1 && p.runs < sum.runs ? <small className={gs.dim}> · {p.runs} of {sum.runs} runs</small> : null}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      {sum.docs.length > 0 && (
        <div className={gs.note} data-gen-exact-docs>Documents: {sum.docs.join(', ')}</div>
      )}
      <div className={gs.note} data-gen-sent-to>{sentTo}</div>
    </div>
  );
};

/** @deprecated R16 name — the R17 panel renders WhatWillBeSent (open section, no price). */
export const RequestSummary = WhatWillBeSent;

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

// ── input groups (R17 L8, pure) ──────────────────────────────────────────────

export type InputGroupKey = 'text' | 'pictures' | 'sketch' | 'characters' | 'style' | 'layers' | 'earlier';

export interface InputGroupDef { key: InputGroupKey; title: string; family: TypeFamily; line: string }

/** The groups in panel order, each with its family look and the one plain line that says what it does. */
export const INPUT_GROUPS: readonly InputGroupDef[] = [
  { key: 'text', title: 'Text', family: 'text', line: 'Words sent with every picture: the wired Prompt (tags written out), documents and the Instruction.' },
  { key: 'pictures', title: 'Pictures', family: 'picture', line: `Subject = ${PICTURE_ROLE_HINT.subject}. Reference = ${PICTURE_ROLE_HINT.reference}.` },
  { key: 'sketch', title: 'Sketch', family: 'picture', line: `A sketch is ${PICTURE_ROLE_HINT.sketch}.` },
  { key: 'characters', title: 'Characters', family: 'character', line: 'Who and where: each Character and Location adds its description to the words.' },
  { key: 'style', title: 'Style', family: 'other', line: 'The look: the Style and Palette add their words to every run.' },
  { key: 'layers', title: 'Layers', family: 'picture', line: 'Overlay layers of a wired picture travel with it; drawn notes become change regions.' },
  { key: 'earlier', title: 'Earlier results', family: 'picture', line: 'Pictures an earlier Generate made, wired back in — used like any picture (Subject or Reference).' },
];

const GROUP_OF_PORT: Record<string, InputGroupKey> = {
  prompt: 'text', documents: 'text',
  pictures: 'pictures', annotated: 'pictures',
  sketch: 'sketch',
  characters: 'characters', location: 'characters',
  style: 'style', palette: 'style',
};

type RunInput = RunInputs[number];
export interface InputLayerLine { edgeId: string; source: string; layers: { name: string; kind: string }[] }
export interface InputGroup extends InputGroupDef { rows: RunInput[]; layerLines?: InputLayerLine[] }

/** Which group a wired input belongs to: an earlier Generate's output = Earlier results, else by port. */
export function inputGroupOf(input: Pick<RunInput, 'port'> & { source: { type?: string } }): InputGroupKey {
  if (input.source?.type === 'generate') return 'earlier';
  return GROUP_OF_PORT[input.port] ?? 'text';
}

/**
 * Pure: the non-empty groups for these inputs (in INPUT_GROUPS order, rows in port order). Text is always present
 * (it holds the Instruction field). Layers = every picture row whose version carries overlay layers (what the plan
 * sends with it: generatePlan `base.layers`).
 */
export function inputGroups(inputs: readonly RunInput[], portOrder: readonly string[] = []): InputGroup[] {
  const rank = (port: string) => { const i = portOrder.indexOf(port); return i < 0 ? portOrder.length : i; };
  const sorted = [...inputs].sort((a, b) => rank(a.port) - rank(b.port));
  const out: InputGroup[] = [];
  for (const def of INPUT_GROUPS) {
    if (def.key === 'layers') {
      const layerLines: InputLayerLine[] = [];
      for (const i of sorted) {
        if (!isPictureRolePort(i.port)) continue;
        const layers = (i.variant?.layers ?? []).filter((l) => l && (l.visible !== false));
        if (layers.length) layerLines.push({ edgeId: i.edge.id, source: i.source.title, layers: layers.map((l) => ({ name: l.name || l.kind, kind: l.kind })) });
      }
      if (layerLines.length) out.push({ ...def, rows: [], layerLines });
      continue;
    }
    const rows = sorted.filter((i) => inputGroupOf(i) === def.key);
    if (rows.length || def.key === 'text') out.push({ ...def, rows });
  }
  return out;
}

const LAYER_KIND_WORD: Record<string, string> = { mask: 'change region', image: 'picture', text: 'text', shape: 'shape', draw: 'drawing', adjustment: 'adjustment', group: 'group' };

// ── input list ──────────────────────────────────────────────────────────────

interface Props {
  node: PipelineNode;
  inputs: RunInputs;
  plan: GeneratePlan;
  /** Shown under the Sketch row ("Follow the sketch" slider). */
  sketchField?: React.ReactNode;
  /** R17 L8: the Instruction field, at the end of the Text group. */
  textField?: React.ReactNode;
  /** R17 L9: "up to 4 people · 10 objects" for the card's model (Pictures group). */
  pictureLimit?: string;
}

export const GenerateInputList: React.FC<Props> = ({ node, inputs, plan, sketchField, textField, pictureLimit }) => {
  const edges = usePipelineStore((st) => st.edges);
  const ports = nodeInputs(node);
  const portRank = (port: string) => { const i = ports.findIndex((p) => p.id === port); return i < 0 ? ports.length : i; };
  const byPort = [...inputs].sort((a, b) => portRank(a.port) - portRank(b.port));
  const groups = inputGroups(inputs, ports.map((p) => p.id));
  const listId = `gen-inputs-${node.id}`;
  const annotated = inputs.find((i) => i.port === 'annotated');
  const regions = regionInstructions(annotated?.variant?.layers);
  const lastSketch = [...byPort].reverse().find((i) => i.port === 'sketch')?.edge.id;

  const move = (edgeId: string, dir: -1 | 1) => {
    const st = usePipelineStore.getState();
    const next = moveInputWire(st.edges, edgeId, dir);
    if (next !== st.edges) usePipelineStore.setState({ edges: next });
  };

  const row = (i: RunInput) => {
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
          {pictureRow && role && <div className={gs.roleLine} data-gen-role-line>{PICTURE_ROLE_LABEL[role]}: {PICTURE_ROLE_HINT[role]}</div>}
          {i.port === 'annotated' && regions.lines.length > 0 && (
            <ol className={gs.regions} data-gen-regions>
              {regions.lines.map((l) => <li key={l}>{l}</li>)}
            </ol>
          )}
          {i.edge.id === lastSketch && sketchField}
        </div>
      </li>
    );
  };

  return (
    <div data-gen-inputs id={listId} aria-label={`Inputs of ${node.title}`} role="group">
      {inputs.length === 0 && <div className={gs.note}>Nothing wired yet: add a Prompt, pictures, a sketch or a document below — or just write an Instruction.</div>}
      {groups.map((g) => (
        <section key={g.key} className={gs.group} data-gen-input-group={g.key} data-family={g.family}
          style={{ ['--family-color' as string]: FAMILY_COLORS[g.family] }} aria-labelledby={`${listId}-${g.key}`}>
          <div className={gs.groupHead}>
            <span className={gs.groupDot} aria-hidden>{g.key === 'layers' ? <Layers size={10} /> : null}</span>
            <b id={`${listId}-${g.key}`}>{g.title}</b>
            {g.rows.length > 0 && <small className={gs.dim}> · {g.rows.length}</small>}
          </div>
          <div className={gs.groupLine} data-gen-group-line>{g.line}{g.key === 'pictures' && pictureLimit ? ` ${pictureLimit}.` : ''}</div>
          {g.rows.length > 0 && <ul className={gs.inputs}>{g.rows.map(row)}</ul>}
          {g.layerLines && (
            <ul className={gs.layerList} data-gen-layers>
              {g.layerLines.map((l) => (
                <li key={l.edgeId}><b>{l.source}</b>: {l.layers.map((x) => `${x.name} (${LAYER_KIND_WORD[x.kind] ?? x.kind})`).join(', ')}</li>
              ))}
            </ul>
          )}
          {g.key === 'text' && textField}
        </section>
      ))}
    </div>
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
