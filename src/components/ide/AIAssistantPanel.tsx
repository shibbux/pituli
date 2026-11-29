import React, { useMemo, useRef, useState } from 'react';
import { diffLines } from 'diff';
import {
  Check,
  Copy,
  FileDiff,
  KeyRound,
  Loader2,
  Lock,
  MessageSquarePlus,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { AiActionType, AiChatMessage, ProjectFile, ProposedEdit } from '../../types/ide';
import { AI_PROVIDER_PRESETS, isUsingCustomAiProvider, requestAiAssist } from '../../services/aiService';
import { useSettings } from '../../context/SettingsContext';

interface AIAssistantPanelProps {
  activeFile: ProjectFile | null;
  projectFiles: ProjectFile[];
  contextAuthorized: boolean;
  onToggleContextAuth: (authorized: boolean) => void;
  dailyUsageCount: number;
  dailyLimit: number;
  onTrackUsage: (action: AiActionType, model: string, filePath: string, promptChars: number) => Promise<void>;
  onProposeEdit: (edit: ProposedEdit) => void;
  onApproveEdit: (edit: ProposedEdit) => void;
  onRejectEdit: (filePath: string) => void;
  onCopyText: (text: string) => void;
  onOpenAiSettings?: () => void;
  onApproveTerminalCommand?: (command: string) => void;
  externalPromptRequest?: { id: number; prompt: string; action: AiActionType; requestDiff: boolean } | null;
}

const QUICK_ACTIONS: Array<{ id: AiActionType; label: string; prompt: string; requestDiff: boolean }> = [
  { id: 'explain', label: 'Explain', prompt: 'Explain how the active file works clearly and concisely.', requestDiff: false },
  { id: 'debug', label: 'Debug', prompt: 'Inspect the active file for runtime or syntax bugs, explain root causes, propose a fixed diff if applicable, and suggest safe verification commands for approval.', requestDiff: true },
  { id: 'fix', label: 'Fix Bugs', prompt: 'Find any bugs, edge cases, or type issues in the active file and propose a fixed version.', requestDiff: true },
  { id: 'refactor', label: 'Refactor', prompt: 'Refactor the active file for cleaner structure, readability, and maintainability.', requestDiff: true },
  { id: 'optimize', label: 'Optimize', prompt: 'Identify performance improvements in the active file and propose an optimized version.', requestDiff: true },
  { id: 'docs', label: 'Docs', prompt: 'Add clear JSDoc/docstring documentation and concise explanatory comments to the active file.', requestDiff: true },
];

interface ParsedSegment {
  type: 'text' | 'code';
  lang?: string;
  content: string;
}

function parseMarkdownBlocks(raw: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: raw.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'code', lang: match[1] || 'code', content: match[2].trimEnd() });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({ type: 'text', content: raw.slice(lastIndex) });
  }
  return segments;
}

function computeDiffSummary(original: string, proposed: string): { added: number; removed: number } {
  const parts = diffLines(original, proposed);
  let added = 0;
  let removed = 0;
  for (const part of parts) {
    const lines = part.count || 0;
    if (part.added) added += lines;
    if (part.removed) removed += lines;
  }
  return { added, removed };
}

export function AIAssistantPanel({
  activeFile,
  projectFiles,
  contextAuthorized,
  onToggleContextAuth,
  dailyUsageCount,
  dailyLimit,
  onTrackUsage,
  onProposeEdit,
  onApproveEdit,
  onRejectEdit,
  onCopyText,
  onOpenAiSettings,
  onApproveTerminalCommand,
  externalPromptRequest,
}: AIAssistantPanelProps) {
  const { aiConfig } = useSettings();
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [diffMode, setDiffMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [dismissedCmdKeys, setDismissedCmdKeys] = useState<Record<string, boolean>>({});
  const lastExternalIdRef = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const usingCustomKey = isUsingCustomAiProvider(aiConfig);
  const activeProviderLabel = usingCustomKey
    ? `${AI_PROVIDER_PRESETS[aiConfig.provider].label}${aiConfig.model ? ` · ${aiConfig.model}` : ''}`
    : 'Built-in AI';

  const sendMessage = async (promptText: string, action: AiActionType = 'chat', wantDiff = diffMode) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: AiChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      action,
      timestamp: Date.now(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 40);

    try {
      const shouldRequestDiff = Boolean(wantDiff && contextAuthorized && activeFile);
      const res = await requestAiAssist({
        prompt: trimmed,
        action,
        history: nextMessages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        includeContext: contextAuthorized,
        activeFile,
        projectFiles,
        requestDiff: shouldRequestDiff,
        aiConfig,
      });

      let proposedEdit: ProposedEdit | undefined;
      if (
        res.proposedCode &&
        activeFile &&
        res.proposedCode.trim() !== activeFile.content.trim()
      ) {
        proposedEdit = {
          filePath: activeFile.path,
          originalCode: activeFile.content,
          proposedCode: res.proposedCode,
          summary: res.summary || 'Proposed code modification',
          status: 'pending',
        };
        onProposeEdit(proposedEdit);
      }

      const aiMsg: AiChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        model: res.model,
        action,
        timestamp: Date.now(),
        proposedEdit,
        suggestedCommands: res.suggestedCommands && res.suggestedCommands.length > 0 ? res.suggestedCommands : undefined,
      };

      setMessages((prev) => [...prev, aiMsg]);
      await onTrackUsage(action, res.model, activeFile?.path || '', trimmed.length);
    } catch (err) {
      const errMsg: AiChatMessage = {
        id: `msg_e_${Date.now()}`,
        role: 'assistant',
        content: err instanceof Error ? err.message : 'Unable to reach Pituli AI service.',
        timestamp: Date.now(),
        isError: true,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 60);
    }
  };

  React.useEffect(() => {
    if (externalPromptRequest && externalPromptRequest.id !== lastExternalIdRef.current) {
      lastExternalIdRef.current = externalPromptRequest.id;
      void sendMessage(externalPromptRequest.prompt, externalPromptRequest.action, externalPromptRequest.requestDiff);
    }
  }, [externalPromptRequest]);

  const handleUpdateEditStatus = (msgId: string, status: 'accepted' | 'rejected') => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.proposedEdit
          ? { ...m, proposedEdit: { ...m.proposedEdit, status } }
          : m
      )
    );
  };

  const renderedMessages = useMemo(
    () =>
      messages.map((msg) => ({
        ...msg,
        segments: parseMarkdownBlocks(msg.content),
      })),
    [messages]
  );

  return (
    <aside className="h-full flex flex-col bg-slate-50 dark:bg-[#0E1420] border-l border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            Pituli AI
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!usingCustomKey && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mr-1">
              {dailyUsageCount}/{dailyLimit}
            </span>
          )}
          {onOpenAiSettings && (
            <button
              type="button"
              title="AI Provider & API Key"
              onClick={onOpenAiSettings}
              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium transition-colors ${
                usingCustomKey
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{usingCustomKey ? 'Key Set' : 'API Key'}</span>
            </button>
          )}
          <button
            type="button"
            title="New conversation"
            onClick={() => setMessages([])}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              title="Clear history"
              onClick={() => setMessages([])}
              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Context Bar */}
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 min-w-0">
          {contextAuthorized ? (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          )}
          <span className="truncate">
            {contextAuthorized
              ? activeFile
                ? `Context: ${activeFile.name}`
                : 'Context on'
              : 'Context off'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onToggleContextAuth(!contextAuthorized)}
          className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
            contextAuthorized
              ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
              : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
          }`}
        >
          {contextAuthorized ? 'On' : 'Off'}
        </button>
      </div>

      {/* Quick Actions */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 shrink-0">
        {QUICK_ACTIONS.map((act) => (
          <button
            key={act.id}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(act.prompt, act.id, act.requestDiff)}
            className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#111827] hover:border-blue-500/60 hover:text-blue-600 dark:hover:text-blue-400 text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {act.label}
          </button>
        ))}
      </div>

      {/* Chat Messages Stream */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {renderedMessages.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Ask Pituli AI anything about your code
            </p>
            {onOpenAiSettings && !usingCustomKey && (
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
              >
                <KeyRound className="w-3 h-3" />
                Connect your own API key
              </button>
            )}
          </div>
        ) : (
          renderedMessages.map((msg) => {
            const diffStats = msg.proposedEdit
              ? computeDiffSummary(msg.proposedEdit.originalCode, msg.proposedEdit.proposedCode)
              : null;

            const visibleCommands = (msg.suggestedCommands || []).filter(
              (_, idx) => !dismissedCmdKeys[`${msg.id}:${idx}`]
            );

            return (
              <div
                key={msg.id}
                className={`rounded-lg p-3 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white ml-6'
                    : msg.isError
                      ? 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300'
                      : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  {msg.segments.map((seg, i) =>
                    seg.type === 'code' ? (
                      <div
                        key={i}
                        className="rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100"
                      >
                        <div className="px-2.5 py-1 bg-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span>{seg.lang}</span>
                          <button
                            type="button"
                            onClick={() => onCopyText(seg.content)}
                            className="inline-flex items-center gap-1 hover:text-white"
                          >
                            <Copy className="w-3 h-3" />
                            Copy
                          </button>
                        </div>
                        <pre className="p-2.5 overflow-x-auto text-[11px] font-mono leading-relaxed">
                          <code>{seg.content}</code>
                        </pre>
                      </div>
                    ) : (
                      <p key={i} className="whitespace-pre-wrap break-words">
                        {seg.content.trim()}
                      </p>
                    )
                  )}
                </div>

                {/* Approval-Gated Suggested Terminal Commands (NEVER auto-executed) */}
                {visibleCommands.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-700/80 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      <TerminalIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Suggested Terminal Commands (approval required)</span>
                    </div>
                    {msg.suggestedCommands!.map((cmdItem, idx) => {
                      const key = `${msg.id}:${idx}`;
                      if (dismissedCmdKeys[key]) return null;
                      return (
                        <div
                          key={key}
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] p-2 space-y-1.5"
                        >
                          <div className="font-mono text-[11px] text-slate-900 dark:text-slate-100 break-all">
                            $ {cmdItem.command}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {cmdItem.reason}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {onApproveTerminalCommand && (
                              <button
                                type="button"
                                onClick={() => onApproveTerminalCommand(cmdItem.command)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                              >
                                <Play className="w-3 h-3" />
                                Approve &amp; Run
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onCopyText(cmdItem.command)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[11px]"
                            >
                              <Copy className="w-3 h-3" />
                              Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => setDismissedCmdKeys((prev) => ({ ...prev, [key]: true }))}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 text-[11px]"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Proposed Diff Card */}
                {msg.proposedEdit && diffStats && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-700/80 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-300 truncate">
                        {msg.proposedEdit.filePath}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        <span className="text-emerald-600 dark:text-emerald-400">+{diffStats.added}</span>
                        {' / '}
                        <span className="text-rose-600 dark:text-rose-400">-{diffStats.removed}</span>
                      </span>
                    </div>

                    {msg.proposedEdit.status === 'pending' ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onProposeEdit(msg.proposedEdit!)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium"
                        >
                          <FileDiff className="w-3 h-3" />
                          Review Diff
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApproveEdit(msg.proposedEdit!);
                            handleUpdateEditStatus(msg.id, 'accepted');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                        >
                          <Check className="w-3 h-3" />
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRejectEdit(msg.proposedEdit!.filePath);
                            handleUpdateEditStatus(msg.id, 'rejected');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-medium"
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {msg.proposedEdit.status === 'accepted'
                          ? 'Changes approved and applied to editor.'
                          : 'Proposed changes rejected.'}
                      </p>
                    )}
                  </div>
                )}

                {msg.role === 'assistant' && msg.model && !msg.isError && (
                  <p className="mt-2 text-[10px] font-mono text-slate-400">
                    {msg.model}
                  </p>
                )}
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
            <span>Thinking...</span>
          </div>
        )}
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input, diffMode ? 'diff' : 'chat', diffMode);
        }}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2 shrink-0"
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={diffMode}
              onChange={(e) => setDiffMode(e.target.checked)}
              className="rounded border-slate-400 accent-blue-600"
            />
            <span>Diff mode</span>
          </label>
          <button
            type="button"
            onClick={onOpenAiSettings}
            title="Configure AI provider and API key"
            className="text-slate-400 hover:text-blue-500 truncate max-w-[170px] font-mono text-[10px]"
          >
            {activeProviderLabel}
          </button>
        </div>

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input, diffMode ? 'diff' : 'chat', diffMode);
              }
            }}
            placeholder="Ask a question or request a code edit..."
            className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send prompt"
            className="p-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
