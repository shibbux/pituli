import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  LogOut,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type { GitHubRepoSummary, GitHubUser, ProjectFile, ProjectRecord } from '../../types/ide';
import {
  commitFileToGitHub,
  disconnectGitHub,
  fetchGitHubConfig,
  fetchGitHubRepos,
  fetchGitHubStatus,
  getGitHubAuthUrl,
  importGitHubRepository,
} from '../../services/githubService';
import { createSafeId, detectLanguageFromPath, getFileNameFromPath } from '../../utils/language';

interface GitHubModalProps {
  open: boolean;
  onClose: () => void;
  activeProject: ProjectRecord | null;
  activeFile: ProjectFile | null;
  onImportProject: (project: ProjectRecord) => Promise<void>;
  onNotify: (title: string, variant?: 'info' | 'success' | 'error' | 'warning', desc?: string) => void;
}

export function GitHubModal({
  open,
  onClose,
  activeProject,
  activeFile,
  onImportProject,
  onNotify,
}: GitHubModalProps) {
  const [tab, setTab] = useState<'import' | 'account' | 'commit'>('import');
  const [repoInput, setRepoInput] = useState('');
  const [branchInput, setBranchInput] = useState('');
  const [busy, setBusy] = useState(false);

  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [commitMessage, setCommitMessage] = useState('');
  const [commitOwner, setCommitOwner] = useState('');
  const [commitRepo, setCommitRepo] = useState('');
  const [commitBranch, setCommitBranch] = useState('main');
  const [lastCommitUrl, setLastCommitUrl] = useState('');

  const refreshStatus = async () => {
    const [cfg, status] = await Promise.all([fetchGitHubConfig(), fetchGitHubStatus()]);
    setOauthConfigured(cfg.oauthConfigured);
    setCallbackUrl(cfg.callbackUrl);
    setGhUser(status.connected ? status.user : null);
    if (status.connected) {
      try {
        const list = await fetchGitHubRepos();
        setRepos(list);
      } catch {
        setRepos([]);
      }
    } else {
      setRepos([]);
    }
  };

  useEffect(() => {
    if (!open) return;
    void refreshStatus();
    if (activeProject?.githubRepo) {
      setCommitOwner(activeProject.githubRepo.owner);
      setCommitRepo(activeProject.githubRepo.repo);
      setCommitBranch(activeProject.githubRepo.branch);
    }
    if (activeFile) {
      setCommitMessage(`Update ${activeFile.path} via Pituli`);
    }
  }, [open, activeProject, activeFile]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
        return;
      }
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS') {
        onNotify('GitHub connected', 'success', 'Your repositories are ready to browse and commit.');
        void refreshStatus();
      } else if (event.data?.type === 'GITHUB_OAUTH_ERROR') {
        onNotify('GitHub authorization failed', 'error', String(event.data.message || ''));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onNotify]);

  if (!open) return null;

  const parseRepoSlug = (raw: string): { owner: string; repo: string } | null => {
    const cleaned = raw
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = cleaned.split('/');
    if (parts.length < 2 || !parts[0] || !parts[1]) return null;
    return { owner: parts[0], repo: parts[1] };
  };

  const handleImport = async (owner: string, repo: string, branch?: string) => {
    setBusy(true);
    try {
      const data = await importGitHubRepository(owner, repo, branch);
      const now = Date.now();
      const files: ProjectFile[] = data.files.map((f) => ({
        id: createSafeId('ghfile'),
        path: f.path,
        name: getFileNameFromPath(f.path),
        language: detectLanguageFromPath(f.path),
        content: f.content,
        updatedAt: now,
      }));

      const project: ProjectRecord = {
        id: createSafeId('bproj'),
        name: repo,
        description: data.description || `Imported from GitHub (${data.fullName}@${data.branch})`,
        mode: 'browser',
        template: 'github',
        files,
        createdAt: now,
        updatedAt: now,
        githubRepo: { owner, repo, branch: data.branch },
      };

      await onImportProject(project);
      onNotify(
        `Imported ${data.fullName}`,
        'success',
        `${files.length} source files loaded into your Browser Workspace.${data.truncated ? ' (Large repos are capped at 35 text files.)' : ''}`
      );
      onClose();
    } catch (err) {
      onNotify('GitHub import failed', 'error', err instanceof Error ? err.message : 'Unable to import repository');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectOAuth = async () => {
    try {
      const { url } = await getGitHubAuthUrl();
      const popup = window.open(url, 'pituli_github_oauth', 'width=620,height=720');
      if (!popup) {
        onNotify('Popup blocked', 'warning', 'Allow popups for this site to sign in with GitHub.');
      }
    } catch (err) {
      onNotify('GitHub OAuth not configured', 'info', err instanceof Error ? err.message : '');
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile) return;
    setBusy(true);
    setLastCommitUrl('');
    try {
      const res = await commitFileToGitHub({
        owner: commitOwner.trim(),
        repo: commitRepo.trim(),
        branch: commitBranch.trim() || 'main',
        filePath: activeFile.path,
        content: activeFile.content,
        message: commitMessage.trim(),
      });
      setLastCommitUrl(res.commitUrl);
      onNotify('Committed and pushed to GitHub', 'success', `Commit ${res.commitSha.slice(0, 7)} created.`);
    } catch (err) {
      onNotify('Commit failed', 'error', err instanceof Error ? err.message : 'Unable to push commit');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GitBranch className="w-5 h-5 text-blue-500" />
            <h2 className="text-base font-semibold">GitHub Integration</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub modal"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs">
          {[
            { id: 'import', label: 'Import Repository' },
            { id: 'account', label: ghUser ? `Account (@${ghUser.login})` : 'Connect Account' },
            { id: 'commit', label: 'Commit & Push' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-5 max-h-[65vh] overflow-y-auto space-y-4 text-sm">
          {tab === 'import' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Import any public GitHub repository immediately without signing in—or connect your GitHub account to browse private repositories.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = parseRepoSlug(repoInput);
                  if (!parsed) {
                    onNotify('Invalid repository', 'warning', 'Use format owner/repo or a full github.com URL.');
                    return;
                  }
                  void handleImport(parsed.owner, parsed.repo, branchInput.trim() || undefined);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Repository URL or owner/repo
                  </label>
                  <input
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="e.g. vitejs/vite or https://github.com/owner/repo"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Branch (optional — defaults to repository default branch)
                  </label>
                  <input
                    value={branchInput}
                    onChange={(e) => setBranchInput(e.target.value)}
                    placeholder="main"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !repoInput.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Import into Workspace
                </button>
              </form>

              {ghUser && repos.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Your GitHub Repositories
                    </h3>
                    <button
                      type="button"
                      onClick={() => void refreshStatus()}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-48 overflow-y-auto">
                    {repos.map((r) => (
                      <div key={r.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-mono font-medium truncate">{r.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {r.private ? 'Private' : 'Public'} · {r.language} · {r.defaultBranch}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleImport(r.owner, r.name, r.defaultBranch)}
                          className="px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-medium shrink-0"
                        >
                          Import
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'account' && (
            <div className="space-y-4 text-xs">
              {ghUser ? (
                <div className="p-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {ghUser.avatarUrl && (
                      <img
                        src={ghUser.avatarUrl}
                        alt={ghUser.login}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full border border-slate-700"
                      />
                    )}
                    <div>
                      <p className="font-semibold text-sm">{ghUser.name}</p>
                      <p className="text-slate-500 font-mono">@{ghUser.login} · Session cookie HttpOnly</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await disconnectGitHub();
                      setGhUser(null);
                      setRepos([]);
                      onNotify('Disconnected from GitHub', 'info');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    GitHub OAuth is completely optional. Importing public repositories works immediately without credentials. Connect OAuth only if you want private repository access and commit/push support.
                  </p>
                  <button
                    type="button"
                    disabled={!oauthConfigured}
                    onClick={() => void handleConnectOAuth()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <GitBranch className="w-4 h-4" />
                    {oauthConfigured ? 'Connect GitHub Account' : 'GitHub OAuth Not Configured (Optional)'}
                  </button>

                  {!oauthConfigured && (
                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        Optional OAuth Setup (Disabled by Default)
                      </p>
                      <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                        Everything else in Pituli—including public repo import—runs without this. To enable private repos and push commits later, register a GitHub OAuth App at <span className="font-mono">github.com/settings/developers</span> using this callback URL and add <span className="font-mono">GITHUB_CLIENT_ID</span> &amp; <span className="font-mono">GITHUB_CLIENT_SECRET</span>:
                      </p>
                      <code className="block p-2 rounded bg-slate-200/70 dark:bg-slate-900 font-mono text-[11px] break-all">
                        {callbackUrl}
                      </code>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'commit' && (
            <div className="space-y-4 text-xs">
              {!ghUser ? (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <p className="font-medium">GitHub OAuth required to push commits</p>
                  <p className="text-slate-500">
                    Connect your GitHub account under the Account tab to commit and push changes directly to your repositories.
                  </p>
                </div>
              ) : !activeFile ? (
                <p className="text-slate-500">Open a file in the IDE editor to commit and push it.</p>
              ) : (
                <form onSubmit={(e) => void handleCommit(e)} className="space-y-3">
                  <p className="text-slate-500">
                    Active file: <span className="font-mono text-slate-900 dark:text-slate-100">{activeFile.path}</span>
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block mb-1 text-slate-500">Owner</label>
                      <input
                        required
                        value={commitOwner}
                        onChange={(e) => setCommitOwner(e.target.value)}
                        placeholder="username"
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 text-slate-500">Repository</label>
                      <input
                        required
                        value={commitRepo}
                        onChange={(e) => setCommitRepo(e.target.value)}
                        placeholder="my-repo"
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 text-slate-500">Branch</label>
                      <input
                        required
                        value={commitBranch}
                        onChange={(e) => setCommitBranch(e.target.value)}
                        placeholder="main"
                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block mb-1 text-slate-500">Commit Message</label>
                    <input
                      required
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      className="w-full px-2.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitCommitHorizontal className="w-3.5 h-3.5" />}
                    Commit & Push File
                  </button>

                  {lastCommitUrl && (
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 pt-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <a
                        href={lastCommitUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline"
                      >
                        View commit on GitHub <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
