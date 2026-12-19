// R19 lane KIT (P3, NODE-AUDIT fix 6) — the shared inspector panel kit. Extracted from the Generate and Resize panels
// (R17 L8 / R18 N6) with NO behaviour change there, then used by the NB3 tool panels and the Cut panel.
//
//   PanelSection      a foldable section; open/closed remembered per card TYPE (`usePanelSections(type)`, persisted);
//                     a card-face word for one of its fields opens it (a reveal, not a remembered choice).
//   WhatWillBeMade    the first section's body: the sentence (+ model / "free" tail, optional chip), fact lines, extras.
//   OutputBlock       the Output section's fixed order: OutputLine → format → file name → where → the rest.
//   OutputLine        "Saved <last> · next <name> · in <where>" (the same line as the card face).
//   NameTokens / NamePreview / useFolderPicker / ChooseFolderRow — the Output block's parts.
//   ResultsList       the Results section: one row per version, newest first; click = the card shows it.
//   RunThisCardButton the panel's ONLY run control (R19 P1): the toolbar path `runThisCard(id)` (quote + confirm +
//                     approvedUsd, lane SPEND). No price here — prices live on the toolbar Run / confirm (R17 L1).
//
// DOM hooks: each part takes a `hook` ('gen', 'resize', 'nb3', 'cut' …) and writes `data-<hook>-…` attributes, so the
// Generate/Resize walks and tests keep their exact attributes; every section also carries `data-panel-section=<key>`.
import React, { useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronRight, FolderOpen, Loader2, Play } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { versionRows, batchText, whenText, type VersionRow } from '@/lib/pipeline/versionInfo';
import { placeWord, revealInExplorer } from '@/components/layout/explorerReveal';
import { usePanelSections } from './panelSections';
import { RunThisCardButton as SpendRunThisCardButton } from '../flow/RunTargetButton';
import wf from '../WorkshopFlow.module.css';
import s from './GeneratePanel.module.css';
import k from './panelKit.module.css';

/** `data-*` attributes to spread on an element (values exactly as React would get them in JSX). */
export type DataAttrs = Record<string, string | number | boolean | undefined>;
/** `data-<hook>-<name>` = value. */
const hookAttr = (hook: string, name: string, value: string | boolean = true): DataAttrs => ({ [`data-${hook}-${name}`]: value });

// ─── PanelSection ────────────────────────────────────────────────────────────────────────────────────────────────

/** A field request from a card face word (`{ nodeId, field }`), published by the panel's own request store. */
export interface FieldRequestSource {
  subscribe: (cb: () => void) => () => void;
  current: () => { nodeId: string; field: unknown } | null;
  /** The section key a field lives in. */
  sectionOf: (field: string) => string | undefined;
}
const NO_REQUESTS = { subscribe: () => () => {}, current: () => null };

/**
 * A generic field request for panels without their own (NB3 tools, Cut …): a card-face word calls
 * `requestPanelField(nodeId, field)` before focusing `[data-<hook>-param=<field>]`; the panel's sections pass
 * `{ subscribe: subscribePanelField, current: currentPanelField, sectionOf }` as `reveal`, so a FOLDED section holding
 * the field opens first (a reveal, not a remembered choice).
 */
let panelFieldRequest: { nodeId: string; field: string; at: number } | null = null;
const panelFieldListeners = new Set<() => void>();
export function requestPanelField(nodeId: string, field: string): void {
  panelFieldRequest = { nodeId, field, at: Date.now() };
  panelFieldListeners.forEach((l) => l());
}
export const currentPanelField = () => panelFieldRequest;
export function subscribePanelField(cb: () => void): () => void {
  panelFieldListeners.add(cb);
  return () => { panelFieldListeners.delete(cb); };
}

export interface PanelSectionProps {
  /** Card type: folds are remembered per type (fold Inputs on one Generate → every Generate). */
  type: string;
  /** Section key (stable; stored in the fold memory). */
  k: string;
  title: string;
  /** Open when the user never chose (first open of this card type). */
  defaultOpen?: boolean;
  /** Short count/badge on the header when open or with no summary ("3"). */
  count?: string;
  /** One line on a FOLDED header saying what the section holds. */
  summary?: string;
  /** The word in the fold tooltip: "remembered for every <typeWord> card". */
  typeWord?: string;
  /** Card-face word requests that open this section (reveal). */
  reveal?: { nodeId: string } & FieldRequestSource;
  /** Exact data attributes (Generate/Resize keep theirs). Default: `data-panel-section-*` only. */
  attrs?: { root?: DataAttrs; toggle?: DataAttrs; summary?: DataAttrs };
  children: React.ReactNode;
}

/**
 * A foldable section. Open/closed is remembered per card TYPE (`usePanelSections`), so folding a section on one card
 * folds it on every card of that type (and after a reload). A face word for one of its fields opens it (a reveal).
 */
export const PanelSection: React.FC<PanelSectionProps> = ({ type, k: key, title, defaultOpen = true, count, summary, typeWord, reveal, attrs, children }) => {
  const sections = usePanelSections(type);
  const open = sections.isOpen(key, defaultOpen);
  const bodyId = useId();
  const request = useSyncExternalStore(reveal?.subscribe ?? NO_REQUESTS.subscribe, reveal?.current ?? NO_REQUESTS.current, () => null);
  useEffect(() => {
    if (reveal && request && request.nodeId === reveal.nodeId && reveal.sectionOf(String(request.field)) === key && !open) sections.reveal(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, reveal?.nodeId, key]);
  return (
    <div className={`${wf.section} ${s.section}`} data-panel-section={key} {...attrs?.root}>
      <button type="button" className={`${wf.sectionToggle} ${s.sectionToggle}`} aria-expanded={open} aria-controls={bodyId}
        data-panel-section-toggle={key} {...attrs?.toggle} onClick={() => sections.setOpen(key, !open)}
        title={open ? `Fold ${title} (remembered for every ${typeWord ?? type} card)` : `Open ${title}`}>
        <ChevronRight size={12} aria-hidden style={{ transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 0.15s' }} />
        <span className={s.sectionTitle}>{title}</span>
        {/* A folded section says what it holds in one line ("Nano Banana 3 · 1:1 · 1K · think medium"). */}
        {!open && summary ? <small className={s.sectionSummary} {...(attrs?.summary ?? { 'data-panel-section-summary': true })}>{summary}</small>
          : count && <small className={s.sectionCount}>{count}</small>}
      </button>
      <div id={bodyId} hidden={!open} className={s.sectionBody}>{open && children}</div>
    </div>
  );
};

// ─── WhatWillBeMade ──────────────────────────────────────────────────────────────────────────────────────────────

export interface WhatWillBeMadeProps {
  hook: string;
  /** The sentence, bold ("Fit portrait to 16:9 · 2K"). */
  sentence: React.ReactNode;
  /** After " · ": "with <model>" or "free — no model". */
  tail?: React.ReactNode;
  /** A model chip beside the sentence. */
  chip?: React.ReactNode;
  /** Fact lines under the sentence; each gets `data-<hook>-<key>`. */
  facts?: { key: string; node: React.ReactNode }[];
  /** Class of a fact line (default: the kit's). */
  factClassName?: string;
  children?: React.ReactNode;
}

/** The first section's body: what one run makes, in words, before anything is spent. */
export const WhatWillBeMade: React.FC<WhatWillBeMadeProps> = ({ hook, sentence, tail, chip, facts, factClassName, children }) => (
  <>
    <div className={s.outLine} {...hookAttr(hook, 'sentence')}>
      <span><b>{sentence}</b>{tail !== undefined && tail !== null ? <>{' · '}{tail}</> : null}</span>
      {chip}
    </div>
    {(facts ?? []).map((f) => (
      <div key={f.key} className={factClassName ?? k.facts} {...hookAttr(hook, f.key)}>{f.node}</div>
    ))}
    {children}
  </>
);

// ─── Output block ────────────────────────────────────────────────────────────────────────────────────────────────

export interface OutputLineProps {
  hook: string;
  /** The last saved file (`lastSaved(versionRows(node))`). */
  last?: { name: string; where: string } | null;
  /** The next file name; empty = "no file yet". */
  next?: string;
  /** Where the next file goes, already a place word ("Project folder", a folder path). */
  where: string;
  /** Replaces "next <name>" (cards whose file names are made by the server). */
  nextText?: React.ReactNode;
  title?: string;
  id?: string;
  ariaLabel?: string;
}

/** "Saved <last> · next <name> · in <where>" — the LAST saved file, then the next name (labelled, never read as saves). */
export const OutputLine: React.FC<OutputLineProps> = ({ hook, last, next, where, nextText, title, id, ariaLabel }) => (
  <div className={s.outLine} {...hookAttr(hook, 'out')} title={title} id={id} aria-label={ariaLabel}>
    <span>
      {last && <>Saved <b {...hookAttr(hook, 'out-last')}>{last.name}</b>{placeWord(last.where) !== where ? <> in {placeWord(last.where)}</> : null} · </>}
      {nextText !== undefined ? nextText
        : next ? <>{last ? 'next' : 'Next'} <b {...hookAttr(hook, 'out-name')}>{next}</b></> : last ? 'no file yet' : 'No file yet'}
      {' · in '}<span {...hookAttr(hook, 'out-where')}>{where}</span>
    </span>
  </div>
);

export interface OutputBlockProps {
  /** The saved/next line (always first). */
  line: OutputLineProps;
  /** Format chips (+ quality). */
  format?: React.ReactNode;
  /** The file-name field (with NameTokens + NamePreview). */
  name?: React.ReactNode;
  /** Save to + folder choice. */
  saveTo?: React.ReactNode;
  /** Everything after (sub-folder, limits, refusals, notes). */
  children?: React.ReactNode;
}

/** The Output section's body, in its one order: line → format → file name → where → the rest. */
export const OutputBlock: React.FC<OutputBlockProps> = ({ line, format, name, saveTo, children }) => (
  <>
    <OutputLine {...line} />
    {format}
    {name}
    {saveTo}
    {children}
  </>
);

/** Name tokens as small chips; a click appends `{token}` to the name template. */
export const NameTokens: React.FC<{ tokens: readonly string[]; onInsert: (token: string) => void }> = ({ tokens, onInsert }) => (
  <div className={s.tokens} role="group" aria-label="Insert a name token">
    {tokens.map((t) => (
      <button key={t} type="button" className={`${s.chip} ${s.chipSmall}`} onClick={() => onInsert(t)}>{`{${t}}`}</button>
    ))}
  </div>
);

/** "→ <first> … <last> (+N more) / in <where> · never overwrites (a taken name gets _2)". */
export const NamePreview: React.FC<{
  first: string; last?: string; more?: number; where: string;
  attrs?: { root?: DataAttrs; first?: DataAttrs; last?: DataAttrs; where?: DataAttrs };
}> = ({ first, last, more, where, attrs }) => (
  <div className={s.names} {...attrs?.root}>
    <div>→ <b {...attrs?.first}>{first}</b></div>
    {last !== undefined && more ? <div>… <b {...attrs?.last}>{last}</b> <span className={s.dim}>(+{more} more)</span></div> : null}
    <div className={s.dim}>in {attrs?.where ? <span {...attrs.where}>{where}</span> : where} · never overwrites (a taken name gets _2)</div>
  </div>
);

/** The native folder dialog (owner only, `/api/expand/pick`): `pick()` → `onPicked(path)`. */
export function useFolderPicker(onPicked: (path: string) => void): { picking: boolean; note: string | null; pick: () => Promise<void> } {
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const pick = async () => {
    setPicking(true);
    setNote(null);
    try {
      const resp = await fetch('/api/expand/pick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'folder' }) });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) setNote(data.error || `The folder dialog failed (${resp.status})`);
      else if (Array.isArray(data.paths) && data.paths[0]) onPicked(data.paths[0]);
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err));
    } finally {
      setPicking(false);
    }
  };
  return { picking, note, pick };
}

/** "Choose folder…" (+ the dialog's failure). */
export const ChooseFolderRow: React.FC<{ picker: ReturnType<typeof useFolderPicker>; className?: string }> = ({ picker, className }) => (
  <div className={s.row}>
    <button type="button" className={`${wf.layerAddBtn}${className ? ` ${className}` : ''}`} aria-disabled={picker.picking || undefined}
      onClick={() => { if (!picker.picking) void picker.pick(); }}>
      {picker.picking ? <Loader2 size={11} className={wf.spin} /> : <FolderOpen size={11} />} Choose folder…
    </button>
    {picker.note && <span className={s.bad}>{picker.note}</span>}
  </div>
);

// ─── Results ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** M6: "File missing — <name>" (+ where it was). */
export const missingText = (r: Pick<VersionRow, 'name' | 'where' | 'library'>): string =>
  `File missing — ${r.name} (not in ${r.library ? 'the project folder' : r.where} any more)`;

/** "3 results · newest today 13:13" — the folded Results header. Pure. */
export function resultsSectionSummary(rows: readonly Pick<VersionRow, 'at'>[], now = Date.now()): string {
  if (!rows.length) return 'none yet';
  const newest = Math.max(...rows.map((r) => r.at || 0));
  return [`${rows.length} result${rows.length === 1 ? '' : 's'}`, newest ? `newest ${whenText(newest, now)}` : ''].filter(Boolean).join(' · ');
}

/** R17 L8 section 5: one row per version (newest first) — batch, time, file, where; click = the card shows it. */
export const ResultsList: React.FC<{ node: PipelineNode; hook?: string }> = ({ node, hook = 'gen' }) => {
  const rows = useMemo(() => versionRows(node), [node]);
  const selectVariant = usePipelineStore((st) => st.selectVariant);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  // R17 FIX M6 (BRK-07): a version whose file is gone says so (thumbnail error) instead of a blank square.
  const [missing, setMissing] = useState<ReadonlySet<string>>(() => new Set());
  if (!rows.length) return <div className={s.note} {...hookAttr(hook, 'results-empty')}>No results yet — Run selection on the toolbar makes the first one.</div>;
  const reveal = async (r: VersionRow) => {
    if (missing.has(r.id)) { setNote({ id: r.id, text: missingText(r) }); return; }
    // M7 (ADV-04): revealed where the Explorer lists it (the project folder for project saves).
    const res = await revealInExplorer({ nodeId: node.id, variantId: r.id, src: r.url });
    setNote(res.ok ? null : { id: r.id, text: res.reason === 'no-row' ? `In ${r.library ? 'the project folder' : r.where} as ${r.name} (no Explorer row lists it).` : 'Open the Explorer (left side bar) to see it.' });
  };
  return (
    <ol className={s.results} {...hookAttr(hook, 'results')} aria-label={`Results of ${node.title}`}>
      {rows.map((r) => (
        <li key={r.id} className={`${s.result} ${r.front ? s.resultFront : ''}`} {...hookAttr(hook, 'result', r.id)} data-front={r.front ? '' : undefined}>
          <button type="button" className={s.resultPick} aria-pressed={r.front} {...hookAttr(hook, 'result-pick')}
            title={r.front ? 'The card shows this one' : 'Show this one on the card'}
            onClick={() => { if (!r.front) selectVariant(node.id, r.id); }}>
            {r.url && !r.text && !missing.has(r.id)
              ? <img src={r.url} alt="" className={s.resultThumb} onError={() => setMissing((m) => new Set(m).add(r.id))} />
              : <span className={`${s.resultThumb} ${missing.has(r.id) ? s.resultThumbMissing : ''}`} aria-hidden>{missing.has(r.id) ? '?' : null}</span>}
            <span className={s.resultText}>
              <b>{r.n} / {r.of} · {batchText(r)}</b>
              <span>{whenText(r.at)}{r.w && r.h ? ` · ${r.w} × ${r.h}` : ''}</span>
              {missing.has(r.id)
                ? <span className={`${s.resultFile} ${s.resultMissing}`} {...hookAttr(hook, 'result-missing')}>{missingText(r)}</span>
                : <span className={s.resultFile}>{placeWord(r.where)} · {r.name}</span>}
            </span>
          </button>
          <button type="button" className={`${s.chip} ${s.chipSmall}`} {...hookAttr(hook, 'result-reveal')} onClick={() => { void reveal(r); }}
            aria-label={`Show ${r.name} in Explorer`} title="Show in Explorer">Show in Explorer</button>
          {note?.id === r.id && <div className={s.note} role="status">{note.text}</div>}
        </li>
      ))}
    </ol>
  );
};

// ─── Run this card ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * R19 P1 — the toolbar path for ONE card. Lane SPEND publishes `runThisCard(id)` in flow/RunTargetButton.tsx (quote +
 * Run-again confirm + approvedUsd). Loaded on click (no module cycle, server-render safe) and read duck-typed, so this
 * works before and after SPEND lands. Until then it never spends from here: it selects the card and focuses the
 * toolbar Run (which shows the price and confirms).
 */
export async function runCardThroughToolbar(nodeId: string): Promise<'ran' | 'toolbar'> {
  try {
    const mod = (await import('../flow/RunTargetButton')) as unknown as { runThisCard?: (id: string) => unknown };
    if (typeof mod.runThisCard === 'function') { await mod.runThisCard(nodeId); return 'ran'; }
  } catch { /* fall through to the toolbar */ }
  const st = usePipelineStore.getState() as unknown as { select?: (id: string | null) => void };
  st.select?.(nodeId);
  if (typeof document !== 'undefined') setTimeout(() => document.querySelector<HTMLElement>('[data-run-target]')?.focus({ preventScroll: true }), 0);
  return 'toolbar';
}

export interface RunThisCardButtonProps {
  nodeId: string;
  /** The panel's key (SPEND's button prices with it; the mounted toolbar runs with its own). */
  apiKey?: string;
  /** A reason only the panel knows (a stale mask, a cut with no shape …): aria-disabled + title, nothing is sent. */
  why?: string;
  running?: boolean;
  /** Extra data attributes (`data-nb3-run`, `data-cut-run` …) — on the wrapper; click `[data-run-this-card]`. */
  attrs?: DataAttrs;
}

/**
 * "Run this card" — the panel's only run control = lane SPEND's `RunThisCardButton` (flow/RunTargetButton.tsx): line 2 is
 * the toolbar's own quote (price / "asks first" / why not), the press goes through `runThisCard` (Run-again confirm,
 * approvedUsd). A panel-only block (`why`) shows the same focusable button, aria-disabled, with the reason.
 */
export const RunThisCardButton: React.FC<RunThisCardButtonProps> = ({ nodeId, apiKey, why, running, attrs }) => {
  if (why && !running) {
    return (
      <span className={k.runWrap} {...attrs}>
        <button type="button" className={`${wf.tbtn} ${wf.runBtn} ${wf.inspectorRun} ${k.runThis}`} data-run-this-card={nodeId}
          data-run-this-card-state="panel-blocked" aria-disabled title={why} aria-label={`Run this card — ${why}`}>
          <Play size={14} aria-hidden /> Run this card
        </button>
        <span className={k.runWhy} data-run-this-card-why>{why}</span>
      </span>
    );
  }
  return (
    <span className={k.runWrap} {...attrs}>
      <SpendRunThisCardButton nodeId={nodeId} apiKey={apiKey ?? ''} />
    </span>
  );
};
