// Inspector panel for the Light Room node (U8 / D5) — OWNER: W7 lane `lightroom`.
// Thumb of the wired picture with the rig drawn on it, rigs, lights list + selected-light fields,
// existing light, gaffer notes, render options, the prompt that will be sent, and Relight (= the node run).
import React, { useMemo, useState } from 'react';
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
import { useLightRoom, useWiredPicture } from '../lightroom/useLightRoom';
import { useRigActions } from '../lightroom/useRigActions';
import { LightOverlay } from '../lightroom/LightOverlay';
import { LightList } from '../lightroom/LightList';
import { LightProps } from '../lightroom/LightProps';
import { LightStage } from '../lightroom/LightStage';
import wf from '../WorkshopFlow.module.css';
import s from '../lightroom/LightRoom.module.css';

export const LightRoomPanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const runNode = usePipelineStore((st) => st.runNode);
  const { lights, existing, commit, set } = useLightRoom(node);
  const picture = useWiredPicture(node.id, 'image');
  const reference = useWiredPicture(node.id, 'reference');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stageOpen, setStageOpen] = useState(false);
  const selected = lights.find((l) => l.id === selectedId) ?? null;
  const actions = useRigActions(lights, commit, selected?.id ?? null, setSelectedId);
  const settings = lightRoomSettings(node.params);
  const running = node.status === 'running';
  const onCount = lights.filter((l) => l.on).length;

  const prompt = useMemo(() => buildRelightPrompt({
    lights, existing: settings.existing, notes: settings.notes, guide: settings.guide, reference: !!reference,
  }), [lights, settings.existing, settings.notes, settings.guide, reference]);
  const usd = estimateRelightUsd({ size: settings.size, thinking: settings.thinking, versions: settings.versions, guide: settings.guide, reference: !!reference });
  const blocked = !picture ? 'Wire a picture into Image' : !prompt.ok ? prompt.error : null;
  const savedRigs = node.variants.filter((v) => Array.isArray(v.meta?.lights));

  const applyRig = (id: string) => {
    const rig = rigById(id);
    if (!rig) return;
    const next = rigLights(rig);
    commit(next);
    if (rig.existing) set('existing', rig.existing);
    setSelectedId(next[0]?.id ?? null);
  };

  return (
    <div className={s.panel} data-light-room-panel onKeyDown={(e) => { actions.onKey(e); }}>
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
        <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${s.relight}`} data-relight
          disabled={!!blocked}
          title={blocked ?? `${settings.versions} Banana 3 call${settings.versions > 1 ? 's' : ''} · ${onCount} light${onCount === 1 ? '' : 's'}`}
          onClick={() => void runNode(node.id, apiKey)}>
          <Play size={13} />
          {blocked ?? `Relight · ≈ ${formatUsd(usd)}`}
        </button>
      )}

      {stageOpen && (
        <LightStage src={picture?.src ?? null} lights={lights} existing={existing} selectedId={selected?.id ?? null}
          onSelect={setSelectedId} onCommit={commit} onClose={() => setStageOpen(false)} />
      )}
    </div>
  );
};

registerNodePanel('light-room', { Panel: LightRoomPanel, replaceForm: true, ownsRun: true });
