/**
 * Security TDD Specification for DevSpace AI Firestore Rules.
 * Run against Firebase Emulator Suite when testing locally:
 *   firebase emulators:exec "npx tsx firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Pro Plan',
    operation: 'create',
    path: '/users/user_a',
    authUid: 'user_a',
    emailVerified: true,
    payload: { uid: 'user_a', displayName: 'Alice', email: 'a@example.com', plan: 'pro', aiRequestsToday: 0, aiRequestsDate: '2026-11-28', totalAiRequests: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Profile',
    operation: 'create',
    path: '/users/user_a',
    authUid: 'user_a',
    emailVerified: true,
    payload: { uid: 'user_a', displayName: 'Alice', email: 'a@example.com', plan: 'free', isAdmin: true, aiRequestsToday: 0, aiRequestsDate: '2026-11-28', totalAiRequests: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII Cross-User Read',
    operation: 'get',
    path: '/users/user_a',
    authUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/projects/proj_1',
    authUid: 'user_a',
    emailVerified: false,
    payload: { id: 'proj_1', ownerId: 'user_a', name: 'Demo', description: '', template: 'custom', fileCount: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Owner Spoofing on Project Create',
    operation: 'create',
    path: '/projects/proj_1',
    authUid: 'user_a',
    emailVerified: true,
    payload: { id: 'proj_1', ownerId: 'user_b', name: 'Spoofed', description: '', template: 'custom', fileCount: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Project Ownership Hijack on Update',
    operation: 'update',
    path: '/projects/proj_1',
    authUid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned File Write',
    operation: 'create',
    path: '/projects/missing_proj/files/file_1',
    authUid: 'user_a',
    emailVerified: true,
    payload: { id: 'file_1', projectId: 'missing_proj', ownerId: 'user_a', path: 'index.js', name: 'index.js', language: 'javascript', content: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-Tenant File Injection',
    operation: 'create',
    path: '/projects/user_a_proj/files/file_evil',
    authUid: 'user_b',
    emailVerified: true,
    payload: { id: 'file_evil', projectId: 'user_a_proj', ownerId: 'user_b', path: 'evil.js', name: 'evil.js', language: 'javascript', content: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'ID Poisoning (Invalid Chars)',
    operation: 'create',
    path: '/projects/bad$id.poison',
    authUid: 'user_a',
    emailVerified: true,
    payload: { id: 'bad$id.poison', ownerId: 'user_a', name: 'Bad', description: '', template: 'custom', fileCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/projects/proj_time',
    authUid: 'user_a',
    emailVerified: true,
    payload: { id: 'proj_time', ownerId: 'user_a', name: 'Past', description: '', template: 'custom', fileCount: 0, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on File Update',
    operation: 'update',
    path: '/projects/proj_1/files/file_1',
    authUid: 'user_a',
    emailVerified: true,
    payload: { content: 12345 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket List Scraping',
    operation: 'list',
    path: '/projects',
    authUid: 'user_b',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
