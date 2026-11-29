import type { ProjectFile } from '../types/ide';

export type ExecutionSupport =
  | { kind: 'web-preview'; label: string; detail: string }
  | { kind: 'js-sandbox'; label: string; detail: string }
  | { kind: 'pyodide'; label: string; detail: string }
  | { kind: 'local-agent'; label: string; detail: string };

const EXT_TO_LANG: Record<string, string> = {
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  json: 'json',
  jsonc: 'json',
  md: 'markdown',
  markdown: 'markdown',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  php: 'php',
  go: 'go',
  rs: 'rust',
  sql: 'sql',
  xml: 'xml',
  svg: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  env: 'ini',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  ps1: 'powershell',
  dockerfile: 'dockerfile',
  gradle: 'groovy',
  txt: 'plaintext',
};

const EXACT_FILENAME_TO_LANG: Record<string, string> = {
  dockerfile: 'dockerfile',
  makefile: 'shell',
  'cargo.toml': 'ini',
  'go.mod': 'plaintext',
  'go.sum': 'plaintext',
  'requirements.txt': 'plaintext',
  'pom.xml': 'xml',
  'composer.json': 'json',
  'package.json': 'json',
  'tsconfig.json': 'json',
  'pyproject.toml': 'ini',
};

export function detectLanguageFromPath(filePath: string): string {
  const base = (filePath.split('/').pop() || filePath).toLowerCase();
  if (EXACT_FILENAME_TO_LANG[base]) return EXACT_FILENAME_TO_LANG[base];
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx === -1) return 'plaintext';
  const ext = base.slice(dotIdx + 1).toLowerCase();
  return EXT_TO_LANG[ext] || 'plaintext';
}

export function getExecutionSupport(language: string): ExecutionSupport {
  switch (language) {
    case 'html':
    case 'css':
    case 'scss':
      return {
        kind: 'web-preview',
        label: 'Live Sandboxed Preview',
        detail: 'Renders inside an isolated browser iframe with live console capture.',
      };
    case 'javascript':
    case 'typescript':
      return {
        kind: 'js-sandbox',
        label: 'Browser JS Sandbox / Local Agent',
        detail: 'Pure JS runs in the browser sandbox or HTML preview; Node.js, TypeScript, React, and Vite run natively via the Pituli Local Agent.',
      };
    case 'python':
      return {
        kind: 'pyodide',
        label: 'Browser Python (Pyodide) / Local Agent',
        detail: 'Runs directly in your browser via Pyodide WebAssembly, or natively with pip packages via the Pituli Local Agent.',
      };
    default:
      return {
        kind: 'local-agent',
        label: 'Full Editing + Local Agent Execution',
        detail: 'Full syntax highlighting, diagnostics, and AI diff support in-browser. Pair the Pituli Local Runtime Agent to compile & execute natively.',
      };
  }
}

export interface DetectedProjectManifest {
  kind: 'node' | 'python' | 'java-maven' | 'rust' | 'php' | 'go';
  filePath: string;
  label: string;
  suggestedCommands: Array<{ label: string; command: string }>;
}

/**
 * Inspects real workspace files (package.json, requirements.txt, pom.xml, Cargo.toml, composer.json, go.mod)
 * to surface authentic project configuration details and quick runnable commands for Local Agent execution.
 */
export function detectProjectManifests(files: ProjectFile[]): DetectedProjectManifest[] {
  const manifests: DetectedProjectManifest[] = [];
  const byLowerPath = new Map<string, ProjectFile>();
  for (const f of files) {
    byLowerPath.set(f.path.toLowerCase(), f);
  }

  const pkg = byLowerPath.get('package.json');
  if (pkg) {
    const cmds: Array<{ label: string; command: string }> = [
      { label: 'Install dependencies', command: 'npm install' },
    ];
    try {
      const parsed = JSON.parse(pkg.content) as { scripts?: Record<string, string> };
      if (parsed.scripts && typeof parsed.scripts === 'object') {
        for (const scriptName of Object.keys(parsed.scripts).slice(0, 5)) {
          cmds.push({ label: `npm run ${scriptName}`, command: `npm run ${scriptName}` });
        }
      }
    } catch {
      // Malformed package.json — still show npm install
    }
    manifests.push({
      kind: 'node',
      filePath: pkg.path,
      label: 'Node.js / JS / TS (package.json)',
      suggestedCommands: cmds,
    });
  }

  const reqs = byLowerPath.get('requirements.txt') || byLowerPath.get('pyproject.toml');
  if (reqs) {
    manifests.push({
      kind: 'python',
      filePath: reqs.path,
      label: `Python (${reqs.name})`,
      suggestedCommands:
        reqs.name.toLowerCase() === 'requirements.txt'
          ? [
              { label: 'Install requirements', command: 'pip install -r requirements.txt' },
              { label: 'Run main.py', command: 'python3 main.py' },
            ]
          : [{ label: 'Install editable package', command: 'pip install -e .' }],
    });
  }

  const pom = byLowerPath.get('pom.xml');
  if (pom) {
    manifests.push({
      kind: 'java-maven',
      filePath: pom.path,
      label: 'Java Maven (pom.xml)',
      suggestedCommands: [
        { label: 'Compile', command: 'mvn compile' },
        { label: 'Run tests', command: 'mvn test' },
      ],
    });
  }

  const cargo = byLowerPath.get('cargo.toml');
  if (cargo) {
    manifests.push({
      kind: 'rust',
      filePath: cargo.path,
      label: 'Rust Cargo (Cargo.toml)',
      suggestedCommands: [
        { label: 'Build', command: 'cargo build' },
        { label: 'Run', command: 'cargo run' },
        { label: 'Test', command: 'cargo test' },
      ],
    });
  }

  const composer = byLowerPath.get('composer.json');
  if (composer) {
    manifests.push({
      kind: 'php',
      filePath: composer.path,
      label: 'PHP Composer (composer.json)',
      suggestedCommands: [
        { label: 'Install dependencies', command: 'composer install' },
        { label: 'Start PHP dev server', command: 'php -S 127.0.0.1:8000' },
      ],
    });
  }

  const gomod = byLowerPath.get('go.mod');
  if (gomod) {
    manifests.push({
      kind: 'go',
      filePath: gomod.path,
      label: 'Go Module (go.mod)',
      suggestedCommands: [
        { label: 'Tidy modules', command: 'go mod tidy' },
        { label: 'Run', command: 'go run .' },
        { label: 'Test', command: 'go test ./...' },
      ],
    });
  }

  return manifests;
}

/**
 * Returns the recommended native run command for a single source file when Local Agent is paired.
 */
export function getNativeRunCommandForFile(file: ProjectFile): string | null {
  const path = file.path;
  switch (file.language) {
    case 'javascript':
      return `node "${path}"`;
    case 'typescript':
      return `npx tsx "${path}"`;
    case 'python':
      return `python3 "${path}"`;
    case 'c': {
      const out = file.name.replace(/\.c$/i, '') || 'a.out';
      return `gcc "${path}" -o "${out}" && ./"${out}"`;
    }
    case 'cpp': {
      const out = file.name.replace(/\.(cpp|cc|cxx)$/i, '') || 'a.out';
      return `g++ "${path}" -o "${out}" && ./"${out}"`;
    }
    case 'java': {
      const className = file.name.replace(/\.java$/i, '');
      return `javac "${path}" && java ${className}`;
    }
    case 'php':
      return `php "${path}"`;
    case 'go':
      return `go run "${path}"`;
    case 'rust': {
      const out = file.name.replace(/\.rs$/i, '') || 'main';
      return `rustc "${path}" -o "${out}" && ./"${out}"`;
    }
    default:
      return null;
  }
}

export function createSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function normalizeFilePath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getFileNameFromPath(filePath: string): string {
  const parts = filePath.split('/');
  return parts[parts.length - 1] || filePath;
}
