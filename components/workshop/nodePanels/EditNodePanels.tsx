// W9 "Edit pictures" family panels — OWNER: W9 lane `nodes`.
//
// - Time & weather, Character & expression, Restyle and Color Grade use the NB3 node panel
//   (fields from the node def, cost from the same plan the runner executes, own Run button).
// - Light Room gets a "Quick setup" (Retouch Lighting) above the rig: with no light switched on and a
//   setup picked, Relight sends Retouch's prompt (lib/pipeline/runners/lightRoom.ts); with a light on, the rig.
import React, { useId } from 'react';
import { Loader2, Play } from 'lucide-react';
import { LIGHTING } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { readLights } from '@/lib/lightroom/lights';
import { lightRoomSettings } from '@/lib/lightroom/run';
import { buildQuickSetupPrompt, lightRoomUsesQuickSetup } from '@/lib/lightroom/prompt';
import { estimateRelightUsd } from '@/lib/lightroom/estimate';
import { EDIT_NODE_TYPES } from '@/lib/nb3/editModes';
import { formatUsd } from '@/lib/usage/pricing';
import wf from '../WorkshopFlow.module.css';
import nb3 from '../Nb3Panel.module.css';
import s from './EditNodePanels.module.css';
import { Nb3NodePanel, PictureUseChip } from './Nb3NodePanels';
import { LightRoomPanel } from './LightRoomPanel';
import { CameraAnglePanel } from './CameraAnglePanel';
import { pictureUse, pictureUseText } from '@/lib/pipeline/generatePlan';
import { PICTURE_EDIT_FAMILY } from '@/lib/pipeline/nodes/editNodes';
import type { PipelineNode } from '@/types/pipeline';
import gen from './GeneratePanel.module.css';
import { registerCardNote, registerNodePanel, type NodePanelProps } from './registry';

export const LightRoomQuickPanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const id = useId();
  const setParam = usePipelineStore((st) => st.setParam);
  const runNode = usePipelineStore((st) => st.runNode);
  const edges = usePipelineStore((st) => st.edges);
  const setup = typeof node.params.setup === 'string' ? node.params.setup : '';
  const lights = readLights(node.params.lights);
  // R14 FIX: a picked lighting matrix runs first — the quick setup (and its hint/price) does not apply.
  const matrixOn = Array.isArray(node.params.lightPresets) && node.params.lightPresets.length > 0;
  const quick = !matrixOn && lightRoomUsesQuickSetup(lights, setup);
  const hasPicture = edges.some((e) => e.to === node.id && e.toPort === 'image');
  const hasReference = edges.some((e) => e.to === node.id && e.toPort === 'reference');
  const settings = lightRoomSettings(node.params);
  const built = buildQuickSetupPrompt({ setup, notes: settings.notes, reference: hasReference });
  const usd = estimateRelightUsd({ size: settings.size, thinking: settings.thinking, versions: settings.versions, guide: false, reference: hasReference });
  const running = node.status === 'running';
  const blocked = !hasPicture ? 'Wire a picture into Image' : !apiKey ? 'Add your Google API key in Settings first' : null;

  return (
    <div className={quick ? s.quickOn : undefined} data-light-quick={quick ? 'on' : 'off'}>
      <PictureUseChip nodeId={node.id} />
      <div className={s.quick}>
        <div className={wf.field}>
          <label className={wf.fieldLabel} htmlFor={id}>Quick setup</label>
          <select id={id} className={wf.selectInput} value={setup} data-light-setup
            onChange={(e) => setParam(node.id, 'setup', e.target.value)}>
            <option value="">None — place lights</option>
            {LIGHTING.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <small className={nb3.note}>
            {quick ? 'No light placed: Relight uses this setup and your notes.'
              : setup ? 'A light is on, so the rig wins over the quick setup.' : `${LIGHTING.length} classic setups — used while no light is placed.`}
          </small>
        </div>
        {quick && built.ok && (
          <>
            <details className={nb3.note} data-edit-prompt>
              <summary>Prompt sent to Banana 3</summary>
              <p className={s.prompt}>{built.prompt}</p>
            </details>
            <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${wf.inspectorRun}`} data-quick-relight
              disabled={running || !!blocked} title={blocked ?? `${settings.versions} Banana 3 call${settings.versions > 1 ? 's' : ''}`}
              onClick={() => void runNode(node.id, apiKey)}>
              {running ? <Loader2 size={13} className={wf.spin} /> : <Play size={13} />}
              {running ? 'Relighting…' : blocked ?? `Relight · ${setup} · ≈ ${formatUsd(usd)}`}
            </button>
          </>
        )}
      </div>
      <LightRoomPanel node={node} apiKey={apiKey} />
    </div>
  );
};

for (const type of [...EDIT_NODE_TYPES, 'color-grade']) registerNodePanel(type, { Panel: Nb3NodePanel, replaceForm: true, ownsRun: true });
registerNodePanel('light-room', { Panel: LightRoomQuickPanel, replaceForm: true, ownsRun: true });

// W10 (lane generate): Camera Angle gets the same "uses 1 of N" line above its own panel.
const CameraAngleWithUse: React.FC<NodePanelProps> = (props) => (
  <><PictureUseChip nodeId={props.node.id} /><CameraAnglePanel {...props} /></>
);
registerNodePanel('camera-angle', { Panel: CameraAngleWithUse, replaceForm: true, ownsRun: true });

/** Card line for the 12 Edit nodes: "Uses 1 of 4 pictures" (amber) / "Runs once per picture · 4 runs". */
export const EditCardNote: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const text = usePipelineStore((st) => {
    const use = pictureUse(node.id, st.nodes, st.edges, 'image');
    return use ? pictureUseText(use) : '';
  });
  if (!text) return null;
  return <div className={`${gen.cardNote} ${text.startsWith('Uses') ? gen.cardNoteWarn : ''}`} data-card-note="picture-use">{text}</div>;
};
for (const type of PICTURE_EDIT_FAMILY) registerCardNote(type, EditCardNote);
