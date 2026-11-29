import React, { useState } from 'react';
import { Keyboard, LogOut, Moon, RotateCcw, Shield, Sliders, Sun, User as UserIcon, X } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + S', action: 'Save active file to Local Disk, IndexedDB, or Cloud' },
  { keys: 'Ctrl / Cmd + Enter', action: 'Run active file (Web Preview / JS Sandbox / Pyodide)' },
  { keys: 'Ctrl / Cmd + B', action: 'Toggle File Explorer sidebar' },
  { keys: 'Ctrl / Cmd + J / `', action: 'Toggle bottom xterm.js Terminal & Preview workbench' },
  { keys: 'Ctrl / Cmd + I', action: 'Toggle Gemini AI Assistant panel' },
  { keys: 'Ctrl + L (Terminal)', action: 'Clear active xterm.js terminal viewport' },
  { keys: 'Ctrl + C (Terminal)', action: 'Abort active command or cancel current prompt line' },
  { keys: 'Ctrl / Cmd + F', action: 'Find inside active Monaco editor' },
  { keys: 'Ctrl / Cmd + H', action: 'Find and replace inside active Monaco editor' },
];

export function SettingsModal({ open, onClose, onOpenAuth }: SettingsModalProps) {
  const { settings, updateSettings, resetSettings } = useSettings();
  const { user, profile, aiLogs, localUsage, logout, updateProfileName } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<'editor' | 'privacy' | 'account' | 'shortcuts'>('editor');
  const [nameDraft, setNameDraft] = useState(profile?.displayName || '');
  const [savingName, setSavingName] = useState(false);

  React.useEffect(() => {
    if (profile?.displayName) setNameDraft(profile.displayName);
  }, [profile?.displayName]);

  if (!open) return null;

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
            <h2 className="text-base font-semibold">Pituli Settings &amp; Account</h2>
            <p className="text-[11px] text-slate-500">Built by Shibbux</p>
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
            {[
              { id: 'editor', label: 'Editor & Theme', icon: Sliders },
              { id: 'privacy', label: 'Privacy & Usage', icon: Shield },
              { id: 'account', label: 'Account', icon: UserIcon },
              { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as typeof tab)}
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
                    <p className="font-medium text-sm">Interface Theme</p>
                    <p className="text-slate-500">Applies to both the IDE chrome and Monaco Editor.</p>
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
                      desc: 'Wrap long lines inside the editor viewport',
                      checked: settings.wordWrap === 'on',
                      onChange: (c: boolean) => updateSettings({ wordWrap: c ? 'on' : 'off' }),
                    },
                    {
                      label: 'Code Minimap',
                      desc: 'Show VS Code-style code overview rail on the right',
                      checked: settings.minimap,
                      onChange: (c: boolean) => updateSettings({ minimap: c }),
                    },
                    {
                      label: 'Line Numbers',
                      desc: 'Display line numbers in the editor gutter',
                      checked: settings.lineNumbers === 'on',
                      onChange: (c: boolean) => updateSettings({ lineNumbers: c ? 'on' : 'off' }),
                    },
                    {
                      label: 'Auto-Save (Browser & Cloud Workspaces)',
                      desc: 'Automatically persist edits shortly after typing stops',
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
                      notify('Editor settings reset to defaults', 'info');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Defaults
                  </button>
                </div>
              </div>
            )}

            {tab === 'privacy' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2">
                  <p className="font-semibold text-sm">Local-First Privacy Guarantee</p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Folders opened via Mode A (Local Computer) and projects created in Mode B (Browser IndexedDB) remain strictly on your device. Files are only sent to the Gemini API proxy when you explicitly authorize Workspace Context and send an AI prompt.
                  </p>
                </div>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">Authorize AI Workspace Context</p>
                    <p className="text-slate-500">Allow sending the currently active file and file tree with Gemini prompts.</p>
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
                      {profile ? profile.aiRequestsToday : localUsage.count} / 50
                    </p>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">Total Tracked Assists</p>
                    <p className="text-xl font-bold font-mono tabular-nums mt-1">
                      {profile ? profile.totalAiRequests : localUsage.total}
                    </p>
                  </div>
                </div>

                {user && aiLogs.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="font-semibold">Recent Cloud AI Usage Log</p>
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
                      <p className="font-semibold text-sm">Using Local-Only Guest Mode</p>
                      <p className="text-slate-500 mt-0.5">
                        Sign in with Google to enable optional Firebase Cloud Workspaces and synced usage logs.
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
