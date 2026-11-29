import type {
  AiActionType,
  AiProviderConfig,
  AiProviderId,
  ProjectFile,
  SuggestedTerminalCommand,
} from '../types/ide';

export interface AiProviderPreset {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  modelSuggestions: string[];
  baseUrl: string;
  keyPlaceholder: string;
  requiresKey: boolean;
}

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  default: {
    id: 'default',
    label: 'Built-in AI',
    defaultModel: 'Pituli AI',
    modelSuggestions: [],
    baseUrl: '',
    keyPlaceholder: '',
    requiresKey: false,
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    modelSuggestions: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: 'AIza...',
    requiresKey: true,
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    modelSuggestions: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
    baseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-...',
    requiresKey: true,
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'openai/gpt-4o-mini',
    modelSuggestions: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-...',
    requiresKey: true,
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    modelSuggestions: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
    baseUrl: 'https://api.groq.com/openai/v1',
    keyPlaceholder: 'gsk_...',
    requiresKey: true,
  },
  custom: {
    id: 'custom',
    label: 'Custom (OpenAI-Compatible)',
    defaultModel: 'llama3.2',
    modelSuggestions: ['llama3.2', 'qwen2.5-coder', 'deepseek-coder'],
    baseUrl: 'http://localhost:11434/v1',
    keyPlaceholder: 'Optional for local servers (e.g. Ollama)',
    requiresKey: false,
  },
};

export interface AiAssistRequest {
  prompt: string;
  action: AiActionType;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  includeContext: boolean;
  activeFile: ProjectFile | null;
  projectFiles: ProjectFile[];
  requestDiff: boolean;
  aiConfig?: AiProviderConfig;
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

export function isUsingCustomAiProvider(config?: AiProviderConfig): boolean {
  if (!config || config.provider === 'default') return false;
  if (config.provider === 'custom') return config.baseUrl.trim().length > 0;
  return config.apiKey.trim().length > 0;
}

export function validateCustomBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Please enter a Base URL for your custom provider.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Base URL. Use an https:// URL or http://localhost.');
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (!isHttps && !isLocalHttp) {
    throw new Error('Base URL must use https:// (or http://localhost / http://127.0.0.1 for local models).');
  }
  return trimmed;
}

function buildSystemInstruction(
  action: AiActionType,
  requestDiff: boolean,
  customInstructions?: string
): string {
  const extra = customInstructions?.trim()
    ? `\nAdditional user preferences:\n${customInstructions.trim()}`
    : '';

  if (requestDiff) {
    return (
      `You are Pituli AI, an expert coding assistant inside Pituli IDE. Action: ${action}.\n` +
      `Return ONLY valid JSON matching this exact shape (no markdown fences outside JSON):\n` +
      `{"explanation":"concise explanation","summary":"short one-line change summary","proposedCode":"complete updated file contents","suggestedCommands":[{"command":"optional safe shell command","reason":"short reason"}]}` +
      extra
    );
  }

  return (
    `You are Pituli AI, a concise senior software engineer inside Pituli IDE. Action: ${action}.\n` +
    `Be practical, accurate, and avoid unnecessary filler.` +
    extra
  );
}

function buildUserContent(req: AiAssistRequest): string {
  const parts: string[] = [];
  if (req.includeContext && req.projectFiles.length > 0) {
    const fileList = req.projectFiles
      .slice(0, 60)
      .map((f) => `- ${f.path} (${f.language})`)
      .join('\n');
    parts.push(`Project files:\n${fileList}`);
  }
  if (req.includeContext && req.activeFile) {
    parts.push(
      `Active file: ${req.activeFile.path} (${req.activeFile.language})\n\`\`\`${req.activeFile.language}\n${req.activeFile.content.slice(0, 40000)}\n\`\`\``
    );
  }
  parts.push(`Request (${req.action}):\n${req.prompt}`);
  return parts.join('\n\n');
}

function parseStructuredAiJson(
  rawText: string,
  targetFilePath: string | null,
  modelLabel: string
): AiAssistResponse {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as {
      explanation?: string;
      summary?: string;
      proposedCode?: string | null;
      suggestedCommands?: Array<{ command?: string; reason?: string }>;
    };
    const rawCommands = Array.isArray(parsed.suggestedCommands) ? parsed.suggestedCommands : [];
    return {
      model: modelLabel,
      reply: parsed.explanation || 'Prepared a code update for review.',
      summary: parsed.summary || 'Proposed code change',
      proposedCode: typeof parsed.proposedCode === 'string' && parsed.proposedCode.trim() ? parsed.proposedCode : null,
      targetFilePath,
      suggestedCommands: rawCommands
        .filter((c) => typeof c?.command === 'string' && c.command.trim().length > 0)
        .map((c, idx) => ({
          id: `cmd_${Date.now()}_${idx}`,
          command: String(c.command).trim(),
          reason: c.reason,
          status: 'pending' as const,
        })),
    };
  } catch {
    return {
      model: modelLabel,
      reply: rawText.trim() || 'No response returned.',
      proposedCode: null,
      targetFilePath: null,
      suggestedCommands: [],
    };
  }
}

async function callGeminiDirect(req: AiAssistRequest, config: AiProviderConfig): Promise<AiAssistResponse> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('Please add your Gemini API key in Settings -> AI & API Key.');
  }
  const model = (config.model.trim() || AI_PROVIDER_PRESETS.gemini.defaultModel).replace(/^models\//, '');
  const systemText = buildSystemInstruction(req.action, req.requestDiff, config.customInstructions);
  const contents = [
    ...req.history.slice(-8).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: buildUserContent(req) }] },
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        temperature: config.temperature,
        ...(req.requestDiff ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `Gemini API error (${res.status})`);
  }

  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  if (req.requestDiff) {
    return parseStructuredAiJson(text, req.activeFile?.path || null, model);
  }
  return {
    model,
    reply: text || 'No response returned.',
    proposedCode: null,
    targetFilePath: null,
    suggestedCommands: [],
  };
}

async function callOpenAiCompatibleDirect(
  req: AiAssistRequest,
  config: AiProviderConfig
): Promise<AiAssistResponse> {
  const preset = AI_PROVIDER_PRESETS[config.provider];
  const baseUrl =
    config.provider === 'custom'
      ? validateCustomBaseUrl(config.baseUrl)
      : preset.baseUrl;
  const apiKey = config.apiKey.trim();
  if (preset.requiresKey && !apiKey) {
    throw new Error(`Please add your ${preset.label} API key in Settings -> AI & API Key.`);
  }

  const model = config.model.trim() || preset.defaultModel;
  const systemText = buildSystemInstruction(req.action, req.requestDiff, config.customInstructions);
  const messages = [
    { role: 'system', content: systemText },
    ...req.history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: buildUserContent(req) },
  ];

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (config.provider === 'openrouter') {
    headers['X-Title'] = 'Pituli IDE';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      temperature: config.temperature,
      ...(req.requestDiff ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `${preset.label} API error (${res.status})`);
  }

  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (req.requestDiff) {
    return parseStructuredAiJson(text, req.activeFile?.path || null, model);
  }
  return {
    model,
    reply: text || 'No response returned.',
    proposedCode: null,
    targetFilePath: null,
    suggestedCommands: [],
  };
}

export async function requestAiAssist(req: AiAssistRequest): Promise<AiAssistResponse> {
  const config = req.aiConfig;

  if (config && config.provider !== 'default') {
    if (config.provider === 'gemini') {
      return callGeminiDirect(req, config);
    }
    return callOpenAiCompatibleDirect(req, config);
  }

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
    throw new Error(data.error || `AI request failed (${response.status})`);
  }

  const rawCommands = Array.isArray(data.suggestedCommands)
    ? (data.suggestedCommands as Array<{ command?: string; reason?: string }>)
    : [];

  return {
    model: 'Pituli AI',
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

export async function testAiProviderConnection(config: AiProviderConfig): Promise<string> {
  const result = await requestAiAssist({
    prompt: 'Reply with OK only.',
    action: 'chat',
    history: [],
    includeContext: false,
    activeFile: null,
    projectFiles: [],
    requestDiff: false,
    aiConfig: config,
  });
  return result.model;
}
