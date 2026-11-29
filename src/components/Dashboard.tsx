import React, { useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Download,
  FolderOpen,
  GitBranch,
  HardDrive,
  Laptop,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import type { ProjectRecord, ProjectTemplateId } from '../types/ide';
import { PROJECT_TEMPLATES } from '../data/templates';
import { canUseDirectFileSystemAccess, isRunningInCrossOriginIframe } from '../services/localFs';
import { exportProjectAsZip } from '../services/zipService';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';

interface DashboardProps {
  browserProjects: ProjectRecord[];
  cloudProjects: ProjectRecord[];
  loadingProjects: boolean;
  onGoHome: () => void;
  onOpenProject: (project: ProjectRecord) => void;
  onCreateProject: (name: string, template: ProjectTemplateId, mode: 'browser' | 'cloud') => Promise<void>;
  onDeleteProject: (project: ProjectRecord) => Promise<void>;
  onSyncBrowserToCloud: (project: ProjectRecord) => Promise<void>;
  onOpenLocalFolder: () => Promise<void>;
  onImportZip: (file: File) => Promise<void>;
  onOpenGitHub: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
}

export function Dashboard({
  browserProjects,
  cloudProjects,
  loadingProjects,
  onGoHome,
  onOpenProject,
  onCreateProject,
  onDeleteProject,
  onSyncBrowserToCloud,
  onOpenLocalFolder,
  onImportZip,
  onOpenGitHub,
  onOpenSettings,
  onOpenAuth,
}: DashboardProps) {
  const { settings, toggleTheme } = useSettings();
  const { user, profile, localUsage } = useAuth();

  const [filterMode, setFilterMode] = useState<'all' | 'browser' | 'cloud'>('all');
  const [search, setSearch] = useState('');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTemplate, setNewTemplate] = useState<ProjectTemplateId>('html-js');
  const [newStorageMode, setNewStorageMode] = useState<'browser' | 'cloud'>('browser');
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const zipRef = useRef<HTMLInputElement>(null);

  const directFsReady = canUseDirectFileSystemAccess();
  const inEmbeddedIframe = isRunningInCrossOriginIframe();

  const allProjects = useMemo(() => {
    const combined = [...browserProjects, ...cloudProjects];
    const filtered = combined.filter((p) => {
      if (filterMode !== 'all' && p.mode !== filterMode) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.template.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
  }, [browserProjects, cloudProjects, filterMode, search]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateProject(
        newName.trim() || `${PROJECT_TEMPLATES.find((t) => t.id === newTemplate)?.shortLabel || 'New'} Project`,
        newTemplate,
        newStorageMode === 'cloud' && user ? 'cloud' : 'browser'
      );
      setNewModalOpen(false);
      setNewName('');
    } finally {
      setCreating(false);
    }
  };

  const aiToday = profile ? profile.aiRequestsToday : localUsage.count;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Left Workspace Sidebar */}
      <aside className="w-60 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1420] hidden md:flex flex-col shrink-0">
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            Pituli
          </button>
        </div>

        <div className="p-3 space-y-5 flex-1 overflow-y-auto">
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-medium text-slate-500 mb-1.5">Workspaces</p>
            {[
              { id: 'all', label: 'All Projects', count: browserProjects.length + cloudProjects.length },
              { id: 'browser', label: 'Browser IndexedDB', count: browserProjects.length },
              { id: 'cloud', label: 'Firebase Cloud', count: cloudProjects.length },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilterMode(item.id as typeof filterMode)}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                  filterMode === item.id
                    ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="truncate">{item.label}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">{item.count}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1 pt-4 border-t border-slate-200 dark:border-slate-800">
            <p className="px-2.5 text-[11px] font-medium text-slate-500 mb-1.5">Quick Open</p>
            <button
              type="button"
              onClick={() => void onOpenLocalFolder()}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              <FolderOpen className="w-4 h-4 text-blue-500 shrink-0" />
              Open Local Folder
            </button>
            <button
              type="button"
              onClick={() => zipRef.current?.click()}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              <Upload className="w-4 h-4 text-emerald-500 shrink-0" />
              Import ZIP Archive
            </button>
            <button
              type="button"
              onClick={onOpenGitHub}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              <GitBranch className="w-4 h-4 text-amber-500 shrink-0" />
              Import GitHub Repo
            </button>
          </div>
        </div>

        {/* Account Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={user ? onOpenSettings : onOpenAuth}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left transition-colors"
          >
            <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0">
              <UserIcon className="w-4 h-4 text-slate-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium truncate">
                {profile ? profile.displayName : 'Local Guest Mode'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {profile ? 'Cloud sync enabled' : 'Sign in for Cloud Sync'}
              </p>
            </div>
          </button>
          <p className="px-2.5 text-[11px] text-slate-500">
            Pituli · Built by Shibbux
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121D] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              className="md:hidden font-display font-bold text-slate-900 dark:text-white mr-2"
            >
              Pituli
            </button>
            <span className="text-slate-400 hidden sm:inline">Workspaces</span>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
            <h1 className="font-semibold truncate">Developer Dashboard</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-8 overflow-y-auto">
          {/* Metrics & Mode Launchers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-500">Mode A · Local Computer</span>
                  <Laptop className="w-4 h-4 text-blue-500" />
                </div>
                <h2 className="font-display font-semibold text-base mb-1">Open Local Folder</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {directFsReady
                    ? 'Edit files straight from your disk using the File System Access API. Nothing is uploaded.'
                    : inEmbeddedIframe
                      ? 'Embedded preview detected: opens your local folder in safe on-device mode (use Export ZIP or open standalone tab for direct disk write-back).'
                      : 'Opens your local folder via compatible folder reader (use Chrome/Edge desktop for direct disk write-back).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onOpenLocalFolder()}
                className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
              >
                Select Folder on Computer
              </button>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-500">Mode B · Browser Storage</span>
                  <HardDrive className="w-4 h-4 text-emerald-500" />
                </div>
                <h2 className="font-display font-semibold text-base mb-1">
                  <span className="font-mono tabular-nums">{browserProjects.length}</span> IndexedDB Projects
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Stored locally in your browser across sessions with full ZIP import/export portability.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewStorageMode('browser');
                  setNewModalOpen(true);
                }}
                className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
              >
                Create Browser Project
              </button>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-500">Mode C · Optional Cloud & AI</span>
                  <Cloud className="w-4 h-4 text-amber-500" />
                </div>
                <h2 className="font-display font-semibold text-base mb-1">
                  {user ? (
                    <>
                      <span className="font-mono tabular-nums">{cloudProjects.length}</span> Cloud ·{' '}
                      <span className="font-mono tabular-nums">{aiToday}/50</span> AI Today
                    </>
                  ) : (
                    <>
                      Cloud Off · <span className="font-mono tabular-nums">{aiToday}/50</span> AI Today
                    </>
                  )}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {user
                    ? `Signed in as ${profile?.email || user.email}. Cloud projects use private owner-only Firestore rules.`
                    : 'Sign in with Google to save optional cloud copies and sync AI usage history.'}
                </p>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setNewStorageMode('cloud');
                    setNewModalOpen(true);
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                >
                  New Cloud Project
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium transition-colors"
                >
                  Sign In with Google
                </button>
              )}
            </div>
          </div>

          {/* Starter Templates Strip */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200">
                Quick-Start Templates
              </h2>
              <span className="text-xs text-slate-500">Creates a ready-to-edit Browser Workspace</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {PROJECT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => void onCreateProject(tpl.name, tpl.id, 'browser')}
                  className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-500/60 transition-colors flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-xs text-slate-900 dark:text-slate-100 mb-1">
                      {tpl.shortLabel}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {tpl.description}
                    </p>
                  </div>
                  <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400">{tpl.runtimeLabel}</p>
                </button>
              ))}
            </div>
          </section>

          {/* Projects Data Table */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200">
                Your Projects
              </h2>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter projects..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={onOpenGitHub}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  GitHub
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              {loadingProjects ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-10 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                  ))}
                </div>
              ) : allProjects.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No matching projects found
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Create a project from a starter template, open a folder from your computer, or import a ZIP / GitHub repository.
                  </p>
                  <button
                    type="button"
                    onClick={() => setNewModalOpen(true)}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white"
                  >
                    Create First Project
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-[#0E1420]">
                        <th className="py-3 px-4 font-medium">Project</th>
                        <th className="py-3 px-4 font-medium">Storage Location</th>
                        <th className="py-3 px-4 font-medium text-right">Files</th>
                        <th className="py-3 px-4 font-medium text-right">Updated</th>
                        <th className="py-3 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                      {allProjects.map((proj) => (
                        <tr
                          key={`${proj.mode}:${proj.id}`}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => onOpenProject(proj)}
                              className="text-left group"
                            >
                              <p className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                                {proj.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate max-w-xs">
                                {proj.description || `${proj.template} workspace`}
                              </p>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {proj.mode === 'cloud' ? 'Firebase Cloud' : 'Browser IndexedDB'}
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="font-mono text-[11px]">{proj.template}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {proj.files.length}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {new Date(proj.updatedAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeleteId === proj.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteProject(proj);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-rose-600 text-white font-medium"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenProject(proj)}
                                  className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium"
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  title="Export ZIP"
                                  onClick={() => void exportProjectAsZip(proj)}
                                  className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                {proj.mode === 'browser' && user && (
                                  <button
                                    type="button"
                                    title="Save copy to Firebase Cloud"
                                    onClick={() => void onSyncBrowserToCloud(proj)}
                                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                                  >
                                    <CloudUpload className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Delete project"
                                  onClick={() => setConfirmDeleteId(proj.id)}
                                  className="p-1.5 rounded hover:bg-rose-500/15 text-slate-500 hover:text-rose-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* Hidden ZIP Upload Input */}
      <input
        ref={zipRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onImportZip(f);
          e.target.value = '';
        }}
      />

      {/* Create Project Modal */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Create New Project</h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSubmit(e)} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Project Name</label>
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={120}
                  placeholder="e.g. Portfolio API or Algorithm Lab"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Starter Template</label>
                <select
                  value={newTemplate}
                  onChange={(e) => setNewTemplate(e.target.value as ProjectTemplateId)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                >
                  {PROJECT_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.runtimeLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1.5">Workspace Storage Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewStorageMode('browser')}
                    className={`p-2.5 rounded-lg border text-left ${
                      newStorageMode === 'browser'
                        ? 'border-blue-500 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <p className="font-semibold">Browser IndexedDB</p>
                    <p className="text-[11px] opacity-80">Free, private, on-device</p>
                  </button>
                  <button
                    type="button"
                    disabled={!user}
                    onClick={() => setNewStorageMode('cloud')}
                    className={`p-2.5 rounded-lg border text-left disabled:opacity-40 ${
                      newStorageMode === 'cloud'
                        ? 'border-blue-500 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <p className="font-semibold">Firebase Cloud</p>
                    <p className="text-[11px] opacity-80">{user ? 'Synced to your account' : 'Sign in required'}</p>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium"
                >
                  {creating ? 'Creating...' : 'Create & Open IDE'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
