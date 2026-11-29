import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Keyboard,
  Loader2,
  LogOut,
  Moon,
  RotateCcw,
  Shield,
  Sliders,
  Sun,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { AiProviderId } from '../../types/ide';
import { AI_PROVIDER_PRESETS, testAiProviderConnection } from '../../services/aiService';

export type SettingsTabId = 'editor' | 'ai' | 'privacy' | 'account' | 'shortcuts';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabId;
  onClose: () => void;
  onOpenAuth: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + S', action: 'Save active file' },
  { keys: 'Ctrl / Cmd + Enter', action: 'Run active file' },
  { keys: 'Ctrl / Cmd + B', action: 'Toggle Explorer sidebar' },
  { keys: 'Ctrl / Cmd + J / `', action: 'Toggle Terminal & Preview panel' },
  { keys: 'Ctrl / Cmd + I', action: 'Toggle AI Assistant panel' },
  { keys: 'Ctrl + L (Terminal)', action: 'Clear terminal' },
  { keys: 'Ctrl + C (Terminal)', action: 'Stop running command' },
  { keys: 'Ctrl / Cmd + F', action: 'Find in file' },
  { keys: 'Ctrl / Cmd + H', action: 'Find and replace in file' },
];

const PROVIDER_LIST: AiProviderId[] = ['default', 'gemini', 'openai', 'openrouter', 'groq', 'custom'];

export function SettingsModal({ open, initialTab = 'editor', onClose, onOpenAuth }: SettingsModalProps) {
  const { settings, updateSettings, resetSettings, aiConfig, updateAiConfig, clearAiKey, resetAiConfig } =
    useSettings();
  const { user, profile, aiLogs, localUsage, logout, updateProfileName } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [nameDraft, setNameDraft] = useState(profile?.displayName || '');
  const [savingName, setSavingName] = useState(false);

  const [showKey, setShowKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setTestResult(null);
      setShowKey(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (profile?.displayName) setNameDraft(profile.displayName);
  }, [profile?.displayName]);

  if (!open) return null;

  const activePreset = AI_PROVIDER_PRESETS[aiConfig.provider];

  const handleSelectProvider = (provider: AiProviderId) => {
    const preset = AI_PROVIDER_PRESETS[provider];
    setTestResult(null);
    updateAiConfig({
      provider,
      model: provider === 'default' ? '' : preset.defaultModel,
      baseUrl: provider === 'custom' ? aiConfig.baseUrl || preset.baseUrl : '',
    });
  };

  const handleTestAiConnection = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const modelUsed = await testAiProviderConnection(aiConfig);
      setTestResult({ ok: true, message: `Connected (${modelUsed})` });
      notify('AI connection successful', 'success', `Model: ${modelUsed}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed.';
      setTestResult({ ok: false, message: msg });
      notify('AI connection failed', 'error', msg);
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSavingName(true);
    try {
      await updateProfileName(nameDraft.trim());
      notify('Profile updated', 'success');
    } catch (err) {
      notify('Could not update profile', 'error', err instanceof Error ? err.message : '');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold">Settings</h2>
            <p className="text-[11px] text-slate-500">Pituli · Built by Shibbux</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
          {/* Left Tab Rail */}
          <nav className="sm:w-44 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-800 p-2 flex sm:flex-col gap-1 overflow-x-auto shrink-0 bg-slate-50 dark:bg-[#0E1420]">
            {(
              [
                { id: 'editor', label: 'Editor & Theme', icon: Sliders },
                { id: 'ai', label: 'AI & API Key', icon: KeyRound },
                { id: 'privacy', label: 'Privacy & Usage', icon: Shield },
                { id: 'account', label: 'Account', icon: UserIcon },
                { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    tab === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Content Area */}
          <div className="flex-1 p-5 overflow-y-auto space-y-5 text-xs">
            {tab === 'editor' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-sm">Theme</p>
                    <p className="text-slate-500">Switch between Dark and Light appearance.</p>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => updateSettings({ theme: 'dark' })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                        settings.theme === 'dark' ? 'bg-slate-800 text-white' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" /> Dark
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSettings({ theme: 'light' })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium ${
                        settings.theme === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" /> Light
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block font-medium mb-1">Font Size ({settings.fontSize}px)</label>
                    <input
                      type="range"
                      min={12}
                      max={20}
                      value={settings.fontSize}
                      onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Tab Size</label>
                    <select
                      value={settings.tabSize}
                      onChange={(e) => updateSettings({ tabSize: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                    >
                      <option value={2}>2 spaces</option>
                      <option value={4}>4 spaces</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  {[
                    {
                      label: 'Word Wrap',
                      desc: 'Wrap long lines inside the editor',
                      checked: settings.wordWrap === 'on',
                      onChange: (c: boolean) => updateSettings({ wordWrap: c ? 'on' : 'off' }),
                    },
                    {
                      label: 'Code Minimap',
                      desc: 'Show code overview rail on the right',
                      checked: settings.minimap,
                      onChange: (c: boolean) => updateSettings({ minimap: c }),
                    },
                    {
                      label: 'Line Numbers',
                      desc: 'Display line numbers in the gutter',
                      checked: settings.lineNumbers === 'on',
                      onChange: (c: boolean) => updateSettings({ lineNumbers: c ? 'on' : 'off' }),
                    },
                    {
                      label: 'Auto-Save',
                      desc: 'Automatically save edits after typing stops',
                      checked: settings.autoSave,
                      onChange: (c: boolean) => updateSettings({ autoSave: c }),
                    },
                  ].map((item) => (
                    <label key={item.label} className="flex items-center justify-between gap-4 cursor-pointer">
                      <div>
                        <p className="font-medium text-slate-800 dark:text-slate-200">{item.label}</p>
                        <p className="text-slate-500">{item.desc}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                    </label>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      resetSettings();
                      notify('Editor settings reset', 'info');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Defaults
                  </button>
                </div>
              </div>
            )}

            {tab === 'ai' && (
              <div className="space-y-4">
                <div>
                  <p className="font-medium text-sm">AI Provider &amp; API Key</p>
                  <p className="text-slate-500">
                    Use Pituli&apos;s built-in AI or connect your own API key directly from your browser.
                  </p>
                </div>

                {/* Provider Selector */}
                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Provider</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PROVIDER_LIST.map((id) => {
                      const preset = AI_PROVIDER_PRESETS[id];
                      const active = aiConfig.provider === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleSelectProvider(id)}
                          className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                            active
                              ? 'border-blue-500 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {aiConfig.provider !== 'default' && (
                  <div className="space-y-3.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {/* API Key Input */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-medium text-slate-700 dark:text-slate-300">
                          API Key {activePreset.requiresKey ? '*' : '(Optional)'}
                        </label>
                        {aiConfig.apiKey && (
                          <button
                            type="button"
                            onClick={() => {
                              clearAiKey();
                              setTestResult(null);
                              notify('API key cleared', 'info');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3 h-3" /> Clear
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={aiConfig.apiKey}
                          onChange={(e) => {
                            updateAiConfig({ apiKey: e.target.value });
                            setTestResult(null);
                          }}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={activePreset.keyPlaceholder}
                          className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs focus:outline-none focus:border-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((v) => !v)}
                          aria-label={showKey ? 'Hide API key' : 'Show API key'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        >
                          {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Sent directly to your chosen provider. Never uploaded to Pituli servers.
                      </p>
                    </div>

                    {/* Custom Base URL (only for Custom provider) */}
                    {aiConfig.provider === 'custom' && (
                      <div>
                        <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Base URL *
                        </label>
                        <input
                          type="url"
                          value={aiConfig.baseUrl}
                          onChange={(e) => {
                            updateAiConfig({ baseUrl: e.target.value });
                            setTestResult(null);
                          }}
                          placeholder="https://api.example.com/v1 or http://localhost:11434/v1"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    )}

                    {/* Model Input + Suggestions */}
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Model</label>
                      <input
                        type="text"
                        value={aiConfig.model}
                        onChange={(e) => {
                          updateAiConfig({ model: e.target.value });
                          setTestResult(null);
                        }}
                        placeholder={activePreset.defaultModel}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] font-mono text-xs focus:outline-none focus:border-blue-500"
                      />
                      {activePreset.modelSuggestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {activePreset.modelSuggestions.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => updateAiConfig({ model: m })}
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                                aiConfig.model === m
                                  ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-400'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Temperature */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-medium text-slate-700 dark:text-slate-300">Temperature</label>
                        <span className="font-mono text-slate-500 tabular-nums">{aiConfig.temperature.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.1}
                        value={aiConfig.temperature}
                        onChange={(e) => updateAiConfig({ temperature: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>

                    {/* Custom Instructions */}
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Custom Instructions (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={aiConfig.customInstructions}
                        onChange={(e) => updateAiConfig({ customInstructions: e.target.value })}
                        placeholder="e.g. Prefer TypeScript strict types and concise answers."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-xs focus:outline-none focus:border-blue-500 resize-none"
                      />
                    </div>

                    {/* Remember Key Toggle */}
                    <label className="flex items-center justify-between gap-4 cursor-pointer pt-1">
                      <div>
                        <p className="font-medium text-slate-800 dark:text-slate-200">Save API key in this browser</p>
                        <p className="text-slate-500">Turn off to keep your key in memory for this session only.</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={aiConfig.rememberKey}
                        onChange={(e) => updateAiConfig({ rememberKey: e.target.checked })}
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                    </label>
                  </div>
                )}

                {/* Test & Reset Actions */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={testingAi}
                      onClick={() => void handleTestAiConnection()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium"
                    >
                      {testingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Test Connection
                    </button>
                    {aiConfig.provider !== 'default' && (
                      <button
                        type="button"
                        onClick={() => {
                          resetAiConfig();
                          setTestResult(null);
                          notify('Switched back to Built-in AI', 'info');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    )}
                  </div>

                  {testResult && (
                    <span
                      className={`text-[11px] font-medium ${
                        testResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                      }`}
                    >
                      {testResult.message}
                    </span>
                  )}
                </div>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-1.5">
                  <p className="font-semibold text-sm">Local-First Privacy</p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Local folders and browser workspaces stay on your device. Active code is only shared with your selected AI provider when Workspace Context is enabled.
                  </p>
                </div>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">Authorize AI Workspace Context</p>
                    <p className="text-slate-500">Include the active file and file list with AI prompts.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.aiContextAuthorized}
                    onChange={(e) => updateSettings({ aiContextAuthorized: e.target.checked })}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                </label>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">AI Requests Today</p>
                    <p className="text-xl font-bold font-mono tabular-nums mt-1">
                      {profile ? profile.aiRequestsToday : localUsage.count}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">Total Assists</p>
                    <p className="text-xl font-bold font-mono tabular-nums mt-1">
                      {profile ? profile.totalAiRequests : localUsage.total}
                    </p>
                  </div>
                </div>

                {user && aiLogs.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="font-semibold">Recent AI Activity</p>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-40 overflow-y-auto">
                      {aiLogs.slice(0, 8).map((log) => (
                        <div key={log.id} className="px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="truncate">
                            {log.action} · {log.filePath || 'general'}
                          </span>
                          <span className="text-slate-500 tabular-nums shrink-0">
                            {new Date(log.createdAtMs).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-4">
                {user && profile ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-sm">{profile.displayName}</p>
                        <p className="text-slate-500">{profile.email}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await logout();
                          notify('Signed out', 'info');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Sign Out
                      </button>
                    </div>

                    <form onSubmit={(e) => void handleSaveName(e)} className="flex items-end gap-2">
                      <div className="flex-1">
                        <label className="block font-medium mb-1">Display Name</label>
                        <input
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          maxLength={120}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={savingName}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium"
                      >
                        {savingName ? 'Saving...' : 'Update'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm">Local Guest Mode</p>
                      <p className="text-slate-500 mt-0.5">
                        Sign in to sync projects across devices.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuth();
                      }}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium whitespace-nowrap"
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {SHORTCUTS.map((s) => (
                  <div key={s.keys} className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-slate-700 dark:text-slate-300">{s.action}</span>
                    <kbd className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] shrink-0">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
