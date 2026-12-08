/**
 * GenerationResultsStrip — generated images docked under the grid (split out of DashboardLayout.tsx).
 * Drag-to-reorder state lives here; images + error come from the home store.
 */
import React, { memo, useState } from 'react';
import { Sparkles, Wand2, Download } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useHomeStore, patchHome } from './homeStore';
import type { GeneratedImage } from './homeConstants';

function reorder(list: GeneratedImage[], srcId: string, targetId: string): GeneratedImage[] {
  const arr = [...list];
  const srcIdx = arr.findIndex((i) => i.id === srcId);
  const tgtIdx = arr.findIndex((i) => i.id === targetId);
  if (srcIdx >= 0 && tgtIdx >= 0) {
    const [moved] = arr.splice(srcIdx, 1);
    arr.splice(tgtIdx, 0, moved);
  }
  return arr;
}

export const GenerationResultsStrip = memo(function GenerationResultsStrip({ onEditInWorkshop }: { onEditInWorkshop: (img: GeneratedImage) => void }) {
  const genError = useHomeStore((s) => s.genError);
  const images = useHomeStore((s) => s.generatedImages);
  const [dragImgId, setDragImgId] = useState<string | null>(null);
  if (!genError && images.length === 0) return null;

  const onDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const srcId = e.dataTransfer.getData('text/plain');
    if (srcId && srcId !== targetId) patchHome({ generatedImages: reorder(useHomeStore.getState().generatedImages, srcId, targetId) });
    setDragImgId(null);
  };

  return (
    <div id="generation-results-strip" className={styles.genResultsStrip}>
      {genError && <div className={styles.genError}>⚠️ {genError}</div>}
      {images.length > 0 && (
        <div className={styles.genResults}>
          <div className={styles.genResultsHeader}>
            <Sparkles size={14} /> Generated ({images.length})
            <button type="button" className={`${styles.genClearBtn} gn-btn`} data-variant="ghost" onClick={() => patchHome({ generatedImages: [] })}>Clear</button>
          </div>
          <div className={styles.genResultsGrid}>
            {images.map((img, idx) => (
              <div key={img.id}
                className={styles.genResultCard}
                data-dragging={dragImgId === img.id ? 'true' : undefined}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', img.id); setDragImgId(img.id); }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDrop(e, img.id)}
                onDragEnd={() => setDragImgId(null)}>
                <span className={styles.genResultIndex}>{idx + 1}</span>
                <img src={img.dataUrl} alt={img.prompt} className={styles.genResultImg} />
                <div className={styles.genResultOverlay}>
                  <button type="button" className={styles.genResultBtn} onClick={() => onEditInWorkshop(img)}><Wand2 size={11} /> Edit in Workshop</button>
                  <a href={img.dataUrl} download={`gen-${img.id.slice(0, 8)}.png`} className={styles.genResultBtn}>
                    <Download size={11} /> Save
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
