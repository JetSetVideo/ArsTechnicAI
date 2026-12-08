/**
 * Create / Edit Project modal (extracted from ProjectsGrid in H1-B, R-architect-3).
 *
 * Owns its draft (useProjectDraft reducer), so typing re-renders only this subtree — never ProjectsGrid.
 * Dialog contract kept from W2 (designer board): role="dialog" aria-modal, labelled + described, focus starts in the name
 * field, Tab/Shift-Tab wrap inside, Esc = Cancel, focus goes back to the opener on close, a backdrop click never throws
 * away a dirty draft. Mounted per open (keyed by the grid), so every open starts from a fresh draft.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useProjectsStore } from '../../../stores';
import { useDashboardStore } from '../../../stores/dashboardStore';
import { useUserStore } from '../../../stores/userStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import { isGlobalOsPath, normalizePathInput } from '@/lib/workspace/globalPath';
import { SettingsModal } from '../../layout/SettingsModal';
import {
  FORMAT_OPTIONS, LENGTH_TIMECODE, PLATFORM_OPTIONS, SOURCE_OPTIONS, hardwareLabel,
} from './projectFields';
import {
  draftSnapshot, projectDataFromDraft, suggestedAspectsOf, useProjectDraft, type EditableProject,
} from './useProjectDraft';
import {
  DirectionSection, DistributionSection, IdentitySection, ModelsSection, OutputsSection, SourcesSection, TagsSection,
  type CoverOption, type ModelSlot,
} from './sections';
import styles from './CreateProjectModal.module.css';

export interface CreateProjectModalProps {
  /** null = Create New Project; a record = Edit Project. */
  project: EditableProject | null;
  /** Image assets of the edited project (cover picker). */
  covers?: CoverOption[] | null;
  onClose: () => void;
  /** Called with the new id after Create (the grid opens the project). */
  onCreated: (projectId: string) => void;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function CreateProjectModal({ project, covers = null, onClose, onCreated }: CreateProjectModalProps) {
  const [draft, send] = useProjectDraft(project);
  const [backdropNote, setBackdropNote] = useState(false);
  const [modelSettingsOpen, setModelSettingsOpen] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const baseline = useRef(draftSnapshot(draft));
  const editing = !!project;

  const { data: session } = useSession();
  const deviceInfo = useUserStore((s) => s.deviceInfo);
  const aiProvider = useSettingsStore((s) => s.settings.aiProvider);
  const defaultName = useProjectsStore((s) => s.getNextDefaultName());

  const isDirty = baseline.current !== draftSnapshot(draft);

  // Focus: remember the opener, start in the name field, give focus back on close (unmount).
  useEffect(() => {
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && !modalRef.current?.contains(active) ? active : null;
    const frame = requestAnimationFrame(() => nameInputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      if (opener && opener.isConnected) opener.focus();
      else (document.querySelector('[data-new-project-trigger], [aria-label^="Open project"]') as HTMLElement | null)?.focus();
    };
  }, []);

  // Scroll cue (R-director-10, R-semiotician-8, R-artist-17b): the footer shows a fade while the body can scroll further;
  // scroll-padding-bottom keeps a focused control clear of that fade. Written to the DOM, so scrolling never re-renders.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const footer = footerRef.current;
    const modal = modalRef.current;
    if (!body || !footer || !modal) return undefined;
    const update = () => {
      const more = body.scrollTop + body.clientHeight < body.scrollHeight - 1;
      modal.dataset.moreBelow = more ? 'true' : 'false';
      modal.dataset.moreAbove = body.scrollTop > 1 ? 'true' : 'false';
      body.style.scrollPaddingBottom = `${Math.ceil(footer.offsetHeight)}px`;
    };
    update();
    body.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(body);
    observer?.observe(footer);
    if (body.firstElementChild) observer?.observe(body.firstElementChild);
    Array.from(body.children).forEach((child) => observer?.observe(child));
    return () => { body.removeEventListener('scroll', update); observer?.disconnect(); };
  }, []);

  const close = onClose;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab' || !modalRef.current) return;
    const focusables = Array.from(modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      .filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !modalRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !modalRef.current.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  const save = () => {
    const store = useProjectsStore.getState();
    const existing = project ? store.getProject(project.id) : undefined;
    const creator = (session?.user?.name || session?.user?.email?.split('@')[0] || 'local').replace(/^@/, '');
    const data = projectDataFromDraft(draft, { existing, defaultName: store.getNextDefaultName(), creator, hardware: hardwareLabel(deviceInfo) });
    if (project) {
      store.updateProject(project.id, data);
      // Rename must survive reload: the user store keeps its own copy of the name and ProjectsGrid's sync effect
      // (ensureProject) copies it back over the dashboard record.
      const userState = useUserStore.getState();
      if (userState.currentProject?.id === project.id && userState.currentProject.name !== data.name) {
        userState.updateProject({ name: data.name });
      }
      if (userState.recentProjects.some((item) => item.id === project.id && item.name !== data.name)) {
        useUserStore.setState((state) => ({
          recentProjects: state.recentProjects.map((item) => (item.id === project.id ? { ...item, name: data.name } : item)),
        }));
      }
      close();
    } else {
      const activeGlobalPath = normalizePathInput(useDashboardStore.getState().globalPath || '/projects');
      const created = store.addProject({
        ...data,
        ...(isGlobalOsPath(activeGlobalPath) ? { globalPath: activeGlobalPath } : {}),
      });
      close();
      onCreated(created.id);
    }
  };

  const toggleSection = useCallback((id: string) => send({ type: 'toggle', field: 'openSections', value: id }), [send]);
  const openSettings = useCallback(() => setModelSettingsOpen(true), []);

  // Derived labels (cheap, recomputed per render of the modal only).
  const suggested = suggestedAspectsOf(draft.formats, draft.aspects);
  const formatLabels = draft.formats.map((id) => FORMAT_OPTIONS.find((option) => option.id === id)?.label ?? id);
  const platformLabels = draft.platforms.map((id) => PLATFORM_OPTIONS.find((option) => option.id === id)?.label ?? id);
  const sourceLabels = draft.sources.map((id) => SOURCE_OPTIONS.find((option) => option.id === id)?.label ?? id);
  const runtimeLabel = draft.runtime ? (LENGTH_TIMECODE[draft.runtime] ?? draft.runtime) : '';
  const lengthLabel = [runtimeLabel, draft.pages].filter(Boolean).join(' · ');
  const outputsSummary = [formatLabels.join(' + '), draft.aspects.join(', '), lengthLabel].filter(Boolean).join(' · ');
  const directionValues = [...draft.styles, ...draft.drawingStyles, ...draft.genres, ...draft.locations];
  const directionSummary = [...directionValues, draft.characters.trim()].filter(Boolean).join(', ');
  const recap = [outputsSummary, platformLabels.join(', '), sourceLabels.join(', ')].filter(Boolean).join(' · ');
  const choiceCount = draft.formats.length + draft.aspects.length + (draft.runtime ? 1 : 0) + (draft.pages ? 1 : 0)
    + draft.platforms.length + draft.sources.length + directionValues.length + draft.tags.length;
  const previewFrame = draft.aspects[0] ?? suggested[0] ?? '16:9';
  const previewMeta = `${formatLabels[0] ?? 'Card preview'} · ${draft.aspects[0] ?? (suggested[0] ? `${suggested[0]} suggested` : 'frame not set')}`;

  const googleKey = !!(aiProvider?.apiKeys?.GOOGLE_IMAGEN?.trim() || aiProvider?.apiKey?.trim());
  const imageKey = !!(aiProvider?.apiKeys?.[aiProvider.activeProvider]?.trim() || aiProvider?.apiKey?.trim());
  const activeModel = aiProvider?.activeModel;
  const modelSlots = useMemo<ModelSlot[]>(() => [
    { id: 'text', label: 'Text', model: 'Gemini · uses the Google key', status: googleKey ? 'ready' : 'missing' },
    { id: 'image', label: 'Image', model: activeModel || 'No model chosen', status: imageKey ? 'ready' : 'missing' },
    { id: 'voice', label: 'Sound / voice', model: 'No provider in this build yet', status: 'unwired' },
    { id: 'music', label: 'Music', model: 'No provider in this build yet', status: 'unwired' },
    { id: 'video', label: 'Video', model: 'No provider in this build yet', status: 'unwired' },
  ], [googleKey, imageKey, activeModel]);

  const open = (id: string) => draft.openSections.includes(id);
  const trimmedName = draft.name.trim();

  return (
    <>
      <div
        className={styles.modalOverlay}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          // A stray click must not throw away a dirty draft (frontend-5).
          if (isDirty) setBackdropNote(true);
          else close();
        }}
      >
        <div
          ref={modalRef}
          className={`gn-dialog ${styles.modal}`}
          data-cat="create"
          role="dialog"
          aria-modal="true"
          aria-labelledby="np-dialog-title"
          aria-describedby="np-dialog-desc"
          onKeyDown={handleKeyDown}
        >
          <div className={styles.modalHeader}>
            <div className={styles.modalHeading}>
              <span className={styles.modalEyebrow}>
                <span className={styles.sectionCode} data-cat="create">CR</span>
                Create
                {isDirty && <span className={styles.dirtyDot}>Unsaved</span>}
              </span>
              <h3 id="np-dialog-title" className={styles.modalTitle}>{editing ? 'Edit Project' : 'Create New Project'}</h3>
              <p id="np-dialog-desc" className={styles.modalSubtitle}>
                {trimmedName
                  ? <span className={styles.nameValue}>{trimmedName}</span>
                  : <span className={styles.namePlaceholder}>{editing ? 'Name unchanged' : `${defaultName} (default name)`}</span>}
              </p>
            </div>
            <button type="button" className={`gn-icon-btn ${styles.modalClose}`} data-size="lg" onClick={close} aria-label="Close and discard">
              <X size={18} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>

          <div ref={bodyRef} className={styles.modalBody}>
            <div className={styles.bodyColumn}>
              <IdentitySection
                name={draft.name}
                logline={draft.logline}
                defaultName={defaultName}
                editing={editing}
                previewFrame={previewFrame}
                previewMeta={previewMeta}
                covers={covers}
                thumbnail={draft.thumbnail}
                nameRef={nameInputRef}
                send={send}
              />
              <OutputsSection
                formats={draft.formats}
                aspects={draft.aspects}
                runtime={draft.runtime}
                pages={draft.pages}
                summary={outputsSummary}
                send={send}
              />
            </div>
            <div className={styles.bodyColumn}>
              <SourcesSection sources={draft.sources} summary={sourceLabels.join(', ')} open={open('sources')} onToggle={toggleSection} send={send} />
              <ModelsSection slots={modelSlots} open={open('models')} onToggle={toggleSection} onSetKey={openSettings} />
              <DirectionSection
                styles={draft.styles}
                drawingStyles={draft.drawingStyles}
                genres={draft.genres}
                locations={draft.locations}
                characters={draft.characters}
                summary={directionSummary}
                open={open('direction')}
                onToggle={toggleSection}
                send={send}
              />
              <DistributionSection
                platforms={draft.platforms}
                aspects={draft.aspects}
                summary={platformLabels.join(', ')}
                open={open('distribution')}
                onToggle={toggleSection}
                send={send}
              />
              <TagsSection tags={draft.tags} tagDraft={draft.tagDraft} open={open('tags')} onToggle={toggleSection} send={send} />
            </div>
          </div>

          <div ref={footerRef} className={styles.modalActions}>
            <span className={styles.moreHint} aria-hidden="true"><ChevronDown size={12} strokeWidth={2.5} /> More below</span>
            <div className={styles.recap} aria-live="polite">
              <span className={styles.recapCount}>{choiceCount} choice{choiceCount === 1 ? '' : 's'}</span>
              <span className={styles.recapText}>{recap || 'No format yet: pick any in Outputs, or create a blank project.'}</span>
              {backdropNote && <span className={styles.recapNote}>Choices kept. Cancel or Esc discards them.</span>}
            </div>
            <div className={styles.actionButtons} data-size="lg">
              <button type="button" className="gn-btn" data-variant="ghost" onClick={close}>Cancel</button>
              <button type="button" className="gn-btn" data-variant="primary" onClick={save}>
                {editing ? 'Save Changes' : 'Create Project'}
              </button>
            </div>
          </div>
        </div>
      </div>
      {modelSettingsOpen && (
        <SettingsModal isOpen onClose={() => setModelSettingsOpen(false)} defaultTab="models" />
      )}
    </>
  );
}

export default CreateProjectModal;
