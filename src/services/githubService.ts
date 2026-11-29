import type { GitHubRepoSummary, GitHubUser } from '../types/ide';

const VALID_GH_SEGMENT = /^[a-zA-Z0-9._-]+$/;
const TEXT_EXT =
  /\.(html|htm|css|scss|less|js|jsx|ts|tsx|mjs|cjs|py|json|md|txt|java|c|cc|cpp|cxx|h|hpp|php|sql|yml|yaml|toml|xml|svg|sh|bash|zsh|go|rs|gradle|ini|cfg|conf|gitignore|env\.example)$/i;
const SPECIAL_NAMES =
  /^(dockerfile|makefile|procfile|gemfile|rakefile|cmakelists\.txt|go\.mod|go\.sum|cargo\.toml|composer\.json|pom\.xml|requirements\.txt|pyproject\.toml|package\.json)$/i;

export async function fetchGitHubConfig(): Promise<{ oauthConfigured: boolean; callbackUrl: string }> {
  try {
    const res = await fetch('/api/github/config', { credentials: 'include' });
    if (!res.ok) {
      return { oauthConfigured: false, callbackUrl: `${window.location.origin}/auth/github/callback` };
    }
    return await res.json();
  } catch {
    return { oauthConfigured: false, callbackUrl: `${window.location.origin}/auth/github/callback` };
  }
}

export async function fetchGitHubStatus(): Promise<{ connected: boolean; user: GitHubUser | null }> {
  try {
    const res = await fetch('/api/github/status', { credentials: 'include' });
    if (!res.ok) return { connected: false, user: null };
    return await res.json();
  } catch {
    return { connected: false, user: null };
  }
}

export async function getGitHubAuthUrl(): Promise<{ url: string; redirectUri: string }> {
  const res = await fetch('/api/github/auth/url', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'GitHub OAuth is not configured.');
  }
  return data;
}

export async function disconnectGitHub(): Promise<void> {
  await fetch('/api/github/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-Requested-With': 'Pituli' },
  });
}

export async function fetchGitHubRepos(): Promise<GitHubRepoSummary[]> {
  const res = await fetch('/api/github/repos', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to fetch repositories.');
  return data.repos || [];
}

/**
 * Static-first direct browser import for public GitHub repositories via api.github.com.
 * Requires zero backend server and zero OAuth credentials.
 */
async function importPublicRepoDirectly(
  owner: string,
  repo: string,
  branch?: string
): Promise<{
  fullName: string;
  description: string;
  branch: string;
  files: Array<{ path: string; content: string; sha: string }>;
  truncated: boolean;
}> {
  if (!VALID_GH_SEGMENT.test(owner) || !VALID_GH_SEGMENT.test(repo)) {
    throw new Error('Provide a valid GitHub owner and repository name.');
  }

  const headers = { Accept: 'application/vnd.github+json' };
  const repoRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { headers }
  );
  if (!repoRes.ok) {
    throw new Error(
      repoRes.status === 404
        ? 'Repository not found (private repositories require optional GitHub OAuth).'
        : `GitHub API returned ${repoRes.status}.`
    );
  }
  const repoMeta = (await repoRes.json()) as {
    default_branch: string;
    description: string | null;
    full_name: string;
  };
  const targetBranch = branch || repoMeta.default_branch || 'main';

  const treeRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
    { headers }
  );
  if (!treeRes.ok) {
    throw new Error('Unable to read repository file tree from GitHub.');
  }
  const treeData = (await treeRes.json()) as {
    tree: Array<{ path: string; type: string; size?: number; sha: string }>;
  };

  const blobs = (treeData.tree || [])
    .filter((item) => {
      if (item.type !== 'blob' || (item.size ?? 0) > 150000) return false;
      const base = item.path.split('/').pop() || item.path;
      return TEXT_EXT.test(item.path) || SPECIAL_NAMES.test(base);
    })
    .slice(0, 60);

  const files: Array<{ path: string; content: string; sha: string }> = [];
  for (const blob of blobs) {
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(targetBranch)}/${blob.path
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const fileRes = await fetch(rawUrl);
    if (!fileRes.ok) continue;
    const content = await fileRes.text();
    files.push({ path: blob.path, content, sha: blob.sha });
  }

  return {
    fullName: repoMeta.full_name,
    description: repoMeta.description || '',
    branch: targetBranch,
    files,
    truncated: (treeData.tree || []).length > blobs.length,
  };
}

export async function importGitHubRepository(
  owner: string,
  repo: string,
  branch?: string
): Promise<{
  fullName: string;
  description: string;
  branch: string;
  files: Array<{ path: string; content: string; sha: string }>;
  truncated: boolean;
}> {
  try {
    const res = await fetch('/api/github/import', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'Pituli',
      },
      body: JSON.stringify({ owner, repo, branch }),
    });
    if (res.ok) {
      return await res.json();
    }
    // If backend returned 404/502 (e.g. static-only hosting), fall back to direct public GitHub API
    if (res.status === 404 || res.status >= 500) {
      return await importPublicRepoDirectly(owner, repo, branch);
    }
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || 'Repository import failed.');
  } catch (err) {
    if (err instanceof TypeError) {
      return await importPublicRepoDirectly(owner, repo, branch);
    }
    throw err;
  }
}

export async function commitFileToGitHub(params: {
  owner: string;
  repo: string;
  branch: string;
  filePath: string;
  content: string;
  message: string;
}): Promise<{ ok: boolean; commitSha: string; commitUrl: string }> {
  const res = await fetch('/api/github/commit', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Pituli',
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to commit file to GitHub.');
  return data;
}
