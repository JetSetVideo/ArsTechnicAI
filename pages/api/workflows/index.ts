// W10 — custom workflows: GET lists them (summaries), POST saves a new one (.ars-data/workflows/<id>.json).
import type { NextApiRequest, NextApiResponse } from 'next';
import { withPrincipal } from '@/lib/auth/requestAuth';
import { WorkflowError, createWorkflow, listWorkflows } from '@/lib/pipeline/customWorkflowFiles';
import { summarize } from '@/lib/pipeline/customWorkflow';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

export async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method === 'GET') {
      return res.status(200).json({ workflows: await listWorkflows() });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const saved = await createWorkflow(body?.workflow ?? body);
      return res.status(201).json({ workflow: saved, summary: summarize(saved) });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    if (error instanceof WorkflowError) return res.status(error.status).json({ error: error.message });
    if (error instanceof SyntaxError) return res.status(400).json({ error: 'The request is not valid JSON.' });
    return res.status(500).json({ error: 'Could not reach the workflows folder.' });
  }
}

export default withPrincipal(handler, { allowLocal: true });
