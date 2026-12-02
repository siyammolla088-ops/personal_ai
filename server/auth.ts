import type { NextFunction, Request, Response } from 'express';

/**
 * Personal AI authentication (Supabase Auth: email+password and Google).
 *
 * How it works
 *  - The browser signs in directly with Supabase Auth and gets an access token (JWT).
 *  - Every /api request carries `Authorization: Bearer <token>`.
 *  - This server asks Supabase `/auth/v1/user` to validate the token (no secret needed, always current).
 *  - Every user has a private workspace (Supabase Row Level Security). ALLOWED_EMAILS is optional: leave it
 *    empty for open sign-up, or list e-mails to make the site invite-only.
 *
 * Modes
 *  - SUPABASE_URL + SUPABASE_ANON_KEY set  -> login REQUIRED, data stored per user in Supabase.
 *  - Not set, NODE_ENV != production        -> login OFF, but the server only listens on 127.0.0.1.
 *  - Not set, production                    -> refuses to start (unless AUTH_DISABLED=true on a loopback host).
 */

export interface AuthConfig {
  required: boolean;
  supabaseUrl: string;
  anonKey: string;
  allowedEmails: string[];
}

export interface AuthUser {
  id: string;
  email: string;
  confirmed: boolean;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

export function resolveAuthConfig(
  env: Record<string, string | undefined>,
  isProd: boolean,
  host: string
): AuthConfig {
  const supabaseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || '').trim();
  const authDisabled = env.AUTH_DISABLED === 'true';
  const allowedEmails = (env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (supabaseUrl && anonKey && !authDisabled) {
    const okUrl = supabaseUrl.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(supabaseUrl);
    if (!okUrl) throw new Error('SUPABASE_URL must start with https:// (http:// is only allowed for localhost).');
    return { required: true, supabaseUrl, anonKey, allowedEmails };
  }

  // Login is off: only safe when nobody else can reach the server.
  if (isProd && !authDisabled) {
    throw new Error(
      'Login is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY and ALLOWED_EMAILS, ' +
        'or (only for local use) set AUTH_DISABLED=true with HOST=127.0.0.1.'
    );
  }
  if (!isLoopbackHost(host)) {
    throw new Error(
      `Refusing to start without login on a public interface (HOST=${host}). ` +
        'Configure Supabase login (SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_EMAILS) or use HOST=127.0.0.1.'
    );
  }
  return { required: false, supabaseUrl: '', anonKey: '', allowedEmails: [] };
}

/** Safe-to-publish part of the config (the anon key is public by design in Supabase). */
export function publicAuthConfig(cfg: AuthConfig) {
  return cfg.required
    ? { required: true, supabaseUrl: cfg.supabaseUrl, anonKey: cfg.anonKey }
    : { required: false, supabaseUrl: '', anonKey: '' };
}

const tokenCache = new Map<string, { user: AuthUser; until: number }>();
const CACHE_MS = 60_000;

/** Returns the user for a valid token, null for an invalid/expired one. Throws if Supabase is unreachable. */
export async function verifyAccessToken(cfg: AuthConfig, token: string): Promise<AuthUser | null> {
  const now = Date.now();
  const hit = tokenCache.get(token);
  if (hit && hit.until > now) return hit.user;

  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`Supabase Auth responded with HTTP ${res.status}`);

  const body = (await res.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null };
  if (!body.email || !body.id) return null;
  const user: AuthUser = {
    id: body.id,
    email: body.email.toLowerCase(),
    confirmed: Boolean(body.email_confirmed_at || body.confirmed_at),
  };

  if (tokenCache.size > 500) {
    for (const [k, v] of tokenCache) if (v.until <= now) tokenCache.delete(k);
    if (tokenCache.size > 500) tokenCache.delete(tokenCache.keys().next().value as string);
  }
  tokenCache.set(token, { user, until: now + CACHE_MS });
  return user;
}

export function createAuthMiddleware(cfg: AuthConfig) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!cfg.required) return next();
    if (req.path === '/health' || req.path === '/auth/config') return next();

    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return res.status(401).json({ error: 'Login required' });

    try {
      const user = await verifyAccessToken(cfg, token);
      if (!user) return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      if (!user.confirmed) return res.status(403).json({ error: 'E-mail address is not confirmed yet.' });
      if (cfg.allowedEmails.length > 0 && !cfg.allowedEmails.includes(user.email)) {
        return res.status(403).json({ error: 'This account is not allowed to use this app.' });
      }
      (req as Request & { authUser?: AuthUser; accessToken?: string }).authUser = user;
      (req as Request & { accessToken?: string }).accessToken = token;
      next();
    } catch (err) {
      res.status(503).json({ error: err instanceof Error ? err.message : 'Authentication service unavailable' });
    }
  };
}
