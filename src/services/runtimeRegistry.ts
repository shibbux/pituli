/**
 * Modular multi-language runtime registry.
 * Clearly distinguishes runtimes that execute directly in the browser today
 * from native toolchains that require the optional Local Runtime Agent
 * until browser toolchains are integrated and verified.
 */

export type RuntimeExecutionMode = 'browser-container' | 'browser-python' | 'browser-preview' | 'local-agent-only';

export interface LanguageRuntimeAdapter {
  id: string;
  name: string;
  languages: string[];
  manifestFiles: string[];
  command: string;
  executionMode: RuntimeExecutionMode;
  browserExecutable: boolean;
  summary: string;
  supportedFeatures: string[];
  limitations: string[];
  futureToolchain?: string;
  installHint: {
    windows: string;
    macos: string;
    linux: string;
  };
}

export const LANGUAGE_RUNTIME_REGISTRY: LanguageRuntimeAdapter[] = [
  {
    id: 'node',
    name: 'Node.js / npm / npx',
    languages: ['javascript', 'typescript'],
    manifestFiles: ['package.json', 'package-lock.json'],
    command: 'node',
    executionMode: 'browser-container',
    browserExecutable: true,
    summary: 'Preconfigured in-browser Node.js environment with npm, npx, shell, and live dev servers.',
    supportedFeatures: [
      'npm install, npm run dev, npm run build, npm run test',
      'npx vite, node scripts, TypeScript compilation',
      'Live dev server ports and hot module reload',
    ],
    limitations: [
      'Requires browser Cross-Origin Isolation headers',
      'Native C/C++ Node addons (node-gyp) require Local Agent',
    ],
    installHint: {
      windows: 'winget install OpenJS.NodeJS.LTS',
      macos: 'brew install node',
      linux: 'sudo apt install nodejs npm',
    },
  },
  {
    id: 'python',
    name: 'Python 3',
    languages: ['python'],
    manifestFiles: ['requirements.txt', 'pyproject.toml'],
    command: 'python3',
    executionMode: 'browser-python',
    browserExecutable: true,
    summary: 'In-browser Python 3 runtime with standard library and compatible pure-Python / scientific packages.',
    supportedFeatures: [
      'Python 3 scripts and standard library modules',
      'Pure-Python packages and prebuilt scientific wheels (numpy, pandas, sympy, matplotlib, scipy)',
      'Multi-file relative imports inside workspace',
    ],
    limitations: [
      'Not a full native Linux Python environment',
      'No raw TCP sockets, web servers (uvicorn/flask.run), subprocess, or multiprocessing',
      'Native C/CUDA wheels (torch, tensorflow, cv2, psycopg2, tkinter) require Local Agent',
    ],
    installHint: {
      windows: 'winget install Python.Python.3.12',
      macos: 'brew install python',
      linux: 'sudo apt install python3 python3-pip',
    },
  },
  {
    id: 'java',
    name: 'Java (JDK)',
    languages: ['java'],
    manifestFiles: ['pom.xml', 'build.gradle', 'build.gradle.kts'],
    command: 'javac',
    executionMode: 'local-agent-only',
    browserExecutable: false,
    summary: 'Editing and diagnostics in browser; compiling and running requires Local Agent.',
    supportedFeatures: ['Code editing, syntax highlighting, and AI assistance'],
    limitations: ['In-browser JVM compilation is not active yet — use Local Agent to run javac/java/mvn'],
    futureToolchain: 'CheerpJ / TeaVM (planned modular adapter)',
    installHint: {
      windows: 'winget install EclipseAdoptium.Temurin.21.JDK',
      macos: 'brew install openjdk',
      linux: 'sudo apt install default-jdk',
    },
  },
  {
    id: 'c-cpp',
    name: 'C / C++',
    languages: ['c', 'cpp'],
    manifestFiles: ['CMakeLists.txt', 'Makefile'],
    command: 'gcc',
    executionMode: 'local-agent-only',
    browserExecutable: false,
    summary: 'Editing and diagnostics in browser; compiling with gcc/g++/clang requires Local Agent.',
    supportedFeatures: ['Code editing, syntax highlighting, and AI assistance'],
    limitations: ['In-browser C/C++ compilation is not active yet — use Local Agent'],
    futureToolchain: 'Clang / Emscripten / WASI SDK (planned modular adapter)',
    installHint: {
      windows: 'winget install MSYS2.MSYS2',
      macos: 'xcode-select --install',
      linux: 'sudo apt install build-essential',
    },
  },
  {
    id: 'php',
    name: 'PHP / Composer',
    languages: ['php'],
    manifestFiles: ['composer.json'],
    command: 'php',
    executionMode: 'local-agent-only',
    browserExecutable: false,
    summary: 'Editing and diagnostics in browser; PHP CLI and Composer require Local Agent.',
    supportedFeatures: ['Code editing, syntax highlighting, and AI assistance'],
    limitations: ['In-browser PHP execution is not active yet — use Local Agent'],
    futureToolchain: 'php-wasm / WordPress Playground runtime (planned modular adapter)',
    installHint: {
      windows: 'winget install PHP.PHP',
      macos: 'brew install php',
      linux: 'sudo apt install php-cli composer',
    },
  },
  {
    id: 'go',
    name: 'Go',
    languages: ['go'],
    manifestFiles: ['go.mod'],
    command: 'go',
    executionMode: 'local-agent-only',
    browserExecutable: false,
    summary: 'Editing and diagnostics in browser; go run / go build require Local Agent.',
    supportedFeatures: ['Code editing, syntax highlighting, and AI assistance'],
    limitations: ['In-browser Go compiler is not active yet — use Local Agent'],
    futureToolchain: 'TinyGo / Go WASI compiler (planned modular adapter)',
    installHint: {
      windows: 'winget install GoLang.Go',
      macos: 'brew install go',
      linux: 'sudo apt install golang-go',
    },
  },
  {
    id: 'rust',
    name: 'Rust (rustc / cargo)',
    languages: ['rust'],
    manifestFiles: ['Cargo.toml'],
    command: 'cargo',
    executionMode: 'local-agent-only',
    browserExecutable: false,
    summary: 'Editing and diagnostics in browser; cargo build / cargo run require Local Agent.',
    supportedFeatures: ['Code editing, syntax highlighting, and AI assistance'],
    limitations: ['In-browser Rust compilation is not active yet — use Local Agent'],
    futureToolchain: 'rustc / WASI target runner (planned modular adapter)',
    installHint: {
      windows: 'winget install Rustlang.Rustup',
      macos: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
      linux: 'curl --proto "=https" --tlsv1.2 -sSf https://sh.rustup.rs | sh',
    },
  },
];

export function findRuntimeAdapterForLanguage(language: string): LanguageRuntimeAdapter | undefined {
  return LANGUAGE_RUNTIME_REGISTRY.find((r) => r.languages.includes(language));
}
