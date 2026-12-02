import type { Request } from 'express';
import type { AuthConfig, AuthUser } from '../auth';
import { LocalJsonAdapter } from './LocalJsonAdapter';
import { SupabaseUserStorage } from './SupabaseUserStorage';
import type { StorageAdapter } from './StorageAdapter';

const localAdapter = new LocalJsonAdapter();

/** Local (single-user dev) storage: JSON file in .data/. */
export async function getStorage(): Promise<StorageAdapter> {
  await localAdapter.init();
  return localAdapter;
}

/**
 * Storage for the current request.
 *  - login ON  -> this user's private rows in Supabase (token forwarded, so RLS enforces isolation)
 *  - login OFF -> local JSON file (single-user, loopback only)
 */
export async function storageForRequest(auth: AuthConfig, req: Request): Promise<StorageAdapter> {
  if (!auth.required) return getStorage();
  const r = req as Request & { authUser?: AuthUser; accessToken?: string };
  if (!r.authUser || !r.accessToken) throw new Error('Not authenticated');
  return new SupabaseUserStorage({
    url: auth.supabaseUrl,
    anonKey: auth.anonKey,
    token: r.accessToken,
    userId: r.authUser.id,
  });
}

export * from './StorageAdapter';
export * from './SupabaseRestAdapter';
