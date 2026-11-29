import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AiActionType,
  AiUsageLogDoc,
  ProjectFile,
  ProjectRecord,
  ProjectTemplateId,
  UserProfileDoc,
} from '../types/ide';
import { createSafeId, getFileNameFromPath, getTodayIsoDate, normalizeFilePath } from '../utils/language';

const VALID_TEMPLATES = new Set<ProjectTemplateId>([
  'html-js',
  'react',
  'vite',
  'python',
  'node',
  'github',
  'custom',
]);

function toMillis(ts: unknown): number {
  if (ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function ensureUserProfile(user: User): Promise<UserProfileDoc> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const today = getTodayIsoDate();
      const requestsToday = data.aiRequestsDate === today ? Number(data.aiRequestsToday || 0) : 0;
      return {
        uid: String(data.uid),
        displayName: String(data.displayName || user.displayName || 'Developer'),
        email: String(data.email || user.email || ''),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
        plan: (data.plan as UserProfileDoc['plan']) || 'free',
        aiRequestsToday: requestsToday,
        aiRequestsDate: today,
        totalAiRequests: Number(data.totalAiRequests || 0),
      };
    }

    const today = getTodayIsoDate();
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Developer').trim().slice(0, 120) || 'Developer';
    const email = (user.email || 'user@example.com').trim().slice(0, 254);
    const photoURL = (user.photoURL || '').slice(0, 512);

    await setDoc(ref, {
      uid: user.uid,
      displayName,
      email,
      photoURL,
      plan: 'free',
      aiRequestsToday: 0,
      aiRequestsDate: today,
      totalAiRequests: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName,
      email,
      photoURL,
      plan: 'free',
      aiRequestsToday: 0,
      aiRequestsDate: today,
      totalAiRequests: 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string, photoURL = ''): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, 120) || 'Developer',
      photoURL: photoURL.slice(0, 512),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordCloudAiUsage(
  uid: string,
  currentProfile: UserProfileDoc,
  action: AiActionType,
  model: string,
  filePath: string,
  promptChars: number
): Promise<UserProfileDoc> {
  const today = getTodayIsoDate();
  const nextToday = currentProfile.aiRequestsDate === today ? currentProfile.aiRequestsToday + 1 : 1;
  const nextTotal = currentProfile.totalAiRequests + 1;

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      aiRequestsToday: Math.min(nextToday, 1000),
      aiRequestsDate: today,
      totalAiRequests: Math.min(nextTotal, 1000000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  const logId = createSafeId('ailog');
  const logPath = `aiLogs/${logId}`;
  try {
    await setDoc(doc(db, 'aiLogs', logId), {
      ownerId: uid,
      action,
      model: model.slice(0, 80) || 'gemini-4-hydrogen',
      filePath: (filePath || '').slice(0, 300),
      promptChars: Math.max(0, Math.min(Math.floor(promptChars), 100000)),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }

  return {
    ...currentProfile,
    aiRequestsToday: nextToday,
    aiRequestsDate: today,
    totalAiRequests: nextTotal,
  };
}

export async function listUserAiLogs(uid: string): Promise<AiUsageLogDoc[]> {
  const path = 'aiLogs';
  try {
    const q = query(collection(db, 'aiLogs'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          action: data.action as AiActionType,
          model: String(data.model || ''),
          filePath: String(data.filePath || ''),
          promptChars: Number(data.promptChars || 0),
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 25);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listCloudProjects(uid: string): Promise<ProjectRecord[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, 'projects'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const records: ProjectRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      const files = await listCloudProjectFiles(uid, d.id);
      const ghParts = typeof data.githubRepo === 'string' && data.githubRepo.includes('/')
        ? data.githubRepo.split('/')
        : null;
      records.push({
        id: d.id,
        name: String(data.name || 'Untitled'),
        description: String(data.description || ''),
        mode: 'cloud',
        template: (VALID_TEMPLATES.has(data.template) ? data.template : 'custom') as ProjectTemplateId,
        files,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
        ...(ghParts ? { githubRepo: { owner: ghParts[0], repo: ghParts[1], branch: ghParts[2] || 'main' } } : {}),
      });
    }
    return records.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listCloudProjectFiles(uid: string, projectId: string): Promise<ProjectFile[]> {
  const path = `projects/${projectId}/files`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'files'),
      where('ownerId', '==', uid),
      where('projectId', '==', projectId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          path: String(data.path),
          name: String(data.name),
          language: String(data.language || 'plaintext'),
          content: String(data.content || ''),
          updatedAt: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCloudProject(uid: string, project: ProjectRecord): Promise<ProjectRecord> {
  const projectId = createSafeId('cproj');
  const template: ProjectTemplateId = VALID_TEMPLATES.has(project.template) ? project.template : 'custom';
  const safeFiles = project.files.slice(0, 100).map((f) => {
    const normPath = normalizeFilePath(f.path) || 'untitled.txt';
    return {
      ...f,
      id: createSafeId('cfile'),
      path: normPath.slice(0, 300),
      name: getFileNameFromPath(normPath).slice(0, 120),
      language: (f.language || 'plaintext').slice(0, 40),
      content: (f.content || '').slice(0, 200000),
    };
  });

  const projectPath = `projects/${projectId}`;
  const ghRepoStr = project.githubRepo
    ? `${project.githubRepo.owner}/${project.githubRepo.repo}/${project.githubRepo.branch}`.slice(0, 200)
    : undefined;

  try {
    await setDoc(doc(db, 'projects', projectId), {
      id: projectId,
      ownerId: uid,
      name: (project.name || 'Cloud Project').trim().slice(0, 120) || 'Cloud Project',
      description: (project.description || '').trim().slice(0, 500),
      template,
      fileCount: safeFiles.length,
      ...(ghRepoStr ? { githubRepo: ghRepoStr } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, projectPath);
  }

  for (const file of safeFiles) {
    const filePath = `projects/${projectId}/files/${file.id}`;
    try {
      await setDoc(doc(db, 'projects', projectId, 'files', file.id), {
        id: file.id,
        projectId,
        ownerId: uid,
        path: file.path,
        name: file.name,
        language: file.language,
        content: file.content,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, filePath);
    }
  }

  const now = Date.now();
  return {
    ...project,
    id: projectId,
    mode: 'cloud',
    files: safeFiles,
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveCloudFile(uid: string, projectId: string, file: ProjectFile, isNew: boolean): Promise<void> {
  const filePath = `projects/${projectId}/files/${file.id}`;
  const normPath = normalizeFilePath(file.path) || 'untitled.txt';
  try {
    if (isNew) {
      await setDoc(doc(db, 'projects', projectId, 'files', file.id), {
        id: file.id,
        projectId,
        ownerId: uid,
        path: normPath.slice(0, 300),
        name: getFileNameFromPath(normPath).slice(0, 120),
        language: (file.language || 'plaintext').slice(0, 40),
        content: (file.content || '').slice(0, 200000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'projects', projectId, 'files', file.id), {
        content: (file.content || '').slice(0, 200000),
        language: (file.language || 'plaintext').slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, filePath);
  }
}

export async function renameCloudFile(
  projectId: string,
  fileId: string,
  newPath: string,
  language: string
): Promise<void> {
  const docPath = `projects/${projectId}/files/${fileId}`;
  const norm = normalizeFilePath(newPath) || 'untitled.txt';
  try {
    await updateDoc(doc(db, 'projects', projectId, 'files', fileId), {
      path: norm.slice(0, 300),
      name: getFileNameFromPath(norm).slice(0, 120),
      language: (language || 'plaintext').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteCloudFile(projectId: string, fileId: string): Promise<void> {
  const docPath = `projects/${projectId}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'files', fileId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function syncCloudProjectFileCount(projectId: string, fileCount: number): Promise<void> {
  const docPath = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      fileCount: Math.max(0, Math.min(fileCount, 500)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const files = await listCloudProjectFiles(uid, projectId);
  for (const f of files) {
    await deleteCloudFile(projectId, f.id);
  }
  const docPath = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
