import React, { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import type { ProjectFile, TerminalLogEntry, WorkspaceMode } from '../../types/ide';
import {
  ANSI,
  BROWSER_BUILTIN_COMMANDS,
  createLocalAgentWebSocket,
  executeBrowserShellCommand,
  executeLocalAgentCommand,
  type LocalAgentConfig,
  type TerminalWriteApi,
} from '../../services/terminalEngine';

export interface XTermTerminalProps {
  sessionId: string;
  sessionKind: 'browser' | 'agent';
  isActive: boolean;
  theme: 'dark' | 'light';
  projectName: string;
  workspaceMode: WorkspaceMode;
  files: ProjectFile[];
  agentConfig: LocalAgentConfig | null;
  externalLogs?: TerminalLogEntry[];
  clearNonce: number;
  restartNonce?: number;
  stopNonce?: number;
  approvedCommand?: { id: number; command: string } | null;
  onBusyChange?: (sessionId: string, busy: boolean) => void;
  onCreateFile: (path: string) => Promise<void>;
  onCreateFolder: (path: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onSelectFile: (path: string) => void;
  onOpenPreview: () => void;
  onPortDetected?: (port: number, url: string) => void;
  onTerminalErrorChunk?: (chunk: string) => void;
}

const DARK_XTERM_THEME = {
  background: '#0B0F17',
  foreground: '#E2E8F0',
  cursor: '#60A5FA',
  cursorAccent: '#0B0F17',
  selectionBackground: 'rgba(59, 130, 246, 0.32)',
  black: '#1E293B',
  red: '#F87171',
  green: '#34D399',
  yellow: '#FBBF24',
  blue: '#60A5FA',
  magenta: '#C084FC',
  cyan: '#22D3EE',
  white: '#E2E8F0',
  brightBlack: '#64748B',
  brightRed: '#FCA5A5',
  brightGreen: '#6EE7B7',
  brightYellow: '#FDE68A',
  brightBlue: '#93C5FD',
  brightMagenta: '#D8B4FE',
  brightCyan: '#67E8F9',
  brightWhite: '#F8FAFC',
};

const LIGHT_XTERM_THEME = {
  background: '#F8FAFC',
  foreground: '#0F172A',
  cursor: '#2563EB',
  cursorAccent: '#F8FAFC',
  selectionBackground: 'rgba(37, 99, 235, 0.2)',
  black: '#0F172A',
  red: '#DC2626',
  green: '#059669',
  yellow: '#B45309',
  blue: '#2563EB',
  magenta: '#7C3AED',
  cyan: '#0891B2',
  white: '#E2E8F0',
  brightBlack: '#64748B',
  brightRed: '#EF4444',
  brightGreen: '#10B981',
  brightYellow: '#D97706',
  brightBlue: '#3B82F6',
  brightMagenta: '#8B5CF6',
  brightCyan: '#06B6D4',
  brightWhite: '#FFFFFF',
};

export function XTermTerminal({
  sessionId,
  sessionKind,
  isActive,
  theme,
  projectName,
  workspaceMode,
  files,
  agentConfig,
  externalLogs,
  clearNonce,
  restartNonce = 0,
  stopNonce = 0,
  approvedCommand = null,
  onBusyChange,
  onCreateFile,
  onCreateFolder,
  onDeleteFile,
  onSelectFile,
  onOpenPreview,
  onPortDetected,
  onTerminalErrorChunk,
}: XTermTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const ptyActiveRef = useRef(false);

  // Keep latest props in refs so xterm event handlers always see fresh project files/callbacks
  const latestRef = useRef({
    projectName,
    workspaceMode,
    files,
    agentConfig,
    onBusyChange,
    onCreateFile,
    onCreateFolder,
    onDeleteFile,
    onSelectFile,
    onOpenPreview,
    onPortDetected,
    onTerminalErrorChunk,
  });
  latestRef.current = {
    projectName,
    workspaceMode,
    files,
    agentConfig,
    onBusyChange,
    onCreateFile,
    onCreateFolder,
    onDeleteFile,
    onSelectFile,
    onOpenPreview,
    onPortDetected,
    onTerminalErrorChunk,
  };

  const cwdRef = useRef('.');
  const lineBufferRef = useRef('');
  const cursorPosRef = useRef(0);
  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const busyRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const runLineRef = useRef<((line: string) => Promise<void>) | null>(null);
  const lastRenderedLogIdRef = useRef<string | null>(null);
  const lastClearNonceRef = useRef(clearNonce);
  const lastRestartNonceRef = useRef(restartNonce);
  const lastStopNonceRef = useRef(stopNonce);
  const lastApprovedCmdIdRef = useRef<number>(0);

  const getPrompt = () => {
    const dir = cwdRef.current === '.' ? '~' : `~/${cwdRef.current}`;
    if (sessionKind === 'agent') {
      return `${ANSI.bold}${ANSI.green}pituli-agent${ANSI.reset}:${ANSI.cyan}${dir}${ANSI.reset}$ `;
    }
    return `${ANSI.bold}${ANSI.blue}pituli${ANSI.reset}:${ANSI.cyan}${dir}${ANSI.reset}$ `;
  };

  const writePrompt = (term: Terminal) => {
    if (!ptyActiveRef.current) {
      term.write(getPrompt());
    }
  };

  const redrawLine = (term: Terminal) => {
    if (ptyActiveRef.current) return;
    const prompt = getPrompt();
    const buf = lineBufferRef.current;
    const pos = cursorPosRef.current;
    term.write(`\r\x1b[2K${prompt}${buf}`);
    const moveLeft = buf.length - pos;
    if (moveLeft > 0) {
      term.write(`\x1b[${moveLeft}D`);
    }
  };

  const useWsPty = sessionKind === 'agent' && Boolean(agentConfig?.wsEnabled);

  // Mount xterm.js instance once per session (re-initializes cleanly if agent WebSocket capability changes)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    ptyActiveRef.current = false;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      fontSize: 12.5,
      lineHeight: 1.45,
      scrollback: 3000,
      convertEol: !useWsPty,
      theme: theme === 'dark' ? DARK_XTERM_THEME : LIGHT_XTERM_THEME,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(webLinksAddon);
    term.open(container);

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const safeFit = () => {
      try {
        if (container.clientWidth > 20 && container.clientHeight > 20) {
          fitAddon.fit();
        }
      } catch {
        // Ignore fit when hidden/collapsed
      }
    };
    requestAnimationFrame(safeFit);

    const termApi: TerminalWriteApi = {
      write: (data) => term.write(data),
      writeln: (data = '') => term.writeln(data),
      clear: () => term.clear(),
    };

    const runLine = async (rawLine: string) => {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        writePrompt(term);
        return;
      }

      if (historyRef.current[historyRef.current.length - 1] !== trimmed) {
        historyRef.current.push(trimmed);
        if (historyRef.current.length > 100) historyRef.current.shift();
      }
      historyIdxRef.current = -1;

      busyRef.current = true;
      latestRef.current.onBusyChange?.(sessionId, true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        if (sessionKind === 'agent') {
          const cfg = latestRef.current.agentConfig;
          if (!cfg) {
            term.writeln(
              `${ANSI.brightRed}Local Runtime Agent is not paired. Open the Local Agent tab to connect 127.0.0.1.${ANSI.reset}`
            );
          } else {
            await executeLocalAgentCommand(
              trimmed,
              cfg,
              cwdRef.current,
              (next) => {
                cwdRef.current = next;
              },
              termApi,
              controller.signal,
              {
                onStderr: (chunk) => latestRef.current.onTerminalErrorChunk?.(chunk),
                onPortDetected: (port, url) => latestRef.current.onPortDetected?.(port, url),
              }
            );
          }
        } else {
          await executeBrowserShellCommand(
            trimmed,
            {
              projectName: latestRef.current.projectName,
              workspaceMode: latestRef.current.workspaceMode,
              files: latestRef.current.files,
              cwd: cwdRef.current,
              setCwd: (next) => {
                cwdRef.current = next;
              },
              onCreateFile: latestRef.current.onCreateFile,
              onCreateFolder: latestRef.current.onCreateFolder,
              onDeleteFile: latestRef.current.onDeleteFile,
              onSelectFile: latestRef.current.onSelectFile,
              onOpenPreview: latestRef.current.onOpenPreview,
              agentConnected: Boolean(latestRef.current.agentConfig),
            },
            termApi,
            {
              onStderr: (chunk) => latestRef.current.onTerminalErrorChunk?.(chunk),
            }
          );
        }
      } catch (err) {
        if (controller.signal.aborted) {
          term.writeln(`${ANSI.yellow}^C (terminated)${ANSI.reset}`);
        } else {
          term.writeln(`${ANSI.brightRed}${err instanceof Error ? err.message : 'Command failed'}${ANSI.reset}`);
        }
      } finally {
        abortControllerRef.current = null;
        busyRef.current = false;
        latestRef.current.onBusyChange?.(sessionId, false);
        writePrompt(term);
      }
    };
    runLineRef.current = runLine;

    // Mode 1: Real Interactive WebSocket PTY (node-pty or interactive shell via Local Runtime Agent v2)
    let ws: WebSocket | null = null;
    let resizeDisposable: { dispose: () => void } | null = null;

    if (useWsPty && agentConfig) {
      ptyActiveRef.current = true;
      term.writeln(
        `${ANSI.bold}${ANSI.green}Pituli Local Runtime Agent — Interactive PTY${ANSI.reset} ${ANSI.brightBlack}(Built by Shibbux)${ANSI.reset}`
      );
      term.writeln(
        `${ANSI.brightBlack}Connecting WebSocket to ws://127.0.0.1:${agentConfig.port}/ws/pty (${agentConfig.workspaceRoot})...${ANSI.reset}`
      );

      ws = createLocalAgentWebSocket(agentConfig);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        safeFit();
        ws?.send(
          JSON.stringify({
            type: 'create',
            sessionId,
            cols: term.cols || 100,
            rows: term.rows || 28,
            cwd: '.',
          })
        );
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: 'ready' | 'data' | 'exit' | 'port' | 'error';
            data?: string;
            code?: number;
            port?: number;
            url?: string;
            shell?: string;
            pty?: boolean;
            message?: string;
          };
          if (msg.type === 'ready') {
            term.writeln(
              `${ANSI.green}Session ready:${ANSI.reset} ${msg.shell || 'shell'} (${msg.pty ? 'node-pty true PTY' : 'interactive stdio shell'})`
            );
          } else if (msg.type === 'data' && typeof msg.data === 'string') {
            term.write(msg.data);
            latestRef.current.onTerminalErrorChunk?.(msg.data);
          } else if (msg.type === 'port' && msg.port && msg.url) {
            latestRef.current.onPortDetected?.(msg.port, msg.url);
          } else if (msg.type === 'exit') {
            term.writeln(`\r\n${ANSI.yellow}[shell exited with code ${msg.code ?? 0} — click Restart to spawn a fresh shell]${ANSI.reset}`);
          } else if (msg.type === 'error' && msg.message) {
            term.writeln(`\r\n${ANSI.brightRed}[agent error] ${msg.message}${ANSI.reset}`);
          }
        } catch {
          // ignore non-JSON frame
        }
      });

      ws.addEventListener('close', () => {
        term.writeln(`\r\n${ANSI.brightBlack}[WebSocket PTY closed]${ANSI.reset}`);
      });

      ws.addEventListener('error', () => {
        term.writeln(`\r\n${ANSI.brightRed}[WebSocket PTY connection error — verify pituli-agent.mjs is running]${ANSI.reset}`);
      });

      resizeDisposable = term.onResize(({ cols, rows }) => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', sessionId, cols, rows }));
        }
      });
    } else {
      // Mode 2: Browser Shell OR HTTP Streaming Local Agent
      if (sessionKind === 'agent') {
        const cfg = latestRef.current.agentConfig;
        term.writeln(
          `${ANSI.bold}${ANSI.green}Pituli Local Runtime Agent (HTTP Stream)${ANSI.reset} ${ANSI.brightBlack}— Built by Shibbux${ANSI.reset}`
        );
        if (cfg) {
          term.writeln(
            `${ANSI.brightBlack}Connected to 127.0.0.1:${cfg.port} | root: ${cfg.workspaceRoot} | Run "cd companion && npm install" for full WebSocket PTY${ANSI.reset}`
          );
        } else {
          term.writeln(`${ANSI.yellow}Local Agent disconnected. Pair in the Local Agent tab to run native commands.${ANSI.reset}`);
        }
      } else {
        term.writeln(
          `${ANSI.bold}${ANSI.cyan}Pituli Integrated Terminal${ANSI.reset} ${ANSI.brightBlack}— Built by Shibbux${ANSI.reset}`
        );
        term.writeln(
          `${ANSI.brightBlack}Real Browser Shell (workspace fs, JS sandbox, Pyodide Python WASM). Type 'help' for commands.${ANSI.reset}`
        );
      }
      writePrompt(term);
    }

    const handleTabComplete = () => {
      const buf = lineBufferRef.current;
      const parts = buf.split(/\s+/);
      const isFirstToken = parts.length <= 1 && !buf.endsWith(' ');
      const fragment = isFirstToken ? parts[0] || '' : parts[parts.length - 1] || '';

      const candidates = isFirstToken
        ? sessionKind === 'agent'
          ? [...(latestRef.current.agentConfig?.allowedCommands || []), 'cd', 'clear', 'help']
          : BROWSER_BUILTIN_COMMANDS
        : latestRef.current.files.map((f) => f.path);

      const matches = candidates.filter((c) => c.startsWith(fragment));
      if (matches.length === 1) {
        const completion = matches[0].slice(fragment.length);
        lineBufferRef.current = buf + completion;
        cursorPosRef.current = lineBufferRef.current.length;
        redrawLine(term);
      } else if (matches.length > 1) {
        term.writeln('');
        term.writeln(`${ANSI.brightBlack}${matches.slice(0, 12).join('   ')}${ANSI.reset}`);
        redrawLine(term);
      }
    };

    const disposable = term.onData((data) => {
      // In WebSocket PTY mode, forward all keystrokes directly to the real OS PTY
      if (ptyActiveRef.current) {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'input', sessionId, data }));
        }
        return;
      }

      // Ctrl+C
      if (data === '\x03') {
        if (busyRef.current && abortControllerRef.current) {
          abortControllerRef.current.abort();
          return;
        }
        lineBufferRef.current = '';
        cursorPosRef.current = 0;
        term.writeln('^C');
        writePrompt(term);
        return;
      }

      // Ctrl+L (clear)
      if (data === '\x0c') {
        if (!busyRef.current) {
          term.clear();
          redrawLine(term);
        }
        return;
      }

      if (busyRef.current) return;

      // Enter
      if (data === '\r') {
        const submitted = lineBufferRef.current;
        lineBufferRef.current = '';
        cursorPosRef.current = 0;
        term.writeln('');
        void runLine(submitted);
        return;
      }

      // Backspace
      if (data === '\x7f' || data === '\b') {
        if (cursorPosRef.current > 0) {
          const buf = lineBufferRef.current;
          const pos = cursorPosRef.current;
          lineBufferRef.current = buf.slice(0, pos - 1) + buf.slice(pos);
          cursorPosRef.current = pos - 1;
          redrawLine(term);
        }
        return;
      }

      // Tab autocomplete
      if (data === '\t') {
        handleTabComplete();
        return;
      }

      // Arrow keys
      if (data === '\x1b[A') {
        const hist = historyRef.current;
        if (hist.length === 0) return;
        const nextIdx = historyIdxRef.current === -1 ? hist.length - 1 : Math.max(0, historyIdxRef.current - 1);
        historyIdxRef.current = nextIdx;
        lineBufferRef.current = hist[nextIdx];
        cursorPosRef.current = lineBufferRef.current.length;
        redrawLine(term);
        return;
      }
      if (data === '\x1b[B') {
        const hist = historyRef.current;
        if (historyIdxRef.current === -1) return;
        if (historyIdxRef.current >= hist.length - 1) {
          historyIdxRef.current = -1;
          lineBufferRef.current = '';
          cursorPosRef.current = 0;
        } else {
          historyIdxRef.current += 1;
          lineBufferRef.current = hist[historyIdxRef.current];
          cursorPosRef.current = lineBufferRef.current.length;
        }
        redrawLine(term);
        return;
      }
      if (data === '\x1b[D') {
        if (cursorPosRef.current > 0) {
          cursorPosRef.current -= 1;
          term.write('\x1b[D');
        }
        return;
      }
      if (data === '\x1b[C') {
        if (cursorPosRef.current < lineBufferRef.current.length) {
          cursorPosRef.current += 1;
          term.write('\x1b[C');
        }
        return;
      }

      if (data.startsWith('\x1b')) return;

      const cleaned = data.replace(/[\r\n]+/g, ' ');
      const buf = lineBufferRef.current;
      const pos = cursorPosRef.current;
      lineBufferRef.current = buf.slice(0, pos) + cleaned + buf.slice(pos);
      cursorPosRef.current = pos + cleaned.length;
      redrawLine(term);
    });

    const resizeObserver = new ResizeObserver(() => {
      safeFit();
    });
    resizeObserver.observe(container);

    return () => {
      abortControllerRef.current?.abort();
      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'kill', sessionId }));
          }
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      resizeDisposable?.dispose();
      resizeObserver.disconnect();
      disposable.dispose();
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
      ptyActiveRef.current = false;
    };
  }, [sessionId, sessionKind, useWsPty, agentConfig?.port, agentConfig?.token]);

  // Sync theme changes dynamically
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = theme === 'dark' ? DARK_XTERM_THEME : LIGHT_XTERM_THEME;
    }
  }, [theme]);

  // Fit when switching active session
  useEffect(() => {
    if (!isActive || !termRef.current || !fitAddonRef.current) return;
    const raf = requestAnimationFrame(() => {
      try {
        fitAddonRef.current?.fit();
      } catch {
        // ignore
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isActive]);

  // External clear trigger
  useEffect(() => {
    if (clearNonce !== lastClearNonceRef.current) {
      lastClearNonceRef.current = clearNonce;
      const term = termRef.current;
      if (term) {
        term.clear();
        redrawLine(term);
      }
    }
  }, [clearNonce]);

  // External stop (Ctrl+C) trigger
  useEffect(() => {
    if (stopNonce !== lastStopNonceRef.current) {
      lastStopNonceRef.current = stopNonce;
      if (ptyActiveRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'input', sessionId, data: '\x03' }));
      } else if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    }
  }, [stopNonce, sessionId]);

  // External restart shell trigger
  useEffect(() => {
    if (restartNonce !== lastRestartNonceRef.current) {
      lastRestartNonceRef.current = restartNonce;
      const term = termRef.current;
      if (ptyActiveRef.current && wsRef.current?.readyState === WebSocket.OPEN && term) {
        term.clear();
        wsRef.current.send(
          JSON.stringify({
            type: 'restart',
            sessionId,
            cols: term.cols || 100,
            rows: term.rows || 28,
            cwd: '.',
          })
        );
      } else if (term) {
        cwdRef.current = '.';
        term.clear();
        term.writeln(`${ANSI.green}[session reset]${ANSI.reset}`);
        writePrompt(term);
      }
    }
  }, [restartNonce, sessionId]);

  // Execute a user-approved command (from AI approval card, Project Scripts click, or Smart Run)
  useEffect(() => {
    if (!approvedCommand || !isActive || approvedCommand.id === lastApprovedCmdIdRef.current) return;
    lastApprovedCmdIdRef.current = approvedCommand.id;
    const term = termRef.current;
    if (!term) return;

    if (ptyActiveRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'input',
          sessionId,
          data: `${approvedCommand.command}\r`,
        })
      );
      term.focus();
    } else if (!busyRef.current && runLineRef.current) {
      term.writeln(approvedCommand.command);
      void runLineRef.current(approvedCommand.command);
      term.focus();
    }
  }, [approvedCommand, isActive, sessionId]);

  // Stream IDE Run / Preview logs into the primary browser terminal session
  useEffect(() => {
    if (!externalLogs || externalLogs.length === 0 || !termRef.current || ptyActiveRef.current) return;
    const term = termRef.current;

    const lastIdx = lastRenderedLogIdRef.current
      ? externalLogs.findIndex((l) => l.id === lastRenderedLogIdRef.current)
      : -1;
    const newEntries = lastIdx === -1 ? externalLogs : externalLogs.slice(lastIdx + 1);
    if (newEntries.length === 0) return;

    term.write('\r\x1b[2K');
    for (const entry of newEntries) {
      const color =
        entry.type === 'stderr'
          ? ANSI.brightRed
          : entry.type === 'command'
            ? ANSI.brightBlue
            : entry.type === 'system'
              ? ANSI.green
              : entry.type === 'info'
                ? ANSI.yellow
                : '';
      const lines = entry.text.replace(/\r\n/g, '\n').split('\n');
      for (const line of lines) {
        term.writeln(color ? `${color}${line}${ANSI.reset}` : line);
      }
    }
    lastRenderedLogIdRef.current = newEntries[newEntries.length - 1].id;
    redrawLine(term);
  }, [externalLogs]);

  return (
    <div
      ref={containerRef}
      onClick={() => termRef.current?.focus()}
      className={`h-full w-full px-2.5 py-2 overflow-hidden ${isActive ? 'block' : 'hidden'} ${
        theme === 'dark' ? 'bg-[#0B0F17]' : 'bg-[#F8FAFC]'
      }`}
    />
  );
}
