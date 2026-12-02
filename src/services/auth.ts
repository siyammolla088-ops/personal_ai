/**
 * Browser-side Supabase Auth (REST, no extra dependency).
 * Supports e-mail + password, Google OAuth and password reset.
 * The session lives in localStorage; the access token is refreshed automatically shortly before it expires.
 */

export interface AuthConfig {
  required: boolean;
  supabaseUrl: string;
  anonKey: string;
}

interface Session {
  access_token: string;
  refresh_token: string;
  /** unix seconds */
  expires_at: number;
  email: string;
}

const STORAGE_KEY = 'personal_ai_session';
export const AUTH_LOST_EVENT = 'personal-ai-auth-lost';

let config: AuthConfig | null = null;

export async function loadAuthConfig(): Promise<AuthConfig> {
  const res = await fetch('/api/auth/config');
  if (!res.ok) throw new Error(`Server returned HTTP ${res.status} while loading login settings`);
  config = (await res.json()) as AuthConfig;
  return config;
}

function cfg(): AuthConfig {
  if (!config) throw new Error('Auth is not initialised');
  return config;
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(s: Session) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}

function sessionFromResponse(data: any, fallbackEmail = ''): Session {
  const expiresAt = data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    email: data.user?.email ?? fallbackEmail,
  };
}

async function authRequest(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const c = cfg();
  const res = await fetch(`${c.supabaseUrl}/auth/v1${path}`, {
    method: init.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: c.anonKey,
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.message || `Login service error (HTTP ${res.status})`);
  }
  return data;
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const data = await authRequest('/token?grant_type=password', { body: { email, password } });
  saveSession(sessionFromResponse(data, email));
}

/** Returns true when Supabase requires the user to confirm the e-mail before the first login. */
export async function signUpWithPassword(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const data = await authRequest(`/signup?redirect_to=${encodeURIComponent(window.location.origin)}`, {
    body: { email, password },
  });
  if (data.access_token) {
    saveSession(sessionFromResponse(data, email));
    return { needsConfirmation: false };
  }
  return { needsConfirmation: true };
}

export function signInWithGoogle(): void {
  const redirect = encodeURIComponent(window.location.origin);
  window.location.href = `${cfg().supabaseUrl}/auth/v1/authorize?provider=google&redirect_to=${redirect}`;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await authRequest(`/recover?redirect_to=${encodeURIComponent(window.location.origin)}`, { body: { email } });
}

export async function updatePassword(newPassword: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not signed in');
  await authRequest('/user', { method: 'PUT', token, body: { password: newPassword } });
}

/**
 * Google sign-in, e-mail confirmation and password-reset links return to the site with the tokens in the
 * URL hash. Call once at startup: stores the session, cleans the URL, reports recovery mode / errors.
 */
export function consumeAuthRedirect(): { recovery: boolean; error?: string } {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  if (!hash) return { recovery: false };
  const p = new URLSearchParams(hash);

  if (p.get('error')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return { recovery: false, error: p.get('error_description') || p.get('error') || 'Sign-in failed' };
  }
  const access = p.get('access_token');
  const refresh = p.get('refresh_token');
  if (!access || !refresh) return { recovery: false };

  const expiresIn = Number(p.get('expires_in') || 3600);
  saveSession({
    access_token: access,
    refresh_token: refresh,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    email: '',
  });
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return { recovery: p.get('type') === 'recovery' };
}

let refreshing: Promise<string | null> | null = null;

/** Valid access token (refreshes it when it expires within 60 s). Null when signed out / auth disabled. */
export async function getAccessToken(): Promise<string | null> {
  const s = getSession();
  if (!s) return null;
  if (s.expires_at - 60 > Math.floor(Date.now() / 1000)) return s.access_token;

  if (!refreshing) {
    refreshing = (async () => {
      try {
        const data = await authRequest('/token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } });
        const next = sessionFromResponse(data, s.email);
        saveSession(next);
        return next.access_token;
      } catch {
        clearSession();
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

export function signOut() {
  clearSession();
}

/** Display name + e-mail read from the access token (works for Google and e-mail logins). */
export function getUserProfile(): { name: string; email: string } {
  const s = getSession();
  try {
    const payload = JSON.parse(atob((s?.access_token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const email: string = payload.email || s?.email || '';
    const meta = payload.user_metadata || {};
    const full: string = meta.full_name || meta.name || '';
    const first = (full || email.split('@')[0] || '').trim().split(/[\s._-]+/)[0] || '';
    return { name: first ? first.charAt(0).toUpperCase() + first.slice(1) : '', email };
  } catch {
    return { name: '', email: s?.email ?? '' };
  }
}
