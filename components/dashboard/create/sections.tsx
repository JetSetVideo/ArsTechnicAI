/**
 * The seven coded sections of the Create/Edit modal. Each is memoised on the draft slices it reads, so a keystroke in
 * the name field re-renders Identity (+ header/footer), not Outputs/Direction/… (H1-B, R-architect-3).
 */
import { memo, type Dispatch } from 'react';
import { Check, KeyRound, X } from 'lucide-react';
import {
  ASPECT_OPTIONS, DRAWING_STYLE_OPTIONS, FORMAT_OPTIONS, GENRE_OPTIONS, LENGTH_OPTIONS, LENGTH_TIMECODE, LOCATION_OPTIONS,
  PAGE_COUNT_OPTIONS, PAGE_SIZE_IDS, PAGE_SIZE_OPTIONS, PLATFORM_OPTIONS, SOURCE_OPTIONS, STYLE_OPTIONS, ratioOf, withExtras,
} from './projectFields';
import { suggestedAspectsOf, type DraftAction, type ListField } from './useProjectDraft';
import { ChipGroup, RadioChips, RatioGlyph, Section, ToggleChip } from './ChipGroup';
import styles from './CreateProjectModal.module.css';

type Send = Dispatch<DraftAction>;

export interface CoverOption { id: string; name: string; thumbnail?: string }

// ── CR Identity ───────────────────────────────────────────────────────────────
export const IdentitySection = memo(function IdentitySection({
  name, logline, defaultName, editing, previewFrame, previewMeta, covers, thumbnail, nameRef, send,
}: {
  name: string; logline: string; defaultName: string; editing: boolean; previewFrame: string; previewMeta: string;
  covers: CoverOption[] | null; thumbnail?: string; nameRef: React.Ref<HTMLInputElement>; send: Send;
}) {
  return (
    <Section id="identity" code="CR" cat="create" title="Identity" summary="">
      <div className={styles.identityGrid}>
        <div className={styles.identityFields}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Project name</span>
            <input
              ref={nameRef}
              type="text"
              placeholder={defaultName}
              value={name}
              onChange={(e) => send({ type: 'text', field: 'name', value: e.target.value })}
              className={`gn-input ${styles.input}`}
              aria-describedby="np-name-hint"
            />
            <span id="np-name-hint" className={styles.fieldHint}>{editing ? 'Leave empty to keep the current name.' : 'Optional. Empty uses the default name in the header.'}</span>
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Logline</span>
            <textarea
              rows={2}
              placeholder="Who wants what, and what stands in the way."
              value={logline}
              onChange={(e) => send({ type: 'text', field: 'logline', value: e.target.value })}
              className={`gn-input ${styles.input} ${styles.textarea}`}
              aria-describedby="np-logline-hint"
            />
            <span id="np-logline-hint" className={styles.fieldHint}>One or two lines. Shown on the card and searchable.</span>
          </label>
        </div>
        <div className={styles.preview} aria-hidden="true">
          <div className={styles.previewFrame} style={{ aspectRatio: String(ratioOf(previewFrame)) }}>
            <span className={styles.previewTitle}>{name.trim() || defaultName}</span>
          </div>
          <span className={styles.previewMeta}>{previewMeta}</span>
        </div>
        {editing && (
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Cover</span>
            {!covers || covers.length === 0 ? (
              <div className={styles.fieldHint}>No images in this project yet. The card shows the lettered title until you pick one.</div>
            ) : (
              <div className={styles.coverGrid}>
                {covers.map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    aria-pressed={thumbnail === asset.thumbnail}
                    aria-label={`Use ${asset.name} as cover`}
                    className={`gn-chip ${styles.coverOption}`}
                    onClick={() => send({ type: 'thumbnail', value: asset.thumbnail })}
                    title={asset.name}
                  >
                    <img src={asset.thumbnail} alt="" />
                    {thumbnail === asset.thumbnail && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Section>
  );
});

// ── SQ Outputs ────────────────────────────────────────────────────────────────
export const OutputsSection = memo(function OutputsSection({
  formats, aspects, runtime, pages, summary, send,
}: { formats: string[]; aspects: string[]; runtime: string; pages: string; summary: string; send: Send }) {
  const suggested = suggestedAspectsOf(formats, aspects);
  const frames = withExtras(ASPECT_OPTIONS, aspects.filter((frame) => !PAGE_SIZE_IDS.has(frame)));
  const showRuntime = formats.length === 0 || formats.some((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.timed) || !!runtime;
  const showPages = formats.includes('comic') || !!pages || aspects.some((frame) => PAGE_SIZE_IDS.has(frame));
  const toggle = (field: ListField, value: string) => () => send({ type: 'toggle', field, value });
  return (
    <Section id="outputs" code="SQ" cat="sequence" title="Outputs" summary={summary}>
      <ChipGroup
        title="Format" rule="any" count={formats.length} size={FORMAT_OPTIONS.length}
        note={<span className={styles.groupHint}>The first one you pick is the main format (marked MAIN on the chip and first on the card).</span>}
      >
        {FORMAT_OPTIONS.map((option) => (
          <ToggleChip
            key={option.id}
            label={option.label}
            on={formats.includes(option.id)}
            onToggle={toggle('formats', option.id)}
            main={formats.length > 1 && formats[0] === option.id}
          />
        ))}
      </ChipGroup>
      <ChipGroup
        title="Frame · aspect" rule="any" count={aspects.filter((frame) => !PAGE_SIZE_IDS.has(frame)).length} size={frames.length}
        note={suggested.length > 0
          ? <span className={styles.groupHint}>No frame chosen yet. Dashed chips are suggestions from your formats; nothing is set until you click one.</span>
          : undefined}
      >
        {frames.map((frame) => {
          const ghostBy = suggested.includes(frame)
            ? formats.filter((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.aspect === frame)
              .map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.label ?? id).join(' + ')
            : undefined;
          return (
            <ToggleChip
              key={frame}
              label={frame}
              on={aspects.includes(frame)}
              onToggle={toggle('aspects', frame)}
              glyph={<RatioGlyph frame={frame} />}
              ghost={ghostBy || undefined}
              main={aspects.length > 1 && aspects[0] === frame}
            />
          );
        })}
      </ChipGroup>
      {showPages && (
        <ChipGroup title="Page size · comic" rule="any" count={aspects.filter((frame) => PAGE_SIZE_IDS.has(frame)).length} size={PAGE_SIZE_OPTIONS.length}>
          {PAGE_SIZE_OPTIONS.map((option) => (
            <ToggleChip
              key={option.id}
              label={option.label}
              on={aspects.includes(option.id)}
              onToggle={toggle('aspects', option.id)}
              glyph={<RatioGlyph frame={option.id} />}
              title={option.hint}
            />
          ))}
        </ChipGroup>
      )}
      {showRuntime && (
        <ChipGroup title="Runtime" rule="one" count={runtime ? 1 : 0} size={withExtras(LENGTH_OPTIONS, runtime ? [runtime] : []).length}>
          <RadioChips
            values={withExtras(LENGTH_OPTIONS, runtime ? [runtime] : [])}
            chosen={runtime}
            onPick={(value) => send({ type: 'pick', field: 'runtime', value })}
            show={(value) => LENGTH_TIMECODE[value] ?? value}
          />
        </ChipGroup>
      )}
      {showPages && (
        <ChipGroup title="Pages · comic" rule="one" count={pages ? 1 : 0} size={withExtras(PAGE_COUNT_OPTIONS, pages ? [pages] : []).length}>
          <RadioChips
            values={withExtras(PAGE_COUNT_OPTIONS, pages ? [pages] : [])}
            chosen={pages}
            onPick={(value) => send({ type: 'pick', field: 'pages', value })}
            show={(value) => value}
          />
        </ChipGroup>
      )}
    </Section>
  );
});

// ── SR Sources ────────────────────────────────────────────────────────────────
export const SourcesSection = memo(function SourcesSection({
  sources, summary, open, onToggle, send,
}: { sources: string[]; summary: string; open: boolean; onToggle: (id: string) => void; send: Send }) {
  return (
    <Section id="sources" code="SR" cat="sources" title="Sources" summary={summary} open={open} onToggle={onToggle}>
      <ChipGroup
        title="Start from" rule="any" count={sources.length} size={SOURCE_OPTIONS.length}
        note={<span className={styles.groupHint}>“Start empty” stands alone: it clears the others, and they clear it.</span>}
      >
        {SOURCE_OPTIONS.map((option) => (
          <ToggleChip key={option.id} label={option.label} on={sources.includes(option.id)} onToggle={() => send({ type: 'source', value: option.id })} />
        ))}
      </ChipGroup>
    </Section>
  );
});

// ── GN Models per medium (read-only status) ───────────────────────────────────
export interface ModelSlot { id: string; label: string; model: string; status: 'ready' | 'missing' | 'unwired' }

export const ModelsSection = memo(function ModelsSection({
  slots, open, onToggle, onSetKey,
}: { slots: ModelSlot[]; open: boolean; onToggle: (id: string) => void; onSetKey: () => void }) {
  const summary = `${slots.filter((slot) => slot.status === 'ready').length} of ${slots.length} ready`;
  return (
    <Section id="models" code="GN" cat="generate" title="Models per medium" summary={summary} open={open} onToggle={onToggle}>
      <ul className={styles.modelList} aria-label="Model and key status per medium (read-only)">
        {slots.map((slot) => (
          <li key={slot.id} className={styles.modelRow} data-status={slot.status}>
            <span className={styles.modelMedium}>{slot.label}</span>
            <span className={styles.modelName}>{slot.model}</span>
            <span className={styles.modelStatus}>
              {slot.status === 'ready' ? 'Key set' : slot.status === 'missing' ? 'No key' : 'Coming later'}
            </span>
            {slot.status === 'missing' ? (
              <button type="button" className={`gn-btn ${styles.modelAction}`} data-size="sm" onClick={onSetKey}>
                <KeyRound size={12} aria-hidden="true" /> Set key
              </button>
            ) : <span className={styles.modelActionSpacer} />}
          </li>
        ))}
      </ul>
    </Section>
  );
});

// ── WR Direction ──────────────────────────────────────────────────────────────
export const DirectionSection = memo(function DirectionSection({
  styles: looks, drawingStyles, genres, locations, characters, summary, open, onToggle, send,
}: {
  styles: string[]; drawingStyles: string[]; genres: string[]; locations: string[]; characters: string; summary: string;
  open: boolean; onToggle: (id: string) => void; send: Send;
}) {
  const lookOptions = withExtras(STYLE_OPTIONS, looks);
  const genreOptions = withExtras(GENRE_OPTIONS, genres);
  const locationOptions = withExtras(LOCATION_OPTIONS, locations);
  return (
    <Section id="direction" code="WR" cat="write" title="Direction" summary={summary} open={open} onToggle={onToggle}>
      <ChipGroup title="Film look" rule="any" count={looks.length} size={lookOptions.length}>
        {lookOptions.map((style) => (
          <ToggleChip key={style} label={style} on={looks.includes(style)} onToggle={() => send({ type: 'toggle', field: 'styles', value: style })} />
        ))}
      </ChipGroup>
      <ChipGroup title="Drawing style" rule="any" count={drawingStyles.length} size={DRAWING_STYLE_OPTIONS.length}>
        {DRAWING_STYLE_OPTIONS.map((style) => (
          <ToggleChip key={style} label={style} on={drawingStyles.includes(style)} onToggle={() => send({ type: 'toggle', field: 'drawingStyles', value: style })} />
        ))}
      </ChipGroup>
      <ChipGroup title="Genre" rule="any" count={genres.length} size={genreOptions.length}>
        {genreOptions.map((genre) => (
          <ToggleChip key={genre} label={genre} on={genres.includes(genre)} onToggle={() => send({ type: 'toggle', field: 'genres', value: genre })} />
        ))}
      </ChipGroup>
      <ChipGroup title="Locations" rule="any" count={locations.length} size={locationOptions.length}>
        {locationOptions.map((location) => (
          <ToggleChip key={location} label={location} on={locations.includes(location)} onToggle={() => send({ type: 'toggle', field: 'locations', value: location })} />
        ))}
      </ChipGroup>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Characters</span>
        <input
          type="text"
          placeholder="Margot (courier), Sgt. Marchand"
          value={characters}
          onChange={(e) => send({ type: 'text', field: 'characters', value: e.target.value })}
          className={`gn-input ${styles.input}`}
          aria-describedby="np-characters-hint"
        />
        <span id="np-characters-hint" className={styles.fieldHint}>Comma-separated names.</span>
      </label>
    </Section>
  );
});

// ── PB Distribution ───────────────────────────────────────────────────────────
export const DistributionSection = memo(function DistributionSection({
  platforms, aspects, summary, open, onToggle, send,
}: { platforms: string[]; aspects: string[]; summary: string; open: boolean; onToggle: (id: string) => void; send: Send }) {
  const warnings = aspects.length === 0 ? [] : PLATFORM_OPTIONS.filter(
    (option) => platforms.includes(option.id) && !option.frames.some((frame) => aspects.includes(frame)),
  );
  return (
    <Section id="distribution" code="PB" cat="publish" title="Distribution" summary={summary} open={open} onToggle={onToggle}>
      <ChipGroup
        title="Platforms" rule="any" count={platforms.length} size={PLATFORM_OPTIONS.length}
        note={warnings.length > 0 ? (
          <ul className={styles.warnList}>
            {warnings.map((option) => (
              <li key={option.id} className={styles.warn} role="status">
                <span>{option.label} needs {option.frames.join(' or ')}; none of your frames fit.</span>
                <button type="button" className={`gn-btn ${styles.warnAction}`} data-size="sm" onClick={() => send({ type: 'append', field: 'aspects', value: option.frames[0] })}>
                  Add {option.frames[0]}
                </button>
              </li>
            ))}
          </ul>
        ) : undefined}
      >
        {PLATFORM_OPTIONS.map((option) => (
          <ToggleChip key={option.id} label={option.label} on={platforms.includes(option.id)} onToggle={() => send({ type: 'toggle', field: 'platforms', value: option.id })} />
        ))}
      </ChipGroup>
    </Section>
  );
});

// ── LB Other tags ─────────────────────────────────────────────────────────────
export const TagsSection = memo(function TagsSection({
  tags, tagDraft, open, onToggle, send,
}: { tags: string[]; tagDraft: string; open: boolean; onToggle: (id: string) => void; send: Send }) {
  return (
    <Section id="tags" code="LB" cat="library" title="Other tags" summary={tags.join(', ')} open={open} onToggle={onToggle}>
      {tags.length > 0 && (
        <ul className={styles.tagList} aria-label="Tags">
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                className={`gn-btn ${styles.tagRemovable}`}
                data-size="sm"
                aria-label={`Remove tag ${tag}`}
                onClick={() => send({ type: 'remove', field: 'tags', value: tag })}
              >
                <span>{tag}</span>
                <X size={12} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Add a tag</span>
        <input
          type="text"
          placeholder="ww2, normandy, pitch"
          value={tagDraft}
          onChange={(e) => send({ type: 'text', field: 'tagDraft', value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            send({ type: 'commitTag' });
          }}
          className={`gn-input ${styles.input}`}
          aria-describedby="np-tag-hint"
        />
        <span id="np-tag-hint" className={styles.fieldHint}>Enter adds it. A typed word is also kept on Create.</span>
      </label>
    </Section>
  );
});
