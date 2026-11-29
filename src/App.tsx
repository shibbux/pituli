import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { AppView, ProjectRecord, ProjectTemplateId } from './types/ide';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SettingsProvider } from './context/SettingsContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { AuthModal } from './components/AuthModal';
import { SettingsModal } from './components/ide/SettingsModal';
import { GitHubModal } from './components/ide/GitHubModal';
import {
  createBrowserProjectFromTemplate,
  deleteBrowserProject,
  ensureStarterBrowserProject,
  saveBrowserProject,
} from './services/browserDb';
import { createCloudProject, deleteCloudProject, listCloudProjects } from './services/cloudFs';
import {
  canUseDirectFileSystemAccess,
  openLocalFolderFromFileList,
  openLocalFolderWorkspace,
  type LocalFolderSession,
} from './services/localFs';
import { importProjectFromZip } from './services/zipService';
import { buildFilesFromTemplate } from './data/templates';
import { createSafeId } from './utils/language';

// Lazy-load the Monaco IDE Workspace for fast initial landing & dashboard bundle performance
const IDEWorkspace = lazy(() =>
  import('./components/ide/IDEWorkspace').then((m) => ({ default: m.IDEWorkspace }))
);

function PituliAppInner() {
  const { user, authReady } = useAuth();
  const { notify } = useToast();

  const [view, setView] = useState<AppView>('landing');
  const [browserProjects, setBrowserProjects] = useState<ProjectRecord[]>([]);
  const [cloudProjects, setCloudProjects] = useState<ProjectRecord[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState<ProjectRecord | null>(null);
  const [localSession, setLocalSession] = useState<LocalFolderSession | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [dashboardGithubOpen, setDashboardGithubOpen] = useState(false);
  const localFolderInputRef = useRef<HTMLInputElement>(null);

  // Configure webkitdirectory attribute cleanly for cross-origin iframe / Firefox / Safari folder picking
  useEffect(() => {
    const el = localFolderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  // Load Browser IndexedDB projects immediately (zero server dependency)
  useEffect(() => {
    void (async () => {
      try {
        const list = await ensureStarterBrowserProject();
        setBrowserProjects(list);
      } catch (err) {
        console.error('IndexedDB load error:', err);
      } finally {
        setLoadingProjects(false);
      }
    })();
  }, []);

  // Load Optional Cloud Firestore projects only when authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setCloudProjects([]);
      return;
    }
    void (async () => {
      try {
        const list = await listCloudProjects(user.uid);
        setCloudProjects(list);
      } catch (err) {
        notify('Cloud projects sync error', 'error', err instanceof Error ? err.message : '');
      }
    })();
  }, [authReady, user, notify]);

  const handleOpenProject = (proj: ProjectRecord) => {
    if (proj.mode !== 'local') {
      setLocalSession(null);
    }
    setActiveProject(proj);
    setView('ide');
  };

  const handleLocalFolderInputChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const session = await openLocalFolderFromFileList(fileList);
      setLocalSession(session);
      setActiveProject(session.project);
      setView('ide');
      notify(
        `Opened local folder "${session.project.name}"`,
        'success',
        `${session.project.files.length} files loaded locally on your device. Embedded previews restrict direct disk overwrite — use Export ZIP or Download File to save changes back to disk, or open the app in a standalone tab for direct read/write.`
      );
    } catch (err) {
      notify(
        'Could not open local folder',
        'error',
        err instanceof Error ? err.message : 'Unable to read selected folder.'
      );
    }
  };

  const handleOpenLocalFolder = async () => {
    // Inside a cross-origin iframe (like AI Studio preview) or Safari/Firefox, synchronously open
    // the standard OS folder picker (<input webkitdirectory>) inside this click gesture.
    if (!canUseDirectFileSystemAccess()) {
      localFolderInputRef.current?.click();
      return;
    }

    try {
      const session = await openLocalFolderWorkspace();
      setLocalSession(session);
      setActiveProject(session.project);
      setView('ide');
      notify(
        `Opened local folder "${session.project.name}"`,
        'success',
        `${session.project.files.length} source files loaded with direct disk read/write. Files never auto-upload.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof DOMException && err.name === 'SecurityError') {
        localFolderInputRef.current?.click();
        return;
      }
      notify(
        'Local Folder Access Notice',
        'warning',
        err instanceof Error ? err.message : 'Unable to open local folder.'
      );
      setView('dashboard');
    }
  };

  const handleCreateProject = async (
    name: string,
    template: ProjectTemplateId,
    mode: 'browser' | 'cloud'
  ) => {
    try {
      if (mode === 'cloud' && user) {
        const draft: ProjectRecord = {
          id: createSafeId('cproj'),
          name,
          description: `Cloud workspace created from ${template} starter`,
          mode: 'cloud',
          template,
          files: buildFilesFromTemplate(template),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        const created = await createCloudProject(user.uid, draft);
        setCloudProjects((prev) => [created, ...prev]);
        handleOpenProject(created);
        notify(`Created cloud project "${created.name}"`, 'success');
      } else {
        const created = await createBrowserProjectFromTemplate(name, template);
        setBrowserProjects((prev) => [created, ...prev]);
        handleOpenProject(created);
        notify(`Created browser project "${created.name}"`, 'success');
      }
    } catch (err) {
      notify('Project creation failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleDeleteProject = async (proj: ProjectRecord) => {
    try {
      if (proj.mode === 'cloud' && user) {
        await deleteCloudProject(user.uid, proj.id);
        setCloudProjects((prev) => prev.filter((p) => p.id !== proj.id));
      } else {
        await deleteBrowserProject(proj.id);
        setBrowserProjects((prev) => prev.filter((p) => p.id !== proj.id));
      }
      if (activeProject?.id === proj.id) {
        setActiveProject(null);
      }
      notify(`Deleted "${proj.name}"`, 'info');
    } catch (err) {
      notify('Delete failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleSyncBrowserToCloud = async (proj: ProjectRecord) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const cloudCopy = await createCloudProject(user.uid, proj);
      setCloudProjects((prev) => [cloudCopy, ...prev]);
      notify(`Saved "${proj.name}" to Firebase Cloud`, 'success');
    } catch (err) {
      notify('Cloud sync failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleImportZip = async (zipFile: File) => {
    try {
      const imported = await importProjectFromZip(zipFile);
      await saveBrowserProject(imported);
      setBrowserProjects((prev) => [imported, ...prev]);
      handleOpenProject(imported);
      notify(`Imported "${imported.name}"`, 'success', `${imported.files.length} files extracted into IndexedDB.`);
    } catch (err) {
      notify('ZIP import failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleUpdateActiveProject = (updated: ProjectRecord) => {
    setActiveProject(updated);
    if (updated.mode === 'browser') {
      setBrowserProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } else if (updated.mode === 'cloud') {
      setCloudProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    }
  };

  const handleSwitchProjectFromIde = (next: ProjectRecord) => {
    if (next.mode === 'browser') {
      setBrowserProjects((prev) => [next, ...prev.filter((p) => p.id !== next.id)]);
    } else if (next.mode === 'cloud') {
      setCloudProjects((prev) => [next, ...prev.filter((p) => p.id !== next.id)]);
    }
    handleOpenProject(next);
  };

  return (
    <>
      <input
        ref={localFolderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleLocalFolderInputChange(e.target.files);
          e.target.value = '';
        }}
      />

      {view === 'landing' && (
        <LandingPage
          onOpenDashboard={() => setView('dashboard')}
          onOpenLocalFolder={() => void handleOpenLocalFolder()}
          onLaunchStarter={(tpl) =>
            void handleCreateProject(
              tpl === 'python' ? 'Python Lab' : tpl === 'react' ? 'React Starter' : 'Web Starter',
              tpl,
              'browser'
            )
          }
        />
      )}

      {view === 'dashboard' && (
        <Dashboard
          browserProjects={browserProjects}
          cloudProjects={cloudProjects}
          loadingProjects={loadingProjects}
          onGoHome={() => setView('landing')}
          onOpenProject={handleOpenProject}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onSyncBrowserToCloud={handleSyncBrowserToCloud}
          onOpenLocalFolder={handleOpenLocalFolder}
          onImportZip={handleImportZip}
          onOpenGitHub={() => setDashboardGithubOpen(true)}
          onOpenSettings={() => setSettingsModalOpen(true)}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      )}

      {view === 'ide' && activeProject && (
        <Suspense
          fallback={
            <div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-400 text-sm">
              Initializing Pituli IDE Workspace...
            </div>
          }
        >
          <IDEWorkspace
            project={activeProject}
            localSession={localSession}
            onUpdateProject={handleUpdateActiveProject}
            onSwitchProject={handleSwitchProjectFromIde}
            onBackToDashboard={() => setView('dashboard')}
            onOpenSettings={() => setSettingsModalOpen(true)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onCloudProjectCreated={(cProj) => setCloudProjects((prev) => [cProj, ...prev])}
          />
        </Suspense>
      )}

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <GitHubModal
        open={dashboardGithubOpen}
        onClose={() => setDashboardGithubOpen(false)}
        activeProject={null}
        activeFile={null}
        onImportProject={async (imported) => {
          await saveBrowserProject(imported);
          setBrowserProjects((prev) => [imported, ...prev]);
          handleOpenProject(imported);
        }}
        onNotify={notify}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <ToastProvider>
          <AuthProvider>
            <PituliAppInner />
          </AuthProvider>
        </ToastProvider>
      </SettingsProvider>
    </ErrorBoundary>
  );
}
