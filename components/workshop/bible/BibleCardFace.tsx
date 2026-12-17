// R14 lane BIBLE-PANEL — Character Bible card face (registry `Card` slot): hero master picture, name, height chip
// (cm + ft/in), counts (references, voices, looks, ages), stale mark, and the drop zone for pictures + voice samples.
// R15 (lane BIBLE): the face fills the card body (CH-1); the avatar is THE face button (D4/CH-5): click → a new Import
// wired into References + the file picker; "Hero not approved" says what to do and opens References (judges' ask).
import React, { useEffect, useState } from 'react';
import { ImagePlus, Mic, Shirt, CalendarClock, Images, AlertTriangle, Star } from 'lucide-react';
import type { NodeVariant, PipelineNode } from '@/types/pipeline';
import { usePipelineStore } from '@/stores/pipelineStore';
import { bibleOf, hasStoredBible } from '@/lib/bible';
import { characterVersion } from '@/lib/pipeline/characterRefs';
import { syncCharacterVersion } from '@/lib/pipeline/characterLegacy';
import { useBibleDrop } from './BibleFields';
import { cardFacts, plural } from './bibleModel';
import { pickRefsThroughImport, subscribeRefsPick } from './bibleWrites';
import { useBibleSections } from './bibleSections';
import styles from './Bible.module.css';

export const HERO_PENDING_HELP = 'Hero not approved — pick ★ in References';
/** What the pill shows (one line at every zoom; the ★ icon leads it). */
export const HERO_PENDING_SHORT = 'Pick a hero';

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function BibleCardFace({ node }: { node: PipelineNode; active?: NodeVariant }) {
  const bible = bibleOf(node);
  const f = cardFacts(bible);
  const { over, busy, handlers } = useBibleDrop(node.id);
  const [picking, setPicking] = useState(false);
  const wiredImport = usePipelineStore((s) => s.edges.some((e) => e.to === node.id && e.toPort === 'refs'
    && s.nodes.some((n) => n.id === e.from && n.type === 'import')));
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
  useEffect(() => subscribeRefsPick((id, on) => { if (id === node.id) setPicking(on); }), [node.id]);

  const heroLabel = wiredImport ? 'Add pictures to the Import wired into References (or drop files on this card)' : 'Add pictures — new Import wired to References (or drop files on this card)';
  const openRefs = (e: React.MouseEvent) => {
    e.stopPropagation();
    usePipelineStore.getState().openInspectorTab(node.id, 'params');
    useBibleSections.getState().revealSection(node.id, 'refs');
    // R15.2 blind Q10: land on References with the ★ buttons glowing ("Make hero").
    useBibleSections.getState().flashStars(node.id);
  };
  const working = busy || picking;

  return (
    <div className={styles.face} data-bible-card data-node-id={node.id} data-refs={f.refs} data-voices={f.voices}
      data-bible-drop="card" data-over={over ? '1' : '0'} {...handlers}>
      <div className={styles.faceHeroWrap}>
        <button type="button" className={styles.faceHero} data-hero-approved={f.heroIsApproved ? '1' : '0'} data-bible-hero-add
          aria-label={heroLabel} title={heroLabel} onPointerDown={stop}
          onClick={(e) => { e.stopPropagation(); pickRefsThroughImport(node.id); }}>
          {/* R15.2 E7: nothing is ever drawn ON the picture (no tags / marks / chips over the face). The add affordance
              is a visible strip UNDER the picture, inside the same button (D4: one face button). */}
          {f.hero ? <span className={styles.faceHeroPic}><img src={f.hero.url} alt="" draggable={false} /></span> : (
            <span className={styles.faceHeroEmpty}><ImagePlus size={22} aria-hidden /><span>Add pictures</span><span className={styles.faceDropHint}>or drop files here</span></span>
          )}
          {f.hero && (
            <span className={styles.faceAddStrip} data-bible-add-strip>
              <span className={styles.faceAddLine}><ImagePlus size={12} aria-hidden /> Add pictures</span>
              <span className={styles.faceDropLine}>or drop files here</span>
            </span>
          )}
        </button>
      </div>
      <div className={styles.faceInfo}>
        <strong className={styles.faceName} title={f.name || 'Unnamed character'}>{f.name || 'Unnamed character'}</strong>
        {f.hero && f.heroIsApproved && (
          <span className={styles.heroChipInline} data-bible-hero-approved title="This picture is the hero master: every board receives it first">
            <Star size={11} aria-hidden fill="currentColor" /> Hero master
          </span>
        )}
        {f.height
          ? <span className={styles.heightChip} data-bible-height data-cm={bible.heightCm}>{f.height}</span>
          : <span className={styles.faceMuted}>Height not set</span>}
        {f.hero && !f.heroIsApproved && (
          <button type="button" className={styles.heroPendingBtn} data-bible-hero-pending onPointerDown={stop} onClick={openRefs}
            aria-label={`${HERO_PENDING_HELP} (opens References)`} title={HERO_PENDING_HELP}>
            {/* ADV2-07: ONE line — the short words fit the face column; the full help is the title / aria-label. */}
            <Star size={12} aria-hidden /> <span>{HERO_PENDING_SHORT}</span>
          </button>
        )}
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
      {(over || working) && (
        <div className={styles.dropVeil} aria-hidden>
          {working ? 'Adding files…' : 'Drop pictures and voice samples'}
        </div>
      )}
      {/* A11Y-17: the live region is always mounted, so "Adding files…" is announced when it appears. */}
      <span className="sr-only" aria-live="polite" data-bible-drop-status>{working ? 'Adding files…' : ''}</span>
    </div>
  );
}
