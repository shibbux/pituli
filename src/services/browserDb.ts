import { openDB, type IDBPDatabase } from 'idb';
import type { ProjectRecord, ProjectTemplateId } from '../types/ide';
import { buildFilesFromTemplate } from '../data/templates';
import { createSafeId } from '../utils/language';

const DB_NAME = 'devspace_ai_browser_workspace';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function listBrowserProjects(): Promise<ProjectRecord[]> {
  const db = await getDb();
  const all = (await db.getAll(STORE_PROJECTS)) as ProjectRecord[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getBrowserProject(projectId: string): Promise<ProjectRecord | undefined> {
  const db = await getDb();
  return (await db.get(STORE_PROJECTS, projectId)) as ProjectRecord | undefined;
}

export async function saveBrowserProject(project: ProjectRecord): Promise<ProjectRecord> {
  const db = await getDb();
  const updated: ProjectRecord = {
    ...project,
    mode: 'browser',
    updatedAt: Date.now(),
  };
  await db.put(STORE_PROJECTS, updated);
  return updated;
}

export async function deleteBrowserProject(projectId: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_PROJECTS, projectId);
}

export async function createBrowserProjectFromTemplate(
  name: string,
  template: ProjectTemplateId,
  description = ''
): Promise<ProjectRecord> {
  const now = Date.now();
  const project: ProjectRecord = {
    id: createSafeId('bproj'),
    name: name.trim() || 'Untitled Project',
    description: description.trim() || `Created from ${template} starter template`,
    mode: 'browser',
    template,
    files: buildFilesFromTemplate(template),
    createdAt: now,
    updatedAt: now,
  };
  return saveBrowserProject(project);
}

export async function ensureStarterBrowserProject(): Promise<ProjectRecord[]> {
  const existing = await listBrowserProjects();
  if (existing.length > 0) return existing;
  const starter = await createBrowserProjectFromTemplate(
    'Focus Timer Starter',
    'html-js',
    'Local browser workspace stored inside IndexedDB — runs offline and requires no server.'
  );
  return [starter];
}
