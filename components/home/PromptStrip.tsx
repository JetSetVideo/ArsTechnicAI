/**
 * PromptStrip — prompt textarea, platform / style / count pickers, Generate, model + location + references
 * (the always-visible part of the quick-create hero; split out of DashboardLayout.tsx).
 */
import React, { memo, useCallback, useMemo, useState } from 'react';
import { Sparkles, Wand2, ChevronDown, MapPin } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useSettingsStore } from '../../stores/settingsStore';
import { validateApiKey } from '../../services/generation';
import { useHomeStore, patchHome } from './homeStore';
import { AI_STYLES, PLATFORMS, PROVIDER_LABELS, resolveGenerationSettings, type SettingsTab } from './homeConstants';
import { useDismiss } from './useDismiss';
import { ReferencePicker } from './ReferencePicker';

interface Props {
  promptRef: React.RefObject<HTMLTextAreaElement>;
  onGenerate: (promptOverride?: string) => Promise<void>;
  onOpenSettings: (tab: SettingsTab) => void;
  onCollapse: () => void;
}

export function useEffectiveSize() {
  const platform = useHomeStore((s) => s.selectedPlatform);
  const cw = useHomeStore((s) => s.customWidth);
  const ch = useHomeStore((s) => s.customHeight);
  const p = PLATFORMS.find((x) => x.id === platform)!;
  return platform === 'custom' ? { w: cw, h: ch, label: p.label } : { w: p.width, h: p.height, label: p.label };
}

const StylePicker = memo(function StylePicker() {
  const selectedStyle = useHomeStore((s) => s.selectedStyle);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, '[data-style-drop]', close);
  return (
    <div className={styles.controlGroup} data-style-drop>
      <button type="button" className={`${styles.controlBtn} gn-btn`} onClick={() => setOpen((v) => !v)}
        title="Style preset" aria-haspopup="listbox" aria-expanded={open}>
        <Wand2 size={11} /> {selectedStyle} <ChevronDown size={9} />
      </button>
      {open && (
        <div className={styles.styleDropdown} role="listbox">
          {AI_STYLES.map((s) => (
            <button key={s} type="button" className={`${styles.styleOption} gn-menu-item`} role="option" aria-selected={selectedStyle === s}
              onClick={() => { patchHome({ selectedStyle: s }); setOpen(false); }}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export const PromptStrip = memo(function PromptStrip({ promptRef, onGenerate, onOpenSettings, onCollapse }: Props) {
  const prompt = useHomeStore((s) => s.prompt);
  const selectedPlatform = useHomeStore((s) => s.selectedPlatform);
  const selectedStyle = useHomeStore((s) => s.selectedStyle);
  const imageCount = useHomeStore((s) => s.imageCount);
  const isGenerating = useHomeStore((s) => s.isGenerating);
  const realWorldLocation = useHomeStore((s) => s.realWorldLocation);
  const aiProvider = useSettingsStore((s) => s.settings.aiProvider);
  const { provider, model, apiKey: key } = useMemo(() => resolveGenerationSettings(aiProvider), [aiProvider]);
  const hasApiKey = validateApiKey(key).valid;
  const providerLabel = PROVIDER_LABELS[provider] ?? provider;
  const canGenerate = hasApiKey && !!prompt.trim() && !isGenerating;
  const size = useEffectiveSize();

  return (
    <div id="prompt-input-group-flex" className={styles.promptGroup}>
      <textarea ref={promptRef} id="prompt-textarea-multiline" className={`${styles.promptInputCompact} gn-input`}
        placeholder="Describe what you want to create… (⌘↵ to generate)"
        value={prompt} onChange={(e) => patchHome({ prompt: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void onGenerate(); } }}
        rows={3} />
      <div className={styles.promptCompactRow} data-size="sm">
        <div id="platform-selector-row" className={styles.platformTabsCompact}>
          {PLATFORMS.filter((p) => p.id !== 'custom').map((p) => (
            <button key={p.id} type="button" className={`${styles.platformTabCompact} gn-chip`} aria-pressed={selectedPlatform === p.id}
              onClick={() => patchHome({ selectedPlatform: p.id })} title={`${p.label} — ${p.ratio}`}>
              {p.icon}
              <span className={styles.platformRatio}>{p.ratio}</span>
            </button>
          ))}
        </div>

        <div className={styles.promptCompactActions}>
          <StylePicker />
          <div className={styles.controlGroup}>
            <span className={styles.controlLabel}>×</span>
            {[1, 2, 4].map((n) => (
              <button key={n} type="button" className={`${styles.countBtn} gn-chip`} aria-pressed={imageCount === n}
                onClick={() => patchHome({ imageCount: n })}>{n}</button>
            ))}
          </div>
          <button type="button" id="generate-button-primary-gradient" className={`${styles.generateBtn} gn-btn`}
            onClick={() => void onGenerate()} disabled={!canGenerate} aria-busy={isGenerating || undefined}
            title={!hasApiKey ? 'Add an API key in Settings to generate' : !prompt.trim() ? 'Enter a prompt to generate' : undefined}>
            <Sparkles size={15} />
            {isGenerating ? 'Generating…' : 'Generate'}
          </button>
          <button type="button" className={`${styles.heroExpandBtn} gn-icon-btn`} onClick={onCollapse} title="Collapse creative tools">
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      <div className={styles.genMetaRow}>
        <span className={styles.modelBadge} title={`Provider: ${providerLabel}`}>
          <Sparkles size={10} />
          {providerLabel} · <code>{model}</code>
        </span>
        {!hasApiKey && (
          <button type="button" className={`${styles.apiKeyWarning} gn-btn`} data-variant="danger" onClick={() => onOpenSettings('models')}>
            No API key — add one in Settings
          </button>
        )}
        <span className={styles.dimHint}>{size.w}×{size.h} · {selectedStyle}</span>
      </div>

      <div className={styles.genOptionsRow}>
        <label className={styles.locationField}>
          <MapPin size={11} aria-hidden="true" />
          <input type="text" className={styles.locationInput}
            placeholder="Real-world location (e.g. Tokyo Shibuya at night)"
            value={realWorldLocation} onChange={(e) => patchHome({ realWorldLocation: e.target.value })} />
        </label>
        <ReferencePicker />
      </div>
    </div>
  );
});

