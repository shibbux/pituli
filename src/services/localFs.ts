import type { ProjectFile, ProjectRecord } from '../types/ide';
import { createSafeId, detectLanguageFromPath, getFileNameFromPath, normalizeFilePath } from '../utils/language';

// Minimal TypeScript augmentations for File System Access API
export interface FSHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

export interface ExtendedFileHandle extends FileSystemFileHandle {
  queryPermission?: (desc?: FSHandlePermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: FSHandlePermissionDescriptor) => Promise<PermissionState>;
}

export interface ExtendedDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: FSHandlePermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (desc?: FSHandlePermissionDescriptor) => Promise<PermissionState>;
}

export interface LocalFolderSession {
  writeCapability: 'direct' | 'fallback';
  rootHandle?: ExtendedDirectoryHandle;
  fileHandles: Map<string, ExtendedFileHandle>;
  project: ProjectRecord;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '__pycache__',
  '.venv',
  'venv',
  '.DS_Store',
]);

const MAX_FILE_SIZE_BYTES = 512 * 1024; // 512 KB text file safety cap
const MAX_FILES_SCAN = 250;

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

/**
 * Chromium blocks showDirectoryPicker() inside cross-origin iframes (like embedded previews).
 * Detecting this synchronously lets us trigger the native <input webkitdirectory> folder picker
 * inside the exact same user click gesture.
 */
export function isRunningInCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self === window.top) return false;
    void window.top?.location.origin;
    return false;
  } catch {
    return true;
  }
}

export function canUseDirectFileSystemAccess(): boolean {
  return isFileSystemAccessSupported() && !isRunningInCrossOriginIframe();
}

export async function verifyDirectoryPermission(
  handle: ExtendedDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite'
): Promise<boolean> {
  if (handle.queryPermission) {
    const current = await handle.queryPermission({ mode });
    if (current === 'granted') return true;
  }
  if (handle.requestPermission) {
    const requested = await handle.requestPermission({ mode });
    return requested === 'granted';
  }
  return true;
}

function isLikelyTextFile(name: string): boolean {
  const binaryExts =
    /\.(png|jpg|jpeg|gif|webp|ico|pdf|zip|tar|gz|woff|woff2|ttf|eot|mp4|mp3|wav|exe|dll|so|dylib|pyc|class|jar)$/i;
  return !binaryExts.test(name);
}

async function scanDirectoryRecursive(
  dirHandle: ExtendedDirectoryHandle,
  prefix: string,
  files: ProjectFile[],
  fileHandles: Map<string, ExtendedFileHandle>
): Promise<void> {
  for await (const entry of dirHandle.values()) {
    if (files.length >= MAX_FILES_SCAN) break;
    if (IGNORED_DIRS.has(entry.name)) continue;

    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      await scanDirectoryRecursive(entry as ExtendedDirectoryHandle, relPath, files, fileHandles);
    } else if (entry.kind === 'file' && isLikelyTextFile(entry.name)) {
      const fh = entry as ExtendedFileHandle;
      try {
        const file = await fh.getFile();
        if (file.size > MAX_FILE_SIZE_BYTES) continue;
        const content = await file.text();
        fileHandles.set(relPath, fh);
        files.push({
          id: createSafeId('lfile'),
          path: relPath,
          name: entry.name,
          language: detectLanguageFromPath(relPath),
          content,
          updatedAt: file.lastModified || Date.now(),
        });
      } catch {
        // Skip unreadable files gracefully
      }
    }
  }
}

export async function openLocalFolderWorkspace(): Promise<LocalFolderSession> {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      'Your browser does not support the File System Access API. Using compatible local folder picker instead.'
    );
  }

  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<ExtendedDirectoryHandle>;
    }
  ).showDirectoryPicker;

  const rootHandle = await picker({ mode: 'readwrite' });
  const granted = await verifyDirectoryPermission(rootHandle, 'readwrite');
  if (!granted) {
    throw new Error('Write permission was not granted for the selected folder.');
  }

  const files: ProjectFile[] = [];
  const fileHandles = new Map<string, ExtendedFileHandle>();
  await scanDirectoryRecursive(rootHandle, '', files, fileHandles);
  files.sort((a, b) => a.path.localeCompare(b.path));

  const now = Date.now();
  const project: ProjectRecord = {
    id: createSafeId('local'),
    name: rootHandle.name,
    description: 'Connected local computer folder (direct disk read/write — never auto-uploaded).',
    mode: 'local',
    template: 'custom',
    files,
    createdAt: now,
    updatedAt: now,
  };

  return { writeCapability: 'direct', rootHandle, fileHandles, project };
}

/**
 * Compatible local folder loader using <input type="file" webkitdirectory>.
 * Works inside cross-origin iframes (such as preview sandboxes) as well as Firefox & Safari.
 */
export async function openLocalFolderFromFileList(fileList: FileList): Promise<LocalFolderSession> {
  const allFiles = Array.from(fileList);
  if (allFiles.length === 0) {
    throw new Error('No files were found in the selected folder.');
  }

  const firstRel = (allFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Local Folder';

  const files: ProjectFile[] = [];
  for (const file of allFiles) {
    if (files.length >= MAX_FILES_SCAN) break;
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const segments = rawRel.split('/').filter(Boolean);
    if (segments.some((seg) => IGNORED_DIRS.has(seg))) continue;
    if (!isLikelyTextFile(file.name)) continue;
    if (file.size > MAX_FILE_SIZE_BYTES) continue;

    // Strip the outer selected folder name so paths match File System Access API format
    const stripped = segments.length > 1 ? segments.slice(1).join('/') : segments[0];
    const normPath = normalizeFilePath(stripped);
    if (!normPath) continue;

    try {
      const content = await file.text();
      files.push({
        id: createSafeId('lfile'),
        path: normPath,
        name: getFileNameFromPath(normPath),
        language: detectLanguageFromPath(normPath),
        content,
        updatedAt: file.lastModified || Date.now(),
      });
    } catch {
      // Skip unreadable file
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const now = Date.now();
  const project: ProjectRecord = {
    id: createSafeId('local'),
    name: folderName,
    description:
      'Local computer folder opened in safe browser mode (stays on your device; export ZIP or download files to save back to disk).',
    mode: 'local',
    template: 'custom',
    files,
    createdAt: now,
    updatedAt: now,
  };

  return {
    writeCapability: 'fallback',
    fileHandles: new Map(),
    project,
  };
}

async function resolveParentDirectory(
  rootHandle: ExtendedDirectoryHandle,
  filePath: string,
  createDirs: boolean
): Promise<{ parentDir: ExtendedDirectoryHandle; fileName: string }> {
  const norm = normalizeFilePath(filePath);
  const parts = norm.split('/');
  const fileName = parts.pop();
  if (!fileName) throw new Error('Invalid file path.');

  let current = rootHandle;
  for (const seg of parts) {
    current = (await current.getDirectoryHandle(seg, { create: createDirs })) as ExtendedDirectoryHandle;
  }
  return { parentDir: current, fileName };
}

export async function writeLocalFile(
  session: LocalFolderSession,
  filePath: string,
  content: string
): Promise<void> {
  if (session.writeCapability !== 'direct' || !session.rootHandle) return;
  const granted = await verifyDirectoryPermission(session.rootHandle, 'readwrite');
  if (!granted) {
    throw new Error('Local folder permission expired. Please re-authorize access.');
  }
  const norm = normalizeFilePath(filePath);
  let handle = session.fileHandles.get(norm);
  if (!handle) {
    const { parentDir, fileName } = await resolveParentDirectory(session.rootHandle, norm, true);
    handle = (await parentDir.getFileHandle(fileName, { create: true })) as ExtendedFileHandle;
    session.fileHandles.set(norm, handle);
  }
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function createLocalFolder(
  session: LocalFolderSession,
  folderPath: string
): Promise<void> {
  if (session.writeCapability !== 'direct' || !session.rootHandle) return;
  const granted = await verifyDirectoryPermission(session.rootHandle, 'readwrite');
  if (!granted) throw new Error('Local folder permission expired.');
  const norm = normalizeFilePath(folderPath);
  let current = session.rootHandle;
  for (const seg of norm.split('/')) {
    if (!seg) continue;
    current = (await current.getDirectoryHandle(seg, { create: true })) as ExtendedDirectoryHandle;
  }
}

export async function deleteLocalFile(
  session: LocalFolderSession,
  filePath: string
): Promise<void> {
  if (session.writeCapability !== 'direct' || !session.rootHandle) return;
  const granted = await verifyDirectoryPermission(session.rootHandle, 'readwrite');
  if (!granted) throw new Error('Local folder permission expired.');
  const norm = normalizeFilePath(filePath);
  const { parentDir, fileName } = await resolveParentDirectory(session.rootHandle, norm, false);
  await parentDir.removeEntry(fileName, { recursive: false });
  session.fileHandles.delete(norm);
}

export async function renameLocalFile(
  session: LocalFolderSession,
  oldPath: string,
  newPath: string,
  content: string
): Promise<ProjectFile> {
  if (session.writeCapability === 'direct' && session.rootHandle) {
    await writeLocalFile(session, newPath, content);
    if (normalizeFilePath(oldPath) !== normalizeFilePath(newPath)) {
      try {
        await deleteLocalFile(session, oldPath);
      } catch {
        // Old entry may already be gone
      }
    }
  }
  return {
    id: createSafeId('lfile'),
    path: normalizeFilePath(newPath),
    name: getFileNameFromPath(normalizeFilePath(newPath)),
    language: detectLanguageFromPath(newPath),
    content,
    updatedAt: Date.now(),
  };
}
