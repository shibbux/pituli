export type WorkspaceMode = 'local' | 'browser' | 'cloud';

export type ProjectTemplateId =
  | 'html-js'
  | 'react'
  | 'vite'
  | 'python'
  | 'node'
  | 'github'
  | 'custom';

export type AppView = 'landing' | 'dashboard' | 'ide';

export type PlanTier = 'free' | 'pro' | 'developer';

export interface ProjectFile {
  id: string;
  path: string;
  name: string;
  language: string;
  content: string;
  updatedAt: number;
  dirty?: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  mode: WorkspaceMode;
  template: ProjectTemplateId;
  files: ProjectFile[];
  createdAt: number;
  updatedAt: number;
  githubRepo?: {
    owner: string;
    repo: string;
    branch: string;
  };
}

export interface EditorSettings {
  theme: 'dark' | 'light';
  fontSize: number;
  tabSize: number;
  wordWrap: 'on' | 'off';
  minimap: boolean;
  lineNumbers: 'on' | 'off';
  autoSave: boolean;
  formatOnSave: boolean;
  aiContextAuthorized: boolean;
}

export type AiProviderId =
  | 'default'
  | 'gemini'
  | 'openai'
  | 'openrouter'
  | 'groq'
  | 'custom';

export interface AiProviderConfig {
  provider: AiProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
  temperature: number;
  customInstructions: string;
  rememberKey: boolean;
}

export type AiActionType =
  | 'chat'
  | 'generate'
  | 'explain'
  | 'fix'
  | 'debug'
  | 'refactor'
  | 'optimize'
  | 'docs'
  | 'comments'
  | 'convert'
  | 'architecture'
  | 'diff';

export interface ProposedEdit {
  filePath: string;
  originalCode: string;
  proposedCode: string;
  summary: string;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface SuggestedTerminalCommand {
  id: string;
  command: string;
  reason?: string;
  status: 'pending' | 'approved' | 'dismissed';
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  action?: AiActionType;
  model?: string;
  timestamp: number;
  proposedEdit?: ProposedEdit;
  suggestedCommands?: SuggestedTerminalCommand[];
  isError?: boolean;
}

export interface TerminalLogEntry {
  id: string;
  type: 'stdout' | 'stderr' | 'info' | 'command' | 'system';
  text: string;
  timestamp: number;
  channel?: 'runtime' | 'preview' | 'agent' | 'git';
}

export interface ProblemItem {
  id: string;
  source: 'editor' | 'terminal' | 'preview' | 'compiler';
  severity: 'error' | 'warning' | 'info';
  filePath: string;
  line: number;
  column?: number;
  message: string;
  rawTrace?: string;
  timestamp: number;
}

export interface DetectedPort {
  port: number;
  url: string;
  label: string;
  sessionId?: string;
  detectedAt: number;
}

export interface RuntimeInfo {
  id: string;
  name: string;
  command: string;
  installed: boolean;
  version: string | null;
  browserAlternative: string;
  installHint: {
    windows: string;
    macos: string;
    linux: string;
  };
}

export interface LocalGitFileChange {
  path: string;
  status: string;
  staged: boolean;
}

export interface LocalGitStatus {
  isRepo: boolean;
  branch: string;
  changes: LocalGitFileChange[];
  error?: string;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  plan: PlanTier;
  aiRequestsToday: number;
  aiRequestsDate: string;
  totalAiRequests: number;
}

export interface AiUsageLogDoc {
  id: string;
  ownerId: string;
  action: AiActionType;
  model: string;
  filePath: string;
  promptChars: number;
  createdAtMs: number;
}

export interface GitHubUser {
  login: string;
  name: string;
  avatarUrl: string;
}

export interface GitHubRepoSummary {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  private: boolean;
  description: string;
  defaultBranch: string;
  updatedAt: string;
  language: string;
}
