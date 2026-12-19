// R17 lane FACE (GX-7 / L7) — the Generate card's results: a strip of thumbnails (newest first; click = show that
// picture on the card, one undo step "Picked version n of <card>") and one line about the shown picture: batch n of
// m, date + time, Library/folder, file name, and "Show in Explorer". Rows come from the pure `versionRows(node)`
// (lib/pipeline/versionInfo.ts — the panel's Results section reads the same rows). Mouse AND keyboard: every
// thumbnail is a button (the hover scrubber had no keyboard path). No fetch, no paid call.
import React from 'react';
import { FolderSearch, FileText } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { batchText, versionRows, whenText, type VersionRow } from '@/lib/pipeline/versionInfo';
import { revealInExplorer } from '@/components/layout/explorerReveal';
import s from './GenerateVersionStrip.module.css';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Accessible name of a thumbnail: "Version 2 of 3 — Batch 2 of 2, today 11:52, Library, Paris_1.png". */
export function thumbLabel(r: VersionRow, now = Date.now()): string {
  return `Version ${r.n} of ${r.of} — ${batchText(r)}, ${whenText(r.at, now)}, ${r.where}, ${r.name}${r.front ? ' (shown)' : ''}`;
}

export function GenerateVersionStrip({ node }: { node: PipelineNode }) {
  // Rows depend on versions + the front id only (cheap; n ≤ 24) — never on positions or params.
  const rows = React.useMemo(() => versionRows(node), [node.variants, node.activeVariantId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [note, setNote] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!note) return undefined;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);
  if (!rows.length) return null;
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
  const reveal = async () => {
    const res = await revealInExplorer({ nodeId: node.id, variantId: shown.id, src: shown.url });
    if (!res.ok) {
      setNote(shown.library
        ? `Not listed in the Explorer — kept in the Library as ${shown.name}`
        : `Not listed in the Explorer — saved in ${shown.where} as ${shown.name}`);
    } else setNote(null);
  };

  const sends = pictured > 1 && (
    <span className={s.switch} role="group" aria-label="What the wire sends" title="What the output wire sends to the next card">
      <button type="button" data-output-mode="one" aria-pressed={!all} title="The output sends only the shown picture"
        onClick={() => usePipelineStore.getState().setOutputAll(node.id, false)}>This one</button>
      <button type="button" data-output-mode="all" aria-pressed={all} title="The output sends every picture: the next AI card runs once per picture"
        onClick={() => usePipelineStore.getState().setOutputAll(node.id, true)}>All {pictured}</button>
    </span>
  );

  return (
    <div className={s.strip} data-gen-versions={rows.length} onPointerDown={stop} onDoubleClick={stop} onClick={stop}>
      {rows.length > 1 && (
        <div className={s.row}>
          <div className={s.thumbs} role="group" aria-label={`${rows.length} results, newest first`}>
            {rows.map((r) => (
              <button key={r.id} type="button" className={s.thumb} data-gen-version={r.n} data-front={r.front ? '1' : '0'}
                aria-pressed={r.front} aria-label={thumbLabel(r)} title={thumbLabel(r)} onClick={() => pick(r)}>
                {r.text || !r.url ? <FileText size={12} aria-hidden /> : <img src={r.url} alt="" draggable={false} loading="lazy" />}
              </button>
            ))}
          </div>
          {sends}
        </div>
      )}
      <div className={s.row}>
        <p className={s.info} data-gen-version-info title={`${rows.length > 1 ? `Version ${shown.n} of ${shown.of} · ` : ''}${info} · ${shown.where} · ${shown.name}${shown.path ? `\n${shown.path}` : ''}`}>
          <span className={s.meta}>{info}</span>
          <span className={s.name} data-gen-version-name><span className={s.where}>{shown.where} · </span>{shown.name}</span>
        </p>
        <button type="button" className={s.reveal} data-gen-reveal onClick={() => { void reveal(); }}
          aria-label={`Show ${shown.name} in the Explorer`} title={`Show ${shown.name} in the Explorer (left panel)`}>
          <FolderSearch size={12} aria-hidden />
          <span>Show in Explorer</span>
        </button>
      </div>
      {note && <p className={s.note} role="status" data-gen-reveal-note>{note}</p>}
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
