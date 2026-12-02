import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AUTH_LOST_EVENT, consumeAuthRedirect, getSession, loadAuthConfig, signOut as clearAuth } from '../services/auth';
import { LoginScreen } from './LoginScreen';

type Phase = 'loading' | 'open' | 'login' | 'authed' | 'error';

/** Shows the login screen when the server requires login; otherwise renders the app directly. */
export function AuthGate({ children }: { children: (signOut?: () => void) => ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState<string | undefined>();
  const [recovery, setRecovery] = useState(false);

  const init = useCallback(() => {
    setPhase('loading');
    loadAuthConfig()
      .then((cfg) => {
        if (!cfg.required) return setPhase('open');
        const redirect = consumeAuthRedirect();
        setRecovery(redirect.recovery);
        if (redirect.error) setMessage(redirect.error);
        setPhase(getSession() ? 'authed' : 'login');
      })
      .catch((err) => {
        setMessage(err instanceof Error ? err.message : 'Cannot reach the server');
        setPhase('error');
      });
  }, []);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    const onLost = () => {
      setMessage('Your session ended or this account is not allowed. Please sign in again.');
      setPhase('login');
    };
    window.addEventListener(AUTH_LOST_EVENT, onLost);
    return () => window.removeEventListener(AUTH_LOST_EVENT, onLost);
  }, []);

  if (phase === 'loading') {
    return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-[#262624]">Loading…</div>;
  }
  if (phase === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-4 text-center dark:bg-[#262624]">
        <p className="text-sm text-red-500">{message}</p>
        <button onClick={init} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950">Retry</button>
      </div>
    );
  }
  if (phase === 'login') {
    return (
      <LoginScreen
        initialMessage={message}
        recovery={recovery}
        onAuthed={() => {
          setMessage(undefined);
          setRecovery(false);
          setPhase('authed');
        }}
      />
    );
  }
  if (phase === 'authed') {
    return (
      <>
        {children(() => {
          clearAuth();
          setMessage(undefined);
          setPhase('login');
        })}
      </>
    );
  }
  return <>{children(undefined)}</>;
}
