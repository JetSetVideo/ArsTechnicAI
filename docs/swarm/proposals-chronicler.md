# Proposals — chronicler (W5H wiring for the parent)

Every patch below is **anchor → replacement** against the tree as read on 2026-11-26. The parent applies them
(those files are not mine). Library side is done and gated: `lib/telemetry/w5h.ts`, `lib/telemetry/debug.ts`,
`hooks/useW5H.ts`, `components/debug/DebugHud.tsx` (+ `.module.css`), tests in `tests/lib/telemetry/w5h.test.ts`.

Vocabulary used below: **surface** = the `data-surface` value of the closest ancestor (WHERE.surface);
**span** = one event emitted at `end(outcome)` with `how.durationMs` filled; **parentId** = causality link carried
in `what.detail.parentId` (children of a span); **intent/step** = WHY, set once and inherited by later events.

---

## P1 — `pages/_app.tsx`: boot the client, mirror stores, mount the HUD

Anchor 1 (imports):
```tsx
import { installAuthFetch } from "@/lib/auth/fetchAuth";
```
Replacement:
```tsx
import { installAuthFetch } from "@/lib/auth/fetchAuth";
import { useW5HBoot } from "@/hooks/useW5H";
import DebugHud from "@/components/debug/DebugHud";
```

Anchor 2:
```tsx
function SyncManager() {
  useSyncOnReconnect();
  useDeviceSync();
  return null;
}
```
Replacement:
```tsx
function SyncManager() {
  useSyncOnReconnect();
  useDeviceSync();
  // W5H: binds window.__ars, input-device listeners, 5 s flush to /api/telemetry/logs,
  // pagehide/visibilitychange sendBeacon, window.onerror, and mirrors logStore/errorStore.
  useW5HBoot();
  return null;
}
```

Anchor 3:
```tsx
      <ToastContainer />
    </SessionProvider>
```
Replacement:
```tsx
      <ToastContainer />
      <DebugHud />
    </SessionProvider>
```
Cost when debug is off: DebugHud's single mount effect reads `?debug` / `localStorage['ars-debug']`, gets `null`
from `installDebug()`, and returns. No PerformanceObserver, no interval, no DOM. SSR and first client render are
both `null` → no hydration mismatch.

Store bridge mapping (in `useW5HBoot`): `errorStore` entry → `stream:'error'`, `action:'error.<code>'`,
`how.error = message`. `logStore` entry → `action = type with '_'→'.'` (e.g. `generation.complete`), stream from
the actor (user/agent); `*_fail` types → `stream:'error'`. Entries already present at boot are history and are
not re-sent; digest entries (`isDigest`) are skipped. *Deviation from the task text:* the task said "mirrored
(stream 'error')"; mirroring ordinary action-log lines as errors would pollute the error stream, so only error
entries go to `error`. Say so if you want everything in `error`.

---

## P2 — `components/layout/DashboardLayout.tsx:734` — New Project button

Anchor 1 (any existing import line near the top — add one line after it):
```tsx
import styles from
```
→ add below the styles import:
```tsx
import { w5h } from '@/lib/telemetry/w5h';
```

Anchor 2:
```tsx
              onClick={() => setTriggerNewProject(k => k + 1)}>New Project</Button>
```
Replacement:
```tsx
              onClick={(e) => {
                w5h.setIntent('create-project', 'open');
                w5h.track({ action: 'project.new.click', surface: 'dashboard-toolbar', target: e?.currentTarget ?? null });
                setTriggerNewProject(k => k + 1);
              }}>New Project</Button>
```
(If `Button` does not forward the event, drop `target`; the `surface` still answers WHERE.)

---

## P3 — `components/dashboard/ProjectsGrid.tsx` — Create New Project modal

Designed to survive the W2 multi-select rewrite: chips only need two data attributes; one delegated
`onClickCapture` on the modal records every chip toggle, so no per-group handler changes.

Anchor 1 (imports):
```tsx
import styles from './ProjectsGrid.module.css';
```
Replacement:
```tsx
import styles from './ProjectsGrid.module.css';
import { useW5H } from '@/hooks/useW5H';
import type { W5HSpan } from '@/lib/telemetry/w5h';
```

Anchor 2 (state block — must come AFTER `editingProject` is declared, line 380, or the deps array hits the TDZ):
```tsx
  const [editingProject, setEditingProject] = useState<string | null>(null);
```
Replacement:
```tsx
  const [editingProject, setEditingProject] = useState<string | null>(null);
  const w5hModal = useW5H('create-project-modal');
  const modalSpan = useRef<W5HSpan | null>(null);
  const chipsToggled = useRef(0);
  // One span per modal session: opened → (create | cancel). Children carry parentId = span id.
  useEffect(() => {
    if (showCreateModal && !modalSpan.current) {
      chipsToggled.current = 0;
      w5hModal.setIntent('create-project', editingProject ? 'edit' : 'choose');
      modalSpan.current = w5hModal.span('project.modal', { detail: { mode: editingProject ? 'edit' : 'create' } });
      modalSpan.current.track({ action: 'project.modal.open', surface: 'create-project-modal' });
    }
    if (!showCreateModal && modalSpan.current) {
      // Closed without save (backdrop / ×): the save path ends the span first, so this is a cancel.
      modalSpan.current.end('cancel', { detail: { chipsToggled: chipsToggled.current } });
      modalSpan.current = null;
    }
  }, [showCreateModal, editingProject, w5hModal]);
  const onModalClickCapture = (e: { target: EventTarget | null }) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-w5h-group]');
    if (!chip) return;
    const pressed = chip.getAttribute('aria-pressed');
    const wasOn = pressed !== null ? pressed === 'true' : chip.classList.contains(styles.choiceOn);
    chipsToggled.current += 1;
    modalSpan.current?.track({
      action: 'chip.toggle',
      surface: 'create-project-modal',
      target: chip,
      detail: { group: chip.dataset.w5hGroup, value: chip.dataset.w5hValue, on: !wasOn },
    });
  };
```
(`useRef`/`useEffect` are already imported — ProjectsGrid.tsx:7. No `React.` namespace is used, so no new React import.)

Anchor 3 (save — answers **Q-frontend-6**):
```tsx
    if (editingProject) {
      updateProject(editingProject, projectData);
```
Replacement:
```tsx
    if (modalSpan.current) {
      const s = modalSpan.current;
      modalSpan.current = null; // so the close effect does not also record a cancel
      s.end('ok', {
        action: editingProject ? 'project.update' : 'project.create',
        detail: {
          // W2 multi-select: replace with projectData.formats / projectData.aspectRatios when they exist.
          formats: [newProjectType],
          aspectRatios: [newProjectAspectRatio],
          styles: draftStyles.length, genres: draftGenres.length, platforms: draftPlatforms.length,
          locations: draftLocations.length, tags: tags.length, named: Boolean(trimmedName),
          chipsToggled: chipsToggled.current,
        },
      });
      // msOpenToCreate = how.durationMs of this event (span open → save).
    }
    if (editingProject) {
      updateProject(editingProject, projectData);
```
The project **name** and tag text are not recorded (user content); counts only.

Anchor 4 (modal root — WHERE.surface for every click inside):
```tsx
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
```
Replacement:
```tsx
          <div className={styles.modal} data-surface="create-project-modal" onClickCapture={onModalClickCapture} onClick={(e) => e.stopPropagation()}>
```

Anchor 5 (cancel reason — × button):
```tsx
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
```
Replacement:
```tsx
                onClick={() => { modalSpan.current?.track({ action: 'project.modal.close', surface: 'create-project-modal', detail: { via: 'close-button' } }); setShowCreateModal(false); }}
                aria-label="Close"
```
Anchor 6 (backdrop):
```tsx
        <div className={styles.modalOverlay} onClick={() => setShowCreateModal(false)}>
```
Replacement:
```tsx
        <div className={styles.modalOverlay} onClick={() => { modalSpan.current?.track({ action: 'project.modal.close', surface: 'create-project-modal', detail: { via: 'backdrop' } }); setShowCreateModal(false); }}>
```

Anchor 7 — tag every chip with its group + value (one attribute pair per group; shown for Format and Frame,
repeat for Platform `platform`/`option.id`, Location `location`/`location`, Style `style`/`style`, Genre
`genre`/`genre`, Length `length`/`length`):
```tsx
                      data-tone={option.tone}
                      onClick={() => { setNewProjectType(option.type); setNewProjectAspectRatio(option.aspect); }}
```
→
```tsx
                      data-tone={option.tone}
                      data-w5h-group="format" data-w5h-value={option.id}
                      onClick={() => { setNewProjectType(option.type); setNewProjectAspectRatio(option.aspect); }}
```
```tsx
                      data-tone={aspect === '9:16' ? 'video' : 'image'}
                      onClick={() => setNewProjectAspectRatio(aspect)}
```
→
```tsx
                      data-tone={aspect === '9:16' ? 'video' : 'image'}
                      data-w5h-group="frame" data-w5h-value={aspect}
                      onClick={() => setNewProjectAspectRatio(aspect)}
```
When the accessibilist's `aria-pressed` lands, `on` is read from it; until then from `styles.choiceOn`.

Resulting stream for one session (all share `who.session`, `why.intent='create-project'`):
`project.new.click` → `project.modal.open` (parentId=S) → `chip.toggle {group:'format',value:'comic',on:true}` ×N
(parentId=S) → `project.create {formats,aspectRatios,chipsToggled}` with `how.durationMs` = open→create,
`detail.spanId=S` — or `project.modal.close {via}` + `project.modal` `outcome:'cancel'`.

---

## P4 — `hooks/useDiskReconciliation.ts` — `explorer.adopt` (answers Q-frontend-6, second half)

Lines 180-214 add **every** `public/generated` file not already in the tree to
`fileStore.getProjectGeneratedPath()` = `${currentProjectPath}/generated` (fileStore.ts:847-849), i.e. into
whichever project is current at boot. This is a strong candidate for the S07 leak (5 old `gen_*.png` in a fresh
project) — INFERRED from code, not reproduced by me. Instrument before fixing so the leak is countable:

Anchor:
```ts
  if (added > 0) {
    console.log(`[DiskReconciliation] Reconciled ${added} assets from disk into the file tree`);
  }
```
Replacement:
```ts
  if (added > 0) {
    console.log(`[DiskReconciliation] Reconciled ${added} assets from disk into the file tree`);
    w5h.track({ action: 'explorer.adopt', surface: 'explorer', detail: { count: added, source: 'disk-scan', generatedPath, projectName } });
  }
```
plus `import { w5h } from '@/lib/telemetry/w5h';` after the `import type { Asset } from '@/types';` line.

---

## For agents driving the browser
- Mark a run: open any page with `?actor=agent:<lane>` (persisted to `localStorage['ars-actor']`), or call
  `window.__ars.w5h.setActor({actor:'agent', name:'<lane>'})`; set WHY with `window.__ars.w5h.setIntent('comic-ww2','panel-3')`.
- Read: `window.__ars.events` (last 500, oldest first), `window.__ars.w5h.stats()`,
  `window.__ars.debug.snapshot()` (needs `?debug=1`; persists until `?debug=0`).
- Server side: `GET /api/telemetry/logs?name=<lane>&order=asc` (archivist).
