/**
 * Singleton modular Node.js browser container runtime powered by @webcontainer/api.
 *
 * Responsibilities:
 * - Verifies browser Cross-Origin Isolation (SharedArrayBuffer)
 * - Boots and manages the single page-scoped WebContainer instance
 * - Mounts nested ProjectFile[] trees with strict path sanitization
 * - Synchronizes editor writes, creates, renames, and deletes live for HMR hot reload
 * - Spawns real interactive `jsh` shells and standalone commands with real stdout/stderr/exit codes
 * - Listens to server-ready, port open/close, preview errors, and container errors
 */

import {
  WebContainer,
  configureAPIKey,
  type FileSystemTree,
  type DirectoryNode,
  type WebContainerProcess,
  type PreviewMessage,
} from '@webcontainer/api';
import type { ProjectFile } from '../types/ide';

export interface ContainerSupportCheck {
  supported: boolean;
  isEmbeddedIframe: boolean;
  crossOriginIsolated: boolean;
  reason?: string;
}

export interface ContainerServerEvent {
  port: number;
  url: string;
}

export interface ContainerPortEvent {
  port: number;
  type: 'open' | 'close';
  url: string;
}

export interface ContainerCommandResult {
  exitCode: number;
  output: string;
}

export interface ContainerRunHooks {
  onOutput?: (chunk: string) => void;
  cwd?: string;
  signal?: AbortSignal;
}

type ServerReadyCallback = (evt: ContainerServerEvent) => void;
type PortCallback = (evt: ContainerPortEvent) => void;
type PreviewErrorCallback = (message: PreviewMessage) => void;
type RuntimeErrorCallback = (message: string) => void;

const INVALID_SEGMENT_RE = /(^\.\.$|^\.$|\0)/;

/**
 * Sanitizes a workspace-relative path and rejects traversal attempts.
 */
export function sanitizeContainerPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!normalized) return null;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (INVALID_SEGMENT_RE.test(part)) return null;
  }
  return parts.join('/');
}

/**
 * Converts flat ProjectFile[] paths into a nested WebContainer FileSystemTree.
 */
export function filesToFileSystemTree(files: ProjectFile[]): FileSystemTree {
  const root: FileSystemTree = {};

  for (const file of files) {
    const clean = sanitizeContainerPath(file.path);
    if (!clean) continue;
    const parts = clean.split('/');
    let current: FileSystemTree = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      if (isLast) {
        current[part] = {
          file: {
            contents: file.content,
          },
        };
      } else {
        const existing = current[part];
        if (!existing || !('directory' in existing)) {
          const dirNode: DirectoryNode = { directory: {} };
          current[part] = dirNode;
        }
        current = (current[part] as DirectoryNode).directory;
      }
    }
  }

  return root;
}

class WebContainerRuntimeManager {
  private instance: WebContainer | null = null;
  private bootPromise: Promise<WebContainer> | null = null;
  private mountedProjectId: string | null = null;
  private mountedPackageJsonHash: string | null = null;
  private activePorts = new Map<number, string>();
  private apiKeyConfigured = false;

  private serverReadyListeners = new Set<ServerReadyCallback>();
  private portListeners = new Set<PortCallback>();
  private previewErrorListeners = new Set<PreviewErrorCallback>();
  private runtimeErrorListeners = new Set<RuntimeErrorCallback>();

  checkSupport(): ContainerSupportCheck {
    if (typeof window === 'undefined') {
      return {
        supported: false,
        isEmbeddedIframe: false,
        crossOriginIsolated: false,
        reason: 'Browser window is unavailable.',
      };
    }
    let isEmbeddedIframe = false;
    try {
      isEmbeddedIframe = window.self !== window.top;
    } catch {
      isEmbeddedIframe = true;
    }
    const isolated = Boolean(window.crossOriginIsolated) && typeof SharedArrayBuffer !== 'undefined';
    if (!isolated) {
      return {
        supported: false,
        isEmbeddedIframe,
        crossOriginIsolated: false,
        reason: isEmbeddedIframe
          ? 'Embedded preview frames block browser Node.js. Open Pituli in a standalone tab to run npm & Vite directly.'
          : 'Cross-Origin Isolation (COOP/COEP) is not active on this host yet. Reload the tab or deploy with vercel.json / _headers.',
      };
    }
    return {
      supported: true,
      isEmbeddedIframe,
      crossOriginIsolated: true,
    };
  }

  isBooted(): boolean {
    return this.instance !== null;
  }

  getActivePorts(): ContainerServerEvent[] {
    return Array.from(this.activePorts.entries()).map(([port, url]) => ({ port, url }));
  }

  async boot(): Promise<WebContainer> {
    const support = this.checkSupport();
    if (!support.supported) {
      throw new Error(support.reason || 'Browser Node.js runtime is not supported here.');
    }

    if (this.instance) return this.instance;
    if (this.bootPromise) return this.bootPromise;

    const optionalCommercialKey = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_WEBCONTAINER_API_KEY;
    if (optionalCommercialKey && !this.apiKeyConfigured) {
      try {
        configureAPIKey(optionalCommercialKey);
        this.apiKeyConfigured = true;
      } catch {
        // Ignore if already configured
      }
    }

    this.bootPromise = WebContainer.boot({
      coep: 'require-corp',
      workdirName: 'pituli-workspace',
      forwardPreviewErrors: true,
    })
      .then((wc) => {
        this.instance = wc;

        wc.on('server-ready', (port, url) => {
          this.activePorts.set(port, url);
          for (const cb of this.serverReadyListeners) {
            cb({ port, url });
          }
        });

        wc.on('port', (port, type, url) => {
          if (type === 'open') {
            this.activePorts.set(port, url);
          } else {
            this.activePorts.delete(port);
          }
          for (const cb of this.portListeners) {
            cb({ port, type, url });
          }
        });

        wc.on('preview-message', (msg) => {
          for (const cb of this.previewErrorListeners) {
            cb(msg);
          }
        });

        wc.on('error', ({ message }) => {
          for (const cb of this.runtimeErrorListeners) {
            cb(message);
          }
        });

        return wc;
      })
      .catch((err) => {
        this.bootPromise = null;
        throw err;
      });

    return this.bootPromise;
  }

  /**
   * Mounts a project cleanly into the container filesystem.
   * When switching to a different project, removes stale top-level entries first.
   */
  async mountProject(projectId: string, files: ProjectFile[]): Promise<{ preservedNodeModules: boolean }> {
    const wc = await this.boot();
    const pkgContent = files.find((f) => f.path === 'package.json')?.content ?? null;
    const isSameProject = this.mountedProjectId === projectId;
    const keepNodeModules = isSameProject && this.mountedPackageJsonHash === pkgContent;

    if (!isSameProject) {
      // Clear stale project entries from previous project
      try {
        const entries = await wc.fs.readdir('.');
        for (const entry of entries) {
          if (entry === '.' || entry === '..') continue;
          try {
            await wc.fs.rm(entry, { recursive: true, force: true });
          } catch {
            // Ignore locked entries
          }
        }
      } catch {
        // Fresh container directory
      }
    }

    const tree = filesToFileSystemTree(files);
    await wc.mount(tree);

    this.mountedProjectId = projectId;
    this.mountedPackageJsonHash = pkgContent;

    const hasDeps = await this.hasNodeModules();
    return { preservedNodeModules: keepNodeModules && hasDeps };
  }

  async hasNodeModules(): Promise<boolean> {
    if (!this.instance) return false;
    try {
      const entries = await this.instance.fs.readdir('node_modules');
      return entries.length > 0;
    } catch {
      return false;
    }
  }

  async syncFileWrite(path: string, content: string): Promise<void> {
    if (!this.instance) return;
    const clean = sanitizeContainerPath(path);
    if (!clean) return;
    const parts = clean.split('/');
    if (parts.length > 1) {
      await this.instance.fs.mkdir(parts.slice(0, -1).join('/'), { recursive: true });
    }
    await this.instance.fs.writeFile(clean, content);
    if (clean === 'package.json') {
      this.mountedPackageJsonHash = content;
    }
  }

  async syncCreateFolder(path: string): Promise<void> {
    if (!this.instance) return;
    const clean = sanitizeContainerPath(path);
    if (!clean) return;
    await this.instance.fs.mkdir(clean, { recursive: true });
  }

  async syncDeleteFile(path: string): Promise<void> {
    if (!this.instance) return;
    const clean = sanitizeContainerPath(path);
    if (!clean) return;
    try {
      await this.instance.fs.rm(clean, { recursive: true, force: true });
    } catch {
      // File may already be deleted
    }
  }

  async syncRenameFile(oldPath: string, newPath: string, content: string): Promise<void> {
    if (!this.instance) return;
    await this.syncFileWrite(newPath, content);
    await this.syncDeleteFile(oldPath);
  }

  async spawnShell(cols = 100, rows = 28): Promise<WebContainerProcess> {
    const wc = await this.boot();
    return wc.spawn('jsh', {
      terminal: {
        cols: Math.max(20, cols),
        rows: Math.max(8, rows),
      },
    });
  }

  async runCommand(
    command: string,
    args: string[] = [],
    hooks?: ContainerRunHooks
  ): Promise<ContainerCommandResult> {
    const wc = await this.boot();
    const proc = await wc.spawn(command, args, {
      cwd: hooks?.cwd,
      terminal: { cols: 100, rows: 28 },
    });

    const onAbort = () => {
      try {
        proc.kill();
      } catch {
        // ignore
      }
    };
    hooks?.signal?.addEventListener('abort', onAbort, { once: true });

    let combined = '';
    const reader = proc.output.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          combined += value;
          hooks?.onOutput?.(value);
        }
      }
    } finally {
      reader.releaseLock();
      hooks?.signal?.removeEventListener('abort', onAbort);
    }

    const exitCode = await proc.exit;
    return { exitCode, output: combined };
  }

  subscribeServerReady(cb: ServerReadyCallback): () => void {
    this.serverReadyListeners.add(cb);
    return () => this.serverReadyListeners.delete(cb);
  }

  subscribePort(cb: PortCallback): () => void {
    this.portListeners.add(cb);
    return () => this.portListeners.delete(cb);
  }

  subscribePreviewError(cb: PreviewErrorCallback): () => void {
    this.previewErrorListeners.add(cb);
    return () => this.previewErrorListeners.delete(cb);
  }

  subscribeRuntimeError(cb: RuntimeErrorCallback): () => void {
    this.runtimeErrorListeners.add(cb);
    return () => this.runtimeErrorListeners.delete(cb);
  }
}

export const webContainerRuntime = new WebContainerRuntimeManager();
