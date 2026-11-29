import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  FileOutput,
  Globe,
  Info,
  Laptop,
  Loader2,
  Maximize2,
  Minimize2,
  Network,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import type {
  DetectedPort,
  ProblemItem,
  ProjectFile,
  RuntimeInfo,
  TerminalLogEntry,
  WorkspaceMode,
} from '../../types/ide';
import { buildSandboxedPreviewHtml } from '../../services/previewBuilder';
import {
  connectLocalAgent,
  fetchLocalRuntimes,
  type LocalAgentConfig,
} from '../../services/terminalEngine';
import { createSafeId } from '../../utils/language';
import { XTermTerminal } from './XTermTerminal';

export type BottomPanelTab =
  | 'problems'
  | 'output'
  | 'console'
  | 'preview'
  | 'ports'
  | 'companion'
  | 'matrix';

interface TerminalSession {
  id: string;
  label: string;
  kind: 'browser' | 'agent';
  isPrimary?: boolean;
}

interface TerminalPanelProps {
  projectName: string;
  workspaceMode: WorkspaceMode;
  theme: 'dark' | 'light';
  files: ProjectFile[];
  logs: TerminalLogEntry[];
  problems: ProblemItem[];
  detectedPorts: DetectedPort[];
  activePreviewUrl: string | null;
  showSplitPreview: boolean;
  agentConfig: LocalAgentConfig | null;
  approvedCommand: { id: number; command: string; preferAgent?: boolean } | null;
  activeTab: BottomPanelTab;
  isCollapsed: boolean;
  isMaximized: boolean;
  isRunning: boolean;
  previewNonce: number;
  onTabChange: (tab: BottomPanelTab) => void;
  onToggleCollapse: () => void;
  onToggleMaximize: () => void;
  onToggleSplitPreview: () => void;
  onSelectPreviewUrl: (url: string | null) => void;
  onAgentConfigChange: (cfg: LocalAgentConfig | null) => void;
  onClearLogs: () => void;
  onClearRuntimeProblems: () => void;
  onRunActiveFile: () => void;
  onAppendLog: (type: TerminalLogEntry['type'], text: string, channel?: TerminalLogEntry['channel']) => void;
  onCreateFile: (path: string) => Promise<void>;
  onCreateFolder: (path: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onSelectFile: (path: string, line?: number) => void;
  onOpenPreview: () => void;
  onPortDetected: (port: number, url: string) => void;
  onTerminalErrorChunk: (chunk: string) => void;
  onDebugWithAi: (errorSummary: string, filePath?: string, line?: number) => void;
  onCopyText: (text: string) => void;
}

const DEFAULT_RUNTIME_CATALOG: RuntimeInfo[] = [
  {
    id: 'node',
    name: 'Node.js / JavaScript',
    command: 'node',
    installed: false,
    version: null,
    browserAlternative: 'Pure JS runs in Browser Sandbox (0 server cost)',
    installHint: {
      windows: 'winget install OpenJS.NodeJS.LTS',
      macos: 'brew install node',
      linux: 'sudo apt install nodejs npm',
    },
  },
  {
    id: 'typescript',
    name: 'TypeScript / React / Vite',
    command: 'tsc',
    installed: false,
    version: null,
    browserAlternative: 'Monaco diagnostics + Sandboxed React JSX Preview',
    installHint: {
      windows: 'npm install -g typescript tsx',
      macos: 'npm install -g typescript tsx',
      linux: 'npm install -g typescript tsx',
    },
  },
  {
    id: 'python',
    name: 'Python 3 / pip',
    command: 'python3',
    installed: false,
    version: null,
    browserAlternative: 'Pyodide CPython WebAssembly runs directly in browser',
    installHint: {
      windows: 'winget install Python.Python.3.12',
      macos: 'brew install python',
      linux: 'sudo apt install python3 python3-pip',
    },
  },
  {
    id: 'java',
    name: 'Java (JDK / javac)',
    command: 'javac',
    installed: false,
    version: null,
    browserAlternative: 'Edit + AI in browser; JDK via Local Agent to compile',
    installHint: {
      windows: 'winget install EclipseAdoptium.Temurin.21.JDK',
      macos: 'brew install openjdk',
      linux: 'sudo apt install default-jdk',
    },
  },
  {
    id: 'gcc',
    name: 'C / C++ (gcc / g++)',
    command: 'gcc',
    installed: false,
    version: null,
    browserAlternative: 'Edit + AI in browser; gcc/g++ via Local Agent',
    installHint: {
      windows: 'winget install MSYS2.MSYS2',
      macos: 'xcode-select --install',
      linux: 'sudo apt install build-essential',
    },
  },
  {
    id: 'php',
    name: 'PHP / Composer',
    command: 'php',
    installed: false,
    version: null,
    browserAlternative: 'Edit + AI in browser; PHP CLI via Local Agent',
    installHint: {
      windows: 'winget install PHP.PHP',
      macos: 'brew install php',
      linux: 'sudo apt install php-cli composer',
    },
  },
  {
    id: 'go',
    name: 'Go',
    command: 'go',
    installed: false,
    version: null,
    browserAlternative: 'Edit + AI in browser; Go toolchain via Local Agent',
    installHint: {
      windows: 'winget install GoLang.Go',
      macos: 'brew install go',
      linux: 'sudo apt install golang-go',
    },
  },
  {
    id: 'rust',
    name: 'Rust (rustc / cargo)',
    command: 'rustc',
    installed: false,
    version: null,
    browserAlternative: 'Edit + AI in browser; rustup via Local Agent',
    installHint: {
      windows: 'winget install Rustlang.Rustup',
      macos: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
      linux: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
    },
  },
];

export function TerminalPanel({
  projectName,
  workspaceMode,
  theme,
  files,
  logs,
  problems,
  detectedPorts,
  activePreviewUrl,
  showSplitPreview,
  agentConfig,
  approvedCommand,
  activeTab,
  isCollapsed,
  isMaximized,
  isRunning,
  previewNonce,
  onTabChange,
  onToggleCollapse,
  onToggleMaximize,
  onToggleSplitPreview,
  onSelectPreviewUrl,
  onAgentConfigChange,
  onClearLogs,
  onClearRuntimeProblems,
  onRunActiveFile,
  onAppendLog,
  onCreateFile,
  onCreateFolder,
  onDeleteFile,
  onSelectFile,
  onOpenPreview,
  onPortDetected,
  onTerminalErrorChunk,
  onDebugWithAi,
  onCopyText,
}: TerminalPanelProps) {
  const [viewportMode, setViewportMode] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [localRefresh, setLocalRefresh] = useState(0);
  const [manualPortInput, setManualPortInput] = useState('5173');
  const [outputChannelFilter, setOutputChannelFilter] = useState<'all' | 'runtime' | 'preview' | 'agent' | 'git'>('all');
  const [installOs, setInstallOs] = useState<'windows' | 'macos' | 'linux'>(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    if (ua.includes('win')) return 'windows';
    if (ua.includes('mac')) return 'macos';
    return 'linux';
  });

  // Multi-session VS Code terminal list
  const [sessions, setSessions] = useState<TerminalSession[]>([
    { id: 'term_primary', label: 'browser-sh', kind: 'browser', isPrimary: true },
  ]);
  const [activeSessionId, setActiveSessionId] = useState<string>('term_primary');
  const [clearNonces, setClearNonces] = useState<Record<string, number>>({});
  const [restartNonces, setRestartNonces] = useState<Record<string, number>>({});
  const [stopNonces, setStopNonces] = useState<Record<string, number>>({});
  const [busySessions, setBusySessions] = useState<Record<string, boolean>>({});

  // Optional 127.0.0.1 Pituli Local Runtime Agent pairing form (token strictly in memory)
  const [agentPort, setAgentPort] = useState('43120');
  const [agentToken, setAgentToken] = useState('');
  const [agentConnecting, setAgentConnecting] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Live Runtime Detection state
  const [detectedRuntimes, setDetectedRuntimes] = useState<RuntimeInfo[] | null>(null);
  const [runtimesLoading, setRuntimesLoading] = useState(false);
  const [runtimesError, setRuntimesError] = useState<string | null>(null);

  const previewHtml = useMemo(
    () => buildSandboxedPreviewHtml(files),
    [files, previewNonce, localRefresh]
  );

  const refreshRuntimes = useCallback(async () => {
    if (!agentConfig) {
      setDetectedRuntimes(null);
      return;
    }
    setRuntimesLoading(true);
    setRuntimesError(null);
    try {
      const data = await fetchLocalRuntimes(agentConfig);
      setDetectedRuntimes(data.runtimes);
    } catch (err) {
      setRuntimesError(err instanceof Error ? err.message : 'Unable to probe local runtimes.');
    } finally {
      setRuntimesLoading(false);
    }
  }, [agentConfig]);

  useEffect(() => {
    if (agentConfig) {
      void refreshRuntimes();
    } else {
      setDetectedRuntimes(null);
    }
  }, [agentConfig, refreshRuntimes]);

  // Auto-switch to a Local Agent session when a user approves a native command while agent is paired
  useEffect(() => {
    if (!approvedCommand) return;
    if (approvedCommand.preferAgent && agentConfig) {
      const existingAgent = sessions.find((s) => s.kind === 'agent');
      if (existingAgent) {
        setActiveSessionId(existingAgent.id);
      } else {
        const nextSession: TerminalSession = {
          id: createSafeId('term'),
          label: agentConfig.wsEnabled ? 'local-pty' : 'local-agent',
          kind: 'agent',
        };
        setSessions((prev) => [...prev, nextSession]);
        setActiveSessionId(nextSession.id);
      }
    }
  }, [approvedCommand?.id]);

  // Bridge preview iframe console logs into IDE Output & Problems
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.source === 'pituli-sandbox' || event.data?.source === 'devspace-sandbox') {
        const level =
          event.data.level === 'stderr'
            ? 'stderr'
            : event.data.level === 'info'
              ? 'info'
              : 'stdout';
        const text = String(event.data.text ?? '');
        onAppendLog(level, `[preview] ${text}`, 'preview');
        if (level === 'stderr') {
          onTerminalErrorChunk(text);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onAppendLog, onTerminalErrorChunk]);

  const anyTerminalBusy = isRunning || Object.values(busySessions).some(Boolean);
  const errorCount = problems.filter((p) => p.severity === 'error').length;
  const warningCount = problems.filter((p) => p.severity === 'warning').length;

  const filteredLogs = useMemo(() => {
    if (outputChannelFilter === 'all') return logs;
    return logs.filter((l) => (l.channel || 'runtime') === outputChannelFilter);
  }, [logs, outputChannelFilter]);

  const handleBusyChange = (sessionId: string, busy: boolean) => {
    setBusySessions((prev) => ({ ...prev, [sessionId]: busy }));
  };

  const handleAddSession = (kind: 'browser' | 'agent') => {
    if (kind === 'agent' && !agentConfig) {
      onTabChange('companion');
      return;
    }
    const count = sessions.filter((s) => s.kind === kind).length + 1;
    const nextSession: TerminalSession = {
      id: createSafeId('term'),
      label:
        kind === 'agent'
          ? `${agentConfig?.wsEnabled ? 'local-pty' : 'local-agent'} #${count}`
          : `browser-sh #${count}`,
      kind,
    };
    setSessions((prev) => [...prev, nextSession]);
    setActiveSessionId(nextSession.id);
    onTabChange('console');
    if (isCollapsed) onToggleCollapse();
  };

  const handleKillSession = (id: string) => {
    if (sessions.length <= 1) {
      handleClearActiveSession();
      return;
    }
    const target = sessions.find((s) => s.id === id);
    const remaining = sessions.filter((s) => s.id !== id);
    if (target?.isPrimary && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    setSessions(remaining);
    if (activeSessionId === id && remaining.length > 0) {
      setActiveSessionId(remaining[remaining.length - 1].id);
    }
  };

  const handleClearActiveSession = () => {
    setClearNonces((prev) => ({ ...prev, [activeSessionId]: (prev[activeSessionId] || 0) + 1 }));
    const active = sessions.find((s) => s.id === activeSessionId);
    if (active?.isPrimary) onClearLogs();
  };

  const handleStopActiveSession = () => {
    setStopNonces((prev) => ({ ...prev, [activeSessionId]: (prev[activeSessionId] || 0) + 1 }));
  };

  const handleRestartActiveSession = () => {
    setRestartNonces((prev) => ({ ...prev, [activeSessionId]: (prev[activeSessionId] || 0) + 1 }));
  };

  const handleConnectAgent = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAgentError(null);
    const portNum = Number(agentPort);
    if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
      setAgentError('Enter a valid local TCP port between 1024 and 65535.');
      return;
    }
    if (!agentToken.trim()) {
      setAgentError('Paste the 48-character Pairing Token printed by pituli-agent.mjs.');
      return;
    }

    setAgentConnecting(true);
    try {
      const cfg = await connectLocalAgent(portNum, agentToken);
      onAgentConfigChange(cfg);
      onAppendLog(
        'system',
        `Paired Pituli Local Runtime Agent v${cfg.version || '2.0'} on 127.0.0.1:${cfg.port} (${cfg.wsEnabled ? (cfg.ptyEnabled ? 'WebSocket + node-pty' : 'WebSocket Interactive Shell') : 'HTTP Streaming'})`,
        'agent'
      );
      const existingAgent = sessions.find((s) => s.kind === 'agent');
      if (existingAgent) {
        setActiveSessionId(existingAgent.id);
      } else {
        const nextSession: TerminalSession = {
          id: createSafeId('term'),
          label: cfg.wsEnabled ? 'local-pty' : 'local-agent',
          kind: 'agent',
        };
        setSessions((prev) => [...prev, nextSession]);
        setActiveSessionId(nextSession.id);
      }
      onTabChange('console');
    } catch (err) {
      onAgentConfigChange(null);
      setAgentError(
        err instanceof Error
          ? `${err.message} Make sure pituli-agent.mjs is running locally on port ${portNum}.`
          : `Could not reach http://127.0.0.1:${portNum}. Start pituli-agent.mjs first.`
      );
    } finally {
      setAgentConnecting(false);
    }
  };

  const handleDisconnectAgent = () => {
    onAgentConfigChange(null);
    setAgentToken('');
    setAgentError(null);
    onAppendLog('info', 'Disconnected Pituli Local Runtime Agent.', 'agent');
  };

  const handleAttachManualPort = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number(manualPortInput);
    if (!Number.isInteger(p) || p < 80 || p > 65535) return;
    const url = `http://127.0.0.1:${p}`;
    onPortDetected(p, url);
    onSelectPreviewUrl(url);
    onTabChange('preview');
  };

  const installSnippets = {
    windows: 'cd companion; npm install; node pituli-agent.mjs --root .. --port 43120',
    macos: 'cd companion && npm install && node pituli-agent.mjs --root .. --port 43120',
    linux: 'cd companion && npm install && node pituli-agent.mjs --root .. --port 43120',
  };

  const activeRuntimes = detectedRuntimes || DEFAULT_RUNTIME_CATALOG;

  const tabBtnClass = (tab: BottomPanelTab) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
      activeTab === tab
        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
    }`;

  return (
    <section className="h-full flex flex-col bg-white dark:bg-[#0C111C] border-t border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* VS Code-Style Bottom Workbench Tab Bar */}
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#0E1420] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              onTabChange('problems');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('problems')}
          >
            <AlertCircle className={`w-3.5 h-3.5 ${errorCount > 0 ? 'text-rose-500' : warningCount > 0 ? 'text-amber-500' : ''}`} />
            Problems
            {problems.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                  errorCount > 0
                    ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {problems.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('output');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('output')}
          >
            <FileOutput className="w-3.5 h-3.5" />
            Output
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('console');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('console')}
          >
            <TerminalIcon className="w-3.5 h-3.5" />
            Terminal
            {anyTerminalBusy && <Loader2 className="w-3 h-3 animate-spin text-blue-500" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('preview');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('preview')}
          >
            <Globe className="w-3.5 h-3.5" />
            Preview
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('ports');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('ports')}
          >
            <Network className="w-3.5 h-3.5" />
            Ports
            {detectedPorts.length > 0 && (
              <span className="px-1.5 rounded text-[10px] font-mono tabular-nums bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                {detectedPorts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('companion');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('companion')}
          >
            <Shield className="w-3.5 h-3.5" />
            Local Agent
            {agentConfig && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('matrix');
              if (isCollapsed) onToggleCollapse();
            }}
            className={tabBtnClass('matrix')}
          >
            <Info className="w-3.5 h-3.5" />
            Runtimes
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'console' && !isCollapsed && (
            <>
              <button
                type="button"
                title="New Browser Shell terminal"
                onClick={() => handleAddSession('browser')}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Shell</span>
              </button>
              {agentConfig && (
                <button
                  type="button"
                  title="New Local PTY terminal"
                  onClick={() => handleAddSession('agent')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Local PTY</span>
                </button>
              )}
              <button
                type="button"
                title="Stop running process (Ctrl+C)"
                onClick={handleStopActiveSession}
                className="p-1.5 rounded hover:bg-rose-500/15 text-slate-500 hover:text-rose-500"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Restart active terminal shell"
                onClick={handleRestartActiveSession}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Clear active terminal (Ctrl+L)"
                onClick={handleClearActiveSession}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            disabled={isRunning}
            onClick={onRunActiveFile}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white whitespace-nowrap"
          >
            <Play className="w-3 h-3" />
            {isRunning ? 'Running...' : 'Run'}
          </button>

          {!isCollapsed && (
            <button
              type="button"
              title={isMaximized ? 'Restore panel height' : 'Maximize bottom panel'}
              onClick={onToggleMaximize}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
            >
              {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            title={isCollapsed ? 'Expand panel (Ctrl/Cmd+J)' : 'Collapse panel (Ctrl/Cmd+J)'}
            onClick={onToggleCollapse}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
          >
            {isCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Panel Body */}
      {!isCollapsed && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {/* 1. PROBLEMS PANEL */}
          {activeTab === 'problems' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] flex items-center justify-between text-xs shrink-0">
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                    {errorCount} Error{errorCount === 1 ? '' : 's'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    {warningCount} Warning{warningCount === 1 ? '' : 's'}
                  </span>
                </div>
                {problems.some((p) => p.source !== 'editor') && (
                  <button
                    type="button"
                    onClick={onClearRuntimeProblems}
                    className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Clear Runtime Errors
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {problems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No problems detected in workspace editors, compiler output, or runtime console.
                  </div>
                ) : (
                  problems.map((prob) => (
                    <div
                      key={prob.id}
                      className="px-3 py-2 flex items-start justify-between gap-3 hover:bg-slate-100/80 dark:hover:bg-slate-800/40 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => prob.filePath && onSelectFile(prob.filePath, prob.line)}
                        className="flex items-start gap-2 text-left min-w-0 flex-1"
                      >
                        {prob.severity === 'error' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-slate-900 dark:text-slate-100 break-words">{prob.message}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500">
                            {prob.filePath && (
                              <span className="text-blue-600 dark:text-blue-400">
                                {prob.filePath}
                                {prob.line ? `:${prob.line}` : ''}
                                {prob.column ? `:${prob.column}` : ''}
                              </span>
                            )}
                            <span>[{prob.source}]</span>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onDebugWithAi(
                            `${prob.severity.toUpperCase()} (${prob.source}) at ${prob.filePath || 'active file'}${prob.line ? `:${prob.line}` : ''}: ${prob.message}`,
                            prob.filePath || undefined,
                            prob.line
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 text-[11px] font-medium whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3 h-3" />
                        Fix with AI
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 2. OUTPUT PANEL */}
          {activeTab === 'output' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] flex items-center justify-between gap-2 text-xs shrink-0">
                <div className="flex items-center gap-1">
                  {(['all', 'runtime', 'preview', 'agent', 'git'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setOutputChannelFilter(ch)}
                      className={`px-2 py-0.5 rounded capitalize text-[11px] ${
                        outputChannelFilter === ch
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCopyText(filteredLogs.map((l) => l.text).join('\n'))}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-1 bg-slate-50/50 dark:bg-[#0B0F17]">
                {filteredLogs.length === 0 ? (
                  <p className="text-slate-500">No output logged in this channel yet.</p>
                ) : (
                  filteredLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-2 group py-0.5"
                    >
                      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                        <span className="text-[10px] text-slate-400 mr-2">
                          {new Date(entry.timestamp).toLocaleTimeString([], { hour12: false })}
                        </span>
                        <span
                          className={
                            entry.type === 'stderr'
                              ? 'text-rose-600 dark:text-rose-400'
                              : entry.type === 'command'
                                ? 'text-blue-600 dark:text-blue-400'
                                : entry.type === 'system'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : entry.type === 'info'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          {entry.text}
                        </span>
                      </div>
                      {entry.type === 'stderr' && (
                        <button
                          type="button"
                          onClick={() => onDebugWithAi(entry.text)}
                          className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans bg-blue-600/15 text-blue-600 dark:text-blue-400 hover:bg-blue-600/25 shrink-0"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          Explain
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 3. INTERACTIVE XTERM.JS TERMINAL (WebSocket PTY + Browser Shell) */}
          {activeTab === 'console' && (
            <div className="flex-1 min-h-0 flex overflow-hidden">
              <div className="flex-1 min-w-0 min-h-0 relative">
                {sessions.map((session) => (
                  <XTermTerminal
                    key={session.id}
                    sessionId={session.id}
                    sessionKind={session.kind}
                    isActive={session.id === activeSessionId}
                    theme={theme}
                    projectName={projectName}
                    workspaceMode={workspaceMode}
                    files={files}
                    agentConfig={agentConfig}
                    externalLogs={session.isPrimary ? logs : undefined}
                    clearNonce={clearNonces[session.id] || 0}
                    restartNonce={restartNonces[session.id] || 0}
                    stopNonce={stopNonces[session.id] || 0}
                    approvedCommand={session.id === activeSessionId ? approvedCommand : null}
                    onBusyChange={handleBusyChange}
                    onCreateFile={onCreateFile}
                    onCreateFolder={onCreateFolder}
                    onDeleteFile={onDeleteFile}
                    onSelectFile={onSelectFile}
                    onOpenPreview={onOpenPreview}
                    onPortDetected={onPortDetected}
                    onTerminalErrorChunk={onTerminalErrorChunk}
                  />
                ))}
              </div>

              {/* VS Code-style Right Terminal Session Rail */}
              <aside className="w-44 hidden sm:flex flex-col border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] shrink-0">
                <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-medium text-slate-500">
                  <span>Sessions</span>
                  <span className="font-mono tabular-nums">{sessions.length}</span>
                </div>
                <div className="flex-1 overflow-y-auto py-1 space-y-0.5">
                  {sessions.map((s) => {
                    const active = s.id === activeSessionId;
                    const busy = Boolean(busySessions[s.id]);
                    return (
                      <div
                        key={s.id}
                        onClick={() => setActiveSessionId(s.id)}
                        className={`group px-2 py-1.5 mx-1 rounded flex items-center justify-between gap-1.5 text-xs cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 font-medium'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {busy ? (
                            <Loader2 className="w-3 h-3 animate-spin text-blue-500 shrink-0" />
                          ) : s.kind === 'agent' ? (
                            <Laptop className="w-3 h-3 text-emerald-500 shrink-0" />
                          ) : (
                            <TerminalIcon className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate font-mono text-[11px]">{s.label}</span>
                        </div>
                        {sessions.length > 1 && (
                          <button
                            type="button"
                            title="Kill terminal session"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleKillSession(s.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-slate-300/60 dark:hover:bg-slate-700 text-slate-500"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="p-2 border-t border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 leading-snug">
                  {agentConfig
                    ? `${agentConfig.wsEnabled ? (agentConfig.ptyEnabled ? 'WebSocket PTY' : 'WebSocket Shell') : 'HTTP Stream'} · 127.0.0.1:${agentConfig.port}`
                    : 'Browser Shell active. Pair Local Agent for npm/git/python.'}
                </div>
              </aside>
            </div>
          )}

          {/* 4. LIVE PREVIEW (Sandboxed Browser Preview OR Localhost Dev Server) */}
          {activeTab === 'preview' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-[#0E1420] shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectPreviewUrl(null)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      !activePreviewUrl
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    Sandboxed Browser Preview
                  </button>
                  {detectedPorts.map((dp) => (
                    <button
                      key={dp.port}
                      type="button"
                      onClick={() => onSelectPreviewUrl(dp.url)}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                        activePreviewUrl === dp.url
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                      }`}
                    >
                      :{dp.port}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(['full', 'tablet', 'mobile'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewportMode(mode)}
                      className={`px-2 py-0.5 rounded capitalize text-[11px] ${
                        viewportMode === mode
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                  <button
                    type="button"
                    title="Reload preview"
                    onClick={() => setLocalRefresh((n) => n + 1)}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={showSplitPreview ? 'Close side-by-side preview' : 'Open side-by-side preview pane'}
                    onClick={onToggleSplitPreview}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                      showSplitPreview
                        ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Split</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-200/70 dark:bg-[#070A10] flex justify-center overflow-auto">
                {activePreviewUrl ? (
                  <iframe
                    key={`url-${activePreviewUrl}-${localRefresh}`}
                    title={`Localhost Preview ${activePreviewUrl}`}
                    src={activePreviewUrl}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
                    style={{
                      width: viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : '100%',
                    }}
                    className="h-full bg-white border-x border-slate-300 dark:border-slate-800"
                  />
                ) : (
                  <iframe
                    key={`${previewNonce}-${localRefresh}`}
                    title="Pituli Live Web Preview"
                    sandbox="allow-scripts allow-modals"
                    srcDoc={previewHtml}
                    style={{
                      width: viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : '100%',
                    }}
                    className="h-full bg-white border-x border-slate-300 dark:border-slate-800"
                  />
                )}
              </div>
            </div>
          )}

          {/* 5. PORTS PANEL (Localhost Dev Server Detection) */}
          {activeTab === 'ports' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    Detected Localhost Dev Servers
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    When you run <span className="font-mono">npm run dev</span>, <span className="font-mono">vite</span>, <span className="font-mono">flask run</span>, or <span className="font-mono">php -S</span> via Local Agent, Pituli detects localhost URLs automatically.
                  </p>
                </div>

                <form onSubmit={handleAttachManualPort} className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-slate-500">127.0.0.1:</span>
                  <input
                    value={manualPortInput}
                    onChange={(e) => setManualPortInput(e.target.value)}
                    placeholder="5173"
                    className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap"
                  >
                    Attach Port
                  </button>
                </form>
              </div>

              {detectedPorts.length === 0 ? (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400">
                  No localhost dev servers detected yet. Start a dev server in a Local PTY terminal or attach a local port above.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {detectedPorts.map((item) => (
                    <div key={item.port} className="px-3 py-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          :{item.port}
                        </span>
                        <span className="font-mono text-slate-500 truncate">{item.url}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPreviewUrl(item.url);
                            onTabChange('preview');
                          }}
                          className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPreviewUrl(item.url);
                            if (!showSplitPreview) onToggleSplitPreview();
                          }}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px]"
                        >
                          Split Right
                        </button>
                        <button
                          type="button"
                          onClick={() => onCopyText(item.url)}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                          title="Copy localhost URL"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. LOCAL RUNTIME AGENT PAIRING PANEL */}
          {activeTab === 'companion' && (
            <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      Pituli Local Runtime Agent v2 (127.0.0.1)
                    </h3>
                    <div className="flex items-center gap-1">
                      {(['windows', 'macos', 'linux'] as const).map((osKey) => (
                        <button
                          key={osKey}
                          type="button"
                          onClick={() => setInstallOs(osKey)}
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono ${
                            installOs === osKey
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {osKey}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Run real interactive PTY shells (<span className="font-mono">ws</span> + optional{' '}
                    <span className="font-mono">node-pty</span>) for <span className="font-mono">npm install</span>,{' '}
                    <span className="font-mono">npm run dev</span>, <span className="font-mono">python</span>,{' '}
                    <span className="font-mono">pip</span>, <span className="font-mono">git</span>,{' '}
                    <span className="font-mono">gcc</span>, <span className="font-mono">javac</span>,{' '}
                    <span className="font-mono">go</span>, <span className="font-mono">cargo</span>, and{' '}
                    <span className="font-mono">php</span> using your own computer&apos;s software at $0 cloud cost.
                  </p>
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                    <span className="flex-1 truncate text-slate-800 dark:text-slate-200">
                      {installSnippets[installOs]}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCopyText(installSnippets[installOs])}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                      title="Copy setup & launch command"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <ul className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1 list-disc list-inside">
                    <li>Strictly bound to <span className="font-mono">127.0.0.1</span> with Origin allowlist on HTTP &amp; WebSocket.</li>
                    <li>Random 48-char pairing token verified with timing-safe comparison (browser memory only).</li>
                    <li>All working directories and Git operations confined inside your chosen <span className="font-mono">--root</span> folder.</li>
                  </ul>
                </div>

                <form
                  onSubmit={(e) => void handleConnectAgent(e)}
                  className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50 dark:bg-[#111827]"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Local Port</label>
                      <input
                        value={agentPort}
                        onChange={(e) => setAgentPort(e.target.value)}
                        disabled={agentConnecting}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-1">Session Pairing Token</label>
                      <input
                        type="password"
                        value={agentToken}
                        onChange={(e) => setAgentToken(e.target.value)}
                        disabled={agentConnecting}
                        placeholder="Paste 48-char token printed by pituli-agent.mjs..."
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                  </div>

                  {agentError && (
                    <div className="p-2.5 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 flex items-start gap-2 text-[11px]">
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>{agentError}</span>
                    </div>
                  )}

                  {agentConfig && (
                    <div className="p-2.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 space-y-1 text-[11px]">
                      <div className="font-medium flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          127.0.0.1:{agentConfig.port} ({agentConfig.platform || 'local'} {agentConfig.nodeVersion || ''})
                        </span>
                        <span className="font-mono text-[10px]">
                          {agentConfig.wsEnabled ? (agentConfig.ptyEnabled ? 'WS + node-pty' : 'WS Shell') : 'HTTP Stream'}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] truncate opacity-85">
                        Root: {agentConfig.workspaceRoot}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 truncate">
                      {agentConfig ? 'Token held in RAM only' : 'Optional — Browser Shell works without pairing'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {agentConfig && (
                        <button
                          type="button"
                          onClick={handleDisconnectAgent}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                        >
                          <Unplug className="w-3.5 h-3.5" />
                          Disconnect
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={agentConnecting}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium whitespace-nowrap"
                      >
                        {agentConnecting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {agentConnecting ? 'Connecting...' : agentConfig ? 'Reconnect' : 'Pair & Open PTY'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 7. LANGUAGE RUNTIME DETECTOR */}
          {activeTab === 'matrix' && (
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {agentConfig ? 'Live Local Runtime Detection' : 'Browser & Optional Native Runtimes'}
                  </span>
                  {agentConfig ? (
                    <button
                      type="button"
                      onClick={() => void refreshRuntimes()}
                      disabled={runtimesLoading}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px]"
                    >
                      <RefreshCw className={`w-3 h-3 ${runtimesLoading ? 'animate-spin' : ''}`} />
                      Re-scan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTabChange('companion')}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Pair Local Agent to detect installed compilers
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500 mr-1">Install hints:</span>
                  {(['windows', 'macos', 'linux'] as const).map((osKey) => (
                    <button
                      key={osKey}
                      type="button"
                      onClick={() => setInstallOs(osKey)}
                      className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono ${
                        installOs === osKey
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {osKey}
                    </button>
                  ))}
                </div>
              </div>

              {runtimesError && (
                <div className="p-2 rounded border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px]">
                  {runtimesError}
                </div>
              )}

              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-1.5 px-2.5 font-medium">Runtime</th>
                    <th className="py-1.5 px-2.5 font-medium">Local Machine Status</th>
                    <th className="py-1.5 px-2.5 font-medium">Browser Fallback</th>
                    <th className="py-1.5 px-2.5 font-medium">Install Command ({installOs})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {activeRuntimes.map((rt) => (
                    <tr key={rt.id}>
                      <td className="py-2 px-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {rt.name}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-[11px]">
                        {!agentConfig ? (
                          <span className="text-slate-400">Not scanned (Agent offline)</span>
                        ) : rt.installed ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Installed · {rt.version}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">Not found in PATH</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 dark:text-slate-400">
                        {rt.browserAlternative}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate max-w-[240px] text-slate-700 dark:text-slate-300">
                            {rt.installHint[installOs]}
                          </span>
                          <button
                            type="button"
                            onClick={() => onCopyText(rt.installHint[installOs])}
                            title="Copy install command"
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Architecture note: Pituli runs HTML/CSS/JS/React and Python (Pyodide MPL-2.0 WASM) directly in your static browser with zero commercial runtime licensing fees (avoiding proprietary WebContainers restrictions &amp; COOP/COEP popup conflicts), and pairs with the open-source Pituli Local Runtime Agent for full native OS toolchains.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
