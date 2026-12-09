// Prompt node panel ('prompt') — W10 lane `authoring`. Replaces the generic form.
// Main text · Avoid · {variables} (each without a list = a text input port `var:<name>` on the card) · list
// variables `bg = white | marble | oak` (Generate makes one run per value) · saved snippets · a live preview of
// the first/last run · "Improve with AI" ONLY on request, shown as a word diff to Accept (new version, lineage)
// or Reject. Contract: artifacts/w10-generate/CONTRACT.md §Prompt — ONE working version updated in place.
import React, { useEffect, useMemo, useState } from 'react';
import { Check, Sparkles, X, Plus, BookmarkPlus } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  expandPrompt, formatLists, listSummary, parseListLine, parseLists, portVariables, promptPayload,
  promptVersionFromParams, usedListNames, wiredPromptVars, type PromptPayload,
} from '@/lib/pipeline/promptVars';
import { improvePrompt, wordDiff, type ImproveResult } from '@/lib/pipeline/runners/prompt';
import { PROMPT_HELP } from '@/lib/pipeline/nodes/prompt';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';
import { registerCardNote, registerNodePanel, type NodePanelProps } from './registry';
// W10 fix (lane reuse): the Character panel/card registers itself here until nodePanels/index.ts lists it.
import './CharacterPanel';

function frontOf(node: PipelineNode): NodeVariant | undefined {
  return node.variants.find((v) => v.id === node.activeVariantId) ?? node.variants[0];
}

/** Raw list block the user typed (kept verbatim so a half-typed `bg = white |` is not reformatted under the caret). */
function listsSource(node: PipelineNode, payload: PromptPayload): string {
  const raw = node.params.listsText;
  if (typeof raw === 'string' && sameLists(parseLists(raw), payload.lists)) return raw;
  return formatLists(payload.lists);
}

function sameLists(a: Record<string, string[]>, b: Record<string, string[]>): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Write a Prompt edit: params (text, negative, lists, listsText, variables → ports re-checked, ONE set) and the
 * working version (created on the first edit, then updated in place). Exported for tests.
 */
export function writePrompt(nodeId: string, patch: { text?: string; negative?: string; listsText?: string }): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const cur = promptPayload(node);
  const text = patch.text ?? cur.text;
  const negative = patch.negative ?? cur.negative;
  const listsText = patch.listsText ?? (typeof node.params.listsText === 'string' ? node.params.listsText : formatLists(cur.lists));
  const lists = patch.listsText !== undefined ? parseLists(patch.listsText) : cur.lists;
  const variables = portVariables(text, negative, lists);
  st.retypeNode(nodeId, { text, negative, lists, listsText, variables });
  const after = usePipelineStore.getState().nodes.find((n) => n.id === nodeId);
  if (!after) return;
  const front = frontOf(after);
  if (front) {
    if (front.text === text && front.meta?.negative === negative && sameLists(front.meta?.lists as Record<string, string[]> ?? {}, lists)) return;
    usePipelineStore.getState().updateVariant(nodeId, front.id, { text, meta: { ...(front.meta ?? {}), negative, lists } });
  } else if (text.trim() || negative.trim()) {
    usePipelineStore.getState().addVariant(nodeId, { label: 'Prompt', text, meta: { negative, lists } });
  }
}

/** The working version from params when a Prompt has none (insert / starter). No write when not needed. */
export function ensurePromptVersion(nodeId: string): void {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  const v = node ? promptVersionFromParams(node) : null;
  if (v) st.addVariant(nodeId, v);
}

/** Accept an "Improve with AI" answer: a NEW version (meta.from → the version it improved). Exported for tests. */
export function acceptImproved(nodeId: string, result: { text: string; negative: string; model?: string }): NodeVariant | null {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const before = frontOf(node);
  const cur = promptPayload(node);
  const variables = portVariables(result.text, result.negative, cur.lists);
  st.retypeNode(nodeId, { text: result.text, negative: result.negative, variables });
  return usePipelineStore.getState().addVariant(nodeId, {
    label: 'Improved with AI',
    text: result.text,
    meta: {
      negative: result.negative, lists: cur.lists, improvedBy: result.model ?? 'ai',
      ...(before ? { from: [{ nodeId, variantId: before.id }] } : {}),
    },
  });
}

// ── Snippets (this browser) ───────────────────────────────────────────────────
const SNIPPETS_KEY = 'ars-prompt-snippets';
interface Snippet { name: string; text: string }
function loadSnippets(): Snippet[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SNIPPETS_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((s): s is Snippet => !!s && typeof (s as Snippet).name === 'string' && typeof (s as Snippet).text === 'string') : [];
  } catch { return []; }
}
function storeSnippets(list: Snippet[]): void {
  try { localStorage.setItem(SNIPPETS_KEY, JSON.stringify(list.slice(0, 60))); } catch { /* quota / private mode */ }
}

export function PromptPanel({ node, apiKey }: NodePanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const payload = promptPayload(node);
  const wired = useMemo(() => wiredPromptVars(node, nodes, edges), [node, nodes, edges]);
  const runs = useMemo(() => expandPrompt(payload, wired), [payload.text, payload.negative, JSON.stringify(payload.lists), wired]); // eslint-disable-line react-hooks/exhaustive-deps
  const usedLists = usedListNames(payload);
  const allVars = useMemo(() => {
    const seen: string[] = [];
    for (const n of [...payload.variables, ...usedLists]) if (!seen.includes(n)) seen.push(n);
    return seen;
  }, [payload.variables.join('|'), usedLists.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const listsText = listsSource(node, payload);
  const badLines = listsText.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#') && !parseListLine(l));
  const unusedLists = Object.keys(payload.lists).filter((k) => !usedLists.includes(k));
  const sourceTitle = (port: string) => {
    const e = edges.find((x) => x.to === node.id && x.toPort === port);
    const src = e && nodes.find((n) => n.id === e.from);
    return src ? (src.title || src.type) : '';
  };

  // Improve with AI
  const [aiOpen, setAiOpen] = useState(false);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ImproveResult | null>(null);
  const ask = async () => {
    setBusy(true); setAiError(null); setProposal(null);
    try { setProposal(await improvePrompt({ text: payload.text, negative: payload.negative, hint }, apiKey)); }
    catch (e) { setAiError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  // Snippets
  const [snippets, setSnippets] = useState<Snippet[]>(() => (typeof window === 'undefined' ? [] : loadSnippets()));
  const [naming, setNaming] = useState<string | null>(null);
  const insertSnippet = (name: string) => {
    const s = snippets.find((x) => x.name === name);
    if (!s) return;
    const t = payload.text.trim();
    writePrompt(node.id, { text: t ? `${t}${/[.,;]$/.test(t) ? '' : '.'} ${s.text}` : s.text });
  };
  const saveSnippet = () => {
    const name = (naming ?? '').trim();
    if (!name || !payload.text.trim()) return;
    const next = [{ name, text: payload.text.trim() }, ...snippets.filter((s) => s.name !== name)];
    setSnippets(next); storeSnippets(next); setNaming(null);
  };

  const addListFor = (name: string) => {
    const block = listsText.trim() ? `${listsText.replace(/\s+$/, '')}\n${name} = ` : `${name} = `;
    writePrompt(node.id, { listsText: block });
    requestAnimationFrame(() => {
      const el = document.getElementById(`prompt-lists-${node.id}`) as HTMLTextAreaElement | null;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  };

  const first = runs[0];
  const last = runs.length > 1 ? runs[runs.length - 1] : null;
  const summary = listSummary(payload);

  return (
    <div className={styles.panel} data-w10-panel="prompt">
      <p className={styles.help}>{PROMPT_HELP}</p>

      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`prompt-text-${node.id}`}>Prompt</label>
        <textarea id={`prompt-text-${node.id}`} data-prompt-field="text" className={`${wf.textarea} ${styles.promptText}`} rows={5}
          value={payload.text} placeholder="A {subject} on a {bg} background, soft daylight"
          onChange={(e) => writePrompt(node.id, { text: e.target.value })} />
      </div>

      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`prompt-neg-${node.id}`}>Avoid</label>
        <textarea id={`prompt-neg-${node.id}`} data-prompt-field="negative" className={wf.textarea} rows={2}
          value={payload.negative} placeholder="text, watermark, extra fingers"
          onChange={(e) => writePrompt(node.id, { negative: e.target.value })} />
      </div>

      <section className={styles.block} aria-labelledby={`prompt-vars-${node.id}`}>
        <h4 className={styles.blockTitle} id={`prompt-vars-${node.id}`}>Variables</h4>
        {allVars.length === 0 ? (
          <p className={styles.muted}>Type <code>{'{name}'}</code> in the prompt to add one. It becomes an input on the card, or a list below.</p>
        ) : (
          <ul className={styles.varList} data-prompt-vars>
            {allVars.map((name) => {
              const list = payload.lists[name];
              const value = wired.values[name];
              const state = list ? 'list' : value ? 'wired' : 'empty';
              return (
                <li key={name} className={styles.varRow} data-var={name} data-state={state}>
                  <code className={styles.varName}>{`{${name}}`}</code>
                  {list ? (
                    <span className={styles.varInfo}>list · {list.length} value{list.length === 1 ? '' : 's'} · one run each</span>
                  ) : value ? (
                    <span className={styles.varInfo} title={value}>from {sourceTitle(`var:${name}`) || 'a wire'}: “{value.length > 40 ? `${value.slice(0, 40)}…` : value}”</span>
                  ) : (
                    <>
                      <span className={`${styles.varInfo} ${styles.warn}`}>empty — wire text into “{name}” on the card</span>
                      <button type="button" className={styles.linkBtn} onClick={() => addListFor(name)} data-add-list={name}>
                        <Plus size={11} aria-hidden /> list
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className={wf.field}>
        <label className={wf.fieldLabel} htmlFor={`prompt-lists-${node.id}`}>Lists — one run per value</label>
        <textarea id={`prompt-lists-${node.id}`} data-prompt-field="lists" className={`${wf.textarea} ${styles.mono}`} rows={2}
          value={listsText} placeholder={'bg = white | marble | oak'} spellCheck={false}
          onChange={(e) => writePrompt(node.id, { listsText: e.target.value })} />
        {badLines.length > 0 && <p className={`${styles.muted} ${styles.warn}`}>Not a list: “{badLines[0].trim()}”. Write <code>name = a | b | c</code>.</p>}
        {unusedLists.length > 0 && <p className={styles.muted}>Not used in the prompt yet: {unusedLists.map((k) => `{${k}}`).join(', ')} (no extra runs).</p>}
      </div>

      <section className={styles.block} aria-label="Preview" data-prompt-preview>
        <h4 className={styles.blockTitle}>
          Preview {summary ? <span className={styles.badge} data-runs={runs.length}>{summary}</span> : null}
        </h4>
        {wired.context.length > 0 && <p className={styles.muted}>+ {wired.context.length} context text{wired.context.length === 1 ? '' : 's'} wired in (added after your words).</p>}
        {first && payload.text.trim() ? (
          <>
            <p className={styles.preview}><span className={styles.runTag}>{last ? 'Run 1' : 'Sent as'}</span>{first.text}</p>
            {last && <p className={styles.preview}><span className={styles.runTag}>Run {runs.length}</span>{last.text}</p>}
            {first.negative.trim() && <p className={`${styles.preview} ${styles.previewNeg}`}><span className={styles.runTag}>Avoid</span>{first.negative}</p>}
            {first.missing.length > 0 && <p className={`${styles.muted} ${styles.warn}`}>Still empty: {first.missing.map((m) => `{${m}}`).join(', ')} — Generate will ask before it runs.</p>}
          </>
        ) : <p className={styles.muted}>Nothing written yet.</p>}
      </section>

      <section className={styles.block} aria-label="Snippets">
        <div className={styles.row}>
          <select className={`${wf.selectInput} ${styles.grow}`} value="" aria-label="Insert a saved snippet"
            onChange={(e) => insertSnippet(e.target.value)} disabled={!snippets.length}>
            <option value="">{snippets.length ? 'Insert a snippet…' : 'No saved snippets yet'}</option>
            {snippets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
          {naming === null ? (
            <button type="button" className={wf.tbtn} disabled={!payload.text.trim()} onClick={() => setNaming('')} title="Save this prompt as a snippet (this browser)">
              <BookmarkPlus size={13} aria-hidden /> Save
            </button>
          ) : (
            <span className={styles.row}>
              <input className={`${wf.input} ${styles.snippetName}`} autoFocus placeholder="Snippet name" value={naming} aria-label="Snippet name"
                onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveSnippet(); if (e.key === 'Escape') setNaming(null); }} />
              <button type="button" className={wf.tbtn} onClick={saveSnippet} disabled={!naming.trim()} aria-label="Save snippet"><Check size={13} /></button>
            </span>
          )}
        </div>
      </section>

      <section className={`${styles.block} ${styles.aiBlock}`} aria-label="Improve with AI">
        {!aiOpen ? (
          <button type="button" className={wf.tbtn} data-improve-open disabled={!payload.text.trim()} onClick={() => setAiOpen(true)}>
            <Sparkles size={13} aria-hidden /> Improve with AI…
          </button>
        ) : (
          <>
            <p className={styles.muted}>Asks the text model once with your Google key (a small text call). Your words only change if you press Accept.</p>
            <div className={styles.row}>
              <input className={`${wf.input} ${styles.grow}`} placeholder="Optional: what to improve (shorter, more cinematic…)" value={hint}
                aria-label="What to improve" onChange={(e) => setHint(e.target.value)} />
              <button type="button" className={wf.tbtn} data-improve-ask disabled={busy} onClick={() => void ask()}>{busy ? 'Asking…' : 'Ask'}</button>
              <button type="button" className={wf.tbtn} aria-label="Close Improve with AI" onClick={() => { setAiOpen(false); setProposal(null); setAiError(null); }}><X size={13} /></button>
            </div>
            {aiError && <p className={`${styles.muted} ${styles.warn}`} role="alert" data-improve-error>{aiError}</p>}
            {proposal && (
              <div className={styles.diffBox} data-improve-diff>
                <p className={styles.diff} aria-label="Changes to the prompt">
                  {wordDiff(payload.text, proposal.text).map((p, i) => (
                    <span key={i} className={p.op === 'add' ? styles.diffAdd : p.op === 'del' ? styles.diffDel : undefined}>{p.text}</span>
                  ))}
                </p>
                {proposal.negative !== payload.negative && (
                  <p className={`${styles.diff} ${styles.previewNeg}`} aria-label="Changes to Avoid">
                    <span className={styles.runTag}>Avoid</span>
                    {wordDiff(payload.negative, proposal.negative).map((p, i) => (
                      <span key={i} className={p.op === 'add' ? styles.diffAdd : p.op === 'del' ? styles.diffDel : undefined}>{p.text}</span>
                    ))}
                  </p>
                )}
                {proposal.lostVariables.length > 0 && (
                  <p className={`${styles.muted} ${styles.warn}`}>The AI dropped {proposal.lostVariables.map((v) => `{${v}}`).join(', ')} — their wires would be removed.</p>
                )}
                <div className={styles.row}>
                  <button type="button" className={`${wf.tbtn} ${styles.accept}`} data-improve-accept onClick={() => { acceptImproved(node.id, proposal); setProposal(null); setAiOpen(false); }}>
                    <Check size={13} aria-hidden /> Accept as a new version
                  </button>
                  <button type="button" className={wf.tbtn} data-improve-reject onClick={() => setProposal(null)}>
                    <X size={13} aria-hidden /> Reject
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** Card note: how many runs the lists make, or which variables are still empty. */
export function PromptCardNote({ node }: { node: PipelineNode }) {
  // W10 fix (lane reuse): a Prompt inserted from a starter / workflow has words in params but no version yet —
  // give it its working version so Generate does not refuse it as "wired but empty" (Jun's Shop pack).
  useEffect(() => {
    if (node.variants.length === 0 && promptVersionFromParams(node)) ensurePromptVersion(node.id);
  }, [node]);
  const note = usePipelineStore((st) => {
    const live = st.nodes.find((n) => n.id === node.id) ?? node;
    const payload = promptPayload(live);
    const wired = wiredPromptVars(live, st.nodes, st.edges);
    const empty = payload.variables.filter((v) => !wired.values[v]);
    const summary = listSummary(payload);
    if (empty.length) return `!${empty.map((v) => `{${v}}`).join(' ')} empty${summary ? ` · ${summary}` : ''}`;
    return summary;
  });
  if (!note) return null;
  const bad = note.startsWith('!');
  return <div className={`${styles.cardNote} ${bad ? styles.cardNoteWarn : ''}`} data-card-note="prompt" title={bad ? 'Wire text into these variables, or give them a list' : 'Generate makes one run per list value'}>{bad ? note.slice(1) : note}</div>;
}

registerNodePanel('prompt', { Panel: PromptPanel, replaceForm: true, ownsRun: true });
registerCardNote('prompt', PromptCardNote);
