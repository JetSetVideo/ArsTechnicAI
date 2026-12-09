import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftToLine, ArrowRightFromLine, X } from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useCustomWorkflowStore } from '@/stores/customWorkflowStore';
import { borderPortCandidates, portKey, type WorkflowPort } from '@/lib/pipeline/customWorkflow';
import { groupMembers } from '@/lib/pipeline/groupTree';
import css from './SaveWorkflowDialog.module.css';

/**
 * W10 — "Save as workflow" for a selected group: name it, choose which border ports the workflow exposes, and
 * whether per-shot values (prompt text, pictures) are kept. Saved to disk through /api/workflows.
 */
export const SaveWorkflowDialog: React.FC<{ groupId: string; title: string; onClose: () => void }> = ({ groupId, title, onClose }) => {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const candidates = useMemo(() => borderPortCandidates(nodes, edges, groupId), [nodes, edges, groupId]);
  const cardCount = useMemo(() => groupMembers(nodes, groupId).length, [nodes, groupId]);
  const [name, setName] = useState(/^Group \d+$/.test(title) ? '' : title);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(candidates.filter((p) => p.crossing).map(portKey)));
  const [showOpen, setShowOpen] = useState(false);
  const [keepValues, setKeepValues] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const crossing = candidates.filter((p) => p.crossing);
  const open = candidates.filter((p) => !p.crossing);
  const toggle = (p: WorkflowPort) => setPicked((prev) => {
    const next = new Set(prev);
    const key = portKey(p);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const save = async () => {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true);
    const exposed = candidates.filter((p) => picked.has(portKey(p)));
    const saved = await useCustomWorkflowStore.getState().saveGroup({ groupId, name: clean, exposed, keepValues });
    setBusy(false);
    if (saved) onClose();
  };

  const row = (p: WorkflowPort) => (
    <label key={portKey(p)} className={css.port} data-port-option={portKey(p)}>
      <input type="checkbox" checked={picked.has(portKey(p))} onChange={() => toggle(p)} />
      {p.side === 'in' ? <ArrowRightFromLine size={13} aria-hidden /> : <ArrowLeftToLine size={13} aria-hidden style={{ transform: 'scaleX(-1)' }} />}
      <span className={css.portText}>
        <strong>{p.side === 'in' ? 'Takes' : 'Sends'} {p.label}</strong>
        <span>{p.nodeTitle}</span>
      </span>
    </label>
  );

  return createPortal(
    <div className={css.backdrop} data-canvas-overlay onPointerDown={onClose}>
      <div
        className={css.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-workflow-title"
        data-save-workflow={groupId}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
      >
        <header className={css.head}>
          <h2 id="save-workflow-title">Save as workflow</h2>
          <button type="button" className={css.close} aria-label="Close" onClick={onClose}><X size={16} /></button>
        </header>
        <p className={css.lead}>
          The {cardCount} card{cardCount === 1 ? '' : 's'} of this group, their wires, sub-groups and layout. You will find it
          under <b>My workflows</b> in Add node, the Workflows picker and the wire wheel, in every project.
        </p>
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className={css.field}>
            <span>Name</span>
            <input ref={inputRef} value={name} maxLength={80} placeholder="e.g. Restore + relight" onChange={(e) => setName(e.target.value)} aria-label="Workflow name" />
          </label>

          <fieldset className={css.ports}>
            <legend>Ports on the border</legend>
            <p className={css.hint}>
              Ticked ports are how the workflow plugs into the rest of a canvas: drop a wire on empty canvas and it is
              offered in the wheel, already wired.
            </p>
            {crossing.length === 0 && <p className={css.hint}>No wire crosses this group’s border yet.</p>}
            {crossing.map(row)}
            {open.length > 0 && (
              <button type="button" className={css.more} aria-expanded={showOpen} onClick={() => setShowOpen((v) => !v)}>
                {showOpen ? 'Hide' : 'Show'} {open.length} open port{open.length === 1 ? '' : 's'} inside
              </button>
            )}
            {showOpen && open.map(row)}
          </fieldset>

          <label className={css.keep}>
            <input type="checkbox" checked={keepValues} onChange={(e) => setKeepValues(e.target.checked)} />
            <span>
              <strong>Keep values</strong>
              <span>
                {keepValues
                  ? 'Prompt text and picked pictures are saved too.'
                  : 'Off: it starts empty — prompt text, pictures, sketches and notes are left out; settings (model, shape, modes, instructions) stay.'}
              </span>
            </span>
          </label>

          <footer className={css.foot}>
            <button type="button" className={css.ghost} onClick={onClose}>Cancel</button>
            <button type="submit" className={css.primary} disabled={!name.trim() || busy}>{busy ? 'Saving…' : 'Save workflow'}</button>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
};
