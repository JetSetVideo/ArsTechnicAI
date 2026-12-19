import React, { useCallback, useState } from 'react';
import { usePipelineStore, NODE_H, NODE_GAP, NODE_W } from '@/stores/pipelineStore';
import { newNodeSpot } from '@/lib/pipeline/placement';
import { ImportPicturesHost } from './import/ImportPictures';
import { STAGES } from '@/lib/pipeline/catalog';
import type { PipelineStageId } from '@/types/pipeline';
import { useSettingsStore } from '@/stores';
import { useUserStore } from '@/stores/userStore';
import { useBlueprintStore } from '@/stores/blueprintStore';
import { specToBlueprint, type BlueprintSpec } from '@/lib/pipeline/blueprintBridge';
import { sharedPlate } from '@/lib/pipeline/nodeGroups';
import { useCanvasGestures } from '@/hooks/useCanvasGestures';
import { PipelineNodeCard } from './PipelineNodeCard';
import { NodeInspector } from './NodeInspector';
import { LayerEditorModal } from './LayerEditorModal';
import { FilmEditorDock } from './film/FilmEditorDock';
import { FilmGroupLinks } from './film/links/FilmGroupLinks';
import { useFilmShortcuts } from './flow/useFilmShortcuts';
import { WorkshopOverview } from './WorkshopOverview';
import { WorkflowPicker } from './WorkflowPicker';
import { SelectionBar } from './SelectionBar';
import { groupInfo, groupMembers } from '@/lib/pipeline/groupTree';
import { CanvasToolbar } from './flow/CanvasToolbar';
import { LaneFrames, LaneCycles } from './flow/LaneFrames';
import { GroupPlates } from './flow/GroupPlates';
import { EdgeLayer } from './flow/EdgeLayer';
import { LinkWheelOverlay, laneColorOf } from './flow/LinkWheelOverlay';
import { PendingWireHint } from './flow/PendingWireHint';
import { useProjectLifecycle } from './flow/useProjectLifecycle';
import { useViewGlide } from './flow/useViewGlide';
import { useCanvasSelection } from './flow/useCanvasSelection';
import { useMarquee } from './flow/useMarquee';
import { useWireDrag } from './flow/useWireDrag';
import { useCanvasModel } from './flow/useCanvasModel';
import { canvasKeyHandler, useCanvasDrop, useDoubleClickZoom, useSpaceKey } from './flow/useCanvasInput';
import { useEscapeAll, useMoveToStage } from './flow/useCanvasActions';
import { announce, focusCanvas, focusCard, useCanvasAnnouncer } from './flow/canvasAnnouncer';
import { opensWheelFromKeyboard } from '@/lib/pipeline/wireGesture';
import { selectionMessage } from '@/lib/pipeline/selectionAnnounce';
import { displayTitle } from '@/lib/pipeline/nodeDisplay';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { useKeyModels } from '@/lib/ai/keyModels';
import styles from './WorkshopFlow.module.css';
import wireStyles from './flow/WireGesture.module.css';

/** In-canvas panels: they scroll themselves and never zoom with the canvas. */
const CANVAS_OVERLAYS = '[data-canvas-overlay]';

/**
 * The workshop: toolbar, the canvas (lanes, plates, wires, cards, overlays) and the docked
 * inspector. Behaviour lives in ./flow/* hooks (split by responsibility); this file wires them.
 */
export const WorkshopFlow: React.FC = () => {
  // One selector per rendered field (never the whole store).
  const nodes = usePipelineStore((s) => s.nodes);
  const isLoadingProject = usePipelineStore((s) => s.isLoadingProject);
  const loadedProjectId = usePipelineStore((s) => s.currentProjectId);
  const edges = usePipelineStore((s) => s.edges);
  const viewport = usePipelineStore((s) => s.viewport);
  const selectedId = usePipelineStore((s) => s.selectedId);
  const pendingEdge = usePipelineStore((s) => s.pendingEdge);
  usePipelineStore((s) => s.collapsedStages); // groups() reads it
  const openStages = usePipelineStore((s) => s.openStages);
  const draggingId = usePipelineStore((s) => s.draggingId);
  const dragInsertIndex = usePipelineStore((s) => s.dragInsertIndex);
  const dragOverStage = usePipelineStore((s) => s.dragOverStage);
  const { setViewport, select, groups, toggleGroupCollapsed, closeStage } = usePipelineStore.getState();
  const settings = useSettingsStore((s) => s.settings);
  const currentProject = useUserStore((s) => s.currentProject);
  const apiKey = settings.aiProvider.apiKeys?.GOOGLE_IMAGEN || settings.aiProvider.apiKey || '';
  // R16 H2: free ListModels probe (cached per key hash) + makes `newGenerateModel()` read this key.
  useKeyModels(apiKey);
  // R17 LOOK (L10): lanes, group plates and the link wheel's slices are neutral — a colour means a data family, a stage
  // is only a name (R16 K9). A colour the user picked for a stage in Settings ▸ Appearance is still honoured.
  const stageColor = useCallback(
    (stage: PipelineStageId) => laneColorOf(stage, settings.appearance?.stageLaneColors),
    [settings.appearance?.stageLaneColors],
  );

  const loaded = !isLoadingProject && loadedProjectId === currentProject.id;
  useProjectLifecycle(currentProject, isLoadingProject, loadedProjectId, nodes);

  const canvasRef = React.useRef<HTMLDivElement>(null);
  const fitAfterOpen = React.useRef(false);
  const [showWorkflowPicker, setShowWorkflowPicker] = useState(false);
  const [clusterResizing, setClusterResizing] = useState(false);
  const { spaceRef, overCanvasRef } = useSpaceKey();

  const toScene = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - viewport.x) / viewport.zoom, y: (clientY - rect.top - viewport.y) / viewport.zoom };
  }, [viewport]);

  const view = useViewGlide({
    canvasRef, nodes, setViewport, reduceMotion: settings.appearance?.reduceMotion, loaded, projectId: currentProject.id,
  });
  const wire = useWireDrag({ canvasRef, toScene, nodes, pendingEdge });
  const [marqueeOn, setMarqueeOn] = useState(false);
  const sel = useCanvasSelection({ canvasRef, nodes, selectedId, viewport, selecting: marqueeOn, focusElements: view.focusElements });
  const marquee = useMarquee({
    canvasRef, spaceRef, toScene, setViewport, pickedRef: sel.pickedRef, setPicked: sel.setPicked,
    onEmptyPress: wire.pressEmptyCanvas,
    onMarqueeStart: (additive) => {
      sel.setSelectedClusterId(null);
      sel.setSelectedLane(null);
      if (!additive) sel.setPicked([]);
      select(null);
    },
    onWireMove: wire.trackWire,
    wirePending: !!pendingEdge,
  });
  if (marqueeOn !== marquee.selecting) setMarqueeOn(marquee.selecting);

  useEscapeAll(() => {
    wire.dropWire();
    sel.setSelectedClusterId(null);
    sel.setSelectedLane(null);
    sel.setPicked([]);
    marquee.cancel();
  });
  const moveToStage = useMoveToStage(sel.pickedOrSelected, () => sel.setPicked([]));

  // Pinch / ⌘-wheel zoom, two-finger pan, Safari and touch pinch — native, non-passive listeners.
  useCanvasGestures(canvasRef, {
    getViewport: () => usePipelineStore.getState().viewport,
    setViewport,
    // While a wire is pending its preview end only follows pointermove, so the canvas holds still (U11).
    enabled: () => !usePipelineStore.getState().pendingEdge,
    overlaySelector: CANVAS_OVERLAYS,
    onPinchStart: marquee.cancel,
  });

  // Add node menu: a free card beside the selected node (or mid-view), never into a stage lane,
  // never under the inspector; the view glides to it if it still lands off-screen.
  // R12 W3: with a wire pending (or held by the link wheel) the card lands at the wire's end, linked.
  const { addOnPendingWire } = wire;
  const addNodeHere = useCallback((type: string) => {
    const typeTitle = PIPELINE_NODE_DEFS[type]?.title ?? type;
    const linked = addOnPendingWire(type);
    if (linked.status === 'linked') {
      view.revealNode(linked.id);
      // R12 fix A3/A9: focus lands on the new card and the canvas says what happened.
      focusCard(canvasRef.current, linked.id);
      announce(`Added ${typeTitle} card, linked to the wire`);
      return;
    }
    const store = usePipelineStore.getState();
    const root = canvasRef.current;
    const cards = root ? [...root.querySelectorAll<HTMLElement>('[data-node][data-node-id]')] : [];
    const taken = cards.map((el) => view.sceneBoundsOf([el])).filter((box): box is NonNullable<typeof box> => !!box);
    const anchorEl = store.selectedId ? cards.find((el) => el.dataset.nodeId === store.selectedId) : undefined;
    const anchor = anchorEl ? view.sceneBoundsOf([anchorEl]) : null;
    const at = newNodeSpot({ taken, size: { w: NODE_W, h: NODE_H }, view: view.visibleSceneBox(true), anchor });
    const node = store.addNode(type, { at });
    if (!node) return;
    view.revealNode(node.id);
    focusCard(canvasRef.current, node.id);
    announce(`Added ${typeTitle} card`);
  }, [view, addOnPendingWire]);

  const handleDrop = useCanvasDrop(toScene);
  const dbl = useDoubleClickZoom(canvasRef, settings.appearance?.doubleClickMs, view.focusElements);
  const fitWhole = () => { view.fitView(); view.setViewFitted(true); };
  const panZoomKey = canvasKeyHandler(setViewport, view.zoomFromCentre, fitWhole);
  // R12 fix A1: with a wire pending, Enter / Space / Shift+F10 / the menu key on the canvas = "click empty space".
  const onCanvasKey = (event: React.KeyboardEvent) => {
    if (event.target === event.currentTarget && opensWheelFromKeyboard(event) && wire.openWheelFromKeyboard()) {
      event.preventDefault();
      return;
    }
    panZoomKey(event);
  };

  // R12 fix A5: selection changes are announced (inspector + Run target follow the selection).
  const selectedNode = sel.selectedNode;
  const pickedCount = sel.picked.length;
  const selectionSentence = selectionMessage(
    selectedNode ? { title: displayTitle(selectedNode), typeTitle: PIPELINE_NODE_DEFS[selectedNode.type]?.title ?? selectedNode.type } : null,
    pickedCount,
  );
  React.useEffect(() => {
    if (selectionSentence) announce(selectionSentence);
  }, [selectionSentence]);
  const liveMessage = useCanvasAnnouncer((s) => s.message);
  const liveSerial = useCanvasAnnouncer((s) => s.serial);

  // R12 fix A4: the canvas box never scrolls (focus moving to a card below the fold used to scroll it and shift the
  // whole layout); keyboard focus entering a card reveals it by panning the view instead.
  const lastPointerAt = React.useRef(0);
  React.useEffect(() => {
    const root = canvasRef.current;
    if (!root) return;
    const unscroll = () => { if (root.scrollTop !== 0 || root.scrollLeft !== 0) { root.scrollTop = 0; root.scrollLeft = 0; } };
    const notePointer = () => { lastPointerAt.current = performance.now(); };
    const reveal = (event: FocusEvent) => {
      unscroll();
      if (performance.now() - lastPointerAt.current < 400) return;
      const card = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-node][data-node-id]');
      if (card?.dataset.nodeId) view.revealNode(card.dataset.nodeId);
    };
    root.addEventListener('scroll', unscroll);
    root.addEventListener('pointerdown', notePointer, true);
    root.addEventListener('focusin', reveal);
    return () => {
      root.removeEventListener('scroll', unscroll);
      root.removeEventListener('pointerdown', notePointer, true);
      root.removeEventListener('focusin', reveal);
    };
  }, [view]);

  React.useEffect(() => {
    if (!fitAfterOpen.current || nodes.length === 0) return;
    fitAfterOpen.current = false;
    fitWhole();
  }, [nodes]); // eslint-disable-line react-hooks/exhaustive-deps

  const laneGroups = groups();
  const model = useCanvasModel(nodes, edges, laneGroups, dragOverStage, dragInsertIndex);
  const { selectionMode, pickedOrSelected } = sel;

  useFilmShortcuts({ sel, wire });

  return (
    <div className={styles.wrap}>
      <CanvasToolbar
        apiKey={apiKey}
        nodeCount={nodes.length}
        selectedIds={sel.pickedOrSelected}
        zoom={viewport.zoom}
        undoShortcut={settings.shortcuts?.undo ?? 'mod+z'}
        viewFitted={view.viewFitted}
        deleteLabel={sel.deleteTarget?.label ?? null}
        canCenter={!!selectionMode || !!selectedId}
        laneStages={laneGroups.map((g) => g.stage)}
        stageColor={stageColor}
        onWorkflows={() => setShowWorkflowPicker(true)}
        onAddNode={addNodeHere}
        onZoom={view.zoomFromCentre}
        onFitToggle={() => {
          if (view.viewFitted) { setViewport({ x: 60, y: 40, zoom: 0.85 }); view.setViewFitted(false); } else fitWhole();
        }}
        onDelete={sel.deleteSelection}
        onCenter={sel.centerSelection}
      />

      {/* Canvas and the inspector docked beside it: the canvas area never includes the inspector. */}
      <div className={styles.body} data-inspector={sel.selectedNode ? 'open' : 'closed'}>
        <div
          ref={canvasRef}
          className={`${styles.canvas} ${marquee.isPanning ? styles.panning : ''} ${marquee.selecting ? styles.selecting : ''} ${pendingEdge ? styles.connecting : ''}`}
          tabIndex={0}
          role="region"
          aria-roledescription="canvas"
          aria-label="Workshop canvas. Arrow keys pan, plus and minus zoom, 0 fits the pipeline."
          onPointerEnter={() => { overCanvasRef.current = true; }}
          onPointerLeave={() => { overCanvasRef.current = false; }}
          onKeyDown={onCanvasKey}
          onPointerDownCapture={dbl.onPointerDownCapture}
          onPointerUpCapture={dbl.onPointerUpCapture}
          onPointerDown={marquee.onPointerDown}
          onPointerMove={marquee.onPointerMove}
          onPointerUp={marquee.onPointerUp}
          onPointerCancel={marquee.cancel}
          onContextMenu={wire.onContextMenu}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
          onDrop={(e) => void handleDrop(e)}
        >
          <WorkshopOverview nodes={nodes} viewport={viewport} setViewport={setViewport} canvasRef={canvasRef} />
          <div
            className={styles.grid}
            style={{ backgroundPosition: `${viewport.x}px ${viewport.y}px`, backgroundSize: `${28 * viewport.zoom}px ${28 * viewport.zoom}px` }}
          />

          <div
            className={styles.scene}
            data-cluster-resize={clusterResizing ? '' : undefined}
            style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}
          >
            <LaneFrames
              laneGroups={laneGroups}
              laneHeights={model.laneHeights}
              collapsedWiring={model.collapsedWiring}
              nodes={nodes}
              zoom={viewport.zoom}
              apiKey={apiKey}
              dragOverStage={dragOverStage}
              selectedLane={sel.selectedLane}
              openStages={openStages}
              stageColor={stageColor}
              onSelectLane={(lane) => sel.selectOnly({ lane })}
              onToggle={toggleGroupCollapsed}
              onDismiss={closeStage}
            />
            <GroupPlates
              clusters={model.clusters}
              nodes={nodes}
              zoom={viewport.zoom}
              selectedClusterId={sel.selectedClusterId}
              stageColor={stageColor}
              onSelect={(cluster) => sel.selectOnly({ cluster })}
              onResizing={setClusterResizing}
              toolsHidden={marquee.selecting || !!draggingId}
              tools={{
                onSelectMembers: (id) => { sel.setSelectedClusterId(null); sel.setPicked(groupMembers(usePipelineStore.getState().nodes, id).map((node) => node.id)); },
                onSelectParent: (id) => sel.selectOnly({ cluster: id }),
                onUngroup: sel.ungroupSelection,
                onDelete: sel.deleteTarget ? sel.deleteSelection : undefined,
                onClear: sel.clearSelection,
              }}
            />
            <EdgeLayer
              nodes={nodes}
              clusters={model.clusters}
              collapsedNodeIds={model.collapsedNodeIds}
              collapsedWiring={model.collapsedWiring}
              laneHeights={model.laneHeights}
              pendingWire={wire.drawnWire}
            />
            <FilmGroupLinks nodes={nodes} />
            <LaneCycles laneGroups={laneGroups} laneHeights={model.laneHeights} collapsedWiring={model.collapsedWiring} />

            {marquee.marquee && (
              <div className={styles.marquee} style={{ left: marquee.marquee.x, top: marquee.marquee.y, width: marquee.marquee.w, height: marquee.marquee.h }} />
            )}

            {nodes
              .filter((n) => !model.collapsedNodeIds.has(n.id) && !model.foldedClusterIds.has(n.id))
              .map((node) => {
                const push = node.inLane !== false
                  && node.id !== draggingId
                  && dragOverStage === node.stage
                  && dragInsertIndex != null
                  && node.slot >= dragInsertIndex
                  && !model.collapsedNodeIds.has(node.id);
                return (
                  <PipelineNodeCard
                    key={node.id}
                    node={node}
                    zoom={viewport.zoom}
                    apiKey={apiKey}
                    shiftY={push ? NODE_H + NODE_GAP : 0}
                    marked={sel.picked.includes(node.id)}
                    wire={wire.wireHint}
                    panKeyRef={spaceRef}
                    onWireMove={wire.trackWire}
                    onLinkMenu={wire.openLinkMenu}
                    pickedRef={sel.pickedRef}
                    onPickedChange={sel.setPicked}
                  />
                );
              })}
          </div>

          {wire.linkWheel && (
            <LinkWheelOverlay
              canvasRef={canvasRef}
              wheel={wire.linkWheel}
              size={settings.appearance?.groupWheelSize ?? 280}
              colorOf={stageColor}
              onClose={wire.closeLinkWheel}
              onDeleteWire={() => { wire.dropWire(); focusCanvas(canvasRef.current); }}
              onSpawned={(id) => { view.revealNode(id); focusCard(canvasRef.current, id); }}
            />
          )}
          <PendingWireHint canvasRef={canvasRef} wire={wire.drawnWire} viewport={viewport} />
          {/* A trailing no-break space toggles so the same sentence twice is read twice. */}
          <div className={wireStyles.srOnly} role="status" aria-live="polite" data-canvas-live>{liveMessage}{liveSerial % 2 ? '\u00a0' : ''}</div>

          {/* Groups carry their tools in their own header (GroupPlates → GroupToolbar), not here. */}
          {sel.barAnchor && !marquee.selecting && !draggingId && (selectionMode === 'nodes' || selectionMode === 'lane') && (
            <SelectionBar
              anchor={sel.barAnchor}
              mode={selectionMode}
              count={selectionMode === 'nodes' ? pickedOrSelected.length : 0}
              groupTitle={selectionMode === 'lane' && sel.selectedLane ? STAGES[sel.selectedLane].title : undefined}
              inSharedGroup={selectionMode === 'nodes' && !!sharedPlate(nodes, pickedOrSelected)}
              onGroup={selectionMode === 'nodes' ? sel.groupSelection : undefined}
              onRemoveFromGroup={() => { usePipelineStore.getState().removeFromGroup(pickedOrSelected); }}
              onMoveToStage={moveToStage}
              onDelete={sel.deleteTarget ? sel.deleteSelection : undefined}
              onClear={sel.clearSelection}
              sharedGroupTitle={(() => {
                if (selectionMode !== 'nodes') return undefined;
                const shared = sharedPlate(nodes, pickedOrSelected);
                // Only a strict part of a group becomes a subgroup; picking all of it wraps it instead.
                return shared && groupMembers(nodes, shared).length > pickedOrSelected.length ? groupInfo(nodes, shared)?.title : undefined;
              })()}
            />
          )}

          {nodes.length === 0 && (
            <div className={styles.empty}>
              <h3>Workshop — Creation Pipeline</h3>
              <p>
                Fastest film: add an Import card (press N, type &ldquo;import&rdquo;), bring in your pictures, then
                press <strong>▶ Make a film</strong> on the card and Play. Or build a full pipeline left to right:
                moodboard → script → storyboard → visuals → motion → Film → delivery.
              </p>
              <button className={styles.emptyCta} onPointerDown={(e) => e.stopPropagation()} onClick={() => setShowWorkflowPicker(true)}>
                ✨ Choose a starting workflow
              </button>
            </div>
          )}

          {showWorkflowPicker && (
            <WorkflowPicker
              projectId={currentProject.id}
              projectName={currentProject.name}
              nodeCount={nodes.length}
              onClose={() => setShowWorkflowPicker(false)}
              onFullPipeline={(mode) => {
                fitAfterOpen.current = true;
                if (mode === 'replace') usePipelineStore.getState().clearAll();
                usePipelineStore.getState().seedStarterFlow({ beside: mode === 'insert' });
                setShowWorkflowPicker(false);
              }}
              onApply={(spec: BlueprintSpec, mode) => {
                if (mode === 'replace') fitAfterOpen.current = true;
                usePipelineStore.getState().applyBlueprint(specToBlueprint(spec), mode, view.viewFocus());
                setShowWorkflowPicker(false);
              }}
              onApplySaved={(id, mode) => {
                const blueprint = useBlueprintStore.getState().blueprints.find((item) => item.id === id);
                if (!blueprint) return;
                if (mode === 'replace') fitAfterOpen.current = true;
                usePipelineStore.getState().applyBlueprint(blueprint, mode, view.viewFocus());
                setShowWorkflowPicker(false);
              }}
              onLoadedSnapshot={() => {
                fitAfterOpen.current = true;
                setShowWorkflowPicker(false);
              }}
            />
          )}

          {/* Pictures / folder chooser for import nodes (hidden inputs + selection grid) */}
          <ImportPicturesHost />

          {/* Photoshop-style layer editor */}
          <LayerEditorModal />

          {/* Film editor — docked at the canvas bottom while open */}
          <FilmEditorDock />
        </div>

        {/* Inspector — docked beside the canvas (bottom sheet on phones) */}
        {sel.selectedNode && <NodeInspector node={sel.selectedNode} apiKey={apiKey} />}
      </div>
    </div>
  );
};
