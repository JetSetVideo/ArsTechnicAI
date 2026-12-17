// R14 lane BIBLE-PANEL — Character Bible card face (registry `Card` slot): hero master picture, name, height chip
// (cm + ft/in), counts (references, voices, looks, ages), stale mark, and the drop zone for pictures + voice samples.
import React, { useEffect } from 'react';
import { ImagePlus, Mic, Shirt, CalendarClock, Images, AlertTriangle } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { bibleOf, hasStoredBible } from '@/lib/bible';
import { characterVersion } from '@/lib/pipeline/characterRefs';
import { syncCharacterVersion } from '../nodePanels/CharacterPanel';
import { useBibleDrop } from './BibleFields';
import { cardFacts, plural } from './bibleModel';
import styles from './Bible.module.css';

export function BibleCardFace({ node }: { node: PipelineNode; active?: NodeVariant }) {
  const bible = bibleOf(node);
  const f = cardFacts(bible);
  const { over, busy, handlers } = useBibleDrop(node.id);
  const counts = [
    { key: 'refs', n: f.refs, icon: Images, text: plural(f.refs, 'reference') },
    { key: 'voices', n: f.voices, icon: Mic, text: plural(f.voices, 'voice') },
    { key: 'looks', n: f.looks, icon: Shirt, text: plural(f.looks, 'look') },
    { key: 'ages', n: f.ages, icon: CalendarClock, text: plural(f.ages, 'age') },
  ];

  // A legacy Character inserted from a workflow carries params but no version: make it, so Generate sees it.
  useEffect(() => {
    if (!hasStoredBible(node) && node.variants.length === 0 && characterVersion(node)) syncCharacterVersion(node.id);
  }, [node]);

  return (
    <div className={styles.face} data-bible-card data-node-id={node.id} data-refs={f.refs} data-voices={f.voices}
      data-bible-drop="card" data-over={over ? '1' : '0'} {...handlers}>
      <div className={styles.faceHero} data-hero-approved={f.heroIsApproved ? '1' : '0'}>
        {f.hero ? <img src={f.hero.url} alt="" draggable={false} /> : <ImagePlus size={22} aria-hidden />}
        {f.hero && <span className={f.heroIsApproved ? styles.heroChip : styles.heroChipPending}>{f.heroIsApproved ? 'Hero master' : 'Not approved'}</span>}
      </div>
      <div className={styles.faceInfo}>
        <strong className={styles.faceName} title={f.name || 'Unnamed character'}>{f.name || 'Unnamed character'}</strong>
        {f.height
          ? <span className={styles.heightChip} data-bible-height data-cm={bible.heightCm}>{f.height}</span>
          : <span className={styles.faceMuted}>Height not set</span>}
        <ul className={styles.counts} aria-label="Bible contents">
          {counts.map(({ key, n, icon: Icon, text }) => (
            <li key={key} className={n ? styles.count : styles.countZero} data-count={key} title={text}>
              <Icon size={12} aria-hidden /> <span>{text}</span>
            </li>
          ))}
        </ul>
        {f.stale > 0 && (
          <span className={styles.staleChip} data-bible-stale={f.stale} title="Made from an older hero master — run the boards again">
            <AlertTriangle size={12} aria-hidden /> {plural(f.stale, 'stale picture')}
          </span>
        )}
      </div>
      {(over || busy) && (
        <div className={styles.dropVeil} aria-hidden>
          {busy ? 'Adding files…' : 'Drop pictures and voice samples'}
        </div>
      )}
      {/* A11Y-17: the live region is always mounted, so "Adding files…" is announced when it appears. */}
      <span className="sr-only" aria-live="polite" data-bible-drop-status>{busy ? 'Adding files…' : ''}</span>
    </div>
  );
}
