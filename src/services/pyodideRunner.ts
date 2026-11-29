/**
 * Lazy-loaded browser Python 3 execution engine with micropip package support
 * and explicit compatibility diagnostics.
 *
 * NOTE: This runs Python inside a browser sandbox, NOT a full native Linux Python environment.
 * Packages requiring raw TCP sockets, OS subprocesses, multiprocessing, GUI toolkits,
 * or non-WASM C/CUDA extensions require the optional Local Runtime Agent.
 */

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  loadPackage: (names: string | string[]) => Promise<void>;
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
let micropipLoaded = false;

export const BROWSER_PYTHON_BUILTIN_PACKAGES = new Set([
  'numpy',
  'pandas',
  'scipy',
  'matplotlib',
  'sympy',
  'scikit-learn',
  'sklearn',
  'pydantic',
  'beautifulsoup4',
  'bs4',
  'lxml',
  'pillow',
  'pil',
  'networkx',
  'pytest',
  'pyyaml',
  'yaml',
  'regex',
  'packaging',
  'micropip',
]);

export const BROWSER_PYTHON_UNSUPPORTED_PACKAGES: Record<string, string> = {
  torch: 'Requires native C++/CUDA bindings — run via Local Agent.',
  pytorch: 'Requires native C++/CUDA bindings — run via Local Agent.',
  tensorflow: 'Requires native C++/CUDA bindings — run via Local Agent.',
  cv2: 'OpenCV native C++ bindings are not supported in browser Python.',
  'opencv-python': 'OpenCV native C++ bindings are not supported in browser Python.',
  psycopg2: 'Requires native libpq and raw TCP sockets — run via Local Agent.',
  'psycopg2-binary': 'Requires native libpq and raw TCP sockets — run via Local Agent.',
  mysqlclient: 'Requires native C driver and raw TCP sockets — run via Local Agent.',
  pymongo: 'Requires raw TCP sockets — run via Local Agent.',
  redis: 'Requires raw TCP sockets — run via Local Agent.',
  uvicorn: 'Cannot bind native TCP server sockets inside browser Python.',
  gunicorn: 'Cannot bind native TCP server sockets inside browser Python.',
  fastapi: 'ASGI HTTP server sockets cannot listen in browser Python (pure logic imports work).',
  flask: 'HTTP server sockets (app.run) cannot listen in browser Python.',
  django: 'Full Django server and DB drivers require Local Agent.',
  tkinter: 'Desktop GUI toolkit is not available in browser Python.',
  pyqt5: 'Desktop GUI toolkit is not available in browser Python.',
  pygame: 'Native SDL desktop bindings are not supported in browser Python.',
  multiprocessing: 'OS process forking is unavailable in browser Python.',
  subprocess: 'OS subprocess spawning is unavailable in browser Python.',
  socket: 'Raw TCP/UDP sockets are blocked by the browser sandbox.',
  selenium: 'Browser driver automation requires Local Agent.',
  playwright: 'Browser driver automation requires Local Agent.',
};

export interface PythonCompatibilityReport {
  detectedPackages: string[];
  compatiblePackages: string[];
  unsupportedPackages: Array<{ name: string; reason: string }>;
  requirementsPackages: string[];
}

export function analyzePythonCompatibility(
  files: Array<{ path: string; content: string }>
): PythonCompatibilityReport {
  const detected = new Set<string>();
  const requirementsPackages: string[] = [];

  const reqFile = files.find((f) => f.path.toLowerCase() === 'requirements.txt');
  if (reqFile) {
    for (const rawLine of reqFile.content.split('\n')) {
      const cleaned = rawLine.split('#')[0].trim();
      if (!cleaned || cleaned.startsWith('-')) continue;
      const pkg = cleaned.split(/[=<>!~[\s;]/)[0].trim().toLowerCase();
      if (pkg) {
        requirementsPackages.push(pkg);
        detected.add(pkg);
      }
    }
  }

  const importRegex = /^\s*(?:from\s+([a-zA-Z0-9_]+)|import\s+([a-zA-Z0-9_]+))/gm;
  for (const file of files) {
    if (!file.path.toLowerCase().endsWith('.py')) continue;
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(file.content)) !== null) {
      const mod = (match[1] || match[2] || '').toLowerCase();
      if (mod) detected.add(mod);
    }
  }

  const compatiblePackages: string[] = [];
  const unsupportedPackages: Array<{ name: string; reason: string }> = [];

  for (const pkg of detected) {
    if (BROWSER_PYTHON_UNSUPPORTED_PACKAGES[pkg]) {
      unsupportedPackages.push({ name: pkg, reason: BROWSER_PYTHON_UNSUPPORTED_PACKAGES[pkg] });
    } else if (BROWSER_PYTHON_BUILTIN_PACKAGES.has(pkg)) {
      compatiblePackages.push(pkg);
    }
  }

  return {
    detectedPackages: Array.from(detected).sort(),
    compatiblePackages: compatiblePackages.sort(),
    unsupportedPackages,
    requirementsPackages,
  };
}

function loadPyodideScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.loadPyodide) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-pyodide="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Python runtime.')));
      return;
    }
    const script = document.createElement('script');
    script.src = `${PYODIDE_INDEX_URL}pyodide.js`;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.dataset.pyodide = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Python runtime. Check your internet connection.'));
    document.head.appendChild(script);
  });
}

async function getPyodide(onStatus?: (msg: string) => void): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    onStatus?.('Loading Python runtime...');
    pyodidePromise = loadPyodideScript().then(async () => {
      if (!window.loadPyodide) throw new Error('Python runtime unavailable.');
      const instance = await window.loadPyodide({ indexURL: PYODIDE_INDEX_URL });
      onStatus?.('Python runtime ready.');
      return instance;
    });
  }
  return pyodidePromise;
}

export interface PythonRunResult {
  stdout: string[];
  stderr: string[];
  durationMs: number;
  warnings: string[];
}

export async function installPythonPackages(
  packages: string[],
  onStatus?: (msg: string) => void
): Promise<{ installed: string[]; failed: Array<{ name: string; reason: string }> }> {
  const installed: string[] = [];
  const failed: Array<{ name: string; reason: string }> = [];
  const cleanPkgs = packages.map((p) => p.trim()).filter(Boolean);
  if (cleanPkgs.length === 0) return { installed, failed };

  const pyodide = await getPyodide(onStatus);
  if (!micropipLoaded) {
    onStatus?.('Loading Python package installer...');
    await pyodide.loadPackage('micropip');
    micropipLoaded = true;
  }

  for (const pkg of cleanPkgs) {
    const key = pkg.split(/[=<>!~[\s;]/)[0].toLowerCase();
    if (BROWSER_PYTHON_UNSUPPORTED_PACKAGES[key]) {
      failed.push({ name: pkg, reason: BROWSER_PYTHON_UNSUPPORTED_PACKAGES[key] });
      continue;
    }
    try {
      onStatus?.(`Installing ${pkg}...`);
      const safePkg = JSON.stringify(pkg);
      await pyodide.runPythonAsync(`import micropip\nawait micropip.install(${safePkg})`);
      installed.push(pkg);
    } catch (err) {
      failed.push({
        name: pkg,
        reason: err instanceof Error ? err.message : 'Package is not available as a browser-compatible wheel.',
      });
    }
  }

  return { installed, failed };
}

export async function runPythonInBrowser(
  code: string,
  siblingFiles: Array<{ path: string; content: string }> = [],
  onStatus?: (msg: string) => void
): Promise<PythonRunResult> {
  const start = performance.now();
  const stdout: string[] = [];
  const stderr: string[] = [];
  const warnings: string[] = [];

  const compat = analyzePythonCompatibility([{ path: '__active__.py', content: code }]);
  for (const unsup of compat.unsupportedPackages) {
    warnings.push(`Unsupported in browser Python: '${unsup.name}' — ${unsup.reason}`);
  }

  const pyodide = await getPyodide(onStatus);

  // Auto-load any prebuilt scientific packages referenced directly in imports
  const autoLoadable = compat.compatiblePackages.filter((p) => p !== 'micropip');
  if (autoLoadable.length > 0) {
    const mapImportToPkg: Record<string, string> = {
      sklearn: 'scikit-learn',
      bs4: 'beautifulsoup4',
      pil: 'pillow',
      yaml: 'pyyaml',
    };
    const toLoad = autoLoadable.map((p) => mapImportToPkg[p] || p);
    try {
      onStatus?.(`Loading Python packages: ${toLoad.join(', ')}...`);
      await pyodide.loadPackage(toLoad);
    } catch {
      // Let Python raise genuine ImportError if a package fails to load
    }
  }

  pyodide.setStdout({
    batched: (text: string) => stdout.push(text),
  });
  pyodide.setStderr({
    batched: (text: string) => stderr.push(text),
  });

  // Mount sibling Python/text project files into virtual FS so relative imports work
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
    warnings,
  };
}
