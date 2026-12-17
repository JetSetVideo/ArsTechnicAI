// R14 lane STUDIO-BRIDGE — client side of Home → workshop: library uploads (files, never data URLs), saved bibles
// (/api/bibles), and opening a studio / cast blueprint in a new or the current project.
import type { NextRouter } from 'next/router';
import { uploadFile, uploadImportPicture } from '@/components/workshop/nodePanels/importFlow';
import { typePorts } from '@/lib/pipeline/nodePorts';
import { PENDING_BLUEPRINT_KEY } from '@/lib/pipeline/blueprintBridge';
import { PENDING_BLUEPRINT_MODE_KEY, isStudioBlueprint, stashStudioBlueprint, type StudioFile } from '@/lib/assets/assetCreatorGraph';
import type { SavedBible, SavedBibleSummary } from '@/lib/assets/bibleFiles';
import type { CharacterBible } from '@/lib/bible';
import { useBlueprintStore } from '@/stores/blueprintStore';
import { useProjectsStore } from '@/stores/projectsStore';
import { useUserStore } from '@/stores/userStore';
import { useFileStore } from '@/stores/fileStore';
import { saveProjectWorkspaceState } from '@/hooks/useProjectSync';
import { projectPathFromName } from '@/utils/project';
import type { Blueprint } from '@/types/blueprint';

/** Does the catalog give `type` an input `port`? (resolved ports, lib/pipeline/nodePorts). */
export const catalogHasInput = (type: string, port: string) => typePorts(type).inputs.some((p) => p.id === port);

const currentProjectId = () => useUserStore.getState().currentProject?.id;

/** Pictures → library files (`/generated/imp-…`, master kept) for the studio's refs. */
export async function uploadStudioPictures(files: File[]): Promise<{ added: StudioFile[]; failed: string[] }> {
  const added: StudioFile[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      const pic = await uploadImportPicture(file, currentProjectId());
      added.push({ url: pic.url, name: pic.name || file.name, width: pic.width, height: pic.height });
    } catch {
      failed.push(file.name);
    }
  }
  return { added, failed };
}

/** Audio → library files (`/generated/imp-…`) for the bible's voice samples. */
export async function uploadStudioVoices(files: File[]): Promise<{ added: StudioFile[]; failed: string[] }> {
  const added: StudioFile[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      const f = await uploadFile(file, currentProjectId());
      added.push({ url: f.url, name: f.name || file.name, format: f.format, ...(f.durationSec ? { durationSec: f.durationSec } : {}) });
    } catch {
      failed.push(file.name);
    }
  }
  return { added, failed };
}

/** A data URL (fresh generation, old inline reference) stored once as a library picture. */
export async function dataUrlToLibrary(dataUrl: string, name: string): Promise<StudioFile> {
  const blob = await (await fetch(dataUrl)).blob();
  const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const file = new File([blob], /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${ext}`, { type: blob.type || 'image/png' });
  const { added, failed } = await uploadStudioPictures([file]);
  if (!added[0]) throw new Error(`${failed[0] ?? name}: could not be stored`);
  return added[0];
}

async function json<T>(resp: Response): Promise<T> {
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error((data as { error?: string }).error || `Request failed (${resp.status})`);
  return data as T;
}

export async function listSavedBibles(): Promise<SavedBibleSummary[]> {
  return (await json<{ bibles: SavedBibleSummary[] }>(await fetch('/api/bibles'))).bibles;
}

export async function saveBibleFile(bible: CharacterBible, studio: Record<string, unknown>, id?: string): Promise<{ id: string; file: string; name: string }> {
  const project = currentProjectId();
  return json(await fetch('/api/bibles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(project ? { 'x-ars-project': project } : {}) },
    body: JSON.stringify({ bible, studio, name: bible.name, ...(id ? { id } : {}) }),
  }));
}

export async function loadSavedBible(id: string): Promise<SavedBible> {
  return json(await fetch(`/api/bibles/${encodeURIComponent(id)}`));
}

export async function deleteSavedBible(id: string): Promise<void> {
  await json(await fetch(`/api/bibles/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

/**
 * Open a one-off blueprint in the workshop. `new`: a fresh project named after it; `current`: inserted into the
 * project you were working on (falls back to `new` when there is none). useProjectLifecycle drops it as ONE step.
 */
export function openBlueprintInWorkshop(bp: Blueprint, router: NextRouter, opts: { target: 'new' | 'current'; tags?: string[] }): void {
  // STW-13: one-off studio / cast carriers ride in sessionStorage, never in Saved graphs.
  if (isStudioBlueprint(bp)) stashStudioBlueprint(sessionStorage, bp);
  else useBlueprintStore.getState().addBlueprint(bp);
  const current = useUserStore.getState().currentProject;
  const known = current?.id ? useProjectsStore.getState().projects.some((p) => p.id === current.id) : false;
  if (opts.target === 'current' && current?.id && known) {
    sessionStorage.setItem(PENDING_BLUEPRINT_KEY, bp.id);
    sessionStorage.setItem(PENDING_BLUEPRINT_MODE_KEY, 'insert');
    useProjectsStore.getState().openProject(current.id);
    void router.push(`/project/${current.id}`);
    return;
  }
  if (current?.id) void saveProjectWorkspaceState(current.id, current.name);
  const project = useProjectsStore.getState().addProject({ name: bp.name, description: bp.description, tags: opts.tags ?? [] });
  useProjectsStore.getState().openProject(project.id);
  useUserStore.setState({
    currentProject: { id: project.id, name: project.name, createdAt: project.createdAt, modifiedAt: project.modifiedAt, path: projectPathFromName(project.name) },
  });
  useFileStore.getState().switchToProject(project.name, project.id);
  sessionStorage.setItem(PENDING_BLUEPRINT_KEY, bp.id);
  sessionStorage.setItem(PENDING_BLUEPRINT_MODE_KEY, 'replace');
  void router.push(`/project/${project.id}`);
}
