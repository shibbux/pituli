import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileCode2,
  GitBranch,
  GitCommit,
  Laptop,
  Loader2,
  RefreshCw,
  Save,
  UploadCloud,
} from 'lucide-react';
import type { LocalGitStatus, ProjectFile } from '../../types/ide';
import {
  commitLocalGit,
  fetchLocalGitDiff,
  fetchLocalGitStatus,
  type LocalAgentConfig,
} from '../../services/terminalEngine';

interface SourceControlPanelProps {
  files: ProjectFile[];
  agentConfig: LocalAgentConfig | null;
  onSelectFile: (filePath: string) => void;
  onSaveAllDirty: () => Promise<void>;
  onOpenLocalAgentSetup: () => void;
  onOpenGitHubModal: () => void;
  onNotify: (title: string, type?: 'info' | 'success' | 'warning' | 'error', description?: string) => void;
}

export function SourceControlPanel({
  files,
  agentConfig,
  onSelectFile,
  onSaveAllDirty,
  onOpenLocalAgentSetup,
  onOpenGitHubModal,
  onNotify,
}: SourceControlPanelProps) {
  const dirtyFiles = files.filter((f) => f.dirty);

  const [gitStatus, setGitStatus] = useState<LocalGitStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [gitError, setGitError] = useState<string | null>(null);
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);
  const [diffText, setDiffText] = useState<string>('');
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [committing, setCommitting] = useState(false);

  const refreshLocalGit = useCallback(async () => {
    if (!agentConfig) {
      setGitStatus(null);
      return;
    }
    setLoadingStatus(true);
    setGitError(null);
    try {
      const status = await fetchLocalGitStatus(agentConfig);
      setGitStatus(status);
    } catch (err) {
      setGitError(err instanceof Error ? err.message : 'Unable to query local Git repository.');
    } finally {
      setLoadingStatus(false);
    }
  }, [agentConfig]);

  useEffect(() => {
    void refreshLocalGit();
  }, [refreshLocalGit]);

  const handleInspectDiff = async (relPath: string) => {
    if (!agentConfig) return;
    if (selectedDiffPath === relPath) {
      setSelectedDiffPath(null);
      setDiffText('');
      return;
    }
    setSelectedDiffPath(relPath);
    setLoadingDiff(true);
    try {
      const diff = await fetchLocalGitDiff(agentConfig, relPath);
      setDiffText(diff || '(No unstaged diff — file may be untracked or already staged)');
    } catch (err) {
      setDiffText(err instanceof Error ? err.message : 'Failed to load diff.');
    } finally {
      setLoadingDiff(false);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentConfig || !commitMessage.trim()) return;
    setCommitting(true);
    setGitError(null);
    try {
      const output = await commitLocalGit(agentConfig, commitMessage.trim(), true);
      setCommitMessage('');
      setSelectedDiffPath(null);
      setDiffText('');
      onNotify('Local Git commit created', 'success', output.split('\n')[0]);
      await refreshLocalGit();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Git commit failed.';
      setGitError(msg);
      onNotify('Git commit failed', 'error', msg);
    } finally {
      setCommitting(false);
    }
  };

  return (
    <aside className="h-full flex flex-col bg-slate-100/70 dark:bg-[#0E1420] border-r border-slate-200 dark:border-slate-800 select-none overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <GitBranch className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            Source Control
          </h2>
        </div>
        {agentConfig && (
          <button
            type="button"
            title="Refresh Git status"
            onClick={() => void refreshLocalGit()}
            disabled={loadingStatus}
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800/80">
        {/* Unsaved Workspace Buffers */}
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Unsaved Buffers ({dirtyFiles.length})
            </span>
            {dirtyFiles.length > 0 && (
              <button
                type="button"
                onClick={() => void onSaveAllDirty()}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-500 text-white"
              >
                <Save className="w-3 h-3" />
                Save All
              </button>
            )}
          </div>

          {dirtyFiles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">All open workspace files are saved.</p>
          ) : (
            <div className="space-y-0.5">
              {dirtyFiles.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => onSelectFile(f.path)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-xs hover:bg-slate-200/70 dark:hover:bg-slate-800/70"
                >
                  <span className="flex items-center gap-1.5 min-w-0 font-mono text-slate-800 dark:text-slate-200">
                    <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{f.path}</span>
                  </span>
                  <span className="text-[10px] font-mono font-bold text-amber-500 shrink-0">M</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Local Git Repository (via Local Runtime Agent) */}
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Local Git (Agent)
            </span>
            {gitStatus?.isRepo && (
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate max-w-[110px]">
                {gitStatus.branch}
              </span>
            )}
          </div>

          {!agentConfig ? (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Pair the optional <span className="font-mono">Pituli Local Agent</span> on{' '}
                <span className="font-mono">127.0.0.1</span> to view real local{' '}
                <span className="font-mono">git status</span>, inspect diffs, and create commits.
              </p>
              <button
                type="button"
                onClick={onOpenLocalAgentSetup}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <Laptop className="w-3.5 h-3.5" />
                Connect Local Agent
              </button>
            </div>
          ) : loadingStatus && !gitStatus ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Checking local Git repository...
            </div>
          ) : gitError ? (
            <div className="p-2 rounded border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-[11px] flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{gitError}</span>
            </div>
          ) : !gitStatus?.isRepo ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              The authorized Local Agent folder is not a Git repository yet. Run{' '}
              <span className="font-mono">git init</span> in a Local Agent terminal session.
            </p>
          ) : (
            <>
              <form onSubmit={(e) => void handleCommit(e)} className="space-y-2">
                <input
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="Commit message (stages all changes)"
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={committing || !commitMessage.trim() || gitStatus.changes.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white"
                >
                  {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCommit className="w-3.5 h-3.5" />}
                  {committing ? 'Committing...' : `Commit All (${gitStatus.changes.length})`}
                </button>
              </form>

              {gitStatus.changes.length === 0 ? (
                <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  Working tree clean
                </div>
              ) : (
                <div className="space-y-1">
                  {gitStatus.changes.map((chg) => (
                    <div key={`${chg.status}:${chg.path}`} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => void handleInspectDiff(chg.path)}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-xs hover:bg-slate-200/70 dark:hover:bg-slate-800/70"
                      >
                        <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                          {chg.path}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold shrink-0 ${
                            chg.status.includes('?')
                              ? 'text-emerald-500'
                              : chg.status.includes('D')
                                ? 'text-rose-500'
                                : 'text-amber-500'
                          }`}
                        >
                          {chg.status}
                        </span>
                      </button>

                      {selectedDiffPath === chg.path && (
                        <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-200 p-2 font-mono text-[10px] max-h-40 overflow-auto whitespace-pre">
                          {loadingDiff ? 'Loading git diff...' : diffText}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* GitHub Remote Integration */}
        <div className="p-3 space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            GitHub Remote
          </span>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Import public repositories with zero config, or connect optional GitHub OAuth to commit &amp; push files directly.
          </p>
          <button
            type="button"
            onClick={onOpenGitHubModal}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            GitHub Import / Push
          </button>
        </div>
      </div>
    </aside>
  );
}
