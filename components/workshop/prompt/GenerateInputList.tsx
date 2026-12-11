// R12 P5/P6 — the Generate inspector's interactive input list (`li[data-gen-input]`).
// Each entry: its port, its source card (click = select it), the text with @tag chips + Unroll, picture roles /
// regions where they apply, and Remove (unwire) — plus Move up / down when the port takes several wires. Below the
// list, "Add input" lists the inputs still free (a pick starts a wire from that input: click an output to finish).
// The exact prompt (final unrolled text of run 1, with the pictures sent) lives inside the Prompt entry (P6).
// Entries follow the card's own port order (nodeInputs); wired-but-empty entries come from plan.emptyInputs.
import React from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { nodeInputs } from '@/lib/pipeline/nodePorts';
import { freeInputs, moveInputWire, wiredInputIds } from '@/lib/pipeline/adaptivePorts';
import { PICTURE_ROLES, regionInstructions, roleOf, type GeneratePlan, type PictureRole, type runInputsFromGraph } from '@/lib/pipeline/generatePlan';
import { promptPayload } from '@/lib/pipeline/promptVars';
import { formatUsd } from '@/lib/usage/pricing';
import { usePipelineStore } from '@/stores/pipelineStore';
import { PORT_COLORS } from '../geometry';
import gs from '../nodePanels/GeneratePanel.module.css';
import styles from './PromptComposition.module.css';
import { PromptText } from './PromptText';

type RunInputs = ReturnType<typeof runInputsFromGraph>;

function sourceText(input: RunInputs[number]): string {
  if (input.source.type === 'prompt') return promptPayload(input.source, input.variant).text;
  return input.variant?.text ?? '';
}

interface Props {
  node: PipelineNode;
  inputs: RunInputs;
  plan: GeneratePlan;
  /** Exact-prompt summary line ("Sent to … · ≈ $x per run"). */
  sentTo: string;
}

/** The exact prompt of run 1: the final, unrolled text and the pictures in send order. */
const ExactPrompt: React.FC<{ plan: GeneratePlan; sentTo: string }> = ({ plan, sentTo }) => {
  const first = plan.items[0];
  if (!first) return null;
  return (
    <details className={styles.exact} data-gen-exact onClick={(e) => e.stopPropagation()}>
      <summary>Show exact prompt{first.pictures.length ? ` + ${first.pictures.length} picture${first.pictures.length > 1 ? 's' : ''}` : ''} (run 1 of {plan.counts.runs})</summary>
      <pre className={styles.exactPrompt} data-gen-prompt>{first.prompt}</pre>
      {first.pictures.length > 0 && (
        <ol className={styles.sent}>
          {first.pictures.map((p, k) => (
            <li key={`${p.variantId}-${k}`}>
              <img src={p.src} alt="" />
              <span>{k + 1}. {p.label}<small className={styles.dim}> · {p.role}</small></span>
            </li>
          ))}
        </ol>
      )}
      <div className={styles.dim}>{sentTo} · ≈ {formatUsd(first.usd)} per run</div>
    </details>
  );
};

export const GenerateInputList: React.FC<Props> = ({ node, inputs, plan, sentTo }) => {
  const edges = usePipelineStore((st) => st.edges);
  const setParam = usePipelineStore((st) => st.setParam);
  const ports = nodeInputs(node);
  const portRank = (port: string) => { const i = ports.findIndex((p) => p.id === port); return i < 0 ? ports.length : i; };
  const byPort = [...inputs].sort((a, b) => portRank(a.port) - portRank(b.port));
  const listId = `gen-inputs-${node.id}`;
  const pictureWires = inputs.filter((i) => i.port === 'pictures');
  const annotated = inputs.find((i) => i.port === 'annotated');
  const regions = regionInstructions(annotated?.variant?.layers);
  const roles = (node.params.roles && typeof node.params.roles === 'object' ? node.params.roles : {}) as Record<string, string>;
  const free = freeInputs(node, wiredInputIds(node.id, edges)).sort((a, b) => portRank(a.id) - portRank(b.id));
  const firstPromptEdge = byPort.find((i) => i.port === 'prompt')?.edge.id;

  const setRole = (srcId: string, role: PictureRole) => setParam(node.id, 'roles', { ...roles, [srcId]: role });
  const move = (edgeId: string, dir: -1 | 1) => {
    const st = usePipelineStore.getState();
    const next = moveInputWire(st.edges, edgeId, dir);
    if (next !== st.edges) usePipelineStore.setState({ edges: next });
  };
  const startFrom = (portId: string, portType: string) => usePipelineStore.getState().startEdge(node.id, portId, portType, 'in');

  return (
    <>
      {inputs.length === 0 && <div className={gs.note}>Nothing wired yet: add a Prompt, pictures, a sketch or a document below — or just write an Instruction.</div>}
      <ul className={gs.inputs} data-gen-inputs id={listId} aria-label={`Inputs of ${node.title}`}>
        {byPort.map((i) => {
          const port = ports.find((p) => p.id === i.port);
          const pics = i.variants.filter((v) => v.image);
          const v = i.variant;
          const empty = plan.emptyInputs.includes(i.edge.id);
          const idx = pictureWires.indexOf(i);
          const samePort = byPort.filter((x) => x.port === i.port);
          const pos = samePort.indexOf(i);
          const text = sourceText(i);
          return (
            <li key={i.edge.id} className={`${gs.input} ${empty ? gs.inputEmpty : ''}`} data-gen-input={i.port} data-source={i.source.id} data-edge={i.edge.id}>
              <div className={gs.inputThumb}>{v?.image ? <img src={v.image} alt="" /> : null}</div>
              <div className={gs.inputBody}>
                <div className={`${gs.inputHead} ${styles.inputHeadRow}`}>
                  <span className={styles.portDot} style={{ background: PORT_COLORS[port?.type ?? ''] ?? '#8a8aa2' }} aria-hidden />
                  <b className={styles.portLabel}>{port?.label ?? i.port}</b> ·
                  <button type="button" className={`${styles.sourceBtn} ${styles.sourceBtnClip}`} data-gen-input-source
                    title={`${i.source.title} — select this card on the canvas`}
                    onClick={() => usePipelineStore.getState().select(i.source.id)}>{i.source.title}</button>
                  {pics.length > 1 ? <span className={gs.count}> · {pics.length} pictures</span> : null}
                  <span className={styles.inputActions}>
                    {port?.multi && samePort.length > 1 && (
                      <>
                        <button type="button" className={styles.iconBtn} disabled={pos === 0} data-gen-input-up
                          aria-label={`Move ${i.source.title} up`} title="Send earlier" onClick={() => move(i.edge.id, -1)}><ArrowUp size={11} /></button>
                        <button type="button" className={styles.iconBtn} disabled={pos === samePort.length - 1} data-gen-input-down
                          aria-label={`Move ${i.source.title} down`} title="Send later" onClick={() => move(i.edge.id, 1)}><ArrowDown size={11} /></button>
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
                {i.port === 'pictures' && (
                  <div className={gs.roleRow} role="radiogroup" aria-label={`Role of ${i.source.title}`}>
                    {PICTURE_ROLES.map((r) => {
                      const on = roleOf(node.params, i.source.id, idx) === r.id;
                      return (
                        <button key={r.id} type="button" role="radio" aria-checked={on} title={r.hint} data-role={r.id}
                          className={`${gs.chip} ${gs.chipSmall} ${on ? gs.chipOn : ''}`} onClick={() => setRole(i.source.id, r.id)}>{r.label}</button>
                      );
                    })}
                  </div>
                )}
                {i.port === 'annotated' && regions.lines.length > 0 && (
                  <ol className={gs.regions} data-gen-regions>
                    {regions.lines.map((l) => <li key={l}>{l}</li>)}
                  </ol>
                )}
                {i.edge.id === firstPromptEdge && <ExactPrompt plan={plan} sentTo={sentTo} />}
              </div>
            </li>
          );
        })}
      </ul>
      {!firstPromptEdge && <ExactPrompt plan={plan} sentTo={sentTo} />}
      {free.length > 0 && (
        <div className={styles.addInput} data-gen-add-input>
          <span>Add input:</span>
          {free.map((p) => (
            <button key={p.id} type="button" className={styles.addInputBtn} data-gen-add-port={p.id}
              title={`Starts a wire from “${p.label}” — click an output on the canvas to connect it`}
              onClick={() => startFrom(p.id, p.type)}>
              <Plus size={10} aria-hidden />
              <span className={styles.portDot} style={{ background: PORT_COLORS[p.type] ?? '#8a8aa2' }} aria-hidden />
              {p.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
};
