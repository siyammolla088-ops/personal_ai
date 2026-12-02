import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAuthConfig, createAuthMiddleware, publicAuthConfig } from './auth';

// Fake Supabase Auth: /auth/v1/user
const users: Record<string, any> = {
  'tok-owner':  { id: 'u-owner', email: 'Owner@Example.com', email_confirmed_at: '2026-01-01' },
  'tok-stranger': { id: 'u-stranger', email: 'stranger@example.com', email_confirmed_at: '2026-01-01' },
  'tok-unconfirmed': { id: 'u-unc', email: 'owner@example.com', email_confirmed_at: null },
};
let calls = 0;
const fake = http.createServer((req, res) => {
  calls++;
  const tok = (req.headers.authorization || '').replace('Bearer ', '');
  if (req.headers.apikey !== 'anon-key' || !users[tok]) { res.writeHead(401); return res.end('{}'); }
  res.writeHead(200, {'content-type':'application/json'}); res.end(JSON.stringify(users[tok]));
}).listen(0, '127.0.0.1');
await new Promise(r => fake.once('listening', r));
const url = `http://127.0.0.1:${(fake.address() as any).port}`;

const env = { SUPABASE_URL: url, SUPABASE_ANON_KEY: 'anon-key', ALLOWED_EMAILS: 'owner@example.com' };
const cfg = resolveAuthConfig(env, true, '0.0.0.0');

function run(path: string, authz?: string) {
  return new Promise<{status:number; body:any; nexted:boolean}>((resolve) => {
    const req: any = { path, headers: authz ? { authorization: authz } : {} };
    let status = 200;
    const res: any = { status(c:number){status=c; return res;}, json(b:any){resolve({status, body:b, nexted:false}); return res;} };
    createAuthMiddleware(cfg)(req, res, () => resolve({status:200, body:null, nexted:true}));
  });
}

test('no token -> 401', async () => assert.equal((await run('/chats')).status, 401));
test('garbage token -> 401', async () => assert.equal((await run('/chats','Bearer nope')).status, 401));
test('owner token (case-insensitive email) -> allowed', async () => assert.equal((await run('/chats','Bearer tok-owner')).nexted, true));
test('valid login but e-mail not on allow-list -> 403', async () => assert.equal((await run('/chats','Bearer tok-stranger')).status, 403));
test('allow-listed but unconfirmed e-mail -> 403', async () => assert.equal((await run('/chats','Bearer tok-unconfirmed')).status, 403));
test('/health and /auth/config stay public', async () => { assert.equal((await run('/health')).nexted, true); assert.equal((await run('/auth/config')).nexted, true); });
test('token check is cached (no extra Supabase call)', async () => { const before = calls; await run('/x','Bearer tok-owner'); assert.equal(calls, before); });
test('open sign-up: any confirmed user is accepted when allow-list is empty', async () => {
  const openCfg = resolveAuthConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: 'anon-key' }, true, '0.0.0.0');
  const r = await new Promise<{ nexted: boolean; user?: any }>((resolve) => {
    const req: any = { path: '/chats', headers: { authorization: 'Bearer tok-stranger' } };
    const res: any = { status() { return res; }, json() { resolve({ nexted: false }); return res; } };
    createAuthMiddleware(openCfg)(req, res, () => resolve({ nexted: true, user: req.authUser }));
  });
  assert.equal(r.nexted, true);
  assert.equal(r.user.id, 'u-stranger');
});
test('public config exposes only url+anon key', () => assert.deepEqual(Object.keys(publicAuthConfig(cfg)).sort(), ['anonKey','required','supabaseUrl']));

test('login on, ALLOWED_EMAILS empty -> open sign-up (any confirmed user)', () => assert.equal(resolveAuthConfig({ SUPABASE_URL: url, SUPABASE_ANON_KEY: 'a' }, true, '0.0.0.0').allowedEmails.length, 0));
test('production without login config -> refuses to start', () => assert.throws(() => resolveAuthConfig({}, true, '0.0.0.0'), /Login is not configured/));
test('no login on a public host -> refuses', () => assert.throws(() => resolveAuthConfig({}, false, '0.0.0.0'), /Refusing to start without login/));
test('local dev (loopback) without login -> allowed', () => assert.equal(resolveAuthConfig({}, false, '127.0.0.1').required, false));
test('AUTH_DISABLED=true in prod only on loopback', () => { assert.equal(resolveAuthConfig({AUTH_DISABLED:'true'}, true, '127.0.0.1').required, false); assert.throws(() => resolveAuthConfig({AUTH_DISABLED:'true'}, true, '0.0.0.0'), /Refusing/); });
test('AUTH_DISABLED cannot bypass login on a public host even if Supabase is set', () => assert.throws(() => resolveAuthConfig({...env, AUTH_DISABLED:'true'}, true, '0.0.0.0'), /Refusing/));
test('plain http Supabase URL rejected (except localhost)', () => assert.throws(() => resolveAuthConfig({ ...env, SUPABASE_URL:'http://evil.example.com' }, true, '0.0.0.0'), /https/));
test.after(() => fake.close());
