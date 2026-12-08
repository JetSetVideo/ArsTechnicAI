// Inspector panel for the Camera Angle node (D6 / U9) — OWNER: W7 lane `camera`.
// Replaces the generic form: orbit (top view) + elevation + numeric fields, 15 preset chips,
// angle list (≤ 8, saved in node.params.angles), scene fields, render options, the prompt
// for the selected angle, and the Generate button with its cost estimate.
import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Play, Square, X } from 'lucide-react';
import { registerNodePanel, type NodePanelProps } from './registry';
import { usePipelineStore } from '@/stores/pipelineStore';
import { activeVariantOf } from '../LayerSystem';
import { requestExpandStop } from '@/lib/expand/client';
import {
  CAMERA_PRESETS, LENS_OPTIONS, MAX_ANGLES, SHOT_SIZE_OPTIONS, applyPreset, circled, clampDistance, clampPitch, clampRoll,
  isOts, moveShot, readShots, removeShot, shotLabel, updateShot, wrapYaw, type CameraShot,
} from '@/lib/camera/shots';
import { buildReanglePrompt } from '@/lib/camera/prompt';
import { MAX_REFS, estimateBreakdown, formatUsd, estimateRunUsd, readConsistency, readSize } from '@/lib/camera/plan';
import { NB3_ASPECT_RATIOS } from '@/lib/nb3/ops';
import { CAMERA_ANGLE_TYPE } from '@/lib/pipeline/nodes/cameraAngle';
import { ElevationControl, OrbitControl } from '../camera/OrbitControl';
import wf from '../WorkshopFlow.module.css';
import styles from '../camera/Camera.module.css';

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

function NumField({ label, value, min, max, step, unit, onChange, id }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; id: string; onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(v)) onChange(v);
    setDraft(null);
  };
  return (
    <div className={styles.numRow}>
      <label htmlFor={id}>{label}</label>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={`${label} slider`}
        onChange={(e) => onChange(Number(e.target.value))} />
      <input id={id} className={styles.num} inputMode="decimal" aria-label={`${label} (${unit})`}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); } }} />
    </div>
  );
}

export const CameraAnglePanel: React.FC<NodePanelProps> = ({ node, apiKey }) => {
  const setParam = usePipelineStore((s) => s.setParam);
  const runNode = usePipelineStore((s) => s.runNode);
  const edges = usePipelineStore((s) => s.edges);
  const nodes = usePipelineStore((s) => s.nodes);
  const p = node.params;
  const shots = useMemo(() => readShots(p.angles), [p.angles]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = shots.find((s) => s.id === selectedId) ?? shots[0] ?? null;
  const selIndex = selected ? shots.indexOf(selected) : -1;

  const inbound = edges.filter((e) => e.to === node.id);
  const sourceEdge = inbound.find((e) => e.toPort === 'image');
  const sourceNode = sourceEdge ? nodes.find((n) => n.id === sourceEdge.from) : undefined;
  const sourcePicture = sourceNode ? activeVariantOf(sourceNode)?.image : undefined;
  const refCount = inbound.filter((e) => e.toPort === 'refs').length;
  const hasCharacter = inbound.some((e) => e.toPort === 'character');

  const consistency = readConsistency(p.consistency);
  const size = readSize(p.size);
  const isRunning = node.status === 'running';
  const usd = estimateRunUsd(shots.length, size, consistency, refCount);

  const write = (next: CameraShot[]) => { if (next !== shots) setParam(node.id, 'angles', next); };
  const change = (id: string, patch: Partial<CameraShot>) => write(updateShot(shots, id, patch));
  const remove = (id: string) => {
    const i = shots.findIndex((s) => s.id === id);
    const next = removeShot(shots, id);
    write(next);
    setSelectedId(next[Math.min(i, next.length - 1)]?.id ?? null);
    setNotice(null);
  };
  const addPreset = (id: string) => {
    const r = applyPreset(shots, id);
    if (r.refused) { setNotice(r.refused); return; }
    setNotice(null);
    write(r.shots);
    setSelectedId(r.shots[r.shots.length - 1]?.id ?? null);
  };

  const chainedFor = (i: number) => (consistency === 'chain' ? Math.min(i, Math.max(0, MAX_REFS - Math.min(refCount, MAX_REFS))) : 0);
  const promptPreview = selected
    ? buildReanglePrompt({
      shot: selected, k: selIndex + 1, chainedRefs: chainedFor(selIndex), subjectRefs: Math.min(refCount, MAX_REFS),
      subject: str(p.subject), otsFrom: str(p.otsFrom), reveal: str(p.reveal), lightLock: p.lightLock !== false,
      character: hasCharacter ? '(the wired character)' : '',
    })
    : '';

  const preview = selected
    ? `rotateY(${Math.max(-70, Math.min(70, -wrapYaw(selected.yaw) * (Math.abs(wrapYaw(selected.yaw)) > 90 ? 0.25 : 0.75)))}deg) rotateX(${selected.pitch * 0.8}deg) rotateZ(${-selected.roll}deg) scale(${Math.max(0.45, Math.min(1.6, 1 / Math.sqrt(selected.distance)))})`
    : 'none';

  const canRun = !!sourcePicture && shots.length > 0 && !isRunning;

  return (
    <div className={styles.panel} data-camera-panel>
      <div className={styles.sourceRow}>
        {sourcePicture
          ? <img className={styles.sourceThumb} src={sourcePicture} alt={`Source: ${sourceNode?.title ?? 'picture'}`} />
          : <div className={styles.sourceEmpty}>Wire a picture into Image</div>}
        <div className={styles.preview} aria-hidden title="Approximate swing of the view (free, instant)">
          <div className={styles.previewCard} style={{ transform: preview, backgroundImage: sourcePicture ? `url("${sourcePicture}")` : undefined }} />
          <span className={styles.previewTag}>{selected ? `${circled(selIndex)} preview${Math.abs(wrapYaw(selected.yaw)) > 90 ? ' · seen from behind' : ''}` : 'preview'}</span>
        </div>
      </div>

      <OrbitControl shots={shots} selectedId={selected?.id ?? null} onSelect={setSelectedId} onChange={change} onRemove={remove} />
      <ElevationControl shot={selected} index={selIndex} onChange={change} />

      <div className={styles.sectionTitle}>Presets <small>click adds an angle · Turnaround replaces</small></div>
      <div className={styles.presets} role="group" aria-label="Camera presets">
        {CAMERA_PRESETS.map((pr) => (
          <button key={pr.id} type="button" className={styles.chip} title={pr.title} data-camera-preset={pr.id}
            disabled={isRunning || (!pr.replaces && shots.length >= MAX_ANGLES)}
            onClick={() => addPreset(pr.id)}>
            {pr.chip}
          </button>
        ))}
      </div>
      {notice && <div className={styles.warn} role="status">{notice}</div>}

      <div className={styles.sectionTitle}>Angles <small data-camera-count>{shots.length}/{MAX_ANGLES}</small></div>
      {shots.length === 0 && <div className={styles.note}>No angle yet — click a preset.</div>}
      <ul className={styles.list} aria-label="Angles to generate">
        {shots.map((s, i) => (
          <li key={s.id} className={`${styles.row} ${s.id === selected?.id ? styles.rowOn : ''}`} data-camera-row={i + 1}>
            <button type="button" className={styles.rowMain} aria-pressed={s.id === selected?.id} onClick={() => setSelectedId(s.id)} title={shotLabel(s, i)}>
              {shotLabel(s, i)}
            </button>
            <button type="button" className={styles.iconBtn} aria-label={`Move angle ${i + 1} up`} disabled={i === 0 || isRunning} onClick={() => write(moveShot(shots, s.id, -1))}><ArrowUp size={12} /></button>
            <button type="button" className={styles.iconBtn} aria-label={`Move angle ${i + 1} down`} disabled={i === shots.length - 1 || isRunning} onClick={() => write(moveShot(shots, s.id, 1))}><ArrowDown size={12} /></button>
            <button type="button" className={styles.iconBtn} aria-label={`Remove angle ${i + 1}`} disabled={isRunning} onClick={() => remove(s.id)}><X size={12} /></button>
          </li>
        ))}
      </ul>

      {selected && (
        <div className={styles.editor} data-camera-editor>
          <div className={styles.sectionTitle}>{circled(selIndex)} {selected.label}</div>
          <div className={wf.field}>
            <label className={wf.fieldLabel} htmlFor={`cam-label-${node.id}`}>Name</label>
            <input id={`cam-label-${node.id}`} className={wf.input} value={selected.label} maxLength={40}
              onChange={(e) => change(selected.id, { label: e.target.value || 'Custom' })} />
          </div>
          <NumField id={`cam-yaw-${node.id}`} label="Yaw" unit="degrees, + right" value={selected.yaw} min={-180} max={180} step={1} onChange={(v) => change(selected.id, { yaw: wrapYaw(v) })} />
          <NumField id={`cam-pitch-${node.id}`} label="Pitch" unit="degrees, + above" value={selected.pitch} min={-90} max={90} step={1} onChange={(v) => change(selected.id, { pitch: clampPitch(v) })} />
          <NumField id={`cam-roll-${node.id}`} label="Dutch" unit="degrees, + clockwise" value={selected.roll} min={-45} max={45} step={1} onChange={(v) => change(selected.id, { roll: clampRoll(v) })} />
          <NumField id={`cam-dist-${node.id}`} label="Distance" unit="× original" value={selected.distance} min={0.25} max={4} step={0.05} onChange={(v) => change(selected.id, { distance: clampDistance(v) })} />
          <div className={styles.grid2}>
            <label className={styles.labelCol}>
              Lens
              <select className={wf.selectInput} value={selected.lens} onChange={(e) => change(selected.id, { lens: e.target.value })}>
                {LENS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label className={styles.labelCol}>
              Shot size
              <select className={wf.selectInput} value={selected.shot} onChange={(e) => change(selected.id, { shot: e.target.value })}>
                {SHOT_SIZE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}

      <div className={styles.sectionTitle}>Scene</div>
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`cam-subject-${node.id}`}>Orbit around</label>
        <input id={`cam-subject-${node.id}`} className={wf.input} value={str(p.subject, 'the main subject')}
          onChange={(e) => setParam(node.id, 'subject', e.target.value)} placeholder="the main subject" />
      </div>
      {shots.some(isOts) && (
        <div className={wf.field}>
          <label className={wf.fieldLabel} htmlFor={`cam-ots-${node.id}`}>Over-the-shoulder of</label>
          <input id={`cam-ots-${node.id}`} className={wf.input} value={str(p.otsFrom, 'a second person facing them')}
            onChange={(e) => setParam(node.id, 'otsFrom', e.target.value)} />
        </div>
      )}
      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`cam-reveal-${node.id}`}>What the new view may reveal</label>
        <textarea id={`cam-reveal-${node.id}`} className={wf.textarea} rows={2} value={str(p.reveal)}
          onChange={(e) => setParam(node.id, 'reveal', e.target.value)}
          placeholder="the back of the jacket is plain grey; a door behind the camera…" />
      </div>

      <div className={styles.sectionTitle}>Render</div>
      <div className={styles.grid2}>
        <label className={styles.labelCol}>
          Consistency
          <select className={wf.selectInput} value={consistency} onChange={(e) => setParam(node.id, 'consistency', e.target.value)}
            title="Chained: each angle also sees the earlier ones (sequential, more consistent). Parallel: each from the original only.">
            <option value="chain">Chained</option>
            <option value="parallel">Parallel</option>
          </select>
        </label>
        <label className={styles.labelCol}>
          Output
          <select className={wf.selectInput} value={size} onChange={(e) => setParam(node.id, 'size', e.target.value)}>
            <option value="1K">1K</option><option value="2K">2K</option><option value="4K">4K</option>
          </select>
        </label>
        <label className={styles.labelCol}>
          Aspect
          <select className={wf.selectInput} value={str(p.aspect, 'same')} onChange={(e) => setParam(node.id, 'aspect', e.target.value)}>
            <option value="same">Same as source</option>
            {NB3_ASPECT_RATIOS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label className={styles.check} style={{ alignSelf: 'end' }}>
          <input type="checkbox" checked={p.lightLock !== false} onChange={(e) => setParam(node.id, 'lightLock', e.target.checked)} />
          Lights fixed in the world
        </label>
      </div>
      <small className={styles.note}>
        {consistency === 'chain'
          ? 'Chained: angle k also receives angles 1…k−1 as labelled reference pictures (slower, keeps people/props consistent).'
          : 'Parallel: every angle is made from the original only, two at a time.'}
        {refCount > 0 ? ` ${refCount} subject reference${refCount === 1 ? '' : 's'} wired.` : ''}
      </small>

      {selected && (
        <details className={styles.promptBox}>
          <summary>Prompt for {circled(selIndex)}</summary>
          <div className={styles.promptText} data-camera-prompt>{promptPreview}</div>
        </details>
      )}

      {node.error && !isRunning && <div className={styles.error} role="alert">{node.error}</div>}
      {!apiKey && <div className={styles.warn}>Add your Google key in Settings → AI Provider to generate.</div>}

      <div className={styles.runBar}>
        {isRunning && typeof node.progress === 'number' && (
          <div className={styles.progress} aria-hidden><span style={{ width: `${Math.round(node.progress * 100)}%` }} /></div>
        )}
        {isRunning ? (
          <button type="button" className={styles.stopBtn} data-camera-stop onClick={() => requestExpandStop(node.id)}
            title="Finish the current angle, keep what is done, then stop">
            <Loader2 size={13} className={wf.spin} />
            {`${Math.round((node.progress ?? 0) * shots.length)}/${shots.length} angles — stop after this one`}
            <Square size={11} />
          </button>
        ) : (
          <button type="button" className={styles.runBtn} data-camera-generate disabled={!canRun || !apiKey}
            onClick={() => void runNode(node.id, apiKey)}
            title={!sourcePicture ? 'Wire a picture into Image first' : 'Each angle is one Nano Banana 3 call (a new version of this node)'}>
            <Play size={13} />
            {shots.length === 0 ? 'Add an angle to generate' : `Generate ${shots.length} angle${shots.length === 1 ? '' : 's'} · ≈ ${formatUsd(usd)}`}
          </button>
        )}
        {shots.length > 0 && (
          <div className={styles.estimate} data-camera-estimate>
            Estimate ≈ <b>{formatUsd(usd)}</b> · {estimateBreakdown(shots.length, size, consistency, refCount)}
          </div>
        )}
      </div>
    </div>
  );
};

registerNodePanel(CAMERA_ANGLE_TYPE, { Panel: CameraAnglePanel, replaceForm: true, ownsRun: true });
