import React from 'react';
import { Cloud, Loader2, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { signInWithGoogle, authLoading } = useAuth();
  const { notify } = useToast();

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('Signed in with Google', 'success', 'Optional Firebase Cloud Workspaces are now enabled.');
      onClose();
    } catch (err) {
      notify(
        'Sign-in cancelled or failed',
        'error',
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold">Sign in to Pituli</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Local computer editing and Browser Workspaces always work without an account. Sign in to unlock optional private cloud workspaces in Firestore and cross-session AI usage tracking.
          </p>

          <button
            type="button"
            disabled={authLoading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {authLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
            Continue with Google
          </button>

          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Owner-Only Cloud Security Rules</span>
            </div>
            <p className="leading-relaxed">
              Your cloud projects are protected by verified-user Firestore rules—no other account can read or list your private files.
            </p>
            <p className="leading-relaxed text-[11px] text-slate-500">
              Self-hosting note: Google Sign-In is provisioned by default. Email/Password registration and password recovery can additionally be enabled inside Firebase Console &gt; Authentication &gt; Sign-in method.
            </p>
          </div>
          <p className="text-[11px] text-center text-slate-500">
            Pituli · Built by Shibbux
          </p>
        </div>
      </div>
    </div>
  );
}
