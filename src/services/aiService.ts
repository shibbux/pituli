import type { AiActionType, ProjectFile, SuggestedTerminalCommand } from '../types/ide';

export interface AiAssistRequest {
  prompt: string;
  action: AiActionType;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  includeContext: boolean;
  activeFile: ProjectFile | null;
  projectFiles: ProjectFile[];
  requestDiff: boolean;
}

export interface AiAssistResponse {
  model: string;
  reply: string;
  summary?: string;
  proposedCode: string | null;
  targetFilePath: string | null;
  suggestedCommands?: SuggestedTerminalCommand[];
  remainingRequests?: number;
}

export async function requestAiAssist(req: AiAssistRequest): Promise<AiAssistResponse> {
  const response = await fetch('/api/ai/assist', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'Pituli',
    },
    body: JSON.stringify({
      prompt: req.prompt,
      action: req.action,
      history: req.history,
      requestDiff: req.requestDiff,
      context: {
        includeContext: req.includeContext,
        activeFile:
          req.includeContext && req.activeFile
            ? {
                path: req.activeFile.path,
                language: req.activeFile.language,
                content: req.activeFile.content,
              }
            : null,
        projectFiles: req.includeContext
          ? req.projectFiles.map((f) => ({ path: f.path, language: f.language }))
          : [],
      },
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AiAssistResponse> & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `AI request failed with status ${response.status}`);
  }

  const rawCommands = Array.isArray(data.suggestedCommands)
    ? (data.suggestedCommands as Array<{ command?: string; reason?: string }>)
    : [];

  return {
    model: data.model || 'gemini-4-hydrogen',
    reply: data.reply || '',
    summary: data.summary,
    proposedCode: data.proposedCode || null,
    targetFilePath: data.targetFilePath || null,
    suggestedCommands: rawCommands
      .filter((c) => typeof c?.command === 'string' && c.command.trim().length > 0)
      .map((c, idx) => ({
        id: `cmd_${Date.now()}_${idx}`,
        command: String(c.command).trim(),
        reason: c.reason,
        status: 'pending' as const,
      })),
    remainingRequests: data.remainingRequests,
  };
}
