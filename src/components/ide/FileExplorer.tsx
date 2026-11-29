import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Copy,
  Download,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Package,
  Pencil,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProjectFile, ProjectRecord } from '../../types/ide';
import { detectProjectManifests, normalizeFilePath } from '../../utils/language';

interface FileExplorerProps {
  project: ProjectRecord;
  activeFilePath: string | null;
  activeTab: 'files' | 'search';
  onTabChange: (tab: 'files' | 'search') => void;
  onSelectFile: (filePath: string, line?: number) => void;
  onCreateFile: (filePath: string) => Promise<void>;
  onCreateFolder: (folderPath: string) => Promise<void>;
  onRenameFile: (oldPath: string, newPath: string) => Promise<void>;
  onDeleteFile: (filePath: string) => Promise<void>;
  onCopyFileContent: (file: ProjectFile) => void;
  onDownloadFile: (file: ProjectFile) => void;
  onExportZip: () => void;
  onImportZip: (file: File) => void;
  onSyncToCloud?: () => void;
  canSyncToCloud: boolean;
  onRunCommand?: (command: string) => void;
}

interface TreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  file?: ProjectFile;
  children: TreeNode[];
}

function buildFileTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];

  const findOrCreateFolder = (list: TreeNode[], name: string, fullPath: string): TreeNode => {
    let existing = list.find((n) => n.type === 'folder' && n.name === name);
    if (!existing) {
      existing = { name, path: fullPath, type: 'folder', children: [] };
      list.push(existing);
    }
    return existing;
  };

  for (const file of files) {
    const parts = normalizeFilePath(file.path).split('/');
    let currentList = root;
    let currentPath = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      if (i === parts.length - 1) {
        currentList.push({
          name: part,
          path: file.path,
          type: 'file',
          file,
          children: [],
        });
      } else {
        const folder = findOrCreateFolder(currentList, part, currentPath);
        currentList = folder.children;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((n) => (n.type === 'folder' ? { ...n, children: sortNodes(n.children) } : n));

  return sortNodes(root);
}

export function FileExplorer({
  project,
  activeFilePath,
  activeTab,
  onTabChange,
  onSelectFile,
  onCreateFile,
  onCreateFolder,
  onRenameFile,
  onDeleteFile,
  onCopyFileContent,
  onDownloadFile,
  onExportZip,
  onImportZip,
  onSyncToCloud,
  canSyncToCloud,
  onRunCommand,
}: FileExplorerProps) {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [scriptsExpanded, setScriptsExpanded] = useState(true);
  const [creatingKind, setCreatingKind] = useState<'file' | 'folder' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const zipInputRef = useRef<HTMLInputElement>(null);

  const tree = useMemo(() => buildFileTree(project.files), [project.files]);
  const detectedManifests = useMemo(() => detectProjectManifests(project.files), [project.files]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const matches: Array<{ filePath: string; lineNumber: number; lineText: string }> = [];
    for (const file of project.files) {
      const lines = file.content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(q)) {
          matches.push({
            filePath: file.path,
            lineNumber: i + 1,
            lineText: lines[i].trim().slice(0, 120),
          });
          if (matches.length >= 80) return matches;
        }
      }
    }
    return matches;
  }, [project.files, searchQuery]);

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => ({ ...prev, [path]: !(prev[path] ?? true) }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeFilePath(draftName);
    if (!cleaned || !creatingKind) return;
    if (creatingKind === 'file') {
      await onCreateFile(cleaned);
    } else {
      await onCreateFolder(cleaned);
    }
    setCreatingKind(null);
    setDraftName('');
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingPath) return;
    const cleaned = normalizeFilePath(renameDraft);
    if (cleaned && cleaned !== renamingPath) {
      await onRenameFile(renamingPath, cleaned);
    }
    setRenamingPath(null);
    setRenameDraft('');
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const isExpanded = expandedFolders[node.path] ?? true;

    if (node.type === 'folder') {
      return (
        <div key={`folder:${node.path}`}>
          <button
            type="button"
            onClick={() => toggleFolder(node.path)}
            style={{ paddingLeft: `${depth * 12 + 10}px` }}
            className="w-full flex items-center gap-1.5 py-1.5 pr-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            )}
            {isExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-500/90" />
            ) : (
              <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500/90" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
          {isExpanded && node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const file = node.file!;
    const isActive = activeFilePath === file.path;
    const isRenaming = renamingPath === file.path;
    const isConfirmingDelete = confirmDeletePath === file.path;

    if (isRenaming) {
      return (
        <form
          key={`rename:${file.path}`}
          onSubmit={handleRenameSubmit}
          style={{ paddingLeft: `${depth * 12 + 12}px` }}
          className="flex items-center gap-1 py-1 pr-2"
        >
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setRenamingPath(null);
            }}
            aria-label="New file path"
            className="flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded border border-blue-500 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <button
            type="submit"
            className="px-2 py-1 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-500 shrink-0"
          >
            OK
          </button>
        </form>
      );
    }

    return (
      <div key={`file:${file.path}`} className="group">
        <div
          style={{ paddingLeft: `${depth * 12 + 22}px` }}
          className={`flex items-center justify-between gap-1 py-1.5 pr-2 text-xs transition-colors cursor-pointer ${
            isActive
              ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 font-medium'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
          }`}
          onClick={() => onSelectFile(file.path)}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <FileCode2 className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            <span className="truncate font-mono">{node.name}</span>
            {file.dirty && (
              <span title="Unsaved changes" className="text-amber-500 font-bold text-[10px] shrink-0">
                M
              </span>
            )}
          </div>

          <div
            className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title="Rename or move file"
              onClick={() => {
                setRenamingPath(file.path);
                setRenameDraft(file.path);
              }}
              className="p-1 rounded hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Copy file contents"
              onClick={() => onCopyFileContent(file)}
              className="p-1 rounded hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Download file"
              onClick={() => onDownloadFile(file)}
              className="p-1 rounded hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400"
            >
              <Download className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Delete file"
              onClick={() => setConfirmDeletePath(file.path)}
              className="p-1 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-500"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {isConfirmingDelete && (
          <div className="mx-2 my-1 p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs">
            <p className="text-rose-700 dark:text-rose-300 font-medium mb-2">
              Delete <span className="font-mono">{file.name}</span>
              {project.mode === 'local' ? ' from your computer?' : '?'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onDeleteFile(file.path);
                  setConfirmDeletePath(null);
                }}
                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeletePath(null)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const storageLabel =
    project.mode === 'local'
      ? 'Local Disk (Device Only)'
      : project.mode === 'cloud'
        ? 'Firebase Cloud Workspace'
        : 'Browser IndexedDB';

  return (
    <aside className="h-full flex flex-col bg-slate-100/70 dark:bg-[#0E1420] border-r border-slate-200 dark:border-slate-800 select-none overflow-hidden">
      {/* Header & mode switcher */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-200/80 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => onTabChange('files')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'files'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Explorer
          </button>
          <button
            type="button"
            onClick={() => onTabChange('search')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'search'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Search
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="New File"
            onClick={() => {
              onTabChange('files');
              setCreatingKind('file');
              setDraftName('');
            }}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="New Folder"
            onClick={() => {
              onTabChange('files');
              setCreatingKind('folder');
              setDraftName('');
            }}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Project Identity & Storage Origin */}
      <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {project.name}
          </p>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
            {project.files.length} files
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <HardDrive className="w-3 h-3 shrink-0" />
          <span className="truncate">{storageLabel}</span>
        </div>
      </div>

      {/* Create File / Folder inline form */}
      {creatingKind && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              {creatingKind === 'file' ? 'New file path (e.g. src/utils.ts)' : 'New folder path (e.g. src/components)'}
            </span>
            <button
              type="button"
              onClick={() => setCreatingKind(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={creatingKind === 'file' ? 'src/app.js' : 'src/components'}
              className="flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white shrink-0"
            >
              Add
            </button>
          </div>
        </form>
      )}

      {/* Main Content: File Tree OR Cross-File Search */}
      {activeTab === 'files' ? (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto py-1.5">
            {tree.length === 0 ? (
              <div className="p-4 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  This workspace has no files yet.
                </p>
                <button
                  type="button"
                  onClick={() => setCreatingKind('file')}
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white"
                >
                  Create First File
                </button>
              </div>
            ) : (
              tree.map((node) => renderNode(node, 0))
            )}
          </div>

          {/* Auto-Detected Project Manifests & Runnable Commands (click-to-run, never auto-run) */}
          {detectedManifests.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B101A] shrink-0">
              <button
                type="button"
                onClick={() => setScriptsExpanded((v) => !v)}
                className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  {scriptsExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                  <Package className="w-3 h-3 text-blue-500" />
                  Project Scripts
                </span>
                <span className="font-mono text-[10px]">{detectedManifests.length}</span>
              </button>
              {scriptsExpanded && (
                <div className="max-h-36 overflow-y-auto px-2 pb-2 space-y-1.5">
                  {detectedManifests.map((manifest) => (
                    <div key={manifest.filePath} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectFile(manifest.filePath)}
                        className="w-full text-left px-1.5 py-0.5 text-[10px] font-mono text-slate-500 hover:text-blue-500 truncate"
                      >
                        {manifest.label}
                      </button>
                      {manifest.suggestedCommands.slice(0, 4).map((item) => (
                        <div
                          key={`${manifest.filePath}:${item.command}`}
                          className="flex items-center justify-between gap-1 px-1.5 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-[11px]"
                        >
                          <span className="font-mono text-slate-700 dark:text-slate-300 truncate" title={item.command}>
                            {item.label}
                          </span>
                          {onRunCommand && (
                            <button
                              type="button"
                              title={`Run "${item.command}" in terminal`}
                              onClick={() => onRunCommand(item.command)}
                              className="p-0.5 rounded text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 shrink-0"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all project files..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            {searchQuery.trim() && (
              <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {searchResults.length} match{searchResults.length === 1 ? '' : 'es'}
              </p>
            )}
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {!searchQuery.trim() ? (
              <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                Enter text to search across every open and closed file in this project.
              </p>
            ) : searchResults.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 dark:text-slate-400">No matches found.</p>
            ) : (
              searchResults.map((match, idx) => (
                <button
                  key={`${match.filePath}:${match.lineNumber}:${idx}`}
                  type="button"
                  onClick={() => onSelectFile(match.filePath, match.lineNumber)}
                  className="w-full text-left px-3 py-2 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-blue-600 dark:text-blue-400">
                    <span className="truncate">{match.filePath}</span>
                    <span className="tabular-nums text-slate-500 shrink-0 ml-2">:{match.lineNumber}</span>
                  </div>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate mt-0.5">
                    {match.lineText}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Bottom Project Portability Footer */}
      <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => zipInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            Import ZIP
          </button>
          <button
            type="button"
            onClick={onExportZip}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Export ZIP
          </button>
        </div>

        {canSyncToCloud && onSyncToCloud && project.mode !== 'cloud' && (
          <button
            type="button"
            onClick={onSyncToCloud}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white transition-colors whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5 shrink-0" />
            Save Copy to Cloud
          </button>
        )}

        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportZip(file);
            e.target.value = '';
          }}
        />
      </div>
    </aside>
  );
}
