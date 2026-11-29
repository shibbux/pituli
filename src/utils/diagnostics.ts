import type { ProblemItem, ProjectFile } from '../types/ide';
import { createSafeId } from './language';

/**
 * Strips ANSI escape sequences from terminal output before parsing errors or ports.
 */
export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
}

/**
 * Matches a parsed raw file reference against real files in the active workspace.
 */
function matchWorkspacePath(rawFile: string, files: ProjectFile[]): string {
  const cleaned = rawFile.replace(/\\/g, '/').replace(/^\.\//, '');
  const exact = files.find((f) => f.path === cleaned || f.name === cleaned);
  if (exact) return exact.path;
  const suffix = files.find((f) => cleaned.endsWith(`/${f.path}`) || cleaned.endsWith(f.path));
  return suffix ? suffix.path : cleaned;
}

/**
 * Parses real runtime errors, compiler diagnostics, and stack traces from JS/TS, Python,
 * GCC/Clang, Java, Go, and Rust into structured Problems items with file & line references.
 */
export function parseProblemsFromOutput(
  rawText: string,
  source: ProblemItem['source'],
  files: ProjectFile[],
  fallbackFilePath?: string
): ProblemItem[] {
  const clean = stripAnsi(rawText);
  const lines = clean.split(/\r?\n/);
  const found: ProblemItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: Omit<ProblemItem, 'id' | 'timestamp'>) => {
    const key = `${item.filePath}:${item.line}:${item.message.slice(0, 80)}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({
      ...item,
      id: createSafeId('prob'),
      timestamp: Date.now(),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // 1. Python traceback: File "main.py", line 14, in <module>
    const pyMatch = line.match(/File\s+"([^"]+)",\s+line\s+(\d+)/);
    if (pyMatch) {
      const nextErr = lines
        .slice(i + 1)
        .reverse()
        .find((l) => /Error:|Exception:/.test(l))
        ?.trim();
      pushUnique({
        source,
        severity: 'error',
        filePath: matchWorkspacePath(pyMatch[1], files),
        line: Number(pyMatch[2]),
        message: nextErr || line,
        rawTrace: clean.slice(0, 2000),
      });
      continue;
    }

    // 2. TypeScript / GCC / Clang / Go / Vite style: path/file.ts:12:5: error: ... or path/file.ts(12,5): error TS...
    const compilerMatch = line.match(
      /^([a-zA-Z0-9_./\\-]+\.(?:ts|tsx|js|jsx|mjs|cjs|c|cpp|cc|h|hpp|go|rs|java|php|py))(?::(\d+)(?::(\d+))?|\((\d+),(\d+)\))\s*[:-]?\s*(error|warning|fatal error|SyntaxError|TypeError|ReferenceError)?\s*[:-]?\s*(.+)$/i
    );
    if (compilerMatch) {
      const fileRef = compilerMatch[1];
      const lineNum = Number(compilerMatch[2] || compilerMatch[4] || 1);
      const colNum = Number(compilerMatch[3] || compilerMatch[5] || 1);
      const sevRaw = (compilerMatch[6] || '').toLowerCase();
      const msg = compilerMatch[7]?.trim() || line;
      pushUnique({
        source: source === 'terminal' ? 'compiler' : source,
        severity: sevRaw.includes('warn') ? 'warning' : 'error',
        filePath: matchWorkspacePath(fileRef, files),
        line: lineNum,
        column: colNum,
        message: msg,
        rawTrace: clean.slice(0, 2000),
      });
      continue;
    }

    // 3. Rust arrow pointer: --> src/main.rs:14:9
    const rustMatch = line.match(/^-->\s+([^:]+):(\d+):(\d+)/);
    if (rustMatch) {
      const prevErr = lines[i - 1]?.trim() || 'Rust compiler diagnostic';
      pushUnique({
        source: 'compiler',
        severity: prevErr.toLowerCase().startsWith('warning') ? 'warning' : 'error',
        filePath: matchWorkspacePath(rustMatch[1], files),
        line: Number(rustMatch[2]),
        column: Number(rustMatch[3]),
        message: prevErr,
        rawTrace: clean.slice(0, 2000),
      });
      continue;
    }

    // 4. Preview/JS generic error with "(line 12)"
    const jsLineMatch = line.match(/(.+?)\s*\(line\s+(\d+)\)/i);
    if (jsLineMatch && (source === 'preview' || /error|exception/i.test(line))) {
      pushUnique({
        source,
        severity: 'error',
        filePath: fallbackFilePath || 'index.html',
        line: Number(jsLineMatch[2]),
        message: jsLineMatch[1].trim(),
        rawTrace: clean.slice(0, 2000),
      });
      continue;
    }
  }

  // Fallback: if stderr contained an error/exception without a structured file:line, still surface it
  if (
    found.length === 0 &&
    /(ReferenceError|TypeError|SyntaxError|RangeError|Traceback|Error:|Exception:|FATAL)/i.test(clean)
  ) {
    const summaryLine =
      lines.find((l) => /(Error|Exception|FATAL)/i.test(l))?.trim() || lines[0]?.trim() || clean.slice(0, 180);
    pushUnique({
      source,
      severity: 'error',
      filePath: fallbackFilePath || 'workspace',
      line: 1,
      message: summaryLine.slice(0, 240),
      rawTrace: clean.slice(0, 2000),
    });
  }

  return found;
}

/**
 * Extracts localhost dev server URLs/ports announced by Vite, Next, React, Node, Python, PHP, Go, etc.
 */
export function detectLocalhostUrls(rawText: string): Array<{ port: number; url: string }> {
  const clean = stripAnsi(rawText);
  const results: Array<{ port: number; url: string }> = [];
  const seenPorts = new Set<number>();

  const regex = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})(?:\/[^\s'"<>]*)?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(clean)) !== null) {
    const port = Number(match[1]);
    if (port >= 80 && port <= 65535 && port !== 43120 && !seenPorts.has(port)) {
      seenPorts.add(port);
      results.push({ port, url: `http://127.0.0.1:${port}` });
    }
  }

  return results;
}
