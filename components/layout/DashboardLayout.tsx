/**
 * DashboardLayout — Home page shell.
 *
 * Thin page after the H1-B split (R-architect-2): the sections live in components/home/** and read the home store
 * with one selector per value, so typing in the search or the prompt never re-renders this shell, the left panel,
 * or the closed Settings / Drawing Studio.
 */
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import styles from './DashboardLayout.module.css';
import { ConnectionBanner } from '../ui/ConnectionBanner';
import { SettingsModal } from './SettingsModal';
import { HomeLeftPanel } from '../dashboard/HomeLeftPanel';
import { SpendPanel } from '../dashboard/SpendPanel';
import { useProjectSync, saveProjectWorkspaceState } from '../../hooks/useProjectSync';
import { useUserStore } from '../../stores/userStore';
import { useProjectsStore } from '../../stores/projectsStore';
import { useDashboardStore } from '../../stores/dashboardStore';
import { useToastStore } from '../../stores/toastStore';
import {
  HomeTopBar, HomeViewBar, HomeFilterBar, HomeResults, GenerationResultsStrip, AssetCreatorStudio,
  useHomeStore, prependImages, resetHome,
  type GeneratedImage, type MainTab, type SettingsTab,
} from '../home';

const DrawingStudio = dynamic(() => import('../draw/DrawingStudio').then((m) => m.DrawingStudio), { ssr: false });

const DRAW_TOOLS = new Set(['brush', 'eraser', 'shape-rect', 'shape-ellipse', 'text', 'picker', 'pointer']);
const DRAW_INITIAL = { name: 'Drawing', width: 1600, height: 1000, source: { kind: 'home' as const } };

export function DashboardLayout() {
  const router = useRouter();
  const [mainTab, setMainTab] = useState<MainTab>('projects');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account');
  const [leftPanelPath, setLeftPanelPath] = useState<string>('');
  const [heroExpanded, setHeroExpanded] = useState(false);
  const [creatorMode, setCreatorMode] = useState<'generate' | 'template'>('generate');
  const [drawOpen, setDrawOpen] = useState(false);
  const [triggerNewProject, setTriggerNewProject] = useState(0);
  const [activeToolbarAction, setActiveToolbarAction] = useState<string>('');
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const { openProjectFromDashboard } = useProjectSync();
  const addProject = useProjectsStore((s) => s.addProject);
  const addToast = useToastStore((s) => s.addToast);

  // The home store outlives the component; clear it when leaving /home (same lifetime as the old local state).
  useEffect(() => resetHome, []);

  const openSettings = useCallback((tab: SettingsTab) => { setSettingsTab(tab); setSettingsOpen(true); }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const newProject = useCallback(() => { setHeroExpanded(false); setTriggerNewProject((k) => k + 1); }, []);
  const handleSelectTab = useCallback((tab: MainTab) => { setMainTab(tab); setHeroExpanded(false); }, []);

  const leaveFor = useCallback((projectId: string, url: string) => {
    const cur = useUserStore.getState().currentProject;
    void saveProjectWorkspaceState(cur.id, cur.name);
    openProjectFromDashboard(projectId);
    router.push(url);
  }, [router, openProjectFromDashboard]);

  const handleOpenProject = useCallback((projectId: string) => leaveFor(projectId, `/project/${projectId}`), [leaveFor]);

  const editInWorkshop = useCallback((img: GeneratedImage) => {
    const { selectedPlatform, selectedStyle } = useHomeStore.getState();
    const safeName = img.prompt.slice(0, 40).replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'Generated';
    const created = addProject({ name: safeName, tags: [selectedPlatform] });
    localStorage.setItem('ars:quick-create', JSON.stringify({
      prompt: img.prompt, style: selectedStyle, imageCount: 1,
      projectId: created.id, prefillDataUrl: img.dataUrl, createdAt: Date.now(),
    }));
    leaveFor(created.id, `/project/${created.id}?quickcreate=1`);
  }, [addProject, leaveFor]);

  const handleToolbarAction = useCallback((id: string) => {
    if (id === 'gen-close') { setHeroExpanded(false); setActiveToolbarAction(''); return; }
    setActiveToolbarAction(id);
    if (DRAW_TOOLS.has(id)) { setDrawOpen(true); return; }
    switch (id) {
      case 'gen-image':
        setCreatorMode('generate');
        setHeroExpanded(true);
        setTimeout(() => promptRef.current?.focus(), 80);
        break;
      case 'character':
        setCreatorMode('generate');
        setHeroExpanded(true);
        break;
      case 'template':
        setCreatorMode('template');
        setHeroExpanded(true);
        break;
      case 'export': {
        const recent = useProjectsStore.getState().projects[0];
        if (recent) router.push(`/project/${recent.id}`);
        break;
      }
      case 'publish':
        openSettings('publishing');
        break;
      case 'gen-video':
      case 'gen-music':
        addToast({ type: 'info', title: id === 'gen-video' ? 'Video Generation' : 'Music Generation', message: 'This module is coming soon. Stay tuned!', duration: 4000 });
        break;
    }
  }, [router, addToast, openSettings]);

  const toggleAssetCreator = useCallback(() => { setCreatorMode('generate'); setHeroExpanded((open) => !open); }, []);
  const openTemplate = useCallback(() => { setCreatorMode('template'); setHeroExpanded(true); }, []);
  const closeAssetCreator = useCallback(() => setHeroExpanded(false), []);
  const noop = useCallback(() => {}, []);
  const closeDraw = useCallback(() => setDrawOpen(false), []);
  const applyDraw = useCallback(({ png }: { png: string }) => {
    prependImages([{ id: `draw-${Date.now()}`, dataUrl: png, prompt: 'Hand-drawn composition', seed: undefined, assetId: undefined, createdAt: Date.now() }]);
    setDrawOpen(false);
  }, []);
  const drawSettings = useCallback(() => openSettings('models'), [openSettings]);

  return (
    <div id="dashboard-layout-root-page-region" className={styles.root}>
      <HomeTopBar onOpenSettings={openSettings} />
      <ConnectionBanner />
      <SettingsModal isOpen={settingsOpen} onClose={closeSettings} defaultTab={settingsTab} />

      <div id="app-shell-workspace-region" className={styles.bodyWrap}>
        <HomeLeftPanel
          onSelectFolder={(id) => {
            setLeftPanelPath(id);
            setHeroExpanded(false);
            const dash = useDashboardStore.getState();
            if (id === 'all-assets') {
              setMainTab('assets');
              return;
            }
            const scope = id === '/projects'
              ? 'all'
              : id.startsWith('project-folder:')
                ? id.slice('project-folder:'.length)
                : id.startsWith('canvas:')
                  ? id.split(':')[1]
                  : null;
            if (scope) {
              setMainTab('projects');
              dash.setProjectScope(scope);
              if (scope === 'all') {
                dash.setGlobalPath('/projects');
              } else {
                const proj = useProjectsStore.getState().getProject(scope);
                if (proj) {
                  const slug = proj.folderPath || `/projects/${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || proj.id}`;
                  dash.setGlobalPath(slug);
                }
              }
            } else if (id.startsWith('/projects/')) {
              setMainTab('projects');
              dash.setProjectScope('all');
              dash.setGlobalPath(id);
            } else if (id.startsWith('/')) {
              setMainTab('assets');
            }
          }}
          onNewFolder={noop}
          onToggleAssetCreator={toggleAssetCreator}
          assetCreatorOpen={heroExpanded && creatorMode === 'generate'}
          onOpenTemplate={openTemplate}
          onToolAction={handleToolbarAction}
          activeTool={activeToolbarAction}
          selectedPath={leftPanelPath}
        />

        <div className={styles.mainContent}>
          <HomeViewBar mainTab={mainTab} onTab={handleSelectTab} onNewProject={newProject} />
          {heroExpanded ? (
            <AssetCreatorStudio
              promptRef={promptRef}
              onOpenSettings={openSettings}
              onClose={closeAssetCreator}
              onEditInWorkshop={editInWorkshop}
            />
          ) : (
            <>
              <main id="content-grid-main-scrollable" className={styles.main}>
                <div className={styles.mainColumn}>
                  <SpendPanel />
                  <HomeFilterBar />
                  <HomeResults mainTab={mainTab} onOpenProject={handleOpenProject} triggerNew={triggerNewProject} />
                </div>
              </main>
              <GenerationResultsStrip onEditInWorkshop={editInWorkshop} />
            </>
          )}
          {/* Drawing Studio (components/draw): brushes, layers, text, AI fill. */}
          <DrawingStudio open={drawOpen} onClose={closeDraw} initial={DRAW_INITIAL} applyLabel="Add to results"
            onApply={applyDraw} onOpenSettings={drawSettings} />
        </div>
      </div>
    </div>
  );
}

export default DashboardLayout;
