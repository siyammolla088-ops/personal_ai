import test from 'node:test';
import assert from 'node:assert/strict';
import { runSearchChain } from './webSearch';
import { isBusyError, isQuotaError, withBusyRetry } from '../providers/retry';
import { listLiveModels } from '../providers/liveModels';

const realFetch = globalThis.fetch;
const calls: string[] = [];
function mockFetch(handler: (url: string) => { status: number; body: unknown }) {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const r = handler(url);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}
test.afterEach(() => { globalThis.fetch = realFetch; calls.length = 0; });

test('search chain: Tavily out of credits (HTTP 432) -> automatically uses Serper', async () => {
  process.env.TAVILY_API_KEY = 't'; process.env.SERPER_API_KEY = 's'; delete process.env.BRAVE_SEARCH_API_KEY;
  mockFetch((u) => u.includes('tavily') ? { status: 432, body: {} } : { status: 200, body: { organic: [{ title: 'A', link: 'https://a.example', snippet: 'x' }] } });
  const r = await runSearchChain('hello', 'tavily');
  assert.equal(r.engine, 'serper');
  assert.match(r.note ?? '', /tavily/);
});

test('search chain: a parked (out-of-quota) engine is skipped on the next search without calling it', async () => {
  process.env.TAVILY_API_KEY = 't'; process.env.SERPER_API_KEY = 's';
  mockFetch((u) => u.includes('tavily') ? { status: 429, body: {} } : { status: 200, body: { organic: [{ title: 'B', link: 'https://b.example', snippet: 'y' }] } });
  await runSearchChain('q1');                 // tavily 429 -> parked
  calls.length = 0;
  const r = await runSearchChain('q2');
  assert.equal(r.engine, 'serper');
  assert.ok(!calls.some((u) => u.includes('tavily')), 'parked engine must not be called again');
});

test('search chain: engines without a key are skipped', async () => {
  delete process.env.TAVILY_API_KEY; process.env.SERPER_API_KEY = 's';
  mockFetch(() => ({ status: 200, body: { organic: [{ title: 'C', link: 'https://c.example', snippet: 'z' }] } }));
  const r = await runSearchChain('q3', 'tavily');
  assert.equal(r.engine, 'serper');
  assert.ok(!calls.some((u) => u.includes('tavily')));
});

test('busy retry: 503 twice then success -> answer returned; counts as one call result', async () => {
  let n = 0;
  const out = await withBusyRetry(async () => { if (++n < 3) throw new Error('503 UNAVAILABLE: model is overloaded'); return 'ok'; });
  assert.equal(out, 'ok'); assert.equal(n, 3);
});

test('busy retry: a non-busy error (bad key) is NOT retried', async () => {
  let n = 0;
  await assert.rejects(() => withBusyRetry(async () => { n++; throw new Error('403 PERMISSION_DENIED'); }), /403/);
  assert.equal(n, 1);
});

test('error classification', () => {
  assert.equal(isBusyError(new Error('429 RESOURCE_EXHAUSTED retry later')), true);
  assert.equal(isBusyError(new Error('quota exceeded per day billing')), false);
  assert.equal(isQuotaError(new Error('429 RESOURCE_EXHAUSTED')), true);
});

test('live models: Gemini list is filtered to usable models and labelled with the display name', async () => {
  process.env.GEMINI_API_KEY = 'k';
  mockFetch(() => ({ status: 200, body: { models: [
    { name: 'models/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-9', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/veo-9', displayName: 'Veo 9', supportedGenerationMethods: ['predictLongRunning'] },
  ] } }));
  const r = await listLiveModels([{ id: 'gemini', name: 'Gemini', kind: 'gemini', enabled: true, defaultModel: '', models: [] }]);
  const ids = r.models.gemini.map((m) => m.id);
  assert.deepEqual(ids.sort(), ['gemini-4-hydrogen', 'veo-9']);
  assert.equal(r.models.gemini.find((m) => m.id === 'gemini-4-hydrogen')?.label, 'Gemini 4 Hydrogen');
  assert.deepEqual(r.models.gemini.find((m) => m.id === 'veo-9')?.capabilities, ['video']);
});
