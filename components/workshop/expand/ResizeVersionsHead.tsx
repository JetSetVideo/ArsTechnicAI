// R18 lane PANEL (N7): "Last saved" lives at the head of the Versions tab (it left the Params panel).
// "Last saved <file> in <place> · Show in Explorer" from versionRows/lastSaved (the same rows Generate's Results use);
// when the saved picture cannot be shown here, the reason (N1/F5) instead of a broken image.
import React, { useEffect, useMemo, useState } from 'react';
import type { PipelineNode } from '@/types/pipeline';
import { lastSaved, versionRows } from '@/lib/pipeline/versionInfo';
import { placeWord, revealInExplorer } from '@/components/layout/explorerReveal';
import { cantShowText } from './frameRules';
import wf from '../WorkshopFlow.module.css';
import styles from './ExpandFields.module.css';

/** Pure: the head line ("Last saved X in Y"), or null before the first save. */
export function lastSavedLine(node: Pick<PipelineNode, 'variants' | 'activeVariantId'>): { text: string; name: string; where: string; id: string; url?: string; path?: string } | null {
  const rows = versionRows(node);
  const last = lastSaved(rows);
  const row = rows.find((r) => !r.text);
  if (!last || !row) return null;
  const where = placeWord(last.where);
  return { text: `Last saved ${last.name} in ${where}`, name: last.name, where, id: row.id, url: row.url, path: row.path };
}

export const ResizeVersionsHead: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const line = useMemo(() => lastSavedLine(node), [node]);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const url = line?.url;
  useEffect(() => {
    setReason(null);
    setNote(null);
    if (!url || typeof Image === 'undefined') return;
    let alive = true;
    const img = new Image();
    img.onerror = () => {
      void fetch(url).then(async (r) => {
        const j = r.ok ? null : await r.json().catch(() => null) as { error?: string } | null;
        if (alive) setReason(j?.error ?? (r.ok ? 'the browser could not read the picture' : `the app answered ${r.status}`));
      }).catch(() => { if (alive) setReason('the app could not be reached'); });
    };
    img.src = url;
    return () => { alive = false; };
  }, [url]);
  if (!line) return null;
  return (
    <div className={styles.summary} role="status" data-resize-last-saved title={line.path ?? line.name}>
      <div><b>Last saved</b> {line.name} <span>in {line.where}</span></div>
      {reason !== null && <div className={styles.cropNote} data-resize-last-cant>{cantShowText(reason)}</div>}
      <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} style={{ marginTop: 4 }} data-resize-last-reveal
        aria-label={`Show ${line.name} in Explorer`} title="Show in Explorer"
        onClick={() => { void revealInExplorer({ nodeId: node.id, variantId: line.id, src: line.url }).then((r) => setNote(r.ok ? null : 'Open the Explorer (left side bar) to see it.')); }}>
        Show in Explorer
      </button>
      {note && <div>{note}</div>}
    </div>
  );
};
