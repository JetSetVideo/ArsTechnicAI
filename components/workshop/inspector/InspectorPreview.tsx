/** W7 D11 — version preview capped at 200 px tall (P-ux-5 / P-photo-8); click opens the full editor. */
import React from 'react';
import type { NodeVariant } from '@/types/pipeline';
import css from './Inspector.module.css';

export const InspectorPreview: React.FC<{
  variant: NodeVariant;
  onOpen: () => void;
  children?: React.ReactNode;
}> = ({ variant, onOpen, children }) => {
  if (!variant.image) return null;
  return (
    <button type="button" className={css.preview} onClick={onOpen} title="Open full layer editor" aria-label={`Open ${variant.label} in the full layer editor`} data-inspector-preview>
      <span className={css.previewFrame}>
        <img src={variant.image} alt="" />
        {children}
      </span>
    </button>
  );
};
