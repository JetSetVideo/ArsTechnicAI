// W10 — custom workflows, client side: list / save / rename / delete through /api/workflows, and insert into the
// workshop in FREE space (lib/pipeline/customWorkflow.ts → store.applyBlueprint keeps groups, layout, nesting).
import { create } from 'zustand';
import {
  canvasObstacles,
  freeInsertCenter,
  insertBounds,
  insertedIdMap,
  makeWorkflow,
  nextShotNumber,
  wirePortFor,
  withShotNumber,
  workflowBlueprint,
  type CustomWorkflow,
  type CustomWorkflowSummary,
  type WorkflowPort,
} from '@/lib/pipeline/customWorkflow';
import { nodePosition, usePipelineStore } from '@/stores/pipelineStore';
import { useToastStore } from '@/stores/toastStore';
import { promptVersionFromParams } from '@/lib/pipeline/promptVars';
import { CHARACTER_TYPE, characterVersion } from '@/lib/pipeline/characterRefs';
import { patchGroup } from '@/lib/pipeline/groupTree';

export interface InsertWire {
  nodeId: string;
  portId: string;
  /** Side of the port the wire was dragged FROM. */
  side: 'in' | 'out';
  type: string;
}

export interface InsertResult {
  ids: string[];
  warnings: string[];
  wired: boolean;
  /** W10 fix: the shot number this copy's name templates got (null = no counter). */
  shot: number | null;
}

interface CustomWorkflowState {
  workflows: CustomWorkflowSummary[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  load: (force?: boolean) => Promise<CustomWorkflowSummary[]>;
  /** Saves the group `groupId` of the live canvas. */
  saveGroup: (args: { groupId: string; name: string; exposed: WorkflowPort[]; keepValues: boolean; clearPromptText?: boolean; countNames?: boolean }) => Promise<CustomWorkflowSummary | null>;
  rename: (id: string, name: string) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  /** Inserts a saved workflow in free space near `near` (scene px; default the view centre). */
  insert: (id: string, opts?: { near?: { x: number; y: number }; wire?: InsertWire }) => Promise<InsertResult | null>;
}

const full = new Map<string, CustomWorkflow>();

async function readJson<T>(res: Response): Promise<T & { error?: string }> {
  try { return (await res.json()) as T & { error?: string }; } catch { return {} as T & { error?: string }; }
}

function warn(title: string, message: string) {
  useToastStore.getState().addToast({ type: 'warning', title, message, duration: 5000 });
}

/** Visible canvas in scene px (falls back to 1280×800 when the canvas is not mounted, e.g. tests). */
function viewRect() {
  const { viewport } = usePipelineStore.getState();
  const zoom = viewport.zoom || 1;
  const el = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('[aria-roledescription="canvas"]') : null;
  const r = el?.getBoundingClientRect();
  const w = r?.width || 1280; const h = r?.height || 800;
  return { x: -viewport.x / zoom, y: -viewport.y / zoom, w: w / zoom, h: h / zoom, viewW: w, viewH: h };
}

export const useCustomWorkflowStore = create<CustomWorkflowState>()((set, get) => ({
  workflows: [],
  loaded: false,
  loading: false,
  error: null,

  load: async (force) => {
    if (get().loading || (get().loaded && !force)) return get().workflows;
    set({ loading: true });
    try {
      const res = await fetch('/api/workflows');
      const data = await readJson<{ workflows?: CustomWorkflowSummary[] }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not list your workflows.');
      set({ workflows: data.workflows ?? [], loaded: true, loading: false, error: null });
      return data.workflows ?? [];
    } catch (error) {
      set({ loading: false, loaded: true, error: (error as Error).message });
      return get().workflows;
    }
  },

  saveGroup: async ({ groupId, name, exposed, keepValues, clearPromptText, countNames }) => {
    const { nodes, edges } = usePipelineStore.getState();
    const wf = makeWorkflow({ nodes, edges, groupId, name, exposed, keepValues, clearPromptText, countNames, positionOf: nodePosition });
    if (wf.blueprint.nodes.length === 0) { warn('Nothing to save', 'This group has no cards.'); return null; }
    const res = await fetch('/api/workflows', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workflow: wf }),
    });
    const data = await readJson<{ workflow?: CustomWorkflow; summary?: CustomWorkflowSummary }>(res);
    if (!res.ok || !data.workflow || !data.summary) { warn('Workflow not saved', data.error || 'The workflows folder could not be written.'); return null; }
    full.set(data.workflow.id, data.workflow);
    set({ workflows: [data.summary, ...get().workflows.filter((w) => w.id !== data.summary!.id)] });
    useToastStore.getState().addToast({
      type: 'success', title: `Saved “${data.summary.name}”`,
      message: 'Find it under My workflows in Add node, the Workflows picker and the wire wheel.', duration: 4000,
    });
    return data.summary;
  },

  rename: async (id, name) => {
    const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
    });
    const data = await readJson<{ workflow?: CustomWorkflow; summary?: CustomWorkflowSummary }>(res);
    if (!res.ok || !data.summary) { warn('Not renamed', data.error || 'The workflow could not be renamed.'); return false; }
    if (data.workflow) full.set(id, data.workflow);
    set({ workflows: get().workflows.map((w) => (w.id === id ? data.summary! : w)) });
    return true;
  },

  remove: async (id) => {
    const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) {
      const data = await readJson<object>(res);
      warn('Not deleted', data.error || 'The workflow could not be deleted.');
      return false;
    }
    full.delete(id);
    set({ workflows: get().workflows.filter((w) => w.id !== id) });
    return true;
  },

  insert: async (id, opts) => {
    let wf = full.get(id);
    if (!wf) {
      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`);
      const data = await readJson<{ workflow?: CustomWorkflow }>(res);
      if (!res.ok || !data.workflow) { warn('Workflow missing', data.error || 'That workflow could not be read.'); return null; }
      wf = data.workflow;
      full.set(id, wf);
    }
    const store = usePipelineStore.getState();
    // W10 fix: name templates count up per copy (`shot03` on the canvas → this copy writes `shot04`).
    const saved = workflowBlueprint(wf);
    const shot = nextShotNumber(saved, store.nodes);
    const bp = shot === null ? saved : withShotNumber(saved, shot);
    const view = viewRect();
    const center = opts?.near ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const focus = freeInsertCenter({
      bounds: insertBounds(bp),
      obstacles: canvasObstacles(store.nodes, nodePosition),
      center,
      view: { x: view.x, y: view.y, w: view.w, h: view.h },
    });
    const before = new Set(store.nodes.map((n) => n.id));
    const warnings = store.applyBlueprint(bp, 'insert', { ...focus, viewW: view.viewW, viewH: view.viewH });
    const after = usePipelineStore.getState().nodes;
    const ids = after.filter((n) => !before.has(n.id)).map((n) => n.id);
    afterInsert(ids, shot);
    let wired = false;
    const wire = opts?.wire;
    if (wire) {
      const port = wirePortFor(wf, wire.type, wire.side);
      const target = port ? insertedIdMap(bp, before, after).get(port.nodeId) : undefined;
      if (port && target) {
        const s = usePipelineStore.getState();
        s.startEdge(wire.nodeId, wire.portId, wire.type, wire.side);
        wired = s.completeEdge(target, port.portId, port.type, port.side);
      }
    }
    return { ids, warnings, wired, shot };
  },
}));

/**
 * After an insert: Prompts whose wording was kept and Characters get their working version (a blueprint copies
 * params, never versions — Generate would refuse "wired but empty"); with a shot counter, the copy's root plate
 * title starts with the shot ("Shot 04 · …", readable when the header is cut short) and a toast shows the names it will write. Same undo window as the insert.
 */
function afterInsert(ids: string[], shot: number | null): void {
  const st = usePipelineStore.getState();
  const fresh = st.nodes.filter((n) => ids.includes(n.id));
  for (const n of fresh) {
    if (n.type === 'prompt') {
      const v = promptVersionFromParams(n);
      if (v) st.addVariant(n.id, v);
    } else if (n.type === CHARACTER_TYPE && n.variants.length === 0) {
      const v = characterVersion(n);
      if (v) st.addVariant(n.id, { ...v, paramsSnapshot: { ...n.params } });
    }
  }
  if (shot === null) return;
  const root = fresh.find((n) => n.clusterId)?.clusterParents?.[0]?.id ?? fresh.find((n) => n.clusterId)?.clusterId;
  const label = String(shot).padStart(2, '0');
  if (root) {
    const nodes = patchGroup(usePipelineStore.getState().nodes, root, (g) => ({ ...g, title: `Shot ${label} · ${(g.title ?? 'Workflow').replace(/^Shot \d+ · /, '')}` }));
    if (nodes !== usePipelineStore.getState().nodes) usePipelineStore.setState({ nodes });
  }
  const names = usePipelineStore.getState().nodes
    .filter((n) => ids.includes(n.id) && typeof n.params.nameTemplate === 'string')
    .map((n) => String(n.params.nameTemplate));
  useToastStore.getState().addToast({
    type: 'info', title: `Inserted as shot ${label}`,
    message: names.length ? `File names: ${names.slice(0, 2).join(' · ')} — the next copy counts on.` : 'The next copy counts on.',
    duration: 5000,
  });
}
