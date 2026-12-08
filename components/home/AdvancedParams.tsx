/**
 * AdvancedParams — "More parameters" body of the quick-create hero: negative prompt, scene fields, cinematic chips,
 * prompt templates, 3D scene, module catalogue (split out of DashboardLayout.tsx, R-architect-2).
 */
import React, { memo, useState } from 'react';
import { useRouter } from 'next/router';
import { Sliders, ChevronDown, ChevronUp, Grid, Sun, Camera, Ruler, BookOpen, Plus, Box } from 'lucide-react';
import styles from '../layout/DashboardLayout.module.css';
import { useProjectsStore } from '../../stores/projectsStore';
import { useToastStore } from '../../stores/toastStore';
import { ThreeDViewer } from '../dashboard/ThreeDViewer';
import { useHomeStore, patchHome } from './homeStore';
import {
  COMPOSITION_GUIDES, LIGHTING_PRESETS, CAMERA_PRESETS, ASPECT_RATIOS, PROMPT_TEMPLATES, MODULE_CATEGORIES,
} from './homeConstants';
import { useEffectiveSize } from './PromptStrip';

const Chevron = ({ open, size = 10 }: { open: boolean; size?: number }) => (open ? <ChevronUp size={size} /> : <ChevronDown size={size} />);

function ChipRow<T extends { id: string; label?: string; icon?: React.ReactNode }>(
  { items, isOn, onPick }: { items: T[]; isOn: (item: T) => boolean; onPick: (item: T) => void },
) {
  return (
    <div className={styles.advancedChips}>
      {items.map((c) => (
        <button key={c.id} type="button" className={`${styles.chipBtn} gn-chip`} aria-pressed={isOn(c)} onClick={() => onPick(c)}>
          {c.icon}{c.icon ? ' ' : ''}{c.label ?? c.id}
        </button>
      ))}
    </div>
  );
}

function Fold({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.advancedSection}>
      <button type="button" className={styles.advancedSectionHeader} aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon} {title} <Chevron open={open} />
      </button>
      {open && children}
    </div>
  );
}

const CinematicPanel = memo(function CinematicPanel() {
  const composition = useHomeStore((s) => s.selectedComposition);
  const lighting = useHomeStore((s) => s.selectedLighting);
  const camera = useHomeStore((s) => s.selectedCamera);
  const size = useEffectiveSize();
  return (
    <div className={styles.advancedPanel} data-size="sm">
      <Fold icon={<Grid size={11} />} title="Composition">
        <ChipRow items={COMPOSITION_GUIDES} isOn={(c) => composition.includes(c.id)}
          onPick={(c) => patchHome({ selectedComposition: composition.includes(c.id) ? composition.filter((x) => x !== c.id) : [...composition, c.id] })} />
      </Fold>
      <Fold icon={<Sun size={11} />} title="Lighting">
        <ChipRow items={LIGHTING_PRESETS} isOn={(l) => lighting === l.id} onPick={(l) => patchHome({ selectedLighting: l.id })} />
      </Fold>
      <Fold icon={<Camera size={11} />} title="Camera & Lens">
        <ChipRow items={CAMERA_PRESETS} isOn={(c) => camera === c.id} onPick={(c) => patchHome({ selectedCamera: c.id })} />
      </Fold>
      <div className={styles.advancedSection}>
        <span className={`${styles.advancedSectionHeader} ${styles.advancedSectionStatic}`}><Ruler size={11} /> Aspect Ratios</span>
        <ChipRow items={ASPECT_RATIOS} isOn={(a) => size.w === a.w && size.h === a.h}
          onPick={(a) => patchHome({ selectedPlatform: 'custom', customWidth: a.w, customHeight: a.h })} />
      </div>
    </div>
  );
});

function SceneFields() {
  const negativePrompt = useHomeStore((s) => s.negativePrompt);
  const sceneTime = useHomeStore((s) => s.sceneTime);
  const sceneEmotion = useHomeStore((s) => s.sceneEmotion);
  const projectVariable = useHomeStore((s) => s.projectVariable);
  return (
    <>
      <div className={styles.negativeRow}>
        <input type="text" className={`${styles.negativeInput} gn-input`}
          placeholder="Negative prompt (what to avoid: blurry, watermark, bad anatomy…)"
          value={negativePrompt} onChange={(e) => patchHome({ negativePrompt: e.target.value })} />
      </div>
      <div className={styles.expertGrid}>
        <label className={styles.expertField}>Time
          <select className="gn-input" value={sceneTime} onChange={(e) => patchHome({ sceneTime: e.target.value })}>
            <option value="present">Present</option>
            <option value="dawn">Dawn</option>
            <option value="golden hour">Golden hour</option>
            <option value="night">Night</option>
          </select>
        </label>
        <label className={styles.expertField}>Emotion
          <select className="gn-input" value={sceneEmotion} onChange={(e) => patchHome({ sceneEmotion: e.target.value })}>
            <option value="neutral">Neutral</option>
            <option value="calm">Calm</option>
            <option value="tense">Tense</option>
            <option value="joyful">Joyful</option>
          </select>
        </label>
        <label className={styles.expertField}>Project variable
          <input className="gn-input" value={projectVariable} onChange={(e) => patchHome({ projectVariable: e.target.value })} placeholder="e.g. hero-age=32" />
        </label>
      </div>
    </>
  );
}

interface Props {
  showTemplates: boolean;
  onToggleTemplates: () => void;
  onNewProject: () => void;
}

export const AdvancedParams = memo(function AdvancedParams({ showTemplates, onToggleTemplates, onNewProject }: Props) {
  const router = useRouter();
  const addToast = useToastStore((s) => s.addToast);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [show3DScene, setShow3DScene] = useState(false);
  const openRecentOrNew = () => {
    const recent = useProjectsStore.getState().projects[0];
    if (recent) router.push(`/project/${recent.id}`);
    else onNewProject();
  };
  const newTemplate = () => {
    const recent = useProjectsStore.getState().projects[0];
    addToast({
      type: 'info', title: 'Template Studio', duration: 5000,
      message: 'Open a project in the Workshop to create and save custom prompt templates.',
      action: recent ? { label: 'Open Workshop', onClick: () => router.push(`/project/${recent.id}`) } : undefined,
    });
  };

  return (
    <div id="creation-hero-advanced-panel" className={styles.heroAdvancedPanel}>
      <SceneFields />

      <button type="button" className={styles.advancedToggle} aria-expanded={showAdvanced} onClick={() => setShowAdvanced(!showAdvanced)}>
        <Sliders size={11} />
        {showAdvanced ? 'Hide Cinematic Controls' : 'Cinematic Controls (Composition · Lighting · Camera)'}
        <Chevron open={showAdvanced} />
      </button>
      {showAdvanced && <CinematicPanel />}

      <button type="button" className={styles.sectionToggle} aria-expanded={showTemplates} onClick={onToggleTemplates}>
        <BookOpen size={12} /> Prompt Templates <Chevron open={showTemplates} size={12} />
      </button>
      {showTemplates && (
        <div className={styles.templatePanel}>
          <div className={styles.templateGrid}>
            {PROMPT_TEMPLATES.map((t) => (
              <button key={t.name} type="button" className={`${styles.templateCard} gn-card`} onClick={() => patchHome({ prompt: t.prompt })}>
                <span className={styles.templateName}>{t.name}</span>
                <span className={styles.templateVars}>{t.vars}</span>
              </button>
            ))}
          </div>
          <button type="button" className={`${styles.newTemplateBtn} gn-btn`} data-variant="ghost" onClick={newTemplate}>
            <Plus size={11} /> Create New Template
          </button>
        </div>
      )}

      <button type="button" className={styles.sectionToggle} aria-expanded={show3DScene} onClick={() => setShow3DScene(!show3DScene)}>
        <Box size={12} /> 3D Scene <Chevron open={show3DScene} size={12} />
      </button>
      {show3DScene && (
        <div className={styles.templatePanel}>
          <ThreeDViewer width={700} height={380} />
        </div>
      )}

      <div id="module-badges-row" className={styles.moduleCategories} data-size="sm">
        {MODULE_CATEGORIES.map((cat) => (
          <div key={cat.name} className={styles.moduleCat}>
            <button type="button" className={styles.moduleCatHeader} onClick={openRecentOrNew}>
              {cat.icon} {cat.name}
            </button>
            <div className={styles.moduleCatItems}>
              {cat.items.map((item) => (
                <button key={item} type="button" className={`${styles.moduleBadge} gn-chip`} onClick={openRecentOrNew}>{item}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});
