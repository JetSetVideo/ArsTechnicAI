// W9 "Edit pictures" family panels — OWNER: W9 lane `nodes`.
//
// - Time & weather, Character & expression, Restyle and Color Grade use the NB3 node panel
//   (fields from the node def, cost from the same plan the runner executes, own Run button).
// - Light Room gets a "Quick setup" (Retouch Lighting) above the rig: with no light switched on and a
//   setup picked, Relight sends Retouch's prompt (lib/pipeline/runners/lightRoom.ts); with a light on, the rig.
import React, { useId } from 'react';
import { LIGHTING } from '@/lib/pipeline/catalog';
import { usePipelineStore } from '@/stores/pipelineStore';
import { readLights } from '@/lib/lightroom/lights';
import { lightRoomSettings } from '@/lib/lightroom/run';
import { buildQuickSetupPrompt, lightRoomUsesQuickSetup } from '@/lib/lightroom/prompt';
import { EDIT_NODE_TYPES } from '@/lib/nb3/editModes';
import wf from '../WorkshopFlow.module.css';
import nb3 from '../Nb3Panel.module.css';
import s from './EditNodePanels.module.css';
import { Nb3NodePanel, PictureUseChip } from './Nb3NodePanels';
import { LightRoomPanel } from './LightRoomPanel';
import { CameraAnglePanel } from './CameraAnglePanel';
import { pictureUse, pictureUseText } from '@/lib/pipeline/generatePlan';
import type { PipelineNode } from '@/types/pipeline';
import gen from './GeneratePanel.module.css';
import { registerNodePanel, type NodePanelProps } from './registry';
import { RunThisCardButton } from '../flow/RunTargetButton';
import { AlertTriangle } from 'lucide-react';
import { lightMatrixBlocker } from '@/lib/pipeline/runners/lightRoom';
import rp from '../flow/RunPipeline.module.css';

/**
 * R19 FIX Q9 (ADV-12): why Light Room cannot run yet, in the words its own panel uses — null when it can (or when the
 * Run this card button already says it: quick setup on). Pure.
 */
export function lightRoomRunOff(ctx: { matrixBlocker?: string; matrixOn: boolean; quick: boolean; hasPicture: boolean; lightsOn: number }): string | null {
  if (ctx.matrixOn) return ctx.matrixBlocker ?? null;
  if (ctx.quick) return null;
  if (!ctx.hasPicture) return 'Wire a picture into Image';
  if (ctx.lightsOn === 0) return 'Add at least one light, or pick a quick setup';
  return null;
}

/**
 * R19 FIX Q9 (ADV-12): the disabled “Run this card” with its reason, like the other 11 tools (aria-disabled, focusable,
 * nothing is sent). A press brings the fix into view (the Quick setup list) when the fix is there.
 */
function RunThisCardOff({ nodeId, reason, onFix }: { nodeId: string; reason: string; onFix?: () => void }) {
  const sub = reason.charAt(0).toLowerCase() + reason.slice(1);
  return (
    <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${wf.inspectorRun} ${s.runOff}`} aria-disabled="true"
      data-run-this-card={nodeId} data-run-this-card-state="blocked" data-light-run-off
      title={`${reason} — nothing is sent`} aria-label={`Run this card · ${sub} — nothing is sent`}
      onClick={(e) => { e.stopPropagation(); onFix?.(); }}>
      <AlertTriangle size={14} aria-hidden />
      <span className={rp.labels}>
        <span className={rp.labelMain}>Run this card</span>
        <span className={rp.labelSub}>{sub}</span>
      </span>
    </button>
  );
}

export const LightRoomQuickPanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const id = useId();
  const setParam = usePipelineStore((st) => st.setParam);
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
  const blocked = !hasPicture ? 'Wire a picture into Image' : !apiKey ? 'Add your Google API key in Settings first' : null;
  const nodes = usePipelineStore((st) => st.nodes);
  const runOff = lightRoomRunOff({
    matrixOn, quick, hasPicture, lightsOn: lights.filter((l) => l.on).length,
    matrixBlocker: matrixOn ? lightMatrixBlocker(node, nodes, edges) : undefined,
  });
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));

  return (
    <div className={[quick ? s.quickOn : '', runOff && !running ? s.runOffShown : ''].filter(Boolean).join(' ') || undefined} data-light-quick={quick ? 'on' : 'off'}>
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
            {/* R19 SPEND (P1 — one spender): Relight with the quick setup = Run this card (toolbar quote + confirm). */}
            <span data-quick-relight title={blocked ?? `Relight · ${setup} · ${settings.versions} Banana 3 call${settings.versions > 1 ? 's' : ''}`}>
              <RunThisCardButton nodeId={node.id} apiKey={apiKey} />
            </span>
          </>
        )}
      </div>
      <LightRoomPanel node={node} apiKey={apiKey} />
      {runOff && !running && (
        <RunThisCardOff nodeId={node.id} reason={runOff}
          onFix={hasPicture && !matrixOn ? () => { const el = document.getElementById(id); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); } : undefined} />
      )}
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
// R19 FACE (P4): the facts subtitle of the sentence face (SentenceFace.tsx `EditSentenceSubtitle`) now says "Uses 1 of 4
// pictures" / "4 pictures in → 4 pictures" under the title — the separate card note would say it twice. `EditCardNote`
// stays exported for any caller that still wants the one-liner.
