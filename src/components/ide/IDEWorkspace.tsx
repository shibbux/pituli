import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Cloud,
  Columns2,
  Files,
  GitBranch,
  HardDrive,
  Laptop,
  Moon,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Terminal as TerminalIcon,
  User as UserIcon,
  X,
} from 'lucide-react';
import type {
  AiActionType,
  DetectedPort,
  ProblemItem,
  ProjectFile,
  ProjectRecord,
  ProposedEdit,
  TerminalLogEntry,
} from '../../types/ide';
import type { LocalFolderSession } from '../../services/localFs';
import {
  createLocalFolder,
  deleteLocalFile,
  renameLocalFile,
  writeLocalFile,
} from '../../services/localFs';
import { saveBrowserProject } from '../../services/browserDb';
import {
  createCloudProject,
  deleteCloudFile,
  renameCloudFile,
  saveCloudFile,
  syncCloudProjectFileCount,
} from '../../services/cloudFs';
import { downloadSingleFile, exportProjectAsZip, importProjectFromZip } from '../../services/zipService';
import { runPythonInBrowser } from '../../services/pyodideRunner';
import { buildSandboxedPreviewHtml, runJavaScriptInSandbox } from '../../services/previewBuilder';
import type { LocalAgentConfig } from '../../services/terminalEngine';
import { webContainerRuntime } from '../../services/webContainerRuntime';
import {
  analyzeProjectEnvironment,
  type EnvironmentState,
} from '../../services/environmentManager';
import {
  createSafeId,
  detectLanguageFromPath,
  getFileNameFromPath,
  getNativeRunCommandForFile,
  normalizeFilePath,
} from '../../utils/language';
import { detectLocalhostUrls, parseProblemsFromOutput } from '../../utils/diagnostics';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { FileExplorer } from './FileExplorer';
import { SourceControlPanel } from './SourceControlPanel';
import { CodeEditor } from './CodeEditor';
import { AIAssistantPanel } from './AIAssistantPanel';
import { TerminalPanel, type ApprovedTerminalCommand, type BottomPanelTab } from './TerminalPanel';
import { GitHubModal } from './GitHubModal';
import type { SettingsTabId } from './SettingsModal';

interface IDEWorkspaceProps {
  project: ProjectRecord;
  localSession: LocalFolderSession | null;
  onUpdateProject: (updated: ProjectRecord) => void;
  onSwitchProject: (next: ProjectRecord) => void;
  onBackToDashboard: () => void;
  onOpenSettings: (tab?: SettingsTabId) => void;
  onOpenAuth: () => void;
  onCloudProjectCreated: (cloudProj: ProjectRecord) => void;
}

export function IDEWorkspace({
  project,
  localSession,
  onUpdateProject,
  onSwitchProject,
  onBackToDashboard,
  onOpenSettings,
  onOpenAuth,
  onCloudProjectCreated,
}: IDEWorkspaceProps) {
  const { settings, updateSettings, toggleTheme } = useSettings();
  const { user, profile, localUsage, trackAiRequest } = useAuth();
  const { notify } = useToast();

  const [openPaths, setOpenPaths] = useState<string[]>(() =>
    project.files[0] ? [project.files[0].path] : []
  );
  const [activeFilePath, setActiveFilePath] = useState<string | null>(
    () => project.files[0]?.path ?? null
  );
  const [jumpToLocation, setJumpToLocation] = useState<{
    filePath: string;
    line: number;
    column?: number;
    nonce: number;
  } | null>(null);

  // Panel visibility & resizable widths/heights
  const [showExplorer, setShowExplorer] = useState(true);
  const [explorerTab, setExplorerTab] = useState<'files' | 'search' | 'git'>('files');
  const [showAiPanel, setShowAiPanel] = useState(true);
  const [showSplitPreview, setShowSplitPreview] = useState(false);
  const [terminalCollapsed, setTerminalCollapsed] = useState(false);
  const [terminalMaximized, setTerminalMaximized] = useState(false);
  const [terminalTab, setTerminalTab] = useState<BottomPanelTab>('console');
  const [explorerWidth, setExplorerWidth] = useState(250);
  const [aiWidth, setAiWidth] = useState(340);
  const [splitPreviewWidth, setSplitPreviewWidth] = useState(380);
  const [terminalHeight, setTerminalHeight] = useState(260);

  // Local Agent (token strictly in memory), Detected Ports, Live Preview URL
  const [agentConfig, setAgentConfig] = useState<LocalAgentConfig | null>(null);
  const [detectedPorts, setDetectedPorts] = useState<DetectedPort[]>([]);
  const [activePreviewUrl, setActivePreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [approvedCommand, setApprovedCommand] = useState<ApprovedTerminalCommand | null>(null);

  // Automatic Browser Environment Manager state
  const envProfile = useMemo(() => analyzeProjectEnvironment(project.files), [project.files]);
  const [envStatus, setEnvStatus] = useState<EnvironmentState['status']>(() =>
    webContainerRuntime.checkSupport().supported ? 'booting' : 'unsupported'
  );
  const [envStatusMessage, setEnvStatusMessage] = useState<string>(() => {
    const check = webContainerRuntime.checkSupport();
    return check.supported ? 'Initializing browser Node.js environment...' : check.reason || 'Browser Node.js unavailable';
  });
  const [envError, setEnvError] = useState<string | null>(() => {
    const check = webContainerRuntime.checkSupport();
    return check.supported ? null : check.reason || null;
  });
  const [hasNodeModules, setHasNodeModules] = useState<boolean>(false);

  const envState: EnvironmentState = useMemo(() => {
    const check = webContainerRuntime.checkSupport();
    return {
      status: envStatus,
      statusMessage: envStatusMessage,
      error: envError,
      supported: check.supported,
      isEmbeddedIframe: check.isEmbeddedIframe,
      hasNodeModules,
      profile: envProfile,
    };
  }, [envStatus, envStatusMessage, envError, hasNodeModules, envProfile]);

  // Diagnostics / Problems (Editor markers + parsed compiler/runtime errors)
  const [editorProblemsByFile, setEditorProblemsByFile] = useState<Record<string, ProblemItem[]>>({});
  const [runtimeProblems, setRuntimeProblems] = useState<ProblemItem[]>([]);

  // Runtime & AI Diff state
  const [logs, setLogs] = useState<TerminalLogEntry[]>([
    {
      id: 'init_log',
      type: 'system',
      channel: 'runtime',
      text: `Opened "${project.name}".`,
      timestamp: Date.now(),
    },
  ]);
  const [isRunning, setIsRunning] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(1);
  const [pendingDiff, setPendingDiff] = useState<ProposedEdit | null>(null);
  const [externalAiReq, setExternalAiReq] = useState<{
    id: number;
    prompt: string;
    action: AiActionType;
    requestDiff: boolean;
  } | null>(null);
  const [githubOpen, setGithubOpen] = useState(false);

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const projectFilesRef = useRef(project.files);
  projectFilesRef.current = project.files;

  // Sync open tabs when switching to a different project ID
  useEffect(() => {
    const preferred =
      project.files.find((f) => f.path === 'src/App.jsx' || f.path === 'src/App.tsx' || f.path === 'index.js' || f.path === 'main.py')
        ?.path ??
      project.files[0]?.path ??
      null;
    setOpenPaths(preferred ? [preferred] : []);
    setActiveFilePath(preferred);
    setPendingDiff(null);
    setEditorProblemsByFile({});
    setRuntimeProblems([]);
    setActivePreviewUrl(null);
    setPreviewError(null);
    setDetectedPorts([]);
    const hasPkg = project.files.some((f) => f.path.toLowerCase() === 'package.json');
    if (!hasPkg && project.files.some((f) => f.path.endsWith('.html'))) {
      setTerminalTab('preview');
    } else {
      setTerminalTab('console');
    }
  }, [project.id]);

  const activeFile = project.files.find((f) => f.path === activeFilePath) || null;
  const openFiles = openPaths
    .map((p) => project.files.find((f) => f.path === p))
    .filter((f): f is ProjectFile => Boolean(f));

  const dirtyCount = project.files.filter((f) => f.dirty).length;

  const allProblems = useMemo(() => {
    const editorItems = Object.values(editorProblemsByFile).flat();
    return [...editorItems, ...runtimeProblems];
  }, [editorProblemsByFile, runtimeProblems]);

  const splitPreviewHtml = useMemo(
    () => buildSandboxedPreviewHtml(project.files),
    [project.files, previewNonce]
  );

  const appendLog = useCallback(
    (type: TerminalLogEntry['type'], text: string, channel: TerminalLogEntry['channel'] = 'runtime') => {
      setLogs((prev) => [
        ...prev.slice(-300),
        { id: createSafeId('log'), type, channel, text, timestamp: Date.now() },
      ]);
    },
    []
  );

  const handlePortDetected = useCallback(
    (port: number, url: string) => {
      setDetectedPorts((prev) => {
        if (prev.some((p) => p.port === port)) return prev;
        notify(`Local dev server detected on :${port}`, 'info', 'Open the Ports or Preview tab to inspect it.');
        return [...prev, { port, url, label: `localhost:${port}`, detectedAt: Date.now() }];
      });
    },
    [notify]
  );

  const handleTerminalErrorChunk = useCallback(
    (chunk: string) => {
      const urls = detectLocalhostUrls(chunk);
      for (const found of urls) {
        if (!agentConfig || found.port !== agentConfig.port) {
          // Only attach 127.0.0.1 URLs from Local Agent (WebContainer URLs arrive via server-ready event)
          if (agentConfig) {
            handlePortDetected(found.port, found.url);
          }
        }
      }
      const parsed = parseProblemsFromOutput(chunk, 'terminal', project.files, activeFilePath || undefined);
      if (parsed.length > 0) {
        setRuntimeProblems((prev) => {
          const existingKeys = new Set(prev.map((p) => `${p.filePath}:${p.line}:${p.message}`));
          const additions = parsed.filter((p) => !existingKeys.has(`${p.filePath}:${p.line}:${p.message}`));
          if (additions.length === 0) return prev;
          return [...prev, ...additions].slice(-60);
        });
      }
    },
    [agentConfig, activeFilePath, project.files, handlePortDetected]
  );

  // Automatic Browser Node.js Environment Boot & Project Mount
  useEffect(() => {
    const check = webContainerRuntime.checkSupport();
    if (!check.supported) {
      setEnvStatus('unsupported');
      setEnvStatusMessage(
        check.isEmbeddedIframe
          ? 'Embedded preview blocks Node.js — open in a standalone tab'
          : 'Browser Node.js requires Cross-Origin Isolation'
      );
      setEnvError(check.reason || null);
      return;
    }

    let cancelled = false;
    const initEnv = async () => {
      setEnvError(null);
      setEnvStatus('booting');
      setEnvStatusMessage('Booting browser Node.js runtime...');
      try {
        await webContainerRuntime.boot();
        if (cancelled) return;
        setEnvStatus('mounting');
        setEnvStatusMessage(`Mounting ${projectFilesRef.current.length} project files...`);
        await webContainerRuntime.mountProject(project.id, projectFilesRef.current);
        if (cancelled) return;
        const depsInstalled = await webContainerRuntime.hasNodeModules();
        if (cancelled) return;
        setHasNodeModules(depsInstalled);
        setEnvStatus('ready');
        setEnvStatusMessage(
          depsInstalled ? 'Node.js runtime ready · dependencies installed' : 'Node.js runtime ready'
        );
        appendLog('system', `Mounted "${project.name}" into browser Node.js environment.`, 'runtime');
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Failed to initialize browser Node.js environment.';
        setEnvStatus('error');
        setEnvStatusMessage('Runtime initialization failed');
        setEnvError(message);
        appendLog('stderr', message, 'runtime');
      }
    };

    void initEnv();

    // Periodically check node_modules status when user runs npm install manually in terminal
    const depCheckInterval = setInterval(() => {
      if (webContainerRuntime.isBooted()) {
        void webContainerRuntime.hasNodeModules().then((present) => {
          setHasNodeModules((prev) => {
            if (prev !== present) {
              setEnvStatusMessage(
                present ? 'Node.js runtime ready · dependencies installed' : 'Node.js runtime ready'
              );
            }
            return present;
          });
        });
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(depCheckInterval);
    };
  }, [project.id, project.name, appendLog]);

  // Subscribe to WebContainer server-ready, port open/close, preview errors, and runtime errors
  useEffect(() => {
    const unsubReady = webContainerRuntime.subscribeServerReady(({ port, url }) => {
      setDetectedPorts((prev) => {
        const filtered = prev.filter((p) => p.port !== port);
        return [...filtered, { port, url, label: `preview:${port}`, detectedAt: Date.now() }];
      });
      setActivePreviewUrl(url);
      setPreviewError(null);
      setShowSplitPreview(true);
      appendLog('system', `Dev server listening on port ${port}: ${url}`, 'preview');
      notify(`Dev server ready on :${port}`, 'success', 'Live Preview opened with hot reload.');
    });

    const unsubPort = webContainerRuntime.subscribePort(({ port, type, url }) => {
      if (type === 'open') {
        setDetectedPorts((prev) => {
          if (prev.some((p) => p.port === port && p.url === url)) return prev;
          return [...prev.filter((p) => p.port !== port), { port, url, label: `preview:${port}`, detectedAt: Date.now() }];
        });
      } else {
        setDetectedPorts((prev) => prev.filter((p) => p.port !== port));
        setActivePreviewUrl((curr) => (curr === url ? null : curr));
        appendLog('info', `Server on port ${port} stopped.`, 'preview');
      }
    });

    const unsubPreviewErr = webContainerRuntime.subscribePreviewError((msg) => {
      const text =
        'message' in msg && typeof msg.message === 'string'
          ? msg.message
          : JSON.stringify(msg);
      setPreviewError(text);
      appendLog('stderr', `[preview] ${text}`, 'preview');
      handleTerminalErrorChunk(text);
    });

    const unsubRuntimeErr = webContainerRuntime.subscribeRuntimeError((message) => {
      setPreviewError(message);
      appendLog('stderr', `[runtime] ${message}`, 'runtime');
      handleTerminalErrorChunk(message);
    });

    return () => {
      unsubReady();
      unsubPort();
      unsubPreviewErr();
      unsubRuntimeErr();
    };
  }, [appendLog, notify, handleTerminalErrorChunk]);

  const handleDiagnosticsChange = useCallback((filePath: string, items: ProblemItem[]) => {
    setEditorProblemsByFile((prev) => ({ ...prev, [filePath]: items }));
  }, []);

  const persistFile = useCallback(
    async (targetFile: ProjectFile, updatedProject: ProjectRecord, isNew = false) => {
      if (updatedProject.mode === 'local') {
        if (!localSession) {
          throw new Error('Local folder session is unavailable. Re-open the folder from Dashboard.');
        }
        if (localSession.writeCapability === 'direct') {
          await writeLocalFile(localSession, targetFile.path, targetFile.content);
        } else {
          await saveBrowserProject({ ...updatedProject, mode: 'browser' });
        }
      } else if (updatedProject.mode === 'cloud') {
        if (!user) throw new Error('Sign in to save changes to your Cloud Workspace.');
        await saveCloudFile(user.uid, updatedProject.id, targetFile, isNew);
        if (isNew) {
          await syncCloudProjectFileCount(updatedProject.id, updatedProject.files.length);
        }
      } else {
        await saveBrowserProject(updatedProject);
      }
    },
    [localSession, user]
  );

  const handleSaveActiveFile = useCallback(async () => {
    if (!activeFile) return;
    const cleanedFiles = project.files.map((f) =>
      f.path === activeFile.path ? { ...f, dirty: false, updatedAt: Date.now() } : f
    );
    const updatedProj: ProjectRecord = { ...project, files: cleanedFiles, updatedAt: Date.now() };
    try {
      await persistFile({ ...activeFile, dirty: false }, updatedProj, false);
      onUpdateProject(updatedProj);
      if (project.mode === 'local' && localSession?.writeCapability === 'fallback') {
        notify(
          `Saved ${activeFile.name}`,
          'success',
          'Use Export ZIP or Download File to save changes back to disk.'
        );
      } else {
        notify(`Saved ${activeFile.name}`, 'success');
      }
      if (activeFile.language === 'html' || activeFile.language === 'css' || activeFile.language === 'javascript') {
        setPreviewNonce((n) => n + 1);
      }
      // Immediately flush saved file into WebContainer FS for instant Vite HMR
      if (webContainerRuntime.isBooted()) {
        void webContainerRuntime.syncFileWrite(activeFile.path, activeFile.content);
      }
    } catch (err) {
      notify('Save failed', 'error', err instanceof Error ? err.message : 'Unable to save file');
    }
  }, [activeFile, project, localSession, persistFile, onUpdateProject, notify]);

  const handleSaveAllDirty = useCallback(async () => {
    const dirtyFiles = project.files.filter((f) => f.dirty);
    if (dirtyFiles.length === 0) return;
    const cleanedFiles = project.files.map((f) => ({ ...f, dirty: false, updatedAt: Date.now() }));
    const updatedProj: ProjectRecord = { ...project, files: cleanedFiles, updatedAt: Date.now() };
    try {
      for (const f of dirtyFiles) {
        await persistFile({ ...f, dirty: false }, updatedProj, false);
        if (webContainerRuntime.isBooted()) {
          await webContainerRuntime.syncFileWrite(f.path, f.content);
        }
      }
      onUpdateProject(updatedProj);
      notify(`Saved ${dirtyFiles.length} file${dirtyFiles.length === 1 ? '' : 's'}`, 'success');
    } catch (err) {
      notify('Save all failed', 'error', err instanceof Error ? err.message : '');
    }
  }, [project, persistFile, onUpdateProject, notify]);

  const handleChangeContent = (filePath: string, value: string) => {
    const nextFiles = project.files.map((f) =>
      f.path === filePath ? { ...f, content: value, dirty: true, updatedAt: Date.now() } : f
    );
    const nextProject: ProjectRecord = { ...project, files: nextFiles, updatedAt: Date.now() };
    onUpdateProject(nextProject);

    // Live-sync edits to the browser Node.js filesystem so Vite HMR hot-reloads smoothly
    if (webContainerRuntime.isBooted()) {
      if (containerSyncTimerRef.current) clearTimeout(containerSyncTimerRef.current);
      containerSyncTimerRef.current = setTimeout(() => {
        void webContainerRuntime.syncFileWrite(filePath, value);
      }, 120);
    }

    if (settings.autoSave && project.mode !== 'local') {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => {
        const target = nextFiles.find((f) => f.path === filePath);
        if (!target) return;
        const cleanProj: ProjectRecord = {
          ...nextProject,
          files: nextProject.files.map((f) => (f.path === filePath ? { ...f, dirty: false } : f)),
        };
        void persistFile({ ...target, dirty: false }, cleanProj, false)
          .then(() => onUpdateProject(cleanProj))
          .catch(() => {});
      }, 900);
    }
  };

  const handleSelectFile = useCallback(
    (filePath: string, line?: number) => {
      // Match exact path or suffix match (useful when stack traces print partial paths)
      const exact = project.files.find((f) => f.path === filePath);
      const matched =
        exact || project.files.find((f) => f.path.endsWith(`/${filePath}`) || f.name === filePath);
      const targetPath = matched ? matched.path : filePath;

      if (!matched) {
        notify('File not in current workspace', 'warning', filePath);
        return;
      }

      setActiveFilePath(targetPath);
      setOpenPaths((prev) => (prev.includes(targetPath) ? prev : [...prev, targetPath]));
      if (line && line > 0) {
        setJumpToLocation({ filePath: targetPath, line, column: 1, nonce: Date.now() });
      }
    },
    [project.files, notify]
  );

  const handleCloseTab = (filePath: string) => {
    const next = openPaths.filter((p) => p !== filePath);
    setOpenPaths(next);
    if (activeFilePath === filePath) {
      setActiveFilePath(next[next.length - 1] ?? null);
    }
  };

  const handleCreateFile = async (rawPath: string) => {
    const norm = normalizeFilePath(rawPath);
    if (!norm) return;
    if (project.files.some((f) => f.path === norm)) {
      notify('File already exists', 'warning', norm);
      handleSelectFile(norm);
      return;
    }
    const newFile: ProjectFile = {
      id: createSafeId('file'),
      path: norm,
      name: getFileNameFromPath(norm),
      language: detectLanguageFromPath(norm),
      content: '',
      updatedAt: Date.now(),
      dirty: false,
    };
    const nextProject: ProjectRecord = {
      ...project,
      files: [...project.files, newFile].sort((a, b) => a.path.localeCompare(b.path)),
      updatedAt: Date.now(),
    };
    try {
      await persistFile(newFile, nextProject, true);
      if (webContainerRuntime.isBooted()) {
        await webContainerRuntime.syncFileWrite(newFile.path, newFile.content);
      }
      onUpdateProject(nextProject);
      handleSelectFile(newFile.path);
      notify(`Created ${newFile.path}`, 'success');
    } catch (err) {
      notify('Could not create file', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleCreateFolder = async (folderPath: string) => {
    const norm = normalizeFilePath(folderPath);
    if (!norm) return;
    if (webContainerRuntime.isBooted()) {
      await webContainerRuntime.syncCreateFolder(norm);
    }
    if (project.mode === 'local' && localSession) {
      try {
        await createLocalFolder(localSession, norm);
        await handleCreateFile(`${norm}/.keep`);
      } catch (err) {
        notify('Folder creation failed', 'error', err instanceof Error ? err.message : '');
      }
      return;
    }
    await handleCreateFile(`${norm}/README.md`);
  };

  const handleRenameFile = async (oldPath: string, newPath: string) => {
    const norm = normalizeFilePath(newPath);
    if (!norm || norm === oldPath) return;
    const target = project.files.find((f) => f.path === oldPath);
    if (!target) return;
    const newLang = detectLanguageFromPath(norm);
    const updatedFile: ProjectFile = {
      ...target,
      path: norm,
      name: getFileNameFromPath(norm),
      language: newLang,
      updatedAt: Date.now(),
    };
    const nextProject: ProjectRecord = {
      ...project,
      files: project.files
        .map((f) => (f.path === oldPath ? updatedFile : f))
        .sort((a, b) => a.path.localeCompare(b.path)),
      updatedAt: Date.now(),
    };

    try {
      if (project.mode === 'local' && localSession) {
        await renameLocalFile(localSession, oldPath, norm, target.content);
      } else if (project.mode === 'cloud' && user) {
        await renameCloudFile(project.id, target.id, norm, newLang);
      } else {
        await saveBrowserProject(nextProject);
      }
      if (webContainerRuntime.isBooted()) {
        await webContainerRuntime.syncRenameFile(oldPath, norm, target.content);
      }
      onUpdateProject(nextProject);
      setOpenPaths((prev) => prev.map((p) => (p === oldPath ? norm : p)));
      if (activeFilePath === oldPath) setActiveFilePath(norm);
      notify(`Renamed to ${norm}`, 'success');
    } catch (err) {
      notify('Rename failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleDeleteFile = async (filePath: string) => {
    const target = project.files.find((f) => f.path === filePath);
    if (!target) return;
    const nextProject: ProjectRecord = {
      ...project,
      files: project.files.filter((f) => f.path !== filePath),
      updatedAt: Date.now(),
    };
    try {
      if (project.mode === 'local' && localSession) {
        await deleteLocalFile(localSession, filePath);
      } else if (project.mode === 'cloud' && user) {
        await deleteCloudFile(project.id, target.id);
        await syncCloudProjectFileCount(project.id, nextProject.files.length);
      } else {
        await saveBrowserProject(nextProject);
      }
      if (webContainerRuntime.isBooted()) {
        await webContainerRuntime.syncDeleteFile(filePath);
      }
      onUpdateProject(nextProject);
      handleCloseTab(filePath);
      notify(`Deleted ${target.name}`, 'info');
    } catch (err) {
      notify('Delete failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  // Triggered ONLY by explicit user click (Install button, Project Scripts, AI Approval Card, or Run button)
  const handleRunApprovedCommand = useCallback(
    (command: string, targetKind?: 'container' | 'browser' | 'agent') => {
      const containerAvailable = envStatus === 'ready' || envStatus === 'installing';
      const resolvedKind =
        targetKind ||
        (containerAvailable ? 'container' : agentConfig ? 'agent' : 'browser');
      setTerminalCollapsed(false);
      setTerminalTab('console');
      setApprovedCommand({ id: Date.now(), command, targetKind: resolvedKind });
      if (resolvedKind !== 'browser') {
        appendLog('command', `$ ${command}`, resolvedKind === 'agent' ? 'agent' : 'runtime');
      }
    },
    [envStatus, agentConfig, appendLog]
  );

  const handleInstallDependencies = useCallback(() => {
    if (envStatus !== 'ready') {
      notify('Node.js environment is still initializing', 'info');
      return;
    }
    handleRunApprovedCommand('npm install', 'container');
  }, [envStatus, handleRunApprovedCommand, notify]);

  const handleDebugWithAi = useCallback(
    (errorSummary: string, filePath?: string, line?: number) => {
      if (filePath) {
        handleSelectFile(filePath, line);
      }
      setShowAiPanel(true);
      setExternalAiReq({
        id: Date.now(),
        action: 'debug',
        requestDiff: true,
        prompt: `Diagnose and fix this error:\n\n${errorSummary}\n\nExplain the root cause, propose a corrected diff for the active file if applicable, and suggest any safe verification commands for my explicit approval.`,
      });
    },
    [handleSelectFile]
  );

  const handleRunActiveFile = useCallback(async () => {
    if (!activeFile && !envProfile.hasPackageJson) {
      notify('Open a file to run', 'info');
      return;
    }
    setTerminalCollapsed(false);
    setRuntimeProblems([]);
    setIsRunning(true);

    try {
      const containerReadyNow = envStatus === 'ready';

      // 1. Node.js / Vite / React project with package.json running inside browser Node.js container
      if (envProfile.hasPackageJson && containerReadyNow) {
        if (envProfile.totalDependencies > 0 && !hasNodeModules) {
          setTerminalTab('console');
          notify(
            'Install dependencies first',
            'info',
            'Click "Install Dependencies" in the terminal bar to run npm install.'
          );
          appendLog('info', 'package.json detected. Click "Install Dependencies" to run npm install.', 'runtime');
        } else if (envProfile.recommendedDevCommand) {
          handleRunApprovedCommand(envProfile.recommendedDevCommand, 'container');
        } else if (activeFile && /\.(js|mjs|cjs)$/i.test(activeFile.path)) {
          handleRunApprovedCommand(`node ${activeFile.path}`, 'container');
        } else {
          setTerminalTab('console');
          appendLog('info', 'Node.js runtime is ready. Enter a command in the terminal.', 'runtime');
        }
      } else if (activeFile && (activeFile.language === 'html' || activeFile.language === 'css')) {
        setActivePreviewUrl(null);
        setPreviewNonce((n) => n + 1);
        if (!showSplitPreview) setTerminalTab('preview');
        appendLog('command', `> Refreshing preview (${activeFile.path})`, 'preview');
      } else if (activeFile && activeFile.language === 'python' && !(agentConfig && project.mode === 'local')) {
        setTerminalTab('console');
        appendLog('command', `$ python ${activeFile.path}`, 'runtime');
        const result = await runPythonInBrowser(
          activeFile.content,
          project.files.map((f) => ({ path: f.path, content: f.content })),
          (statusMsg) => appendLog('info', statusMsg, 'runtime')
        );
        result.warnings.forEach((w) => appendLog('info', w, 'runtime'));
        result.stdout.forEach((line) => appendLog('stdout', line, 'runtime'));
        result.stderr.forEach((line) => {
          appendLog('stderr', line, 'runtime');
          handleTerminalErrorChunk(line);
        });
        appendLog('system', `Finished in ${result.durationMs}ms.`, 'runtime');
      } else if (activeFile && activeFile.language === 'javascript' && containerReadyNow) {
        if (project.files.some((f) => f.path.toLowerCase() === 'index.html') && activeFile.path !== 'index.js') {
          setActivePreviewUrl(null);
          setPreviewNonce((n) => n + 1);
          if (!showSplitPreview) setTerminalTab('preview');
          appendLog('command', `> Reloading preview (${activeFile.path})`, 'preview');
        } else {
          handleRunApprovedCommand(`node ${activeFile.path}`, 'container');
        }
      } else if (activeFile && activeFile.language === 'javascript' && !(agentConfig && project.mode === 'local')) {
        if (project.files.some((f) => f.path.toLowerCase() === 'index.html') && activeFile.path !== 'index.js') {
          setActivePreviewUrl(null);
          setPreviewNonce((n) => n + 1);
          if (!showSplitPreview) setTerminalTab('preview');
          appendLog('command', `> Reloading preview (${activeFile.path})`, 'preview');
        } else {
          setTerminalTab('console');
          appendLog('command', `$ run ${activeFile.path}`, 'runtime');
          const { logs: runLogs } = await runJavaScriptInSandbox(activeFile.content);
          if (runLogs.length === 0) {
            appendLog('info', '(No output)', 'runtime');
          } else {
            runLogs.forEach((l) => {
              appendLog(l.level, l.text, 'runtime');
              if (l.level === 'stderr') handleTerminalErrorChunk(l.text);
            });
          }
        }
      } else if (activeFile && agentConfig) {
        const nativeCmd = getNativeRunCommandForFile(activeFile);
        if (nativeCmd) {
          handleRunApprovedCommand(nativeCmd, 'agent');
        } else {
          setTerminalTab('console');
          appendLog('info', `Run your command for ${activeFile.path} in the Local Agent terminal.`, 'agent');
        }
      } else if (activeFile) {
        setTerminalTab('matrix');
        appendLog(
          'info',
          `Connect Local Agent to compile and run ${activeFile.language.toUpperCase()} files.`,
          'runtime'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed';
      appendLog('stderr', msg, 'runtime');
      handleTerminalErrorChunk(msg);
    } finally {
      setIsRunning(false);
    }
  }, [
    activeFile,
    agentConfig,
    envProfile,
    envStatus,
    hasNodeModules,
    project.files,
    project.mode,
    showSplitPreview,
    appendLog,
    notify,
    handleTerminalErrorChunk,
    handleRunApprovedCommand,
  ]);

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied to clipboard', 'success');
    } catch {
      notify('Clipboard access denied by browser', 'warning');
    }
  };

  const handleSyncToCloud = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      const cloudProj = await createCloudProject(user.uid, project);
      onCloudProjectCreated(cloudProj);
      onSwitchProject(cloudProj);
      notify('Project saved to Cloud', 'success');
    } catch (err) {
      notify('Cloud sync failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleImportZipInIde = async (zipFile: File) => {
    try {
      const imported = await importProjectFromZip(zipFile);
      await saveBrowserProject(imported);
      onSwitchProject(imported);
      notify(`Imported ${imported.name}`, 'success', `${imported.files.length} files extracted into Browser Workspace.`);
    } catch (err) {
      notify('ZIP import failed', 'error', err instanceof Error ? err.message : '');
    }
  };

  const handleApproveDiff = (edit: ProposedEdit) => {
    handleChangeContent(edit.filePath, edit.proposedCode);
    setPendingDiff(null);
    notify(`Applied AI changes to ${getFileNameFromPath(edit.filePath)}`, 'success', 'Press Ctrl/Cmd+S to save.');
  };

  // Global IDE keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveActiveFile();
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setShowExplorer((v) => !v);
      } else if (e.key.toLowerCase() === 'j' || e.key === '`') {
        e.preventDefault();
        setTerminalCollapsed((v) => !v);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setShowAiPanel((v) => !v);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void handleRunActiveFile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveActiveFile, handleRunActiveFile]);

  // Drag resize helper
  const startResize = (axis: 'left' | 'right' | 'preview' | 'bottom', startEvent: React.MouseEvent) => {
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    const origExplorer = explorerWidth;
    const origAi = aiWidth;
    const origPreview = splitPreviewWidth;
    const origTerm = terminalHeight;

    const onMove = (ev: MouseEvent) => {
      if (axis === 'left') {
        setExplorerWidth(Math.max(190, Math.min(420, origExplorer + (ev.clientX - startX))));
      } else if (axis === 'right') {
        setAiWidth(Math.max(280, Math.min(540, origAi - (ev.clientX - startX))));
      } else if (axis === 'preview') {
        setSplitPreviewWidth(Math.max(260, Math.min(680, origPreview - (ev.clientX - startX))));
      } else {
        setTerminalHeight(Math.max(140, Math.min(540, origTerm - (ev.clientY - startY))));
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const dailyUsageCount = profile ? profile.aiRequestsToday : localUsage.count;
  const totalErrors = allProblems.filter((p) => p.severity === 'error').length;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Top IDE Command Bar */}
      <header className="h-11 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D121D] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Dashboard
          </button>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">/</span>
          <span className="text-xs font-semibold truncate">{project.name}</span>
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            {project.mode === 'local' ? (
              <><Laptop className="w-3 h-3" /> Local Folder</>
            ) : project.mode === 'cloud' ? (
              <><Cloud className="w-3 h-3" /> Cloud Workspace</>
            ) : (
              <><HardDrive className="w-3 h-3" /> Browser Workspace</>
            )}
          </span>
          {agentConfig && (
            <button
              type="button"
              onClick={() => {
                setTerminalCollapsed(false);
                setTerminalTab('companion');
              }}
              className="hidden xl:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Agent :{agentConfig.port}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {totalErrors > 0 && (
            <button
              type="button"
              onClick={() => {
                setTerminalCollapsed(false);
                setTerminalTab('problems');
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 whitespace-nowrap"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              {totalErrors}
            </button>
          )}

          <button
            type="button"
            disabled={isRunning}
            onClick={() => void handleRunActiveFile()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>

          <button
            type="button"
            title="Toggle Side-by-Side Live Preview"
            onClick={() => setShowSplitPreview((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap transition-colors ${
              showSplitPreview
                ? 'border-blue-500/50 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Preview</span>
          </button>

          <button
            type="button"
            onClick={() => setGithubOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">GitHub</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title="Switch light/dark theme"
            className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
          >
            {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onOpenSettings('editor')}
            title="Settings"
            className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={user ? () => onOpenSettings('account') : onOpenAuth}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{profile?.displayName.split(' ')[0] || 'Sign In'}</span>
          </button>
        </div>
      </header>

      {/* Main IDE Workbench Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Activity Bar (VS Code Rail) */}
        <div className="w-11 bg-slate-100 dark:bg-[#0A0E17] border-r border-slate-200 dark:border-slate-800 flex flex-col items-center py-2 gap-1.5 shrink-0">
          <button
            type="button"
            title="File Explorer (Ctrl/Cmd+B)"
            onClick={() => {
              if (showExplorer && explorerTab === 'files') {
                setShowExplorer(false);
              } else {
                setShowExplorer(true);
                setExplorerTab('files');
              }
            }}
            className={`p-2 rounded-md transition-colors ${
              showExplorer && explorerTab === 'files'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Files className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Search Across Files"
            onClick={() => {
              if (showExplorer && explorerTab === 'search') {
                setShowExplorer(false);
              } else {
                setShowExplorer(true);
                setExplorerTab('search');
              }
            }}
            className={`p-2 rounded-md transition-colors ${
              showExplorer && explorerTab === 'search'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Source Control (Local Git & GitHub)"
            onClick={() => {
              if (showExplorer && explorerTab === 'git') {
                setShowExplorer(false);
              } else {
                setShowExplorer(true);
                setExplorerTab('git');
              }
            }}
            className={`relative p-2 rounded-md transition-colors ${
              showExplorer && explorerTab === 'git'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <GitBranch className="w-4 h-4" />
            {dirtyCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-500 text-[9px] font-bold text-slate-950 flex items-center justify-center">
                {dirtyCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Toggle Pituli AI Panel (Ctrl/Cmd+I)"
            onClick={() => setShowAiPanel((v) => !v)}
            className={`p-2 rounded-md transition-colors ${
              showAiPanel
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Toggle Bottom Workbench (Ctrl/Cmd+J)"
            onClick={() => setTerminalCollapsed((v) => !v)}
            className={`p-2 rounded-md transition-colors ${
              !terminalCollapsed
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <TerminalIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Left Sidebar (File Explorer / Search / Source Control) */}
        {showExplorer && (
          <>
            <div style={{ width: `${explorerWidth}px` }} className="h-full shrink-0 hidden md:block">
              {explorerTab === 'git' ? (
                <SourceControlPanel
                  files={project.files}
                  agentConfig={agentConfig}
                  onSelectFile={(p) => handleSelectFile(p)}
                  onSaveAllDirty={handleSaveAllDirty}
                  onOpenLocalAgentSetup={() => {
                    setTerminalCollapsed(false);
                    setTerminalTab('companion');
                  }}
                  onOpenGitHubModal={() => setGithubOpen(true)}
                  onNotify={notify}
                />
              ) : (
                <FileExplorer
                  project={project}
                  activeFilePath={activeFilePath}
                  activeTab={explorerTab}
                  onTabChange={(t) => setExplorerTab(t)}
                  onSelectFile={handleSelectFile}
                  onCreateFile={handleCreateFile}
                  onCreateFolder={handleCreateFolder}
                  onRenameFile={handleRenameFile}
                  onDeleteFile={handleDeleteFile}
                  onCopyFileContent={(f) => void handleCopyText(f.content)}
                  onDownloadFile={downloadSingleFile}
                  onExportZip={() => void exportProjectAsZip(project)}
                  onImportZip={(file) => void handleImportZipInIde(file)}
                  onSyncToCloud={() => void handleSyncToCloud()}
                  canSyncToCloud={Boolean(user)}
                  onRunCommand={(cmd) => handleRunApprovedCommand(cmd)}
                />
              )}
            </div>
            <div
              onMouseDown={(e) => startResize('left', e)}
              className="w-1 cursor-col-resize hover:bg-blue-500/50 transition-colors hidden md:block shrink-0"
              title="Drag to resize Sidebar"
            />
          </>
        )}

        {/* Center Editor (+ Optional Split Preview) + Bottom Workbench Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
              <CodeEditor
                projectName={project.name}
                openFiles={openFiles}
                activeFile={activeFile}
                settings={settings}
                pendingDiff={pendingDiff}
                jumpToLocation={jumpToLocation}
                onSelectTab={(p) => handleSelectFile(p)}
                onCloseTab={handleCloseTab}
                onChangeContent={handleChangeContent}
                onSaveActiveFile={handleSaveActiveFile}
                onCopyActiveFile={() => activeFile && void handleCopyText(activeFile.content)}
                onCreateFirstFile={() => void handleCreateFile('main.js')}
                onApproveDiff={() => pendingDiff && handleApproveDiff(pendingDiff)}
                onRejectDiff={() => setPendingDiff(null)}
                onDiagnosticsChange={handleDiagnosticsChange}
                onAskAiAboutFile={() => {
                  if (!activeFile) return;
                  setShowAiPanel(true);
                  setExternalAiReq({
                    id: Date.now(),
                    prompt: `Explain ${activeFile.path} and highlight any potential bugs or improvements.`,
                    action: 'explain',
                    requestDiff: false,
                  });
                }}
              />
            </div>

            {/* Separate Side-by-Side Live Preview Pane */}
            {showSplitPreview && (
              <>
                <div
                  onMouseDown={(e) => startResize('preview', e)}
                  className="w-1 cursor-col-resize hover:bg-blue-500/50 transition-colors hidden lg:block shrink-0"
                  title="Drag to resize Live Preview"
                />
                <aside
                  style={{ width: `${splitPreviewWidth}px` }}
                  className="h-full hidden lg:flex flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] shrink-0 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs shrink-0">
                    <span className="font-mono truncate text-slate-700 dark:text-slate-200">
                      {activePreviewUrl || 'Live Preview'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Refresh preview"
                        onClick={() => setPreviewNonce((n) => n + 1)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Close split preview"
                        onClick={() => setShowSplitPreview(false)}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 bg-white">
                    {activePreviewUrl ? (
                      <iframe
                        key={`split-url-${activePreviewUrl}-${previewNonce}`}
                        title="Pituli Split Live Preview"
                        src={activePreviewUrl}
                        allow="cross-origin-isolated"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
                        className="w-full h-full border-0"
                      />
                    ) : (
                      <iframe
                        key={`split-doc-${previewNonce}`}
                        title="Pituli Split Sandboxed Preview"
                        srcDoc={splitPreviewHtml}
                        sandbox="allow-scripts allow-modals"
                        className="w-full h-full border-0"
                      />
                    )}
                  </div>
                </aside>
              </>
            )}
          </div>

          {!terminalCollapsed && !terminalMaximized && (
            <div
              onMouseDown={(e) => startResize('bottom', e)}
              className="h-1 cursor-row-resize hover:bg-blue-500/50 transition-colors shrink-0"
              title="Drag to resize Bottom Workbench"
            />
          )}

          <div
            style={{
              height: terminalCollapsed
                ? '36px'
                : terminalMaximized
                  ? '68%'
                  : `${terminalHeight}px`,
            }}
            className="shrink-0 overflow-hidden"
          >
            <TerminalPanel
              projectId={project.id}
              projectName={project.name}
              workspaceMode={project.mode}
              theme={settings.theme}
              files={project.files}
              logs={logs}
              problems={allProblems}
              detectedPorts={detectedPorts}
              activePreviewUrl={activePreviewUrl}
              previewError={previewError}
              showSplitPreview={showSplitPreview}
              agentConfig={agentConfig}
              envState={envState}
              approvedCommand={approvedCommand}
              activeTab={terminalTab}
              isCollapsed={terminalCollapsed}
              isMaximized={terminalMaximized}
              isRunning={isRunning}
              previewNonce={previewNonce}
              onTabChange={setTerminalTab}
              onToggleCollapse={() => {
                setTerminalCollapsed((v) => !v);
                if (!terminalCollapsed) setTerminalMaximized(false);
              }}
              onToggleMaximize={() => setTerminalMaximized((v) => !v)}
              onToggleSplitPreview={() => setShowSplitPreview((v) => !v)}
              onSelectPreviewUrl={setActivePreviewUrl}
              onDismissPreviewError={() => setPreviewError(null)}
              onAgentConfigChange={setAgentConfig}
              onInstallDependencies={handleInstallDependencies}
              onRunScriptCommand={(cmd) => handleRunApprovedCommand(cmd, 'container')}
              onClearLogs={() => setLogs([])}
              onClearRuntimeProblems={() => setRuntimeProblems([])}
              onRunActiveFile={() => void handleRunActiveFile()}
              onAppendLog={appendLog}
              onCreateFile={handleCreateFile}
              onCreateFolder={handleCreateFolder}
              onDeleteFile={handleDeleteFile}
              onSelectFile={handleSelectFile}
              onOpenPreview={() => {
                setActivePreviewUrl(null);
                setPreviewNonce((n) => n + 1);
                setTerminalTab('preview');
              }}
              onPortDetected={handlePortDetected}
              onTerminalErrorChunk={handleTerminalErrorChunk}
              onDebugWithAi={handleDebugWithAi}
              onCopyText={(t) => void handleCopyText(t)}
            />
          </div>
        </div>

        {/* Right AI Assistant Panel */}
        {showAiPanel && (
          <>
            <div
              onMouseDown={(e) => startResize('right', e)}
              className="w-1 cursor-col-resize hover:bg-blue-500/50 transition-colors hidden lg:block shrink-0"
              title="Drag to resize AI Assistant"
            />
            <div style={{ width: `${aiWidth}px` }} className="h-full shrink-0 hidden lg:block">
              <AIAssistantPanel
                activeFile={activeFile}
                projectFiles={project.files}
                contextAuthorized={settings.aiContextAuthorized}
                onToggleContextAuth={(authorized) => updateSettings({ aiContextAuthorized: authorized })}
                dailyUsageCount={dailyUsageCount}
                dailyLimit={50}
                onTrackUsage={trackAiRequest}
                onProposeEdit={(edit) => setPendingDiff(edit)}
                onApproveEdit={handleApproveDiff}
                onRejectEdit={() => setPendingDiff(null)}
                onCopyText={(t) => void handleCopyText(t)}
                onOpenAiSettings={() => onOpenSettings('ai')}
                onApproveTerminalCommand={(cmd) => handleRunApprovedCommand(cmd)}
                externalPromptRequest={externalAiReq}
              />
            </div>
          </>
        )}
      </div>

      {/* GitHub Modal */}
      <GitHubModal
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        activeProject={project}
        activeFile={activeFile}
        onImportProject={async (imported) => {
          await saveBrowserProject(imported);
          onSwitchProject(imported);
        }}
        onNotify={notify}
      />
    </div>
  );
}
