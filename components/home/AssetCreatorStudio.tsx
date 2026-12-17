/**
 * AssetCreatorStudio — ComfyUI / Figma-Weave inspired node-based Asset Creator.
 *
 * Solves three core UX issues of the legacy QuickCreateHero:
 * 1. Native MacBook trackpad scrolling via a full-height flex scroll container.
 * 2. Non-destructive presets/recipes ("Fill empty" by default + 1-click Undo) so user
 *    prompt & traits are never silently overwritten.
 * 3. Structured 5-node workflow for Characters, Objects, Places & Actions — including
 *    historical photo clean-up/HD restore, multi-asset proportion lineups, multi-angle/
 *    multi-style/time-evolution reference boards, Asset Library saving, and Workshop export.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  Sparkles, Upload, Image as ImageIcon, RotateCcw, Undo2, Plus, Trash2, Copy, Check,
  User, Box, MapPin, Zap, GitBranch, FolderPlus, Download, Layers, ChevronDown, ChevronRight,
  Sliders, X, AlertCircle, RefreshCw, ArrowLeft, Users, Mic, BookOpen, UserPlus,
} from 'lucide-react';
import {
  ANGLE_OPTIONS,
  ANGLE_PRESETS,
  ASSET_ASPECT_PRESETS,
  BOARD_LAYOUTS,
  BOARD_STYLE_OPTIONS,
  CAMERA_OPTIONS,
  EMOTION_OPTIONS,
  LIGHTING_OPTIONS,
  LIGHT_SETUP_OPTIONS,
  WORKFLOW_RECIPES,
  bibleToStudio,
  compileAssetCreatorToBlueprint,
  compileAssetPrompt,
  fieldLabel,
  resolveAspectDimensions,
  sortStudioDrop,
  studioFromRecord,
  studioRecordForSave,
  studioToBible,
  type AssetKind,
  type StudioFile,
} from '@/lib/assets/assetCreatorGraph';
import { BUILDS, formatHeight } from '@/lib/bible';
import type { SavedBible } from '@/lib/assets/bibleFiles';
import { CastDialog } from './cast/CastDialog';
import { SavedBibles } from './cast/SavedBibles';
import {
  catalogHasInput, dataUrlToLibrary, openBlueprintInWorkshop, saveBibleFile, uploadStudioPictures, uploadStudioVoices,
} from './cast/studioBridge';
import { useAssetCreatorStore, selectAssetCreatorData } from './assetCreatorStore';
import { useHomeStore, patchHome, prependImages } from './homeStore';
import {
  getReferenceImageUrl,
  resolveGenerationSettings,
  type GeneratedImage,
  type SettingsTab,
} from './homeConstants';
import { ProportionScaleChart } from './ProportionScaleChart';
import { useLibraryAssets } from '@/hooks/useLibraryAssets';
import { useFileStore } from '@/stores/fileStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useToastStore } from '@/stores/toastStore';
import { validateApiKey } from '@/services/generation';
import type { ImageAsset } from '@/types';
import styles from './AssetCreatorStudio.module.css';

interface AssetCreatorStudioProps {
  promptRef: React.RefObject<HTMLTextAreaElement>;
  onOpenSettings: (tab: SettingsTab) => void;
  onClose: () => void;
  onEditInWorkshop?: (img: GeneratedImage) => void;
}

const ASSET_KINDS: { id: AssetKind; label: string; icon: React.ReactNode }[] = [
  { id: 'character', label: 'Character', icon: <User size={13} /> },
  { id: 'object', label: 'Object', icon: <Box size={13} /> },
  { id: 'place', label: 'Place', icon: <MapPin size={13} /> },
  { id: 'action', label: 'Action', icon: <Zap size={13} /> },
];

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled-asset';
}

export function AssetCreatorStudio({
  promptRef,
  onOpenSettings,
  onClose,
  onEditInWorkshop,
}: AssetCreatorStudioProps) {
  const router = useRouter();
  const store = useAssetCreatorStore();
  const aiProvider = useSettingsStore((s) => s.settings.aiProvider);
  const addToast = useToastStore((s) => s.addToast);
  const { listedAssets } = useLibraryAssets();

  const isGenerating = useHomeStore((s) => s.isGenerating);
  const genError = useHomeStore((s) => s.genError);
  const generatedImages = useHomeStore((s) => s.generatedImages);

  const [focusedNode, setFocusedNode] = useState<string>('node-1');
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const [showCompiled, setShowCompiled] = useState(true);
  const [copiedCompiled, setCopiedCompiled] = useState(false);
  const [castOpen, setCastOpen] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [savedVersion, setSavedVersion] = useState(0);
  const [savedId, setSavedId] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [dropOver, setDropOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nodeRefs = useRef<Record<string, HTMLElement | null>>({});

  const data = useMemo(() => selectAssetCreatorData(store), [store]);
  const compiledPrompt = useMemo(() => compileAssetPrompt(data), [data]);
  const dimensions = useMemo(() => resolveAspectDimensions(store.aspectPreset), [store.aspectPreset]);

  const { provider, model, apiKey } = useMemo(() => resolveGenerationSettings(aiProvider), [aiProvider]);
  const keyValid = validateApiKey(apiKey).valid;

  const libraryImageAssets = useMemo(
    () => listedAssets.filter((a) => a.type === 'image' && Boolean(getReferenceImageUrl(a))),
    [listedAssets],
  );

  const selectedLibraryAssets = useMemo(
    () =>
      store.referenceAssetIds
        .map((id) => libraryImageAssets.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a)),
    [store.referenceAssetIds, libraryImageAssets],
  );

  const totalRefs = store.refFiles.length + selectedLibraryAssets.length + store.inlineReferenceUrls.length;
  const report = store.lastRecipeReport;

  const jumpToNode = useCallback((nodeId: string) => {
    setFocusedNode(nodeId);
    const el = nodeRefs.current[nodeId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, []);

  // ADVOCATE-04 (§5): ONE zone / ONE picker for pictures and voice samples — sorted by kind, every refused file
  // named with its reason in ONE summary toast (library files, never data URLs).
  const handleStudioFiles = useCallback(
    async (files: FileList | File[] | null) => {
      const list = Array.from(files ?? []);
      if (list.length === 0) return;
      const plan = sortStudioDrop(list, { character: store.assetKind === 'character', voiceRoom: Math.max(0, 5 - store.voiceFiles.length) });
      if (plan.pictures.length === 0 && plan.voices.length === 0) {
        addToast({ type: 'warning', title: 'Nothing added', message: plan.rejected.map((r) => `${r.name} (${r.reason})`).join(' · '), duration: 6000 });
        return;
      }
      setBusy('Storing files…');
      const pics = plan.pictures.length ? await uploadStudioPictures(plan.pictures) : { added: [], failed: [] };
      const voices = plan.voices.length ? await uploadStudioVoices(plan.voices) : { added: [], failed: [] };
      setBusy(null);
      if (pics.added.length) store.addStudioFiles('refFiles', pics.added);
      if (voices.added.length) store.addStudioFiles('voiceFiles', voices.added);
      const added = [
        pics.added.length ? `${pics.added.length} picture${pics.added.length > 1 ? 's' : ''}` : '',
        voices.added.length ? `${voices.added.length} voice sample${voices.added.length > 1 ? 's' : ''}` : '',
      ].filter(Boolean).join(' · ');
      const notAdded = [
        ...plan.rejected.map((r) => `${r.name} (${r.reason})`),
        ...[...pics.failed, ...voices.failed].map((name) => `${name} (could not be stored)`),
      ];
      addToast({
        type: notAdded.length ? 'warning' : 'success',
        title: added ? `Added ${added}` : 'Nothing added',
        message: notAdded.length
          ? `Not added: ${notAdded.join(' · ')}`
          : pics.added.length ? 'The first picture is the hero master; voices go to the bible’s voice profile.' : 'They go to the bible’s voice profile.',
        duration: notAdded.length ? 6000 : 3500,
      });
    },
    [store, addToast],
  );

  /** Every studio picture as a library URL (inline / data-URL library pictures are stored once, in order). */
  const bibleRefUrls = useCallback(async (): Promise<string[]> => {
    const urls: string[] = [];
    const stored: StudioFile[] = [];
    const pending: { name: string; url: string }[] = [
      ...store.inlineReferenceUrls.map((r) => ({ name: r.name, url: r.dataUrl })),
      ...selectedLibraryAssets.map((a) => ({ name: a.name, url: getReferenceImageUrl(a) ?? '' })),
    ];
    for (const p of pending) {
      if (!p.url) continue;
      if (!p.url.startsWith('data:')) { urls.push(p.url); continue; }
      const file = await dataUrlToLibrary(p.url, p.name);
      stored.push(file);
      urls.push(file.url);
    }
    if (stored.length) {
      store.addStudioFiles('refFiles', stored);
      for (const r of store.inlineReferenceUrls) store.removeInlineReference(r.id);
    }
    return urls;
  }, [store, selectedLibraryAssets]);

  const collectReferenceUrls = useCallback((): string[] => {
    const urls: string[] = store.refFiles.map((f) => f.url);
    for (const item of store.inlineReferenceUrls) {
      if (item.dataUrl) urls.push(item.dataUrl);
    }
    for (const asset of selectedLibraryAssets) {
      const url = getReferenceImageUrl(asset);
      if (url && !urls.includes(url)) urls.push(url);
    }
    return urls.slice(0, 5);
  }, [store.refFiles, store.inlineReferenceUrls, selectedLibraryAssets]);

  const handleGenerateBoard = useCallback(async () => {
    if (!compiledPrompt.trim()) {
      promptRef.current?.focus();
      return;
    }
    const toSettings = { label: 'Settings', onClick: () => onOpenSettings('models') };
    if (!keyValid) {
      const message = 'Add an API key in Settings → Models to generate asset boards.';
      patchHome({ genError: message });
      addToast({ type: 'error', title: 'API key required', message, duration: 6000, action: toSettings });
      return;
    }

    patchHome({ isGenerating: true, genError: '' });
    const referenceImages = collectReferenceUrls();
    const results: GeneratedImage[] = [];
    let failCount = 0;
    let lastError = '';

    for (let i = 0; i < store.imageCount; i++) {
      try {
        const body: Record<string, unknown> = {
          prompt: compiledPrompt,
          negativePrompt: store.negativePrompt.trim() || undefined,
          width: dimensions.width,
          height: dimensions.height,
          apiKey,
          model,
          provider,
        };
        if (referenceImages.length > 0) body.referenceImages = referenceImages;

        const resp = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok || typeof json.dataUrl !== 'string' || !json.dataUrl) {
          throw new Error(typeof json.error === 'string' ? json.error : `Server error ${resp.status}`);
        }
        results.push({
          id: `asset-gen-${Date.now()}-${i}`,
          dataUrl: json.dataUrl,
          prompt: compiledPrompt,
          seed: typeof json.seed === 'number' ? json.seed : undefined,
          assetId: typeof json.assetId === 'string' ? json.assetId : undefined,
          createdAt: Date.now(),
        });
      } catch (err) {
        failCount++;
        lastError = err instanceof Error ? err.message : 'Generation failed';
        patchHome({ genError: lastError });
      }
    }

    prependImages(results);
    patchHome({ isGenerating: false });

    if (results.length > 0 && failCount === 0) {
      addToast({
        type: 'success',
        title: `${results.length} reference board${results.length > 1 ? 's' : ''} ready`,
        message: 'Click "Use as Reference" on any result to refine or generate new angles.',
        duration: 3800,
      });
    } else if (results.length > 0 && failCount > 0) {
      addToast({
        type: 'warning',
        title: 'Partial generation',
        message: `${results.length} succeeded, ${failCount} failed.`,
        duration: 4500,
      });
    } else if (failCount > 0) {
      addToast({
        type: 'error',
        title: 'Generation failed',
        message: lastError || 'Could not generate board. Check your API key in Settings.',
        duration: 6500,
        action: toSettings,
      });
    }
  }, [
    compiledPrompt,
    promptRef,
    keyValid,
    onOpenSettings,
    addToast,
    collectReferenceUrls,
    store.imageCount,
    store.negativePrompt,
    dimensions,
    apiKey,
    model,
    provider,
  ]);

  const saveImageToAssetLibrary = useCallback(
    (img: GeneratedImage, idx?: number) => {
      const fileStore = useFileStore.getState();
      const baseSlug = slugify(store.assetName || `${store.assetKind}-${store.boardLayout}`);
      const folderPath = `/library/assets/${store.assetKind}s/${baseSlug}`;
      fileStore.ensureFolderExists('/library', 'library');
      fileStore.ensureFolderExists('/library/assets', 'assets');
      fileStore.ensureFolderExists(`/library/assets/${store.assetKind}s`, `${store.assetKind}s`);
      fileStore.ensureFolderExists(folderPath, baseSlug);

      const now = Date.now();
      const label = `${baseSlug}-${store.boardLayout}${idx !== undefined ? `-${idx + 1}` : ''}.png`;
      const asset: ImageAsset = {
        id: `asset-pack-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name: label,
        type: 'image',
        path: `${folderPath}/${label}`,
        width: dimensions.width,
        height: dimensions.height,
        dataUrl: img.dataUrl,
        thumbnail: img.dataUrl,
        createdAt: now,
        modifiedAt: now,
        metadata: {
          width: dimensions.width,
          height: dimensions.height,
          prompt: img.prompt,
          negativePrompt: store.negativePrompt || undefined,
          seed: img.seed,
          model,
          source: 'generated',
          templateCategory: store.assetKind,
        },
      };
      fileStore.addAssetToFolder(asset, folderPath);
      addToast({
        type: 'success',
        title: 'Saved to Asset Library',
        message: `Stored in ${folderPath} — now reusable in Assets & all projects.`,
        duration: 3600,
      });
    },
    [store.assetName, store.assetKind, store.boardLayout, store.negativePrompt, dimensions, model, addToast],
  );

  /** Save bible (CB-12): the bible + studio record as a file; pictures and voices are already library files. */
  const handleSaveBible = useCallback(async () => {
    if (store.assetKind !== 'character') {
      addToast({ type: 'warning', title: 'Save bible is for characters', message: 'Switch Node 02 to Character to save a Character Bible.', duration: 4000 });
      return;
    }
    if (busy) return;
    setBusy('Saving bible…');
    try {
      const extra = await bibleRefUrls();
      const bible = studioToBible(data, extra);
      const saved = await saveBibleFile(bible, studioRecordForSave({ ...data, refFiles: bible.refs.map((r) => ({ url: r.url, name: r.name ?? r.url.split('/').pop() ?? 'picture', tags: r.tags })) }), savedId);
      setSavedId(saved.id);
      setSavedVersion((v) => v + 1);
      addToast({
        type: 'success', title: `Saved bible “${saved.name}”`,
        message: `${bible.refs.length} picture${bible.refs.length === 1 ? '' : 's'} · ${bible.voice.samples.length} voice sample${bible.voice.samples.length === 1 ? '' : 's'} — loadable in any project.`,
        duration: 3600,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Bible not saved', message: err instanceof Error ? err.message : 'Save failed', duration: 5000 });
    } finally {
      setBusy(null);
    }
  }, [busy, store.assetKind, data, bibleRefUrls, savedId, addToast]);

  const handleLoadBible = useCallback((saved: SavedBible) => {
    store.loadRecord(saved.studio ? studioFromRecord(saved.studio) : bibleToStudio(saved.bible), `load “${saved.name}”`);
    setSavedId(saved.id);
    setShowSaved(false);
    addToast({ type: 'success', title: `Loaded “${saved.name}”`, message: 'Create character puts it in the current project.', duration: 3200 });
  }, [store, addToast]);

  const handleListError = useCallback((message: string) => {
    addToast({ type: 'error', title: 'Saved bibles', message, duration: 4500 });
  }, [addToast]);

  /** Create character (`current` project) / Open in Workshop (`new` project): ONE bible card + its boards (CB-06). */
  const handleOpenInWorkshopGraph = useCallback(async (target: 'new' | 'current') => {
    if (busy) return;
    setBusy('Preparing the graph…');
    try {
      const extraRefUrls = await bibleRefUrls();
      const bp = compileAssetCreatorToBlueprint(data, { extraRefUrls, hasInput: catalogHasInput });
      openBlueprintInWorkshop(bp, router, { target, tags: ['asset-creator', store.assetKind, store.boardLayout] });
    } catch (err) {
      addToast({ type: 'error', title: 'Could not open the graph', message: err instanceof Error ? err.message : 'A picture could not be stored', duration: 5000 });
    } finally {
      setBusy(null);
    }
  }, [busy, bibleRefUrls, data, store.assetKind, store.boardLayout, router, addToast]);

  const handleCopyCompiled = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(compiledPrompt);
      setCopiedCompiled(true);
      setTimeout(() => setCopiedCompiled(false), 1800);
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Clipboard access unavailable.', duration: 2500 });
    }
  }, [compiledPrompt, addToast]);

  const pipelineNodes = [
    {
      id: 'node-1',
      num: '01',
      title: 'Sources & Restore',
      tone: 'amber',
      meta: `${totalRefs} photo${totalRefs === 1 ? '' : 's'} · ${store.restore.enabled ? 'HD Restore ON' : 'Direct'}`,
      bypassed: false,
    },
    {
      id: 'node-2',
      num: '02',
      title: 'Asset Identity',
      tone: 'teal',
      meta: `${store.assetKind} · ${store.assetName.trim() || 'Unnamed'}`,
      bypassed: false,
    },
    {
      id: 'node-3',
      num: '03',
      title: 'Proportions & Cast',
      tone: 'violet',
      meta: store.proportionsEnabled ? `${store.proportionCast.length} assets scaled` : 'Bypassed (single)',
      bypassed: !store.proportionsEnabled,
    },
    {
      id: 'node-4',
      num: '04',
      title: 'Boards & Evolution',
      tone: 'cyan',
      meta: `${BOARD_LAYOUTS.find((b) => b.id === store.boardLayout)?.label ?? 'Board'}`,
      bypassed: false,
    },
    {
      id: 'node-5',
      num: '05',
      title: 'Render & Library',
      tone: 'emerald',
      meta: `${dimensions.label} · ×${store.imageCount}`,
      bypassed: false,
    },
  ];

  return (
    <section
      id="creation-hero-section-main"
      className={styles.studioRoot}
      aria-label="Node-based Asset Creator Studio"
    >
      {/* ── Sticky Studio Header ─────────────────────────────────── */}
      <header className={styles.studioHeader}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={onClose}
            aria-label="Back to Projects and Assets"
          >
            <ArrowLeft size={13} />
            <span>Back</span>
          </button>
          <span className={styles.studioBadge}>
            <Layers size={12} />
            Asset Node Studio
          </span>
          <h1 className={styles.studioTitle}>Asset Creator</h1>
          <span className={styles.studioSubtitle}>
            Structure reusable characters, objects, places &amp; evolution boards
          </span>
        </div>

        <div className={styles.headerActions}>
          {store.undoStack.length > 0 && (
            <button
              type="button"
              className="gn-btn"
              data-variant="ghost"
              data-size="sm"
              onClick={store.undo}
              title={store.lastUndoLabel ?? 'Undo last change'}
            >
              <Undo2 size={13} />
              <span>{store.lastUndoLabel ?? 'Undo'}</span>
            </button>
          )}
          {busy && <span className={styles.fieldHint} role="status">{busy}</span>}
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={() => setCastOpen(true)}
            title="Type several characters at once (names, heights, ages) and create them as one cast"
            data-cast-open
          >
            <Users size={13} />
            <span>Cast…</span>
          </button>
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            aria-expanded={showSaved}
            onClick={() => setShowSaved((v) => !v)}
            data-saved-bibles-toggle
          >
            <BookOpen size={13} />
            <span>Saved bibles</span>
          </button>
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={() => void handleSaveBible()}
            aria-disabled={Boolean(busy)}
            title="Save this character as a bible file (pictures, voices, fields) — reloadable in any project"
            data-save-bible
          >
            <FolderPlus size={13} />
            <span>Save bible</span>
          </button>
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={() => void handleOpenInWorkshopGraph('new')}
            aria-disabled={Boolean(busy)}
            title="Open these nodes as a Workshop graph in a new project"
            data-open-workshop
          >
            <GitBranch size={13} />
            <span>Open in Workshop</span>
          </button>
          <button
            type="button"
            className="gn-btn"
            data-variant="ghost"
            data-size="sm"
            onClick={() => void handleOpenInWorkshopGraph('current')}
            aria-disabled={Boolean(busy)}
            title="Add this character (bible card + boards) to the project you were working on"
            data-create-character
          >
            <UserPlus size={13} />
            <span>Create character</span>
          </button>
          <button
            type="button"
            className="gn-btn"
            data-variant="primary"
            data-size="sm"
            onClick={handleGenerateBoard}
            disabled={isGenerating}
          >
            <Sparkles size={13} />
            <span>{isGenerating ? 'Generating…' : 'Generate Board'}</span>
          </button>
        </div>
      </header>

      <CastDialog open={castOpen} onClose={() => setCastOpen(false)} />

      {/* ── Native Scrollable Workspace Body ─────────────────────── */}
      <div className={styles.studioScroll}>
        <div className={styles.studioInner}>
          {showSaved && (
            <div className={styles.recipesBar} role="region" aria-label="Saved bibles">
              <SavedBibles version={savedVersion} onLoad={handleLoadBible} onError={handleListError} />
            </div>
          )}
          {/* ── Non-Destructive Workflow Recipes Strip ───────────── */}
          <div className={styles.recipesBar} role="region" aria-label="Workflow recipes">
            <div className={styles.recipesTop}>
              <div className={styles.recipesHeading}>
                <span>Workflow Recipes</span>
                <span className={styles.safetyNote}>
                  {store.recipeMode === 'fill-empty'
                    ? 'Safe mode: a preset fills only the fields you left empty'
                    : 'Replace mode: a preset sets every field it names (Undo restores)'}
                </span>
              </div>
              <div className={styles.recipeControls}>
                <div className={styles.modeSegment} role="group" aria-label="Recipe apply behavior">
                  <button
                    type="button"
                    className={styles.modeBtn}
                    aria-pressed={store.recipeMode === 'fill-empty'}
                    onClick={() => store.setRecipeMode('fill-empty')}
                  >
                    Fill empty (Safe)
                  </button>
                  <button
                    type="button"
                    className={styles.modeBtn}
                    aria-pressed={store.recipeMode === 'replace'}
                    onClick={() => store.setRecipeMode('replace')}
                  >
                    Replace
                  </button>
                </div>
                <button
                  type="button"
                  className="gn-btn"
                  data-variant="ghost"
                  data-size="sm"
                  onClick={store.resetAll}
                  title="Reset every field to its default (Undo restores)"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className={styles.recipesList}>
              {WORKFLOW_RECIPES.map((recipe) => (
                <button
                  key={recipe.id}
                  type="button"
                  className={styles.recipePill}
                  aria-pressed={store.activeRecipeId === recipe.id}
                  title={recipe.description}
                  onClick={() => store.applyRecipe(recipe)}
                >
                  <span className={styles.recipeBadge}>{recipe.badge}</span>
                  <span>{recipe.label}</span>
                </button>
              ))}
            </div>
            {report && (
              <p className={styles.fieldHint} role="status" data-recipe-report data-changed={report.changed.length} data-kept={report.kept.length}>
                “{report.recipe}”: {report.changed.length ? `changed ${report.changed.map(fieldLabel).join(', ')}` : 'changed nothing'}
                {report.kept.length ? ` · kept yours: ${report.kept.map(fieldLabel).join(', ')}` : ''}
              </p>
            )}
          </div>

          {/* ── ComfyUI-Style Connected Pipeline Ribbon ──────────── */}
          <nav className={styles.pipelineRibbon} aria-label="Asset Creator node pipeline">
            {pipelineNodes.map((node, index) => (
              <div key={node.id} className={styles.pipeStepWrap}>
                <button
                  type="button"
                  className={styles.pipeNodeBtn}
                  data-focused={focusedNode === node.id ? 'true' : undefined}
                  data-bypassed={node.bypassed ? 'true' : undefined}
                  onClick={() => jumpToNode(node.id)}
                >
                  <span className={styles.pipeNodeHead}>
                    <span className={styles.pipePortDot} data-tone={node.tone} />
                    <span className={styles.pipeNum}>{node.num}</span>
                    <span className={styles.pipeTitle}>{node.title}</span>
                  </span>
                  <span className={styles.pipeMeta}>{node.meta}</span>
                </button>
                {index < pipelineNodes.length - 1 && (
                  <div className={styles.pipeConnector} aria-hidden="true">
                    <span className={styles.pipeLine} />
                  </div>
                )}
              </div>
            ))}
          </nav>

          {/* ── 5-Node Structured Workspace Grid ─────────────────── */}
          <div className={styles.nodesGrid}>
            {/* ═══ NODE 01: SOURCES & ARCHIVAL RESTORE ═══════════ */}
            <article
              ref={(el) => { nodeRefs.current['node-1'] = el; }}
              className={styles.nodeCard}
              onClick={() => setFocusedNode('node-1')}
            >
              <div className={styles.nodeHeader} data-tone="amber">
                <div className={styles.nodeHeaderLeft}>
                  <span className={styles.nodeIndex}>01</span>
                  <h2 className={styles.nodeName}>Sources &amp; Archival Restore</h2>
                </div>
                <div className={styles.nodeHeaderRight}>
                  <span className={styles.nodePortTag}>PHOTOS + TEXT → CLEAN HD</span>
                  <button
                    type="button"
                    className={styles.bypassSwitch}
                    aria-pressed={store.restore.enabled}
                    onClick={() => store.patchRestore({ enabled: !store.restore.enabled })}
                  >
                    {store.restore.enabled ? 'Restore ON' : 'Restore OFF'}
                  </button>
                </div>
              </div>

              <div className={styles.nodeBody}>
                <div
                  className={styles.dropZone}
                  data-studio-drop
                  data-over={dropOver ? '1' : undefined}
                  onDragOver={(e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropOver(true); }}
                  onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOver(false); }}
                  onDrop={(e) => { e.preventDefault(); setDropOver(false); void handleStudioFiles(e.dataTransfer.files); }}
                >
                <div className={styles.uploadBar}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={store.assetKind === 'character' ? 'image/*,audio/*,.wav,.mp3,.m4a,.aif,.aiff' : 'image/*'}
                    multiple
                    className={styles.hiddenInput}
                    data-studio-file-input
                    onChange={(e) => {
                      void handleStudioFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="gn-btn"
                    data-variant="ghost"
                    data-size="sm"
                    data-studio-add-files
                    onClick={() => fileInputRef.current?.click()}
                    title={store.assetKind === 'character' ? 'Add pictures and voice samples (or drop them here)' : 'Add pictures (or drop them here)'}
                  >
                    <Upload size={13} />
                    <span>{store.assetKind === 'character' ? 'Add pictures & voices…' : 'Add pictures…'}</span>
                  </button>
                  <button
                    type="button"
                    className="gn-btn"
                    data-variant="ghost"
                    data-size="sm"
                    aria-expanded={showLibraryPicker}
                    onClick={() => setShowLibraryPicker((v) => !v)}
                  >
                    <ImageIcon size={13} />
                    <span>Library References ({selectedLibraryAssets.length})</span>
                  </button>
                  <span className={styles.fieldHint} data-studio-drop-hint>
                    {dropOver ? 'Drop to add' : store.assetKind === 'character' ? 'or drop pictures and voice samples here' : 'or drop pictures here'}
                  </span>
                  <span className={styles.fieldHint}>
                    {totalRefs} picture{totalRefs === 1 ? '' : 's'}{store.assetKind === 'character' ? ` · ${store.voiceFiles.length}/5 voice samples` : ''} · all go to the bible
                  </span>
                </div>

                {(store.refFiles.length > 0 || store.voiceFiles.length > 0) && (
                  <div className={styles.refStrip} data-studio-refs={store.refFiles.length} data-studio-voices={store.voiceFiles.length}>
                    {store.refFiles.map((ref, i) => (
                      <div key={ref.url} className={styles.refThumbCard} data-studio-ref={ref.url}>
                        <img src={ref.url} alt={ref.name} className={styles.refThumbImg} />
                        <span className={styles.refThumbName}>{i === 0 ? `Hero · ${ref.name}` : ref.name}</span>
                        <button
                          type="button"
                          className={styles.refRemoveBtn}
                          aria-label={`Remove ${ref.name}`}
                          title={`Remove ${ref.name}`}
                          onClick={() => store.removeStudioFile('refFiles', ref.url)}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                    {store.voiceFiles.map((v) => (
                      <div key={v.url} className={styles.refThumbCard} data-studio-voice={v.url}>
                        <audio src={v.url} controls preload="none" className={styles.refThumbImg} aria-label={`Voice sample ${v.name}`} />
                        <span className={styles.refThumbName}>{v.name}{v.durationSec ? ` · ${Math.round(v.durationSec)} s` : ''}</span>
                        <button
                          type="button"
                          className={styles.refRemoveBtn}
                          aria-label={`Remove ${v.name}`}
                          title={`Remove ${v.name}`}
                          onClick={() => store.removeStudioFile('voiceFiles', v.url)}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                </div>

                {(store.inlineReferenceUrls.length > 0 || selectedLibraryAssets.length > 0) && (
                  <div className={styles.refStrip}>
                    {store.inlineReferenceUrls.map((ref) => (
                      <div key={ref.id} className={styles.refThumbCard}>
                        <img src={ref.dataUrl} alt={ref.name} className={styles.refThumbImg} />
                        <span className={styles.refThumbName}>{ref.name}</span>
                        <button
                          type="button"
                          className={styles.refRemoveBtn}
                          aria-label={`Remove ${ref.name}`}
                          onClick={() => store.removeInlineReference(ref.id)}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                    {selectedLibraryAssets.map((asset) => (
                      <div key={asset.id} className={styles.refThumbCard}>
                        <img
                          src={getReferenceImageUrl(asset) ?? ''}
                          alt={asset.name}
                          className={styles.refThumbImg}
                        />
                        <span className={styles.refThumbName}>{asset.name}</span>
                        <button
                          type="button"
                          className={styles.refRemoveBtn}
                          aria-label={`Remove ${asset.name}`}
                          onClick={() => store.toggleReferenceAsset(asset.id)}
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {showLibraryPicker && (
                  <div className={styles.libraryPickerGrid}>
                    {libraryImageAssets.length === 0 ? (
                      <span className={styles.fieldHint}>
                        No images in your Asset Library yet. Upload a photo above or generate a board first.
                      </span>
                    ) : (
                      libraryImageAssets.slice(0, 24).map((asset) => (
                        <button
                          key={asset.id}
                          type="button"
                          className={styles.libraryPickItem}
                          aria-pressed={store.referenceAssetIds.includes(asset.id)}
                          onClick={() => store.toggleReferenceAsset(asset.id)}
                        >
                          <img
                            src={getReferenceImageUrl(asset) ?? ''}
                            alt=""
                            className={styles.libraryPickThumb}
                          />
                          <span className={styles.libraryPickLabel}>{asset.name}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {store.restore.enabled && (
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>
                      <span>Archival Photo Clean-Up &amp; HD Pass</span>
                      <span className={styles.fieldHint}>Preserves historical likeness</span>
                    </span>
                    <div className={styles.chipWrap}>
                      {(
                        [
                          ['lockIdentity', 'Strict identity lock'],
                          ['removeScratches', 'Remove scratches & grain'],
                          ['recoverFace', 'Recover HD face & skin'],
                          ['colorize', 'Historical colorization'],
                          ['upscaleHD', 'Upscale museum detail'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={styles.chip}
                          aria-pressed={store.restore[key]}
                          onClick={() => store.patchRestore({ [key]: !store.restore[key] })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    <span>Historical / Biographical Source Notes</span>
                    <span className={styles.fieldHint}>Separate from your direction prompt</span>
                  </span>
                  <textarea
                    className={styles.textArea}
                    rows={3}
                    value={store.sourceText}
                    onChange={(e) => store.patch({ sourceText: e.target.value })}
                    placeholder="Paste archival descriptions, historical text, photo dates, or period wardrobe notes…"
                  />
                </label>
              </div>
            </article>

            {/* ═══ NODE 02: ASSET IDENTITY & TRAITS ══════════════ */}
            <article
              ref={(el) => { nodeRefs.current['node-2'] = el; }}
              className={styles.nodeCard}
              onClick={() => setFocusedNode('node-2')}
            >
              <div className={styles.nodeHeader} data-tone="teal">
                <div className={styles.nodeHeaderLeft}>
                  <span className={styles.nodeIndex}>02</span>
                  <h2 className={styles.nodeName}>Asset Identity &amp; Traits</h2>
                </div>
                <div className={styles.nodeHeaderRight}>
                  <span className={styles.nodePortTag}>TRAITS → ASSET SPEC</span>
                </div>
              </div>

              <div className={styles.nodeBody}>
                <div className={styles.kindTabs} role="group" aria-label="Asset kind">
                  {ASSET_KINDS.map((kind) => (
                    <button
                      key={kind.id}
                      type="button"
                      className={styles.kindTab}
                      aria-pressed={store.assetKind === kind.id}
                      onClick={() => store.patch({ assetKind: kind.id })}
                    >
                      {kind.icon}
                      <span>{kind.label}</span>
                    </button>
                  ))}
                </div>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    <span>Asset Name</span>
                    <span className={styles.fieldHint}>Used for library folders &amp; reusable ID</span>
                  </span>
                  <input
                    type="text"
                    className={styles.textInput}
                    value={store.assetName}
                    onChange={(e) => store.patch({ assetName: e.target.value })}
                    placeholder={
                      store.assetKind === 'character'
                        ? 'e.g. Marie Curie (1911) or General Lafayette'
                        : store.assetKind === 'object'
                          ? 'e.g. 1840 Brass Astrolabe'
                          : store.assetKind === 'place'
                            ? 'e.g. Montmartre Courtyard 1898'
                            : 'e.g. Signing the Treaty at Candlelight'
                    }
                  />
                </label>

                {store.assetKind === 'character' && (
                  <>
                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Age &amp; Era</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.character.age}
                          onChange={(e) => store.patchCharacter({ age: e.target.value })}
                          placeholder="e.g. 44 years old, 1911"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Build &amp; Proportions</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.character.proportions}
                          onChange={(e) => store.patchCharacter({ proportions: e.target.value })}
                          placeholder="e.g. 168 cm, slender, erect posture"
                        />
                      </label>
                    </div>

                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Clothes &amp; Period Attire</span>
                      <input
                        type="text"
                        className={styles.textInput}
                        value={store.character.clothes}
                        onChange={(e) => store.patchCharacter({ clothes: e.target.value })}
                        placeholder="e.g. High-collared dark wool dress, small lace trim, lab apron"
                      />
                    </label>

                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                          <span>Height (cm)</span>
                          <span className={styles.fieldHint} data-studio-height={store.heightCm ?? ''}>
                            {store.heightCm ? formatHeight(store.heightCm) : 'Not set — nothing is sent'}
                          </span>
                        </span>
                        <input
                          type="number"
                          min={40}
                          max={250}
                          className={styles.textInput}
                          value={store.heightCm ?? ''}
                          onChange={(e) => { const cm = Math.round(Number(e.target.value)); store.patch({ heightCm: e.target.value !== '' && cm > 0 ? cm : null }); }}
                          placeholder="e.g. 172"
                          data-studio-field="heightCm"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Build</span>
                        <select
                          className={styles.selectInput}
                          value={store.build}
                          onChange={(e) => store.patch({ build: e.target.value })}
                          data-studio-field="build"
                        >
                          <option value="">Not set</option>
                          {BUILDS.map((b) => <option key={b} value={b}>{b[0].toUpperCase() + b.slice(1)}</option>)}
                        </select>
                      </label>
                    </div>

                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                          <span>Ages</span>
                          <span className={styles.fieldHint}>First = the bible age; more = age stages</span>
                        </span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.ages}
                          onChange={(e) => store.patch({ ages: e.target.value })}
                          placeholder="e.g. 20, 45, 70"
                          data-studio-field="ages"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                          <span>Looks</span>
                          <span className={styles.fieldHint}>The first look wears the clothes above</span>
                        </span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.looks}
                          onChange={(e) => store.patch({ looks: e.target.value })}
                          placeholder="e.g. Natural, Smoky"
                          data-studio-field="looks"
                        />
                      </label>
                    </div>

                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                          <span>Voice &amp; Speech</span>
                          <span className={styles.fieldHint}>Saved in the bible (never sent to pictures)</span>
                        </span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.character.voice}
                          onChange={(e) => store.patchCharacter({ voice: e.target.value })}
                          placeholder="e.g. Soft, measured Polish-accented French"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>
                          <span>Distinguishing Marks</span>
                          <span className={styles.fieldHint}>Identity lock: separate with ;</span>
                        </span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.character.distinguishingMarks}
                          onChange={(e) => store.patchCharacter({ distinguishingMarks: e.target.value })}
                          placeholder="e.g. Tied-back wavy hair, intense gaze"
                        />
                      </label>
                    </div>

                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>Emotions &amp; Expressions</span>
                      <div className={styles.chipWrap}>
                        {EMOTION_OPTIONS.map((emo) => (
                          <button
                            key={emo}
                            type="button"
                            className={styles.chip}
                            aria-pressed={store.character.emotions.includes(emo)}
                            onClick={() => store.toggleEmotion(emo)}
                          >
                            {emo}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {store.assetKind === 'object' && (
                  <>
                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Era &amp; Origin</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.object.eraOrigin}
                          onChange={(e) => store.patchObject({ eraOrigin: e.target.value })}
                          placeholder="e.g. 1840 Paris workshop"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Condition</span>
                        <select
                          className={styles.selectInput}
                          value={store.object.condition}
                          onChange={(e) =>
                            store.patchObject({
                              condition: e.target.value as 'pristine' | 'used' | 'weathered' | 'relic',
                            })
                          }
                        >
                          <option value="pristine">Pristine / New</option>
                          <option value="used">Used / Period wear</option>
                          <option value="weathered">Weathered / Patina</option>
                          <option value="relic">Ancient relic</option>
                        </select>
                      </label>
                    </div>
                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Materials</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.object.materials}
                          onChange={(e) => store.patchObject({ materials: e.target.value })}
                          placeholder="e.g. Engraved brass, walnut wood, hand-blown glass"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Dimensions &amp; Scale</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.object.dimensions}
                          onChange={(e) => store.patchObject({ dimensions: e.target.value })}
                          placeholder="e.g. 24 cm diameter, handheld"
                        />
                      </label>
                    </div>
                  </>
                )}

                {store.assetKind === 'place' && (
                  <>
                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Location &amp; Era</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.place.locationEra}
                          onChange={(e) => store.patchPlace({ locationEra: e.target.value })}
                          placeholder="e.g. Paris Left Bank, 1905"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Time of Day &amp; Weather</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.place.weather}
                          onChange={(e) => store.patchPlace({ weather: e.target.value })}
                          placeholder="e.g. Overcast autumn morning, wet cobblestones"
                        />
                      </label>
                    </div>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Architecture &amp; Landmarks</span>
                      <input
                        type="text"
                        className={styles.textInput}
                        value={store.place.architecture}
                        onChange={(e) => store.patchPlace({ architecture: e.target.value })}
                        placeholder="e.g. Haussmann limestone facades, cast-iron street lamps"
                      />
                    </label>
                  </>
                )}

                {store.assetKind === 'action' && (
                  <>
                    <div className={styles.fieldRow}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Performers / Subjects</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.action.performers}
                          onChange={(e) => store.patchAction({ performers: e.target.value })}
                          placeholder="e.g. Two officers examining a parchment map"
                        />
                      </label>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Motion Arc &amp; Beats</span>
                        <input
                          type="text"
                          className={styles.textInput}
                          value={store.action.motionArc}
                          onChange={(e) => store.patchAction({ motionArc: e.target.value })}
                          placeholder="e.g. Leaning forward, pointing, turning toward window"
                        />
                      </label>
                    </div>
                  </>
                )}

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    <span>Creative Direction (Your Prompt — Never Overwritten)</span>
                    <span className={styles.fieldHint}>⌘↵ to generate</span>
                  </span>
                  <textarea
                    id="prompt-textarea-multiline"
                    ref={promptRef}
                    className={styles.textArea}
                    rows={3}
                    value={store.prompt}
                    onChange={(e) => store.patch({ prompt: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        void handleGenerateBoard();
                      }
                    }}
                    placeholder="Add any specific visual direction, historical accuracy notes, or framing cues…"
                  />
                </label>
              </div>
            </article>

            {/* ═══ NODE 03: MULTI-ASSET SCALE & PROPORTIONS ══════ */}
            <article
              ref={(el) => { nodeRefs.current['node-3'] = el; }}
              className={styles.nodeCard}
              data-bypassed={!store.proportionsEnabled ? 'true' : undefined}
              onClick={() => setFocusedNode('node-3')}
            >
              <div className={styles.nodeHeader} data-tone="violet">
                <div className={styles.nodeHeaderLeft}>
                  <span className={styles.nodeIndex}>03</span>
                  <h2 className={styles.nodeName}>Multi-Asset Scale &amp; Proportions</h2>
                </div>
                <div className={styles.nodeHeaderRight}>
                  <span className={styles.nodePortTag}>CAST → SCALE CHART</span>
                  <button
                    type="button"
                    className={styles.bypassSwitch}
                    aria-pressed={store.proportionsEnabled}
                    onClick={() => store.patch({ proportionsEnabled: !store.proportionsEnabled })}
                  >
                    {store.proportionsEnabled ? 'Enabled' : 'Bypassed'}
                  </button>
                </div>
              </div>

              <div className={styles.nodeBody}>
                <ProportionScaleChart items={store.proportionCast} />

                <div className={styles.castList}>
                  {store.proportionCast.map((member) => (
                    <div key={member.id} className={styles.castRow}>
                      <input
                        type="text"
                        className={styles.textInput}
                        aria-label="Asset name in lineup"
                        value={member.name}
                        onChange={(e) => store.updateCastMember(member.id, { name: e.target.value })}
                        placeholder="Character / Object name"
                      />
                      <select
                        className={styles.selectInput}
                        aria-label="Asset kind in lineup"
                        value={member.kind}
                        onChange={(e) =>
                          store.updateCastMember(member.id, { kind: e.target.value as AssetKind })
                        }
                      >
                        <option value="character">Character</option>
                        <option value="object">Object</option>
                        <option value="place">Structure</option>
                      </select>
                      <input
                        type="number"
                        min={5}
                        max={2000}
                        className={styles.textInput}
                        aria-label="Height in centimeters"
                        value={member.heightCm}
                        onChange={(e) =>
                          store.updateCastMember(member.id, {
                            heightCm: Math.max(5, Number(e.target.value) || 0),
                          })
                        }
                        title="Height in cm"
                      />
                      <input
                        type="text"
                        className={styles.textInput}
                        aria-label="Proportion note"
                        value={member.note}
                        onChange={(e) => store.updateCastMember(member.id, { note: e.target.value })}
                        placeholder="Role / stance note"
                      />
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`Remove ${member.name}`}
                        disabled={store.proportionCast.length <= 1}
                        onClick={() => store.removeCastMember(member.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>

                <div>
                  <button
                    type="button"
                    className="gn-btn"
                    data-variant="ghost"
                    data-size="sm"
                    onClick={() => {
                      if (!store.proportionsEnabled) store.patch({ proportionsEnabled: true });
                      store.addCastMember();
                    }}
                  >
                    <Plus size={13} />
                    <span>Add Asset to Proportion Lineup</span>
                  </button>
                </div>
              </div>
            </article>

            {/* ═══ NODE 04: BOARDS, ANGLES, STYLES & EVOLUTION ═══ */}
            <article
              ref={(el) => { nodeRefs.current['node-4'] = el; }}
              className={styles.nodeCard}
              onClick={() => setFocusedNode('node-4')}
            >
              <div className={styles.nodeHeader} data-tone="cyan">
                <div className={styles.nodeHeaderLeft}>
                  <span className={styles.nodeIndex}>04</span>
                  <h2 className={styles.nodeName}>Reference Boards &amp; Space/Time Evolution</h2>
                </div>
                <div className={styles.nodeHeaderRight}>
                  <span className={styles.nodePortTag}>ANGLES + ERAS → SHEET</span>
                </div>
              </div>

              <div className={styles.nodeBody}>
                <div className={styles.boardGrid} role="group" aria-label="Reference board layout">
                  {BOARD_LAYOUTS.map((layout) => (
                    <button
                      key={layout.id}
                      type="button"
                      className={styles.boardCard}
                      aria-pressed={store.boardLayout === layout.id}
                      onClick={() =>
                        store.patch({
                          boardLayout: layout.id,
                          aspectPreset: layout.defaultAspect,
                          ...(layout.id === 'time-evolution' ? { evolutionEnabled: true } : {}),
                          ...(layout.id === 'proportion-lineup' ? { proportionsEnabled: true } : {}),
                        })
                      }
                    >
                      <span className={styles.boardCardTitle}>{layout.label}</span>
                      <span className={styles.boardCardDesc}>{layout.shortDesc}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Camera Angles &amp; Views</span>
                  <div className={styles.chipWrap}>
                    {ANGLE_OPTIONS.map((angle) => (
                      <button
                        key={angle}
                        type="button"
                        className={styles.chip}
                        aria-pressed={store.selectedAngles.includes(angle)}
                        onClick={() => store.toggleAngle(angle)}
                      >
                        {angle}
                      </button>
                    ))}
                  </div>
                </div>

                {store.assetKind === 'character' && (
                  <>
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>
                        <span>Angles board</span>
                        <span className={styles.fieldHint}>More than one view adds a Camera Angle board</span>
                      </span>
                      <div className={styles.chipWrap} role="group" aria-label="Angles board">
                        {ANGLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className={styles.chip}
                            aria-pressed={store.anglePreset === preset.id}
                            onClick={() => store.patch({ anglePreset: preset.id })}
                            data-angle-preset={preset.id}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>
                        <span>Light set-ups</span>
                        <span className={styles.fieldHint}>One Light Room board per set-up</span>
                      </span>
                      <div className={styles.chipWrap} role="group" aria-label="Light set-ups">
                        {LIGHT_SETUP_OPTIONS.map((light) => (
                          <button
                            key={light.id}
                            type="button"
                            className={styles.chip}
                            aria-pressed={store.lightSetups.includes(light.id)}
                            onClick={() => store.toggleLightSetup(light.id)}
                            data-light-setup={light.id}
                          >
                            {light.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div className={styles.field}>
                  <span className={styles.fieldLabel}>
                    <span>Visual Styles</span>
                    <span className={styles.fieldHint}>Pick multiple for Multi-Style Board</span>
                  </span>
                  <div className={styles.chipWrap}>
                    {BOARD_STYLE_OPTIONS.map((styleName) => (
                      <button
                        key={styleName}
                        type="button"
                        className={styles.chip}
                        aria-pressed={store.selectedStyles.includes(styleName)}
                        onClick={() => store.toggleStyle(styleName)}
                      >
                        {styleName}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.field}>
                  <span className={styles.fieldLabel}>
                    <span>Space &amp; Time Evolution Stages</span>
                    <button
                      type="button"
                      className={styles.bypassSwitch}
                      aria-pressed={store.evolutionEnabled || store.boardLayout === 'time-evolution'}
                      onClick={() => store.patch({ evolutionEnabled: !store.evolutionEnabled })}
                    >
                      {store.evolutionEnabled || store.boardLayout === 'time-evolution'
                        ? 'Timeline ON'
                        : 'Timeline OFF'}
                    </button>
                  </span>

                  {(store.evolutionEnabled || store.boardLayout === 'time-evolution') && (
                    <>
                      <div className={styles.stagesList}>
                        {store.evolutionStages.map((stage, idx) => (
                          <div key={stage.id} className={styles.stageRow}>
                            <span className={styles.stageIndex}>{idx + 1}</span>
                            <input
                              type="text"
                              className={styles.textInput}
                              value={stage.label}
                              onChange={(e) => store.updateEvolutionStage(stage.id, { label: e.target.value })}
                              placeholder="Stage label"
                            />
                            <input
                              type="text"
                              className={styles.textInput}
                              value={stage.eraOrSpace}
                              onChange={(e) =>
                                store.updateEvolutionStage(stage.id, { eraOrSpace: e.target.value })
                              }
                              placeholder="Year / Location"
                            />
                            <input
                              type="text"
                              className={styles.textInput}
                              value={stage.notes}
                              onChange={(e) => store.updateEvolutionStage(stage.id, { notes: e.target.value })}
                              placeholder="Aging, wardrobe, wear notes…"
                            />
                            <button
                              type="button"
                              className={styles.iconBtn}
                              aria-label={`Remove stage ${stage.label}`}
                              disabled={store.evolutionStages.length <= 1}
                              onClick={() => store.removeEvolutionStage(stage.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div>
                        <button
                          type="button"
                          className="gn-btn"
                          data-variant="ghost"
                          data-size="sm"
                          onClick={store.addEvolutionStage}
                        >
                          <Plus size={13} />
                          <span>Add Evolution Stage</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </article>

            {/* ═══ NODE 05: COMPILED PIPELINE & RENDER OUTPUT ════ */}
            <article
              ref={(el) => { nodeRefs.current['node-5'] = el; }}
              className={styles.nodeCard}
              data-span="full"
              onClick={() => setFocusedNode('node-5')}
            >
              <div className={styles.nodeHeader} data-tone="emerald">
                <div className={styles.nodeHeaderLeft}>
                  <span className={styles.nodeIndex}>05</span>
                  <h2 className={styles.nodeName}>Compiled Pipeline &amp; Render Output</h2>
                </div>
                <div className={styles.nodeHeaderRight}>
                  <span className={styles.nodePortTag}>GRAPH → HD BOARD + LIBRARY</span>
                </div>
              </div>

              <div className={styles.nodeBody}>
                {/* Aspect, Variations, Lighting, Camera */}
                <div className={styles.fieldRow}>
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>Board Aspect &amp; Resolution</span>
                    <div className={styles.chipWrap}>
                      {ASSET_ASPECT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={styles.chip}
                          aria-pressed={store.aspectPreset === preset.id}
                          onClick={() => store.patch({ aspectPreset: preset.id })}
                        >
                          <strong>{preset.label}</strong>
                          <span>{preset.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={styles.fieldRow}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>
                        <span className={styles.labelWithIcon}>
                          <Sliders size={11} />
                          <span>Lighting</span>
                        </span>
                      </span>
                      <select
                        className={styles.selectInput}
                        value={store.lighting}
                        onChange={(e) => store.patch({ lighting: e.target.value })}
                      >
                        {LIGHTING_OPTIONS.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>Camera &amp; Lens</span>
                      <select
                        className={styles.selectInput}
                        value={store.camera}
                        onChange={(e) => store.patch({ camera: e.target.value })}
                      >
                        {CAMERA_OPTIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className={styles.fieldRow}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Negative Prompt (Avoid)</span>
                    <input
                      type="text"
                      className={styles.textInput}
                      value={store.negativePrompt}
                      onChange={(e) => store.patch({ negativePrompt: e.target.value })}
                      placeholder="blurry, artifacts, modern clothing, inconsistent face…"
                    />
                  </label>

                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>Variations per Run</span>
                    <div className={styles.chipWrap}>
                      {[1, 2, 4].map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={styles.chip}
                          aria-pressed={store.imageCount === count}
                          onClick={() => store.patch({ imageCount: count })}
                        >
                          ×{count} {count === 1 ? 'board' : 'boards'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Compiled Prompt Preview */}
                <div className={styles.compiledBox}>
                  <div className={styles.compiledHeader}>
                    <button
                      type="button"
                      className={styles.compiledToggle}
                      aria-expanded={showCompiled}
                      onClick={() => setShowCompiled((v) => !v)}
                    >
                      {showCompiled ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <span>Live Compiled Node Prompt ({compiledPrompt.length} chars)</span>
                    </button>
                    <button
                      type="button"
                      className="gn-btn"
                      data-variant="ghost"
                      data-size="sm"
                      onClick={() => void handleCopyCompiled()}
                    >
                      {copiedCompiled ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedCompiled ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  {showCompiled && <p className={styles.compiledText}>{compiledPrompt}</p>}
                </div>

                {genError && <div className={styles.errorBox}>{genError}</div>}

                {/* Render Action Bar */}
                <div className={styles.outputBar}>
                  <div className={styles.outputMeta}>
                    <span className={styles.modelPill}>
                      <Sparkles size={11} />
                      <span>Nanobanana</span>
                      <code>{model}</code>
                    </span>
                    <span className={styles.dimLabel}>
                      {dimensions.width}×{dimensions.height} · {totalRefs} ref{totalRefs === 1 ? '' : 's'}
                    </span>
                    {!keyValid && (
                      <button
                        type="button"
                        className="gn-btn"
                        data-variant="ghost"
                        data-size="sm"
                        onClick={() => onOpenSettings('models')}
                      >
                        <AlertCircle size={12} />
                        <span>Add API key in Settings</span>
                      </button>
                    )}
                  </div>

                  <div className={styles.outputActions}>
                    <button
                      type="button"
                      className="gn-btn"
                      data-variant="ghost"
                      data-size="sm"
                      onClick={() => void handleSaveBible()}
                      aria-disabled={Boolean(busy)}
                    >
                      <FolderPlus size={13} />
                      <span>Save bible</span>
                    </button>
                    <button
                      type="button"
                      className="gn-btn"
                      data-variant="ghost"
                      data-size="sm"
                      onClick={() => void handleOpenInWorkshopGraph('new')}
                      aria-disabled={Boolean(busy)}
                    >
                      <GitBranch size={13} />
                      <span>Open as Workshop Graph</span>
                    </button>
                    <button
                      type="button"
                      className="gn-btn"
                      data-variant="primary"
                      onClick={() => void handleGenerateBoard()}
                      disabled={isGenerating}
                    >
                      <Sparkles size={14} />
                      <span>{isGenerating ? 'Generating…' : 'Generate Asset Board'}</span>
                    </button>
                  </div>
                </div>

                {/* Inline Generated Boards Gallery (Iterative Feedback Loop!) */}
                {generatedImages.length > 0 && (
                  <div className={styles.resultsPanel}>
                    <div className={styles.resultsTop}>
                      <span className={styles.resultsHeading}>
                        Generated Reference Boards ({generatedImages.length})
                      </span>
                      <button
                        type="button"
                        className="gn-btn"
                        data-variant="ghost"
                        data-size="sm"
                        onClick={() => patchHome({ generatedImages: [] })}
                      >
                        Clear
                      </button>
                    </div>
                    <div className={styles.resultsGrid}>
                      {generatedImages.map((img, idx) => (
                        <div key={img.id} className={styles.resultCard}>
                          <img src={img.dataUrl} alt={img.prompt.slice(0, 80)} className={styles.resultImg} />
                          <div className={styles.resultActions}>
                            <button
                              type="button"
                              className={styles.resultActionBtn}
                              title="Feed this clean HD image back into Node 01 to generate turnarounds or style boards"
                              onClick={async () => {
                                try {
                                  const file = await dataUrlToLibrary(img.dataUrl, `${slugify(store.assetName.trim() || 'restored')}-${idx + 1}.png`);
                                  store.addStudioFiles('refFiles', [file]);
                                } catch (err) {
                                  addToast({ type: 'error', title: 'Not attached', message: err instanceof Error ? err.message : 'Could not store the picture', duration: 4500 });
                                  return;
                                }
                                jumpToNode('node-1');
                                addToast({
                                  type: 'success',
                                  title: 'Attached to Node 01 as Reference',
                                  message: 'Now switch Node 04 to Turnaround, Multi-Style, or Time Evolution!',
                                  duration: 3800,
                                });
                              }}
                            >
                              <RefreshCw size={11} />
                              <span>Use as Ref</span>
                            </button>
                            <button
                              type="button"
                              className={styles.resultActionBtn}
                              onClick={() => saveImageToAssetLibrary(img, idx)}
                            >
                              <FolderPlus size={11} />
                              <span>Save</span>
                            </button>
                            {onEditInWorkshop && (
                              <button
                                type="button"
                                className={styles.resultActionBtn}
                                onClick={() => onEditInWorkshop(img)}
                              >
                                <GitBranch size={11} />
                                <span>Workshop</span>
                              </button>
                            )}
                            <a
                              href={img.dataUrl}
                              download={`${slugify(store.assetName || 'asset-board')}-${idx + 1}.png`}
                              className={styles.resultActionBtn}
                            >
                              <Download size={11} />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
