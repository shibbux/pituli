import type { LocalGitStatus, ProjectFile, RuntimeInfo, WorkspaceMode } from '../types/ide';
import { runJavaScriptInSandbox } from './previewBuilder';
import { installPythonPackages, runPythonInBrowser } from './pyodideRunner';
import { normalizeFilePath } from '../utils/language';

export interface LocalAgentConfig {
  port: number;
  token: string;
  workspaceRoot: string;
  version?: string;
  platform?: string;
  nodeVersion?: string;
  wsEnabled?: boolean;
  ptyEnabled?: boolean;
  allowedCommands?: string[];
}

export interface ExecutionHooks {
  onStderr?: (chunk: string) => void;
  onPortDetected?: (port: number, url: string) => void;
}

export interface TerminalWriteApi {
  write: (data: string) => void;
  writeln: (data?: string) => void;
  clear: () => void;
}

export interface BrowserShellContext {
  projectName: string;
  workspaceMode: WorkspaceMode;
  files: ProjectFile[];
  cwd: string;
  setCwd: (nextCwd: string) => void;
  onCreateFile: (path: string) => Promise<void>;
  onCreateFolder: (path: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onSelectFile: (path: string) => void;
  onOpenPreview: () => void;
  agentConnected: boolean;
  containerReady?: boolean;
  isEmbeddedIframe?: boolean;
}

export const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  brightBlack: '\x1b[90m',
  brightRed: '\x1b[91m',
  brightGreen: '\x1b[92m',
  brightYellow: '\x1b[93m',
  brightBlue: '\x1b[94m',
  brightCyan: '\x1b[96m',
};

const NATIVE_ONLY_COMMANDS = new Set([
  'git', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'pip', 'pip3', 'pytest',
  'javac', 'java', 'gcc', 'g++', 'clang', 'clang++', 'php', 'tsc', 'vite',
  'cargo', 'rustc', 'go', 'docker', 'make', 'cmake', 'curl', 'wget', 'ssh',
]);

export const BROWSER_BUILTIN_COMMANDS = [
  'help', 'clear', 'pwd', 'ls', 'cd', 'cat', 'head', 'tail', 'wc',
  'grep', 'touch', 'mkdir', 'rm', 'echo', 'whoami', 'env',
  'node', 'js', 'python', 'python3', 'py', 'pip', 'pip3', 'open', 'preview',
];

/**
 * Shell-style tokenizer respecting single quotes, double quotes, and backslash escapes.
 */
export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escapeNext = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escapeNext) {
      current += ch;
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escapeNext = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

/**
 * Resolves a relative or absolute workspace path against cwd ('.' for project root).
 */
export function resolveWorkspacePath(cwd: string, target: string): string {
  const raw = target.trim();
  if (!raw || raw === '.') return cwd;
  if (raw === '/' || raw === '~') return '.';

  const baseParts = raw.startsWith('/') || raw.startsWith('~/')
    ? []
    : cwd === '.'
      ? []
      : cwd.split('/').filter(Boolean);

  const relParts = raw.replace(/^~?\/+/, '').split('/').filter(Boolean);
  const stack = [...baseParts];

  for (const part of relParts) {
    if (part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.length === 0 ? '.' : stack.join('/');
}

function getWorkspaceFolders(files: ProjectFile[]): Set<string> {
  const folders = new Set<string>(['.']);
  for (const file of files) {
    const parts = file.path.split('/');
    let acc = '';
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      folders.add(acc);
    }
  }
  return folders;
}

function writeMultiline(term: TerminalWriteApi, text: string, color?: string): void {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    if (color) {
      term.writeln(`${color}${line}${ANSI.reset}`);
    } else {
      term.writeln(line);
    }
  }
}

export async function executeBrowserShellCommand(
  rawLine: string,
  ctx: BrowserShellContext,
  term: TerminalWriteApi,
  hooks?: ExecutionHooks
): Promise<void> {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  const tokens = tokenizeCommand(trimmed);
  if (tokens.length === 0) return;

  const [cmd, ...args] = tokens;
  const folders = getWorkspaceFolders(ctx.files);

  switch (cmd) {
    case 'help': {
      term.writeln(`${ANSI.bold}${ANSI.cyan}Pituli Terminal${ANSI.reset}`);
      term.writeln('');
      term.writeln(`  ${ANSI.bold}Files${ANSI.reset}`);
      term.writeln(`    ${ANSI.cyan}ls [-l] [dir]${ANSI.reset}          List files and folders`);
      term.writeln(`    ${ANSI.cyan}cd <dir>${ANSI.reset}               Change directory`);
      term.writeln(`    ${ANSI.cyan}pwd${ANSI.reset}                    Print working directory`);
      term.writeln(`    ${ANSI.cyan}cat <file>${ANSI.reset}             Print file contents`);
      term.writeln(`    ${ANSI.cyan}head / tail <file>${ANSI.reset}     Show first or last lines (-n N)`);
      term.writeln(`    ${ANSI.cyan}grep <text> [file]${ANSI.reset}     Search text in workspace`);
      term.writeln(`    ${ANSI.cyan}wc <file>${ANSI.reset}              Count lines, words, and bytes`);
      term.writeln(`    ${ANSI.cyan}touch <file>${ANSI.reset}           Create a file`);
      term.writeln(`    ${ANSI.cyan}mkdir <dir>${ANSI.reset}            Create a folder`);
      term.writeln(`    ${ANSI.cyan}rm <file>${ANSI.reset}              Delete a file`);
      term.writeln(`    ${ANSI.cyan}open <file>${ANSI.reset}            Open file in editor`);
      term.writeln('');
      term.writeln(`  ${ANSI.bold}Run${ANSI.reset}`);
      term.writeln(`    ${ANSI.green}node <file.js>${ANSI.reset}         Run a JavaScript file`);
      term.writeln(`    ${ANSI.green}node -e "<code>"${ANSI.reset}       Run inline JavaScript`);
      term.writeln(`    ${ANSI.green}js <expr>${ANSI.reset}              Evaluate JavaScript expression`);
      term.writeln(`    ${ANSI.green}python <file.py>${ANSI.reset}       Run a Python 3 file`);
      term.writeln(`    ${ANSI.green}python -c "<code>"${ANSI.reset}     Run inline Python 3`);
      term.writeln(`    ${ANSI.green}preview${ANSI.reset}                Open live preview`);
      term.writeln('');
      term.writeln(`  ${ANSI.bold}Native CLI (git, npm, gcc, javac, php...)${ANSI.reset}`);
      term.writeln(`    Connect ${ANSI.yellow}Local Agent${ANSI.reset} to run system commands directly.`);
      return;
    }

    case 'clear': {
      term.clear();
      return;
    }

    case 'pwd': {
      term.writeln(ctx.cwd === '.' ? `/workspace/${ctx.projectName}` : `/workspace/${ctx.projectName}/${ctx.cwd}`);
      return;
    }

    case 'whoami': {
      term.writeln('pituli');
      return;
    }

    case 'env': {
      term.writeln(`IDE=Pituli`);
      term.writeln(`PROJECT=${ctx.projectName}`);
      term.writeln(`STORAGE=${ctx.workspaceMode}`);
      term.writeln(`FILES=${ctx.files.length}`);
      term.writeln(`LOCAL_AGENT=${ctx.agentConnected ? 'connected' : 'disconnected'}`);
      return;
    }

    case 'echo': {
      term.writeln(args.join(' '));
      return;
    }

    case 'preview': {
      ctx.onOpenPreview();
      term.writeln(`${ANSI.green}Preview opened.${ANSI.reset}`);
      return;
    }

    case 'open': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: open <file>${ANSI.reset}`);
        return;
      }
      const targetPath = resolveWorkspacePath(ctx.cwd, args[0]);
      const file = ctx.files.find((f) => f.path === targetPath);
      if (!file) {
        term.writeln(`${ANSI.red}open: ${args[0]}: No such file in workspace${ANSI.reset}`);
        return;
      }
      ctx.onSelectFile(file.path);
      term.writeln(`${ANSI.cyan}Opened ${file.path} in editor.${ANSI.reset}`);
      return;
    }

    case 'cd': {
      const target = args[0] || '.';
      const next = resolveWorkspacePath(ctx.cwd, target);
      if (!folders.has(next)) {
        const isFile = ctx.files.some((f) => f.path === next);
        if (isFile) {
          term.writeln(`${ANSI.red}cd: not a directory: ${target}${ANSI.reset}`);
        } else {
          term.writeln(`${ANSI.red}cd: no such directory: ${target}${ANSI.reset}`);
        }
        return;
      }
      ctx.setCwd(next);
      return;
    }

    case 'ls': {
      const longMode = args.some((a) => a.startsWith('-') && a.includes('l'));
      const pathArg = args.find((a) => !a.startsWith('-'));
      const dir = pathArg ? resolveWorkspacePath(ctx.cwd, pathArg) : ctx.cwd;

      // Single file target
      const exactFile = ctx.files.find((f) => f.path === dir);
      if (exactFile) {
        const bytes = new TextEncoder().encode(exactFile.content).length;
        if (longMode) {
          term.writeln(`${ANSI.brightBlack}-rw-r--r--${ANSI.reset}  ${String(bytes).padStart(7)}B  ${exactFile.language.padEnd(10)}  ${exactFile.path}`);
        } else {
          term.writeln(exactFile.path);
        }
        return;
      }

      if (!folders.has(dir)) {
        term.writeln(`${ANSI.red}ls: cannot access '${pathArg}': No such file or directory${ANSI.reset}`);
        return;
      }

      const prefix = dir === '.' ? '' : `${dir}/`;
      const childDirs = new Set<string>();
      const childFiles: ProjectFile[] = [];

      for (const file of ctx.files) {
        if (prefix && !file.path.startsWith(prefix)) continue;
        const remainder = prefix ? file.path.slice(prefix.length) : file.path;
        if (!remainder) continue;
        const slashIdx = remainder.indexOf('/');
        if (slashIdx === -1) {
          childFiles.push(file);
        } else {
          childDirs.add(remainder.slice(0, slashIdx));
        }
      }

      const sortedDirs = Array.from(childDirs).sort();
      const sortedFiles = childFiles.sort((a, b) => a.name.localeCompare(b.name));

      if (sortedDirs.length === 0 && sortedFiles.length === 0) {
        term.writeln(`${ANSI.brightBlack}(empty directory)${ANSI.reset}`);
        return;
      }

      if (longMode) {
        for (const d of sortedDirs) {
          term.writeln(`${ANSI.brightBlack}drwxr-xr-x${ANSI.reset}  ${'-'.padStart(8)}  ${'dir'.padEnd(10)}  ${ANSI.bold}${ANSI.blue}${d}/${ANSI.reset}`);
        }
        for (const f of sortedFiles) {
          const bytes = new TextEncoder().encode(f.content).length;
          term.writeln(`${ANSI.brightBlack}-rw-r--r--${ANSI.reset}  ${String(bytes).padStart(7)}B  ${f.language.padEnd(10)}  ${f.name}${f.dirty ? ` ${ANSI.yellow}*${ANSI.reset}` : ''}`);
        }
      } else {
        const entries = [
          ...sortedDirs.map((d) => `${ANSI.bold}${ANSI.blue}${d}/${ANSI.reset}`),
          ...sortedFiles.map((f) => `${f.name}${f.dirty ? `${ANSI.yellow}*${ANSI.reset}` : ''}`),
        ];
        term.writeln(entries.join('   '));
      }
      return;
    }

    case 'cat': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: cat <file>${ANSI.reset}`);
        return;
      }
      const targetPath = resolveWorkspacePath(ctx.cwd, args[0]);
      const file = ctx.files.find((f) => f.path === targetPath);
      if (!file) {
        term.writeln(`${ANSI.red}cat: ${args[0]}: No such file${ANSI.reset}`);
        return;
      }
      writeMultiline(term, file.content);
      return;
    }

    case 'head':
    case 'tail': {
      let count = 10;
      let fileArg = '';
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-n' && args[i + 1]) {
          const parsed = Number(args[i + 1]);
          if (Number.isInteger(parsed) && parsed > 0) count = parsed;
          i++;
        } else if (!args[i].startsWith('-')) {
          fileArg = args[i];
        }
      }
      if (!fileArg) {
        term.writeln(`${ANSI.red}usage: ${cmd} [-n lines] <file>${ANSI.reset}`);
        return;
      }
      const targetPath = resolveWorkspacePath(ctx.cwd, fileArg);
      const file = ctx.files.find((f) => f.path === targetPath);
      if (!file) {
        term.writeln(`${ANSI.red}${cmd}: ${fileArg}: No such file${ANSI.reset}`);
        return;
      }
      const allLines = file.content.split('\n');
      const slice = cmd === 'head' ? allLines.slice(0, count) : allLines.slice(-count);
      slice.forEach((l) => term.writeln(l));
      return;
    }

    case 'wc': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: wc <file>${ANSI.reset}`);
        return;
      }
      const targetPath = resolveWorkspacePath(ctx.cwd, args[0]);
      const file = ctx.files.find((f) => f.path === targetPath);
      if (!file) {
        term.writeln(`${ANSI.red}wc: ${args[0]}: No such file${ANSI.reset}`);
        return;
      }
      const lines = file.content ? file.content.split('\n').length : 0;
      const words = file.content.trim() ? file.content.trim().split(/\s+/).length : 0;
      const bytes = new TextEncoder().encode(file.content).length;
      term.writeln(`  ${lines} lines   ${words} words   ${bytes} bytes   ${file.path}`);
      return;
    }

    case 'grep': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: grep <pattern> [file]${ANSI.reset}`);
        return;
      }
      const pattern = args[0].toLowerCase();
      const scopeFiles = args[1]
        ? ctx.files.filter((f) => f.path === resolveWorkspacePath(ctx.cwd, args[1]))
        : ctx.files;

      if (args[1] && scopeFiles.length === 0) {
        term.writeln(`${ANSI.red}grep: ${args[1]}: No such file${ANSI.reset}`);
        return;
      }

      let matches = 0;
      for (const file of scopeFiles) {
        const lines = file.content.split('\n');
        lines.forEach((line, idx) => {
          if (line.toLowerCase().includes(pattern)) {
            matches++;
            if (matches <= 80) {
              term.writeln(
                `${ANSI.magenta}${file.path}${ANSI.reset}:${ANSI.green}${idx + 1}${ANSI.reset}: ${line.trim()}`
              );
            }
          }
        });
      }
      if (matches === 0) {
        term.writeln(`${ANSI.brightBlack}(no matches for "${args[0]}")${ANSI.reset}`);
      } else if (matches > 80) {
        term.writeln(`${ANSI.yellow}... ${matches - 80} more matches omitted${ANSI.reset}`);
      }
      return;
    }

    case 'touch': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: touch <file>${ANSI.reset}`);
        return;
      }
      const targetPath = normalizeFilePath(resolveWorkspacePath(ctx.cwd, args[0]));
      if (!targetPath || targetPath === '.') {
        term.writeln(`${ANSI.red}touch: invalid file path${ANSI.reset}`);
        return;
      }
      await ctx.onCreateFile(targetPath);
      term.writeln(`${ANSI.green}Created ${targetPath}${ANSI.reset}`);
      return;
    }

    case 'mkdir': {
      if (!args[0]) {
        term.writeln(`${ANSI.red}usage: mkdir <directory>${ANSI.reset}`);
        return;
      }
      const targetPath = normalizeFilePath(resolveWorkspacePath(ctx.cwd, args[0]));
      if (!targetPath || targetPath === '.') {
        term.writeln(`${ANSI.red}mkdir: invalid directory path${ANSI.reset}`);
        return;
      }
      await ctx.onCreateFolder(targetPath);
      term.writeln(`${ANSI.green}Created folder ${targetPath}/${ANSI.reset}`);
      return;
    }

    case 'rm': {
      const fileArg = args.find((a) => !a.startsWith('-'));
      if (!fileArg) {
        term.writeln(`${ANSI.red}usage: rm <file>${ANSI.reset}`);
        return;
      }
      const targetPath = resolveWorkspacePath(ctx.cwd, fileArg);
      const exists = ctx.files.some((f) => f.path === targetPath);
      if (!exists) {
        term.writeln(`${ANSI.red}rm: cannot remove '${fileArg}': No such file${ANSI.reset}`);
        return;
      }
      await ctx.onDeleteFile(targetPath);
      term.writeln(`${ANSI.yellow}Removed ${targetPath}${ANSI.reset}`);
      return;
    }

    case 'js':
    case 'node': {
      if (args.length === 0) {
        term.writeln(`${ANSI.yellow}usage: node <file.js>  |  node -e "console.log(2+2)"  |  js <expression>${ANSI.reset}`);
        return;
      }
      let code = '';
      if (cmd === 'js') {
        const expr = rawLine.trim().slice(2).trim();
        code = `console.log(${expr});`;
      } else if (args[0] === '-v' || args[0] === '--version') {
        term.writeln(`${ANSI.cyan}Pituli JS Runtime${ANSI.reset}`);
        term.writeln(`${ANSI.brightBlack}Connect Local Agent for native Node.js CLI.${ANSI.reset}`);
        return;
      } else if (args[0] === '-e' || args[0] === '--eval') {
        code = args.slice(1).join(' ');
      } else {
        const targetPath = resolveWorkspacePath(ctx.cwd, args[0]);
        const file = ctx.files.find((f) => f.path === targetPath);
        if (!file) {
          term.writeln(`${ANSI.red}node: cannot find module '${args[0]}' in workspace${ANSI.reset}`);
          return;
        }
        code = file.content;
      }

      const { logs } = await runJavaScriptInSandbox(code);
      if (logs.length === 0) {
        term.writeln(`${ANSI.brightBlack}(exited with no console output)${ANSI.reset}`);
      } else {
        for (const entry of logs) {
          const color = entry.level === 'stderr' ? ANSI.brightRed : entry.level === 'info' ? ANSI.yellow : undefined;
          writeMultiline(term, entry.text, color);
          if (entry.level === 'stderr') {
            hooks?.onStderr?.(entry.text);
          }
        }
      }
      return;
    }

    case 'py':
    case 'python':
    case 'python3': {
      if (args.length === 0) {
        term.writeln(`${ANSI.yellow}usage: python <file.py>  |  python -c "print(1+1)"  |  py <expression>${ANSI.reset}`);
        return;
      }
      let code = '';
      if (args[0] === '-V' || args[0] === '--version') {
        code = 'import sys; print("Python", sys.version.split()[0])';
      } else if (cmd === 'py') {
        const expr = rawLine.trim().slice(2).trim();
        code = `print(repr(${expr}))`;
      } else if (args[0] === '-c') {
        code = args.slice(1).join(' ');
      } else {
        const targetPath = resolveWorkspacePath(ctx.cwd, args[0]);
        const file = ctx.files.find((f) => f.path === targetPath);
        if (!file) {
          term.writeln(`${ANSI.red}${cmd}: can't open file '${args[0]}': No such file in workspace${ANSI.reset}`);
          return;
        }
        code = file.content;
      }

      const result = await runPythonInBrowser(
        code,
        ctx.files.map((f) => ({ path: f.path, content: f.content })),
        (status) => term.writeln(`${ANSI.brightBlack}[python] ${status}${ANSI.reset}`)
      );
      result.warnings.forEach((w) => term.writeln(`${ANSI.yellow}[notice] ${w}${ANSI.reset}`));
      result.stdout.forEach((line) => writeMultiline(term, line));
      result.stderr.forEach((line) => {
        writeMultiline(term, line, ANSI.brightRed);
        hooks?.onStderr?.(line);
      });
      term.writeln(`${ANSI.brightBlack}Completed in ${result.durationMs}ms${ANSI.reset}`);
      return;
    }

    case 'pip':
    case 'pip3': {
      if (args[0] !== 'install' || args.length < 2) {
        term.writeln(`${ANSI.yellow}usage: pip install <package> [package2 ...]${ANSI.reset}`);
        term.writeln(`${ANSI.brightBlack}Installs pure-Python and compatible scientific packages in browser Python.${ANSI.reset}`);
        return;
      }
      const pkgArgs = args.slice(1).filter((a) => !a.startsWith('-'));
      if (pkgArgs.length === 0) {
        term.writeln(`${ANSI.red}pip: specify at least one package name.${ANSI.reset}`);
        return;
      }
      const { installed, failed } = await installPythonPackages(pkgArgs, (status) =>
        term.writeln(`${ANSI.brightBlack}[pip] ${status}${ANSI.reset}`)
      );
      if (installed.length > 0) {
        term.writeln(`${ANSI.green}Installed: ${installed.join(', ')}${ANSI.reset}`);
      }
      for (const f of failed) {
        term.writeln(`${ANSI.brightRed}Failed '${f.name}': ${f.reason}${ANSI.reset}`);
      }
      return;
    }

    default: {
      if (cmd === 'npm' || cmd === 'npx' || cmd === 'vite' || cmd === 'tsc') {
        if (ctx.containerReady) {
          term.writeln(
            `${ANSI.cyan}Switch to the 'node-sh' terminal session in the right panel to run '${cmd}' inside the browser Node.js runtime.${ANSI.reset}`
          );
        } else if (ctx.isEmbeddedIframe) {
          term.writeln(
            `${ANSI.yellow}'${cmd}' cannot run inside an embedded preview iframe (browsers block SharedArrayBuffer here).${ANSI.reset}`
          );
          term.writeln(
            `${ANSI.cyan}Fix: Click "Open Standalone Tab" in the bar above to activate built-in Node.js/npm, or pair Local Agent.${ANSI.reset}`
          );
        } else {
          term.writeln(
            `${ANSI.yellow}'${cmd}' needs Cross-Origin Isolation (COOP/COEP headers) to boot the browser Node.js runtime.${ANSI.reset}`
          );
          term.writeln(
            `${ANSI.cyan}Fix: Click "Reload to Enable Node.js" above (or redeploy with vercel.json), or pair Local Agent.${ANSI.reset}`
          );
        }
        return;
      }
      if (NATIVE_ONLY_COMMANDS.has(cmd)) {
        term.writeln(
          `${ANSI.yellow}'${cmd}' is a native toolchain command and requires Local Agent.${ANSI.reset}`
        );
        if (ctx.agentConnected) {
          term.writeln(
            `${ANSI.cyan}Switch to a Local Agent terminal session to run '${cmd}'.${ANSI.reset}`
          );
        } else {
          term.writeln(
            `${ANSI.brightBlack}Open the Local Agent tab to connect your local machine.${ANSI.reset}`
          );
        }
        return;
      }
      term.writeln(`${ANSI.red}${cmd}: command not found.${ANSI.reset} Type ${ANSI.cyan}help${ANSI.reset} for commands.`);
    }
  }
}

/**
 * Executes a real command against the paired Pituli Local Runtime Agent (127.0.0.1)
 * with live NDJSON stdout/stderr streaming and AbortController support.
 */
export async function executeLocalAgentCommand(
  rawLine: string,
  agent: LocalAgentConfig,
  cwd: string,
  setCwd: (next: string) => void,
  term: TerminalWriteApi,
  signal: AbortSignal,
  hooks?: ExecutionHooks
): Promise<void> {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  const tokens = tokenizeCommand(trimmed);
  if (tokens.length === 0) return;

  const [command, ...args] = tokens;

  if (command === 'clear') {
    term.clear();
    return;
  }

  if (command === 'help') {
    term.writeln(`${ANSI.bold}${ANSI.green}Pituli Local Runtime Agent${ANSI.reset} (${ANSI.cyan}127.0.0.1:${agent.port}${ANSI.reset})`);
    term.writeln(`Authorized root: ${agent.workspaceRoot}`);
    if (agent.allowedCommands && agent.allowedCommands.length > 0) {
      term.writeln(`Allowed commands: ${agent.allowedCommands.join(', ')}, cd, clear`);
    }
    term.writeln(`Press ${ANSI.bold}Ctrl+C${ANSI.reset} at any time to terminate a running process.`);
    return;
  }

  if (command === 'cd') {
    const res = await fetch(`http://127.0.0.1:${agent.port}/exec`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agent.token}`,
      },
      body: JSON.stringify({ command: 'cd', args, cwd }),
      signal,
    });
    const data = (await res.json()) as { cwd?: string; error?: string };
    if (!res.ok) {
      term.writeln(`${ANSI.brightRed}${data.error || 'cd failed'}${ANSI.reset}`);
      return;
    }
    if (data.cwd) setCwd(data.cwd);
    return;
  }

  const res = await fetch(`http://127.0.0.1:${agent.port}/exec-stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${agent.token}`,
    },
    body: JSON.stringify({ command, args, cwd }),
    signal,
  });

  if (!res.ok) {
    let errMsg = `Agent rejected command (HTTP ${res.status}).`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload.error) errMsg = payload.error;
    } catch {
      // ignore parse errors
    }
    term.writeln(`${ANSI.brightRed}${errMsg}${ANSI.reset}`);
    return;
  }

  if (!res.body) {
    term.writeln(`${ANSI.brightRed}No response stream returned by Local Agent.${ANSI.reset}`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let lastExitCode = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nlIndex = buffer.indexOf('\n');
    while (nlIndex !== -1) {
      const line = buffer.slice(0, nlIndex).trim();
      buffer = buffer.slice(nlIndex + 1);
      if (line) {
        try {
          const evt = JSON.parse(line) as {
            type: 'stdout' | 'stderr' | 'exit' | 'port';
            data?: string;
            code?: number;
            port?: number;
            url?: string;
          };
          if (evt.type === 'stdout' && evt.data) {
            term.write(evt.data.replace(/\r?\n/g, '\r\n'));
          } else if (evt.type === 'stderr' && evt.data) {
            term.write(`${ANSI.brightRed}${evt.data.replace(/\r?\n/g, '\r\n')}${ANSI.reset}`);
            hooks?.onStderr?.(evt.data);
          } else if (evt.type === 'port' && evt.port && evt.url) {
            hooks?.onPortDetected?.(evt.port, evt.url);
          } else if (evt.type === 'exit') {
            lastExitCode = evt.code ?? 0;
          }
        } catch {
          // ignore malformed line
        }
      }
      nlIndex = buffer.indexOf('\n');
    }
  }

  if (lastExitCode !== 0) {
    term.writeln(`${ANSI.brightRed}[process exited with code ${lastExitCode}]${ANSI.reset}`);
  }
}

export async function connectLocalAgent(port: number, token: string): Promise<LocalAgentConfig> {
  const res = await fetch(`http://127.0.0.1:${port}/health`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    version?: string;
    workspaceRoot?: string;
    platform?: string;
    nodeVersion?: string;
    wsEnabled?: boolean;
    ptyEnabled?: boolean;
    allowedCommands?: string[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Local Agent authentication failed.');
  }
  return {
    port,
    token: token.trim(),
    version: data.version || '1.0.0',
    workspaceRoot: data.workspaceRoot || '.',
    platform: data.platform,
    nodeVersion: data.nodeVersion,
    wsEnabled: Boolean(data.wsEnabled),
    ptyEnabled: Boolean(data.ptyEnabled),
    allowedCommands: data.allowedCommands || [],
  };
}

/**
 * Opens an authenticated loopback WebSocket PTY connection to Pituli Local Runtime Agent v2.
 * Passes the 48-char pairing token via Sec-WebSocket-Protocol rather than URL query parameters.
 */
export function createLocalAgentWebSocket(agent: LocalAgentConfig): WebSocket {
  return new WebSocket(`ws://127.0.0.1:${agent.port}/ws/pty`, [`pituli-token.${agent.token}`]);
}

export async function fetchLocalRuntimes(agent: LocalAgentConfig): Promise<{ platform: string; runtimes: RuntimeInfo[] }> {
  const res = await fetch(`http://127.0.0.1:${agent.port}/runtimes`, {
    headers: { Authorization: `Bearer ${agent.token}` },
  });
  const data = (await res.json()) as { platform?: string; runtimes?: RuntimeInfo[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to detect local runtimes.');
  }
  return {
    platform: data.platform || agent.platform || 'unknown',
    runtimes: Array.isArray(data.runtimes) ? data.runtimes : [],
  };
}

export async function fetchLocalGitStatus(agent: LocalAgentConfig): Promise<LocalGitStatus> {
  const res = await fetch(`http://127.0.0.1:${agent.port}/git/status`, {
    headers: { Authorization: `Bearer ${agent.token}` },
  });
  const data = (await res.json()) as LocalGitStatus & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to read local Git status.');
  }
  return {
    isRepo: Boolean(data.isRepo),
    branch: data.branch || '',
    changes: Array.isArray(data.changes) ? data.changes : [],
  };
}

export async function fetchLocalGitDiff(agent: LocalAgentConfig, relPath?: string): Promise<string> {
  const query = relPath ? `?path=${encodeURIComponent(relPath)}` : '';
  const res = await fetch(`http://127.0.0.1:${agent.port}/git/diff${query}`, {
    headers: { Authorization: `Bearer ${agent.token}` },
  });
  const data = (await res.json()) as { diff?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load Git diff.');
  }
  return data.diff || '';
}

export async function commitLocalGit(
  agent: LocalAgentConfig,
  message: string,
  stageAll = true
): Promise<string> {
  const res = await fetch(`http://127.0.0.1:${agent.port}/git/commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${agent.token}`,
    },
    body: JSON.stringify({ message, stageAll }),
  });
  const data = (await res.json()) as { ok?: boolean; output?: string; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Git commit failed.');
  }
  return data.output || 'Committed cleanly.';
}
