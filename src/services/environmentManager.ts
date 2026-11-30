/**
 * Project Environment Analyzer & Manager.
 *
 * Inspects opened or imported project files to detect:
 * - package.json metadata, scripts, dependencies, and framework
 * - Package manager and lockfiles (npm primary; warns honestly for pnpm/yarn)
 * - Python project files and browser-compatibility warnings
 * - Other language manifests requiring Local Agent
 *
 * SECURITY RULE: Never auto-executes untrusted project scripts (preinstall/postinstall/dev)
 * without explicit user consent.
 */

import type { ProjectFile } from '../types/ide';
import { analyzePythonCompatibility, type PythonCompatibilityReport } from './pyodideRunner';

export type PackageManagerId = 'npm' | 'pnpm' | 'yarn';

export type EnvironmentLifecycleStatus =
  | 'idle'
  | 'unsupported'
  | 'booting'
  | 'mounting'
  | 'ready'
  | 'installing'
  | 'error';

export interface ProjectEnvironmentProfile {
  hasPackageJson: boolean;
  packageName: string | null;
  scripts: Record<string, string>;
  dependencyCount: number;
  devDependencyCount: number;
  totalDependencies: number;
  packageManager: PackageManagerId;
  lockfile: string | null;
  packageManagerNote: string | null;
  frameworkLabel: string | null;
  supportsBrowserNode: boolean;
  isPythonProject: boolean;
  pythonCompatibility: PythonCompatibilityReport | null;
  nativeOnlyLanguages: string[];
  recommendedInstallCommand: string | null;
  recommendedDevCommand: string | null;
  recommendedBuildCommand: string | null;
  recommendedTestCommand: string | null;
}

export interface EnvironmentState {
  status: EnvironmentLifecycleStatus;
  statusMessage: string;
  error: string | null;
  supported: boolean;
  isEmbeddedIframe: boolean;
  hasNodeModules: boolean;
  profile: ProjectEnvironmentProfile;
}

const NATIVE_MANIFEST_MAP: Array<{ pattern: RegExp; language: string }> = [
  { pattern: /(^|\/)pom\.xml$/i, language: 'Java (Maven)' },
  { pattern: /(^|\/)build\.gradle(\.kts)?$/i, language: 'Java (Gradle)' },
  { pattern: /(^|\/)cargo\.toml$/i, language: 'Rust (Cargo)' },
  { pattern: /(^|\/)go\.mod$/i, language: 'Go' },
  { pattern: /(^|\/)composer\.json$/i, language: 'PHP (Composer)' },
  { pattern: /(^|\/)cmakelists\.txt$/i, language: 'C/C++ (CMake)' },
];

export function analyzeProjectEnvironment(files: ProjectFile[]): ProjectEnvironmentProfile {
  const pkgFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  const pathsLower = new Set(files.map((f) => f.path.toLowerCase()));

  let packageName: string | null = null;
  let scripts: Record<string, string> = {};
  let dependencyCount = 0;
  let devDependencyCount = 0;
  let frameworkLabel: string | null = null;

  if (pkgFile) {
    try {
      const parsed = JSON.parse(pkgFile.content) as {
        name?: string;
        scripts?: Record<string, unknown>;
        dependencies?: Record<string, unknown>;
        devDependencies?: Record<string, unknown>;
      };
      packageName = typeof parsed.name === 'string' ? parsed.name : null;
      if (parsed.scripts && typeof parsed.scripts === 'object') {
        for (const [k, v] of Object.entries(parsed.scripts)) {
          if (typeof v === 'string') scripts[k] = v;
        }
      }
      const deps = parsed.dependencies && typeof parsed.dependencies === 'object' ? parsed.dependencies : {};
      const devDeps =
        parsed.devDependencies && typeof parsed.devDependencies === 'object' ? parsed.devDependencies : {};
      dependencyCount = Object.keys(deps).length;
      devDependencyCount = Object.keys(devDeps).length;

      const allDepNames = new Set([...Object.keys(deps), ...Object.keys(devDeps)]);
      if (allDepNames.has('vite') && allDepNames.has('react')) {
        frameworkLabel = 'React + Vite';
      } else if (allDepNames.has('vite')) {
        frameworkLabel = 'Vite';
      } else if (allDepNames.has('next')) {
        frameworkLabel = 'Next.js';
      } else if (allDepNames.has('react')) {
        frameworkLabel = 'React';
      } else if (allDepNames.has('express')) {
        frameworkLabel = 'Express / Node.js';
      } else {
        frameworkLabel = 'Node.js';
      }
    } catch {
      frameworkLabel = 'Node.js (invalid package.json)';
    }
  }

  let packageManager: PackageManagerId = 'npm';
  let lockfile: string | null = null;
  let packageManagerNote: string | null = null;

  if (pathsLower.has('pnpm-lock.yaml')) {
    packageManager = 'pnpm';
    lockfile = 'pnpm-lock.yaml';
    packageManagerNote = 'Detected pnpm-lock.yaml — npm is the default supported installer; you can install with npm install.';
  } else if (pathsLower.has('yarn.lock')) {
    packageManager = 'yarn';
    lockfile = 'yarn.lock';
    packageManagerNote = 'Detected yarn.lock — npm is the default supported installer; you can install with npm install.';
  } else if (pathsLower.has('package-lock.json')) {
    packageManager = 'npm';
    lockfile = 'package-lock.json';
  }

  const hasJsTsFiles = files.some((f) => /\.(js|jsx|ts|tsx|mjs|cjs)$/i.test(f.path));
  const isPythonProject = files.some(
    (f) => f.path.toLowerCase().endsWith('.py') || f.path.toLowerCase() === 'requirements.txt'
  );
  const pythonCompatibility = isPythonProject
    ? analyzePythonCompatibility(files.map((f) => ({ path: f.path, content: f.content })))
    : null;

  const nativeSet = new Set<string>();
  for (const file of files) {
    for (const rule of NATIVE_MANIFEST_MAP) {
      if (rule.pattern.test(file.path)) nativeSet.add(rule.language);
    }
    if (file.language === 'java') nativeSet.add('Java');
    if (file.language === 'c' || file.language === 'cpp') nativeSet.add('C/C++');
    if (file.language === 'php') nativeSet.add('PHP');
    if (file.language === 'go') nativeSet.add('Go');
    if (file.language === 'rust') nativeSet.add('Rust');
  }

  const totalDependencies = dependencyCount + devDependencyCount;
  const hasPackageJson = Boolean(pkgFile);
  const supportsBrowserNode = hasPackageJson || hasJsTsFiles;

  const recommendedInstallCommand = hasPackageJson && totalDependencies > 0 ? 'npm install' : null;
  const recommendedDevCommand = scripts.dev
    ? 'npm run dev'
    : scripts.start
      ? 'npm start'
      : null;
  const recommendedBuildCommand = scripts.build ? 'npm run build' : null;
  const recommendedTestCommand = scripts.test ? 'npm test' : null;

  return {
    hasPackageJson,
    packageName,
    scripts,
    dependencyCount,
    devDependencyCount,
    totalDependencies,
    packageManager,
    lockfile,
    packageManagerNote,
    frameworkLabel,
    supportsBrowserNode,
    isPythonProject,
    pythonCompatibility,
    nativeOnlyLanguages: Array.from(nativeSet),
    recommendedInstallCommand,
    recommendedDevCommand,
    recommendedBuildCommand,
    recommendedTestCommand,
  };
}
