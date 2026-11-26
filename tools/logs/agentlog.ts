/**
 * agentlog — agents write their own W5H events to the same store the app uses.
 *
 *   deno run -A tools/logs/agentlog.ts --agent archivist --intent build-log-store \
 *     --action store.append --where lib/telemetry/store.ts [--outcome ok] [--detail '{"files":4}']
 *     [--step S05] [--route cli] [--element <id>] [--duration-ms 120] [--error "..."]
 *     [--session <id>] [--stream agent|perf|error]
 *   deno run -A tools/logs/agentlog.ts --tail 20 [--agent archivist] [--stream agent] [--json]
 *   deno run -A tools/logs/agentlog.ts --stats
 *
 * Writes go through lib/telemetry/store.ts (same validation, redaction, dedupe,
 * rotation) into <repo>/.ars-data/logs/<stream>-YYYY-MM-DD.jsonl, wherever the command
 * is run from ($ARS_LOGS_DIR / $ARS_DATA_DIR override). Exit 0 = written, 1 = rejected,
 * 2 = usage error.
 */
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { W5HStore, STREAMS } from '../../lib/telemetry/store.ts';
import type { W5HEvent, W5HStream } from '../../lib/telemetry/types.ts';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function parseArgs(argv: string[]): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[a.slice(2)] = next;
      i++;
    } else out[a.slice(2)] = true;
  }
  return out;
}

function usage(msg: string): never {
  console.error(`agentlog: ${msg}\nusage: agentlog.ts --agent <name> --intent <why> --action <what> --where <surface> [--outcome ok|noop|error|cancel] [--detail '{json}']\n       agentlog.ts --tail N [--agent <name>] [--stream agent] [--json]\n       agentlog.ts --stats`);
  process.exit(2);
}

const str = (v: string | true | undefined) => (typeof v === 'string' ? v : undefined);

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = process.env.ARS_LOGS_DIR || process.env.ARS_DATA_DIR ? undefined : path.join(REPO, '.ars-data', 'logs');
  const store = new W5HStore(dir ? { dir } : {});
  const stream = (str(args.stream) ?? 'agent') as W5HStream;
  if (!STREAMS.includes(stream)) usage(`unknown --stream ${stream}`);

  if (args.stats) {
    console.log(JSON.stringify(await store.stats({ countLines: true }), null, 2));
    return;
  }

  if (args.tail !== undefined) {
    const n = Number(args.tail === true ? 20 : args.tail);
    if (!Number.isInteger(n) || n < 1 || n > 5000) usage('--tail takes 1..5000');
    const events = (await store.query({ stream, name: str(args.agent), order: 'desc', limit: n })).reverse();
    for (const e of events) {
      if (args.json) console.log(JSON.stringify(e));
      else {
        const detail = e.what.detail ? ' ' + JSON.stringify(e.what.detail) : '';
        console.log(`${new Date(e.when.ts).toISOString()}  ${e.who.name ?? e.who.actor}  ${e.what.action}  why=${e.why.intent}${e.why.step ? '/' + e.why.step : ''}  where=${e.where.surface}  ${e.how.outcome}${detail}`);
      }
    }
    if (events.length === 0) console.error(`(no ${stream} events in ${store.dir})`);
    return;
  }

  const agent = str(args.agent);
  const intent = str(args.intent);
  const action = str(args.action);
  const where = str(args.where);
  if (!agent || !intent || !action || !where) usage('--agent, --intent, --action and --where are required');

  let detail: Record<string, unknown> | undefined;
  if (str(args.detail)) {
    try {
      detail = JSON.parse(str(args.detail)!);
    } catch {
      usage('--detail must be a JSON object');
    }
    if (typeof detail !== 'object' || detail === null || Array.isArray(detail)) usage('--detail must be a JSON object');
  }
  const ts = Date.now();
  const duration = str(args['duration-ms']);
  const event: W5HEvent = {
    v: 1,
    id: crypto.randomUUID(),
    stream,
    when: { ts },
    where: { route: str(args.route) ?? 'cli', surface: where, ...(str(args.element) ? { element: str(args.element) } : {}) },
    what: { action, ...(detail ? { detail } : {}) },
    why: { intent, ...(str(args.step) ? { step: str(args.step) } : {}) },
    how: {
      input: 'programmatic',
      outcome: (str(args.outcome) ?? 'ok') as W5HEvent['how']['outcome'],
      ...(duration !== undefined ? { durationMs: Number(duration) } : {}),
      ...(str(args.error) ? { error: str(args.error) } : {}),
    },
    who: { actor: 'agent', name: agent, session: str(args.session) ?? process.env.ARS_AGENT_SESSION ?? `${agent}-${new Date(ts).toISOString().slice(0, 10)}` },
  };

  const r = await store.append([event]);
  if (r.accepted === 1) {
    console.log(JSON.stringify({ ok: true, id: event.id, file: path.relative(REPO, r.files[0]!), redacted: r.redacted }));
    return;
  }
  console.error(JSON.stringify({ ok: false, rejected: r.rejected, duplicate: r.duplicate }));
  process.exit(1);
}

await main();
