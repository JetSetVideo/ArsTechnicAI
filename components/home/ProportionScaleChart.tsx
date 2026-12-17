/**
 * Live scale lineup for Node 03 (Multi-Asset Scale & Proportions): the same lineup board as the Cast dialog and the
 * workshop (CB-07) — heights exactly proportional on one baseline, labels in cm + ft/in.
 */
import React from 'react';
import type { ProportionCastItem } from '@/lib/assets/assetCreatorGraph';
import { LineupBoard } from '@/components/workshop/lineup/LineupBoard';
import styles from './AssetCreatorStudio.module.css';

interface ProportionScaleChartProps {
  items: ProportionCastItem[];
}

export function ProportionScaleChart({ items }: ProportionScaleChartProps) {
  const members = items
    .filter((it) => it.heightCm > 0)
    .map((it, i) => ({ id: it.id, name: it.name.trim() || `Asset ${i + 1}`, heightCm: it.heightCm }));
  return (
    <div className={styles.scaleChartBox}>
      <LineupBoard members={members} width={Math.max(420, members.length * 120)} height={150} caption="Relative heights in centimeters" />
    </div>
  );
}
