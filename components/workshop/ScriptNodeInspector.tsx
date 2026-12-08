/**
 * ScriptNodeInspector — compact, high-clarity parameter & draft editor for Write Script (`script-gen`).
 *
 * Replaces the verbose generic Inspector form for Write Script nodes so the user always sees:
 * - Exact text model & API key readiness (no confusing banana2 image model wording)
 * - Exact expected word count, screen minutes, pages & language
 * - Live written stats & connected @Script parent pills
 * - Compact interactive controls (Format, Length/Words, Mode, Genre/Tone/Structure/Dialogue)
 * - Direct @Tag-aware writing box synced with the canvas node
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Sparkles, Link2 } from 'lucide-react';
import type { PipelineNode } from '@/types/pipeline';
import { GENRES, MOODS } from '@/lib/pipeline/catalog';
import {
  SCRIPT_FORMATS,
  SCRIPT_LANGUAGE_NAMES,
  SCRIPT_MODES,
  SCRIPT_TEXT_MODEL_OPTIONS,
  countScriptMetrics,
  estimateTargetWords,
  type ScriptFormatId,
  type ScriptGenModeId,
} from '@/lib/pipeline/scriptComposition';
import { usePipelineStore } from '@/stores/pipelineStore';
import { useParentScripts } from './useParentScripts';
import { ScriptTagEditor } from './ScriptTagEditor';
import styles from './ScriptNodeInspector.module.css';

interface ScriptNodeInspectorProps {
  node: PipelineNode;
  apiKey: string;
}

const STRUCTURES = [
  ['three-act', 'Three acts'],
  ['five-act', 'Five acts'],
  ['heros-journey', "Hero's journey"],
  ['kishotenketsu', 'Kishōtenketsu'],
  ['nonlinear', 'Non-linear'],
  ['vignette', 'Vignette'],
  ['loop', 'Loop / hook'],
] as const;

const DIALOGUE_STYLES = [
  ['naturalistic', 'Naturalistic'],
  ['snappy', 'Snappy / witty'],
  ['sparse', 'Sparse / minimal'],
  ['theatrical', 'Theatrical'],
  ['voiceover', 'Voice-over driven'],
  ['silent', 'No dialogue'],
] as const;

const AUDIENCES = [
  ['general', 'General'],
  ['kids', 'Kids'],
  ['teens', 'Teens'],
  ['adults', 'Adults'],
  ['professional', 'Professional / B2B'],
] as const;

const LENGTH_PRESETS = [
  { min: 1, label: '1m' },
  { min: 2, label: '2m' },
  { min: 5, label: '5m' },
  { min: 10, label: '10m' },
  { min: 15, label: '15m' },
];

export const ScriptNodeInspector: React.FC<ScriptNodeInspectorProps> = ({ node, apiKey }) => {
  const paramTemplates = usePipelineStore((s) => s.paramTemplates);
  const {
    setParam,
    setNodeScriptText,
    disconnectScriptParent,
    saveTemplate,
    applyTemplate,
  } = usePipelineStore.getState();

  const { parents, rawText, expandedText } = useParentScripts(node.id);
  const [showBrief, setShowBrief] = useState(false);
  const [templateName, setTemplateName] = useState('');

  const nodeTemplates = useMemo(
    () => paramTemplates.filter((t) => t.nodeType === node.type),
    [paramTemplates, node.type],
  );

  const modelId = typeof node.params.model === 'string' && node.params.model
    ? node.params.model
    : SCRIPT_TEXT_MODEL_OPTIONS[0].value;
  const modelMeta = SCRIPT_TEXT_MODEL_OPTIONS.find((m) => m.value === modelId) ?? SCRIPT_TEXT_MODEL_OPTIONS[0];

  const language = typeof node.params.language === 'string' && node.params.language ? node.params.language : 'en';
  const langLabel = SCRIPT_LANGUAGE_NAMES[language] ?? language;

  const format = (typeof node.params.format === 'string' ? node.params.format : 'fountain') as ScriptFormatId;
  const lengthMin = Math.max(1, Math.min(30, Number(node.params.length ?? 2) || 2));
  const defaultEst = estimateTargetWords(lengthMin, format);
  const targetWords = Number(node.params.targetWords) > 0 ? Number(node.params.targetWords) : defaultEst.words;
  const expectedPages = Math.max(0.5, Math.round((targetWords / 165) * 10) / 10);

  const mode = (
    typeof node.params.generationMode === 'string' && node.params.generationMode
      ? node.params.generationMode
      : parents.length > 0
        ? 'merge'
        : 'generate'
  ) as ScriptGenModeId;
  const modeMeta = SCRIPT_MODES.find((m) => m.id === mode) ?? SCRIPT_MODES[0];

  const metrics = useMemo(
    () => countScriptMetrics(rawText, expandedText, format),
    [rawText, expandedText, format],
  );

  const linkedWords = Math.max(0, metrics.expandedWords - metrics.directWords);
  const temperature = typeof node.params.temperature === 'number' ? node.params.temperature : 0.9;
  const variantCount = Math.max(1, Math.min(4, Number(node.params.variantCount ?? 1) || 1));

  const updateLengthAndWords = (nextMin: number, nextFormat: ScriptFormatId = format) => {
    const est = estimateTargetWords(nextMin, nextFormat);
    setParam(node.id, 'length', nextMin);
    setParam(node.id, 'targetWords', est.words);
  };

  return (
    <div className={styles.wrap}>
      {/* ── Live Model & Expected Output Summary ─────────────────── */}
      <div className={styles.summaryCard}>
        <div className={styles.summaryTop}>
          <span className={styles.modelTag}>
            <Sparkles size={12} />
            <span>{modelMeta.label}</span>
          </span>
          <span className={styles.keyStatus} data-missing={!apiKey.trim() ? 'true' : undefined}>
            {apiKey.trim() ? 'Google key ready' : 'No API key'}
          </span>
        </div>

        <div className={styles.metricsRow}>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Expected Output</span>
            <span className={styles.metricValue}>~{targetWords.toLocaleString()} words</span>
            <span className={styles.metricSub}>
              {lengthMin} min · ~{expectedPages}p · {langLabel.split(' ')[0]}
            </span>
          </div>
          <div className={styles.metricBox}>
            <span className={styles.metricLabel}>Current Draft</span>
            <span className={styles.metricValue}>{metrics.expandedWords.toLocaleString()} words</span>
            <span className={styles.metricSub}>
              {metrics.scenes} scene{metrics.scenes === 1 ? '' : 's'}
              {linkedWords > 0 ? ` · +${linkedWords}w @tags` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* ── Model & Language (side-by-side) ──────────────────────── */}
      <div className={styles.grid2}>
        <label className={styles.field}>
          <span className={styles.label}>Text Model</span>
          <select
            className={styles.select}
            value={modelId}
            title={`${modelMeta.label} — ${modelMeta.hint}`}
            onChange={(e) => setParam(node.id, 'model', e.target.value)}
          >
            {SCRIPT_TEXT_MODEL_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Language</span>
          <select
            className={styles.select}
            value={language}
            onChange={(e) => setParam(node.id, 'language', e.target.value)}
          >
            {Object.entries(SCRIPT_LANGUAGE_NAMES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* ── Format Chips ─────────────────────────────────────────── */}
      <div className={styles.field}>
        <div className={styles.labelRow}>
          <span className={styles.label}>Format</span>
          <span className={styles.hint}>
            {SCRIPT_FORMATS.find((f) => f.id === format)?.desc}
          </span>
        </div>
        <div className={styles.chipRow} role="group" aria-label="Script format">
          {SCRIPT_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={styles.chip}
              aria-pressed={format === f.id}
              onClick={() => {
                setParam(node.id, 'format', f.id);
                setParam(node.id, 'targetWords', estimateTargetWords(lengthMin, f.id).words);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Target Length & Exact Word Count ─────────────────────── */}
      <div className={styles.lengthBox}>
        <div className={styles.labelRow}>
          <span className={styles.label}>Length &amp; Words</span>
          <div className={styles.chipRow} style={{ flexWrap: 'nowrap', gap: 3 }}>
            {LENGTH_PRESETS.map((p) => (
              <button
                key={p.min}
                type="button"
                className={styles.chip}
                aria-pressed={lengthMin === p.min}
                onClick={() => updateLengthAndWords(p.min)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.lengthControls}>
          <input
            type="range"
            className={styles.range}
            min={1}
            max={30}
            step={1}
            aria-label="Target length in minutes"
            value={lengthMin}
            onChange={(e) => updateLengthAndWords(Number(e.target.value))}
          />
          <div className={styles.wordsInputWrap}>
            <input
              type="number"
              className={styles.wordsInput}
              min={50}
              max={8000}
              step={50}
              aria-label="Expected target words"
              value={targetWords}
              onChange={(e) => {
                const w = Math.max(50, Math.min(8000, Number(e.target.value) || 50));
                const wpm = SCRIPT_FORMATS.find((f) => f.id === format)?.wordsPerMin ?? 165;
                setParam(node.id, 'targetWords', w);
                setParam(node.id, 'length', Math.max(1, Math.min(30, Math.round(w / wpm))));
              }}
            />
            <span className={styles.wordsUnit}>w</span>
          </div>
        </div>
      </div>

      {/* ── Generation Mode ──────────────────────────────────────── */}
      <div className={styles.field}>
        <span className={styles.label}>Generation Process</span>
        <div className={styles.chipRow} role="group" aria-label="Generation mode">
          {SCRIPT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={styles.chip}
              aria-pressed={mode === m.id}
              onClick={() => setParam(node.id, 'generationMode', m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className={styles.modeDesc}>{modeMeta.desc}</span>
      </div>

      {/* ── Connected Parent Scripts (@Tags) ─────────────────────── */}
      {parents.length > 0 && (
        <div className={styles.linkedBox}>
          <div className={styles.labelRow}>
            <span className={styles.label}>
              <Link2 size={10} style={{ verticalAlign: '-1px', marginRight: 4 }} />
              Linked Parent Scripts ({parents.length})
            </span>
            <span className={styles.hint}>Drag @tags below to reorder</span>
          </div>
          <div className={styles.linkedPills}>
            {parents.map((p) => (
              <span key={p.nodeId} className={styles.linkedPill} title={p.preview}>
                <span>@{p.title}</span>
                <span className={styles.linkedPillMeta}>{p.wordCount}w</span>
                <button
                  type="button"
                  className={styles.linkedRemove}
                  aria-label={`Disconnect ${p.title}`}
                  title={`Disconnect ${p.title}`}
                  onClick={() => disconnectScriptParent(node.id, p.nodeId)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Compact Story Direction 2×2 Grid ─────────────────────── */}
      <div className={styles.grid2}>
        <label className={styles.field}>
          <span className={styles.label}>Genre</span>
          <select
            className={styles.select}
            value={String(node.params.genre ?? 'drama')}
            onChange={(e) => setParam(node.id, 'genre', e.target.value)}
          >
            {GENRES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Tone</span>
          <select
            className={styles.select}
            value={String(node.params.tone ?? 'tense')}
            onChange={(e) => setParam(node.id, 'tone', e.target.value)}
          >
            {MOODS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Structure</span>
          <select
            className={styles.select}
            value={String(node.params.actStructure ?? 'three-act')}
            onChange={(e) => setParam(node.id, 'actStructure', e.target.value)}
          >
            {STRUCTURES.map(([val, lbl]) => (
              <option key={val} value={val}>{lbl}</option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Dialogue</span>
          <select
            className={styles.select}
            value={String(node.params.dialogueStyle ?? 'naturalistic')}
            onChange={(e) => setParam(node.id, 'dialogueStyle', e.target.value)}
          >
            {DIALOGUE_STYLES.map(([val, lbl]) => (
              <option key={val} value={val}>{lbl}</option>
            ))}
          </select>
        </label>
      </div>

      {/* ── Direct Synced Script Draft Editor ────────────────────── */}
      <div className={styles.field}>
        <div className={styles.labelRow}>
          <span className={styles.label}>Script Draft (Synced with Node)</span>
          <span className={styles.hint}>Drag @tags · × disconnects</span>
        </div>
        <ScriptTagEditor
          value={rawText}
          parents={parents}
          variant="inspector"
          ariaLabel={`Script draft for ${node.title}`}
          onChange={(next) => setNodeScriptText(node.id, next)}
          onDisconnectParent={(parentId) => disconnectScriptParent(node.id, parentId)}
        />
      </div>

      {/* ── Collapsible Story Brief, Notes & Advanced ────────────── */}
      <button
        type="button"
        className={styles.accordionBtn}
        aria-expanded={showBrief}
        onClick={() => setShowBrief((v) => !v)}
      >
        <span className={styles.accordionLeft}>
          {showBrief ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          <span>Brief, Notes &amp; Advanced</span>
        </span>
        <span className={styles.hint}>
          Temp {temperature.toFixed(1)} · ×{variantCount}
        </span>
      </button>

      {showBrief && (
        <div className={styles.accordionBody}>
          <label className={styles.field}>
            <span className={styles.label}>Logline / Premise</span>
            <textarea
              className={styles.textarea}
              value={String(node.params.logline ?? '')}
              placeholder="One-sentence core premise (optional if wired)…"
              onChange={(e) => setParam(node.id, 'logline', e.target.value)}
            />
          </label>

          <div className={styles.grid2}>
            <label className={styles.field}>
              <span className={styles.label}>Setting</span>
              <input
                className={styles.input}
                value={String(node.params.setting ?? '')}
                placeholder="Rainy Paris, 1924…"
                onChange={(e) => setParam(node.id, 'setting', e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.label}>Audience</span>
              <select
                className={styles.select}
                value={String(node.params.audience ?? 'general')}
                onChange={(e) => setParam(node.id, 'audience', e.target.value)}
              >
                {AUDIENCES.map(([val, lbl]) => (
                  <option key={val} value={val}>{lbl}</option>
                ))}
              </select>
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.label}>Director Notes</span>
            <textarea
              className={styles.textarea}
              value={String(node.params.notes ?? '')}
              placeholder="Camera cues, pacing, historical constraints…"
              onChange={(e) => setParam(node.id, 'notes', e.target.value)}
            />
          </label>

          <div className={styles.grid2}>
            <label className={styles.field}>
              <div className={styles.labelRow}>
                <span className={styles.label}>Creativity</span>
                <span className={styles.hint}>{temperature.toFixed(1)}</span>
              </div>
              <input
                type="range"
                className={styles.range}
                min={0}
                max={2}
                step={0.1}
                value={temperature}
                onChange={(e) => setParam(node.id, 'temperature', Number(e.target.value))}
              />
            </label>

            <div className={styles.field}>
              <span className={styles.label}>Alternatives</span>
              <div className={styles.chipRow}>
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={styles.chip}
                    aria-pressed={variantCount === n}
                    onClick={() => setParam(node.id, 'variantCount', n)}
                  >
                    ×{n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.templateRow}>
            {nodeTemplates.length > 0 && (
              <select
                className={styles.select}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyTemplate(node.id, e.target.value);
                  e.target.value = '';
                }}
              >
                <option value="" disabled>Apply preset…</option>
                {nodeTemplates.map((t) => (
                  <option key={t.name} value={t.name}>{t.name}</option>
                ))}
              </select>
            )}
            <input
              className={styles.input}
              placeholder="Save preset…"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && templateName.trim()) {
                  saveTemplate(node.id, templateName);
                  setTemplateName('');
                }
              }}
            />
            <button
              type="button"
              className={styles.smallBtn}
              disabled={!templateName.trim()}
              onClick={() => {
                saveTemplate(node.id, templateName);
                setTemplateName('');
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
