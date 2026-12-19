// Prompt node panel ('prompt') — W10 lane `authoring`, R12 lane PROMPT. Replaces the generic form.
// Main text (@tag chips + Unroll, R12 P3/P4) · Avoid · {variables} (each without a list = a text input port `var:<name>` on the card) · list
// variables `bg = white | marble | oak` (Generate makes one run per value) · saved snippets · a live preview of
// the first/last run · "Improve with AI" ONLY on request, shown as a word diff to Accept (new version, lineage)
// or Reject · AI writing (R12 P1, the former Write Script card): New draft · Weave @tags · Continue · Refine, ONE text
// call on request, accepted as a new version. Contract: artifacts/w10-generate/CONTRACT.md §Prompt — ONE working
// version updated in place.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Sparkles, X, Plus, BookmarkPlus, ListTree, PenLine } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import {
  expandPrompt, formatLists, listSummary, parseListLine, parseLists, portVariables, promptPayload,
  promptVersionFromParams, usedListNames, wiredPromptVars, type PromptPayload,
} from '@/lib/pipeline/promptVars';
import { improvePrompt, wordDiff, type ImproveResult } from '@/lib/pipeline/runners/prompt';
import { PROMPT_BRIEF_FIELDS, PROMPT_HELP, PROMPT_WRITING_MODES } from '@/lib/pipeline/nodes/prompt';
import { PIPELINE_NODE_DEFS } from '@/lib/pipeline/catalog';
import { buildScriptGenerationPrompt, estimateTargetWords, requestScriptDraft, type ScriptFormatId } from '@/lib/pipeline/scriptComposition';
import { isWrittenOutput, TAG_INPUT_PORT } from '@/lib/pipeline/promptTags';
import { ScriptTagEditor } from '../ScriptTagEditor';
import { useParentScripts, useTagPicker } from '../useParentScripts';
import { PromptUnrolled } from '../prompt/PromptText';
import { untagCard, writePrompt } from '../prompt/promptEdit';
import ps from '../prompt/PromptComposition.module.css';
import wf from '../WorkshopFlow.module.css';
import styles from './AuthoringPanels.module.css';
import { registerCardNote, registerNodePanel, type NodePanelProps } from './registry';
import { AiModelFixNote, useModelFixFocus } from './GenerateRunState';
import { modelFailureOf } from '@/lib/pipeline/runState';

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

/** Exported for tests (the write lives with the other Prompt store writes). */
export { writePrompt };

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

/**
 * Accept an AI writing answer as a NEW version (meta.from → the version it rewrote). `unwire` = tagged cards whose
 * words the answer already contains (Weave / New draft / Refine): their wires go, so their tags are not re-added.
 * Exported for tests.
 */
export function acceptWritten(nodeId: string, result: { text: string; model?: string; mode: string; unwire: string[] }): NodeVariant | null {
  const st = usePipelineStore.getState();
  const node = st.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const before = frontOf(node);
  const cur = promptPayload(node);
  if (result.unwire.length) {
    const drop = new Set(result.unwire);
    usePipelineStore.setState({ edges: st.edges.filter((e) => !(e.to === nodeId && e.toPort === TAG_INPUT_PORT && drop.has(e.from))) });
  }
  usePipelineStore.getState().retypeNode(nodeId, { text: result.text, variables: portVariables(result.text, cur.negative, cur.lists) });
  return usePipelineStore.getState().addVariant(nodeId, {
    label: PROMPT_WRITING_MODES.find((m) => m.id === result.mode)?.label ?? 'AI writing',
    text: result.text,
    meta: {
      negative: cur.negative, lists: cur.lists, writtenBy: result.model ?? 'ai', writingMode: result.mode,
      ...(before ? { from: [{ nodeId, variantId: before.id }] } : {}),
    },
  });
}

// ── Snippets (this browser) ───────────────────────────────────────────────────
const SNIPPETS_KEY = 'ars-prompt-snippets';
/** R17 LOOK (L10): why the snippet Save button does nothing yet (it stays readable, aria-disabled, with this title). */
export const SAVE_SNIPPET_EMPTY = 'Write the prompt first — an empty prompt cannot be saved as a snippet';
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
  const { parents, rawText, expandedText, missingIds } = useParentScripts(node.id);
  const tagPicker = useTagPicker(node.id);
  const output = isWrittenOutput(frontOf(node)) ? frontOf(node) : undefined;
  const [unrolled, setUnrolled] = useState(false);
  const hasTags = rawText.includes('@{script:');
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
  const [aiError, setAiError] = useState<Error | null>(null);
  const [proposal, setProposal] = useState<ImproveResult | null>(null);
  const ask = async () => {
    setBusy(true); setAiError(null); setProposal(null);
    // R12 LK6: Improve uses the card's AI writing model; a model failure shows the Fix model note.
    const model = String(node.params.model ?? writingParam('model')?.default ?? '') || undefined;
    try { setProposal(await improvePrompt({ text: payload.text, negative: payload.negative, hint, model }, apiKey)); }
    catch (e) { setAiError(e instanceof Error ? e : new Error(String(e))); }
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

      <div className={wf.field} data-prompt-field="text">
        <div className={styles.row}>
          <span className={`${wf.fieldLabel} ${styles.grow}`} id={`prompt-text-${node.id}`}>Prompt</span>
          {hasTags && (
            <button type="button" className={ps.unrollToggle} aria-pressed={unrolled} data-unroll-toggle
              title={unrolled ? 'Back to editing (chips)' : 'Show the full text sent to the model, part by part'}
              onClick={() => setUnrolled(!unrolled)}>
              <ListTree size={11} aria-hidden /> {unrolled ? 'Collapse' : 'Unroll'}
            </button>
          )}
        </div>
        {unrolled && hasTags ? <PromptUnrolled text={rawText} ownerId={node.id} /> : (
          <ScriptTagEditor value={rawText} parents={parents} missingIds={missingIds} variant="inspector"
            findTagCandidates={tagPicker.findTagCandidates} onPickTag={tagPicker.onPickTag}
            ariaLabel={`Prompt text of ${node.title}`}
            placeholder={'A {subject} on a {bg} background, soft daylight\nType @ to tag another Prompt, or wire one into “Prompt”.'}
            onChange={(next) => writePrompt(node.id, { text: next })}
            onDisconnectParent={(parentId) => untagCard(node.id, parentId)} />
        )}
        {missingIds.length > 0 && (
          <p className={`${styles.muted} ${styles.warn}`} data-prompt-missing>
            {missingIds.length} tag{missingIds.length === 1 ? '' : 's'} to a card that no longer exists — nothing is sent for {missingIds.length === 1 ? 'it' : 'them'}. Remove {missingIds.length === 1 ? 'it' : 'them'} with ×.
          </p>
        )}
      </div>

      {output && (
        <details className={styles.block} data-prompt-output>
          <summary className={styles.muted}>
            Sent on: the AI draft “{output.label}” ({String(output.meta?.writtenBy ?? 'AI')}) · {output.text?.trim().split(/\s+/).filter(Boolean).length ?? 0} words.
            Your words above are its brief — edit them and Run to write a new draft.
          </summary>
          <p className={styles.preview}>{output.text}</p>
        </details>
      )}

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
            {first.missing.length > 0 && <p className={`${styles.muted} ${styles.warn}`}>Still empty: {first.missing.map((m) => `{${m}}`).join(', ')} — a Generate fed by this Prompt will not run until they are filled.</p>}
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
            <button type="button" className={`${wf.tbtn} ${styles.softOff}`} data-snippet-save
              aria-disabled={!payload.text.trim() || undefined}
              onClick={() => { if (payload.text.trim()) setNaming(''); }}
              title={payload.text.trim() ? 'Save this prompt as a snippet (this browser)' : SAVE_SNIPPET_EMPTY}>
              <BookmarkPlus size={13} aria-hidden /> Save
            </button>
          ) : (
            <span className={styles.row}>
              <input className={`${wf.input} ${styles.snippetName}`} autoFocus placeholder="Snippet name" value={naming} aria-label="Snippet name"
                onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveSnippet(); if (e.key === 'Escape') setNaming(null); }} />
              <button type="button" className={`${wf.tbtn} ${styles.softOff}`} onClick={saveSnippet} aria-disabled={!naming.trim() || undefined}
                aria-label="Save snippet" title={naming.trim() ? 'Save snippet' : 'Type a name for the snippet first'}><Check size={13} aria-hidden /></button>
            </span>
          )}
        </div>
      </section>

      <AiWriting node={node} apiKey={apiKey} text={rawText} expandedText={expandedText}
        parents={parents.map((p) => ({ id: p.nodeId, title: p.title, text: p.text }))} />

      <section className={`${styles.block} ${styles.aiBlock}`} aria-label="Improve with AI">
        {!aiOpen ? (
          <button type="button" className={`${wf.tbtn} ${styles.softOff}`} data-improve-open aria-disabled={!payload.text.trim() || undefined}
            onClick={() => { if (payload.text.trim()) setAiOpen(true); }}
            title={payload.text.trim() ? 'Ask the text model to improve these words' : 'Write the prompt first — there is nothing to improve yet'}>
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
            {aiError && (modelFailureOf(aiError)
              ? <AiModelFixNote node={node} error={aiError} apiKey={apiKey} />
              : <p className={`${styles.muted} ${styles.warn}`} role="alert" data-improve-error>{aiError.message}</p>)}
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

// ── AI writing (R12 P1) ───────────────────────────────────────────────────────
const WRITING_FIELDS = ['model', 'format', 'length', 'language'] as const;
/** Modes whose answer already contains the tagged cards' words (Accept unwires them). */
const CONSUMES_TAGS = new Set(['generate', 'merge', 'refine']);

function writingParam(id: string) {
  return PIPELINE_NODE_DEFS.prompt?.params.find((p) => p.id === id);
}

const AiWriting: React.FC<{
  node: PipelineNode;
  apiKey?: string;
  text: string;
  expandedText: string;
  parents: { id: string; title: string; text: string }[];
}> = ({ node, apiKey, text, expandedText, parents }) => {
  const setParam = usePipelineStore((st) => st.setParam);
  const mode = typeof node.params.generationMode === 'string' ? node.params.generationMode : 'hand';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [answer, setAnswer] = useState<{ text: string; model?: string; mode: string } | null>(null);
  // R12 LK6: the card's Fix model focuses the Model field here; a model switch clears the old failure.
  const sectionRef = useRef<HTMLElement>(null);
  useModelFixFocus(node.id, sectionRef);
  useEffect(() => { setError(null); }, [node.params.model]);
  const format = (typeof node.params.format === 'string' ? node.params.format : 'fountain') as ScriptFormatId;
  const target = estimateTargetWords(Number(node.params.length ?? 2), format);
  const needsText = (mode === 'continue' || mode === 'refine') && !expandedText.trim();
  const needsTags = mode === 'merge' && !parents.length && !expandedText.trim();
  const unwire = answer && CONSUMES_TAGS.has(answer.mode) ? parents.map((p) => p.id) : [];

  const write = async () => {
    setBusy(true); setError(null); setAnswer(null);
    try {
      const prompt = buildScriptGenerationPrompt({
        params: { ...node.params, targetWords: target.words },
        currentRawText: text, expandedCurrentText: expandedText,
        linkedParents: parents.map((p) => ({ title: p.title, text: p.text })),
      });
      const model = String(node.params.model ?? writingParam('model')?.default ?? '') || undefined;
      const got = await requestScriptDraft({ prompt, model }, apiKey);
      setAnswer({ ...got, mode });
    } catch (e) { setError(e instanceof Error ? e : new Error(String(e))); }
    finally { setBusy(false); }
  };
  const accept = () => {
    if (!answer) return;
    const next = answer.mode === 'continue' ? `${text.replace(/\s+$/, '')}\n\n${answer.text}` : answer.text;
    acceptWritten(node.id, { text: next, model: answer.model, mode: answer.mode, unwire });
    setAnswer(null);
  };

  return (
    <section ref={sectionRef} className={`${styles.block} ${ps.writing}`} aria-labelledby={`prompt-writing-${node.id}`} data-prompt-writing={mode}>
      <h4 className={styles.blockTitle} id={`prompt-writing-${node.id}`}>AI writing</h4>
      <div className={ps.modeRow} role="radiogroup" aria-label="AI writing mode">
        {PROMPT_WRITING_MODES.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={ps.modeChip} title={m.desc}
            data-writing-mode={m.id} onClick={() => { setParam(node.id, 'generationMode', m.id); setAnswer(null); setError(null); }}>
            {m.label}
          </button>
        ))}
      </div>
      <p className={styles.muted}>{PROMPT_WRITING_MODES.find((m) => m.id === mode)?.desc}</p>
      {mode !== 'hand' && (
        <>
          <div className={ps.twoCol}>
            {WRITING_FIELDS.map((id) => {
              const p = writingParam(id);
              if (!p) return null;
              const value = node.params[id] ?? p.default;
              const fid = `prompt-${id}-${node.id}`;
              return (
                <div key={id} className={wf.field}>
                  <label className={wf.fieldLabel} htmlFor={fid}>{p.label}</label>
                  {p.widget === 'slider' ? (
                    <input id={fid} type="number" className={wf.input} min={p.min} max={p.max} step={p.step} value={Number(value ?? 2)}
                      data-writing-param={id} onChange={(e) => setParam(node.id, id, Number(e.target.value))} />
                  ) : (
                    <select id={fid} className={wf.selectInput} value={String(value ?? '')} data-writing-param={id}
                      onChange={(e) => setParam(node.id, id, e.target.value)}>
                      {(p.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
          <div className={ps.twoCol} data-writing-brief>
            {PROMPT_BRIEF_FIELDS.map((f) => {
              const fid = `prompt-brief-${f.id}-${node.id}`;
              const value = typeof node.params[f.id] === 'string' ? String(node.params[f.id]) : '';
              return (
                <div key={f.id} className={`${wf.field} ${f.long ? ps.briefWide : ''}`}>
                  <label className={wf.fieldLabel} htmlFor={fid}>{f.label}</label>
                  {f.long ? (
                    <textarea id={fid} className={wf.textarea} rows={2} value={value} placeholder={f.placeholder} data-writing-brief-field={f.id}
                      onChange={(e) => setParam(node.id, f.id, e.target.value)} />
                  ) : (
                    <input id={fid} className={wf.input} value={value} placeholder={f.placeholder} data-writing-brief-field={f.id}
                      onChange={(e) => setParam(node.id, f.id, e.target.value)} />
                  )}
                </div>
              );
            })}
          </div>
          <p className={styles.muted}>About {target.words} words · {parents.length ? `${parents.length} tagged Prompt${parents.length === 1 ? '' : 's'} included` : 'no @tag wired'} · one small text call with your Google key; your words change only if you accept.</p>
          <div className={styles.row}>
            <button type="button" className={wf.tbtn} data-writing-run disabled={busy || needsText || needsTags} onClick={() => void write()}
              title={needsText ? 'Write something first — this mode works on your text' : needsTags ? 'Wire a Prompt into “Prompt” first, or write some text' : undefined}>
              <PenLine size={13} aria-hidden /> {busy ? 'Writing…' : 'Write with AI'}
            </button>
          </div>
          {error && (modelFailureOf(error)
            ? <AiModelFixNote node={node} error={error} apiKey={apiKey} />
            : <p className={`${styles.muted} ${styles.warn}`} role="alert" data-writing-error>{error.message}</p>)}
          {answer && (
            <div className={styles.diffBox} data-writing-answer>
              <p className={styles.preview}>{answer.text}</p>
              {unwire.length > 0 && <p className={styles.muted}>Accepting unwires {unwire.length} tagged Prompt{unwire.length === 1 ? '' : 's'}: their words are in this text now.</p>}
              <div className={styles.row}>
                <button type="button" className={`${wf.tbtn} ${styles.accept}`} data-writing-accept onClick={accept}>
                  <Check size={13} aria-hidden /> Accept as a new version
                </button>
                <button type="button" className={wf.tbtn} data-writing-reject onClick={() => setAnswer(null)}>
                  <X size={13} aria-hidden /> Reject
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};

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
    // R12 L3: the card sends an AI draft written from its brief — say so on the face (the brief is what it shows).
    const front = frontOf(live);
    if (isWrittenOutput(front)) {
      const words = (front?.text ?? '').trim().split(/\s+/).filter(Boolean).length;
      return `~AI draft · ${words} word${words === 1 ? '' : 's'} sent on${summary ? ` · ${summary}` : ''}`;
    }
    return summary;
  });
  if (!note) return null;
  const bad = note.startsWith('!');
  const draft = note.startsWith('~');
  const title = bad ? 'Wire text into these variables, or give them a list'
    : draft ? 'Cards wired from here receive the AI draft written from this brief (Versions shows it). Edit the brief and Run to rewrite it.'
      : 'Generate makes one run per list value';
  return <div className={`${styles.cardNote} ${bad ? styles.cardNoteWarn : ''}`} data-card-note="prompt" title={title}>{bad || draft ? note.slice(1) : note}</div>;
}

registerNodePanel('prompt', { Panel: PromptPanel, replaceForm: true, ownsRun: true });
registerCardNote('prompt', PromptCardNote);
