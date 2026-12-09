// W10 — custom workflows on disk (server only): one JSON file per workflow in `.ars-data/workflows/<id>.json`.
// Used by pages/api/workflows/*. `ARS_WORKFLOWS_DIR` overrides the folder (tests).
import fs from 'fs/promises';
import path from 'path';
import { resolveInside } from '@/lib/security/safePath';
import {
  WORKFLOW_ID_RE,
  cleanName,
  summarize,
  validateWorkflow,
  type CustomWorkflow,
  type CustomWorkflowSummary,
} from '@/lib/pipeline/customWorkflow';

export function workflowsDir(): string {
  return process.env.ARS_WORKFLOWS_DIR || path.join(process.cwd(), '.ars-data', 'workflows');
}

export class WorkflowError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = 'WorkflowError'; }
}

function fileOf(id: string, dir = workflowsDir()): string {
  if (typeof id !== 'string' || !WORKFLOW_ID_RE.test(id)) throw new WorkflowError('The workflow id is not valid.');
  return resolveInside(dir, `${id}.json`);
}

async function writeAtomic(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

export async function readWorkflow(id: string, dir = workflowsDir()): Promise<CustomWorkflow | null> {
  try {
    const raw = await fs.readFile(fileOf(id, dir), 'utf8');
    const parsed = JSON.parse(raw) as CustomWorkflow;
    return parsed && parsed.id === id && parsed.blueprint ? parsed : null;
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
    return null;
  }
}

export async function listWorkflows(dir = workflowsDir()): Promise<CustomWorkflowSummary[]> {
  let names: string[] = [];
  try { names = await fs.readdir(dir); } catch { return []; }
  const out: CustomWorkflowSummary[] = [];
  for (const name of names) {
    const id = name.replace(/\.json$/, '');
    if (!name.endsWith('.json') || !WORKFLOW_ID_RE.test(id)) continue;
    const wf = await readWorkflow(id, dir);
    if (wf) out.push(summarize(wf));
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Creates a workflow. Never overwrites: an existing id is refused (409). */
export async function createWorkflow(input: unknown, dir = workflowsDir()): Promise<CustomWorkflow> {
  const checked = validateWorkflow(input);
  if (!checked.ok) throw new WorkflowError(checked.error);
  const file = fileOf(checked.workflow.id, dir);
  try {
    await fs.access(file);
    throw new WorkflowError('A workflow with this id already exists.', 409);
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
  }
  await writeAtomic(file, checked.workflow);
  return checked.workflow;
}

export async function renameWorkflow(id: string, name: unknown, dir = workflowsDir()): Promise<CustomWorkflow> {
  const clean = cleanName(name);
  if (!clean) throw new WorkflowError('Give the workflow a name.');
  const wf = await readWorkflow(id, dir);
  if (!wf) throw new WorkflowError('That workflow is not saved any more.', 404);
  const next: CustomWorkflow = { ...wf, name: clean, updatedAt: Date.now(), blueprint: { ...wf.blueprint, name: clean } };
  await writeAtomic(fileOf(id, dir), next);
  return next;
}

export async function deleteWorkflow(id: string, dir = workflowsDir()): Promise<boolean> {
  try {
    await fs.unlink(fileOf(id, dir));
    return true;
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
    return false;
  }
}
