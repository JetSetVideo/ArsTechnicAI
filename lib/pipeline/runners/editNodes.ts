// Runners for the W9 Edit family's own types (Time & weather, Character & expression, Restyle)
// and Color Grade (now a Nano Banana 3 edit) — OWNER: W9 lane `nodes`.
// Same runner as the NB3 nodes (lib/pipeline/runners/nb3.ts): plan → one /api/nb3/run edit call →
// a version stamped with lineage (`meta.from`). The prompt is Retouch's wording (lib/nb3/editModes.ts).
import { registerRunner } from '@/lib/pipeline/runners';
import { EDIT_NODE_TYPES } from '@/lib/nb3/editModes';
import { makeNb3Runner } from './nb3';

export const EDIT_RUNNER_TYPES = [...EDIT_NODE_TYPES, 'color-grade'] as const;

for (const type of EDIT_RUNNER_TYPES) registerRunner(type, makeNb3Runner(type));
