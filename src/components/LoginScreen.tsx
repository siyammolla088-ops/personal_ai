import { useState } from 'react';
import { CloseAiLogo } from './CloseAiLogo';
import {
  sendPasswordReset,
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
  updatePassword,
} from '../services/auth';

type Mode = 'signin' | 'signup' | 'reset' | 'recovery';

interface LoginScreenProps {
  onAuthed: () => void;
  initialMessage?: string;
  recovery?: boolean;
}

export function LoginScreen({ onAuthed, initialMessage, recovery }: LoginScreenProps) {
  const [mode, setMode] = useState<Mode>(recovery ? 'recovery' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialMessage ?? null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') {
      run(async () => {
        await signInWithPassword(email.trim(), password);
        onAuthed();
      });
    } else if (mode === 'signup') {
      run(async () => {
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        const r = await signUpWithPassword(email.trim(), password);
        if (r.needsConfirmation) {
          setInfo('Account created. Open the confirmation link sent to your e-mail, then sign in.');
          setMode('signin');
        } else {
          onAuthed();
        }
      });
    } else if (mode === 'reset') {
      run(async () => {
        await sendPasswordReset(email.trim());
        setInfo('If this e-mail has an account, a reset link is on its way.');
        setMode('signin');
      });
    } else {
      run(async () => {
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        await updatePassword(password);
        onAuthed();
      });
    }
  };

  const title =
    mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : mode === 'recovery' ? 'Set a new password' : 'Welcome to Personal AI';

  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-[#2B2B29] dark:text-slate-100';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-[#262624]">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#101317]">
        <div className="mb-5 flex flex-col items-center gap-2">
          <CloseAiLogo className="h-10 w-10" />
          <h1 className="font-claude-serif text-[28px] leading-tight text-slate-900 dark:text-slate-50">{title}</h1>
        </div>

        {mode !== 'reset' && mode !== 'recovery' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(async () => signInWithGoogle())}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#2B2B29] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
                <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
              </svg>
              Continue with Google
            </button>
            <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" /> or <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>
          </>
        )}

        <form onSubmit={submit} className="space-y-3">
          {mode !== 'recovery' && (
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="E-mail"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          )}
          {mode !== 'reset' && (
            <input
              type="password"
              required
              minLength={mode === 'signin' ? undefined : 8}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder={mode === 'recovery' ? 'New password (min 8 characters)' : 'Password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
            />
          )}

          {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
          {info && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">{info}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-amber-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Save password'}
          </button>
        </form>

        <div className="mt-4 flex justify-between text-xs text-slate-500 dark:text-slate-400">
          {mode === 'signin' ? (
            <>
              <button type="button" onClick={() => setMode('signup')} className="hover:text-amber-500">Create account</button>
              <button type="button" onClick={() => setMode('reset')} className="hover:text-amber-500">Forgot password?</button>
            </>
          ) : mode !== 'recovery' ? (
            <button type="button" onClick={() => setMode('signin')} className="hover:text-amber-500">← Back to sign in</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
