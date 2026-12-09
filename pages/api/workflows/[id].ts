// W10 — one custom workflow: GET (full record), PATCH { name } (rename), DELETE.
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { WorkflowError, deleteWorkflow, readWorkflow, renameWorkflow } from '@/lib/pipeline/customWorkflowFiles';
import { summarize } from '@/lib/pipeline/customWorkflow';

export async function handler(req: NextApiRequest, res: NextApiResponse) {
  const id = String(req.query.id ?? '');
  try {
    if (req.method === 'GET') {
      const wf = await readWorkflow(id);
      return wf ? res.status(200).json({ workflow: wf }) : res.status(404).json({ error: 'That workflow is not saved any more.' });
    }
    if (req.method === 'PATCH') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const wf = await renameWorkflow(id, body?.name);
      return res.status(200).json({ workflow: wf, summary: summarize(wf) });
    }
    if (req.method === 'DELETE') {
      const gone = await deleteWorkflow(id);
      return gone ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'That workflow is not saved any more.' });
    }
    res.setHeader('Allow', 'GET, PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    if (error instanceof WorkflowError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SyntaxError) return res.status(400).json({ error: 'The request is not valid JSON.' });
    return res.status(500).json({ error: 'Could not reach the workflows folder.' });
  }
}

export default withPrincipal(handler, { allowLocal: true });
