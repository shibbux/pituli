import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { ensureUserProfile, listUserAiLogs, recordCloudAiUsage, updateUserDisplayName } from '../services/cloudFs';
import type { AiActionType, AiUsageLogDoc, UserProfileDoc } from '../types/ide';
import { getTodayIsoDate } from '../utils/language';

const LOCAL_USAGE_KEY = 'devspace_local_ai_usage_v1';

interface LocalUsageCounter {
  date: string;
  count: number;
  total: number;
}

function readLocalUsage(): LocalUsageCounter {
  const today = getTodayIsoDate();
  try {
    const raw = localStorage.getItem(LOCAL_USAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalUsageCounter;
      return {
        date: today,
        count: parsed.date === today ? Number(parsed.count || 0) : 0,
        total: Number(parsed.total || 0),
      };
    }
  } catch {
    // ignore
  }
  return { date: today, count: 0, total: 0 };
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  aiLogs: AiUsageLogDoc[];
  authReady: boolean;
  authLoading: boolean;
  localUsage: LocalUsageCounter;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  trackAiRequest: (action: AiActionType, model: string, filePath: string, promptChars: number) => Promise<void>;
  refreshAiLogs: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [aiLogs, setAiLogs] = useState<AiUsageLogDoc[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [localUsage, setLocalUsage] = useState<LocalUsageCounter>(() => readLocalUsage());

  const refreshAiLogs = useCallback(async () => {
    if (!auth.currentUser) {
      setAiLogs([]);
      return;
    }
    try {
      const logs = await listUserAiLogs(auth.currentUser.uid);
      setAiLogs(logs);
    } catch (err) {
      console.error('Could not load AI usage logs:', err);
    }
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch(() => {
      // Ignore empty or cancelled redirect results
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prof = await ensureUserProfile(nextUser);
          setProfile(prof);
          const logs = await listUserAiLogs(nextUser.uid);
          setAiLogs(logs);
        } catch (err) {
          console.error('Error syncing user profile:', err);
        }
      } else {
        setProfile(null);
        setAiLogs([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : '';
      // COOP: same-origin can sever popup handles; fall back cleanly to redirect auth
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        msg.includes('Cross-Origin-Opener-Policy')
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
      setProfile(null);
      setAiLogs([]);
    } finally {
      setAuthLoading(false);
    }
  };

  const updateProfileName = async (name: string) => {
    if (!user || !profile) return;
    await updateUserDisplayName(user.uid, name, profile.photoURL || '');
    setProfile({ ...profile, displayName: name.trim().slice(0, 120) || profile.displayName });
  };

  const trackAiRequest = async (
    action: AiActionType,
    model: string,
    filePath: string,
    promptChars: number
  ) => {
    const today = getTodayIsoDate();
    const nextLocal: LocalUsageCounter = {
      date: today,
      count: localUsage.date === today ? localUsage.count + 1 : 1,
      total: localUsage.total + 1,
    };
    setLocalUsage(nextLocal);
    try {
      localStorage.setItem(LOCAL_USAGE_KEY, JSON.stringify(nextLocal));
    } catch {
      // ignore
    }

    if (user && profile) {
      try {
        const updated = await recordCloudAiUsage(user.uid, profile, action, model, filePath, promptChars);
        setProfile(updated);
        const logs = await listUserAiLogs(user.uid);
        setAiLogs(logs);
      } catch (err) {
        console.error('Cloud AI usage sync error:', err);
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        aiLogs,
        authReady,
        authLoading,
        localUsage,
        signInWithGoogle,
        logout,
        updateProfileName,
        trackAiRequest,
        refreshAiLogs,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
