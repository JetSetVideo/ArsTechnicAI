// R17 lane FACE (GX-7 / L7) — the Generate card's results: a strip of thumbnails (newest first; click = show that
// picture on the card, one undo step "Picked version n of <card>") and one line about the shown picture: batch n of
// m, date + time, Library/folder, file name, and "Show in Explorer". Rows come from the pure `versionRows(node)`
// (lib/pipeline/versionInfo.ts — the panel's Results section reads the same rows). Mouse AND keyboard: every
// thumbnail is a button (the hover scrubber had no keyboard path). No fetch, no paid call.
import React from 'react';
import { FolderSearch, FileText, ImageOff } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { batchText, isFileMissing, missingFilesVersion, missingText, noteFileMissing, subscribeMissingFiles, versionRows, whenText, type VersionRow } from '@/lib/pipeline/versionInfo';
import { nameParts } from '@/lib/files/outputName';
import { revealInExplorer } from '@/components/layout/explorerReveal';
import s from './GenerateVersionStrip.module.css';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * R17 FIX M6 (ADV-03): a file name with a MIDDLE ellipsis — the head may be cut ("R17-ADV-sandb…"), the tail that tells
 * sibling files apart ("_4.png", "_1_2.webp") is always drawn. The full name stays in the text (copy, screen readers).
 */
export function MidName({ name, className, ...rest }: { name: string; className?: string } & Record<`data-${string}`, unknown>) {
  const { head, tail } = nameParts(name);
  return (
    // min width = the tail + a little head (ch ≈ one character): the tail is never clipped, the head shrinks first.
    <span className={`${s.mid} ${className ?? ''}`} title={name} style={{ minWidth: `${tail.length + (head ? 2 : 0)}ch` }} {...rest}>
      {head && <span className={s.midHead}>{head}</span>}
      <span className={s.midTail}>{tail}</span>
    </span>
  );
}

/** Accessible name of a thumbnail: "Version 2 of 3 — Batch 2 of 2, today 11:52, Library, Paris_1.png". */
export function thumbLabel(r: VersionRow, now = Date.now()): string {
  return `Version ${r.n} of ${r.of} — ${batchText(r)}, ${whenText(r.at, now)}, ${r.where}, ${r.name}${r.front ? ' (shown)' : ''}`;
}

export function GenerateVersionStrip({ node, compact = false }: { node: PipelineNode; compact?: boolean }) {
  // Rows depend on versions + the front id only (cheap; n ≤ 24) — never on positions or params.
  const rows = React.useMemo(() => versionRows(node), [node.variants, node.activeVariantId]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useSyncExternalStore(subscribeMissingFiles, missingFilesVersion, missingFilesVersion);
  const [note, setNote] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!note) return undefined;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  if (!rows.length) return null;
  // Compact (Cut): the sentence and the thumbnails already name the pieces. The file line and Show in Explorer live in the panel.
  if (compact && rows.length < 2) return null;
  const shown = rows.find((r) => r.front) ?? rows[0];
  const pictured = rows.filter((r) => !r.text).length;
  const all = !!node.outputAll;
  const when = whenText(shown.at);
  const info = [batchText(shown), when].filter(Boolean).join(' · ');
  const sug = node.variants.find((v) => v.id === shown.id)?.meta?.searchSuggestions;
  const suggestions = typeof sug === 'string' && sug ? sug : undefined;

  const pick = (r: VersionRow) => {
    if (r.front) return;
    usePipelineStore.getState().selectVariant(node.id, r.id);
  };
  const shownMissing = !shown.text && isFileMissing(shown.url);
  const reveal = async () => {
    if (shownMissing) { setNote(`${missingText(shown.name)} — it is no longer in ${shown.library ? 'the project folder' : shown.where}.`); return; }
    const res = await revealInExplorer({ nodeId: node.id, variantId: shown.id, src: shown.url });
    if (!res.ok) {
      setNote(shown.library
        ? `Not listed in the Explorer — kept in the project folder as ${shown.name}`
        : `Not listed in the Explorer — saved in ${shown.where} as ${shown.name}`);
    } else setNote(null);
  };

  // R17 FIX M8 (ADV-10): the switch says what it does — the OUTPUT WIRE sends this picture or all N (not what is shown).
  const sends = pictured > 1 && (
    <span className={s.switch} role="group" aria-label={`The output wire sends: this picture or all ${pictured}`}
      title={`What the output wire sends to the next card: only the picture shown here, or all ${pictured} (the next AI card then runs once per picture)`}>
      <span className={s.switchLead} aria-hidden>Sends</span>
      <button type="button" data-output-mode="one" aria-pressed={!all} aria-label="Send this picture to the next card"
        title="Send this picture — the output wire carries only the picture shown on the card"
        onClick={() => usePipelineStore.getState().setOutputAll(node.id, false)}>this</button>
      <button type="button" data-output-mode="all" aria-pressed={all} aria-label={`Send all ${pictured} pictures to the next card`}
        title={`Send all ${pictured} — the output wire carries every picture; the next AI card runs once per picture`}
        onClick={() => usePipelineStore.getState().setOutputAll(node.id, true)}>all {pictured}</button>
    </span>
  );

  return (
    <div className={s.strip} data-gen-versions={rows.length} onPointerDown={stop} onDoubleClick={stop} onClick={stop}>
      {rows.length > 1 && (
        <div className={s.row}>
          <div className={s.thumbs} role="group" aria-label={`${rows.length} results, newest first`}>
            {rows.map((r) => (
              <button key={r.id} type="button" className={s.thumb} data-gen-version={r.n} data-front={r.front ? '1' : '0'}
                data-missing={!r.text && isFileMissing(r.url) ? '1' : undefined}
                aria-pressed={r.front} aria-label={!r.text && isFileMissing(r.url) ? `${thumbLabel(r)} — ${missingText(r.name)}` : thumbLabel(r)}
                title={!r.text && isFileMissing(r.url) ? `${missingText(r.name)}\n${thumbLabel(r)}` : thumbLabel(r)} onClick={() => pick(r)}>
                {r.text || !r.url ? <FileText size={12} aria-hidden />
                  : isFileMissing(r.url) ? <ImageOff size={12} aria-hidden />
                  : <img src={r.url} alt="" draggable={false} loading="lazy" onError={() => noteFileMissing(r.url, true)} onLoad={() => noteFileMissing(r.url, false)} />}
              </button>
            ))}
          </div>
          {sends}
        </div>
      )}
      {!compact && (
        <div className={s.row}>
          <p className={s.info} data-gen-version-info title={`${rows.length > 1 ? `Version ${shown.n} of ${shown.of} · ` : ''}${info} · ${shown.where} · ${shown.name}${shown.path ? `\n${shown.path}` : ''}`}>
            <span className={s.meta}>{info}</span>
            {shownMissing ? (
              <span className={`${s.name} ${s.missing}`} data-gen-version-name data-gen-version-missing>
                <span className={s.where}>File missing — </span><MidName name={shown.name} />
              </span>
            ) : (
              <span className={s.name} data-gen-version-name><span className={s.where}>{shown.where} · </span><MidName name={shown.name} /></span>
            )}
          </p>
          <button type="button" className={s.reveal} data-gen-reveal onClick={() => { void reveal(); }}
            aria-label={`Show ${shown.name} in the Explorer`} title={`Show ${shown.name} in the Explorer (left panel)`}>
            <FolderSearch size={12} aria-hidden />
            <span>Show in Explorer</span>
          </button>
        </div>
      )}
      {!compact && note && <p className={s.note} role="status" data-gen-reveal-note>{note}</p>}
      {suggestions && (
        // R17 integrate (OPTIONS P4): Google requires showing its search suggestions with grounded results [IG].
        // Its HTML runs in a sandboxed frame: no scripts, no access to the app; links open in a new tab.
        <iframe className={s.suggestions} data-gen-search-suggestions title="Google Search suggestions for this picture"
          sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank">${suggestions}`} />
      )}
    </div>
  );
}

export default GenerateVersionStrip;
