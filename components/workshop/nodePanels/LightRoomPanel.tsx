// Inspector panel for the Light Room node (U8 / D5) — OWNER: W7 lane `lightroom`; R14 lane CONSUMERS (lighting matrix).
// Thumb of the wired picture with the rig drawn on it, rigs, lights list + selected-light fields,
// existing light, gaffer notes, the lighting matrix (light presets × ages × looks of a wired Character, CB-10),
// render options, the prompt that will be sent, and Relight (= the node run; a matrix above the user's limit asks once).
// R14 FIX (BRK-13): only the confirm's own button spends, and only on a deliberate press (never the 2nd click of the
// double-click that opened it); BRK-10: the limit is the project's (lowest Generate "Ask before spending more than").
import React, { useMemo, useRef, useState } from 'react';
import type { PipelineNode } from '@/types/pipeline';
import type { RunInput } from '@/lib/pipeline/runners';
import { bibleOf } from '@/lib/bible';
import {
  LIGHT_CHARACTER_PORT, LIGHT_PRESETS, approveLightMatrix, lightMatrixPlan, presetPhrase, type LightMatrixPlan,
} from '@/lib/pipeline/runners/lightRoom';
import { Lamp, Maximize2, Play, Loader2, Copy, Square } from 'lucide-react';
import { requestExpandStop } from '@/lib/expand/client';
import { registerNodePanel, type NodePanelProps } from './registry';
import { usePipelineStore } from '@/stores/pipelineStore';
import { LIGHT_TYPES, LIGHT_TYPE_LABEL, MAX_LIGHTS, canAdd, readLights, type LightType } from '@/lib/lightroom/lights';
import { RIGS, rigById, rigLights } from '@/lib/lightroom/rigs';
import { buildRelightPrompt } from '@/lib/lightroom/prompt';
import { estimateRelightUsd } from '@/lib/lightroom/estimate';
import { lightRoomSettings } from '@/lib/lightroom/run';
import { formatUsd } from '@/lib/usage/pricing';
import { isDeliberateConfirm, projectLimit } from '@/lib/pipeline/runQuote';
import { useLightRoom, useWiredPicture } from '../lightroom/useLightRoom';
import { useRigActions } from '../lightroom/useRigActions';
import { LightOverlay } from '../lightroom/LightOverlay';
import { LightList } from '../lightroom/LightList';
import { LightProps } from '../lightroom/LightProps';
import { LightStage } from '../lightroom/LightStage';
import wf from '../WorkshopFlow.module.css';
import s from '../lightroom/LightRoom.module.css';
import ep from './EditNodePanels.module.css';
const matrixKey = (plan: LightMatrixPlan) => `${plan.formula}|${plan.cells.map((c) => c.label).join(',')}`;
const toggled = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const numList = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((x) => Number.isFinite(x)) : []);

/** The wires the matrix plan reads (Character + Light reference), built from single store selections. */
function useMatrixInputs(nodeId: string): { inputs: RunInput[]; character?: PipelineNode } {
  const charEdge = usePipelineStore((st) => st.edges.find((e) => e.to === nodeId && e.toPort === LIGHT_CHARACTER_PORT));
  const character = usePipelineStore((st) => (charEdge ? st.nodes.find((n) => n.id === charEdge.from) : undefined));
  const refEdge = usePipelineStore((st) => st.edges.find((e) => e.to === nodeId && e.toPort === 'reference'));
  const refNode = usePipelineStore((st) => (refEdge ? st.nodes.find((n) => n.id === refEdge.from) : undefined));
  return useMemo(() => {
    const inputs: RunInput[] = [];
    if (refEdge && refNode) inputs.push({ edge: refEdge, port: 'reference', type: refEdge.type, source: refNode, variants: [] });
    if (charEdge && character) inputs.push({ edge: charEdge, port: LIGHT_CHARACTER_PORT, type: charEdge.type, source: character, variants: [] });
    return { inputs, character };
  }, [charEdge, character, refEdge, refNode]);
}

interface MatrixProps { node: PipelineNode; plan: LightMatrixPlan; character?: PipelineNode; set: (key: string, value: unknown) => void }

/** CB-10: light presets × ages × looks of the wired Character, with the formula and price shown before any spend. */
const LightMatrix: React.FC<MatrixProps> = ({ node, plan, character, set }) => {
  const presets = strList(node.params.lightPresets);
  const looks = strList(node.params.matrixLooks);
  const ages = numList(node.params.matrixAges);
  const bible = character ? bibleOf(character) : undefined;
  const ageOptions = bible ? [...new Set([bible.ageYears, ...bible.ageStages.map((a) => a.years)].filter((a): a is number => typeof a === 'number'))] : [];
  const name = plan.character?.name ?? bible?.name ?? '';
  return (
    <fieldset data-light-matrix data-runs={plan.runs} data-usd={plan.usd.toFixed(4)}
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend className={s.sectionHead} style={{ width: '100%' }}><span>Lighting matrix</span></legend>
      <div role="group" aria-label="Light set-ups" data-light-matrix-axis="presets" className={ep.matrixGrid}>
        {LIGHT_PRESETS.map((p) => (
          <label key={p.id} className={ep.matrixCheck} title={presetPhrase(p)}>
            <input type="checkbox" checked={presets.includes(p.id)} data-light-preset={p.id}
              aria-label={`Light set-up ${p.label}: ${presetPhrase(p)}`} onChange={() => set('lightPresets', toggled(presets, p.id))} />
            {p.label}
          </label>
        ))}
      </div>
      {bible ? (
        <>
          {ageOptions.length > 0 && (
            <div role="group" aria-label={`Ages of ${name}`} data-light-matrix-axis="ages" className={ep.matrixRow}>
              {ageOptions.map((a) => (
                <label key={a} className={ep.matrixCheck}>
                  <input type="checkbox" checked={ages.includes(a)} data-light-age={a} aria-label={`Age ${a} — ${name}`}
                    onChange={() => set('matrixAges', toggled(ages, a))} />
                  {`Age ${a}`}
                </label>
              ))}
            </div>
          )}
          {bible.looks.length > 0 && (
            <div role="group" aria-label={`Looks of ${name}`} data-light-matrix-axis="looks" className={ep.matrixRow}>
              {bible.looks.map((l) => (
                <label key={l.id} className={ep.matrixCheck}>
                  <input type="checkbox" checked={looks.includes(l.id)} data-light-look={l.id} aria-label={`Look ${l.name || l.id} — ${name}`}
                    onChange={() => set('matrixLooks', toggled(looks, l.id))} />
                  {`Look ${l.name || l.id}`}
                </label>
              ))}
            </div>
          )}
          <p className={s.muted}>{`${name}: ${plan.refs} reference picture${plan.refs === 1 ? '' : 's'} ride on every relight; identity kept.`}</p>
        </>
      ) : (
        <p className={s.muted}>Wire a Character to add its ages and looks to the matrix.</p>
      )}
      {plan.active && (
        <p className={s.muted} data-light-matrix-formula aria-live="polite">{`${plan.formula} · ≈ ${formatUsd(plan.usd)}`}</p>
      )}
    </fieldset>
  );
};

export const LightRoomPanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const runNode = usePipelineStore((st) => st.runNode);
  const { lights, existing, commit, set } = useLightRoom(node);
  const picture = useWiredPicture(node.id, 'image');
  const reference = useWiredPicture(node.id, 'reference');
  const { inputs: matrixInputs, character } = useMatrixInputs(node.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stageOpen, setStageOpen] = useState(false);
  const limit = usePipelineStore((st) => projectLimit(st.nodes));
  /** The quoted matrix waiting for its confirm + when it appeared (a press before it is armed is ignored). */
  const [confirmAsk, setConfirmAsk] = useState<{ key: string; at: number } | null>(null);
  const relightRef = useRef<HTMLButtonElement>(null);
  const selected = lights.find((l) => l.id === selectedId) ?? null;
  const actions = useRigActions(lights, commit, selected?.id ?? null, setSelectedId);
  const settings = lightRoomSettings(node.params);
  const running = node.status === 'running';
  const onCount = lights.filter((l) => l.on).length;

  const prompt = useMemo(() => buildRelightPrompt({
    lights, existing: settings.existing, notes: settings.notes, guide: settings.guide, reference: !!reference,
  }), [lights, settings.existing, settings.notes, settings.guide, reference]);
  const matrix = useMemo(() => lightMatrixPlan(node.params, matrixInputs, !!picture), [node.params, matrixInputs, picture]);
  const usd = matrix.active ? matrix.usd
    : estimateRelightUsd({ size: settings.size, thinking: settings.thinking, versions: settings.versions, guide: settings.guide, reference: !!reference });
  const blocked = matrix.active ? matrix.blockers[0] ?? null : !picture ? 'Wire a picture into Image' : !prompt.ok ? prompt.error : null;
  const confirming = matrix.active && confirmAsk?.key === matrixKey(matrix);
  const savedRigs = node.variants.filter((v) => Array.isArray(v.meta?.lights));
  const relightLabel = matrix.active ? `Relight ${matrix.runs} · ≈ ${formatUsd(usd)}` : `Relight · ≈ ${formatUsd(usd)}`;

  const closeConfirm = () => { setConfirmAsk(null); setTimeout(() => relightRef.current?.focus(), 0); };

  /** The matrix approval is what lets the runner spend (spend guard). */
  const spend = () => {
    if (matrix.active) approveLightMatrix(node.id, matrix);
    setConfirmAsk(null);
    void runNode(node.id, apiKey);
  };

  /** Relight: a matrix above the limit asks once and never spends from here — only the confirm's own button does. */
  const relight = () => {
    if (confirming) return;
    if (matrix.active && matrix.usd > limit) { setConfirmAsk({ key: matrixKey(matrix), at: Date.now() }); return; }
    spend();
  };

  const applyRig = (id: string) => {
    const rig = rigById(id);
    if (!rig) return;
    const next = rigLights(rig);
    commit(next);
    if (rig.existing) set('existing', rig.existing);
    setSelectedId(next[0]?.id ?? null);
  };

  return (
    <div className={s.panel} data-light-room-panel data-matrix-active={matrix.active ? '1' : '0'} onKeyDown={(ev) => { actions.onKey(ev); }}>
      <div className={s.thumb} data-light-thumb>
        {picture ? (
          <div className={s.thumbPicWrap}>
            <div className={s.thumbPic}>
              <img src={picture.src} alt={`${picture.title} — picture to relight`} draggable={false} />
              <LightOverlay lights={lights} selectedId={selected?.id ?? null} onSelect={setSelectedId} onCommit={commit} interactive onWheelEdit={actions.wheel} />
            </div>
          </div>
        ) : (
          <div className={s.empty}>Wire a picture into Image</div>
        )}
        <button type="button" className={s.openStage} onClick={() => setStageOpen(true)} data-open-stage>
          <Maximize2 size={11} /> Open stage
        </button>
      </div>

      <div className={s.sectionHead}>
        <span>Lights ({lights.length}/{MAX_LIGHTS})</span>
        <span className={s.headTools}>
          <select aria-label="Apply a rig" className={s.miniSelect} value="" onChange={(e) => { if (e.target.value) applyRig(e.target.value); }}>
            <option value="">Rig…</option>
            {RIGS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <select aria-label="Add a light at the centre" className={s.miniSelect} value="" disabled={!canAdd(lights)}
            title={canAdd(lights) ? 'Add a light at the centre' : `A rig holds max ${MAX_LIGHTS} lights`}
            onChange={(e) => { if (e.target.value) actions.add(e.target.value as LightType); }}>
            <option value="">+ Light</option>
            {LIGHT_TYPES.map((t) => <option key={t} value={t}>{LIGHT_TYPE_LABEL[t]}</option>)}
          </select>
        </span>
      </div>
      {lights.length === 0 ? (
        <p className={s.muted}><Lamp size={11} /> No lights yet — pick a rig, add a light, or open the stage and drag one onto the picture.</p>
      ) : (
        <LightList lights={lights} selectedId={selected?.id ?? null} onSelect={setSelectedId} onToggle={actions.toggle} onDuplicate={actions.duplicate} onRemove={actions.remove} />
      )}
      {selected && (
        <LightProps light={selected} index={lights.indexOf(selected)} onChange={(p) => actions.update(selected.id, p)} onType={(t) => actions.setType(selected.id, t)} />
      )}
      {savedRigs.length > 0 && (
        <div className={wf.field}>
          <label className={wf.fieldLabel} htmlFor={`${node.id}-loadrig`}>Load the rig of a version</label>
          <select id={`${node.id}-loadrig`} className={wf.selectInput} value="" onChange={(e) => {
            const v = savedRigs.find((x) => x.id === e.target.value);
            if (v) { const r = readLights(v.meta?.lights); commit(r); setSelectedId(r[0]?.id ?? null); }
          }}>
            <option value="">Choose a version…</option>
            {savedRigs.map((v) => <option key={v.id} value={v.id}>{`v${v.version ?? '?'} · ${v.label}`}</option>)}
          </select>
        </div>
      )}

      <div className={s.sectionHead}><span>Scene</span></div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`${node.id}-existing`}>Existing light</label>
        <select id={`${node.id}-existing`} className={wf.selectInput} value={existing} onChange={(e) => set('existing', e.target.value)}>
          <option value="keep">Keep it, add mine</option>
          <option value="reduce">Dim it (−1 stop)</option>
          <option value="kill">Lights out — only mine</option>
        </select>
      </div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`${node.id}-notes`}>Notes for the gaffer</label>
        <textarea id={`${node.id}-notes`} className={wf.textarea} rows={3} value={settings.notes}
          placeholder="haze in the air, wet street reflections, keep the neon sign as is…" onChange={(e) => set('notes', e.target.value)} />
      </div>

      <LightMatrix node={node} plan={matrix} character={character} set={set} />

      <div className={s.sectionHead}><span>Render</span></div>
      <div className={s.renderRow}>
        <label>Output
          <select className={s.miniSelect} value={settings.size} onChange={(e) => set('size', e.target.value)}>
            {['1K', '2K', '4K'].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label>Thinking
          <select className={s.miniSelect} value={settings.thinking} onChange={(e) => set('thinking', e.target.value)}>
            <option value="medium">Medium</option><option value="high">High</option>
          </select>
        </label>
        <label>Versions
          <select className={s.miniSelect} value={settings.versions} onChange={(e) => set('variantCount', Number(e.target.value))}>
            {[1, 2, 3, 4].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
      <label className={s.check}>
        <input type="checkbox" checked={settings.guide} onChange={(e) => set('guide', e.target.checked)} />
        Send the light plan as a guide picture
      </label>
      {reference && <p className={s.muted}>Light reference wired: {reference.title} (sent after the light plan).</p>}

      <details className={s.promptBox}>
        <summary>Prompt sent to Banana 3</summary>
        {prompt.ok ? (
          <>
            <pre data-relight-prompt>{prompt.prompt}</pre>
            <button type="button" className={s.iconBtn} aria-label="Copy the prompt" onClick={() => { void navigator.clipboard?.writeText(prompt.prompt); }}>
              <Copy size={12} />
            </button>
          </>
        ) : <p className={s.muted}>{prompt.error}</p>}
      </details>

      {node.status === 'error' && node.error && <div className={s.error} role="status">{node.error}</div>}
      {running ? (
        <button type="button" className={`${wf.tbtn} ${s.relight}`} data-relight-stop
          title="Finish the current version, keep it, then stop" onClick={() => requestExpandStop(node.id)}>
          <Loader2 size={13} className={wf.spin} />
          {`Relighting${typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '…'} — stop after this version`}
          <Square size={11} />
        </button>
      ) : (
        <>
          {confirming && (
            <div role="group" aria-label="Confirm the lighting matrix" data-light-matrix-confirm className={ep.matrixConfirm}
              onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeConfirm(); } }}>
              {`${matrix.formula} · ≈ ${formatUsd(matrix.usd)} on your Google key — above your ${formatUsd(limit)} limit. Nothing is sent until you confirm.`}
              <span className={ep.matrixConfirmRow}>
                <button type="button" className={`${wf.tbtn} ${wf.runBtn}`} data-light-matrix-go
                  onClick={(ev) => { if (confirmAsk && isDeliberateConfirm(confirmAsk.at, Date.now(), ev.detail)) spend(); }}>
                  {`Confirm · Relight ${matrix.runs}`}
                </button>
                <button type="button" className={wf.tbtn} data-light-matrix-cancel autoFocus onClick={closeConfirm}>Cancel</button>
              </span>
            </div>
          )}
          <button ref={relightRef} type="button" className={`${wf.tbtn} ${wf.runBtn} ${s.relight}`} data-relight
            aria-disabled={confirming} disabled={!!blocked}
            title={blocked ?? (matrix.active
              ? `${matrix.runs} Banana 3 call${matrix.runs === 1 ? '' : 's'} · ${matrix.formula}`
              : `${settings.versions} Banana 3 call${settings.versions > 1 ? 's' : ''} · ${onCount} light${onCount === 1 ? '' : 's'}`)}
            onClick={relight}>
            <Play size={13} />
            {blocked ?? relightLabel}
          </button>
        </>
      )}

      {stageOpen && (
        <LightStage src={picture?.src ?? null} lights={lights} existing={existing} selectedId={selected?.id ?? null}
          onSelect={setSelectedId} onCommit={commit} onClose={() => setStageOpen(false)} />
      )}
    </div>
  );
};

registerNodePanel('light-room', { Panel: LightRoomPanel, replaceForm: true, ownsRun: true });
