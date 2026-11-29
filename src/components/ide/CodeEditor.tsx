import React, { useEffect, useRef, useState } from 'react';
import Editor, { DiffEditor, type OnMount, type OnValidate } from '@monaco-editor/react';
import {
  Check,
  Code2,
  Copy,
  FilePlus,
  GitCompare,
  Save,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { EditorSettings, ProblemItem, ProjectFile, ProposedEdit } from '../../types/ide';
import { getExecutionSupport } from '../../utils/language';

interface JumpLocation {
  filePath: string;
  line: number;
  column?: number;
  nonce: number;
}

interface CodeEditorProps {
  projectName: string;
  openFiles: ProjectFile[];
  activeFile: ProjectFile | null;
  settings: EditorSettings;
  pendingDiff: ProposedEdit | null;
  jumpToLocation?: JumpLocation | null;
  onSelectTab: (filePath: string) => void;
  onCloseTab: (filePath: string) => void;
  onChangeContent: (filePath: string, value: string) => void;
  onSaveActiveFile: () => Promise<void>;
  onCopyActiveFile: () => void;
  onCreateFirstFile: () => void;
  onApproveDiff: () => void;
  onRejectDiff: () => void;
  onAskAiAboutFile: () => void;
  onDiagnosticsChange?: (filePath: string, problems: ProblemItem[]) => void;
}

export function CodeEditor({
  projectName,
  openFiles,
  activeFile,
  settings,
  pendingDiff,
  jumpToLocation,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveActiveFile,
  onCopyActiveFile,
  onCreateFirstFile,
  onApproveDiff,
  onRejectDiff,
  onAskAiAboutFile,
  onDiagnosticsChange,
}: CodeEditorProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const [inlineDiff, setInlineDiff] = useState(false);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void onSaveActiveFile();
    });
  };

  // Reveal and focus target line when jumping from Problems, Search, or Stack Trace
  useEffect(() => {
    if (!jumpToLocation || !activeFile || jumpToLocation.filePath !== activeFile.path) return;
    const timer = setTimeout(() => {
      const editor = editorRef.current;
      if (!editor) return;
      const line = Math.max(1, jumpToLocation.line);
      const column = Math.max(1, jumpToLocation.column || 1);
      editor.revealLineInCenter(line);
      editor.setPosition({ lineNumber: line, column });
      editor.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [jumpToLocation, activeFile?.path]);

  const handleValidate: OnValidate = (markers) => {
    if (!activeFile || !onDiagnosticsChange) return;
    const now = Date.now();
    const items: ProblemItem[] = markers
      .filter((m) => m.severity >= 4) // Warning (4) or Error (8)
      .slice(0, 80)
      .map((m, idx) => ({
        id: `editor_${activeFile.path}_${m.startLineNumber}_${m.startColumn}_${idx}`,
        severity: m.severity >= 8 ? 'error' : 'warning',
        source: 'editor',
        filePath: activeFile.path,
        line: m.startLineNumber,
        column: m.startColumn,
        message: m.message,
        timestamp: now,
      }));
    onDiagnosticsChange(activeFile.path, items);
  };

  const handleFormat = () => {
    editorRef.current?.getAction('editor.action.formatDocument')?.run();
  };

  const showingDiffForActive =
    pendingDiff &&
    pendingDiff.status === 'pending' &&
    activeFile &&
    pendingDiff.filePath === activeFile.path;

  const execSupport = activeFile ? getExecutionSupport(activeFile.language) : null;

  return (
    <section className="h-full flex flex-col bg-white dark:bg-[#0B0F17] overflow-hidden min-w-0">
      {/* Editor Tabs Bar */}
      <div className="flex items-center bg-slate-100 dark:bg-[#0E1420] border-b border-slate-200 dark:border-slate-800 overflow-x-auto shrink-0">
        {openFiles.map((file) => {
          const isActive = activeFile?.path === file.path;
          return (
            <div
              key={file.path}
              onClick={() => onSelectTab(file.path)}
              className={`group flex items-center gap-2 px-3 py-2 text-xs font-mono border-r border-slate-200 dark:border-slate-800 cursor-pointer shrink-0 transition-colors ${
                isActive
                  ? 'bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 border-b-2 border-b-blue-500'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/50'
              }`}
            >
              <span className="truncate max-w-[160px]">{file.name}</span>
              {file.dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Unsaved" />}
              <button
                type="button"
                aria-label={`Close ${file.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(file.path);
                }}
                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Breadcrumbs & File Action Toolbar */}
      {activeFile && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] flex items-center justify-between gap-4 text-xs shrink-0">
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 min-w-0 truncate">
            <span className="truncate">{projectName}</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono text-slate-800 dark:text-slate-200 truncate">{activeFile.path}</span>
            {execSupport && (
              <>
                <span aria-hidden="true" className="hidden lg:inline">·</span>
                <span
                  title={execSupport.detail}
                  className="hidden lg:inline text-[11px] text-slate-500 dark:text-slate-400 truncate"
                >
                  {activeFile.language} · {execSupport.label}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleFormat}
              title="Format document (Shift+Alt+F)"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Format</span>
            </button>
            <button
              type="button"
              onClick={onCopyActiveFile}
              title="Copy file content"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Copy</span>
            </button>
            <button
              type="button"
              onClick={onAskAiAboutFile}
              title="Analyze active file with Pituli AI"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Explain</span>
            </button>
            <button
              type="button"
              onClick={() => void onSaveActiveFile()}
              title="Save file (Ctrl/Cmd+S)"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium whitespace-nowrap transition-colors ${
                activeFile.dirty
                  ? 'bg-blue-600 hover:bg-blue-500 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{activeFile.dirty ? 'Save' : 'Saved'}</span>
            </button>
          </div>
        </div>
      )}

      {/* AI Proposed Diff Review Banner */}
      {showingDiffForActive && pendingDiff && (
        <div className="px-4 py-2.5 bg-blue-600/10 border-b border-blue-500/30 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <GitCompare className="w-4 h-4 text-blue-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                AI Proposed Diff — Review before applying
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {pendingDiff.summary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setInlineDiff((v) => !v)}
              className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              {inlineDiff ? 'Side-by-Side' : 'Inline Diff'}
            </button>
            <button
              type="button"
              onClick={onRejectDiff}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Reject
            </button>
            <button
              type="button"
              onClick={onApproveDiff}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              Approve &amp; Apply
            </button>
          </div>
        </div>
      )}

      {/* Monaco Editor / DiffEditor Viewport */}
      <div className="flex-1 min-h-0 relative">
        {!activeFile ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] flex items-center justify-center mb-4">
              <Code2 className="w-6 h-6 text-slate-400" />
            </div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
              No file open in editor
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mb-5">
              Select a file from the Explorer sidebar or create a new source file to begin coding.
            </p>
            <button
              type="button"
              onClick={onCreateFirstFile}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              <FilePlus className="w-4 h-4" />
              New File
            </button>
          </div>
        ) : showingDiffForActive && pendingDiff ? (
          <DiffEditor
            height="100%"
            language={activeFile.language}
            original={pendingDiff.originalCode}
            modified={pendingDiff.proposedCode}
            theme={settings.theme === 'dark' ? 'vs-dark' : 'light'}
            options={{
              readOnly: true,
              renderSideBySide: !inlineDiff,
              fontSize: settings.fontSize,
              fontFamily: "'JetBrains Mono', ui-monospace, monospace",
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
            }}
          />
        ) : (
          <Editor
            height="100%"
            path={activeFile.path}
            language={activeFile.language}
            value={activeFile.content}
            theme={settings.theme === 'dark' ? 'vs-dark' : 'light'}
            onMount={handleMount}
            onValidate={handleValidate}
            onChange={(val) => onChangeContent(activeFile.path, val ?? '')}
            loading={
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading Monaco Editor...
              </div>
            }
            options={{
              fontSize: settings.fontSize,
              tabSize: settings.tabSize,
              wordWrap: settings.wordWrap,
              minimap: { enabled: settings.minimap },
              lineNumbers: settings.lineNumbers,
              fontFamily: "'JetBrains Mono', ui-monospace, monospace",
              fontLigatures: true,
              automaticLayout: true,
              smoothScrolling: true,
              scrollBeyondLastLine: false,
              folding: true,
              autoIndent: 'full',
              formatOnPaste: true,
              bracketPairColorization: { enabled: true },
              padding: { top: 12, bottom: 12 },
            }}
          />
        )}
      </div>
    </section>
  );
}
