import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseUserStorage } from './SupabaseUserStorage';
import type { ChatSession } from '../types';

/**
 * Fake PostgREST that behaves like our RLS policy: every row is tagged with the user found in the bearer
 * token ("tok-<userId>") and requests only ever see that user's rows. This verifies the adapter's HTTP
 * contract and that the user's token (not a service key) is what gets forwarded.
 */
type Row = { user_id: string; id: string; data: any; updated_at: string; chat_id?: string | null };
const tables: Record<string, Row[]> = { personal_ai_settings: [], personal_ai_projects: [], personal_ai_chats: [], personal_ai_artifacts: [] };
const seenAuth = new Set<string>();
let quotaUsed: Record<string, number> = {};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  seenAuth.add(token);
  const uid = token.startsWith('tok-') ? token.slice(4) : null;
  if (!uid || req.headers.apikey !== 'anon') { res.writeHead(401); return res.end('{"message":"JWT invalid"}'); }
  let body = ''; for await (const c of req) body += c;
  const send = (code: number, v?: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(v === undefined ? '' : JSON.stringify(v)); };

  if (url.pathname === '/rest/v1/rpc/personal_ai_check_quota') {
    const used = quotaUsed[uid] ?? 0;
    return send(200, { allowed: used < 2, used, limit: 2 });
  }
  if (url.pathname === '/rest/v1/rpc/personal_ai_consume_quota') {
    quotaUsed[uid] = (quotaUsed[uid] ?? 0) + 1;
    return send(200, { allowed: quotaUsed[uid] <= 2, used: quotaUsed[uid], limit: 2 });
  }
  const table = url.pathname.replace('/rest/v1/', '');
  const rows = tables[table];
  if (!rows) return send(404, { message: 'no table' });
  const mine = rows.filter((r) => r.user_id === uid);          // <- RLS
  const idEq = url.searchParams.get('id')?.replace('eq.', '');
  const chatEq = url.searchParams.get('chat_id')?.replace('eq.', '');

  if (req.method === 'GET') {
    let out = mine.filter((r) => (idEq ? r.id === decodeURIComponent(idEq) : true));
    out = out.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const limit = Number(url.searchParams.get('limit') || 1000);
    return send(200, out.slice(0, limit).map((r) => ({ data: r.data })));
  }
  if (req.method === 'POST') {
    const row = JSON.parse(body) as Row;
    if (row.user_id !== uid) return send(403, { message: 'new row violates row-level security policy' });  // <- RLS WITH CHECK
    const i = rows.findIndex((r) => r.user_id === row.user_id && r.id === row.id);
    if (i >= 0) rows[i] = row; else rows.push(row);
    return send(201);
  }
  if (req.method === 'DELETE') {
    tables[table] = rows.filter((r) => !(r.user_id === uid && (idEq ? r.id === idEq : true) && (chatEq ? r.chat_id === chatEq : true)));
    return send(204);
  }
  send(405);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${(server.address() as any).port}`;
const store = (uid: string) => new SupabaseUserStorage({ url, anonKey: 'anon', token: `tok-${uid}`, userId: uid });

const chat = (id: string, text: string): ChatSession => ({
  id, title: text, pinned: false, providerId: 'gemini', modelId: 'gemini-4-hydrogen', mode: 'chat', thinkingTier: 'high',
  enabledTools: [], messages: [{ id: 'm1', role: 'user', content: text, createdAt: new Date().toISOString() } as any],
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

test('new user gets default settings saved automatically', async () => {
  const st = await store('alice').getState();
  assert.equal(st.chats.length, 0);
  assert.ok(st.settings.providers.length > 0);
  assert.equal(tables.personal_ai_settings.filter((r) => r.user_id === 'alice').length, 1);
});

test('chat with its full message history round-trips (context is kept)', async () => {
  const a = store('alice');
  await a.upsertChat(chat('c1', 'hello world'));
  const loaded = await a.getChat('c1');
  assert.equal(loaded?.messages[0].content, 'hello world');
  const updated = { ...loaded!, messages: [...loaded!.messages, { id: 'm2', role: 'assistant', content: 'hi!', createdAt: 'x' } as any], updatedAt: new Date(Date.now() + 5).toISOString() };
  await a.upsertChat(updated);
  assert.equal((await a.getChat('c1'))?.messages.length, 2);
  assert.equal((await a.listChats()).length, 1);   // upsert, not duplicate
});

test('ISOLATION: bob cannot see or delete alice\'s chat, even with the same id', async () => {
  const b = store('bob');
  assert.equal(await b.getChat('c1'), null);
  assert.equal((await b.listChats()).length, 0);
  await b.upsertChat(chat('c1', 'bob own chat'));            // same id, different user -> separate row
  assert.equal((await b.getChat('c1'))?.title, 'bob own chat');
  assert.equal((await store('alice').getChat('c1'))?.title, 'hello world');
  await b.deleteChat('c1');
  assert.equal((await store('alice').getChat('c1'))?.title, 'hello world');
});

test('deleting a chat also deletes its artifacts', async () => {
  const a = store('alice');
  await a.upsertArtifact({ id: 'a1', chatId: 'c1', title: 't', kind: 'code', content: 'x', createdAt: 'x', updatedAt: new Date().toISOString() } as any);
  assert.equal((await a.listArtifacts()).length, 1);
  await a.deleteChat('c1');
  assert.equal((await a.listArtifacts()).length, 0);
});

test('forwards the USER token + anon key (never a service key)', () => {
  assert.deepEqual([...seenAuth].sort(), ['tok-alice', 'tok-bob']);
});

test('quota: checking never counts; only a successful answer counts (failed attempts are free)', async () => {
  const a = store('carol');
  for (let i = 0; i < 5; i++) assert.equal((await a.checkQuota()).allowed, true);   // 5 failed attempts = 0 used
  assert.equal((await a.checkQuota()).used, 0);
  await a.consumeQuota();                                                          // answer 1
  assert.equal((await a.checkQuota()).allowed, true);
  await a.consumeQuota();                                                          // answer 2 -> limit reached
  const c = await a.checkQuota();
  assert.equal(c.allowed, false);
  assert.equal(c.limit, 2);
});

test('quota check fails open if the SQL function is not installed yet', async () => {
  const noFn = new SupabaseUserStorage({ url: url + '/missing', anonKey: 'anon', token: 'tok-dave', userId: 'dave' });
  assert.equal((await noFn.checkQuota()).allowed, true);
});

test('an invalid token is rejected with a clear error', async () => {
  const bad = new SupabaseUserStorage({ url, anonKey: 'anon', token: 'garbage', userId: 'x' });
  await assert.rejects(() => bad.listChats(), /JWT invalid/);
});

test.after(() => server.close());
