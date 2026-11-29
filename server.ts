import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// In-memory rate limiter (per IP, sliding 15-minute window)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 80;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = rateBuckets.get(ip);
  if (!existing || now > existing.resetAt) {
    const next = { count: 1, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(ip, next);
    return { allowed: true, remaining: RATE_MAX_REQUESTS - 1, resetAt: next.resetAt };
  }
  if (existing.count >= RATE_MAX_REQUESTS) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }
  existing.count += 1;
  return { allowed: true, remaining: RATE_MAX_REQUESTS - existing.count, resetAt: existing.resetAt };
}

// In-memory GitHub OAuth session store (never exposes token to browser JS or localStorage)
interface GitHubSession {
  accessToken: string;
  login: string;
  name: string;
  avatarUrl: string;
  createdAt: number;
}
const githubSessions = new Map<string, GitHubSession>();
const oauthStates = new Map<string, number>();

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  partitioned: true,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const VALID_GH_SEGMENT = /^[a-zA-Z0-9._-]+$/;

function getAppUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isOriginAllowedForMutation(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'Pituli' || requestedWith === 'DevSpaceAI') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || '';
  try {
    const parsed = new URL(origin);
    return parsed.host === host || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Cross-Origin Isolation headers required for in-browser Node.js runtime (SharedArrayBuffer).
  // Skip OAuth popup callback so window.opener.postMessage remains functional.
  app.use((req: Request, res: Response, next) => {
    if (!req.path.startsWith('/auth/github/callback')) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      mode: IS_PROD ? 'production' : 'development',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    });
  });

  // =========================================================================
  // Gemini AI Coding Assistant API (Server-Side Proxy)
  // =========================================================================
  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = checkRateLimit(ip);
    res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Rate limit reached. Please wait a few minutes before sending another AI request.',
        resetAt: rate.resetAt,
      });
      return;
    }

    const body = req.body as {
      prompt?: string;
      action?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      context?: {
        includeContext?: boolean;
        activeFile?: { path: string; language: string; content: string } | null;
        projectFiles?: Array<{ path: string; language: string; snippet?: string }>;
      };
      requestDiff?: boolean;
    };

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 25000) {
      res.status(400).json({ error: 'Prompt must be between 1 and 25,000 characters.' });
      return;
    }

    const action = typeof body.action === 'string' ? body.action.slice(0, 40) : 'chat';
    const includeContext = Boolean(body.context?.includeContext);
    const requestDiff = Boolean(body.requestDiff);

    const activeFile = includeContext ? body.context?.activeFile : null;
    const projectFiles = includeContext && Array.isArray(body.context?.projectFiles)
      ? body.context!.projectFiles.slice(0, 40)
      : [];

    const structuredMode = Boolean((requestDiff && activeFile) || action === 'debug');

    const systemInstruction = [
      'You are Pituli AI (built by Shibbux), an expert senior software engineer integrated inside the Pituli online IDE.',
      'Be concise, accurate, and directly useful for developers.',
      'Never fabricate execution results or pretend tests ran.',
      'Never claim you executed a shell command — you may only suggest terminal commands for explicit developer approval.',
      structuredMode
        ? 'Return structured JSON with: "explanation" (clear markdown explanation of the root cause or change), "summary" (short 1-line summary), "proposedCode" (complete updated content of the active file ready for diff review, or empty string if no file edit is needed), and "suggestedCommands" (an optional array of up to 3 safe, concrete terminal commands with a brief "reason" that the developer can review and explicitly approve to run, or an empty array if none apply).'
        : 'Respond with clear, well-structured Markdown including fenced code blocks with language identifiers whenever showing code. If you are proposing a complete replacement for the active file, also note which file it applies to.',
    ].join(' ');

    const contextBlocks: string[] = [];
    if (includeContext && projectFiles.length > 0) {
      contextBlocks.push(
        `Project file tree:\n${projectFiles.map((f) => `- ${f.path} (${f.language})`).join('\n')}`
      );
    }
    if (includeContext && activeFile && typeof activeFile.content === 'string') {
      const trimmedContent = activeFile.content.slice(0, 60000);
      contextBlocks.push(
        `Currently open file: ${activeFile.path} (${activeFile.language})\n\`\`\`${activeFile.language}\n${trimmedContent}\n\`\`\``
      );
    }

    const historyText = Array.isArray(body.history)
      ? body.history
          .slice(-8)
          .map((m) => `${m.role === 'user' ? 'Developer' : 'Pituli AI'}: ${String(m.content || '').slice(0, 4000)}`)
          .join('\n\n')
      : '';

    const fullPrompt = [
      contextBlocks.length > 0 ? `=== AUTHORIZED WORKSPACE CONTEXT ===\n${contextBlocks.join('\n\n')}` : '',
      historyText ? `=== RECENT CONVERSATION ===\n${historyText}` : '',
      `=== REQUEST (${action}) ===\n${prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const ai = getGeminiClient();
      const model = 'gemini-4-hydrogen';

      if (structuredMode) {
        const response = await ai.models.generateContent({
          model,
          contents: fullPrompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                explanation: {
                  type: Type.STRING,
                  description: 'Clear markdown explanation of what was found, changed, and why.',
                },
                summary: {
                  type: Type.STRING,
                  description: 'One-sentence summary of the diagnosis or proposed diff.',
                },
                proposedCode: {
                  type: Type.STRING,
                  description: 'Complete updated content of the active file, or empty string if no code edit applies.',
                },
                suggestedCommands: {
                  type: Type.ARRAY,
                  description: 'Optional list of up to 3 terminal commands the user can explicitly approve to run.',
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      command: { type: Type.STRING, description: 'Exact shell command to suggest.' },
                      reason: { type: Type.STRING, description: 'Brief explanation of why this command helps.' },
                    },
                    required: ['command', 'reason'],
                  },
                },
              },
              required: ['explanation', 'summary', 'proposedCode', 'suggestedCommands'],
            },
          },
        });

        const raw = (response.text ?? '{}').trim();
        let parsed: {
          explanation?: string;
          summary?: string;
          proposedCode?: string;
          suggestedCommands?: Array<{ command?: string; reason?: string }>;
        } = {};
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = { explanation: raw, summary: 'AI response', proposedCode: '', suggestedCommands: [] };
        }

        const cleanSuggestedCommands = Array.isArray(parsed.suggestedCommands)
          ? parsed.suggestedCommands
              .filter((c) => typeof c?.command === 'string' && c.command.trim().length > 0)
              .slice(0, 3)
              .map((c) => ({
                command: String(c.command).trim().slice(0, 200),
                reason: String(c.reason || 'Suggested by Pituli AI').trim().slice(0, 200),
              }))
          : [];

        res.json({
          model,
          reply: parsed.explanation || 'Prepared an analysis for review.',
          summary: parsed.summary || 'AI analysis',
          proposedCode: activeFile && parsed.proposedCode ? parsed.proposedCode : null,
          targetFilePath: activeFile?.path ?? null,
          suggestedCommands: cleanSuggestedCommands,
          remainingRequests: rate.remaining,
        });
        return;
      }

      const response = await ai.models.generateContent({
        model,
        contents: fullPrompt,
        config: {
          systemInstruction,
        },
      });

      res.json({
        model,
        reply: response.text ?? 'No response generated.',
        proposedCode: null,
        targetFilePath: activeFile?.path ?? null,
        suggestedCommands: [],
        remainingRequests: rate.remaining,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
            ? 403
            : 500;
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // GitHub Integration (OAuth Popup Flow + Public & Authenticated API Proxy)
  // =========================================================================
  app.get('/api/github/config', (req: Request, res: Response) => {
    const appUrl = getAppUrl(req);
    res.json({
      oauthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
      callbackUrl: `${appUrl}/auth/github/callback`,
    });
  });

  app.get('/api/github/auth/url', (req: Request, res: Response) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: 'GitHub OAuth credentials (GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET) are not set in environment variables.',
        callbackUrl: `${getAppUrl(req)}/auth/github/callback`,
      });
      return;
    }

    const state = crypto.randomBytes(24).toString('hex');
    oauthStates.set(state, Date.now() + 10 * 60 * 1000);
    // Prune stale OAuth states
    for (const [k, exp] of oauthStates.entries()) {
      if (exp < Date.now()) oauthStates.delete(k);
    }

    const redirectUri = `${getAppUrl(req)}/auth/github/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'repo read:user',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
      redirectUri,
    });
  });

  const handleGitHubCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;

    const sendPopupResult = (success: boolean, message: string) => {
      const safeMsg = JSON.stringify(message).replace(/</g, '\\u003c');
      res.status(success ? 200 : 400).send(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Pituli — GitHub Auth</title></head>
  <body style="font-family:system-ui,sans-serif;background:#0b0f17;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <div style="text-align:center;max-width:420px;padding:24px;">
      <p>${success ? 'GitHub connected successfully. Closing window...' : 'GitHub authorization failed.'}</p>
      <script>
        if (window.opener) {
          window.opener.postMessage({ type: ${success ? "'GITHUB_OAUTH_SUCCESS'" : "'GITHUB_OAUTH_ERROR'"}, message: ${safeMsg} }, '*');
          window.close();
        } else {
          window.location.href = '/';
        }
      </script>
    </div>
  </body>
</html>`);
    };

    if (!code || !state || !oauthStates.has(state) || (oauthStates.get(state) || 0) < Date.now()) {
      oauthStates.delete(state);
      sendPopupResult(false, 'Invalid or expired OAuth state.');
      return;
    }
    oauthStates.delete(state);

    if (!clientId || !clientSecret) {
      sendPopupResult(false, 'GitHub OAuth is not configured on the server.');
      return;
    }

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: `${getAppUrl(req)}/auth/github/callback`,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenJson.access_token) {
        sendPopupResult(false, tokenJson.error_description || 'Could not obtain access token.');
        return;
      }

      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Pituli-IDE',
        },
      });
      if (!userRes.ok) {
        sendPopupResult(false, 'Failed to fetch GitHub user profile.');
        return;
      }
      const ghUser = (await userRes.json()) as { login: string; name?: string; avatar_url?: string };
      const sessionId = crypto.randomBytes(32).toString('hex');
      githubSessions.set(sessionId, {
        accessToken: tokenJson.access_token,
        login: ghUser.login,
        name: ghUser.name || ghUser.login,
        avatarUrl: ghUser.avatar_url || '',
        createdAt: Date.now(),
      });

      res.cookie('devspace_gh_sid', sessionId, COOKIE_OPTIONS);
      sendPopupResult(true, 'Connected');
    } catch (err: unknown) {
      sendPopupResult(false, err instanceof Error ? err.message : 'OAuth callback error');
    }
  };

  app.get(['/auth/github/callback', '/auth/github/callback/'], handleGitHubCallback);

  function getGitHubSession(req: Request): GitHubSession | null {
    const sid = req.cookies?.devspace_gh_sid;
    if (typeof sid !== 'string') return null;
    return githubSessions.get(sid) || null;
  }

  app.get('/api/github/status', (req: Request, res: Response) => {
    const session = getGitHubSession(req);
    if (!session) {
      res.json({ connected: false, user: null });
      return;
    }
    res.json({
      connected: true,
      user: {
        login: session.login,
        name: session.name,
        avatarUrl: session.avatarUrl,
      },
    });
  });

  app.post('/api/github/logout', (req: Request, res: Response) => {
    if (!isOriginAllowedForMutation(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.devspace_gh_sid;
    if (typeof sid === 'string') {
      githubSessions.delete(sid);
    }
    res.clearCookie('devspace_gh_sid', { path: '/', secure: true, sameSite: 'none' });
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req: Request, res: Response) => {
    const session = getGitHubSession(req);
    if (!session) {
      res.status(401).json({ error: 'Not connected to GitHub.' });
      return;
    }
    try {
      const ghRes = await fetch('https://api.github.com/user/repos?sort=updated&per_page=30', {
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Pituli-IDE',
        },
      });
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: 'Failed to load repositories from GitHub.' });
        return;
      }
      const repos = (await ghRes.json()) as Array<{
        id: number;
        full_name: string;
        name: string;
        owner: { login: string };
        private: boolean;
        description: string | null;
        default_branch: string;
        updated_at: string;
        language: string | null;
      }>;
      res.json({
        repos: repos.map((r) => ({
          id: r.id,
          fullName: r.full_name,
          name: r.name,
          owner: r.owner.login,
          private: r.private,
          description: r.description || '',
          defaultBranch: r.default_branch,
          updatedAt: r.updated_at,
          language: r.language || 'Unknown',
        })),
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub request failed' });
    }
  });

  // Import repository files (works for ANY public repo without OAuth, or private repos when authenticated!)
  app.post('/api/github/import', async (req: Request, res: Response) => {
    if (!isOriginAllowedForMutation(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const { owner, repo, branch } = req.body as { owner?: string; repo?: string; branch?: string };
    if (!owner || !repo || !VALID_GH_SEGMENT.test(owner) || !VALID_GH_SEGMENT.test(repo)) {
      res.status(400).json({ error: 'Provide a valid GitHub owner and repository name.' });
      return;
    }
    const safeBranch = branch && /^[a-zA-Z0-9._\-/]+$/.test(branch) ? branch : '';
    const session = getGitHubSession(req);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Pituli-IDE',
    };
    if (session) {
      headers.Authorization = `Bearer ${session.accessToken}`;
    }

    try {
      const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { headers });
      if (!repoRes.ok) {
        const msg = repoRes.status === 404 ? 'Repository not found (or private without GitHub OAuth).' : `GitHub API returned ${repoRes.status}.`;
        res.status(repoRes.status).json({ error: msg });
        return;
      }
      const repoMeta = (await repoRes.json()) as { default_branch: string; description: string | null; full_name: string };
      const targetBranch = safeBranch || repoMeta.default_branch || 'main';

      const treeRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
        { headers }
      );
      if (!treeRes.ok) {
        res.status(treeRes.status).json({ error: 'Unable to fetch repository file tree.' });
        return;
      }
      const treeData = (await treeRes.json()) as {
        tree: Array<{ path: string; type: string; size?: number; sha: string }>;
      };

      const TEXT_EXT = /\.(html|htm|css|scss|less|js|jsx|ts|tsx|mjs|cjs|py|json|md|txt|java|c|cc|cpp|cxx|h|hpp|php|sql|yml|yaml|toml|xml|svg|sh|bash|zsh|go|rs|gradle|ini|cfg|conf|lock|gitignore|env\.example)$/i;
      const SPECIAL_NAMES = /^(dockerfile|makefile|procfile|gemfile|rakefile|cmakelists\.txt|go\.mod|go\.sum|cargo\.toml|composer\.json|pom\.xml|requirements\.txt|pyproject\.toml|package\.json)$/i;
      const blobs = (treeData.tree || [])
        .filter((item) => {
          if (item.type !== 'blob' || (item.size ?? 0) > 150000) return false;
          const base = item.path.split('/').pop() || item.path;
          return TEXT_EXT.test(item.path) || SPECIAL_NAMES.test(base);
        })
        .slice(0, 60);

      const files: Array<{ path: string; content: string; sha: string }> = [];
      for (const blob of blobs) {
        const fileRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${blob.path
            .split('/')
            .map(encodeURIComponent)
            .join('/')}?ref=${encodeURIComponent(targetBranch)}`,
          { headers }
        );
        if (!fileRes.ok) continue;
        const fileJson = (await fileRes.json()) as { content?: string; encoding?: string; sha?: string };
        if (fileJson.content && fileJson.encoding === 'base64') {
          const decoded = Buffer.from(fileJson.content, 'base64').toString('utf8');
          files.push({ path: blob.path, content: decoded, sha: fileJson.sha || blob.sha });
        }
      }

      res.json({
        fullName: repoMeta.full_name,
        description: repoMeta.description || '',
        branch: targetBranch,
        files,
        truncated: (treeData.tree || []).length > blobs.length,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub import failed' });
    }
  });

  // Commit & push a file change to GitHub (requires authenticated OAuth session)
  app.post('/api/github/commit', async (req: Request, res: Response) => {
    if (!isOriginAllowedForMutation(req)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const session = getGitHubSession(req);
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account via OAuth to commit and push changes.' });
      return;
    }

    const { owner, repo, branch, filePath, content, message } = req.body as {
      owner?: string;
      repo?: string;
      branch?: string;
      filePath?: string;
      content?: string;
      message?: string;
    };

    if (!owner || !repo || !VALID_GH_SEGMENT.test(owner) || !VALID_GH_SEGMENT.test(repo)) {
      res.status(400).json({ error: 'Invalid repository owner or name.' });
      return;
    }
    if (!filePath || filePath.includes('..') || filePath.startsWith('/')) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    if (typeof content !== 'string' || !message || message.trim().length === 0) {
      res.status(400).json({ error: 'Content and commit message are required.' });
      return;
    }

    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const targetBranch = branch && /^[a-zA-Z0-9._\-/]+$/.test(branch) ? branch : 'main';
    const headers = {
      Authorization: `Bearer ${session.accessToken}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Pituli-IDE',
    };

    try {
      // Check current SHA if file exists
      let sha: string | undefined;
      const existingRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(targetBranch)}`,
        { headers }
      );
      if (existingRes.ok) {
        const existingJson = (await existingRes.json()) as { sha?: string };
        sha = existingJson.sha;
      }

      const commitRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            message: message.trim().slice(0, 200),
            content: Buffer.from(content, 'utf8').toString('base64'),
            branch: targetBranch,
            ...(sha ? { sha } : {}),
          }),
        }
      );

      if (!commitRes.ok) {
        const errData = (await commitRes.json().catch(() => ({}))) as { message?: string };
        res.status(commitRes.status).json({ error: errData.message || 'GitHub commit failed.' });
        return;
      }
      const result = (await commitRes.json()) as { commit?: { sha?: string; html_url?: string } };
      res.json({
        ok: true,
        commitSha: result.commit?.sha || '',
        commitUrl: result.commit?.html_url || '',
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub commit error' });
    }
  });

  // =========================================================================
  // Frontend Serving (Vite Dev Middleware or Static Production dist/)
  // =========================================================================
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pituli IDE server (Built by Shibbux) running on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Pituli server:', err);
  process.exit(1);
});
