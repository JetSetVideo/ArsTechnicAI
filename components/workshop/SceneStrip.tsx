import React, { useEffect, useRef, useState } from 'react';
import {
  Film, ChevronLeft, ChevronRight, X, ChevronDown, ChevronUp, Clapperboard, Plus,
} from 'lucide-react';
import { usePipelineStore } from '@/stores/pipelineStore';
import { TRANSITIONS } from '@/lib/pipeline/catalog';
import styles from './WorkshopFlow.module.css';

/**
 * The film strip: ordered picture/media frames of the final cut.
 * Add from "+ Add scene" or a node's Info tab ("Add to film"), then
 * drag frames left/right (or use Earlier/Later) to mock up the montage.
 * Graph output→input wiring stays on the canvas; this band is the order.
 */
export const SceneStrip: React.FC = () => {
  const scenes = usePipelineStore((s) => s.scenes);
  const stripOpen = usePipelineStore((s) => s.stripOpen);
  const nodes = usePipelineStore((s) => s.nodes);
  const {
    toggleStrip, removeScene, moveScene, reorderScene, updateScene, select, addSceneFromNode,
  } = usePipelineStore.getState();
  const [showAdd, setShowAdd] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; edge: 'before' | 'after' } | null>(null);
  const addRef = useRef<HTMLDivElement>(null);

  const totalSeconds = scenes.reduce((acc, s) => acc + (s.duration || 0), 0);

  const resolveImage = (nodeId: string, variantId: string): string | undefined => {
    const node = nodes.find((n) => n.id === nodeId);
    const variant = node?.variants.find((v) => v.id === variantId) ?? node?.variants[0];
    return variant?.image;
  };

  // Nodes with a pictured result — the only valid "+ Add scene" candidates
  const candidateNodes = nodes.filter((n) => {
    const v = n.variants.find((vv) => vv.id === n.activeVariantId) ?? n.variants[0];
    return !!v?.image;
  });

  useEffect(() => {
    if (!showAdd) return;
    const onClick = (e: MouseEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) setShowAdd(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [showAdd]);

  const clearDrag = () => {
    setDragId(null);
    setDropTarget(null);
  };

  const applyDrop = (overId: string, edge: 'before' | 'after') => {
    if (!dragId || dragId === overId) {
      clearDrag();
      return;
    }
    const overIndex = scenes.findIndex((sc) => sc.id === overId);
    if (overIndex < 0) {
      clearDrag();
      return;
    }
    let toIndex = edge === 'before' ? overIndex : overIndex + 1;
    const fromIndex = scenes.findIndex((sc) => sc.id === dragId);
    if (fromIndex < 0) {
      clearDrag();
      return;
    }
    // After splice-removal, indices after `from` shift left by one.
    if (fromIndex < toIndex) toIndex -= 1;
    reorderScene(dragId, toIndex);
    clearDrag();
  };

  return (
    <div data-film-strip data-canvas-overlay className={`${styles.sceneStrip} ${stripOpen ? '' : styles.sceneStripClosed}`}>
      <div className={styles.sceneStripHeaderRow}>
        <button className={styles.sceneStripHeader} onClick={toggleStrip}>
          <Film size={13} />
          <b>Film order</b>
          <span className={styles.sceneStripMeta}>
            {scenes.length} scene{scenes.length === 1 ? '' : 's'} · {totalSeconds.toFixed(1)}s
          </span>
          {stripOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>
        {stripOpen && (
          <div ref={addRef} className={styles.sceneAddWrap}>
            <button
              className={styles.sceneAddBtn}
              onClick={() => setShowAdd((v) => !v)}
              title="Add a scene from a node's current result"
            >
              <Plus size={12} /> Add scene
            </button>
            {showAdd && (
              <div className={styles.sceneAddMenu}>
                {candidateNodes.length === 0 ? (
                  <div className={styles.sceneAddEmpty}>
                    No generated pictures yet — run a node first, then add its result here.
                  </div>
                ) : (
                  candidateNodes.map((n) => {
                    const v = n.variants.find((vv) => vv.id === n.activeVariantId) ?? n.variants[0];
                    return (
                      <button
                        key={n.id}
                        className={styles.sceneAddItem}
                        onClick={() => { addSceneFromNode(n.id); setShowAdd(false); }}
                      >
                        {v?.image && <img src={v.image} alt="" />}
                        <span>{n.title} · v{v?.version ?? 1}</span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {stripOpen && (
        <div className={styles.sceneStripBody}>
          {scenes.length === 0 && (
            <div className={styles.sceneStripEmpty}>
              <Clapperboard size={14} />
              Drag picture/media frames into a film band: click <b>+ Add scene</b>, or use a node&apos;s <b>Info</b> tab
              (“Add to film”). Canvas wires (output→input) still connect nodes; this strip sets the montage order.
            </div>
          )}
          {scenes.map((scene, i) => {
            const img = resolveImage(scene.nodeId, scene.variantId);
            const isDragging = dragId === scene.id;
            const dropEdge = dropTarget?.id === scene.id ? dropTarget.edge : null;
            return (
              <div
                key={scene.id}
                className={[
                  styles.sceneCard,
                  isDragging ? styles.sceneCardDragging : '',
                  dropEdge === 'before' ? styles.sceneCardDropBefore : '',
                  dropEdge === 'after' ? styles.sceneCardDropAfter : '',
                ].filter(Boolean).join(' ')}
                draggable
                onDragStart={(e) => {
                  // Keep Earlier/Later/Remove, duration, and transition usable —
                  // HTML5 drag would otherwise steal the gesture from nested controls.
                  if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) {
                    e.preventDefault();
                    return;
                  }
                  setDragId(scene.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', scene.id);
                }}
                onDragEnd={clearDrag}
                onDragOver={(e) => {
                  if (!dragId || dragId === scene.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  const edge = e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                  setDropTarget({ id: scene.id, edge });
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropTarget((cur) => (cur?.id === scene.id ? null : cur));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const edge = dropTarget?.id === scene.id
                    ? dropTarget.edge
                    : (e.clientX < (e.currentTarget as HTMLElement).getBoundingClientRect().left
                        + (e.currentTarget as HTMLElement).getBoundingClientRect().width / 2
                      ? 'before'
                      : 'after');
                  applyDrop(scene.id, edge);
                }}
              >
                <div className={styles.sceneIndex}>{i + 1}</div>
                <div
                  className={styles.sceneThumb}
                  onClick={() => select(scene.nodeId)}
                  title={`${scene.label} — click to select its node · drag to reorder`}
                >
                  {img ? <img src={img} alt={scene.label} draggable={false} /> : <Film size={14} />}
                </div>
                <div className={styles.sceneControls}>
                  <span className={styles.sceneLabel}>{scene.label}</span>
                  <div className={styles.sceneRow}>
                    <input
                      type="number"
                      className={styles.sceneDuration}
                      min={0.2}
                      step={0.1}
                      value={scene.duration}
                      title="Seconds on screen"
                      draggable={false}
                      onDragStart={(e) => e.stopPropagation()}
                      onChange={(e) => updateScene(scene.id, { duration: Number(e.target.value) })}
                    />
                    <span className={styles.sceneUnit}>s</span>
                    <select
                      className={styles.sceneTransition}
                      value={scene.transition}
                      title="Transition to next scene"
                      draggable={false}
                      onDragStart={(e) => e.stopPropagation()}
                      onChange={(e) => updateScene(scene.id, { transition: e.target.value })}
                    >
                      {TRANSITIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                </div>
                <div className={styles.sceneActions}>
                  <button type="button" className={styles.layerIconBtn} title="Earlier" disabled={i === 0}
                    onClick={() => moveScene(scene.id, -1)}>
                    <ChevronLeft size={12} />
                  </button>
                  <button type="button" className={styles.layerIconBtn} title="Later" disabled={i === scenes.length - 1}
                    onClick={() => moveScene(scene.id, 1)}>
                    <ChevronRight size={12} />
                  </button>
                  <button type="button" className={styles.layerIconBtn} title="Remove from film"
                    onClick={() => removeScene(scene.id)}>
                    <X size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
