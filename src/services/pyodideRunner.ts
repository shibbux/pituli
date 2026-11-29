/**
 * Lazy-loaded Pyodide (CPython WebAssembly) browser execution engine.
 * Loads Pyodide from the official jsDelivr CDN only when the developer clicks Run on Python code.
 */

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (options: { batched: (text: string) => void }) => void;
  setStderr: (options: { batched: (text: string) => void }) => void;
  FS: {
    writeFile: (path: string, data: string) => void;
    mkdirTree: (path: string) => void;
  };
}

declare global {
  interface Window {
    loadPyodide?: (config?: { indexURL?: string }) => Promise<PyodideInstance>;
  }
}

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let pyodidePromise: Promise<PyodideInstance> | null = null;

function loadPyodideScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.loadPyodide) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-pyodide="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Pyodide runtime script.')));
      return;
    }
    const script = document.createElement('script');
    script.src = `${PYODIDE_INDEX_URL}pyodide.js`;
    script.async = true;
    script.dataset.pyodide = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not reach Pyodide CDN. Check internet connection.'));
    document.head.appendChild(script);
  });
}

async function getPyodide(onStatus?: (msg: string) => void): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    onStatus?.('Loading Pyodide (CPython WebAssembly) into browser memory...');
    pyodidePromise = loadPyodideScript().then(async () => {
      if (!window.loadPyodide) throw new Error('Pyodide loader unavailable.');
      const instance = await window.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
      onStatus?.('Pyodide WebAssembly runtime ready.');
      return instance;
    });
  }
  return pyodidePromise;
}

export interface PythonRunResult {
  stdout: string[];
  stderr: string[];
  durationMs: number;
}

export async function runPythonInBrowser(
  code: string,
  siblingFiles: Array<{ path: string; content: string }> = [],
  onStatus?: (msg: string) => void
): Promise<PythonRunResult> {
  const start = performance.now();
  const stdout: string[] = [];
  const stderr: string[] = [];

  const pyodide = await getPyodide(onStatus);
  pyodide.setStdout({
    batched: (text: string) => stdout.push(text),
  });
  pyodide.setStderr({
    batched: (text: string) => stderr.push(text),
  });

  // Mount sibling Python/text project files into Pyodide virtual FS so relative imports work
  for (const f of siblingFiles) {
    try {
      const clean = f.path.replace(/^\/+/, '');
      const parts = clean.split('/');
      if (parts.length > 1) {
        pyodide.FS.mkdirTree(parts.slice(0, -1).join('/'));
      }
      pyodide.FS.writeFile(clean, f.content);
    } catch {
      // Ignore non-writable paths
    }
  }

  try {
    await pyodide.runPythonAsync(code);
  } catch (err) {
    stderr.push(err instanceof Error ? err.message : String(err));
  }

  return {
    stdout,
    stderr,
    durationMs: Math.round(performance.now() - start),
  };
}
