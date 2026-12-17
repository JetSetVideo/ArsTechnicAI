// R14 lane STUDIO-BRIDGE — the workshop's lineup board (CB-07): every Character Bible on the canvas (or `nodeIds`)
// drawn on one baseline, then “Make lineup picture” composes the bibles' own pictures locally (free, no model call)
// and drops it on the canvas as a Lineup Import (+ an optional AI pass: Prompt + Generate 21:9, priced by Run).
import React, { useMemo, useState } from 'react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useUserStore } from '@/stores/userStore';
import { useToastStore } from '@/stores/toastStore';
import { insertStudioBlueprint } from '@/components/workshop/flow/useProjectLifecycle';
import type { Blueprint } from '@/types/blueprint';
import { LineupBoard } from './LineupBoard';
import { aiPassBlueprint, lineupBlueprintNode, lineupMembersOf, makeLineupPicture } from './lineupModel';
import styles from './Lineup.module.css';

export interface CanvasLineupProps { nodeIds?: string[] }

export function CanvasLineup({ nodeIds }: CanvasLineupProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const addToast = useToastStore((s) => s.addToast);
  const [aiPass, setAiPass] = useState(false);
  const [busy, setBusy] = useState(false);

  const only = useMemo(() => (nodeIds?.length ? new Set(nodeIds) : undefined), [nodeIds]);
  const { members, missing } = useMemo(() => lineupMembersOf(nodes, only), [nodes, only]);
  const canMake = members.length >= 2 && !busy;

  const makePicture = async () => {
    if (!canMake) return;
    setBusy(true);
    try {
      const pic = await makeLineupPicture(members, { projectId: useUserStore.getState().currentProject?.id });
      const lineupId = 'lineup-picture';
      const extra = aiPass ? aiPassBlueprint(lineupId, members.map((m) => m.id), members.map((m) => m.name), 420, 0) : { nodes: [], connections: [] };
      const now = Date.now();
      const bp: Blueprint = {
        id: `bp-cast-lineup-${now}`, name: 'Lineup', description: 'Height lineup of the cast.', category: 'image',
        nodes: [lineupBlueprintNode(lineupId, pic, 0, 0), ...extra.nodes],
        // AI pass wires to the bibles on the canvas: added after insert (blueprint wires only join inserted cards).
        connections: extra.connections.filter((c) => !members.some((m) => m.id === c.fromNodeId)),
        parameters: [], version: '1.0.0', createdAt: now, updatedAt: now,
      };
      const inserted = insertStudioBlueprint(bp, 'insert');
      if (aiPass) {
        const gen = usePipelineStore.getState().nodes.find((n) => inserted.includes(n.id) && n.type === 'generate');
        if (gen) {
          const store = usePipelineStore.getState();
          for (const m of members) {
            store.startEdge(m.id, 'character', 'character', 'out');
            store.completeEdge(gen.id, 'characters', 'character', 'in');
          }
        }
      }
      const notFull = pic.notFullBody ?? [];
      addToast({
        type: notFull.length ? 'warning' : 'success', title: 'Lineup picture added', duration: notFull.length ? 8000 : 3500,
        message: `${members.length} characters · measured heights within ${(pic.ratioError * 100).toFixed(1)} %`
          + (notFull.length ? ` · not a full-body picture: ${notFull.join(', ')} — run the Turnaround board for a true lineup` : ''),
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Lineup failed', message: err instanceof Error ? err.message : 'Lineup failed', duration: 5000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.panel} aria-label="Height lineup">
      <LineupBoard members={members} width={300} height={170} />
      {missing.length > 0 && <span className={styles.note}>Not in the lineup: {missing.join(', ')}</span>}
      <div className={styles.row}>
        <button
          type="button"
          className="gn-btn"
          data-size="sm"
          data-lineup-make
          aria-disabled={!canMake}
          title={members.length < 2 ? 'Needs 2 characters with a height and a picture' : 'Compose the lineup from the characters’ own pictures (free, no AI call)'}
          onClick={() => void makePicture()}
        >
          {busy ? 'Making lineup…' : 'Make lineup picture (free)'}
        </button>
        <label className={styles.note}>
          <input type="checkbox" checked={aiPass} onChange={(e) => setAiPass(e.target.checked)} /> Add an AI pass (priced when you Run)
        </label>
      </div>
    </section>
  );
}
