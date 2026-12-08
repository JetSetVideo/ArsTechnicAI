/**
 * ReferencePicker — attach up to MAX_REFERENCE_ASSETS image assets to the quick-create prompt (split out of DashboardLayout).
 */
import React, { memo, useCallback, useMemo, useState } from 'react';
import { Image as ImageIcon, ChevronDown, X } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useFileStore } from '../../stores/fileStore';
import { useToastStore } from '../../stores/toastStore';
import type { ImageAsset } from '../../types';
import { useHomeStore, patchHome } from './homeStore';
import { MAX_REFERENCE_ASSETS, getReferenceImageUrl } from './homeConstants';
import { useDismiss } from './useDismiss';

export function useSelectedReferences(): ImageAsset[] {
  const ids = useHomeStore((s) => s.referenceAssetIds);
  const getAsset = useFileStore((s) => s.getAsset);
  return useMemo(
    () => ids.map((id) => getAsset(id)).filter((a): a is ImageAsset => !!a && a.type === 'image'),
    [ids, getAsset],
  );
}

export const ReferencePicker = memo(function ReferencePicker() {
  const ids = useHomeStore((s) => s.referenceAssetIds);
  const fileAssets = useFileStore((s) => s.assets);
  const addToast = useToastStore((s) => s.addToast);
  const selected = useSelectedReferences();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, '[data-ref-drop]', close);

  const imageAssets = useMemo(
    () => Array.from(fileAssets.values()).filter((a): a is ImageAsset => a.type === 'image'),
    [fileAssets],
  );

  const toggle = useCallback((assetId: string) => {
    const prev = useHomeStore.getState().referenceAssetIds;
    if (prev.includes(assetId)) { patchHome({ referenceAssetIds: prev.filter((id) => id !== assetId) }); return; }
    if (prev.length >= MAX_REFERENCE_ASSETS) {
      addToast({ type: 'warning', title: 'Reference limit reached', message: `You can attach up to ${MAX_REFERENCE_ASSETS} reference images.`, duration: 3000 });
      return;
    }
    patchHome({ referenceAssetIds: [...prev, assetId] });
  }, [addToast]);

  return (
    <div className={styles.referenceField} data-ref-drop>
      <button type="button" className={`${styles.referenceBtn} gn-btn`} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => setOpen((o) => !o)} title="Attach reference images for Nanobanana">
        <ImageIcon size={11} />
        References ({selected.length}/{MAX_REFERENCE_ASSETS})
        <ChevronDown size={9} />
      </button>

      {selected.length > 0 && (
        <div className={styles.referenceChips}>
          {selected.map((asset) => {
            const preview = getReferenceImageUrl(asset);
            return (
              <span key={asset.id} className={styles.referenceChip} title={asset.name}>
                {preview ? <img src={preview} alt="" className={styles.referenceThumb} /> : <ImageIcon size={10} />}
                <span className={styles.referenceChipLabel}>{asset.name}</span>
                <button type="button" className={`${styles.referenceChipRemove} gn-icon-btn`} data-variant="danger"
                  onClick={() => toggle(asset.id)} aria-label={`Remove ${asset.name}`}>
                  <X size={10} />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {open && (
        <div className={styles.referenceDropdown} role="listbox" aria-multiselectable="true">
          {imageAssets.length === 0 ? (
            <p className={styles.referenceEmpty}>No image assets yet. Import images in the Assets tab.</p>
          ) : imageAssets.map((asset) => {
            const preview = getReferenceImageUrl(asset);
            const isOn = ids.includes(asset.id);
            return (
              <button key={asset.id} type="button" role="option" aria-selected={isOn}
                className={`${styles.referenceOption} gn-menu-item`}
                onClick={() => toggle(asset.id)} disabled={!preview && !isOn}>
                {preview
                  ? <img src={preview} alt="" className={styles.referenceOptionThumb} />
                  : <span className={styles.referenceOptionPlaceholder}><ImageIcon size={12} /></span>}
                <span className={styles.referenceOptionLabel}>{asset.name}</span>
                {isOn && <span className={styles.referenceOptionCheck}>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
