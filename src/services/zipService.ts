import JSZip from 'jszip';
import type { ProjectFile, ProjectRecord } from '../types/ide';
import { createSafeId, detectLanguageFromPath, getFileNameFromPath, normalizeFilePath } from '../utils/language';

const IGNORED_SEGMENTS = ['node_modules/', '.git/', '__MACOSX/', '.DS_Store'];
const BINARY_EXT = /\.(png|jpg|jpeg|gif|webp|ico|pdf|zip|tar|gz|woff|woff2|ttf|mp4|mp3|exe|dll|so|pyc|jar)$/i;

export async function exportProjectAsZip(project: ProjectRecord): Promise<void> {
  const zip = new JSZip();
  for (const file of project.files) {
    zip.file(normalizeFilePath(file.path), file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const safeName = project.name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'pituli-project';
  triggerBlobDownload(blob, `${safeName}.zip`);
}

export function downloadSingleFile(file: ProjectFile): void {
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, file.name || getFileNameFromPath(file.path));
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importProjectFromZip(zipFile: File): Promise<ProjectRecord> {
  const zip = await JSZip.loadAsync(zipFile);
  const rawPaths: string[] = [];
  zip.forEach((relPath, entry) => {
    if (!entry.dir) rawPaths.push(relPath);
  });

  // Strip common single top-level wrapper folder if present (like GitHub ZIP downloads)
  let commonPrefix = '';
  if (rawPaths.length > 0 && rawPaths[0].includes('/')) {
    const firstRoot = rawPaths[0].split('/')[0] + '/';
    if (rawPaths.every((p) => p.startsWith(firstRoot))) {
      commonPrefix = firstRoot;
    }
  }

  const files: ProjectFile[] = [];
  const entries = Object.values(zip.files);
  for (const entry of entries) {
    if (entry.dir) continue;
    if (IGNORED_SEGMENTS.some((seg) => entry.name.includes(seg))) continue;
    if (BINARY_EXT.test(entry.name)) continue;
    if (files.length >= 150) break;

    const stripped = commonPrefix && entry.name.startsWith(commonPrefix)
      ? entry.name.slice(commonPrefix.length)
      : entry.name;
    const norm = normalizeFilePath(stripped);
    if (!norm) continue;

    const text = await entry.async('string');
    if (text.length > 350000) continue;

    files.push({
      id: createSafeId('zfile'),
      path: norm,
      name: getFileNameFromPath(norm),
      language: detectLanguageFromPath(norm),
      content: text,
      updatedAt: Date.now(),
    });
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  const cleanName = zipFile.name.replace(/\.zip$/i, '') || 'Imported ZIP Project';
  const now = Date.now();

  return {
    id: createSafeId('bproj'),
    name: cleanName,
    description: `Imported from ${zipFile.name} (${files.length} files)`,
    mode: 'browser',
    template: 'custom',
    files,
    createdAt: now,
    updatedAt: now,
  };
}
