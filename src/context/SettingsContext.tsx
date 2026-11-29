import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AiProviderConfig, EditorSettings } from '../types/ide';

const STORAGE_KEY = 'devspace_ai_settings_v1';
const AI_CONFIG_STORAGE_KEY = 'pituli_ai_provider_v1';

const DEFAULT_SETTINGS: EditorSettings = {
  theme: 'dark',
  fontSize: 14,
  tabSize: 2,
  wordWrap: 'on',
  minimap: true,
  lineNumbers: 'on',
  autoSave: false,
  formatOnSave: true,
  aiContextAuthorized: true,
};

export const DEFAULT_AI_CONFIG: AiProviderConfig = {
  provider: 'default',
  apiKey: '',
  model: '',
  baseUrl: '',
  temperature: 0.3,
  customInstructions: '',
  rememberKey: true,
};

interface SettingsContextValue {
  settings: EditorSettings;
  updateSettings: (patch: Partial<EditorSettings>) => void;
  toggleTheme: () => void;
  resetSettings: () => void;
  aiConfig: AiProviderConfig;
  updateAiConfig: (patch: Partial<AiProviderConfig>) => void;
  clearAiKey: () => void;
  resetAiConfig: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<EditorSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<EditorSettings>) };
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  const [aiConfig, setAiConfig] = useState<AiProviderConfig>(() => {
    try {
      const saved = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AiProviderConfig>;
        return {
          ...DEFAULT_AI_CONFIG,
          ...parsed,
          temperature:
            typeof parsed.temperature === 'number' && !Number.isNaN(parsed.temperature)
              ? Math.min(1, Math.max(0, parsed.temperature))
              : DEFAULT_AI_CONFIG.temperature,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_AI_CONFIG;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      if (aiConfig.rememberKey) {
        localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(aiConfig));
      } else {
        // Persist non-secret preferences only; keep API key strictly in memory
        localStorage.setItem(
          AI_CONFIG_STORAGE_KEY,
          JSON.stringify({ ...aiConfig, apiKey: '' })
        );
      }
    } catch {
      // Ignore quota errors
    }
  }, [aiConfig]);

  const updateSettings = (patch: Partial<EditorSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const toggleTheme = () => {
    setSettings((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  const updateAiConfig = (patch: Partial<AiProviderConfig>) => {
    setAiConfig((prev) => ({ ...prev, ...patch }));
  };

  const clearAiKey = () => {
    setAiConfig((prev) => ({ ...prev, apiKey: '' }));
  };

  const resetAiConfig = () => {
    setAiConfig(DEFAULT_AI_CONFIG);
    try {
      localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <SettingsContext.Provider
      value={{
        settings,
        updateSettings,
        toggleTheme,
        resetSettings,
        aiConfig,
        updateAiConfig,
        clearAiKey,
        resetAiConfig,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
