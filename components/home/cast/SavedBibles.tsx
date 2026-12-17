// R14 lane STUDIO-BRIDGE — saved Character Bibles (CB-12; the old “Asset Pack”): files in public/generated, listed
// for this owner, loadable back into the studio (and from there into any project), deletable.
import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatHeight } from '@/lib/bible';
import type { SavedBible, SavedBibleSummary } from '@/lib/assets/bibleFiles';
import { deleteSavedBible, listSavedBibles, loadSavedBible } from './studioBridge';
import styles from './Cast.module.css';

export interface SavedBiblesProps {
  /** Bumped by the parent after a save, to refresh the list. */
  version: number;
  onLoad: (saved: SavedBible) => void;
  onError: (message: string) => void;
}

export function SavedBibles({ version, onLoad, onError }: SavedBiblesProps) {
  const [list, setList] = useState<SavedBibleSummary[] | null>(null);

  const refresh = useCallback(async () => {
    try { setList(await listSavedBibles()); } catch (err) { onError(err instanceof Error ? err.message : 'Could not list saved bibles'); }
  }, [onError]);

  const load = async (id: string) => {
    try { onLoad(await loadSavedBible(id)); } catch (err) { onError(err instanceof Error ? err.message : 'Could not load the bible'); }
  };

  const remove = async (row: SavedBibleSummary) => {
    if (!window.confirm(`Delete the saved bible “${row.name}”? Its pictures and voices stay in the library.`)) return;
    try { await deleteSavedBible(row.id); await refresh(); } catch (err) { onError(err instanceof Error ? err.message : 'Could not delete'); }
  };

  useEffect(() => { void refresh(); }, [refresh, version]);

  if (!list) return <span className={styles.savedMeta}>Loading saved bibles…</span>;
  if (list.length === 0) return <span className={styles.savedMeta}>No saved bibles yet. “Save bible” stores this character’s pictures, voices and fields as files.</span>;
  return (
    <ul className={styles.saved} aria-label="Saved bibles" data-saved-bibles>
      {list.map((row) => (
        <li key={row.id} className={styles.savedRow} data-saved-bible={row.id}>
          {row.hero ? <img className={styles.savedThumb} src={row.hero} alt="" /> : <span className={styles.savedThumb} aria-hidden="true" />}
          <span className={styles.savedName}>{row.name}</span>
          <span className={styles.savedMeta}>
            {row.refs} picture{row.refs === 1 ? '' : 's'} · {row.voices} voice{row.voices === 1 ? '' : 's'}{row.heightCm ? ` · ${formatHeight(row.heightCm)}` : ''}{row.scope === 'project' ? ' · saved in a project' : ' · library'}
          </span>
          <button type="button" className="gn-btn" data-variant="ghost" data-size="sm" onClick={() => void load(row.id)} aria-label={`Load saved bible ${row.name}`} title={`Load saved bible ${row.name}`} data-saved-bible-load>Load</button>
          <button type="button" className={styles.iconBtn} aria-label={`Delete saved bible ${row.name}`} title={`Delete saved bible ${row.name}`} onClick={() => void remove(row)}>
            <Trash2 size={13} />
          </button>
        </li>
      ))}
    </ul>
  );
}
