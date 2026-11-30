import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Download,
  ExternalLink,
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
import type { EnvironmentState } from '../../services/environmentManager';
import { LANGUAGE_RUNTIME_REGISTRY } from '../../services/runtimeRegistry';
import { createSafeId } from '../../utils/language';
import { XTermTerminal, type TerminalSessionKind } from './XTermTerminal';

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
  kind: TerminalSessionKind;
  isPrimary?: boolean;
}

export interface ApprovedTerminalCommand {
  id: number;
  command: string;
  targetKind?: TerminalSessionKind;
}

interface TerminalPanelProps {
  projectId: string;
  projectName: string;
  workspaceMode: WorkspaceMode;
  theme: 'dark' | 'light';
  files: ProjectFile[];
  logs: TerminalLogEntry[];
  problems: ProblemItem[];
  detectedPorts: DetectedPort[];
  activePreviewUrl: string | null;
  previewError: string | null;
  showSplitPreview: boolean;
  agentConfig: LocalAgentConfig | null;
  envState: EnvironmentState;
  approvedCommand: ApprovedTerminalCommand | null;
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
  onDismissPreviewError: () => void;
  onAgentConfigChange: (cfg: LocalAgentConfig | null) => void;
  onInstallDependencies: () => void;
  onRunScriptCommand: (command: string) => void;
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

export function TerminalPanel({
  projectId,
  projectName,
  workspaceMode,
  theme,
  files,
  logs,
  problems,
  detectedPorts,
  activePreviewUrl,
  previewError,
  showSplitPreview,
  agentConfig,
  envState,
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
  onDismissPreviewError,
  onAgentConfigChange,
  onInstallDependencies,
  onRunScriptCommand,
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
  const [sessions, setSessions] = useState<TerminalSession[]>(() => {
    if (envState.supported) {
      return [
        { id: 'term_container', label: 'node-sh', kind: 'container', isPrimary: true },
        { id: 'term_browser', label: 'python-sh', kind: 'browser' },
      ];
    }
    return [{ id: 'term_browser', label: 'browser-sh', kind: 'browser', isPrimary: true }];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(() =>
    envState.supported ? 'term_container' : 'term_browser'
  );
  const [clearNonces, setClearNonces] = useState<Record<string, number>>({});
  const [restartNonces, setRestartNonces] = useState<Record<string, number>>({});
  const [stopNonces, setStopNonces] = useState<Record<string, number>>({});
  const [busySessions, setBusySessions] = useState<Record<string, boolean>>({});

  // Optional 127.0.0.1 Pituli Local Runtime Agent pairing form (token strictly in memory)
  const [agentPort, setAgentPort] = useState('43120');
  const [agentToken, setAgentToken] = useState('');
  const [agentConnecting, setAgentConnecting] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Live Local Agent Runtime Detection state
  const [detectedRuntimes, setDetectedRuntimes] = useState<RuntimeInfo[] | null>(null);
  const [runtimesLoading, setRuntimesLoading] = useState(false);
  const [runtimesError, setRuntimesError] = useState<string | null>(null);

  const previewHtml = useMemo(
    () => buildSandboxedPreviewHtml(files),
    [files, previewNonce, localRefresh]
  );

  const containerReady = envState.status === 'ready' || envState.status === 'installing';

  // Ensure a container session exists whenever container support is enabled
  useEffect(() => {
    if (!envState.supported) return;
    setSessions((prev) => {
      if (prev.some((s) => s.kind === 'container')) return prev;
      return [{ id: 'term_container', label: 'node-sh', kind: 'container', isPrimary: true }, ...prev];
    });
  }, [envState.supported]);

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

  // Route approved commands to the appropriate terminal session kind (container, agent, or browser)
  useEffect(() => {
    if (!approvedCommand) return;
    const desiredKind: TerminalSessionKind =
      approvedCommand.targetKind ||
      (containerReady ? 'container' : agentConfig ? 'agent' : 'browser');

    const existing = sessions.find((s) => s.kind === desiredKind);
    if (existing) {
      setActiveSessionId(existing.id);
    } else if (desiredKind === 'agent' && agentConfig) {
      const nextSession: TerminalSession = {
        id: createSafeId('term'),
        label: agentConfig.wsEnabled ? 'local-pty' : 'local-agent',
        kind: 'agent',
      };
      setSessions((prev) => [...prev, nextSession]);
      setActiveSessionId(nextSession.id);
    } else if (desiredKind === 'container' && envState.supported) {
      const nextSession: TerminalSession = {
        id: createSafeId('term'),
        label: 'node-sh',
        kind: 'container',
      };
      setSessions((prev) => [nextSession, ...prev]);
      setActiveSessionId(nextSession.id);
    }
  }, [approvedCommand?.id]);

  // Bridge sandboxed preview iframe console logs into IDE Output & Problems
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

  const anyTerminalBusy =
    isRunning ||
    envState.status === 'booting' ||
    envState.status === 'mounting' ||
    envState.status === 'installing' ||
    Object.values(busySessions).some(Boolean);
  const errorCount = problems.filter((p) => p.severity === 'error').length;
  const warningCount = problems.filter((p) => p.severity === 'warning').length;

  const filteredLogs = useMemo(() => {
    if (outputChannelFilter === 'all') return logs;
    return logs.filter((l) => (l.channel || 'runtime') === outputChannelFilter);
  }, [logs, outputChannelFilter]);

  const handleBusyChange = (sessionId: string, busy: boolean) => {
    setBusySessions((prev) => ({ ...prev, [sessionId]: busy }));
  };

  const handleAddSession = (kind: TerminalSessionKind) => {
    if (kind === 'agent' && !agentConfig) {
      onTabChange('companion');
      return;
    }
    if (kind === 'container' && !envState.supported) {
      onAppendLog(
        'info',
        envState.error || 'Browser Node.js runtime requires Cross-Origin Isolation.',
        'runtime'
      );
      return;
    }
    const count = sessions.filter((s) => s.kind === kind).length + 1;
    const nextSession: TerminalSession = {
      id: createSafeId('term'),
      label:
        kind === 'container'
          ? `node-sh #${count}`
          : kind === 'agent'
            ? `${agentConfig?.wsEnabled ? 'local-pty' : 'local-agent'} #${count}`
            : `python-sh #${count}`,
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
      onAppendLog('system', `Connected Local Agent on 127.0.0.1:${cfg.port}.`, 'agent');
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

  const detectedById = useMemo(() => {
    const map = new Map<string, RuntimeInfo>();
    if (detectedRuntimes) {
      for (const r of detectedRuntimes) {
        map.set(r.id, r);
      }
    }
    return map;
  }, [detectedRuntimes]);

  const tabBtnClass = (tab: BottomPanelTab) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
      activeTab === tab
        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
    }`;

  const { profile } = envState;
  const quickScripts = Object.keys(profile.scripts).filter((k) =>
    ['dev', 'start', 'build', 'test'].includes(k)
  );
  const showInstallBanner =
    profile.hasPackageJson &&
    profile.totalDependencies > 0 &&
    !envState.hasNodeModules &&
    containerReady;
  const showEnvBar =
    profile.hasPackageJson ||
    envState.status === 'booting' ||
    envState.status === 'mounting' ||
    envState.status === 'unsupported' ||
    envState.status === 'error' ||
    Boolean(profile.pythonCompatibility?.unsupportedPackages.length);

  return (
    <section className="h-full flex flex-col bg-white dark:bg-[#0C111C] border-t border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Bottom Workbench Tab Bar */}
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
            {previewError && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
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
              {envState.supported && (
                <button
                  type="button"
                  title="New Node.js / npm shell"
                  onClick={() => handleAddSession('container')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Node</span>
                </button>
              )}
              <button
                type="button"
                title="New Python / Utility shell"
                onClick={() => handleAddSession('browser')}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Python</span>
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
                    No problems found.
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

          {/* 3. INTERACTIVE TERMINAL (Real Container jsh + Python Shell + Local Agent PTY) */}
          {activeTab === 'console' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Compact Environment & Consent Action Strip */}
              {showEnvBar && (
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {envState.status === 'booting' || envState.status === 'mounting' || envState.status === 'installing' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 shrink-0" />
                    ) : envState.status === 'ready' ? (
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {envState.statusMessage}
                    </span>
                    {profile.frameworkLabel && (
                      <span className="hidden md:inline font-mono text-slate-500">
                        · {profile.frameworkLabel}
                      </span>
                    )}
                    {profile.packageManagerNote && (
                      <span className="hidden xl:inline text-amber-600 dark:text-amber-400 truncate">
                        · {profile.packageManagerNote}
                      </span>
                    )}
                    {profile.pythonCompatibility && profile.pythonCompatibility.unsupportedPackages.length > 0 && (
                      <span className="text-amber-600 dark:text-amber-400 truncate">
                        · Native-only Python packages:{' '}
                        {profile.pythonCompatibility.unsupportedPackages.map((u) => u.name).join(', ')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {showInstallBanner && (
                      <button
                        type="button"
                        onClick={onInstallDependencies}
                        title="Requires your click — project scripts never run automatically"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        Install Dependencies ({profile.totalDependencies})
                      </button>
                    )}

                    {envState.status === 'installing' && (
                      <span className="text-blue-600 dark:text-blue-400 font-mono">
                        Running npm install...
                      </span>
                    )}

                    {envState.status === 'unsupported' && (
                      <>
                        {envState.isEmbeddedIframe ? (
                          <a
                            href={typeof window !== 'undefined' ? window.location.href : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Open Standalone Tab
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Reload to Enable Node.js
                          </button>
                        )}
                        {!agentConfig && (
                          <button
                            type="button"
                            onClick={() => onTabChange('companion')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                          >
                            <Laptop className="w-3 h-3" />
                            Local Agent
                          </button>
                        )}
                      </>
                    )}

                    {containerReady &&
                      envState.status !== 'installing' &&
                      quickScripts.map((scriptName) => (
                        <button
                          key={scriptName}
                          type="button"
                          onClick={() => onRunScriptCommand(`npm run ${scriptName}`)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap"
                        >
                          <Play className="w-2.5 h-2.5 text-emerald-500" />
                          {scriptName}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 flex overflow-hidden">
                <div className="flex-1 min-w-0 min-h-0 relative">
                  {sessions.map((session) => (
                    <XTermTerminal
                      key={session.id}
                      sessionId={session.id}
                      sessionKind={session.kind}
                      isActive={session.id === activeSessionId}
                      theme={theme}
                      projectId={projectId}
                      projectName={projectName}
                      workspaceMode={workspaceMode}
                      files={files}
                      agentConfig={agentConfig}
                      containerReady={containerReady}
                      isEmbeddedIframe={envState.isEmbeddedIframe}
                      containerStatusMessage={envState.statusMessage}
                      containerError={envState.error}
                      externalLogs={session.kind === 'browser' ? logs : undefined}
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

                {/* Right Terminal Session Rail */}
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
                            ) : s.kind === 'container' ? (
                              <Box className="w-3 h-3 text-blue-500 shrink-0" />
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
                    {containerReady
                      ? 'Node.js runtime ready'
                      : agentConfig
                        ? `Agent :${agentConfig.port}`
                        : 'Browser shell'}
                  </div>
                </aside>
              </div>
            </div>
          )}

          {/* 4. LIVE PREVIEW */}
          {activeTab === 'preview' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-[#0E1420] shrink-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectPreviewUrl(null)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                      !activePreviewUrl
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    Static Preview
                  </button>
                  {detectedPorts.map((dp) => (
                    <button
                      key={dp.port}
                      type="button"
                      onClick={() => onSelectPreviewUrl(dp.url)}
                      className={`px-2 py-0.5 rounded font-mono text-[11px] shrink-0 ${
                        activePreviewUrl === dp.url
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                      }`}
                    >
                      :{dp.port}
                    </button>
                  ))}
                  {activePreviewUrl && (
                    <div className="hidden md:flex items-center gap-1 min-w-0 px-2 py-0.5 rounded bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 max-w-sm">
                      <span className="truncate">{activePreviewUrl}</span>
                      <button
                        type="button"
                        onClick={() => onCopyText(activePreviewUrl)}
                        title="Copy preview URL"
                        className="p-0.5 hover:text-slate-900 dark:hover:text-slate-200 shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  )}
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

              {previewError && (
                <div className="px-3 py-1.5 border-b border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-mono">{previewError}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDebugWithAi(previewError)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white text-[11px]"
                    >
                      <Sparkles className="w-3 h-3" />
                      Fix with AI
                    </button>
                    <button
                      type="button"
                      onClick={onDismissPreviewError}
                      className="p-0.5 rounded hover:bg-rose-500/20"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 bg-slate-200/70 dark:bg-[#070A10] flex justify-center overflow-auto">
                {activePreviewUrl ? (
                  <iframe
                    key={`url-${activePreviewUrl}-${localRefresh}`}
                    title={`Live Preview ${activePreviewUrl}`}
                    src={activePreviewUrl}
                    allow="cross-origin-isolated"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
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

          {/* 5. PORTS PANEL */}
          {activeTab === 'ports' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                    Active Server Ports
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dev servers started in the browser runtime or Local Agent appear here automatically.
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
                    Attach
                  </button>
                </form>
              </div>

              {detectedPorts.length === 0 ? (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400">
                  No active dev server ports detected yet. Run <code className="font-mono">npm run dev</code> in the terminal to start a server.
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
                          title="Copy server URL"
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

          {/* 6. LOCAL AGENT PAIRING PANEL */}
          {activeTab === 'companion' && (
            <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      Local Agent (Optional Native Fallback)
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
                    Node.js, npm, Vite, and Python run directly in your browser. Pair the optional Local Agent only when you need native OS compilers (Java, C/C++, PHP, Go, Rust) or local Git/Docker CLI access.
                  </p>
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                    <span className="flex-1 truncate text-slate-800 dark:text-slate-200">
                      {installSnippets[installOs]}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCopyText(installSnippets[installOs])}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
                      title="Copy command"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handleConnectAgent(e)}
                  className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50 dark:bg-[#111827]"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Port</label>
                      <input
                        value={agentPort}
                        onChange={(e) => setAgentPort(e.target.value)}
                        disabled={agentConnecting}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-1">Pairing Token</label>
                      <input
                        type="password"
                        value={agentToken}
                        onChange={(e) => setAgentToken(e.target.value)}
                        disabled={agentConnecting}
                        placeholder="Paste token from terminal..."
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
                      <div className="font-medium flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Connected on 127.0.0.1:{agentConfig.port}</span>
                      </div>
                      <div className="font-mono text-[10px] truncate opacity-85">
                        {agentConfig.workspaceRoot}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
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
                      {agentConnecting ? 'Connecting...' : agentConfig ? 'Reconnect' : 'Connect'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 7. MODULAR LANGUAGE RUNTIME REGISTRY */}
          {activeTab === 'matrix' && (
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Language Runtimes
                  </span>
                  {agentConfig ? (
                    <button
                      type="button"
                      onClick={() => void refreshRuntimes()}
                      disabled={runtimesLoading}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px]"
                    >
                      <RefreshCw className={`w-3 h-3 ${runtimesLoading ? 'animate-spin' : ''}`} />
                      Re-scan Local Agent
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onTabChange('companion')}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Pair Local Agent for native compilers
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500 mr-1">Local install:</span>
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
                    <th className="py-1.5 px-2.5 font-medium">Browser Status</th>
                    <th className="py-1.5 px-2.5 font-medium">Capabilities & Limitations</th>
                    <th className="py-1.5 px-2.5 font-medium">Local Agent ({installOs})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {LANGUAGE_RUNTIME_REGISTRY.map((adapter) => {
                    const localDet = detectedById.get(adapter.id === 'c-cpp' ? 'gcc' : adapter.id);
                    const isNode = adapter.id === 'node';
                    return (
                      <tr key={adapter.id}>
                        <td className="py-2 px-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap align-top">
                          {adapter.name}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px] whitespace-nowrap align-top">
                          {adapter.browserExecutable ? (
                            isNode && !envState.supported ? (
                              <span className="text-amber-600 dark:text-amber-400">
                                Needs isolation headers
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Active in browser
                              </span>
                            )
                          ) : (
                            <span className="text-slate-500">Local Agent required</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 dark:text-slate-400 align-top space-y-0.5">
                          <div>{adapter.summary}</div>
                          <div className="text-[11px] text-amber-600/90 dark:text-amber-400/90">
                            {adapter.limitations[0]}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px] align-top">
                          {agentConfig && localDet ? (
                            localDet.installed ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Installed · {localDet.version}
                              </span>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400">Not found</span>
                            )
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="truncate max-w-[200px] text-slate-700 dark:text-slate-300">
                                {adapter.installHint[installOs]}
                              </span>
                              <button
                                type="button"
                                onClick={() => onCopyText(adapter.installHint[installOs])}
                                title="Copy install command"
                                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
