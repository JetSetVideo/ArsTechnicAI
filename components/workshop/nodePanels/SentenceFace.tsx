// ─────────────────────────────────────────────────────────────────────────────
// R19 lane FACE (SPEC P4 · audit fixes 5 + 10): ONE sentence face for card types that are not Generate/Resize.
//
//   band     ‹Restyle› to ‹watercolor› at ‹2K› with ‹Nano Banana 3›     every word opens ONE field in the inspector;
//            (+ a failed run in one plain sentence, raw text under Details)  the model chip is read-only when only that
//                                                                            model can do the job
//   body     after a run: the result, whole (contain); before: the wired picture, whole, captioned "Before"; nothing
//            wired: the open question ("Wire a picture into Image") — grey, never red (S4)
//   strip    the R17 results strip (GenerateVersionStrip): thumbnails, time, file, Show in Explorer
// Header subtitle = the facts line (`EditSentenceSubtitle`), no price and no card Run (`withSentenceCard` → cardRun:false).
//
// Generic part: `SentenceFace` takes the words + a word-click handler + an optional model node — CUT-UI and later
// story/audio faces reuse it. `EditSentenceFace` = the 12 picture-edit tools (lib/nb3/editModes.ts `editSentence`).
// Perf (R16/R17 gate ≤ 40 ms/key at 50 cards): every store selector returns a short string, a boolean, or an existing
// reference (the wired picture URL is never copied into a key); the sentence is memoised on `node.params`.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { ImageOff, Loader2 } from 'lucide-react';
import type { NodeVariant, PipelineEdge, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useSettingsStore } from '@/stores';
import { openSettings } from '@/components/layout/shellEvents';
import { pictureUse } from '@/lib/pipeline/generatePlan';
import { cardModel, modelFailuresVersion, resizeFailure, subscribeModelFailures } from '@/lib/pipeline/runState';
import {
  editFacts, editSentence, editSentenceText, isPictureEditType, PICTURE_EDIT_FAMILY, wiredCharacterLabel,
  type EditSentenceContext, type SentenceWord,
} from '@/lib/nb3/editModes';
import type { NodePanelEntry } from './registry';
import { GenerateVersionStrip } from './GenerateVersionStrip';
import { requestPanelField } from './panelKit';
import chipStyles from './ModelChip.module.css';
import s from './SentenceFace.module.css';

export type { SentenceWord } from '@/lib/nb3/editModes';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

// ── Generic pieces (exported for other faces) ─────────────────────────────────────────────────────────────

/** One clickable word of a card sentence (≥ 24 px tall target, dotted underline; dim = default / open question). */
export function SentenceWordChip({ word, onPick }: { word: SentenceWord; onPick: (field: string) => void }) {
  if (word.plain) return <span className={s.lead} data-sentence-plain>{word.text}</span>;
  return (
    <button type="button" className={`${s.word} ${word.verb ? s.verb : ''} ${word.dim ? s.wordDim : ''}`}
      data-sentence-word={word.field} data-sentence-verb={word.verb ? '' : undefined} data-sentence-dim={word.dim ? '' : undefined}
      aria-label={word.label} title={word.label} onPointerDown={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); if (e.detail >= 2) return; onPick(word.field); }}>
      {word.text}
    </button>
  );
}

/**
 * A model that is the ONLY one able to do this card's job: drawn like the R17 ModelChip (same look, same place in the
 * sentence) but read-only — no menu, the tooltip says why.
 */
export function ReadOnlyModelChip({ name, why, className }: { name: string; why: string; className?: string }) {
  return (
    <span className={`${chipStyles.chipCard} ${s.modelFixed} ${className ?? ''}`} data-gen-model-chip="card" data-model-chip-readonly
      role="note" aria-label={`Model: ${name} — ${why}`} title={`${name} — ${why}`} tabIndex={0} onPointerDown={stop} onDoubleClick={stop}>
      <span className={chipStyles.chipName}>{name}</span>
    </span>
  );
}

export interface SentenceFailureView { text: string; details?: string; fixLabel?: string; onFix?: () => void }

/** A failed run in one plain sentence, one fix, raw text under Details (same shape as Resize/Generate). */
export function SentenceFailureLine({ f }: { f: SentenceFailureView }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className={s.failed} data-sentence-face-status="failed">
      <p className={s.failedText} title={f.text} data-sentence-failure-text>{f.text}</p>
      {(f.fixLabel || f.details) && (
        <p className={s.fixes}>
          {f.fixLabel && f.onFix && (
            <button type="button" className={s.fix} data-sentence-failure-fix onPointerDown={stop} onDoubleClick={stop}
              onClick={(e) => { e.stopPropagation(); f.onFix?.(); }} title={f.fixLabel}>{f.fixLabel}</button>
          )}
          {f.details && f.details !== f.text && (
            <button type="button" className={s.detailsBtn} data-sentence-failure-details aria-expanded={open} onPointerDown={stop} onDoubleClick={stop}
              onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>{open ? 'Hide details' : 'Details'}</button>
          )}
        </p>
      )}
      {open && f.details && <pre className={s.details} data-sentence-failure-raw>{f.details}</pre>}
    </div>
  );
}

export interface SentenceFaceProps {
  node: PipelineNode;
  active?: NodeVariant;
  words: SentenceWord[];
  onWord: (field: string) => void;
  /** Drawn after the words with its lead ("with ‹Nano Banana 3›"). */
  model?: React.ReactNode;
  modelLead?: string;
  running?: boolean;
  failure?: SentenceFailureView | null;
  /** Before a run: the picture the card will work on (an existing URL reference). */
  source?: string;
  /** Nothing to show yet: the open question + what a click opens. */
  empty?: { text: string; title: string; field: string };
  /** Extra content inside the body (overlays: CUT-UI's cut lines). */
  children?: React.ReactNode;
  /** Draw the results strip (default true). `compact` keeps the thumbnails and the send switch. */
  strip?: boolean | 'compact';
  /** `data-*` hook prefix stays `sentence`; this names the face kind for walks ("edit", "cut"). */
  kind?: string;
}

/** The generic sentence face. Pure view: the caller computes words, failure and the source picture. */
export function SentenceFace({ node, active, words, onWord, model, modelLead = 'with', running, failure, source, empty, children, strip = true, kind = 'edit' }: SentenceFaceProps) {
  const result = active?.image ? active : undefined;
  const [broken, setBroken] = React.useState<string | null>(null);
  const shown = result?.image ?? source;
  const state = running ? 'running' : failure ? 'failed' : result ? 'result' : source ? 'planned' : 'empty';
  return (
    <div className={s.face} data-sentence-face={kind} data-gen-face-like data-node-id={node.id} data-sentence-face-state={state}>
      <div className={s.band}>
        <p className={s.sentence} data-sentence-face-sentence aria-label={sentenceAria(words, modelLead, model)}>
          <span className={s.badgeRoom} aria-hidden />
          {words.map((w, i) => (
            <React.Fragment key={`${w.field}:${i}`}>
              {w.lead && <><span className={s.lead}>{w.lead}</span>{' '}</>}
              <SentenceWordChip word={w} onPick={onWord} />{' '}
            </React.Fragment>
          ))}
          {model && (
            <span className={s.group} data-sentence-model-group>
              {modelLead && <span className={s.lead}>{modelLead}</span>}{' '}{model}
            </span>
          )}
          {running && <Loader2 size={12} className={s.spin} aria-label="Running" />}
        </p>
        {failure && !running && <SentenceFailureLine f={failure} />}
      </div>
      <div className={s.body}>
        {shown && broken !== shown ? (
          <div className={s.stage}>
            <img className={`${s.picture} ${result ? '' : s.before}`} src={shown} alt={result ? `${node.title} result` : `${node.title} — the wired picture`}
              draggable={false} data-sentence-face-picture={result ? 'result' : 'source'}
              onError={() => setBroken(shown)} onLoad={() => { if (broken === shown) setBroken(null); }} />
            {!result && <span className={s.beforeTag} data-sentence-face-before>Before — the wired picture</span>}
            {children}
          </div>
        ) : shown ? (
          <div className={s.cantShow} data-sentence-face-cant-show>
            <ImageOff size={16} aria-hidden />
            <span>Can't show this picture here — its file may have moved</span>
          </div>
        ) : empty ? (
          <button type="button" className={s.empty} data-sentence-face-empty onPointerDown={stop} onDoubleClick={stop}
            onClick={(e) => { e.stopPropagation(); onWord(empty.field); }} title={empty.title}>
            <ImageOff size={16} aria-hidden />
            <span>{empty.text}</span>
          </button>
        ) : null}
      </div>
      {strip ? <GenerateVersionStrip node={node} compact={strip === 'compact'} /> : null}
    </div>
  );
}

function sentenceAria(words: SentenceWord[], lead: string, model: React.ReactNode): string {
  const text = editSentenceText({ words });
  return model ? `${text} ${lead} the model shown` : text;
}

// ── Word → inspector field ────────────────────────────────────────────────────────────────────────────────

/** Panels that do not mark their fields with `data-nb3-param`: where each sentence word lands. */
const FIELD_SELECTORS: Record<string, Record<string, string[]>> = {
  'light-room': { setup: ['[data-light-setup]'], lightPresets: ['[data-light-preset]', '[data-light-matrix-axis]'], lights: ['[data-light-setup]'] },
  'camera-angle': { angles: ['[data-camera-row]', '[data-camera-preset]'], subject: ['[data-camera-preset]'] },
};

/** Open the card's inspector on Params and focus the field a word names (retries while the panel mounts). */
export function openSentenceField(node: Pick<PipelineNode, 'id' | 'type'>, field: string): void {
  usePipelineStore.getState().openInspectorTab(node.id, 'params');
  if (field) requestPanelField(node.id, field); // R19 KIT: a folded panel section holding the field opens first
  if (typeof document === 'undefined' || !field) return;
  const selectors = [`[data-nb3-param="${field}"]`, ...(FIELD_SELECTORS[node.type]?.[field] ?? [])];
  let tries = 0;
  const look = () => {
    tries += 1;
    let el: HTMLElement | null = null;
    for (const sel of selectors) { el = document.querySelector<HTMLElement>(sel); if (el) break; }
    if (el) {
      el.scrollIntoView({ block: 'center' });
      const target = el.matches('input, select, textarea, button') ? el
        : el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('input, select, textarea, button');
      target?.focus({ preventScroll: true });
      return;
    }
    if (tries < 12) setTimeout(look, 50);
  };
  setTimeout(look, 30);
}

// ── The 12 picture-edit tools ─────────────────────────────────────────────────────────────────────────────

const NOTE_PORT: Record<string, string> = { 'nb3-edit': 'prompt', 'nb3-svg': 'prompt' };

/**
 * Graph facts as ONE short string (zustand compares by value → no re-render while typing elsewhere):
 * "<wired>|<used>|<masked 0/1>|<wired text 0/1>|<source node id>|<source variant id>".
 */
export function editContextKey(nodeId: string, type: string, nodes: readonly PipelineNode[], edges: readonly PipelineEdge[]): string {
  let image: PipelineEdge | undefined;
  let masked = 0;
  let text = 0;
  let imageWires = 0;
  const notePort = NOTE_PORT[type];
  for (const e of edges) {
    if (e.to !== nodeId) continue;
    if (e.toPort === 'image') { imageWires += 1; if (!image) image = e; }
    else if (e.toPort === 'mask') masked = 1;
    else if (notePort && e.toPort === notePort) text = 1;
  }
  const cast = encodeURIComponent(wiredCharacterLabel(nodeId, nodes, edges));
  if (!image) return `0|0|${masked}|${text}|||${cast}`;
  const src = nodes.find((n) => n.id === image!.from);
  const v = src ? (src.variants.find((x) => x.id === src.activeVariantId) ?? src.variants[0]) : undefined;
  let wired = 0;
  let used = 0;
  const pictured = src?.variants.filter((x) => !!x.image).length ?? 0;
  if (pictured > 1 || imageWires > 1) {
    const use = pictureUse(nodeId, nodes as PipelineNode[], edges as PipelineEdge[], 'image');
    wired = use ? use.wired : pictured > 0 ? 1 : 0;
    used = use ? use.used : wired;
  } else { wired = pictured; used = pictured; }
  return `${wired}|${used}|${masked}|${text}|${src?.id ?? ''}|${v?.image ? v.id : ''}|${cast}`;
}

function parseContext(key: string): EditSentenceContext & { srcId: string; variantId: string } {
  const [w, u, m, t, srcId = '', variantId = '', cast = ''] = key.split('|');
  let wiredCharacter = '';
  try { wiredCharacter = decodeURIComponent(cast); } catch { wiredCharacter = cast; }
  return { wired: Number(w) || 0, used: Number(u) || 0, masked: m === '1', wiredText: t === '1', srcId, variantId, ...(wiredCharacter ? { wiredCharacter } : {}) };
}

function useEditContext(node: PipelineNode) {
  const key = usePipelineStore((st) => editContextKey(node.id, node.type, st.nodes, st.edges));
  const ctx = React.useMemo(() => parseContext(key), [key]);
  // The picture URL: an existing string reference (a data URL is never copied into a selector key).
  const source = usePipelineStore((st) => {
    if (!ctx.srcId || !ctx.variantId) return undefined;
    return st.nodes.find((n) => n.id === ctx.srcId)?.variants.find((v) => v.id === ctx.variantId)?.image;
  });
  return { ctx, source };
}

const useWorkshopKey = (): string => useSettingsStore((st) => st.settings?.aiProvider?.apiKeys?.GOOGLE_IMAGEN || st.settings?.aiProvider?.apiKey || '');

/** Plan errors are already plain sentences ("Wire a picture into the Image input first.") — show them as they are. */
const PLAIN_ERROR_RE = /^(Wire a picture|Say what|Describe|Name at least one|Pick a new|Pick |Add your Google API key)/i;

/** A failed edit run in one plain sentence (runState's shared wording for key / quota / server / model failures). */
export function editFailureView(node: PipelineNode, apiKey?: string): SentenceFailureView | null {
  if (node.status !== 'error' || !node.error) return null;
  const raw = node.error.trim();
  const first = raw.split('\n')[0];
  const field = () => openSentenceField(node, '');
  if (PLAIN_ERROR_RE.test(first) && first.length <= 140) {
    return { text: first.replace(/\.$/, ''), details: raw !== first ? raw : undefined, fixLabel: /API key/i.test(first) ? 'Open Settings' : 'Open settings',
      onFix: /API key/i.test(first) ? () => openSettings('models') : field };
  }
  const f = resizeFailure(node, { apiKey: apiKey || undefined });
  const fixLabel = f.kind === 'key' || f.kind === 'model' ? 'Open Settings' : undefined;
  return { text: f.text, details: f.details || raw, fixLabel, onFix: fixLabel ? () => openSettings('models') : undefined };
}

const NB3_WHY = 'the only model that can do this edit; nothing to choose';

/** The face of the 12 picture-edit tools (Edit a part … Layered SVG). */
export function EditSentenceFace({ node, active }: { node: PipelineNode; active?: NodeVariant }) {
  const { ctx, source } = useEditContext(node);
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const apiKey = useWorkshopKey();
  React.useSyncExternalStore(subscribeModelFailures, modelFailuresVersion, modelFailuresVersion);
  const sentence = React.useMemo(() => editSentence(node.type, node.params, ctx), [node.type, node.params, ctx]);
  const model = cardModel(node);
  const failure = running ? null : editFailureView(node, apiKey);
  const onWord = React.useCallback((field: string) => openSentenceField(node, field), [node]);
  if (!sentence) return null;
  return (
    <SentenceFace
      node={node} active={active} words={sentence.words} onWord={onWord} running={running} failure={failure}
      source={source}
      model={model ? <ReadOnlyModelChip name={model.short} why={NB3_WHY} /> : undefined}
      empty={{ text: 'Wire a picture into Image', title: 'Drag a wire from a picture card into this card\'s Image input', field: '' }}
    />
  );
}

/** Header subtitle of the 12 tools = the facts line ("1 picture in → 1 picture · thinking medium"), never a price. */
export function EditSentenceSubtitle({ node, className }: { node: PipelineNode; className?: string }) {
  const key = usePipelineStore((st) => editContextKey(node.id, node.type, st.nodes, st.edges));
  const running = usePipelineStore((st) => st.runningNodeIds.includes(node.id));
  const facts = React.useMemo(() => editFacts(node.type, node.params, parseContext(key)), [node.type, node.params, key]);
  const pct = typeof node.progress === 'number' ? ` ${Math.round(node.progress * 100)}%` : '';
  const text = running ? `Running${pct}… · ${facts}` : facts;
  const warn = /^Uses 1 of/.test(facts);
  return (
    <div className={`${className ?? ''} ${warn ? s.factsWarn : ''}`} title={text} data-card-subtitle={running ? 'running' : 'facts'} data-sentence-facts>
      {text}
    </div>
  );
}

/**
 * R19 FIX ADV-10 (warnings short form): a header facts line whose warning is never cut off — the facts shrink with an
 * ellipsis, the SHORT warning ("⚠ pieces ±1 px") stays whole after them; the tooltip holds the full text.
 */
export function FactsLine({ facts, warning, full, className, hook }: { facts: string; warning?: string | null; full: string; className?: string; hook?: Record<string, string> }) {
  return (
    <div className={className} title={full} data-card-subtitle="facts" {...hook}
      style={warning ? { display: 'flex', gap: 4, alignItems: 'baseline', minWidth: 0 } : undefined}>
      {warning ? (
        <>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} data-facts-head>{facts}</span>
          <span className={s.factsWarn} style={{ flex: '0 0 auto', whiteSpace: 'nowrap' }} data-facts-warning>· ⚠ {warning}</span>
        </>
      ) : facts}
    </div>
  );
}

// ── Registry entry (P4: no card Run, the face in the preview, facts subtitle) ─────────────────────────────

export const SENTENCE_FACE_TYPES: ReadonlySet<string> = new Set<string>(PICTURE_EDIT_FAMILY);

const merged = new WeakMap<object, NodePanelEntry>();
const bare = new Map<string, NodePanelEntry>();
/**
 * The registry entry of a picture-edit card with the sentence face + facts subtitle + `cardRun: false`, whatever its
 * panel module registered (Nb3NodePanels / EditNodePanels / LightRoom / CameraAngle — one registrar each, never a
 * second one). Other types pass through unchanged. Memoised per entry (stable identity for React).
 */
export function withSentenceCard(type: string, entry: NodePanelEntry | undefined): NodePanelEntry | undefined {
  if (!isPictureEditType(type)) return entry;
  if (!entry) {
    let hit = bare.get(type);
    if (!hit) { hit = { Panel: () => null, Card: EditSentenceFace, Subtitle: EditSentenceSubtitle, cardRun: false }; bare.set(type, hit); }
    return hit;
  }
  let hit = merged.get(entry);
  if (!hit) {
    hit = { ...entry, Card: entry.Card ?? EditSentenceFace, Subtitle: entry.Subtitle ?? EditSentenceSubtitle, cardRun: false };
    merged.set(entry, hit);
  }
  return hit;
}

export default SentenceFace;
