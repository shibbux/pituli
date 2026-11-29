#!/usr/bin/env node
/**
 * Pituli Local Runtime Agent v2 (Built by Shibbux)
 * Full interactive PTY + WebSocket + Runtime Detection + Local Git bridge
 *
 * Security Hardening:
 * 1. Binds strictly to 127.0.0.1 (never exposed to LAN or the public internet).
 * 2. Generates a cryptographically random 48-character pairing token on every launch (timing-safe verified).
 * 3. Validates the Origin header on BOTH HTTP and WebSocket upgrades against an explicit allowlist.
 * 4. Requires explicit workspace approval (--root) and confines all cwd/filesystem operations inside it via path.resolve.
 * 5. Never executes AI commands automatically — every terminal action originates from explicit user interaction.
 * 6. Supports real interactive PTY shells via `node-pty` + `ws`, with automatic fallback to interactive `child_process`
 *    if `node-pty` native build tools are unavailable on the host machine.
 *
 * Usage:
 *   cd companion && npm install
 *   node pituli-agent.mjs --root /path/to/your/project --port 43120
 */

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';

const args = process.argv.slice(2);
const rootArgIdx = args.indexOf('--root');
const portArgIdx = args.indexOf('--port');
const originArgIdx = args.indexOf('--origin');

const WORKSPACE_ROOT = path.resolve(
  rootArgIdx !== -1 && args[rootArgIdx + 1] ? args[rootArgIdx + 1] : process.cwd()
);
const PORT = Number(portArgIdx !== -1 && args[portArgIdx + 1] ? args[portArgIdx + 1] : 43120);
const CUSTOM_ORIGIN = originArgIdx !== -1 && args[originArgIdx + 1] ? args[originArgIdx + 1] : '';
const PAIRING_TOKEN = crypto.randomBytes(24).toString('hex');

const ALLOWED_ORIGIN_PATTERNS = [
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/[a-zA-Z0-9-]+\.run\.app$/,
  /^https:\/\/[a-zA-Z0-9-]+\.pages\.dev$/,
  /^https:\/\/[a-zA-Z0-9-]+\.web\.app$/,
  /^https:\/\/[a-zA-Z0-9-]+\.firebaseapp\.com$/,
];

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (CUSTOM_ORIGIN && origin === CUSTOM_ORIGIN) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((rx) => rx.test(origin));
}

function verifyToken(suppliedToken) {
  if (typeof suppliedToken !== 'string' || suppliedToken.length !== PAIRING_TOKEN.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(suppliedToken), Buffer.from(PAIRING_TOKEN));
}

function resolveSafeCwd(relativeDir) {
  const target = path.resolve(WORKSPACE_ROOT, relativeDir || '.');
  if (target !== WORKSPACE_ROOT && !target.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Requested directory escapes the authorized Pituli workspace root.');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    throw new Error('Target directory does not exist.');
  }
  return target;
}

const SAFE_HTTP_COMMANDS = new Set([
  'ls', 'dir', 'pwd', 'cat', 'head', 'tail', 'wc', 'find', 'grep',
  'node', 'npm', 'npx', 'pnpm', 'yarn', 'bun',
  'python', 'python3', 'pip', 'pip3', 'pytest',
  'git', 'javac', 'java', 'mvn', 'gradle',
  'gcc', 'g++', 'clang', 'clang++', 'make', 'cmake',
  'php', 'composer', 'go', 'rustc', 'cargo',
  'tsc', 'vite', 'echo', 'whoami', 'which', 'where',
]);

// Runtime detection catalog for Pituli Language Runtime Detector
const RUNTIME_PROBES = [
  {
    id: 'node',
    name: 'Node.js',
    command: 'node',
    args: ['-v'],
    browserAlternative: 'Pure JS runs in Browser Sandbox',
    installHint: {
      windows: 'winget install OpenJS.NodeJS.LTS',
      macos: 'brew install node',
      linux: 'sudo apt install nodejs npm',
    },
  },
  {
    id: 'npm',
    name: 'npm',
    command: 'npm',
    args: ['-v'],
    browserAlternative: 'Bundled with Node.js (Local Agent)',
    installHint: {
      windows: 'Included with Node.js LTS',
      macos: 'Included with brew install node',
      linux: 'sudo apt install npm',
    },
  },
  {
    id: 'typescript',
    name: 'TypeScript (tsc)',
    command: 'tsc',
    args: ['-v'],
    browserAlternative: 'Full Monaco type-checking in browser',
    installHint: {
      windows: 'npm install -g typescript tsx',
      macos: 'npm install -g typescript tsx',
      linux: 'npm install -g typescript tsx',
    },
  },
  {
    id: 'python',
    name: 'Python 3',
    command: process.platform === 'win32' ? 'python' : 'python3',
    args: ['--version'],
    browserAlternative: 'Pyodide CPython WASM in browser',
    installHint: {
      windows: 'winget install Python.Python.3.12',
      macos: 'brew install python',
      linux: 'sudo apt install python3 python3-pip',
    },
  },
  {
    id: 'git',
    name: 'Git',
    command: 'git',
    args: ['--version'],
    browserAlternative: 'GitHub import/commit available via modal',
    installHint: {
      windows: 'winget install Git.Git',
      macos: 'xcode-select --install',
      linux: 'sudo apt install git',
    },
  },
  {
    id: 'java',
    name: 'Java (JDK / javac)',
    command: 'javac',
    args: ['-version'],
    browserAlternative: 'Edit + AI in browser; JDK required to compile',
    installHint: {
      windows: 'winget install EclipseAdoptium.Temurin.21.JDK',
      macos: 'brew install openjdk',
      linux: 'sudo apt install default-jdk',
    },
  },
  {
    id: 'gcc',
    name: 'C Compiler (gcc)',
    command: 'gcc',
    args: ['--version'],
    browserAlternative: 'Edit + AI in browser; gcc required to compile',
    installHint: {
      windows: 'winget install MSYS2.MSYS2 (or MinGW-w64)',
      macos: 'xcode-select --install',
      linux: 'sudo apt install build-essential',
    },
  },
  {
    id: 'gpp',
    name: 'C++ Compiler (g++)',
    command: 'g++',
    args: ['--version'],
    browserAlternative: 'Edit + AI in browser; g++ required to compile',
    installHint: {
      windows: 'winget install MSYS2.MSYS2 (or MinGW-w64)',
      macos: 'xcode-select --install',
      linux: 'sudo apt install build-essential',
    },
  },
  {
    id: 'php',
    name: 'PHP',
    command: 'php',
    args: ['-v'],
    browserAlternative: 'Edit + AI in browser; PHP CLI required to execute',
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
    args: ['version'],
    browserAlternative: 'Edit + AI in browser; Go toolchain required to run',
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
    args: ['--version'],
    browserAlternative: 'Edit + AI in browser; rustup required to build',
    installHint: {
      windows: 'winget install Rustlang.Rustup',
      macos: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
      linux: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
    },
  },
];

function probeCommand(cmd, probeArgs) {
  return new Promise((resolve) => {
    execFile(cmd, probeArgs, { timeout: 4000 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ installed: false, version: null });
        return;
      }
      const line = (stdout || stderr || '').trim().split(/\r?\n/)[0] || 'installed';
      resolve({ installed: true, version: line.slice(0, 80) });
    });
  });
}

function runGitSafe(gitArgs) {
  return new Promise((resolve) => {
    execFile('git', gitArgs, { cwd: WORKSPACE_ROOT, timeout: 8000 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, stdout: stdout || '', stderr: stderr || err.message });
        return;
      }
      resolve({ ok: true, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function detectPortsInChunk(text) {
  const clean = text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  const regex = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})/gi;
  const ports = [];
  let match;
  while ((match = regex.exec(clean)) !== null) {
    const p = Number(match[1]);
    if (p >= 80 && p <= 65535 && p !== PORT) {
      ports.push({ port: p, url: `http://127.0.0.1:${p}` });
    }
  }
  return ports;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 65536) {
        req.destroy();
        reject(new Error('Request body too large.'));
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

// Optionally load `ws` and `node-pty` when installed in companion/node_modules
let WebSocketServerCtor = null;
let nodePty = null;
try {
  const wsMod = await import('ws');
  WebSocketServerCtor = wsMod.WebSocketServer || wsMod.default?.Server || null;
} catch {
  WebSocketServerCtor = null;
}
try {
  const ptyMod = await import('node-pty');
  nodePty = ptyMod.default || ptyMod;
} catch {
  nodePty = null;
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (!isAllowedOrigin(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Origin not authorized by Pituli Local Runtime Agent.' }));
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const authHeader = req.headers.authorization || '';
  const suppliedToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!verifyToken(suppliedToken)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid pairing token.' }));
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (reqUrl.pathname === '/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        agent: 'pituli-local-agent',
        version: '2.0.0',
        workspaceRoot: WORKSPACE_ROOT,
        platform: process.platform,
        nodeVersion: process.version,
        wsEnabled: Boolean(WebSocketServerCtor),
        ptyEnabled: Boolean(nodePty),
        allowedCommands: Array.from(SAFE_HTTP_COMMANDS),
      })
    );
    return;
  }

  if (reqUrl.pathname === '/runtimes' && req.method === 'GET') {
    const runtimes = await Promise.all(
      RUNTIME_PROBES.map(async (probe) => {
        const result = await probeCommand(probe.command, probe.args);
        return {
          id: probe.id,
          name: probe.name,
          command: probe.command,
          installed: result.installed,
          version: result.version,
          browserAlternative: probe.browserAlternative,
          installHint: probe.installHint,
        };
      })
    );
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ platform: process.platform, runtimes }));
    return;
  }

  if (reqUrl.pathname === '/git/status' && req.method === 'GET') {
    const check = await runGitSafe(['rev-parse', '--is-inside-work-tree']);
    if (!check.ok || check.stdout.trim() !== 'true') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ isRepo: false, branch: '', changes: [] }));
      return;
    }
    const [branchRes, statusRes] = await Promise.all([
      runGitSafe(['rev-parse', '--abbrev-ref', 'HEAD']),
      runGitSafe(['status', '--porcelain']),
    ]);
    const changes = statusRes.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const xy = line.slice(0, 2);
        const filePath = line.slice(3).trim();
        return {
          path: filePath,
          status: xy.trim() || 'M',
          staged: xy[0] !== ' ' && xy[0] !== '?',
        };
      });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        isRepo: true,
        branch: branchRes.stdout.trim() || 'main',
        changes,
      })
    );
    return;
  }

  if (reqUrl.pathname === '/git/diff' && req.method === 'GET') {
    const relPath = reqUrl.searchParams.get('path') || '';
    const gitArgs = relPath ? ['diff', '--', relPath] : ['diff'];
    const diffRes = await runGitSafe(gitArgs);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ diff: diffRes.stdout.slice(0, 120000) }));
    return;
  }

  if (reqUrl.pathname === '/git/commit' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const stageAll = Boolean(body.stageAll);
      if (!message || message.length > 300) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Commit message must be 1–300 characters.' }));
        return;
      }
      if (stageAll) {
        await runGitSafe(['add', '-A']);
      }
      const commitRes = await runGitSafe(['commit', '-m', message]);
      if (!commitRes.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: commitRes.stderr || commitRes.stdout || 'git commit failed.' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, output: commitRes.stdout }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Git commit failed' }));
    }
    return;
  }

  if ((reqUrl.pathname === '/exec' || reqUrl.pathname === '/exec-stream') && req.method === 'POST') {
    try {
      const parsed = await readJsonBody(req);
      const command = typeof parsed.command === 'string' ? parsed.command.trim() : '';
      const cmdArgs = Array.isArray(parsed.args) ? parsed.args.map(String).slice(0, 48) : [];

      if (command === 'cd') {
        const nextRel = cmdArgs[0] || '.';
        const base = resolveSafeCwd(parsed.cwd || '.');
        const nextAbs = path.resolve(base, nextRel);
        if (nextAbs !== WORKSPACE_ROOT && !nextAbs.startsWith(WORKSPACE_ROOT + path.sep)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Cannot cd outside the authorized workspace root.' }));
          return;
        }
        if (!fs.existsSync(nextAbs) || !fs.statSync(nextAbs).isDirectory()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `cd: no such directory: ${nextRel}` }));
          return;
        }
        const relFromRoot = path.relative(WORKSPACE_ROOT, nextAbs) || '.';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ exitCode: 0, stdout: '', stderr: '', cwd: relFromRoot }));
        return;
      }

      if (!SAFE_HTTP_COMMANDS.has(command)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: `Command "${command}" is not in the HTTP allowlist. Install 'ws' + 'node-pty' in companion/ for full interactive PTY sessions, or use allowed commands: ${Array.from(SAFE_HTTP_COMMANDS).join(', ')}`,
          })
        );
        return;
      }

      const safeCwd = resolveSafeCwd(parsed.cwd);
      const child = spawn(command, cmdArgs, {
        cwd: safeCwd,
        shell: false,
        env: { ...process.env, FORCE_COLOR: '1' },
      });

      if (reqUrl.pathname === '/exec-stream') {
        res.writeHead(200, {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        const sendEvent = (obj) => {
          if (!res.writableEnded) res.write(JSON.stringify(obj) + '\n');
        };
        const handleData = (type, buf) => {
          const str = buf.toString();
          sendEvent({ type, data: str });
          for (const detected of detectPortsInChunk(str)) {
            sendEvent({ type: 'port', port: detected.port, url: detected.url });
          }
        };
        child.stdout.on('data', (d) => handleData('stdout', d));
        child.stderr.on('data', (d) => handleData('stderr', d));
        child.on('error', (err) => {
          sendEvent({ type: 'stderr', data: `${err.message}\n` });
          sendEvent({ type: 'exit', code: 1 });
          res.end();
        });
        child.on('close', (code) => {
          sendEvent({ type: 'exit', code: code ?? 0 });
          res.end();
        });
        req.on('close', () => {
          if (!child.killed) child.kill('SIGTERM');
        });
        return;
      }

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => {
        stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString();
      });
      child.on('error', (err) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      });
      child.on('close', (code) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            exitCode: code ?? 0,
            stdout: stdout.slice(0, 120000),
            stderr: stderr.slice(0, 120000),
          })
        );
      });
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Execution failed' }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Unknown endpoint' }));
});

// =========================================================================
// Real Interactive PTY WebSocket Bridge (/ws/pty) — when `ws` is installed
// =========================================================================
if (WebSocketServerCtor) {
  const wss = new WebSocketServerCtor({
    noServer: true,
    handleProtocols: (protocols) => {
      for (const proto of protocols) {
        if (proto.startsWith('pituli-token.')) return proto;
      }
      return false;
    },
  });

  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin || '';
    if (!isAllowedOrigin(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    if (reqUrl.pathname !== '/ws/pty') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    // Support token via Sec-WebSocket-Protocol ("pituli-token.<hex>") or query fallback
    const protocols = (req.headers['sec-websocket-protocol'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const protoToken = protocols.find((p) => p.startsWith('pituli-token.'))?.slice('pituli-token.'.length) || '';
    const token = protoToken || reqUrl.searchParams.get('token') || '';

    if (!verifyToken(token)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const sessions = new Map();

    const sendJson = (payload) => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify(payload));
      }
    };

    const spawnShellSession = (sessionId, cols = 100, rows = 28, relCwd = '.') => {
      const existing = sessions.get(sessionId);
      if (existing) {
        existing.kill();
        sessions.delete(sessionId);
      }

      const cwd = resolveSafeCwd(relCwd);
      const defaultShell =
        process.platform === 'win32'
          ? process.env.COMSPEC || 'powershell.exe'
          : process.env.SHELL || '/bin/bash';

      const shellEnv = {
        ...process.env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        PITULI_WORKSPACE: WORKSPACE_ROOT,
      };

      if (nodePty) {
        const ptyProc = nodePty.spawn(defaultShell, [], {
          name: 'xterm-256color',
          cols: Math.max(20, Math.min(300, Number(cols) || 100)),
          rows: Math.max(5, Math.min(120, Number(rows) || 28)),
          cwd,
          env: shellEnv,
        });

        ptyProc.onData((data) => {
          sendJson({ type: 'data', sessionId, data });
          for (const detected of detectPortsInChunk(data)) {
            sendJson({ type: 'port', sessionId, port: detected.port, url: detected.url });
          }
        });

        ptyProc.onExit(({ exitCode }) => {
          sendJson({ type: 'exit', sessionId, code: exitCode ?? 0 });
          sessions.delete(sessionId);
        });

        sessions.set(sessionId, {
          write: (data) => ptyProc.write(data),
          resize: (c, r) => ptyProc.resize(c, r),
          kill: () => {
            try {
              ptyProc.kill();
            } catch {
              // ignore
            }
          },
        });

        sendJson({ type: 'ready', sessionId, pty: true, shell: path.basename(defaultShell), cwd });
        return;
      }

      // Graceful interactive child_process fallback when node-pty native addon isn't built
      const fallbackArgs = process.platform === 'win32' ? [] : ['-i'];
      const child = spawn(defaultShell, fallbackArgs, {
        cwd,
        env: shellEnv,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const forward = (buf) => {
        const data = buf.toString();
        sendJson({ type: 'data', sessionId, data });
        for (const detected of detectPortsInChunk(data)) {
          sendJson({ type: 'port', sessionId, port: detected.port, url: detected.url });
        }
      };

      child.stdout.on('data', forward);
      child.stderr.on('data', forward);
      child.on('close', (code) => {
        sendJson({ type: 'exit', sessionId, code: code ?? 0 });
        sessions.delete(sessionId);
      });

      sessions.set(sessionId, {
        write: (data) => {
          if (data === '\x03') {
            child.kill('SIGINT');
            return;
          }
          if (child.stdin.writable) {
            child.stdin.write(data.replace(/\r/g, '\n'));
          }
        },
        resize: () => {},
        kill: () => {
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
        },
      });

      sendJson({ type: 'ready', sessionId, pty: false, shell: path.basename(defaultShell), cwd });
    };

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        const sessionId = typeof msg.sessionId === 'string' ? msg.sessionId.slice(0, 64) : 'default';

        if (msg.type === 'create' || msg.type === 'restart') {
          spawnShellSession(sessionId, msg.cols, msg.rows, msg.cwd || '.');
        } else if (msg.type === 'input' && typeof msg.data === 'string') {
          sessions.get(sessionId)?.write(msg.data);
        } else if (msg.type === 'resize') {
          sessions.get(sessionId)?.resize(
            Math.max(20, Math.min(300, Number(msg.cols) || 100)),
            Math.max(5, Math.min(120, Number(msg.rows) || 28))
          );
        } else if (msg.type === 'kill') {
          const proc = sessions.get(sessionId);
          if (proc) {
            proc.kill();
            sessions.delete(sessionId);
          }
        }
      } catch (err) {
        sendJson({ type: 'error', message: err instanceof Error ? err.message : 'Invalid WS frame' });
      }
    });

    ws.on('close', () => {
      for (const proc of sessions.values()) proc.kill();
      sessions.clear();
    });
  });
}

server.listen(PORT, '127.0.0.1', () => {
  console.log('\n====================================================================');
  console.log(' Pituli — Local Native Runtime Agent v2 (Built by Shibbux)');
  console.log('====================================================================');
  console.log(` Listening strictly on : http://127.0.0.1:${PORT}`);
  console.log(` WebSocket PTY Bridge  : ${WebSocketServerCtor ? (nodePty ? 'ACTIVE (ws + node-pty)' : 'ACTIVE (ws + interactive shell)') : 'HTTP streaming mode (run "npm install" in companion/ for WebSocket PTY)'}`);
  console.log(` Authorized Workspace  : ${WORKSPACE_ROOT}`);
  console.log(` Host OS / Node        : ${os.platform()} (${os.arch()}) · ${process.version}`);
  console.log(` Pairing Token         : ${PAIRING_TOKEN}`);
  console.log('====================================================================');
  console.log(' Paste the Pairing Token into Pituli > Terminal > Local Agent.\n');
});
