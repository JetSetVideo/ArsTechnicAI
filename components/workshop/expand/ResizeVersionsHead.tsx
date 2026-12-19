// R18 lane PANEL (N7): "Last saved" lives at the head of the Versions tab (it left the Params panel).
// "Last saved <file> in <place> · Show in Explorer" from versionRows/lastSaved (the same rows Generate's Results use);
// when the saved picture cannot be shown here, the reason (N1/F5) instead of a broken image.
// R18 FIX O9 (ADV-03): a reveal that finds no row says the strip's honest sentence (`revealMissText`), never "Open the
// Explorer" while it is open; a pre-R18 file offers SAFE's "Show it here" (registers that one file).
import React, { useEffect, useMemo, useState } from 'react';
import type { PipelineNode } from '@/types/pipeline';
import { lastSaved, versionRows } from '@/lib/pipeline/versionInfo';
import { placeWord, revealInExplorer, revealMissText } from '@/components/layout/explorerReveal';
import { useUserStore } from '@/stores/userStore';
import { savedFileOfUrl, savedPictureStatus, showItHere, SAVED_BEFORE_REASON } from '@/lib/files/showItHere';
import { cantShowText } from './frameRules';
import wf from '../WorkshopFlow.module.css';
import styles from './ExpandFields.module.css';

/** Pure: the head line ("Last saved X in Y"), or null before the first save. */
export function lastSavedLine(node: Pick<PipelineNode, 'variants' | 'activeVariantId'>): { text: string; name: string; where: string; id: string; url?: string; path?: string; library?: boolean } | null {
  const rows = versionRows(node);
  const last = lastSaved(rows);
  const row = rows.find((r) => !r.text);
  if (!last || !row) return null;
  const where = placeWord(last.where);
  return { text: `Last saved ${last.name} in ${where}`, name: last.name, where, id: row.id, url: row.url, path: row.path, library: row.library };
}

export const ResizeVersionsHead: React.FC<{ node: PipelineNode }> = ({ node }) => {
  const line = useMemo(() => lastSavedLine(node), [node]);
  const [reason, setReason] = useState<string | null>(null);
  const [canRegister, setCanRegister] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const projectId = useUserStore((st) => (st.currentProject as { id?: string } | null | undefined)?.id);
  const url = line?.url;
  const file = savedFileOfUrl(url);
  useEffect(() => {
    setReason(null);
    setNote(null);
    setCanRegister(false);
    if (!url || typeof Image === 'undefined') return;
    let alive = true;
    const img = new Image();
    img.onerror = () => {
      if (file) {
        void savedPictureStatus(file, { projectId, nodeId: node.id, versionId: line?.id }).then((st) => {
          if (!alive || st.ok) return;
          setReason(st.reason);
          setCanRegister(!!st.canRegister);
        });
        return;
      }
      void fetch(url).then(async (r) => {
        const j = r.ok ? null : await r.json().catch(() => null) as { error?: string } | null;
        if (alive) setReason(j?.error ?? (r.ok ? 'the browser could not read the picture' : `the app answered ${r.status}`));
      }).catch(() => { if (alive) setReason('the app could not be reached'); });
    };
    img.src = url;
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  if (!line) return null;
  const show = async () => {
    if (!file) return;
    const r = await showItHere(file, { projectId, nodeId: node.id, versionId: line.id });
    if (r.ok) { setReason(null); setCanRegister(false); setNote('Shown here from now on.'); } else setNote(r.reason);
  };
  return (
    <div className={styles.summary} role="status" data-resize-last-saved title={line.path ?? line.name}>
      <div><b>Last saved</b> {line.name} <span>in {line.where}</span></div>
      {reason !== null && <div className={styles.cropNote} data-resize-last-cant>{cantShowText(canRegister ? SAVED_BEFORE_REASON : reason)}</div>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
        {canRegister && (
          <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-last-show-here onClick={() => { void show(); }}
            title="Let this app show this one file (it was saved by an older version)">Show it here</button>
        )}
        <button type="button" className={`${wf.layerAddBtn} ${styles.editorBtn}`} data-resize-last-reveal
          aria-label={`Show ${line.name} in Explorer`} title="Show in Explorer"
          onClick={() => { void revealInExplorer({ nodeId: node.id, variantId: line.id, src: line.url }).then((r) => setNote(r.ok ? null : revealMissText(line))); }}>
          Show in Explorer
        </button>
      </div>
      {note && <div data-resize-last-note>{note}</div>}
    </div>
  );
};
